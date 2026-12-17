import assert from 'node:assert/strict';
import test from 'node:test';
import { loadFixtureDom, isVisibleElement } from '../../helpers/dom.js';
import {
  findNativeOrderbookPrecisionOverlay,
  isNativeOrderbookPrecisionMenuOpen,
} from '../../../src/binance-orderbook-trade/dom/orderbook-precision.js';
import {
  isModeSymbolOptionStorageKey,
  loadModeSymbolPrecisionNumberOption,
  loadSymbolSide,
  migrateModeSymbolPrecisionNumberOption,
  modeSymbolPrecisionOptionStorageKey,
  saveModeSymbolPrecisionNumberOption,
} from '../../../src/binance-orderbook-trade/core/panel-options.js';

const MODE_KEYS = { OPEN: 'open-ratio', CLOSE: 'close-ratio' };
const RATIO_OPTIONS = [2, 10, 30];

function openDocument(t, html = '<main></main>') {
  const dom = loadFixtureDom(html);
  dom.reconfigure({ url: 'https://native-host.test/' });
  t.after(() => dom.window.close());
  return dom.window.document;
}

test('user ignores a native-looking precision trigger outside the actual futures orderbook', t => {
  // Given another native control has the same precision classes outside the orderbook.
  const document = openDocument(t, '<section><div class="orderbook-tickSize"><div class="bn-select active"><div class="bn-select-trigger"><span class="tick-content">0.1</span></div></div></div></section>');
  const trigger = document.querySelector('.tick-content');

  // When both public precision readers inspect the unrelated native control.
  const open = isNativeOrderbookPrecisionMenuOpen(trigger);
  const overlay = findNativeOrderbookPrecisionOverlay(trigger, isVisibleElement);

  // Then matching classes cannot turn an unrelated control into the orderbook menu.
  assert.equal(open, false);
  assert.equal(overlay, null);
});

test('user receives an explicit precision contract error when React moves the trigger out of its field', t => {
  // Given the active native select has moved its tick text outside the verified trigger field.
  const document = openDocument(t, '<section id="futuresOrderbook"><div class="orderbook-tickSize"><div class="bn-select active"><div class="bn-select-trigger"></div><span class="tick-content">0.1</span></div></div></section>');
  const trigger = document.querySelector('.tick-content');

  // When the public precision API resolves the changed native structure.
  const read = () => isNativeOrderbookPrecisionMenuOpen(trigger);

  // Then it rejects the new structure instead of clicking a guessed field.
  assert.throws(read, { name: 'OrderbookPrecisionDomError', message: 'Native precision trigger structure has changed' });
});

test('user rejects a native precision overlay identity from a different control protocol', t => {
  // Given the active native select publishes an overlay identifier outside its verified protocol.
  const document = openDocument(t, '<section id="futuresOrderbook"><div class="orderbook-tickSize"><div class="bn-select active"><div class="bn-select-trigger"><span class="tick-content">0.1</span></div></div></div></section>');
  const root = document.querySelector('.orderbook-tickSize');
  const select = document.querySelector('.bn-select');
  select.__reactFiber$native = {
    memoizedProps: { overlay: { props: { id: 'unrelated-dialog-list' } } },
    return: { stateNode: root },
  };
  const trigger = document.querySelector('.tick-content');

  // When the real overlay resolver reads the host-provided owner chain.
  const read = () => findNativeOrderbookPrecisionOverlay(trigger, isVisibleElement);

  // Then the mismatched identifier is explicit before any overlay is accepted.
  assert.throws(read, { name: 'OrderbookPrecisionDomError', message: 'Native precision listbox identity is invalid' });
});

test('user gets the default side and ratio from absent or unsupported native storage values', t => {
  // Given a fresh native storage area contains an unsupported ratio for one symbol and precision.
  const document = openDocument(t);
  const storage = document.defaultView.localStorage;
  const key = 'open-ratio:BTCUSDT:0.1';
  storage.setItem(key, '999');

  // When public settings readers load the new side and the unsupported persisted ratio.
  const side = loadSymbolSide(storage, 'open-side', 'BTCUSDT');
  const ratio = loadModeSymbolPrecisionNumberOption(storage, MODE_KEYS, 'OPEN', 'BTCUSDT', '0.1', RATIO_OPTIONS, 2);

  // Then the designed defaults are returned without rewriting stored data or other scopes.
  assert.equal(side, 'LONG');
  assert.equal(ratio, 2);
  assert.equal(storage.getItem(key), '999');
  assert.equal(storage.length, 1);
});

test('user cannot migrate or save a ratio until its symbol and precision scope are known', t => {
  // Given native storage already contains distinct open and close ratios.
  const document = openDocument(t);
  const storage = document.defaultView.localStorage;
  storage.setItem('open-ratio:BTCUSDT:0.1', '10');
  storage.setItem('close-ratio:BTCUSDT:0.1', '30');

  // When migration lacks precision and a new save lacks its symbol.
  const migrated = migrateModeSymbolPrecisionNumberOption(storage, MODE_KEYS, 'OPEN', 'BTCUSDT', '', 10, 30, RATIO_OPTIONS);
  const saved = saveModeSymbolPrecisionNumberOption(storage, MODE_KEYS, 'OPEN', '', '0.1', 2, RATIO_OPTIONS);

  // Then neither incomplete operation writes an unscoped setting or changes an existing mode.
  assert.equal(migrated, false);
  assert.equal(saved, false);
  assert.equal(storage.length, 2);
  assert.equal(storage.getItem('open-ratio:BTCUSDT:0.1'), '10');
  assert.equal(storage.getItem('close-ratio:BTCUSDT:0.1'), '30');
});

test('user rejects a settings mode without its declared storage key', t => {
  // Given an otherwise valid native storage scope omits the selected mode mapping.
  const document = openDocument(t);
  const storage = document.defaultView.localStorage;
  const modeKeys = { CLOSE: MODE_KEYS.CLOSE };

  // When the public scope builder and writer resolve the unavailable open-mode key.
  const resolve = () => modeSymbolPrecisionOptionStorageKey(modeKeys, 'OPEN', 'BTCUSDT', '0.1');
  const save = () => saveModeSymbolPrecisionNumberOption(storage, modeKeys, 'OPEN', 'BTCUSDT', '0.1', 2, RATIO_OPTIONS);

  // Then both operations expose configuration failure and native storage remains empty.
  assert.throws(resolve, { message: '交易模式缺少存储键：OPEN' });
  assert.throws(save, { message: '交易模式缺少存储键：OPEN' });
  assert.equal(storage.length, 0);
});

test('user does not treat a native storage-clear event as a symbol-specific ratio update', t => {
  // Given the native storage event represents clearing storage rather than one changed key.
  const document = openDocument(t);
  const event = new document.defaultView.StorageEvent('storage', { key: null });

  // When the public scope filter evaluates the native event identity.
  const matches = isModeSymbolOptionStorageKey(event.key, Object.values(MODE_KEYS));

  // Then no symbol or precision is invented from an absent key.
  assert.equal(matches, false);
  assert.equal(event.key, null);
});
