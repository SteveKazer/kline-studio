export type ThemeName = "em-dark" | "em-light";

// 东财经典配色：红涨绿跌
export const UP = "#f04b4b";
export const DOWN = "#12b886";
export const UP_BORDER = "#f04b4b";
export const DOWN_BORDER = "#12b886";

interface Palette {
  background: string;
  text: string;
  grid: string;
  crosshair: string;
  crosshairLabelBg: string;
  scaleBorder: string;
  up: string;
  down: string;
}

const palettes: Record<ThemeName, Palette> = {
  "em-dark": {
    background: "#16171c",
    text: "#d6d6d6",
    grid: "#2a2b31",
    crosshair: "#8a8d99",
    crosshairLabelBg: "#3a3b42",
    scaleBorder: "#2a2b31",
    up: UP,
    down: DOWN,
  },
  "em-light": {
    background: "#ffffff",
    text: "#333333",
    grid: "#eceef1",
    crosshair: "#909399",
    crosshairLabelBg: "#606266",
    scaleBorder: "#e6e8eb",
    up: UP,
    down: DOWN,
  },
};

export function palette(name: ThemeName): Palette {
  return palettes[name] ?? palettes["em-dark"];
}

export function chartOptions(name: ThemeName): Record<string, unknown> {
  const p = palette(name);
  return {
    layout: {
      background: { color: p.background },
      textColor: p.text,
      fontSize: 12,
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei', sans-serif",
    },
    grid: {
      vertLines: { color: p.grid },
      horzLines: { color: p.grid },
    },
    crosshair: {
      vertLine: {
        color: p.crosshair,
        style: 3,
        labelBackgroundColor: p.crosshairLabelBg,
      },
      horzLine: {
        color: p.crosshair,
        style: 3,
        labelBackgroundColor: p.crosshairLabelBg,
      },
    },
    rightPriceScale: {
      borderColor: p.scaleBorder,
      scaleMargins: { top: 0.08, bottom: 0.24 },
    },
    timeScale: {
      borderColor: p.scaleBorder,
      timeVisible: true,
      secondsVisible: false,
      rightOffset: 6,
      barSpacing: 8,
    },
    handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
    handleScale: { axisPressedMouseMove: true, mouseWheel: true, pinch: true, axisDoubleClickReset: true },
  };
}

export function candleStyle(name: ThemeName) {
  const p = palette(name);
  return {
    upColor: p.up,
    downColor: p.down,
    borderUpColor: p.up,
    borderDownColor: p.down,
    wickUpColor: p.up,
    wickDownColor: p.down,
  };
}
