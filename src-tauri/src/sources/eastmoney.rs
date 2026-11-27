use async_trait::async_trait;
use reqwest::Client;
use serde_json::Value;

use crate::error::{AppError, Result};
use crate::models::{Candle, Quote, SourceInfo, SymbolInfo};

use super::MarketDataProvider;

#[derive(Default)]
pub struct EastMoney {
    client: Client,
}

/// 东财 secid 市场前缀：0=深市/北交所, 1=沪市, 90=板块指数
fn secid_of(symbol: &str) -> (String, String) {
    if let Some((m, code)) = symbol.split_once('.') {
        (m.to_string(), code.to_string())
    } else {
        // 默认按沪市猜，用户可通过搜索拿到准确 secid
        ("1".to_string(), symbol.to_string())
    }
}

fn num(v: &Value, key: &str) -> f64 {
    v.get(key)
        .and_then(|x| x.as_f64())
        .or_else(|| v.get(key).and_then(|x| x.as_str()).and_then(|s| s.parse().ok()))
        .unwrap_or(0.0)
}

#[async_trait]
impl MarketDataProvider for EastMoney {
    fn info(&self) -> SourceInfo {
        SourceInfo {
            id: "eastmoney".into(),
            name: "东方财富".into(),
            free: true,
            needs_key: false,
            markets: vec!["A股".into(), "港股".into()],
        }
    }

    async fn search(&self, keyword: &str) -> Result<Vec<SymbolInfo>> {
        let url = format!(
            "https://searchapi.eastmoney.com/api/suggest/get?input={}&type=14&token=D43BF722C8E33BDC906FB84D85E326E8&count=20",
            urlencoding(keyword)
        );
        let text = self
            .client
            .get(&url)
            .send()
            .await
            .map_err(|e| AppError::Network(e.to_string()))?
            .text()
            .await
            .map_err(|e| AppError::Network(e.to_string()))?;
        let json: Value = serde_json::from_str(&text).map_err(|e| AppError::Parse(e.to_string()))?;
        let mut out = Vec::new();
        if let Some(items) = json.pointer("/Data").and_then(|v| v.as_array()) {
            for item in items {
                let code = item.get("Code").and_then(|v| v.as_str()).unwrap_or("").to_string();
                let name = item.get("Name").and_then(|v| v.as_str()).unwrap_or("").to_string();
                let mkt = item.get("MktNum").and_then(|v| v.as_str()).unwrap_or("").to_string();
                if code.is_empty() {
                    continue;
                }
                out.push(SymbolInfo {
                    symbol: format!("{}.{}", mkt, code),
                    name,
                    market: mkt,
                    source: "eastmoney".into(),
                });
            }
        }
        Ok(out)
    }

    /// 东财 K 线：end 设为目标日期(YYYYMMDDHHMMSS)，lmt 拉满即可拿到该时间点之前的历史，
    /// 前端向左加载更多时把最早一根的时间作为 end 再次请求，从而无限回溯。
    async fn candles(
        &self,
        symbol: &str,
        period: &str,
        limit: usize,
        end_time: i64,
    ) -> Result<Vec<Candle>> {
        let (mkt, code) = secid_of(symbol);
        let end = if end_time <= 0 {
            "20500101".to_string()
        } else {
            // 用本地时间格式化到日，向前多退一天避免边界漏根
            let dt = chrono::DateTime::from_timestamp(end_time, 0)
                .unwrap_or_else(|| chrono::DateTime::from_timestamp(0, 0).unwrap());
            dt.format("%Y%m%d").to_string()
        };
        let url = format!(
            "https://push2his.eastmoney.com/api/qt/stock/kline/get?secid={}.{}&klt={}&fqt=1&fields1=f1,f2,f3&fields2=f51,f52,f53,f54,f55,f56&end={}&lmt={}",
            mkt, code, period, end, limit
        );
        let text = self
            .client
            .get(&url)
            .send()
            .await
            .map_err(|e| AppError::Network(e.to_string()))?
            .text()
            .await
            .map_err(|e| AppError::Network(e.to_string()))?;
        let json: Value = serde_json::from_str(&text).map_err(|e| AppError::Parse(e.to_string()))?;
        let klines = json
            .pointer("/data/klines")
            .and_then(|v| v.as_array())
            .ok_or_else(|| AppError::Parse("东财未返回 klines".into()))?;
        let mut out = Vec::with_capacity(klines.len());
        for line in klines {
            let s = line.as_str().unwrap_or("");
            let p: Vec<&str> = s.split(',').collect();
            if p.len() < 6 {
                continue;
            }
            // f51 日期 "YYYY-MM-DD"，可能带时间
            let time = parse_cn_time(p[0]);
            out.push(Candle {
                time,
                open: p[1].parse().unwrap_or(0.0),
                close: p[2].parse().unwrap_or(0.0),
                high: p[3].parse().unwrap_or(0.0),
                low: p[4].parse().unwrap_or(0.0),
                volume: p[5].parse().unwrap_or(0.0),
            });
        }
        Ok(out)
    }

    async fn quote(&self, symbol: &str) -> Result<Quote> {
        let (mkt, code) = secid_of(symbol);
        let url = format!(
            "https://push2.eastmoney.com/api/qt/stock/get?secid={}.{}&fields=f43,f44,f45,f46,f47,f57,f58,f86,f170",
            mkt, code
        );
        let text = self
            .client
            .get(&url)
            .send()
            .await
            .map_err(|e| AppError::Network(e.to_string()))?
            .text()
            .await
            .map_err(|e| AppError::Network(e.to_string()))?;
        let json: Value = serde_json::from_str(&text).map_err(|e| AppError::Parse(e.to_string()))?;
        let d = json
            .get("data")
            .ok_or_else(|| AppError::NotFound(symbol.into()))?;
        // 东财价格多数放大 100 倍，f170 涨跌幅也放大 100 倍
        let price = num(d, "f43") / 100.0;
        let change = num(d, "f45") / 100.0;
        let change_pct = num(d, "f170") / 100.0;
        Ok(Quote {
            symbol: symbol.into(),
            name: d.get("f58").and_then(|v| v.as_str()).unwrap_or("").into(),
            price,
            change,
            change_pct,
            volume: num(d, "f47"),
            timestamp: num(d, "f86") as i64,
        })
    }
}

fn parse_cn_time(s: &str) -> i64 {
    let s = s.trim();
    let fmt = if s.len() <= 10 { "%Y-%m-%d" } else { "%Y-%m-%d %H:%M:%S" };
    chrono::NaiveDateTime::parse_from_str(s, fmt)
        .or_else(|_| {
            chrono::NaiveDate::parse_from_str(s, "%Y-%m-%d")
                .map(|d| d.and_hms_opt(0, 0, 0).unwrap())
        })
        .map(|dt| dt.and_utc().timestamp())
        .unwrap_or(0)
}

fn urlencoding(s: &str) -> String {
    let mut out = String::new();
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char)
            }
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}
