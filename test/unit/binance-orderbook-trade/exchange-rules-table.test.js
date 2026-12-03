import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildExchangeRulesIndex,
  readExchangeRuleRow,
} from '../../../src/binance-orderbook-trade/core/exchange-rules-table.js';

const FILTERS = [
  { filterType: 'LOT_SIZE', minQty: '0.01', stepSize: '0.01', maxQty: '1000' },
  { filterType: 'MARKET_LOT_SIZE', minQty: '0.2', stepSize: '0.1', maxQty: '500' },
  { filterType: 'MIN_NOTIONAL', notional: '5' },
];
const RULES = {
  limitMinQty: '0.01',
  limitStepSize: '0.01',
  marketMinQty: '0.2',
  marketStepSize: '0.1',
  marketMaxQty: '500',
  minNotional: '5',
};

test('user gets every valid contract from one exchange table with the table time', () => {
  // Given a table with two valid contracts
  const symbols = [{ symbol: 'HYPEUSDT', filters: FILTERS }, { symbol: 'BTCUSDT', filters: FILTERS }];

  // When the page builds its rules index
  const { index, invalid } = buildExchangeRulesIndex(symbols, null, 1000);

  // Then both contracts are usable with the same fetch time
  assert.deepEqual([...index.keys()], ['HYPEUSDT', 'BTCUSDT']);
  assert.deepEqual(index.get('BTCUSDT'), { rules: RULES, fetchedAt: 1000 });
  assert.deepEqual(invalid, []);
});

test('user keeps other contracts usable when one table row is malformed', () => {
  // Given a table whose BTCUSDT row has a comma-formatted lot minimum and no earlier rules
  const symbols = [
    { symbol: 'HYPEUSDT', filters: FILTERS },
    { symbol: 'BTCUSDT', filters: [{ filterType: 'LOT_SIZE', minQty: '0,01', stepSize: '0.01' }] },
  ];

  // When the page builds its rules index
  const { index, invalid } = buildExchangeRulesIndex(symbols, null, 2000);

  // Then only the malformed contract has no rules
  assert.deepEqual(index.get('HYPEUSDT'), { rules: RULES, fetchedAt: 2000 });
  assert.equal(index.has('BTCUSDT'), false);
  assert.deepEqual(invalid, [{ symbol: 'BTCUSDT', invalidFields: ['LOT_SIZE.minQty'] }]);
});

test('user keeps a contract\'s earlier rules and their age when its refreshed row is malformed', () => {
  // Given BTCUSDT had valid rules fetched at 1000
  const previous = buildExchangeRulesIndex([{ symbol: 'BTCUSDT', filters: FILTERS }], null, 1000).index;

  // When a later table has a corrupted BTCUSDT minimum notional
  const { index } = buildExchangeRulesIndex([{ symbol: 'BTCUSDT', filters: [
    FILTERS[0], FILTERS[1], { filterType: 'MIN_NOTIONAL', notional: 'invalid' },
  ] }], previous, 5000);

  // Then the earlier rules stay with their original fetch time, so their usable age is not extended
  assert.deepEqual(index.get('BTCUSDT'), { rules: RULES, fetchedAt: 1000 });
});

test('user cannot use rules of a contract that the refreshed table no longer lists', () => {
  // Given BTCUSDT and HYPEUSDT had valid rules
  const previous = buildExchangeRulesIndex(
    [{ symbol: 'HYPEUSDT', filters: FILTERS }, { symbol: 'BTCUSDT', filters: FILTERS }],
    null,
    1000,
  ).index;

  // When the next table lists only HYPEUSDT
  const { index } = buildExchangeRulesIndex([{ symbol: 'HYPEUSDT', filters: FILTERS }], previous, 5000);

  // Then BTCUSDT inherits nothing
  assert.deepEqual([...index.keys()], ['HYPEUSDT']);
});

test('user leaves the earlier table unchanged when a response has no symbols array', () => {
  // Given earlier rules and a response without a symbols array
  const previous = buildExchangeRulesIndex([{ symbol: 'HYPEUSDT', filters: FILTERS }], null, 1000).index;

  let failure = null;

  // When the page tries to build an index from it
  try {
    buildExchangeRulesIndex(undefined, previous, 5000);
  } catch (error) {
    failure = error;
  }

  // Then the build fails and the earlier rules keep their values and age
  assert.match(failure?.message, /no symbols array/);
  assert.deepEqual(previous.get('HYPEUSDT'), { rules: RULES, fetchedAt: 1000 });
});

for (const row of [
  { label: 'a missing lot increment', filters: [{ filterType: 'LOT_SIZE', minQty: '0.01' }], fields: ['LOT_SIZE.stepSize'] },
  { label: 'a negative market increment', filters: [FILTERS[0], { filterType: 'MARKET_LOT_SIZE', minQty: '0.2', stepSize: '-0.1' }], fields: ['MARKET_LOT_SIZE.stepSize'] },
  { label: 'no filters field', filters: undefined, fields: ['LOT_SIZE.minQty', 'LOT_SIZE.stepSize'] },
]) {
  test(`user gets no rules from a row with ${row.label}`, () => {
    // Given one malformed row
    const malformed = { symbol: 'BTCUSDT', filters: row.filters };

    // When the row is read
    const read = readExchangeRuleRow(malformed);

    // Then it names the invalid fields instead of producing rules
    assert.deepEqual(read, { invalidFields: row.fields });
  });
}

test('user keeps absent optional market and notional rules unknown', () => {
  // Given a row with only LOT_SIZE
  const lotOnly = { symbol: 'BTCUSDT', filters: [FILTERS[0]] };

  // When the row is read
  const read = readExchangeRuleRow(lotOnly);

  // Then the optional rules are null rather than invented
  assert.deepEqual(read.rules, {
    limitMinQty: '0.01',
    limitStepSize: '0.01',
    marketMinQty: null,
    marketStepSize: null,
    marketMaxQty: null,
    minNotional: null,
  });
});
