use thiserror::Error;

#[derive(Debug, Error)]
pub enum AppError {
    #[error("网络请求失败: {0}")]
    Network(String),
    #[error("数据源解析失败: {0}")]
    Parse(String),
    #[error("未找到标的: {0}")]
    NotFound(String),
    #[error("不支持的操作: {0}")]
    Unsupported(String),
    #[error("配置错误: {0}")]
    Config(String),
    #[error("本地存储错误: {0}")]
    Storage(String),
}

// 让错误能安全地穿过 Tauri 边界：前端只拿到字符串，不暴露内部细节
impl serde::Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

pub type Result<T> = std::result::Result<T, AppError>;
