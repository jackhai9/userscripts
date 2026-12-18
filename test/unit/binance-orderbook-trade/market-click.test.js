import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ORDER_ACTION_SIDES,
  matchMarketClickRequest,
  resolveMarketClickQty,
} from '../../../src/binance-orderbook-trade/core/market-click.js';

const rules = Object.freeze({ marketMinQty: '0.01', marketStepSize: '0.01', marketMaxQty: '100', minNotional: '5' });

// The live open-long MARKET body (NVDAUSDT, 2026-12-18) with a fixture client order ID.
const openBody = Object.freeze({
  symbol: 'NVDAUSDT', type: 'MARKET', side: 'BUY', positionSide: 'LONG', quantity: 0.04,
  newClientOrderId: 'web_coin_1', placeType: 'order-form',
});
const openExpectation = Object.freeze({
  kind: 'marketClick', symbol: 'NVDAUSDT', side: 'BUY', positionSide: 'LONG', quantity: '0.04',
});

test('user lets the exact live market order of a click through', () => {
  // Given the live open-long body
  const body = JSON.stringify(openBody);

  // When it is matched against the click's plan
  const result = matchMarketClickRequest(body, openExpectation);

  // Then it is accepted with its client order ID
  assert.deepEqual(result, { ok: true, clientOrderId: 'web_coin_1' });
});

test('user lets the live close-long market order through with the same keys', () => {
  // Given the live close-long body, which differs only in side
  const body = JSON.stringify({ ...openBody, side: 'SELL' });

  // When it is matched against a close-long plan
  const result = matchMarketClickRequest(body, { ...openExpectation, side: 'SELL' });

  // Then it is accepted
  assert.deepEqual(result, { ok: true, clientOrderId: 'web_coin_1' });
});

for (const [name, change, reason] of [
  ['an attached take-profit', { attachedOrders: [] }, 'unexpectedField'],
  ['a reduce-only flag', { reduceOnly: true }, 'unexpectedField'],
  ['a limit price', { price: '134.8' }, 'unexpectedField'],
  ['a limit order', { type: 'LIMIT' }, 'type'],
  ['another symbol', { symbol: 'BTCUSDT' }, 'symbol'],
  ['the opposite side', { side: 'SELL' }, 'side'],
  ['a one-way position', { positionSide: 'BOTH' }, 'positionSide'],
  ['a different quantity', { quantity: 0.05 }, 'quantity'],
  ['no client order ID', { newClientOrderId: '' }, 'clientOrderId'],
]) {
  test(`user blocks a market click request with ${name}`, () => {
    // Given a body that differs from the click's market order
    const body = JSON.stringify({ ...openBody, ...change });

    // When it is matched
    const result = matchMarketClickRequest(body, openExpectation);

    // Then it is refused with the field that differs
    assert.deepEqual(result, { ok: false, reason });
  });
}

test('user blocks an unreadable market click body', () => {
  // Given a body that is not a JSON object
  const bodies = ['not json', '[]', undefined];

  // When each is matched
  const results = bodies.map(body => matchMarketClickRequest(body, openExpectation));

  // Then each is refused as unreadable
  assert.deepEqual(results, Array(3).fill({ ok: false, reason: 'body' }));
});

test('user sees each panel action mapped to its hedge-mode side and position side', () => {
  // Given the four panel actions
  const actions = ['开多', '开空', '平多', '平空'];

  // When each is looked up
  const sides = actions.map(action => ORDER_ACTION_SIDES[action]);

  // Then closing a long sells it and closing a short buys it back
  assert.deepEqual(sides, [
    { side: 'BUY', positionSide: 'LONG' },
    { side: 'SELL', positionSide: 'SHORT' },
    { side: 'SELL', positionSide: 'LONG' },
    { side: 'BUY', positionSide: 'SHORT' },
  ]);
});

test('user opens with the multiplier times a market minimum that covers the notional at the lowest price', () => {
  // Given a conditional trigger below the book, the book and the mark price
  const prices = ['80.9', '81.0', '81.02', '81.0'];

  // When a three-times click is sized
  const result = resolveMarketClickQty({ mode: 'OPEN', multiplier: '3', rules, prices });

  // Then 5.1 USDT at 80.9 needs 0.07 per unit, so three units are 0.21
  assert.deepEqual(result, { qty: '0.21', unitQty: '0.07' });
});

test('user closes with the multiplier times the market minimum and no notional floor', () => {
  // Given a reduce-only close, which needs no prices
  const prices = [];

  // When a two-times click is sized
  const result = resolveMarketClickQty({ mode: 'CLOSE', multiplier: '2', rules, prices });

  // Then it is two market minimums
  assert.deepEqual(result, { qty: '0.02', unitQty: '0.01' });
});

for (const [name, args, reason] of [
  ['missing market rules', { mode: 'CLOSE', rules: { ...rules, marketMaxQty: null }, prices: [] }, 'rules_missing'],
  ['an unreadable price', { mode: 'OPEN', rules, prices: ['80.9', null] }, 'notional_unavailable'],
  ['no minimum notional', { mode: 'OPEN', rules: { ...rules, minNotional: null }, prices: ['80.9'] }, 'notional_unavailable'],
  ['a quantity above the market maximum', { mode: 'CLOSE', rules: { ...rules, marketMaxQty: '0.01' }, prices: [] }, 'above_max'],
]) {
  test(`user gets no market click quantity with ${name}`, () => {
    // Given rules or prices that cannot size a market order
    const request = { multiplier: '2', ...args };

    // When the click is sized
    const result = resolveMarketClickQty(request);

    // Then the reason is returned instead of a quantity
    assert.deepEqual(result, { reason });
  });
}

test('user opens at market with the multiplier times a minimum that covers the notional at the lowest book price', () => {
  // Given the best bid, best ask and mark price
  const prices = ['134.3', '134.4', '134.35'];

  // When a one-times market click is sized
  const result = resolveMarketClickQty({ mode: 'OPEN', multiplier: '1', rules, prices });

  // Then 5.1 USDT at 134.3 needs 0.04
  assert.deepEqual(result, { qty: '0.04', unitQty: '0.04' });
});

test('user gets no opening market quantity without any price', () => {
  // Given no readable price
  const prices = [];

  // When an opening click is sized
  const result = resolveMarketClickQty({ mode: 'OPEN', multiplier: '1', rules, prices });

  // Then the notional cannot be checked
  assert.deepEqual(result, { reason: 'notional_unavailable' });
});
