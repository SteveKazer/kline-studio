use serde::{Deserialize, Serialize};

/// 统一 K 线模型（前后端字段命名一致，均为 snake_case）
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Candle {
    pub time: i64, // UNIX 秒
    pub open: f64,
    pub high: f64,
    pub low: f64,
    pub close: f64,
    pub volume: f64,
}

/// 实时行情快照
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Quote {
    pub symbol: String,
    pub name: String,
    pub price: f64,
    pub change: f64,
    pub change_pct: f64,
    pub volume: f64,
    pub timestamp: i64,
}

/// 搜索结果里的标的
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SymbolInfo {
    pub symbol: String,
    pub name: String,
    pub market: String,
    pub source: String,
}

/// 数据源元信息
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SourceInfo {
    pub id: String,
    pub name: String,
    pub free: bool,
    pub needs_key: bool,
    pub markets: Vec<String>,
}

/// 前端画图的点
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DrawPoint {
    pub time: i64,
    pub price: f64,
}

/// 画图对象（后端只负责存取，不解释语义）
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Drawing {
    pub id: String,
    pub tool: String,
    pub points: Vec<DrawPoint>,
    pub color: String,
}
