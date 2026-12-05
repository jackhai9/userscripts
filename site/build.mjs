/**
 * Builds the static showcase site into site/dist.
 *
 * Versions and install URLs come from the generated install artifacts' metadata, so the page can
 * never advertise a version or address that the repository does not ship.
 *
 * Usage: node site/build.mjs
 */
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { bootPreview, createDataPanelsOfflinePayload } from '../e2e/binance-orderbook/helpers/data-panels-offline.mjs';

const SRC = new URL('./src/', import.meta.url);
const DIST = new URL('./dist/', import.meta.url);
const SCRIPTS = new URL('../scripts/', import.meta.url);
const REPO = 'https://github.com/jackhai9/userscripts';

/** Display order and copy for the scripts the site presents. */
const PRODUCTS = [
  { name: 'binance-orderbook-trade', zh: '订单簿下单', en: 'Orderbook orders', descZh: '单击订单簿价位下单，阶梯挂单与吃单，深度剖面，账户 USDT 再平衡。', descEn: 'One-click orderbook orders, maker and taker ladders, depth profile, USDT account rebalancing.' },
  { name: 'binance-trading-data', zh: '合约数据面板', en: 'Futures data panel', descZh: '持仓量、多空比、主动买卖、基差与资金费率，附历史趋势和方向信号。', descEn: 'Open interest, long/short ratios, taker flow, basis and funding, with history and directional readings.' },
  { name: 'binance-coinmarketcap-data', zh: 'CMC 估值面板', en: 'CMC valuation panel', descZh: '当前合约币种的市值、FDV、解锁、流通与流动性，逐项解读。', descEn: 'Market cap, FDV, unlocks, supply and liquidity for the current contract, each with a reading.' },
  { name: 'binance-strategy27-events', zh: 'Strategy 27 信号客户端', en: 'Strategy 27 signal client', descZh: '逐秒订单流事件标注，并为 Strategy 29 / 31 提供共享的私有网关连接。', descEn: 'Per-second order-flow events, and the shared private gateway connection for Strategy 29 and 31.', gateway: true },
  { name: 'binance-strategy29-bollinger', zh: 'Strategy 29 布林带信号', en: 'Strategy 29 Bollinger signals', descZh: '本地布林带形态标注与服务端跨周期汇总。', descEn: 'Local Bollinger setups on the chart and the server-side cross-timeframe summary.', gateway: true },
  { name: 'binance-strategy31-volume-reversal', zh: 'Strategy 31 放量反转', en: 'Strategy 31 volume reversal', descZh: '服务端确认的放量反转 K 线，以箭头标出。', descEn: 'Server-confirmed higher-volume reversal candles, marked with arrows.', gateway: true },
];

function readMeta(source, key) {
  const value = source.match(new RegExp(`^// @${key}\\s+(.+)$`, 'm'))?.[1]?.trim();
  if (!value) throw new Error(`Missing @${key}`);
  return value;
}

const escapeHtml = (value) => String(value).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function loadProducts() {
  return Promise.all(PRODUCTS.map(async (product) => {
    const source = await readFile(new URL(`${product.name}.user.js`, SCRIPTS), 'utf8');
    const install = readMeta(source, 'downloadURL');
    if (!install.startsWith('https://raw.githubusercontent.com/jackhai9/userscripts/main/scripts/')) throw new Error(`Unexpected install URL for ${product.name}`);
    return { ...product, version: readMeta(source, 'version'), install, lines: source.match(/\n/g).length };
  }));
}

function scriptRow(product) {
  const badge = product.gateway
    ? '<span class="script__badge"><span class="zh">需私有网关</span><span class="en">Private gateway</span></span>'
    : '';
  return `<li class="script">
          <h3 class="script__name"><span class="zh">${escapeHtml(product.zh)}</span><span class="en">${escapeHtml(product.en)}</span><span class="ver">v${escapeHtml(product.version)}</span>${badge}</h3>
          <p class="script__desc"><span class="zh">${escapeHtml(product.descZh)}</span><span class="en">${escapeHtml(product.descEn)}</span></p>
          <div class="script__actions">
            <a class="is-primary" href="${escapeHtml(product.install)}"><span class="zh">安装</span><span class="en">Install</span></a>
            <a href="${REPO}/tree/main/src/${escapeHtml(product.name)}" target="_blank" rel="noopener"><span class="zh">源码</span><span class="en">Source</span></a>
          </div>
        </li>`;
}

/** Google Fonts subsets Noto Serif SC to exactly the Chinese glyphs this page uses. */
function cjkSerifCssUrl(html) {
  const glyphs = [...new Set(html.match(/[　-〿㐀-鿿＀-￯]/gu) || [])].sort().join('');
  return `https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@600&display=swap&text=${encodeURIComponent(glyphs)}`;
}

