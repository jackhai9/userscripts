# Tampermonkey Scripts

<p align="center">
  <img src="assets/logo.png" alt="Tampermonkey Scripts logo" width="180" />
</p>

<p align="center">
  简体中文 | <a href="README.md">English</a>
</p>

![Tampermonkey](https://img.shields.io/badge/Tampermonkey-userscripts-00485b)
![JavaScript](https://img.shields.io/badge/JavaScript-ESM-f1e05a)
![Binance](https://img.shields.io/badge/Binance-Futures%20tools-f0b90b)
![Tests](https://img.shields.io/badge/Tests-node%20--test-111133)

一组面向真实工作流的浏览器 userscripts，主要覆盖 Binance 合约交易辅助、链上/行情数据面板、页面定时刷新和 m3u8 媒体下载。

这个仓库是统一分发入口，目标是避免多仓库双维护：每个脚本只有一个“源码真源仓库”，公开安装入口统一指向 `scripts/*.user.js`。

## 适合谁

- 使用 Tampermonkey 管理浏览器脚本。
- 需要在 Binance 合约页面叠加交易辅助、行情数据或估值信息。
- 需要把重复页面操作、数据查看、媒体导出流程做成可维护脚本。
- 希望脚本保持可读、非压缩、非混淆，方便审计和二次修改。

## 安全说明

- 脚本源码公开可读，生成产物保留为非压缩文件。
- Binance 相关脚本不保存 API key，不请求提现权限。订单簿脚本会替你确认两种币安弹窗：从面板撤销当前合约的基础委托，以及普通点击「划转」后由脚本填好的 USDT 划转（按住 Option/Alt 点击则由你确认）。
- 下单辅助脚本只在 Binance futures 页面生效；使用前请先用小金额和非关键仓位验证行为。
- Tampermonkey 安装时请确认 `@updateURL` / `@downloadURL` 指向本仓库 raw 地址。

## 安装入口

| 脚本 | 适用场景 | 说明 | 源码真源 | 安装 |
|---|---|---|---|---|
| 【自写】Binance Strategy 29 布林带信号 | Binance Futures | 标注本地图表信号，并通过共享网关显示服务端跨周期汇总 | 本仓库 | [安装][install-binance-strategy29-bollinger] |
| Binance Strategy 31 放量信号 | Binance Futures | 在服务端确认的前红后绿、绿 K 放量形态下方画上涨箭头 | 本仓库 | [安装](https://raw.githubusercontent.com/jackhai9/userscripts/main/scripts/binance-strategy31-volume-reversal.user.js) |
| 【自写】Binance 订单簿单击下单 | Binance Futures | 单击订单簿价格，按当前开仓/平仓 tab 自动填数量并执行下单，内置数量倍率面板 | 本仓库 | [`点击安装`][install-binance-orderbook-trade] |
| 【自写】Binance 合约交易数据面板 | Binance Futures | 在合约交易页面叠加浮动面板，定时拉取交易数据（持仓量、多空比、资金费率等）并显示当前值 + 多空信号 | 本仓库 | [`点击安装`][install-binance-trading-data] |
| 【自写】Binance CoinMarketCap 数据面板 | Binance Futures | 在 Binance 合约页面显示当前币种的 CoinMarketCap 估值、供应量和流动性数据 | 本仓库 | [`点击安装`][install-binance-coinmarketcap-data] |
| 【自写】Binance Strategy 27 事件标注（CorsairQuant 信号客户端） | Binance Futures | 标注 Strategy27 事件，保存共享网关配置并为 Strategy29 和 Strategy31 提供只读连接 | 本仓库 | [`点击安装`][install-binance-strategy27-events] |
| 【自写】定时刷新指定页面 | Any page | 指定页面按设定时间自动刷新 | 本仓库 | [`点击安装`][install-auto-refresh] |
| 【自写】CoinMarketCap 估值口径命名 | CoinMarketCap | 在中文币种页面左上角统计区标注并高亮流通市值和 FDV / 总估值 | 本仓库 | [`点击安装`][install-coinmarketcap-valuation-helper] |
| 【改写】m3u8-downloader | Video pages | m3u8 下载增强脚本，仅在白名单视频站启用 | 本仓库 | [`点击安装`][install-m3u8] |

## 重点脚本

### Binance 订单簿单击下单

- 根据当前开仓/平仓 tab 自动识别操作方向。
- 支持数量倍率面板，减少重复输入。
- 内置图表画线写入过滤：内容未变化的画线不再重复写入浏览器数据库，无需额外安装脚本。
- 处理订单簿价格精度、可用数量、当前委托和阶梯挂单相关边界。
- 适合高频查看盘口、需要快速提交限价单的手动交易场景。

### Binance 合约交易数据面板

- 聚合持仓量、多空比、资金费率、basis 等合约数据。
- 使用浮动面板展示当前值和多空信号。
- 适合在交易页面内快速判断市场结构，不需要频繁切换数据网站。

### Binance CorsairQuant 信号客户端

- 只通过 SSH 本地转发读取带认证的本机网关。
- 保存一份私有网关配置供 Strategy27 与 Strategy29 共用；Strategy29 管理自己的汇总面板。
- 不在 Chrome 中新增 Binance 行情 WebSocket，也不使用 Binance API Key。
- 在匹配币种的一秒图表上绘制数量和保留时间均受限的事件标记及四力客观备注。

网关把 CorsairQuant 服务端算好的信号送到浏览器。组件关系、三个端口的含义、请求流程和配置步骤见 [信号网关架构与使用说明](docs/signal-gateway-architecture.zh-CN.md)。

### m3u8-downloader

- 针对白名单视频站增强 m3u8 识别和导出。
- 支持 Brooks 媒体索引、失败重试、暂停/继续状态和 active runtime 计时。
- 适合把重复下载流程沉淀成可复用脚本。

## Chrome 扩展与配套工具

| 工具 | 类型 | 位置 | 说明 |
|---|---|---|---|
| Bookmark Batch Fixer | Chrome 扩展（MV3） | [`scripts/bookmark-fixer-extension/`](scripts/bookmark-fixer-extension/) | 书签批量修复扩展：支持导出 HTML 灾备备份、浏览器实时扫描死链与安全 HTTP→HTTPS 升级（内置 SPA 404 / 鉴权平台 404 / 私网地址保护）、审核结果与勾选状态持久化防刷新丢失、按原因筛选、原地重测、按当前标签页安全执行以及变更日志 JSON 回滚 |
| Brooks 媒体同步 CLI | Node 脚本 | `scripts/brooks-media-{import-index,audit,download}.mjs` | 配合 `m3u8-downloader` 使用的本地导入、审计与下载工具（见 [Brooks 同步手册](docs/brooks-media-sync-workflow.md)） |
| 展示站（`3535267.xyz`） | 静态站点 | [`site/`](site/README.md) | Binance 油猴脚本双语展示站与离线数据面板演示 |

安装 **Bookmark Batch Fixer** 扩展：在 Chrome 打开 `chrome://extensions`，开启右上角「开发者模式」，点击「加载已解压的扩展程序」并选择 `scripts/bookmark-fixer-extension/` 目录。

## 本地开发

```bash
npm install
npm test
```

构建全部已迁移脚本：

```bash
npm run build:userscripts
```

只构建 Binance 脚本：

```bash
npm run build:binance-userscripts
```

## 维护规则

1. 同一脚本只允许一个真源仓库改代码。
2. `src/binance-orderbook-trade/`、`src/binance-trading-data/`、`src/binance-coinmarketcap-data/`、`src/binance-strategy27-events/`、`src/binance-strategy29-bollinger/`、`src/binance-strategy31-volume-reversal/`、`src/m3u8-downloader/` 是对应脚本的开发真源。
3. 公开安装入口仍是生成后的 `scripts/*.user.js`；修改对应 `src/` 后运行 `npm run build:binance-userscripts` 或单脚本 build 命令。
4. 非真源仓库只放安装链接，不复制脚本源码。
5. 行为变更时递增 `@version`；纯文档变更不需要 bump，并保留 `@updateURL/@downloadURL` 指向真源 raw 地址。
6. Tampermonkey 统一用安装链接重装，不在面板里手改代码。

开发手册：

- [信号网关架构、用途与使用说明](docs/signal-gateway-architecture.zh-CN.md)
- [Binance orderbook trade development](docs/binance-orderbook-trade-development.md)
- [Binance orderbook UI automation](docs/binance-orderbook-trade-ui-automation.md)
- [Userscript validation and maintenance](docs/userscript-validation.md)
- [Binance Strategy 27 event annotations](docs/binance-strategy27-events-development.md)
- [Binance Strategy 29 Bollinger signals](docs/binance-strategy29-bollinger-development.md)
- [Binance Strategy 31 volume reversal](docs/binance-strategy31-volume-reversal-development.md)
- [Brooks media sync workflow](docs/brooks-media-sync-workflow.md)

[install-binance-orderbook-trade]: https://raw.githubusercontent.com/jackhai9/userscripts/main/scripts/binance-orderbook-trade.user.js
[install-binance-strategy29-bollinger]: https://raw.githubusercontent.com/jackhai9/userscripts/main/scripts/binance-strategy29-bollinger.user.js
[install-binance-trading-data]: https://raw.githubusercontent.com/jackhai9/userscripts/main/scripts/binance-trading-data.user.js
[install-binance-coinmarketcap-data]: https://raw.githubusercontent.com/jackhai9/userscripts/main/scripts/binance-coinmarketcap-data.user.js
[install-binance-strategy27-events]: https://raw.githubusercontent.com/jackhai9/userscripts/main/scripts/binance-strategy27-events.user.js
[install-auto-refresh]: https://raw.githubusercontent.com/jackhai9/userscripts/main/scripts/auto_refresh.user.js
[install-coinmarketcap-valuation-helper]: https://raw.githubusercontent.com/jackhai9/userscripts/main/scripts/coinmarketcap-valuation-helper.user.js
[install-m3u8]: https://raw.githubusercontent.com/jackhai9/userscripts/main/scripts/m3u8-downloader.user.js
