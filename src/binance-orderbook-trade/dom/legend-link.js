import { BINANCE_THEME } from '../../shared/binance-theme.js';
import { removeHeaderToolbarItem, syncHeaderToolbarItem } from '../../shared/binance-header-toolbar.js';
import { UI_LOCALE_EN, UI_LOCALE_ZH_CN } from '../../shared/ui-locale.js';

export const LEGEND_LINK_ATTRIBUTE = 'data-orderbook-legend-link';

const LEGEND_LOCALE_PATHS = Object.freeze({
  [UI_LOCALE_ZH_CN]: 'zh',
  [UI_LOCALE_EN]: 'en',
});

/** Header-toolbar item id and its place among the items of every userscript. */
export const LEGEND_TOOLBAR_ITEM = Object.freeze({ id: 'legend-link', order: 100 });

/** Header menu typography at the group's smaller size; the link color marks it as navigation. */
const LEGEND_LINK_STYLE = [
  'display:flex',
  'align-items:center',
  'height:20px',
  'flex:0 0 auto',
  'font-size:13px',
  'font-weight:500',
  'line-height:20px',
  'white-space:nowrap',
  'text-decoration:none',
  `color:${BINANCE_THEME.link}`,
  'cursor:pointer',
].join(';');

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
 * Keeps one Legend link in the shared header toolbar. Returns `mounted` or `header-not-ready`;
 * throws when the native header no longer matches the toolbar contract.
 */
export function syncLegendLink(document, content) {
  return syncHeaderToolbarItem(document, {
    ...LEGEND_TOOLBAR_ITEM,
    create: createLink,
    update: (link) => updateLink(link, content),
  });
}

export function removeLegendLink(document) {
  removeHeaderToolbarItem(document, LEGEND_TOOLBAR_ITEM.id);
}
