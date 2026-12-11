import test from 'node:test';
import assert from 'node:assert/strict';

import { loadFixtureDom } from '../../helpers/dom.js';
import { HEADER_TOOLBAR_ATTRIBUTE } from '../../../src/shared/binance-header-toolbar.js';
import {
  LEGEND_LINK_ATTRIBUTE,
  buildLegendChartUrl,
  removeLegendLink,
  syncLegendLink,
} from '../../../src/binance-orderbook-trade/dom/legend-link.js';

const HEADER = `
  <header class="header" data-testid="header">
    <div class="header-menu-list" data-testid="menu"><div>更多</div></div>
    <div class="header-children" data-testid="spacer"><div class="bn-flex"></div></div>
  </header>
`;

function loadPage({ header = HEADER } = {}) {
  return loadFixtureDom(`<body>${header}<section class="chart-widget-root"></section></body>`).window.document;
}

function content(symbol, locale = 'zh-CN') {
  return { href: buildLegendChartUrl(symbol, locale), label: 'Legend ↗', title: `Open ${symbol}` };
}

function links(document) {
  return document.querySelectorAll(`[${LEGEND_LINK_ATTRIBUTE}]`);
}

for (const [locale, path] of [['zh-CN', 'zh'], ['en', 'en']]) {
  test(`user opens the current perpetual in Legend from a new-tab link in the header buttons (${locale})`, () => {
    // Given a futures page with its native header
    const document = loadPage();

    // When the link is synced for EVAAUSDT
    const status = syncLegendLink(document, content('EVAAUSDT', locale));

    // Then one link sits in the header button group and opens Legend's Binance perpetual in a new tab
    const mounted = links(document);
    assert.equal(status, 'mounted');
    assert.equal(mounted.length, 1);
    const [link] = mounted;
    assert.equal(link.closest(`[${HEADER_TOOLBAR_ATTRIBUTE}]`).nextElementSibling.dataset.testid, 'spacer');
    assert.equal(link.getAttribute('href'), `https://legend.coinglass.com/${path}/chart?exchange=Binance&symbol=EVAAUSDT`);
    assert.equal(link.target, '_blank');
    assert.equal(link.rel, 'noopener noreferrer');
    assert.equal(link.textContent, 'Legend ↗');
    assert.equal(link.title, 'Open EVAAUSDT');
  });
}

test('user follows a symbol switch with the same single link', () => {
  // Given the link was mounted for BTCUSDT
  const document = loadPage();
  syncLegendLink(document, content('BTCUSDT'));
  const [first] = links(document);

  // When the page switches to ETHUSDT and the link syncs again
  const status = syncLegendLink(document, content('ETHUSDT'));

  // Then the same link now opens ETHUSDT and no duplicate appears
  assert.equal(status, 'mounted');
  assert.deepEqual(Array.from(links(document)), [first]);
  assert.equal(first.getAttribute('href'), 'https://legend.coinglass.com/zh/chart?exchange=Binance&symbol=ETHUSDT');
  assert.equal(first.title, 'Open ETHUSDT');
});

test('user gets the link back after Binance re-renders the header', () => {
  // Given a mounted link whose header Binance then replaced
  const document = loadPage();
  syncLegendLink(document, content('BTCUSDT'));
  document.querySelector('[data-testid="header"]').outerHTML = HEADER;

  // When the link syncs
  const status = syncLegendLink(document, content('BTCUSDT'));

  // Then exactly one link is back in the new header
  assert.equal(status, 'mounted');
  assert.equal(links(document).length, 1);
  assert.equal(links(document)[0].closest('header').dataset.testid, 'header');
});

test('user sees no link before the header renders', () => {
  // Given a page whose header has not rendered
  const document = loadPage({ header: '' });

  // When the link syncs
  const status = syncLegendLink(document, content('BTCUSDT'));

  // Then the header is reported not ready and no link is placed
  assert.equal(status, 'header-not-ready');
  assert.equal(links(document).length, 0);
});

test('user leaving the trading page removes the link and its empty button group', () => {
  // Given a mounted link
  const document = loadPage();
  syncLegendLink(document, content('BTCUSDT'));

  // When the trading page pauses
  removeLegendLink(document);

  // Then neither the link nor the group remains
  assert.equal(links(document).length, 0);
  assert.equal(document.querySelector(`[${HEADER_TOOLBAR_ATTRIBUTE}]`), null);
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
