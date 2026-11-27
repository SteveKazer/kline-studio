import type { Candle, Drawing, Quote, SourceInfo, SymbolInfo } from "./types";

const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function invoke<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

// 浏览器预览时的假数据，保证界面可独立跑起来；end_time>0 时生成该时间点之前的历史
function mockCandles(n = 300, end_time = 0): Candle[] {
  const out: Candle[] = [];
  const endDay = end_time > 0
    ? Math.floor(end_time / 86400) * 86400 - 86400
    : Math.floor(Date.now() / 86400) * 86400;
  let price = 1500 + Math.abs(Math.sin(endDay / 864000)) * 400;
  for (let i = 0; i < n; i++) {
    const open = price;
    const seed = endDay / 86400 - (n - i);
    const drift = (Math.sin(seed / 9) + Math.sin(seed / 31) * 1.5) * 8;
    const close = open + drift;
    const high = Math.max(open, close) + Math.abs(Math.sin(seed / 4)) * 12;
    const low = Math.min(open, close) - Math.abs(Math.cos(seed / 5)) * 12;
    out.push({
      time: endDay - (n - i) * 86400,
      open,
      high,
      low,
      close,
      volume: 100000 + Math.abs(Math.sin(seed / 7)) * 900000,
    });
    price = close;
  }
  return out;
}

export const api = {
  isTauri,

  async listSources(): Promise<SourceInfo[]> {
    if (!isTauri) {
      return [
        { id: "eastmoney", name: "东方财富", free: true, needs_key: false, markets: ["A股", "港股"] },
        { id: "binance", name: "币安", free: true, needs_key: false, markets: ["加密货币"] },
      ];
    }
    return invoke("list_sources");
  },

  async search(source: string, keyword: string): Promise<SymbolInfo[]> {
    if (!isTauri) return [];
    return invoke("search", { source, keyword });
  },

  async candles(source: string, symbol: string, period: string, limit: number, end_time = 0): Promise<Candle[]> {
    if (!isTauri) return mockCandles(limit, end_time);
    return invoke("candles", { source, symbol, period, limit, end_time });
  },

  async quote(source: string, symbol: string): Promise<Quote | null> {
    if (!isTauri) return null;
    return invoke("quote", { source, symbol });
  },

  async configGet(key: string): Promise<string | null> {
    if (!isTauri) return localStorage.getItem(key);
    return invoke("config_get", { key });
  },

  async configSet(key: string, value: string): Promise<void> {
    if (!isTauri) return localStorage.setItem(key, value);
    return invoke("config_set", { key, value });
  },

  async watchList(): Promise<[string, string, string][]> {
    if (!isTauri) return [];
    return invoke("watch_list");
  },

  async watchAdd(source: string, symbol: string, name: string): Promise<void> {
    if (!isTauri) return;
    return invoke("watch_add", { source, symbol, name });
  },

  async watchRemove(source: string, symbol: string): Promise<void> {
    if (!isTauri) return;
    return invoke("watch_remove", { source, symbol });
  },

  async drawingsAll(): Promise<Drawing[]> {
    if (!isTauri) {
      const raw = localStorage.getItem("drawings");
      return raw ? JSON.parse(raw) : [];
    }
    const strs = await invoke<string[]>("drawings_all");
    return strs.map((s) => JSON.parse(s));
  },

  async drawingsSave(d: Drawing): Promise<void> {
    if (!isTauri) {
      const all = await this.drawingsAll();
      const idx = all.findIndex((x) => x.id === d.id);
      if (idx >= 0) all[idx] = d; else all.push(d);
      localStorage.setItem("drawings", JSON.stringify(all));
      return;
    }
    return invoke("drawings_save", { drawing: d });
  },

  async drawingsClear(): Promise<void> {
    if (!isTauri) return localStorage.removeItem("drawings");
    return invoke("drawings_clear");
  },
};
