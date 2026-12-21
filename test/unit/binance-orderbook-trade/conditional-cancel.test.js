import test from 'node:test';
import assert from 'node:assert/strict';

import {
  classifyConditionalRow,
  createConditionalCancelGuard,
  formatOptionCancelStatus,
  isConditionalCancelConfirmed,
  readCancellableConditionalOrders,
} from '../../../src/binance-orderbook-trade/core/conditional-cancel.js';
import {
  formatLocalizedText,
  UI_LOCALE_EN,
  UI_LOCALE_ZH_CN,
} from '../../../src/shared/ui-locale.js';

/** An `open-algo-order` item in the fields observed on RESOLVUSDT, 2026-12-20. */
function algo(algoId, { symbol = 'RESOLVUSDT', closePosition = false, algoStatus = 'NEW', quantity = '1.0' } = {}) {
  return {
    algoId, algoType: 'CONDITIONAL', clientAlgoId: `web_algo_coin_${algoId}`, orderType: 'STOP_MARKET',
    symbol, side: 'BUY', positionSide: 'SHORT', quantity, algoStatus, triggerPrice: '0.017', closePosition,
  };
}

test('user cancels only the current symbol\'s waiting conditional orders that carry a quantity', () => {
  // Given two quantity orders and one closePosition order on RESOLVUSDT, plus another symbol's and a triggered one.
  const payload = { success: true, data: [
    algo(4000002349707397), algo(4000002349707183),
    algo(4000002349714253, { closePosition: true, quantity: '0.0' }),
    algo(4000000000000001, { symbol: 'BTCUSDT' }),
    algo(4000000000000002, { algoStatus: 'TRIGGERED' }),
  ] };

  // When the cancellable orders are read for RESOLVUSDT.
  const result = readCancellableConditionalOrders(payload, 'RESOLVUSDT');

  // Then the two quantity orders are cancellable and the closePosition order is counted as kept.
  assert.deepEqual(result.cancellable.map(order => order.algoId), ['4000002349707397', '4000002349707183']);
  assert.equal(result.keptCount, 1);
});

test('user gets a contract error instead of a guess when an order lacks its ID or closePosition flag', () => {
  // Given current-symbol items without a boolean closePosition, with an unsafe ID, and a failed response.
  const missingFlag = { success: true, data: [{ ...algo(1), closePosition: undefined }] };
  const unsafeId = { success: true, data: [algo(2 ** 60)] };
  const failed = { success: false, data: null };
  const protectionWithQuantity = { success: true, data: [algo(3, { closePosition: true, quantity: '1.0' })] };
  const quantityWithoutOne = { success: true, data: [algo(4, { quantity: '0.0' })] };

  // When they are read.
  const read = payload => () => readCancellableConditionalOrders(payload, 'RESOLVUSDT');

  // Then each one is refused.
  assert.throws(read(missingFlag), /closePosition undefined/);
  assert.throws(read(unsafeId), /algoId/);
  assert.throws(read(failed), /no data list/);
  assert.throws(read(protectionWithQuantity), /closePosition true with quantity "1.0"/);
  assert.throws(read(quantityWithoutOne), /closePosition false with quantity "0.0"/);
});

test('user sees Conditional rows read as kept, cancellable or unreadable from their cell text', () => {
  // Given the cells of a closePosition row, a quantity row, and rows showing neither or both.
  const labels = ['全部平仓', 'Close Position'];
  const row = (quantityCell) => ['2026-12-20 16:09:39', 'RESOLVUSDT 永续', '市价止盈止损', '平空', '市价', quantityCell, '--', '是', '否'];

  // When each row is classified for RESOLV.
  const classify = (cells) => classifyConditionalRow(cells, 'RESOLV', labels);

  // Then only an exact closePosition label or an exact quantity of the base asset counts.
  assert.equal(classify(row('全部平仓')), 'kept');
  assert.equal(classify(row('1 RESOLV')), 'quantity');
  assert.equal(classify(row('0.5 RESOLV')), 'quantity');
  assert.equal(classify(row('1 HYPE')), null);
  assert.equal(classify(row('--')), null);
  assert.equal(classify([...row('1 RESOLV'), '全部平仓']), null);
});

