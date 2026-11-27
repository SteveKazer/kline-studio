import { createSeriesMarkers, type ISeriesApi, type SeriesMarker, type UTCTimestamp, type Time, type ISeriesMarkersPluginApi } from "lightweight-charts";
import type { ChartEngine } from "../chart/engine";
import type { Drawing, DrawPoint, ToolType } from "../types";

/**
 * 画线工具管理器。
 * 用一层覆盖在图表上的 SVG 绘制所有图形，坐标由图表引擎实时换算，
 * 因此缩放/拖动/历史回溯时画线会自动跟随 K 线。
 * 锚点用 (time, price) 存储，回到历史任意位置都精准锚定。
 */
export class DrawingManager {
  private engine: ChartEngine;
  private series: ISeriesApi<"Candlestick">;
  private svg: SVGSVGElement;
  private drawings: Drawing[] = [];
  private draft: DrawPoint[] = [];
  private tool: ToolType = "cursor";
  private channelCount = 3;
  private channelGapPct = 2;
  private color = "#f5a623";
  private onChange: () => void;
  private markerPlugin: ISeriesMarkersPluginApi<Time>;
  private container: HTMLElement;

  constructor(
    engine: ChartEngine,
    container: HTMLElement,
    onChange: () => void,
  ) {
    this.engine = engine;
    this.series = engine.candleSeries;
    this.container = container;
    this.onChange = onChange;
    this.svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    Object.assign(this.svg.style, {
      position: "absolute",
      inset: "0",
      width: "100%",
      height: "100%",
      pointerEvents: "none",
      zIndex: "5",
    });
    container.appendChild(this.svg);
    this.markerPlugin = createSeriesMarkers(this.series, []);

    // 图表视窗变化时重绘
    engine.subscribeVisibleRange(() => this.render());
    container.addEventListener("mousemove", () => this.render());
    container.addEventListener("mousedown", (e) => this.onDown(e));
    window.addEventListener("resize", () => this.render());
  }

  setTool(tool: ToolType) {
    this.tool = tool;
    this.draft = [];
    // 画线工具激活时冻结图表拖动，光标模式恢复交互
    this.engine.setChartInteractive(tool === "cursor");
    this.render();
  }

  getTool() {
    return this.tool;
  }

  setChannel(count: number, gapPct: number) {
    this.channelCount = Math.max(1, Math.min(20, count));
    this.channelGapPct = gapPct;
    this.render();
  }

  setColor(color: string) {
    this.color = color;
  }

  load(drawings: Drawing[]) {
    this.drawings = drawings;
    this.render();
  }

  all(): Drawing[] {
    return this.drawings;
  }

  clear() {
    this.drawings = [];
    this.draft = [];
    this.render();
    this.onChange();
  }

  undo() {
    this.drawings.pop();
    this.render();
    this.onChange();
  }

  private onDown(e: MouseEvent) {
    if (this.tool === "cursor") return;
    const rect = this.container.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const rawTime = this.engine.coordToTime(x);
    const price = this.engine.coordToPrice(y);
    if (rawTime == null || price == null) return;
    const time = this.engine.timeRemap(rawTime);
    const pt: DrawPoint = { time, price };

    if (this.tool === "brush") {
      this.draft.push(pt);
      this.render();
      if (this.draft.length > 1) this.commit(this.draft.slice());
      return;
    }

    const need = this.tool === "horizontal" ? 1 : 2;
    this.draft.push(pt);
    if (this.draft.length >= need) {
      this.commit(this.draft.slice());
      this.draft = [];
    }
    this.render();
  }

