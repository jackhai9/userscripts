import test from 'node:test';
import assert from 'node:assert/strict';

import { loadFixtureDom } from '../../helpers/dom.js';
import {
  CONDITIONAL_TRIGGER_ATTRIBUTE,
  ensureOrderbookOrderDotStyle,
  markConditionalTriggerRows,
  OrderbookPriceCellError,
  readConditionalTriggerPrices,
} from '../../../src/binance-orderbook-trade/dom/orderbook-order-dots.js';

/** One row as Binance renders it (observed 2026-12-19): the price sits in the row content's first cell. */
const row = (side, price) => `<div class="orderbook-progress px-[16px]"><div class="progress-container"><div class="row-content">`
  + `<div class="${side}-light emit-price"><span>${price}</span></div><div class="text emit-price">1</div></div></div></div>`;

function openBook(asks, bids) {
  const dom = loadFixtureDom(`<!doctype html><head></head><body><div id="futuresOrderbook">${
    asks.map((price) => row('ask', price)).join('')}${bids.map((price) => row('bid', price)).join('')}</div></body>`);
  const { document } = dom.window;
  return {
    document,
    marked: () => Array.from(document.querySelectorAll(`[${CONDITIONAL_TRIGGER_ATTRIBUTE}]`), (element) => element.textContent),
  };
}

const order = (fields) => ({ symbol: 'NVDAUSDT', algoStatus: 'NEW', orderType: 'STOP_MARKET', triggerPrice: '135.2', ...fields });

test('user gets the trigger prices of the current symbol\'s waiting conditional orders', () => {
  // Given Binance's conditional order list with other symbols, a finished order and a trailing stop.
  const payload = {
    success: true,
    data: [
      order({ triggerPrice: '135.20' }),
      order({ orderType: 'TAKE_PROFIT_MARKET', triggerPrice: '134.8' }),
      order({ triggerPrice: '135.2' }),
      order({ symbol: 'BTCUSDT', triggerPrice: '90000' }),
      order({ algoStatus: 'FINISHED', triggerPrice: '120' }),
      order({ orderType: 'TRAILING_STOP_MARKET', triggerPrice: null }),
    ],
  };

  // When the trigger prices of NVDAUSDT are read.
  const prices = readConditionalTriggerPrices(payload, 'NVDAUSDT');

  // Then each waiting trigger appears once.
  assert.deepEqual(prices, ['135.2', '134.8']);
});

test('user gets an exact decimal trigger price when Binance uses scientific notation', () => {
  // Given Binance returns a small Turbo-style trigger price in scientific notation.
  const payload = {
    success: true,
    data: [order({ symbol: 'TURBOUSDT', triggerPrice: '4.933E-4' })],
  };

  // When the trigger price is read for its symbol.
  const prices = readConditionalTriggerPrices(payload, 'TURBOUSDT');

  // Then the exact plain-decimal value is available for order-book matching.
  assert.deepEqual(prices, ['0.0004933']);
});

for (const [name, payload, message] of [
  ['no data list', { success: true, data: null }, 'open-algo-order response has no data list'],
  ['a failed answer', { success: false, data: [] }, 'open-algo-order response has no data list'],
  ['an item without its status', { success: true, data: [{ symbol: 'NVDAUSDT', orderType: 'STOP_MARKET' }] }, 'open-algo-order item lacks symbol, algoStatus or orderType'],
  ['a waiting order without a trigger price', { success: true, data: [order({ triggerPrice: null })] }, 'open-algo-order STOP_MARKET has trigger price null'],
]) {
  test(`user gets a named failure when the conditional order list has ${name}`, () => {
    // Given a conditional order list whose shape changed.
    const response = structuredClone(payload);

    // When its trigger prices are read.
    const read = () => readConditionalTriggerPrices(response, 'NVDAUSDT');

    // Then the change is named instead of drawing no or wrong dots.
    assert.throws(read, { message });
  });
}

