use async_trait::async_trait;

use crate::error::Result;
use crate::models::{Candle, Quote, SourceInfo, SymbolInfo};

pub mod binance;
pub mod eastmoney;

/// 所有数据源必须实现的统一接口。
/// 新增数据源 = 实现这个 trait + 在 registry() 里注册一行，绘图与业务代码零改动。
#[async_trait]
pub trait MarketDataProvider: Send + Sync {
    fn info(&self) -> SourceInfo;

    /// 关键字搜索标的
    async fn search(&self, keyword: &str) -> Result<Vec<SymbolInfo>>;

    /// 拉取 K 线；end_time 为 0 表示拉到最新，否则拉该时间点之前的历史（用于无限回溯）
    async fn candles(
        &self,
        symbol: &str,
        period: &str,
        limit: usize,
        end_time: i64,
    ) -> Result<Vec<Candle>>;

    /// 实时快照（用作 websocket 不可用时的兜底）
    async fn quote(&self, symbol: &str) -> Result<Quote>;
}

pub fn registry() -> Vec<Box<dyn MarketDataProvider>> {
    vec![
        Box::new(eastmoney::EastMoney::default()),
        Box::new(binance::Binance::default()),
    ]
}

pub fn find(id: &str) -> Option<Box<dyn MarketDataProvider>> {
    registry().into_iter().find(|p| p.info().id == id)
}

/// 每根 K 线向前回溯的最大根数上限，防止一次请求过大
pub const MAX_LIMIT: usize = 10000;
