use async_trait::async_trait;
use reqwest::Client;
use serde_json::Value;

use crate::error::{AppError, Result};
use crate::models::{Candle, Quote, SourceInfo, SymbolInfo};

use super::MarketDataProvider;

const REST: &str = "https://api.binance.com/api/v3";

#[derive(Default)]
pub struct Binance {
    client: Client,
}

#[async_trait]
impl MarketDataProvider for Binance {
    fn info(&self) -> SourceInfo {
        SourceInfo {
            id: "binance".into(),
            name: "币安 Binance".into(),
            free: true,
            needs_key: false,
            markets: vec!["加密货币".into()],
        }
    }

    async fn search(&self, keyword: &str) -> Result<Vec<SymbolInfo>> {
        let url = format!("{}/exchangeInfo", REST);
        let json: Value = self
            .client
            .get(&url)
            .send()
            .await
            .map_err(|e| AppError::Network(e.to_string()))?
            .json()
            .await
            .map_err(|e| AppError::Network(e.to_string()))?;
        let kw = keyword.to_uppercase();
        let mut out = Vec::new();
        if let Some(symbols) = json.get("symbols").and_then(|v| v.as_array()) {
            for s in symbols {
                let name = s.get("symbol").and_then(|v| v.as_str()).unwrap_or("");
                if name.contains(&kw) && name.ends_with("USDT") && out.len() < 20 {
                    out.push(SymbolInfo {
                        symbol: name.into(),
                        name: name.into(),
                        market: "现货".into(),
                        source: "binance".into(),
                    });
                }
            }
        }
        Ok(out)
    }

    async fn candles(
        &self,
        symbol: &str,
        period: &str,
        limit: usize,
        end_time: i64,
    ) -> Result<Vec<Candle>> {
        let mut url = format!(
            "{}/klines?symbol={}&interval={}&limit={}",
            REST,
            symbol,
            normalize_period(period),
            limit.min(1000)
        );
        if end_time > 0 {
            url.push_str(&format!("&endTime={}", end_time * 1000));
        }
        let json: Value = self
            .client
            .get(&url)
            .send()
            .await
            .map_err(|e| AppError::Network(e.to_string()))?
            .json()
            .await
            .map_err(|e| AppError::Network(e.to_string()))?;
        let arr = json.as_array().ok_or_else(|| {
            let msg = json.get("msg").and_then(|v| v.as_str()).unwrap_or("未知错误");
            AppError::Parse(format!("币安: {}", msg))
        })?;
        let mut out = Vec::with_capacity(arr.len());
        for row in arr {
            let r = row.as_array().unwrap();
            let f = |i: usize| r[i].as_f64().unwrap_or(0.0);
            out.push(Candle {
                time: (f(0) / 1000.0) as i64,
                open: f(1),
                high: f(2),
                low: f(3),
                close: f(4),
                volume: f(5),
            });
        }
        Ok(out)
    }

    async fn quote(&self, symbol: &str) -> Result<Quote> {
        let url = format!("{}/ticker/24hr?symbol={}", REST, symbol);
        let json: Value = self
            .client
            .get(&url)
            .send()
            .await
            .map_err(|e| AppError::Network(e.to_string()))?
            .json()
            .await
            .map_err(|e| AppError::Network(e.to_string()))?;
        let f = |k: &str| json.get(k).and_then(|v| v.as_f64()).unwrap_or(0.0);
        Ok(Quote {
            symbol: symbol.into(),
            name: symbol.into(),
            price: f("lastPrice"),
            change: f("priceChange"),
            change_pct: f("priceChangePercent"),
            volume: f("volume"),
            timestamp: json.get("closeTime").and_then(|v| v.as_i64()).unwrap_or(0) / 1000,
        })
    }
}

/// 前端周期 -> 币安 interval
fn normalize_period(p: &str) -> String {
    match p {
        "101" => "1d".into(),
        "102" => "1w".into(),
        "103" => "1M".into(),
        "1" => "1m".into(),
        "5" => "5m".into(),
        "15" => "15m".into(),
        "30" => "30m".into(),
        "60" => "1h".into(),
        other => other.to_string(),
    }
}
