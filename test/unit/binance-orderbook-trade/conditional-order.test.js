import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CONDITIONAL_ACTION_SIDES,
  isConditionalOrderAccepted,
  matchConditionalOrderRequest,
  resolveConditionalMarketQty,
} from '../../../src/binance-orderbook-trade/core/conditional-order.js';

// The live open-long body (NVDAUSDT, 2026-12-18) with fixture identifiers.
const openBody = Object.freeze({
  symbol: 'NVDAUSDT',
  side: 'BUY',
  positionSide: 'LONG',
  quantity: 0.05,
  newClientOrderId: 'web_coin_1',
  workingType: 'CONTRACT_PRICE',
  priceProtect: true,
  algoType: 'CONDITIONAL',
  orderType: 'STOP_MARKET',
  clientAlgoId: 'web_algo_coin_1',
  triggerPrice: '201.36',
});
const openExpectation = Object.freeze({
  kind: 'conditional', mode: 'OPEN', symbol: 'NVDAUSDT', side: 'BUY', positionSide: 'LONG', quantity: '0.05', triggerPrice: '201.36',
});
// The live close-short body adds GTE_GTC and has no reduceOnly field.
const closeBody = Object.freeze({ ...openBody, positionSide: 'SHORT', quantity: 0.01, timeInForce: 'GTE_GTC', triggerPrice: '200.61' });
const closeExpectation = Object.freeze({ ...openExpectation, mode: 'CLOSE', positionSide: 'SHORT', quantity: '0.01', triggerPrice: '200.61' });
const rules = Object.freeze({ marketMinQty: '0.01', marketStepSize: '0.01', marketMaxQty: '100', minNotional: '5' });

test('user sends the live open and close conditional bodies and keeps their client algo IDs', () => {
  // Given the observed open-long and close-short bodies
  const bodies = [[openBody, openExpectation], [closeBody, closeExpectation]];

  // When each is matched against its clicked order
  const results = bodies.map(([body, expectation]) => matchConditionalOrderRequest(JSON.stringify(body), expectation));

  // Then both pass and carry the algo ID the acknowledgement must echo
  assert.deepEqual(results, [{ ok: true, clientOrderId: 'web_algo_coin_1' }, { ok: true, clientOrderId: 'web_algo_coin_1' }]);
});

test('user sends a take-profit market order when Binance picks it for the trigger side', () => {
  // Given a body for a trigger on the take-profit side of the last price
  const body = JSON.stringify({ ...openBody, orderType: 'TAKE_PROFIT_MARKET' });

  // When it is matched
  const result = matchConditionalOrderRequest(body, openExpectation);

  // Then it passes
  assert.equal(result.ok, true);
});

for (const [name, change, expectation, reason] of [
  ['an unreadable body', null, openExpectation, 'body'],
  ['a limit price', { price: '201' }, openExpectation, 'unexpectedField'],
  ['a reduce-only field', { reduceOnly: true }, openExpectation, 'unexpectedField'],
  ['an opening GTE_GTC', { timeInForce: 'GTE_GTC' }, openExpectation, 'unexpectedField'],
  ['a trailing algo', { algoType: 'TRAILING' }, openExpectation, 'algoType'],
  ['a limit stop', { orderType: 'STOP' }, openExpectation, 'type'],
  ['another symbol', { symbol: 'BTCUSDT' }, openExpectation, 'symbol'],
  ['the opposite side', { side: 'SELL' }, openExpectation, 'side'],
  ['a one-way position', { positionSide: 'BOTH' }, openExpectation, 'positionSide'],
  ['a different quantity', { quantity: 0.06 }, openExpectation, 'quantity'],
  ['a different trigger', { triggerPrice: '201.35' }, openExpectation, 'triggerPrice'],
  ['a numeric trigger', { triggerPrice: 201.36 }, openExpectation, 'triggerPrice'],
  ['a mark-price trigger', { workingType: 'MARK_PRICE' }, openExpectation, 'workingType'],
  ['a missing price protection', { priceProtect: undefined }, openExpectation, 'priceProtect'],
  ['a close without GTE_GTC', { timeInForce: 'GTC' }, closeExpectation, 'timeInForce'],
  ['a missing client order ID', { newClientOrderId: '' }, openExpectation, 'clientOrderId'],
  ['a missing client algo ID', { clientAlgoId: undefined }, openExpectation, 'clientAlgoId'],
]) {
  test(`user has a conditional request with ${name} blocked`, () => {
    // Given a body that differs from the clicked order
    const base = expectation.mode === 'CLOSE' ? closeBody : openBody;
    const body = change === null ? '{"symbol":' : JSON.stringify({ ...base, ...change });

    // When it is matched
    const result = matchConditionalOrderRequest(body, expectation);

    // Then it is refused with the field that differs
    assert.deepEqual(result, { ok: false, reason });
  });
}

