import "./style.css";
import { api } from "./api";
import { ChartEngine } from "./chart/engine";
import { DrawingManager } from "./drawing/tools";
import { SettingsPanel } from "./ui/settings";
import { DEFAULT_CONFIG, type AppConfig, type Drawing, type ToolType } from "./types";

const app = document.querySelector<HTMLDivElement>("#app")!;

app.innerHTML = `
  <header class="topbar">
    <div class="brand"><span class="logo">K</span>K线工坊</div>
    <div class="symbol-area">
      <button class="icon-btn" id="btn-search" title="搜索标的">⌕</button>
      <div class="symbol-info">
        <span id="sym-name">贵州茅台</span>
        <span id="sym-price" class="price">--</span>
        <span id="sym-change" class="change">--</span>
      </div>
    </div>
    <div class="search-box" id="search-box" hidden>
      <input id="search-input" placeholder="输入代码或名称，如 600519 / BTC" autocomplete="off">
      <div id="search-results"></div>
    </div>
    <nav class="tools" id="tools">
      <button data-tool="cursor" class="active" title="光标">↖</button>
      <button data-tool="trend" title="趋势线">╱</button>
      <button data-tool="horizontal" title="水平线">—</button>
      <button data-tool="ray" title="射线">↗</button>
      <button data-tool="rect" title="矩形">▭</button>
      <button data-tool="fib" title="斐波那契">ƒ</button>
      <button data-tool="brush" title="画笔">✎</button>
      <button data-tool="channel" title="多通道平行线">≋</button>
    </nav>
    <div class="top-actions">
      <span class="status" id="status"></span>
      <button class="icon-btn" id="btn-settings" title="设置">⚙</button>
    </div>
  </header>
  <main class="workspace">
    <div class="chart-wrap" id="chart-wrap">
      <div id="chart"></div>
      <div id="loading" class="loading">加载中…</div>
    </div>
  </main>
  <aside class="settings-panel" id="settings-panel"></aside>
`;

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

