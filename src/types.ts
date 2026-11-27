// 前后端共享的数据契约（与 src-tauri/src/models.rs 一一对应）

export type SourceId = "eastmoney" | "binance" | "twelvedata" | "custom";

export interface Candle {
  time: number; // UNIX 秒
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface Quote {
  symbol: string;
  name: string;
  price: number;
  change: number;
  change_pct: number;
  volume: number;
  timestamp: number;
}

export interface SymbolInfo {
  symbol: string; // 源内部代码，如 1.600519 / BTCUSDT
  name: string;
  market: string;
  source: SourceId;
}

export interface SourceInfo {
  id: SourceId;
  name: string;
  free: boolean;
  needs_key: boolean;
  markets: string[];
}

export interface DrawPoint {
  time: number; // UNIX 秒
  price: number;
}

export type ToolType =
  | "cursor"
  | "trend"
  | "horizontal"
  | "ray"
  | "rect"
  | "fib"
  | "brush"
  | "channel";

export interface Drawing {
  id: string;
  tool: ToolType;
  points: DrawPoint[];
  color: string;
  // 多通道专用
  channelCount?: number;
  channelGapPct?: number;
  visible?: boolean;
}

export interface AppConfig {
  theme: "em-dark" | "em-light";
  source: SourceId;
  symbol: string;
  period: string;
  reverse: boolean; // 倒着看K线（最新在左）
  realtime: "websocket" | "poll" | "off";
  pollSeconds: number;
  showVolume: boolean;
  indicators: string[];
  channelCount: number;
  channelGapPct: number;
  apiKey: string;
  apiSecret: string;
}

export const DEFAULT_CONFIG: AppConfig = {
  theme: "em-dark",
  source: "eastmoney",
  symbol: "1.600519",
  period: "101",
  reverse: false,
  realtime: "websocket",
  pollSeconds: 5,
  showVolume: true,
  indicators: ["MA5", "MA10", "MA20"],
  channelCount: 3,
  channelGapPct: 2,
  apiKey: "",
  apiSecret: "",
};