test('user sees each panel action mapped to its hedge-mode side and position side', () => {
  // Given the four panel actions
  const actions = ['开多', '开空', '平多', '平空'];

  // When each is looked up
  const sides = actions.map(action => CONDITIONAL_ACTION_SIDES[action]);

  // Then closing a long sells it and closing a short buys it back
  assert.deepEqual(sides, [
    { side: 'BUY', positionSide: 'LONG' },
    { side: 'SELL', positionSide: 'SHORT' },
    { side: 'SELL', positionSide: 'LONG' },
    { side: 'BUY', positionSide: 'SHORT' },
  ]);
});

for (const [name, payload, accepted] of [
  ['a NEW order with its own algo ID', { success: true, code: '000000', data: { algoStatus: 'NEW', clientAlgoId: 'web_algo_coin_1' } }, true],
  ['another order', { success: true, code: '000000', data: { algoStatus: 'NEW', clientAlgoId: 'web_algo_coin_2' } }, false],
  ['an order that is not NEW', { success: true, code: '000000', data: { algoStatus: 'CANCELED', clientAlgoId: 'web_algo_coin_1' } }, false],
  ['a success without data', { success: true, code: '000000', data: null }, false],
]) {
  test(`user counts a conditional acknowledgement only for ${name}`, () => {
    // Given an algo-order response for the request's algo ID
    const algoId = 'web_algo_coin_1';

    // When it is checked
    const result = isConditionalOrderAccepted(payload, algoId);

    // Then only the request's own NEW order counts as accepted
    assert.equal(result, accepted);
  });
}

test('user opens with the multiplier times a market minimum that covers the notional at the lowest price', () => {
  // Given a trigger below the book and the market rules
  const prices = ['80.9', '81.0', '81.02', '81.0'];

  // When a three-times click is sized
  const result = resolveConditionalMarketQty({ mode: 'OPEN', multiplier: '3', rules, prices });

  // Then 5.1 USDT at 80.9 needs 0.07 per unit, so three units are 0.21
  assert.deepEqual(result, { qty: '0.21', unitQty: '0.07' });
});

test('user closes with the multiplier times the market minimum and no notional floor', () => {
  // Given a reduce-only close, which needs no prices
  const prices = [];

  // When a two-times click is sized
  const result = resolveConditionalMarketQty({ mode: 'CLOSE', multiplier: '2', rules, prices });

  // Then it is two market minimums
  assert.deepEqual(result, { qty: '0.02', unitQty: '0.01' });
});

for (const [name, args, reason] of [
  ['missing market rules', { mode: 'CLOSE', rules: { ...rules, marketMaxQty: null }, prices: [] }, 'rules_missing'],
  ['an unreadable price', { mode: 'OPEN', rules, prices: ['80.9', null] }, 'notional_unavailable'],
  ['no minimum notional', { mode: 'OPEN', rules: { ...rules, minNotional: null }, prices: ['80.9'] }, 'notional_unavailable'],
  ['a quantity above the market maximum', { mode: 'CLOSE', rules: { ...rules, marketMaxQty: '0.01' }, prices: [] }, 'above_max'],
]) {
  test(`user gets no conditional quantity with ${name}`, () => {
    // Given rules or prices that cannot size a market order
    const request = { multiplier: '2', ...args };

    // When the click is sized
    const result = resolveConditionalMarketQty(request);

    // Then the reason is returned instead of a quantity
    assert.deepEqual(result, { reason });
  });
}