async function boot() {
  // 载入配置
  let cfg: AppConfig = { ...DEFAULT_CONFIG };
  const raw = await api.configGet("config");
  if (raw) {
    try {
      cfg = { ...cfg, ...JSON.parse(raw) };
    } catch { /* 忽略损坏配置 */ }
  }

  applyThemeClass(cfg.theme);
  const chartEl = $("#chart");
  const engine = new ChartEngine(chartEl, cfg.theme);
  engine.setReverse(cfg.reverse);
  engine.setIndicators(cfg.indicators);

  let drawings: Drawing[] = await api.drawingsAll();

  const drawing = new DrawingManager(
    engine,
    $("#chart-wrap"),
    async () => {
      drawings = drawing.all();
      await Promise.all(drawings.map((d) => api.drawingsSave(d)));
    },
  );
  drawing.setChannel(cfg.channelCount, cfg.channelGapPct);
  drawing.setTool("cursor");
  drawing.load(drawings);

  const settings = new SettingsPanel($("#settings-panel"), cfg, await api.listSources(), {
    onChange: async (newCfg) => {
      const prev = cfg;
      cfg = newCfg;
      await api.configSet("config", JSON.stringify(cfg));
      if (newCfg.theme !== prev.theme) {
        applyThemeClass(newCfg.theme);
        engine.setTheme(newCfg.theme);
      }
      if (newCfg.reverse !== prev.reverse) {
        engine.setReverse(newCfg.reverse);
        drawing.load(drawing.all());
      }
      if (newCfg.channelCount !== prev.channelCount || newCfg.channelGapPct !== prev.channelGapPct) {
        drawing.setChannel(newCfg.channelCount, newCfg.channelGapPct);
      }
      if (JSON.stringify(newCfg.indicators) !== JSON.stringify(prev.indicators)) {
        engine.setIndicators(newCfg.indicators);
      }
      if (
        newCfg.source !== prev.source ||
        newCfg.symbol !== prev.symbol ||
        newCfg.period !== prev.period
      ) {
        await loadData();
        startRealtime();
      }
    },
    onRealtimeChange: () => startRealtime(),
    onClearDrawings: async () => {
      drawing.clear();
      drawings = [];
      await api.drawingsClear();
    },
    onUndo: () => drawing.undo(),
  });

  $("#btn-settings").onclick = () => settings.toggle();

  // 工具按钮
  $("#tools").querySelectorAll<HTMLButtonElement>("[data-tool]").forEach((btn) => {
    btn.onclick = () => {
      $("#tools").querySelectorAll("[data-tool]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      drawing.setTool(btn.dataset.tool as ToolType);
    };
  });

  // 搜索
  const searchBox = $("#search-box");
  const searchInput = $("#search-input") as HTMLInputElement;
  $("#btn-search").onclick = () => {
    searchBox.hidden = !searchBox.hidden;
    if (!searchBox.hidden) searchInput.focus();
  };
  let searchTimer = 0;
  searchInput.oninput = () => {
    clearTimeout(searchTimer);
    searchTimer = window.setTimeout(async () => {
      const kw = searchInput.value.trim();
      const box = $("#search-results");
      if (!kw) { box.innerHTML = ""; return; }
      const list = await api.search(cfg.source, kw);
      box.innerHTML = list.length
        ? list.map((s) => `<div class="search-item" data-symbol="${s.symbol}" data-name="${esc(s.name)}">${esc(s.name)} <span>${s.symbol}</span></div>`).join("")
        : `<div class="search-empty">无结果（浏览器预览模式无搜索）</div>`;
      box.querySelectorAll<HTMLElement>(".search-item").forEach((el) => {
        el.onclick = async () => {
          cfg.symbol = el.dataset.symbol!;
          $("#sym-name").textContent = el.dataset.name!;
          await api.configSet("config", JSON.stringify(cfg));
          settings.setConfig(cfg);
          searchBox.hidden = true;
          await loadData();
        };
      });
    }, 300);
  };

  // 加载数据 + 历史回溯
  let loadingMore = false;
  async function loadData() {
    $("#loading").style.display = "block";
    try {
      const data = await api.candles(cfg.source, cfg.symbol, cfg.period, 1000, 0);
      engine.setData(data);
      engine.fit();
      engine.setIndicators(cfg.indicators);
      drawing.load(drawing.all());
      updateQuote();
    } catch (e) {
      setStatus(`加载失败: ${e}`, true);
    } finally {
      $("#loading").style.display = "none";
    }
  }

  // 滚动到最左时自动加载更早历史（无限回溯）
  engine.subscribeVisibleRange(async () => {
    if (loadingMore || !engine.count) return;
    const range = engine.chart.timeScale().getVisibleLogicalRange();
    if (range && (range.from as number) <= 2) {
      loadingMore = true;
      try {
        const older = await api.candles(cfg.source, cfg.symbol, cfg.period, 1000, engine.earliestTime);
        if (older.length > 1) {
          engine.prependHistory(older);
          drawing.load(drawing.all());
        }
      } finally {
        loadingMore = false;
      }
    }
  });

  // 实时行情
  let ws: WebSocket | null = null;
  let pollTimer = 0;
  function stopRealtime() {
    if (ws) { ws.close(); ws = null; }
    if (pollTimer) { clearInterval(pollTimer); pollTimer = 0; }
  }
  async function updateQuote() {
    const q = await api.quote(cfg.source, cfg.symbol);
    if (!q) return;
    $("#sym-price").textContent = q.price.toFixed(2);
    const chg = $("#sym-change");
    chg.textContent = `${q.change >= 0 ? "+" : ""}${q.change_pct.toFixed(2)}%`;
    chg.className = `change ${q.change >= 0 ? "up" : "down"}`;
  }
  function startRealtime() {
    stopRealtime();
    if (cfg.realtime === "off") { setStatus(""); return; }
    if (cfg.realtime === "poll") {
      setStatus(`轮询 ${cfg.pollSeconds}s`);
      pollTimer = window.setInterval(updateQuote, cfg.pollSeconds * 1000);
    } else if (cfg.realtime === "websocket") {
      if (cfg.source === "binance") {
        const interval = cfg.period === "101" ? "1d" : cfg.period === "60" ? "1h" : `${cfg.period}m`;
        const url = `wss://stream.binance.com:9443/ws/${cfg.symbol.toLowerCase()}@kline_${interval}`;
        try {
          ws = new WebSocket(url);
          ws.onopen = () => setStatus("WS 已连接");
          ws.onmessage = (ev) => {
            const msg = JSON.parse(ev.data);
            if (msg.k) {
              const k = msg.k;
              $("#sym-price").textContent = Number(k.c).toFixed(2);
              engine.updateLast(Number(k.c), Number(k.h), Number(k.l), Number(k.v));
            }
          };
          ws.onclose = () => setStatus("WS 断开");
          ws.onerror = () => setStatus("WS 错误（币安可能需代理）", true);
        } catch {
          setStatus("WS 不可用，回退轮询", true);
          pollTimer = window.setInterval(updateQuote, cfg.pollSeconds * 1000);
        }
      } else {
        // 东财无公开 WS，自动回退轮询
        setStatus("东财回退轮询");
        pollTimer = window.setInterval(updateQuote, cfg.pollSeconds * 1000);
      }
    }
  }

  function setStatus(text: string, warn = false) {
    const el = $("#status");
    el.textContent = text;
    el.className = `status ${warn ? "warn" : ""}`;
  }

  window.addEventListener("resize", () => engine.resize());
  engine.resize();

  await loadData();
  startRealtime();
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]!));
}

function applyThemeClass(theme: AppConfig["theme"]) {
  document.documentElement.classList.toggle("light", theme === "em-light");
}

boot();
