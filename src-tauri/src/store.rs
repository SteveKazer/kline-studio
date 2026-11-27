use rusqlite::{params, Connection};
use std::path::PathBuf;

use crate::error::{AppError, Result};

pub struct Store {
    conn: Connection,
}

impl Store {
    pub fn open() -> Result<Self> {
        let dir = dirs_home().join("kline-studio");
        std::fs::create_dir_all(&dir).map_err(|e| AppError::Storage(e.to_string()))?;
        let conn = Connection::open(dir.join("data.db"))
            .map_err(|e| AppError::Storage(e.to_string()))?;
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
             CREATE TABLE IF NOT EXISTS watchlist (
                source TEXT NOT NULL, symbol TEXT NOT NULL, name TEXT,
                PRIMARY KEY (source, symbol));
             CREATE TABLE IF NOT EXISTS drawings (
                id TEXT PRIMARY KEY, data TEXT NOT NULL);",
        )
        .map_err(|e| AppError::Storage(e.to_string()))?;
        Ok(Self { conn })
    }

    pub fn kv_get(&self, k: &str) -> Result<Option<String>> {
        let mut stmt = self
            .conn
            .prepare("SELECT v FROM kv WHERE k=?1")
            .map_err(|e| AppError::Storage(e.to_string()))?;
        let rows = stmt
            .query_map(params![k], |row| row.get::<_, String>(0))
            .map_err(|e| AppError::Storage(e.to_string()))?;
        for r in rows {
            return r.map(Some).map_err(|e| AppError::Storage(e.to_string()));
        }
        Ok(None)
    }

    pub fn kv_set(&self, k: &str, v: &str) -> Result<()> {
        self.conn
            .execute(
                "INSERT INTO kv(k,v) VALUES(?1,?2) ON CONFLICT(k) DO UPDATE SET v=?2",
                params![k, v],
            )
            .map_err(|e| AppError::Storage(e.to_string()))?;
        Ok(())
    }

    pub fn watch_add(&self, source: &str, symbol: &str, name: &str) -> Result<()> {
        self.conn
            .execute(
                "INSERT OR REPLACE INTO watchlist(source,symbol,name) VALUES(?1,?2,?3)",
                params![source, symbol, name],
            )
            .map_err(|e| AppError::Storage(e.to_string()))?;
        Ok(())
    }

    pub fn watch_remove(&self, source: &str, symbol: &str) -> Result<()> {
        self.conn
            .execute(
                "DELETE FROM watchlist WHERE source=?1 AND symbol=?2",
                params![source, symbol],
            )
            .map_err(|e| AppError::Storage(e.to_string()))?;
        Ok(())
    }

    pub fn watch_list(&self) -> Result<Vec<(String, String, String)>> {
        let mut stmt = self
            .conn
            .prepare("SELECT source,symbol,name FROM watchlist")
            .map_err(|e| AppError::Storage(e.to_string()))?;
        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2).unwrap_or_default(),
                ))
            })
            .map_err(|e| AppError::Storage(e.to_string()))?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| AppError::Storage(e.to_string()))?);
        }
        Ok(out)
    }

    pub fn drawings_all(&self) -> Result<Vec<String>> {
        let mut stmt = self
            .conn
            .prepare("SELECT data FROM drawings")
            .map_err(|e| AppError::Storage(e.to_string()))?;
        let rows = stmt
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(|e| AppError::Storage(e.to_string()))?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| AppError::Storage(e.to_string()))?);
        }
        Ok(out)
    }

    pub fn drawings_save(&self, id: &str, data: &str) -> Result<()> {
        self.conn
            .execute(
                "INSERT INTO drawings(id,data) VALUES(?1,?2) ON CONFLICT(id) DO UPDATE SET data=?2",
                params![id, data],
            )
            .map_err(|e| AppError::Storage(e.to_string()))?;
        Ok(())
    }

    pub fn drawings_clear(&self) -> Result<()> {
        self.conn
            .execute("DELETE FROM drawings", [])
            .map_err(|e| AppError::Storage(e.to_string()))?;
        Ok(())
    }
}

fn dirs_home() -> PathBuf {
    std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."))
}
