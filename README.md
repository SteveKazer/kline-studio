# K线工坊

轻量桌面端金融画图工具。Tauri 2（Rust 内核）+ Lightweight Charts v5，红涨绿跌东财配色，三端构建。

## 功能

- **画图**：K线/分时、成交量、MA 指标、十字光标、缩放拖拽
- **无限回溯**：滚动到最左自动加载更早历史，不受“只能看某段时间”限制
- **画线工具**：趋势线、水平线、射线、矩形、斐波那契、画笔
- **多通道平行线**（特色）：设置 n 条通道与间距百分比，点两下确定基准斜率即生成 n 条平行线，锚定历史时间精准回溯
- **数据源可插拔**：`MarketDataProvider` trait + 注册表，新增源只需实现一个 trait
  - 东方财富（A股/港股，免费无 Key）
  - 币安 Binance（加密货币，REST + WebSocket 实时）
  - 付费源预留：设置里填 API Key/Secret
- **双主题**：东财经典黑 / 白
- **倒着看K线**：设置里开关（最新在左）
- **本地存储**：SQLite 保存配置、自选、画线

## 目录结构

```
src/                  前端 TypeScript
  chart/engine.ts     图表引擎（数据、指标、回溯、坐标换算）
  chart/theme.ts      东财双主题配色
  drawing/tools.ts    画线工具 + 多通道平行线
  ui/settings.ts      设置面板
  api.ts              Tauri 命令封装 + 浏览器 mock
src-tauri/src/
  sources/mod.rs      数据源 trait + 注册表（扩展点）
  sources/eastmoney.rs 东财实现
  sources/binance.rs   币安实现
  models.rs / error.rs / store.rs / lib.rs
.github/workflows/
  ci.yml              三端编译检查
  release.yml         tag 触发三端安装包发布
```

## 本地启动

前置：
- Node 22+、pnpm 10+
- Rust stable（安装：`rustup toolchain install stable`，国内可用 `RUSTUP_DIST_SERVER=https://mirrors.ustc.edu.cn/rust-static`）
- **Windows 必须装 Visual Studio Build Tools 的「C++ 生成工具」**（提供 MSVC `link.exe`，否则 `cargo check` 会链接失败；GitHub Actions 的 runner 已自带，无需担心）
- Windows 还需 WebView2 Runtime；Linux 需 `libwebkit2gtk-4.1-dev` 等（见 CI 配置）

> 若只想看界面：`pnpm dev` 纯浏览器预览，用 mock 数据，无需 Rust / VS 构建工具。

```bash
pnpm install
pnpm tauri dev        # 桌面开发（需 Rust）
pnpm dev              # 纯浏览器预览（mock 数据，无需 Rust）
pnpm build            # 前端类型检查 + 构建
```

打包：`pnpm tauri build`

## 接入新数据源

1. 在 `src-tauri/src/sources/` 新建模块，实现 `MarketDataProvider`（info/search/candles/quote）
2. 在 `sources/mod.rs` 的 `registry()` 注册一行
3. 前端无需改动，数据源列表自动出现

## Git 与发布

```bash
git init
git remote add origin <你的仓库地址>
git add . && git commit -m "init: kline studio"
git push -u origin main
# 打版本标签触发三端构建发布
git tag v0.1.0 && git push origin v0.1.0
```

CI 与创新源密钥：付费源 Key 只在设置里本地保存，不进代码库。