function demoPage(payload) {
  const safeJson = JSON.stringify(payload).replaceAll('<', '\\u003c');
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; form-action 'none'">
<title>Data panels demo</title>
</head>
<body>
<script type="application/json" id="payload">${safeJson}</script>
<script>
  /* The generated data panels run unchanged against labelled example data; every request is answered locally. */
  const bootPreview = ${bootPreview.toString()};
  const params = new URLSearchParams(location.search);
  const locale = params.get('locale') === 'en' ? 'en' : 'zh-CN';
  const theme = params.get('theme') === 'dark' ? 'dark' : 'light';
  const selection = ['trading', 'cmc'].includes(params.get('selection')) ? params.get('selection') : 'both';
  const payload = JSON.parse(document.getElementById('payload').textContent);
  bootPreview({ ...payload, locale, theme, selection, presentation: 'embed' });

  /* An abstract chart behind the panels gives them their trading-page context; colours are the page tokens. */
  (function drawBackdrop() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 1000 600');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:0;pointer-events:none';
    for (let row = 1; row < 6; row += 1) {
      const line = document.createElementNS(ns, 'line');
      Object.entries({ x1: 0, x2: 1000, y1: row * 100, y2: row * 100, stroke: 'var(--color-Line)', 'stroke-width': 1, 'vector-effect': 'non-scaling-stroke' }).forEach(([k, v]) => line.setAttribute(k, v));
      svg.append(line);
    }
    let seed = 11; let price = 340;
    const random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let index = 0; index < 64; index += 1) {
      const open = price;
      const close = open + (index < 26 ? 5.2 : index < 40 ? -6.5 : 3.4) + (random() - 0.5) * 26;
      const high = Math.min(open, close) - random() * 14;
      const low = Math.max(open, close) + random() * 14;
      const up = close < open;
      const x = 14 + index * 15.4;
      const colour = up ? 'var(--color-Buy)' : 'var(--color-Sell)';
      const wick = document.createElementNS(ns, 'line');
      Object.entries({ x1: x, x2: x, y1: high, y2: low, stroke: colour, 'stroke-width': 1, 'vector-effect': 'non-scaling-stroke', opacity: 0.32 }).forEach(([k, v]) => wick.setAttribute(k, v));
      const body = document.createElementNS(ns, 'rect');
      Object.entries({ x: x - 4.5, y: Math.min(open, close), width: 9, height: Math.max(1.5, Math.abs(close - open)), fill: colour, opacity: 0.32 }).forEach(([k, v]) => body.setAttribute(k, v));
      svg.append(wick, body);
      price = close;
    }
    document.body.prepend(svg);
  })();
</script>
</body>
</html>
`;
}

const HEADERS = `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
  Strict-Transport-Security: max-age=31536000
  X-Frame-Options: SAMEORIGIN

/assets/*
  Cache-Control: public, max-age=604800

/styles.css
  Cache-Control: public, max-age=31536000, immutable

/main.js
  Cache-Control: public, max-age=31536000, immutable
`;

const facts = JSON.parse(await readFile(new URL('./facts.json', import.meta.url), 'utf8'));
const products = await loadProducts();
const [css, js, template] = await Promise.all(['styles.css', 'main.js', 'index.html'].map((file) => readFile(new URL(file, SRC), 'utf8')));
const assetVersion = createHash('sha256').update(css).update(js).digest('hex').slice(0, 10);
const tokens = {
  assetVersion,
  nodeTests: facts.nodeTests.toLocaleString('en-US'),
  nodeTestsRaw: String(facts.nodeTests),
  browserTests: facts.browserTests.toLocaleString('en-US'),
  browserTestsRaw: String(facts.browserTests),
  factsDate: facts.asOf,
  readableLines: products.reduce((sum, product) => sum + product.lines, 0).toLocaleString('en-US'),
  scriptRows: products.map(scriptRow).join('\n        '),
};
for (const product of products) tokens[`v:${product.name}`] = `v${product.version}`;

let html = template.replace(/\{\{([\w:-]+)\}\}/g, (match, key) => {
  if (key === 'cjkSerifCss') return match;
  if (!(key in tokens)) throw new Error(`Unknown template token ${key}`);
  return tokens[key];
});
html = html.replace('{{cjkSerifCss}}', escapeHtml(cjkSerifCssUrl(html + js)));

await rm(DIST, { recursive: true, force: true });
await mkdir(new URL('demo/', DIST), { recursive: true });
await cp(new URL('assets/', SRC), new URL('assets/', DIST), { recursive: true });
await Promise.all([
  writeFile(new URL('index.html', DIST), html),
  writeFile(new URL('styles.css', DIST), css),
  writeFile(new URL('main.js', DIST), js),
  writeFile(new URL('demo/data-panels.html', DIST), demoPage(await createDataPanelsOfflinePayload())),
  writeFile(new URL('_headers', DIST), HEADERS),
]);
console.log(`built ${DIST.pathname} (${products.map((p) => `${p.name}@${p.version}`).join(', ')})`);
