import { BINANCE_THEME } from '../../shared/binance-theme.js';
import { BINANCE_SCRIPT_LAYERS } from '../../shared/binance-layers.js';

export const STRATEGY29_STATUS_BADGE_ID = 'jh-strategy29-status';
const STYLE_ID = 'jh-strategy29-status-style';
const HOST_ATTR = 'data-jh-strategy29-status-host';
const CHART_ROOT_SELECTOR = '.chart-widget-root';

function isVisible(element) {
  if (!element.getClientRects().length) return false;
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

/**
 * Strategy 29's problems as one small badge with the details in its tooltip. Page-level boxes at the
 * left edge covered the positions table on small screens (2026-12-18), so the badge sits in the chart's
 * top-right corner, left of the price axis, and scrolls with the chart. The chart root is static
 * (`.chart-widget-root`, 2026-12-18); an injected rule makes it the badge's containing block, which
 * leaves its only child, a full-size relative box, where it is. Without exactly one visible chart the
 * badge sits at the page's top right.
 */
export function createStrategy29StatusBadge(document) {
  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `[${HOST_ATTR}]{position:relative!important}`;
    document.head.append(style);
  }

  function releaseHost(badge) {
    const host = badge.parentElement;
    if (host?.hasAttribute(HOST_ATTR)) host.removeAttribute(HOST_ATTR);
  }

  function remove() {
    const badge = document.getElementById(STRATEGY29_STATUS_BADGE_ID);
    if (!badge) return;
    releaseHost(badge);
    badge.remove();
  }

  /** Shows `label` with `details` (one problem per line) as its tooltip; no details removes the badge. */
  function render(label, details) {
    if (details.length === 0) { remove(); return; }
    if (!document.body || !document.head) return;
    ensureStyle();
    const chartRoots = Array.from(document.querySelectorAll(CHART_ROOT_SELECTOR)).filter(isVisible);
    const host = chartRoots.length === 1 ? chartRoots[0] : document.body;
    let badge = document.getElementById(STRATEGY29_STATUS_BADGE_ID);
    if (!badge) {
      badge = document.createElement('div');
      badge.id = STRATEGY29_STATUS_BADGE_ID;
      badge.setAttribute('role', 'status');
    }
    if (badge.parentElement !== host) {
      if (badge.parentElement) releaseHost(badge);
      if (host !== document.body) host.setAttribute(HOST_ATTR, '');
      host.append(badge);
    }
    const placement = host === document.body ? 'position:fixed;top:8px;right:8px' : 'position:absolute;top:8px;right:72px';
    badge.style.cssText = `${placement};z-index:${BINANCE_SCRIPT_LAYERS.status};padding:2px 6px;`
      + `background:${BINANCE_THEME.warningSurface};color:${BINANCE_THEME.text};border:1px solid ${BINANCE_THEME.yellow};`
      + 'border-radius:4px;font:12px/16px sans-serif;white-space:nowrap;cursor:help';
    if (badge.textContent !== label) badge.textContent = label;
    const title = details.join('\n');
    if (badge.title !== title) badge.title = title;
    badge.setAttribute('aria-label', `${label} ${title}`);
  }

  return Object.freeze({ render, remove });
}
