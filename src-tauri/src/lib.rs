mod error;
mod models;
mod sources;
mod store;

use std::sync::Mutex;
use tauri::Manager;

use error::Result;
use models::{Candle, Drawing, Quote, SourceInfo, SymbolInfo};
use sources::MarketDataProvider;
use store::Store;

struct AppState {
    store: Mutex<Store>,
}

#[tauri::command]
fn list_sources() -> Vec<SourceInfo> {
    sources::registry().iter().map(|p| p.info()).collect()
}

#[tauri::command]
async fn search(source: String, keyword: String) -> Result<Vec<SymbolInfo>> {
    let p = sources::find(&source).ok_or_else(|| error::AppError::Unsupported(source))?;
    p.search(&keyword).await
}

#[tauri::command]
async fn candles(
    source: String,
    symbol: String,
    period: String,
    limit: usize,
    end_time: i64,
) -> Result<Vec<Candle>> {
    let p = sources::find(&source).ok_or_else(|| error::AppError::Unsupported(source))?;
    p.candles(&symbol, &period, limit.min(sources::MAX_LIMIT), end_time)
        .await
}

#[tauri::command]
async fn quote(source: String, symbol: String) -> Result<Quote> {
    let p = sources::find(&source).ok_or_else(|| error::AppError::Unsupported(source))?;
    p.quote(&symbol).await
}

#[tauri::command]
fn config_get(state: tauri::State<'_, AppState>, key: String) -> Result<Option<String>> {
    let s = state.store.lock().map_err(|e| error::AppError::Storage(e.to_string()))?;
    s.kv_get(&key)
}

#[tauri::command]
fn config_set(state: tauri::State<'_, AppState>, key: String, value: String) -> Result<()> {
    let s = state.store.lock().map_err(|e| error::AppError::Storage(e.to_string()))?;
    s.kv_set(&key, &value)
}

#[tauri::command]
fn watch_list(state: tauri::State<'_, AppState>) -> Result<Vec<(String, String, String)>> {
    let s = state.store.lock().map_err(|e| error::AppError::Storage(e.to_string()))?;
    s.watch_list()
}

#[tauri::command]
fn watch_add(
    state: tauri::State<'_, AppState>,
    source: String,
    symbol: String,
    name: String,
) -> Result<()> {
    let s = state.store.lock().map_err(|e| error::AppError::Storage(e.to_string()))?;
    s.watch_add(&source, &symbol, &name)
}

#[tauri::command]
fn watch_remove(
    state: tauri::State<'_, AppState>,
    source: String,
    symbol: String,
) -> Result<()> {
    let s = state.store.lock().map_err(|e| error::AppError::Storage(e.to_string()))?;
    s.watch_remove(&source, &symbol)
}

#[tauri::command]
fn drawings_all(state: tauri::State<'_, AppState>) -> Result<Vec<String>> {
    let s = state.store.lock().map_err(|e| error::AppError::Storage(e.to_string()))?;
    s.drawings_all()
}

#[tauri::command]
fn drawings_save(state: tauri::State<'_, AppState>, drawing: Drawing) -> Result<()> {
    let data = serde_json::to_string(&drawing).map_err(|e| error::AppError::Parse(e.to_string()))?;
    let s = state.store.lock().map_err(|e| error::AppError::Storage(e.to_string()))?;
    s.drawings_save(&drawing.id, &data)
}

#[tauri::command]
fn drawings_clear(state: tauri::State<'_, AppState>) -> Result<()> {
    let s = state.store.lock().map_err(|e| error::AppError::Storage(e.to_string()))?;
    s.drawings_clear()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    env_logger::init();
    tauri::Builder::default()
        .setup(|app| {
            let st = Store::open().expect("打开本地数据库失败");
            app.manage(AppState {
                store: Mutex::new(st),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_sources,
            search,
            candles,
            quote,
            config_get,
            config_set,
            watch_list,
            watch_add,
            watch_remove,
            drawings_all,
            drawings_save,
            drawings_clear,
        ])
        .run(tauri::generate_context!())
        .expect("启动应用失败");
}
