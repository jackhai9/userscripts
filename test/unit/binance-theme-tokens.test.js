import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';

import { BINANCE_THEME_TOKENS } from '../../e2e/binance-orderbook/fixtures/binance-theme.js';

const SOURCE_ROOT = new URL('../../src/', import.meta.url);
const BINANCE_SOURCE_DIRECTORIES = [
  'binance-orderbook-trade', 'binance-trading-data', 'binance-coinmarketcap-data',
  'binance-strategy27-events', 'binance-strategy29-bollinger', 'binance-strategy31-volume-reversal', 'shared',
];
/**
 * TradingView draws these marker colors inside the chart iframe through its shape API, which cannot
 * resolve page CSS variables; they are signal identities rather than Binance UI colors.
 */
const TRADINGVIEW_MARKER_SOURCES = new Set([
  'binance-strategy27-events/core/event-annotation.js',
  'binance-strategy27-events/core/compound-candidate-annotation.js',
  'binance-strategy29-bollinger/dom/tradingview-bearish-alerts.js',
]);
const LITERAL_COLOR = /(?<![&\w])#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/gi;

async function readBinanceSources() {
  const sources = [];
  for (const directory of BINANCE_SOURCE_DIRECTORIES) {
    const entries = await readdir(new URL(`${directory}/`, SOURCE_ROOT), { recursive: true });
    for (const entry of entries.filter((name) => name.endsWith('.js')).sort()) {
      const path = `${directory}/${entry}`;
      sources.push({ path, text: await readFile(new URL(path, SOURCE_ROOT), 'utf8') });
    }
  }
  return sources;
}

test('user sees only token names that both live Binance themes define', async () => {
  // Given the captured light and dark Binance token sets
  const lightNames = Object.keys(BINANCE_THEME_TOKENS.light).sort();
  assert.deepEqual(Object.keys(BINANCE_THEME_TOKENS.dark).sort(), lightNames);

  // When every Binance theme token referenced by the userscript sources is collected
  const sources = await readBinanceSources();
  const unknown = sources.flatMap(({ path, text }) => [...text.matchAll(/--color-([A-Za-z0-9]+)/g)]
    .map((match) => match[1])
    .filter((name) => !lightNames.includes(name))
    .map((name) => `${path}: --color-${name}`));

  // Then each reference resolves in both themes instead of falling back to an unset color
  assert.ok(sources.some(({ text }) => text.includes('--color-BasicBg')));
  assert.deepEqual(unknown, []);
});

test('user sees Binance page surfaces without colors fixed to one theme', async () => {
  // Given the userscript sources that render on Binance pages
  const sources = await readBinanceSources();

  // When literal color values are collected outside TradingView marker definitions
  const literals = sources
    .filter(({ path }) => !TRADINGVIEW_MARKER_SOURCES.has(path))
    .flatMap(({ path, text }) => [...text.matchAll(LITERAL_COLOR)].map((match) => `${path}: ${match[0]}`));

  // Then every page surface color is derived from the active Binance theme tokens
  assert.ok(sources.length > TRADINGVIEW_MARKER_SOURCES.size);
  assert.deepEqual(literals, []);
});