  private commit(points: DrawPoint[]) {
    const d: Drawing = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      tool: this.tool,
      points,
      color: this.color,
      channelCount: this.channelCount,
      channelGapPct: this.channelGapPct,
      visible: true,
    };
    this.drawings.push(d);
    this.onChange();
  }

  /** 把 (time,price) 换算成屏幕坐标 */
  private pt(p: DrawPoint): { x: number; y: number } | null {
    const x = this.engine.timeToCoord(p.time);
    const y = this.engine.priceToCoord(p.price);
    if (x == null || y == null) return null;
    return { x, y };
  }

  private render() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    let html = "";
    for (const d of this.drawings) {
      if (d.visible === false) continue;
      html += this.renderDrawing(d);
    }
    if (this.draft.length) {
      html += this.renderDrawing({
        id: "draft",
        tool: this.tool,
        points: this.draft,
        color: this.color,
        channelCount: this.channelCount,
        channelGapPct: this.channelGapPct,
      });
    }
    this.svg.innerHTML = html;
    this.renderMarkers();
  }

  private renderDrawing(d: Drawing): string {
    const color = d.color;
    if (d.tool === "channel") {
      return this.renderChannel(d);
    }
    if (d.tool === "horizontal") {
      const p = this.pt(d.points[0]);
      if (!p) return "";
      return `<line x1="0" y1="${p.y}" x2="${this.container.clientWidth}" y2="${p.y}" stroke="${color}" stroke-width="1" stroke-dasharray="4 3"/>`;
    }
    if (d.tool === "rect") {
      if (d.points.length < 2) return "";
      const a = this.pt(d.points[0]);
      const b = this.pt(d.points[1]);
      if (!a || !b) return "";
      const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
      const rw = Math.abs(a.x - b.x), rh = Math.abs(a.y - b.y);
      return `<rect x="${x}" y="${y}" width="${rw}" height="${rh}" fill="${color}" fill-opacity="0.08" stroke="${color}" stroke-width="1"/>`;
    }
    if (d.tool === "fib") {
      if (d.points.length < 2) return "";
      const a = this.pt(d.points[0]);
      const b = this.pt(d.points[1]);
      if (!a || !b) return "";
      let out = `<line x1="0" y1="${a.y}" x2="${this.container.clientWidth}" y2="${a.y}" stroke="${color}" stroke-width="1" opacity="0.5"/>`;
      out += `<line x1="0" y1="${b.y}" x2="${this.container.clientWidth}" y2="${b.y}" stroke="${color}" stroke-width="1" opacity="0.5"/>`;
      for (const lvl of [0.236, 0.382, 0.5, 0.618, 0.786]) {
        const y = a.y + (b.y - a.y) * lvl;
        out += `<line x1="0" y1="${y}" x2="${this.container.clientWidth}" y2="${y}" stroke="${color}" stroke-width="1" stroke-dasharray="3 3" opacity="0.7"/>`;
        out += `<text x="4" y="${y - 3}" fill="${color}" font-size="10">${(lvl * 100).toFixed(1)}%</text>`;
      }
      return out;
    }
    // trend / ray / brush
    if (d.points.length < 2) return "";
    const pts = d.points.map((p) => this.pt(p)).filter(Boolean) as { x: number; y: number }[];
    if (pts.length < 2) return "";
    if (d.tool === "ray") {
      const a = pts[0], b = pts[1];
      const dx = b.x - a.x, dy = b.y - a.y;
      const k = dx === 0 ? 0 : dy / dx;
      const farX = k >= 0 ? this.container.clientWidth : 0;
      const farY = a.y + k * (farX - a.x);
      return `<line x1="${a.x}" y1="${a.y}" x2="${farX}" y2="${farY}" stroke="${color}" stroke-width="1.5"/>` + this.dot(a, color);
    }
    const path = pts.map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ");
    return `<path d="${path}" fill="none" stroke="${color}" stroke-width="1.5"/>` +
      this.dot(pts[0], color) + this.dot(pts[pts.length - 1], color);
  }

  /** 多通道：由两个锚点确定中心线斜率，再按价格间隔生成 n 条平行线 */
  private renderChannel(d: Drawing): string {
    if (d.points.length < 2) return "";
    const color = d.color;
    const a = d.points[0], b = d.points[1];
    const pa = this.pt(a), pb = this.pt(b);
    if (!pa || !pb) return "";
    const count = d.channelCount ?? this.channelCount;
    const gapPct = d.channelGapPct ?? this.channelGapPct;
    const midPrice = (a.price + b.price) / 2;
    const gapPrice = midPrice * gapPct / 100;
    let out = "";
    for (let i = 0; i < count; i++) {
      const offset = (i - (count - 1) / 2) * gapPrice;
      const na = { ...a, price: a.price + offset };
      const nb = { ...b, price: b.price + offset };
      const la = this.pt(na), lb = this.pt(nb);
      if (!la || !lb) continue;
      const isCenter = count > 1 && i === Math.floor(count / 2);
      out += `<line x1="${la.x}" y1="${la.y}" x2="${lb.x}" y2="${lb.y}" stroke="${color}" stroke-width="${isCenter ? 2 : 1}" ${isCenter ? "" : 'stroke-dasharray="5 4"'} opacity="${isCenter ? 0.95 : 0.7}"/>`;
    }
    out += this.dot(pa, color) + this.dot(pb, color) + this.dot(this.pt({ time: a.time, price: (a.price + b.price) / 2 })!, color);
    return out;
  }

  private dot(p: { x: number; y: number } | null, color: string): string {
    if (!p) return "";
    return `<circle cx="${p.x}" cy="${p.y}" r="3.5" fill="${color}" stroke="#fff" stroke-width="1"/>`;
  }

  /** 在最新 K 线打标，方便回溯定位画线起点 */
  private renderMarkers() {
    const markers: SeriesMarker<UTCTimestamp>[] = this.drawings
      .filter((d) => d.visible !== false && d.points.length)
      .map((d) => ({
        time: d.points[0].time as UTCTimestamp,
        position: "belowBar" as const,
        color: d.color,
        shape: "circle" as const,
        text: d.tool === "channel" ? "通道" : "",
      }));
    this.markerPlugin.setMarkers(markers.sort((a, b) => Number(a.time) - Number(b.time)));
  }
}