test('user sees a dot on the ask and bid levels that hold a trigger price', () => {
  // Given a 0.1 order book around 135.0.
  const book = openBook(['135.3', '135.2', '135.1'], ['135.0', '134.9', '134.8']);

  // When triggers fall inside an ask level, exactly on a bid level and between two levels of a bid.
  const marked = markConditionalTriggerRows(book.document, ['135.15', '134.9', '134.83'], '0.1');

  // Then the ask level rounds the trigger up and the bid levels round it down.
  assert.equal(marked, 3);
  assert.deepEqual(book.marked(), ['135.2', '134.9', '134.8']);
});

test('user gets a named failure for a holding level whose price has no text span, after the others are marked', () => {
  // Given two holding levels, one of them rendered without the span around its price.
  const book = openBook(['135.2', '135.1'], []);
  const bare = book.document.querySelectorAll('.ask-light')[0];
  bare.textContent = '135.2';

  // When both triggers are marked.
  const mark = () => markConditionalTriggerRows(book.document, ['135.2', '135.1'], '0.1');

  // Then the changed cell is named and the intact level still carries its dot.
  assert.throws(mark, (error) => error instanceof OrderbookPriceCellError && error.message === 'order book price 135.2 has no text span');
  assert.deepEqual(book.marked(), ['135.1']);
});

test('user sees the dot on the grouped level at a coarse precision', () => {
  // Given a 0.5 order book.
  const book = openBook(['136.5', '136.0'], ['135.5', '135.0']);

  // When triggers fall between grouped levels on both sides.
  markConditionalTriggerRows(book.document, ['135.75', '135.3', '135.9'], '0.5');

  // Then each lands on the level Binance groups it into: 135.75 and 135.9 on ask 136.0 and bid 135.5, 135.3 on bid 135.0.
  assert.deepEqual(book.marked(), ['136.0', '135.5', '135.0']);
});

test('user sees no dot for a trigger outside the visible levels, and old dots go away', () => {
  // Given a level that was marked before.
  const book = openBook(['135.2', '135.1'], ['135.0', '134.9']);
  markConditionalTriggerRows(book.document, ['135.1'], '0.1');

  // When the triggers move outside the book and then disappear.
  const outside = markConditionalTriggerRows(book.document, ['140', '120'], '0.1');
  const afterOutside = book.marked();
  markConditionalTriggerRows(book.document, ['135.1'], '0.1');
  markConditionalTriggerRows(book.document, [], '0.1');

  // Then no row keeps a dot.
  assert.equal(outside, 0);
  assert.deepEqual(afterOutside, []);
  assert.deepEqual(book.marked(), []);
});

test('user sees no conditional dot while the order book precision is unknown', () => {
  // Given a marked level.
  const book = openBook(['135.1'], ['135.0']);
  markConditionalTriggerRows(book.document, ['135.1'], '0.1');

  // When the precision cannot be read.
  markConditionalTriggerRows(book.document, ['135.1'], null);

  // Then the dot is removed rather than placed on a guessed level.
  assert.deepEqual(book.marked(), []);
});

test('user gets one style that enlarges Binance\'s own dot and draws the conditional dot in theme colors at 80% strength', () => {
  // Given a page without the dot style.
  const book = openBook([], []);

  // When the style is ensured twice.
  ensureOrderbookOrderDotStyle(book.document);
  ensureOrderbookOrderDotStyle(book.document);

  // Then one style enlarges the native dot to 5.6px and colors the conditional one with Binance's text token, both at 0.8 opacity.
  const styles = book.document.querySelectorAll('#jh-orderbook-order-dots-style');
  assert.equal(styles.length, 1);
  assert.match(styles[0].textContent, /\.progress-dot \{\s*width: 5\.6px; height: 5\.6px; transform: translate\(calc\(\(3px - 5\.6px\) \/ 2\), calc\(\(3px - 5\.6px\) \/ 2\)\);[^}]*opacity: 0\.8;/);
  assert.match(styles[0].textContent, /\[data-jh-conditional-trigger\]::after \{[^}]*margin-inline-start: 5px;[^}]*width: 5\.6px; height: 5\.6px;[^}]*background: var\(--color-PrimaryText\); opacity: 0\.8;/);
});