test('user sends each allowed conditional cancel once and every other request is refused', () => {
  // Given a guard that allows two algo IDs.
  const guard = createConditionalCancelGuard(['11', '12']);

  // When the page sends an allowed cancel, the same one again, a closePosition order's, and unreadable bodies.
  const first = guard.admit(JSON.stringify({ algoId: 11, symbol: 'RESOLVUSDT' }));
  const repeated = guard.admit(JSON.stringify({ algoId: 11 }));
  const kept = guard.admit(JSON.stringify({ algoId: 13 }));
  const notJson = guard.admit('algoId=12');
  const notText = guard.admit(new URLSearchParams({ algoId: '12' }));
  const second = guard.admit(JSON.stringify({ algoId: 12 }));

  // Then only the first request of each allowed ID may be sent, and each refusal is explained.
  assert.equal(first, '11');
  assert.equal(second, '12');
  assert.deepEqual([repeated, kept, notJson, notText], [null, null, null, null]);
  assert.deepEqual(guard.refusals, [
    'algoId 11 was already sent',
    'algoId 13 is not a cancellable conditional order of this symbol',
    'request body is not JSON',
    'request body is not text',
  ]);
});

test('user sees a conditional cancel count only when Binance confirmed it for that exact order', () => {
  // Given the response observed on 2026-12-20 and variants of it.
  const ok = { code: '000000', success: true, data: { algoId: 4000002349707397, code: '200', msg: 'success' } };

  // When each response is checked for algo 4000002349707397.
  const check = (status, payload) => isConditionalCancelConfirmed(status, payload, '4000002349707397');

  // Then only the exact success counts.
  assert.equal(check(200, ok), true);
  assert.equal(check(200, { ...ok, data: { ...ok.data, algoId: 4000002349707183 } }), false);
  assert.equal(check(200, { ...ok, data: { ...ok.data, msg: 'Unknown order' } }), false);
  assert.equal(check(200, { ...ok, success: false, code: '-2011' }), false);
  assert.equal(check(503, ok), false);
});

test('user cannot start a conditional batch without a symbol or with an empty or repeated allow-list', () => {
  // Given a valid payload and malformed batch inputs.
  const payload = { success: true, data: [algo(1)] };

  // When the batch inputs are used.
  const noSymbol = () => readCancellableConditionalOrders(payload, '');
  const empty = () => createConditionalCancelGuard([]);
  const repeated = () => createConditionalCancelGuard(['1', '1']);
  const malformedItem = () => readCancellableConditionalOrders({ success: true, data: [{ algoId: 1 }] }, 'RESOLVUSDT');

  // Then each one is refused before any request.
  assert.throws(noSymbol, /needs a symbol/);
  assert.throws(empty, /distinct algo IDs/);
  assert.throws(repeated, /distinct algo IDs/);
  assert.throws(malformedItem, /lacks symbol or algoStatus/);
});

test('user sees a request refused for its method keep its reason', () => {
  // Given a guard for one algo ID.
  const guard = createConditionalCancelGuard(['11']);

  // When a non-POST request on the cancel path is refused.
  const result = guard.refuse('method DELETE');

  // Then nothing is admitted and the reason is kept.
  assert.equal(result, null);
  assert.deepEqual(guard.refusals, ['method DELETE']);
});

test('user sees exact Option-cancel status across no-order, protection-only, and completed outcomes', () => {
  // Given all combinations of Basic cleared, quantity conditional cancellations, and kept close-position orders.
  const cases = [
    {
      input: { basicCleared: false, cancelledCount: 0, keptCount: 0 },
      zh: '当前交易对无挂单',
      en: 'No open orders for this symbol',
    },
    {
      input: { basicCleared: false, cancelledCount: 0, keptCount: 1 },
      zh: '无可撤挂单 · 保留全部平仓 1 笔',
      en: 'No cancellable orders · 1 close-position kept',
    },
    {
      input: { basicCleared: true, cancelledCount: 0, keptCount: 0 },
      zh: '撤单已完成',
      en: 'Cancellation completed',
    },
    {
      input: { basicCleared: true, cancelledCount: 0, keptCount: 2 },
      zh: '撤单已完成 · 保留全部平仓 2 笔',
      en: 'Cancellation completed · 2 close-position kept',
    },
    {
      input: { basicCleared: false, cancelledCount: 2, keptCount: 0 },
      zh: '撤单已完成 · 条件委托已撤 2 笔',
      en: 'Cancellation completed · 2 conditional cancelled',
    },
    {
      input: { basicCleared: true, cancelledCount: 2, keptCount: 1 },
      zh: '撤单已完成 · 条件委托已撤 2 笔 · 保留全部平仓 1 笔',
      en: 'Cancellation completed · 2 conditional cancelled · 1 close-position kept',
    },
  ];

  // When each outcome is formatted for Chinese and English panels.
  const formatted = cases.map(({ input }) => {
    const status = formatOptionCancelStatus(input);
    return {
      zh: formatLocalizedText(status, UI_LOCALE_ZH_CN),
      en: formatLocalizedText(status, UI_LOCALE_EN),
    };
  });

  // Then each status states only what was checked, cancelled, or kept.
  cases.forEach(({ zh, en }, index) => {
    assert.deepEqual(formatted[index], { zh, en });
  });
});
