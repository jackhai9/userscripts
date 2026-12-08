import { BINANCE_THEME } from '../../shared/binance-theme.js';
import { findBinanceTradingViewTarget } from '../../shared/tradingview-target.js';
import { UI_LOCALE_EN, UI_LOCALE_ZH_CN } from '../../shared/ui-locale.js';
import { findBinanceChartIntervalToolbar } from './chart-orders.js';

export const LEGEND_LINK_ATTRIBUTE = 'data-orderbook-legend-link';

const LEGEND_LOCALE_PATHS = Object.freeze({
  [UI_LOCALE_ZH_CN]: 'zh',
  [UI_LOCALE_EN]: 'en',
});

/** Native interval labels use this typography; the link color marks it as navigation. */
const LEGEND_LINK_STYLE = [
  'display:flex',
  'align-items:center',
  'height:20px',
  'flex:0 0 auto',
  'font-size:12px',
  'font-weight:500',
  'line-height:18px',
  'white-space:nowrap',
  'text-decoration:none',
  `color:${BINANCE_THEME.link}`,
  'cursor:pointer',
].join(';');

/** Toolbar each mounted link was placed after, so unchanged mounts skip layout reads. */
const mountedToolbars = new WeakMap();

/**
 * CoinGlass Legend applies `exchange` and `symbol` to the active chart of the signed-in account's
 * active workspace, so one URL works for every user without a workspace ID. The parameters come
 * from Legend's front-end code, not a documented API; the contract type defaults to perpetual.
 */
export function buildLegendChartUrl(symbol, locale) {
  const localePath = LEGEND_LOCALE_PATHS[locale];
  if (!localePath) throw new Error(`Unsupported Legend locale: ${locale}`);
  if (typeof symbol !== 'string' || symbol === '') {
    throw new Error('Legend link requires the current symbol');
  }
  const url = new URL(`https://legend.coinglass.com/${localePath}/chart`);
  url.searchParams.set('exchange', 'Binance');
  url.searchParams.set('symbol', symbol);
  return url.href;
}

function updateLink(link, { href, label, title }) {
  if (link.getAttribute('href') !== href) link.setAttribute('href', href);
  if (link.textContent !== label) link.textContent = label;
  if (link.title !== title) link.title = title;
}

function createLink(document) {
  const link = document.createElement('a');
  link.setAttribute(LEGEND_LINK_ATTRIBUTE, '');
  // A plain new-tab link: Chrome opens it next to this tab, and the opener keeps no handle to Legend.
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.style.cssText = LEGEND_LINK_STYLE;
  return link;
}

/**
 * Keeps one Legend link directly after the chart interval toolbar. Returns `mounted`,
 * `chart-not-ready` (no visible TradingView chart) or `toolbar-missing` (the chart is ready but
 * the interval toolbar contract no longer matches).
 */
export function syncLegendLink(document, content) {
  const links = Array.from(document.querySelectorAll(`[${LEGEND_LINK_ATTRIBUTE}]`));
  const current = links.length === 1 ? links[0] : null;
  if (current?.isConnected && current.previousElementSibling === mountedToolbars.get(current)) {
    updateLink(current, content);
    return 'mounted';
  }

  const target = findBinanceTradingViewTarget(document);
  const toolbar = target ? findBinanceChartIntervalToolbar(target.chartRoot) : null;
  let link = toolbar
    ? links.find((candidate) => candidate.previousElementSibling === toolbar) || null
    : null;
  for (const stale of links) {
    if (stale !== link) stale.remove();
  }
  if (!target) return 'chart-not-ready';
  if (!toolbar) return 'toolbar-missing';

  if (!link) {
    link = createLink(document);
    toolbar.after(link);
  }
  mountedToolbars.set(link, toolbar);
  updateLink(link, content);
  return 'mounted';
}

export function removeLegendLink(document) {
  for (const link of document.querySelectorAll(`[${LEGEND_LINK_ATTRIBUTE}]`)) link.remove();
}
