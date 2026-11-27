import type { AppConfig, SourceInfo } from "../types";

export interface SettingsCallbacks {
  onChange: (cfg: AppConfig) => void;
  onRealtimeChange: () => void;
  onClearDrawings: () => void;
  onUndo: () => void;
}

const PERIODS = [
  { v: "1", label: "1分钟" },
  { v: "5", label: "5分钟" },
  { v: "15", label: "15分钟" },
  { v: "30", label: "30分钟" },
  { v: "60", label: "60分钟" },
  { v: "101", label: "日K" },
  { v: "102", label: "周K" },
  { v: "103", label: "月K" },
];

export class SettingsPanel {
  private root: HTMLElement;
  private cfg: AppConfig;
  private sources: SourceInfo[];
  private cb: SettingsCallbacks;

  constructor(root: HTMLElement, cfg: AppConfig, sources: SourceInfo[], cb: SettingsCallbacks) {
    this.root = root;
    this.cfg = cfg;
    this.sources = sources.length ? sources : [{ id: "eastmoney", name: "东方财富", free: true, needs_key: false, markets: [] }];
    this.cb = cb;
    this.render();
  }

  setConfig(cfg: AppConfig) {
    this.cfg = cfg;
    this.render();
  }

  private update(patch: Partial<AppConfig>) {
    this.cfg = { ...this.cfg, ...patch };
    this.cb.onChange(this.cfg);
  }

  private render() {
    const c = this.cfg;
    const periodOpts = PERIODS.map(
      (p) => `<option value="${p.v}" ${p.v === c.period ? "selected" : ""}>${p.label}</option>`,
    ).join("");
    const sourceOpts = this.sources
      .map((s) => `<option value="${s.id}" ${s.id === c.source ? "selected" : ""}>${s.name}${s.free ? "（免费）" : "（付费）"}</option>`)
      .join("");
    const inds = ["MA5", "MA10", "MA20", "MA60"];
    const indChecks = inds
      .map((n) => `<label class="chk"><input type="checkbox" data-ind="${n}" ${c.indicators.includes(n) ? "checked" : ""}>${n}</label>`)
      .join("");

    this.root.innerHTML = `
      <div class="panel-head">
        <span>设置</span>
        <button class="icon-btn" id="set-close">×</button>
      </div>
      <div class="panel-body">
        <section>
          <h4>数据源与标的</h4>
          <label class="row"><span>数据源</span><select id="set-source">${sourceOpts}</select></label>
          <label class="row"><span>代码</span><input id="set-symbol" value="${esc(c.symbol)}" placeholder="如 1.600519 / BTCUSDT"></label>
          <label class="row"><span>周期</span><select id="set-period">${periodOpts}</select></label>
        </section>
        <section>
          <h4>外观</h4>
          <label class="row"><span>主题</span><select id="set-theme">
            <option value="em-dark" ${c.theme === "em-dark" ? "selected" : ""}>东财经典（黑）</option>
            <option value="em-light" ${c.theme === "em-light" ? "selected" : ""}>东财经典（白）</option>
          </select></label>
          <label class="row"><span>倒着看K线</span><input type="checkbox" id="set-reverse" ${c.reverse ? "checked" : ""}></label>
          <label class="row"><span>成交量副图</span><input type="checkbox" id="set-volume" ${c.showVolume ? "checked" : ""}></label>
        </section>
        <section>
          <h4>实时行情</h4>
          <label class="row"><span>方式</span><select id="set-realtime">
            <option value="websocket" ${c.realtime === "websocket" ? "selected" : ""}>WebSocket（币安）</option>
            <option value="poll" ${c.realtime === "poll" ? "selected" : ""}>定时轮询（东财）</option>
            <option value="off" ${c.realtime === "off" ? "selected" : ""}>关闭</option>
          </select></label>
          <label class="row"><span>轮询秒数</span><input type="number" id="set-poll" min="1" max="60" value="${c.pollSeconds}"></label>
        </section>
        <section>
          <h4>指标</h4>
          <div class="chk-group">${indChecks}</div>
        </section>
        <section>
          <h4>多通道平行线</h4>
          <label class="row"><span>通道条数 n</span><input type="number" id="set-chn" min="1" max="20" value="${c.channelCount}"></label>
          <label class="row"><span>间距 %</span><input type="number" id="set-chg" step="0.1" min="0.1" value="${c.channelGapPct}"></label>
          <p class="hint">选“通道”工具后在图上点两下确定基准斜率，自动生成 n 条平行线。</p>
        </section>
        <section>
          <h4>付费源密钥（可选）</h4>
          <label class="row"><span>API Key</span><input id="set-key" value="${esc(c.apiKey)}" placeholder="留空则只用免费源"></label>
          <label class="row"><span>API Secret</span><input id="set-secret" type="password" value="${esc(c.apiSecret)}"></label>
        </section>
        <section>
          <h4>画线</h4>
          <div class="btn-row">
            <button id="set-undo" class="ghost">撤销一笔</button>
            <button id="set-clear" class="ghost danger">清空画线</button>
          </div>
        </section>
      </div>`;

    const q = <T extends HTMLElement>(id: string) => this.root.querySelector<T>(`#${id}`)!;
    q("set-close").onclick = () => this.root.classList.remove("open");
    q("set-source").onchange = (e) => this.update({ source: (e.target as HTMLSelectElement).value as AppConfig["source"] });
    q("set-symbol").onchange = (e) => this.update({ symbol: (e.target as HTMLInputElement).value });
    q("set-period").onchange = (e) => this.update({ period: (e.target as HTMLSelectElement).value });
    q("set-theme").onchange = (e) => this.update({ theme: (e.target as HTMLSelectElement).value as AppConfig["theme"] });
    q("set-reverse").onchange = (e) => this.update({ reverse: (e.target as HTMLInputElement).checked });
    q("set-volume").onchange = (e) => this.update({ showVolume: (e.target as HTMLInputElement).checked });
    q("set-realtime").onchange = (e) => {
      this.update({ realtime: (e.target as HTMLSelectElement).value as AppConfig["realtime"] });
      this.cb.onRealtimeChange();
    };
    q("set-poll").onchange = (e) => {
      this.update({ pollSeconds: parseInt((e.target as HTMLInputElement).value) || 5 });
      this.cb.onRealtimeChange();
    };
    q("set-chn").onchange = (e) => this.update({ channelCount: parseInt((e.target as HTMLInputElement).value) || 3 });
    q("set-chg").onchange = (e) => this.update({ channelGapPct: parseFloat((e.target as HTMLInputElement).value) || 2 });
    q("set-key").onchange = (e) => this.update({ apiKey: (e.target as HTMLInputElement).value });
    q("set-secret").onchange = (e) => this.update({ apiSecret: (e.target as HTMLInputElement).value });
    q("set-undo").onclick = () => this.cb.onUndo();
    q("set-clear").onclick = () => this.cb.onClearDrawings();
    this.root.querySelectorAll<HTMLInputElement>("[data-ind]").forEach((el) => {
      el.onchange = () => {
        const set = new Set(this.cfg.indicators);
        const n = el.dataset.ind!;
        el.checked ? set.add(n) : set.delete(n);
        this.update({ indicators: [...set] });
      };
    });
  }

  toggle() {
    this.root.classList.toggle("open");
  }
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]!));
}
