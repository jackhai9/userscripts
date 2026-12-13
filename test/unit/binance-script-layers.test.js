import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';

import { BINANCE_NATIVE_LAYERS } from '../../e2e/binance-orderbook/fixtures/binance-layers.js';
import { BINANCE_SCRIPT_LAYERS } from '../../src/shared/binance-layers.js';

const SOURCE_ROOT = new URL('../../src/', import.meta.url);
const BINANCE_SOURCE_DIRECTORIES = [
  'binance-orderbook-trade', 'binance-trading-data', 'binance-coinmarketcap-data',
  'binance-strategy27-events', 'binance-strategy29-bollinger', 'binance-strategy31-volume-reversal', 'shared',
];
/** Page-level stacking literals; local layers inside a script surface stay below 100. */
const PAGE_LEVEL_LITERAL = /(?:z-index\s*:\s*|zIndex\s*[:=]\s*['"]?)(\d{3,})/g;

test('user sees the native settings drawer, menus and dialog masks above every script surface', () => {
  // Given the script surface levels and the native levels measured on a live futures page
  const levels = Object.entries(BINANCE_SCRIPT_LAYERS);

  // When each script level is compared with the lowest native overlay and the trading layout
  const overNativeDrawer = levels.filter(([, level]) => level >= BINANCE_NATIVE_LAYERS.drawer);
  const underLayout = levels.filter(([, level]) => level <= BINANCE_NATIVE_LAYERS.layoutTop);

  // Then every script surface floats over the layout and under the drawer, menus and dialog mask
  assert.equal(levels.length, 7);
  assert.deepEqual(overNativeDrawer, []);
  assert.deepEqual(underLayout, []);
  assert.ok(BINANCE_NATIVE_LAYERS.drawer < BINANCE_NATIVE_LAYERS.popperMenu);
  assert.ok(BINANCE_NATIVE_LAYERS.popperMenu < BINANCE_NATIVE_LAYERS.modalMask);
});

test('user sees every script surface take its page level from the shared layer contract', async () => {
  // Given the userscript sources that render on Binance pages
  const files = [];
  for (const directory of BINANCE_SOURCE_DIRECTORIES) {
    const entries = await readdir(new URL(`${directory}/`, SOURCE_ROOT), { recursive: true });
    for (const entry of entries.filter((name) => name.endsWith('.js'))) files.push(`${directory}/${entry}`);
  }

  // When page-level stacking literals are collected outside the shared layer module
  const literals = [];
  for (const path of files.filter((name) => name !== 'shared/binance-layers.js')) {
    const text = await readFile(new URL(path, SOURCE_ROOT), 'utf8');
    for (const match of text.matchAll(PAGE_LEVEL_LITERAL)) literals.push(`${path}: ${match[0]}`);
  }

  // Then no surface can rise above native overlays through its own literal level
  assert.ok(files.includes('binance-coinmarketcap-data/panel-styles.js'));
  assert.deepEqual(literals, []);
});
