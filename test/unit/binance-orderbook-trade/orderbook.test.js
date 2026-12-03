import { captureThrownError } from '../../helpers/orderbook-migration-errors.js';
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  calculateDisplayStepPrice,
  inferOrderbookDisplayStep,
  planBufferedMakerPrices,
  repriceRemainingLadderOrders,
} from '../../../src/binance-orderbook-trade/core/orderbook.js';

test("user infers orderbook display step from adjacent visible prices", () => {
  // Given visible depth prices and ladder quantities are available
  const scenarioInputs = [['100', '99.5', '99']];

  // When the orderbook price plan is calculated
  const observed = inferOrderbookDisplayStep(...scenarioInputs);

  // Then infers orderbook display step from adjacent visible prices
  assert.equal(observed, '0.5');
  assert.equal(inferOrderbookDisplayStep(['100', '100', '99.8', '99.7']), '0.1');
  assert.equal(inferOrderbookDisplayStep(['100']), null);
});

test("user calculates missing display-step prices by side", () => {
  // Given visible depth prices and ladder quantities are available
  const scenarioInputs = ['100', '0.5', 'ASK', 2];

  // When the orderbook price plan is calculated
  const observed = calculateDisplayStepPrice(...scenarioInputs);

  // Then calculates missing display-step prices by side
  assert.equal(observed, '101');
  assert.equal(calculateDisplayStepPrice('100', '0.5', 'BID', 2), '99');
  assert.equal(calculateDisplayStepPrice('0.1', '0.5', 'BID', 1), null);
});

test("user plans buffered maker prices from displayed depth and inferred display step", () => {
  // Given visible depth prices and ladder quantities are available
  const scenarioInputs = [{
    prices: ['100', '99.5'],
    side: 'BID',
    levels: 3,
    ladderStep: 1,
    bufferLevels: 1,
  }];

  // When the orderbook price plan is calculated
  const observed = planBufferedMakerPrices(...scenarioInputs);

  // Then plans buffered maker prices from displayed depth and inferred display step
  assert.deepEqual(observed, ['99.5', '99', '98.5']);

  assert.deepEqual(planBufferedMakerPrices({
    prices: ['100', '100.5'],
    side: 'ASK',
    levels: 3,
    ladderStep: 1,
    bufferLevels: 1,
  }), ['100.5', '101', '101.5']);
});

test("user uses UI display step instead of exchange tick size assumptions", () => {
  // Given visible depth prices and ladder quantities are available
  const scenarioInputs = [{
    prices: ['100', '99.5', '99', '98.5'],
    side: 'BID',
    levels: 2,
    ladderStep: 2,
    bufferLevels: 1,
  }];

  // When the orderbook price plan is calculated
  const observed = planBufferedMakerPrices(...scenarioInputs);

  // Then uses UI display step instead of exchange tick size assumptions
  assert.deepEqual(observed, ['99.5', '98.5']);
});

test("user reprices only remaining ladder orders and preserves quantities", () => {
  // Given visible depth prices and ladder quantities are available
  const orders = [
    { price: '100', qty: '0.01' },
    { price: '101', qty: '0.02' },
    { price: '102', qty: '0.03' },
  ];

  // When the orderbook price plan is calculated
  const observed = repriceRemainingLadderOrders({
    orders,
    completedCount: 1,
    prices: ['103', '104'],
  });

  // Then reprices only remaining ladder orders and preserves quantities
  assert.deepEqual(observed, [
    { price: '100', qty: '0.01' },
    { price: '103', qty: '0.02' },
    { price: '104', qty: '0.03' },
  ]);
  assert.deepEqual(orders, [
    { price: '100', qty: '0.01' },
    { price: '101', qty: '0.02' },
    { price: '102', qty: '0.03' },
  ]);
});

test("user sees that remaining ladder repricing rejects incomplete or invalid progress", () => {
  // Given visible depth prices and ladder quantities are available
  const orders = [
    { price: '100', qty: '0.01' },
    { price: '101', qty: '0.02' },
  ];

  // When the orderbook price plan is calculated
  const observedFailure = captureThrownError(() => repriceRemainingLadderOrders({
    orders,
    completedCount: 1,
    prices: [],
  }));

  // Then sees that remaining ladder repricing rejects incomplete or invalid progress
  assert.match(observedFailure.message, /重定价数量不一致：预期 1 个价格/);
  assert.throws(() => repriceRemainingLadderOrders({
    orders,
    completedCount: 3,
    prices: [],
  }), /已完成阶梯订单数无效/);
});

for (const { side, prices, expected, wide, boundary } of [
  { side: 'ASK', prices: ['100', '101', '103'], expected: ['101', '103', '104', '105'], wide: ['101', '109', '116'], boundary: '108' },
  { side: 'BID', prices: ['100', '99', '97'], expected: ['99', '97', '96', '95'], wide: ['99', '91', '84'], boundary: '92' },
]) {
  test(`user extends a sparse ${side} ladder beyond the last visible price`, () => {
    // Given the last two visible rows span two price increments.
    const options = { prices, side };
    // When the plan needs additional rows at either the smallest or widest gap.
    const narrowPlan = planBufferedMakerPrices({ ...options, levels: 4, ladderStep: 1 });
    const widePlan = planBufferedMakerPrices({ ...options, levels: 3, ladderStep: 7 });
    // Then extrapolated prices continue beyond the visible tail at the selected gap.
    assert.deepEqual(narrowPlan, expected);
    assert.deepEqual(widePlan, wide);
  });

  test(`user reprices a ${side} ladder outward from a maker already beyond the refreshed book`, () => {
    // Given the most recent confirmed maker is beyond every currently visible row.
    const options = { prices, side, levels: 2, ladderStep: 1, lastMakerPrice: boundary };
    // When the remaining two makers are repriced at a one-row gap.
    const result = planBufferedMakerPrices(options);
    // Then new prices extend from the confirmed maker without repeating a completed order.
    assert.deepEqual(result, side === 'ASK' ? ['109', '110'] : ['91', '90']);
  });
}

test('user keeps an already outward buffered quote when the best price straddles the confirmed maker', () => {
  // Given the best ask and buffered ask fall on opposite sides of the last maker.
  const prices = ['99', '101', '102', '103', '104', '105', '106'];
  // When the ladder replans two quotes after a confirmed sell at 100.
  const result = planBufferedMakerPrices({ prices, side: 'ASK', levels: 2, ladderStep: 5, lastMakerPrice: '100' });
  // Then the first safe visible quote and the chosen five-row gap are retained.
  assert.deepEqual(result, ['101', '106']);
});

test('user waits for more depth when the only visible row cannot establish the maker buffer', () => {
  // Given the refreshed ask has one visible level outside the last confirmed price.
  const options = { prices: ['101'], side: 'ASK', lastMakerPrice: '100', ladderStep: 1, levels: 1 };
  // When the remaining maker price is requested.
  const quotes = planBufferedMakerPrices(options);
  // Then the sole best ask cannot stand in for the missing buffered quote.
  assert.deepEqual(quotes, []);
});
