import test from 'node:test';
import assert from 'node:assert/strict';

import { loadFixtureDom } from '../../helpers/dom.js';
import { getBinanceChartOrdersTarget } from '../../../src/binance-orderbook-trade/dom/chart-orders.js';
import {
  LEGEND_LINK_ATTRIBUTE,
  buildLegendChartUrl,
  removeLegendLink,
  syncLegendLink,
} from '../../../src/binance-orderbook-trade/dom/legend-link.js';

const INTERVAL_ROW = `
  <div class="flex items-center gap-[--space-m]" data-testid="interval-row">
    <span>1m</span>
    <span class="bn-tooltips-wrap bn-tooltips-web" data-testid="orders-trigger">
      <span class="bn-tooltips-ele" aria-describedby="chart-orders-menu">orders</span>
    </span>
    <div class="contents">
      <span class="bn-tooltips-wrap bn-tooltips-web w-full cursor-pointer">最新价格</span>
    </div>
  </div>
`;

function loadChart({ intervalRow = INTERVAL_ROW, chartApiReady = true } = {}) {
  const dom = loadFixtureDom(`
    <div class="chart-widget-root">
      <div class="flex flex-row items-center" data-testid="row-scroller">
        ${intervalRow}
        <div class="draggableHandle" data-testid="drag-handle"></div>
      </div>
      <iframe></iframe>
    </div>
  `);
  if (chartApiReady) {
    dom.window.document.querySelector('iframe').contentWindow.tradingViewApi = { saveChart() {} };
  }
  return dom.window.document;
}

function content(symbol, locale = 'zh-CN') {
  return { href: buildLegendChartUrl(symbol, locale), label: 'Legend ↗', title: `Open ${symbol}` };
}

for (const [locale, path] of [['zh-CN', 'zh'], ['en', 'en']]) {
  test(`user opens the current perpetual in Legend from a new-tab link after the interval row (${locale})`, () => {
    // Given a ready Binance chart with its interval row
    const document = loadChart();

    // When the link is synced for EVAAUSDT
    const status = syncLegendLink(document, content('EVAAUSDT', locale));

    // Then one link sits right after the interval row and opens Legend's Binance perpetual in a new tab
    const links = document.querySelectorAll(`[${LEGEND_LINK_ATTRIBUTE}]`);
    assert.equal(status, 'mounted');
    assert.equal(links.length, 1);
    const [link] = links;
    assert.equal(link.previousElementSibling.dataset.testid, 'interval-row');
    assert.equal(link.nextElementSibling.dataset.testid, 'drag-handle');
    assert.equal(link.getAttribute('href'), `https://legend.coinglass.com/${path}/chart?exchange=Binance&symbol=EVAAUSDT`);
    assert.equal(link.target, '_blank');
    assert.equal(link.rel, 'noopener noreferrer');
    assert.equal(link.textContent, 'Legend ↗');
    assert.equal(link.title, 'Open EVAAUSDT');
  });
}

test('user keeps the chart Open Orders control working beside the Legend link', () => {
  // Given the Legend link is mounted after the interval row
  const document = loadChart();
  syncLegendLink(document, content('BTCUSDT'));

  // When the Open Orders feature locates its toolbar control
  const target = getBinanceChartOrdersTarget(document);

  // Then it still resolves the native interval row and its menu trigger
  assert.equal(target.toolbar.dataset.testid, 'interval-row');
  assert.equal(target.trigger.dataset.testid, 'orders-trigger');
  assert.equal(target.popoverId, 'chart-orders-menu');
});

test('user follows a symbol switch with the same single link', () => {
  // Given the link was mounted for BTCUSDT
  const document = loadChart();
  syncLegendLink(document, content('BTCUSDT'));
  const first = document.querySelector(`[${LEGEND_LINK_ATTRIBUTE}]`);

  // When the page switches to ETHUSDT and the link syncs again
  const status = syncLegendLink(document, content('ETHUSDT'));

  // Then the same link now opens ETHUSDT and no duplicate appears
  const links = document.querySelectorAll(`[${LEGEND_LINK_ATTRIBUTE}]`);
  assert.equal(status, 'mounted');
  assert.equal(links.length, 1);
  assert.equal(links[0], first);
  assert.equal(first.getAttribute('href'), 'https://legend.coinglass.com/zh/chart?exchange=Binance&symbol=ETHUSDT');
  assert.equal(first.title, 'Open ETHUSDT');
});

test('user gets the link back after Binance re-mounts the interval row', () => {
  // Given a mounted link whose interval row Binance then replaced
  const document = loadChart();
  syncLegendLink(document, content('BTCUSDT'));
  const scroller = document.querySelector('[data-testid="row-scroller"]');
  scroller.innerHTML = INTERVAL_ROW.replace('interval-row', 'new-interval-row');

  // When the link syncs
  const status = syncLegendLink(document, content('BTCUSDT'));

  // Then exactly one link follows the new row
  const links = document.querySelectorAll(`[${LEGEND_LINK_ATTRIBUTE}]`);
  assert.equal(status, 'mounted');
  assert.equal(links.length, 1);
  assert.equal(links[0].previousElementSibling.dataset.testid, 'new-interval-row');
});

test('user sees no link before the chart is ready, including a stale one', () => {
  // Given a stale link left in a page whose chart API is not ready
  const document = loadChart({ chartApiReady: false });
  const stale = document.createElement('a');
  stale.setAttribute(LEGEND_LINK_ATTRIBUTE, '');
  document.querySelector('[data-testid="interval-row"]').after(stale);

  // When the link syncs
  const status = syncLegendLink(document, content('BTCUSDT'));

  // Then the chart is reported not ready and no link remains
  assert.equal(status, 'chart-not-ready');
  assert.equal(document.querySelectorAll(`[${LEGEND_LINK_ATTRIBUTE}]`).length, 0);
});

test('user is told when a ready chart no longer has the interval row contract', () => {
  // Given a ready chart whose interval row lost the latest-price control
  const document = loadChart({ intervalRow: '<div class="flex items-center"><span>1m</span><span>5m</span></div>' });

  // When the link syncs
  const status = syncLegendLink(document, content('BTCUSDT'));

  // Then the missing row is reported and no link is placed
  assert.equal(status, 'toolbar-missing');
  assert.equal(document.querySelectorAll(`[${LEGEND_LINK_ATTRIBUTE}]`).length, 0);
});

test('user leaving the trading page removes the link', () => {
  // Given a mounted link
  const document = loadChart();
  syncLegendLink(document, content('BTCUSDT'));

  // When the trading page pauses
  removeLegendLink(document);

  // Then no link remains
  assert.equal(document.querySelectorAll(`[${LEGEND_LINK_ATTRIBUTE}]`).length, 0);
});

test('user cannot build a Legend link without a symbol or for an unsupported locale', () => {
  // Given an empty symbol and an unsupported locale
  const inputs = [['', 'zh-CN'], ['BTCUSDT', 'ja']];

  // When each link is built
  const messages = inputs.map(([symbol, locale]) => {
    try {
      buildLegendChartUrl(symbol, locale);
      return null;
    } catch (error) {
      return error.message;
    }
  });

  // Then both are rejected with their reasons
  assert.deepEqual(messages, ['Legend link requires the current symbol', 'Unsupported Legend locale: ja']);
});
