import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  AreaSeries,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
  type Logical,
} from "lightweight-charts";
import type { Candle } from "../types";
import { chartOptions, candleStyle, type ThemeName } from "./theme";

export type ChartKind = "kline" | "timeline";

export class ChartEngine {
  chart: IChartApi;
  candleSeries!: ISeriesApi<"Candlestick">;
  volumeSeries!: ISeriesApi<"Histogram">;
  lineSeries!: ISeriesApi<"Area">;
  maSeries: Map<string, ISeriesApi<"Line">> = new Map();
  theme: ThemeName;
  kind: ChartKind = "kline";
  private container: HTMLElement;
  private all: Candle[] = [];
  private reverse = false;

  constructor(container: HTMLElement, theme: ThemeName) {
    this.container = container;
    this.theme = theme;
    this.chart = createChart(container, chartOptions(theme) as Parameters<typeof createChart>[1]);

    this.buildSeries();
  }

  private buildSeries() {
    const cs = candleStyle(this.theme);
    this.candleSeries = this.chart.addSeries(CandlestickSeries, {
      ...cs,
      priceLineVisible: true,
      lastValueVisible: true,
    });
    this.volumeSeries = this.chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "vol",
    });
    this.chart.priceScale("vol").applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });
    this.lineSeries = this.chart.addSeries(AreaSeries, {
      lineColor: "#2288dd",
      topColor: "rgba(34,136,221,0.25)",
      bottomColor: "rgba(34,136,221,0.01)",
      visible: false,
    });
  }

  setKind(kind: ChartKind) {
    this.kind = kind;
    const isK = kind === "kline";
    this.candleSeries.applyOptions({ visible: isK });
    this.volumeSeries.applyOptions({ visible: isK });
    this.maSeries.forEach((s) => s.applyOptions({ visible: isK }));
    this.lineSeries.applyOptions({ visible: !isK });
  }

  setTheme(theme: ThemeName) {
    this.theme = theme;
    this.chart.applyOptions(chartOptions(theme) as NonNullable<Parameters<typeof createChart>[1]>);
    this.candleSeries.applyOptions(candleStyle(theme));
  }

  setReverse(reverse: boolean) {
    this.reverse = reverse;
    this.render();
  }

  isReverse() {
    return this.reverse;
  }

  /** 设置全量数据；reverse=true 时最新在最左（时间轴倒序显示） */
  setData(data: Candle[]) {
    // 按时间升序归一化
    const sorted = [...data].sort((a, b) => a.time - b.time);
    // 去重
    this.all = sorted.filter((c, i) => i === 0 || c.time !== sorted[i - 1].time);
    this.render();
    this.chart.timeScale().fitContent();
  }

  /** 向左加载更早历史：合并后重绘，保留当前视窗 */
  prependHistory(older: Candle[]) {
    if (!older.length) return;
    const existing = new Set(this.all.map((c) => c.time));
    // 只统计真正新增的根数，重复数据不参与视窗平移
    const added = older.filter((c) => !existing.has(c.time)).length;
    if (added === 0) return;

    const map = new Map<number, Candle>();
    older.forEach((c) => map.set(c.time, c));
    this.all.forEach((c) => map.set(c.time, c));
    const sorted = [...map.values()].sort((a, b) => a.time - b.time);
    const range = this.chart.timeScale().getVisibleLogicalRange();
    this.all = sorted;
    this.render();
    if (range) {
      this.chart.timeScale().setVisibleLogicalRange({
        from: (range.from as number) + added,
        to: (range.to as number) + added,
      } as LogicalRange);
    }
  }

  get earliestTime() {
    return this.all.length ? this.all[0].time : 0;
  }

  get count() {
    return this.all.length;
  }

  getCandle(time: number): Candle | undefined {
    return this.all.find((c) => c.time === time);
  }

  get candles() {
    return this.all;
  }

  /** 价格<->坐标转换，供画线工具使用 */
  priceToCoord(price: number): number | null {
    return this.candleSeries.priceToCoordinate(price);
  }
  coordToPrice(y: number): number | null {
    return this.candleSeries.coordinateToPrice(y);
  }
  timeToCoord(time: number): number | null {
    return this.chart.timeScale().timeToCoordinate(time as UTCTimestamp);
  }
  coordToTime(x: number): number | null {
    const logical = this.chart.timeScale().coordinateToLogical(x);
    if (logical == null) return null;
    const idx = Math.round(logical as number);
    const src = this.reverse ? [...this.all].reverse() : this.all;
    const c = src[Math.max(0, Math.min(src.length - 1, idx))];
    return c ? c.time : null;
  }

  private render() {
    const src = this.reverse ? [...this.all].reverse() : this.all;

    // LWC 要求时间轴升序，倒序时无法直接用 time 值，改用一个映射策略：
    // 倒序模式下用 logical index 重映射到连续时间轴（每天 +1 秒，保证唯一且升序）
    if (this.reverse) {
      const base = src.length ? src[src.length - 1].time : 0;
      const mapped = src.map((c, i) => ({ ...c, time: base + i }));
      this.applyCandles(mapped);
      this.applyVolume(mapped);
      this.applyArea(mapped);
      this.recomputeMA(mapped);
      this.timeRemap = (t: number) => {
        const idx = src.findIndex((c) => c.time === t);
        return idx >= 0 ? base + idx : t;
      };
    } else {
      this.applyCandles(src);
      this.applyVolume(src);
      this.applyArea(src);
      this.recomputeMA(src);
      this.timeRemap = (t: number) => t;
    }
  }

  timeRemap: (t: number) => number = (t) => t;

  private applyCandles(data: Candle[]) {
    this.candleSeries.setData(
      data.map((c) => ({
        time: c.time as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      })),
    );
  }

  private applyVolume(data: Candle[]) {
    this.volumeSeries.setData(
      data.map((c) => ({
        time: c.time as UTCTimestamp,
        value: c.volume,
        color: c.close >= c.open ? "rgba(240,75,75,0.5)" : "rgba(18,184,134,0.5)",
      })),
    );
  }

  private applyArea(data: Candle[]) {
    this.lineSeries.setData(
      data.map((c) => ({ time: c.time as UTCTimestamp, value: c.close })),
    );
  }

  setIndicators(names: string[]) {
    names.forEach((n) => {
      if (!this.maSeries.has(n)) {
        const s = this.chart.addSeries(LineSeries, {
          lineWidth: 1,
          color: maColor(n),
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        });
        this.maSeries.set(n, s);
      }
    });
    this.maSeries.forEach((s, n) => {
      if (!names.includes(n)) {
        this.chart.removeSeries(s);
        this.maSeries.delete(n);
      }
    });
    this.recomputeMA(this.reverse ? [...this.all].reverse() : this.all);
  }

  private recomputeMA(data: Candle[]) {
    this.maSeries.forEach((series, name) => {
      const period = parseInt(name.replace(/\D/g, ""), 10) || 5;
      const out: { time: UTCTimestamp; value: number }[] = [];
      let sum = 0;
      for (let i = 0; i < data.length; i++) {
        sum += data[i].close;
        if (i >= period) sum -= data[i - period].close;
        if (i >= period - 1) {
          out.push({ time: data[i].time as UTCTimestamp, value: sum / period });
        }
      }
      series.setData(out);
    });
  }

  /** 实时更新最后一根 K 线（增量，避免全量 setData） */
  updateLast(close: number, high: number, low: number, volume: number) {
    if (!this.all.length) return;
    const last = this.all[this.all.length - 1];
    last.close = close;
    last.high = Math.max(last.high, high);
    last.low = Math.min(last.low, low);
    last.volume = volume;
    const t = last.time as UTCTimestamp;
    this.candleSeries.update({ time: t, open: last.open, high: last.high, low: last.low, close: last.close });
    this.volumeSeries.update({
      time: t,
      value: volume,
      color: last.close >= last.open ? "rgba(240,75,75,0.5)" : "rgba(18,184,134,0.5)",
    });
    this.recomputeMA(this.reverse ? [...this.all].reverse() : this.all);
  }

  fit() {
    this.chart.timeScale().fitContent();
  }

  scrollToRealtime() {
    this.chart.timeScale().scrollToRealTime();
  }

  resize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w && h) this.chart.applyOptions({ width: w, height: h });
  }

  /** 画线工具激活时禁用图表拖动，避免画线时图表跟着滚动 */
  setChartInteractive(enabled: boolean) {
    this.chart.applyOptions({
      handleScroll: {
        mouseWheel: enabled,
        pressedMouseMove: enabled,
        horzTouchDrag: enabled,
        vertTouchDrag: false,
      },
      handleScale: {
        axisPressedMouseMove: enabled,
        axisDoubleClickReset: enabled,
        mouseWheel: enabled,
        pinch: enabled,
      },
    });
  }

  subscribeVisibleRange(cb: () => void) {
    this.chart.timeScale().subscribeVisibleLogicalRangeChange(cb);
  }

  destroy() {
    this.chart.remove();
  }
}

interface LogicalRange {
  from: Logical;
  to: Logical;
}

function maColor(name: string): string {
  const n = parseInt(name.replace(/\D/g, ""), 10) || 5;
  return ({ 5: "#f5a623", 10: "#4a90e2", 20: "#bd10e0", 60: "#7ed321" } as Record<number, string>)[n] ?? "#888";
}
