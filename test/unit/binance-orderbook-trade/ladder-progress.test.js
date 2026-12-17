import { captureThrownError } from '../../helpers/orderbook-migration-errors.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatLocalizedText,
  localizedText,
  UI_LOCALE_EN,
  UI_LOCALE_ZH_CN,
} from '../../../src/shared/ui-locale.js';

import {
  createLadderProgress,
  formatCompletedLadderProgress,
  formatFailedLadderProgress,
  formatInterruptedLadderProgress,
  formatPositionClosedLadderProgress,
  formatStoppedLadderProgress,
  getLadderReferenceMakerPrice,
  recordLadderAcknowledgedMaker,
  recordLadderCancelledOrder,
  recordLadderSubmittedOrder,
  releaseLadderMakers,
  setLadderPlannedOrders,
  snapshotLadderProgress,
} from '../../../src/binance-orderbook-trade/core/ladder-progress.js';

const zh = (value) => formatLocalizedText(value, UI_LOCALE_ZH_CN);
const en = (value) => formatLocalizedText(value, UI_LOCALE_EN);

test("user sees that ladder progress snapshot is detached from later mutations", () => {
  // Given the ladder task and confirmed activity are available
  const progress = createLadderProgress();
  setLadderPlannedOrders(progress, 2);
  recordLadderSubmittedOrder(progress);

  const snapshot = snapshotLadderProgress(progress);
  // When the progress snapshot or status is produced
  recordLadderSubmittedOrder(progress);

  // Then sees that ladder progress snapshot is detached from later mutations
  assert.deepEqual(snapshot, {
    submittedOrders: 1,
    cancelledOrders: 0,
    plannedOrders: 2,
    currentPlanSubmittedOrders: 1,
  });
});

test("user sees that stopped ladder status reports confirmed submitted and cancelled orders", () => {
  // Given the ladder task and confirmed activity are available
  const progress = createLadderProgress();

  setLadderPlannedOrders(progress, 5);
  recordLadderSubmittedOrder(progress);
  recordLadderSubmittedOrder(progress);
  // When the progress snapshot or status is produced
  recordLadderCancelledOrder(progress, null);

  // Then sees that stopped ladder status reports confirmed submitted and cancelled orders
  assert.deepEqual(progress, {
    makers: [],
    submittedOrders: 2,
    cancelledOrders: 1,
    plannedOrders: 5,
    currentPlanSubmittedOrders: 2,
  });
  assert.equal(
    zh(formatStoppedLadderProgress('阶梯开空', progress)),
    '阶梯开空已停止 · 已挂 2/5 笔 · 已撤 1 笔',
  );
});

test("user sees that stopped ladder status omits counters for actions that did not happen", () => {
  // Given the ladder task and confirmed activity are available
  const scenarioInputs = ['阶梯平多', createLadderProgress()];

  // When the progress snapshot or status is produced
  const observed = zh(formatStoppedLadderProgress(...scenarioInputs));

  // Then sees that stopped ladder status omits counters for actions that did not happen
  assert.equal(
    observed,
    '阶梯平多已停止',
  );

  const submittedOnly = createLadderProgress();
  setLadderPlannedOrders(submittedOnly, 3);
  recordLadderSubmittedOrder(submittedOnly);
  assert.equal(
    zh(formatStoppedLadderProgress('阶梯平空', submittedOnly)),
    '阶梯平空已停止 · 已挂 1/3 笔',
  );

  const stoppedBeforeFirstOrder = createLadderProgress();
  setLadderPlannedOrders(stoppedBeforeFirstOrder, 5);
  assert.equal(
    zh(formatStoppedLadderProgress('阶梯开空', stoppedBeforeFirstOrder)),
    '阶梯开空已停止 · 已挂 0/5 笔',
  );

  const cancelledOnly = createLadderProgress();
  recordLadderCancelledOrder(cancelledOnly, null);
  assert.equal(
    zh(formatStoppedLadderProgress('阶梯开多', cancelledOnly)),
    '阶梯开多已停止 · 已撤 1 笔',
  );
});

test("user sees that completed ladder status names the action and confirmed result", () => {
  // Given the ladder task and confirmed activity are available
  const progress = createLadderProgress();
  setLadderPlannedOrders(progress, 5);
  // When the progress snapshot or status is produced
  for (let index = 0; index < 5; index += 1) recordLadderSubmittedOrder(progress);

  // Then sees that completed ladder status names the action and confirmed result
  assert.equal(
    zh(formatCompletedLadderProgress('阶梯平空', 5, 5, progress)),
    '阶梯平空已完成 · 已挂 5/5 笔',
  );

  const progressWithCancellation = createLadderProgress();
  setLadderPlannedOrders(progressWithCancellation, 5);
  for (let index = 0; index < 5; index += 1) recordLadderSubmittedOrder(progressWithCancellation);
  recordLadderCancelledOrder(progressWithCancellation, null);
  assert.equal(
    zh(formatCompletedLadderProgress('阶梯平空', 5, 5, progressWithCancellation)),
    '阶梯平空已完成 · 已挂 5/5 笔 · 已撤 1 笔',
  );
});

test("user sees that confirmed flat position is an ended business outcome with retained progress", () => {
  // Given the ladder task and confirmed activity are available
  const progress = createLadderProgress();
  setLadderPlannedOrders(progress, 3);
  // When the progress snapshot or status is produced
  recordLadderCancelledOrder(progress, null);

  // Then sees that confirmed flat position is an ended business outcome with retained progress
  assert.equal(
    zh(formatPositionClosedLadderProgress('阶梯平空', progress)),
    '阶梯平空已结束 · 当前方向已无持仓 · 已挂 0/3 笔 · 已撤 1 笔',
  );
});

test("user sees that failed and interrupted ladder statuses retain confirmed progress", () => {
  // Given the ladder task and confirmed activity are available
  const progress = createLadderProgress();
  setLadderPlannedOrders(progress, 5);
  recordLadderSubmittedOrder(progress);
  // When the progress snapshot or status is produced
  recordLadderCancelledOrder(progress, null);

  // Then sees that failed and interrupted ladder statuses retain confirmed progress
  assert.equal(
    zh(formatFailedLadderProgress('阶梯开多', '数量框状态未稳定', progress)),
    '阶梯开多失败：已挂 1/5 笔 · 已撤 1 笔 · 数量框状态未稳定',
  );
  assert.equal(
    zh(formatInterruptedLadderProgress('阶梯开多', '交易对已切换', progress)),
    '阶梯开多已中止：交易对已切换 · 已挂 1/5 笔 · 已撤 1 笔',
  );

  assert.equal(
    zh(formatFailedLadderProgress('阶梯开空', '数量框状态未稳定', createLadderProgress())),
    '阶梯开空失败：数量框状态未稳定',
  );
  assert.equal(
    zh(formatInterruptedLadderProgress('阶梯平多', '交易对已切换', createLadderProgress())),
    '阶梯平多已中止：交易对已切换',
  );

  const buttonNotReady = createLadderProgress();
  setLadderPlannedOrders(buttonNotReady, 2);
  recordLadderSubmittedOrder(buttonNotReady);
  assert.equal(
    zh(formatFailedLadderProgress(
      '阶梯开空',
      '下单按钮 3 秒内未恢复可点击',
      buttonNotReady,
    )),
    '阶梯开空失败：已挂 1/2 笔 · 下单按钮 3 秒内未恢复可点击',
  );
});

test("user sees that ladder progress rejects invalid counters instead of masking them", () => {
  // Given the ladder task and confirmed activity are available
  const scenarioInputs = ['阶梯开多', { submittedOrders: -1, cancelledOrders: 0 }];

  // When the progress snapshot or status is produced
  const observedFailure = captureThrownError(() => formatStoppedLadderProgress(...scenarioInputs));

  // Then sees that ladder progress rejects invalid counters instead of masking them
  assert.match(observedFailure.message, /阶梯进度状态无效/);
  assert.throws(
    () => recordLadderCancelledOrder({ makers: [], submittedOrders: 0, cancelledOrders: 1.5 }, null),
    /阶梯进度状态无效/,
  );
  assert.throws(
    () => formatCompletedLadderProgress('阶梯开多', 1, 2, {
      submittedOrders: 1,
      cancelledOrders: 0,
      plannedOrders: 2,
      currentPlanSubmittedOrders: 1,
    }),
    /阶梯完成进度与计划不一致/,
  );

  assert.throws(
    () => setLadderPlannedOrders(createLadderProgress(), 0),
    /阶梯计划笔数无效/,
  );

  const completedProgress = createLadderProgress();
  setLadderPlannedOrders(completedProgress, 1);
  recordLadderSubmittedOrder(completedProgress);
  assert.throws(
    () => recordLadderSubmittedOrder(completedProgress),
    /阶梯已挂笔数超过计划/,
  );
});

test("user sees that a replacement plan resets only the ratio numerator and retains cumulative activity", () => {
  // Given the ladder task and confirmed activity are available
  const progress = createLadderProgress();
  setLadderPlannedOrders(progress, 5);
  recordLadderSubmittedOrder(progress);
  recordLadderSubmittedOrder(progress);
  recordLadderCancelledOrder(progress, null);
  recordLadderCancelledOrder(progress, null);
  recordLadderAcknowledgedMaker(progress, { price: '101', clientOrderId: 'web_1' });

  setLadderPlannedOrders(progress, 3);
  // When the progress snapshot or status is produced
  recordLadderSubmittedOrder(progress);

  // Then sees that a replacement plan resets only the ratio numerator and retains cumulative activity
  assert.equal(
    zh(formatStoppedLadderProgress('阶梯平空', progress)),
    '阶梯平空已停止 · 已挂 1/3 笔 · 已撤 2 笔',
  );
  assert.deepEqual(progress, {
    makers: [{ price: '101', clientOrderId: 'web_1' }],
    submittedOrders: 3,
    cancelledOrders: 2,
    plannedOrders: 3,
    currentPlanSubmittedOrders: 1,
  });
});

test("user sees that ladder progress renders the same result data in English", () => {
  // Given the ladder task and confirmed activity are available
  const progress = createLadderProgress();
  setLadderPlannedOrders(progress, 3);
  recordLadderSubmittedOrder(progress);
  // When the progress snapshot or status is produced
  recordLadderCancelledOrder(progress, null);

  // Then sees that ladder progress renders the same result data in English
  assert.equal(
    en(formatFailedLadderProgress(
      localizedText('阶梯平空', 'Close Short'),
      localizedText('数量框状态未稳定', 'Quantity input did not stabilize'),
      progress,
    )),
    'Close Short failed: Placed 1/3 · Cancelled 1 · Quantity input did not stabilize',
  );
});

test('user follows the outermost maker this round still has open', () => {
  // Given three acknowledged bid makers and one ask maker progress
  const bids = createLadderProgress();
  for (const [price, clientOrderId] of [['80.9', 'web_1'], ['80.4', 'web_2'], ['79.9', 'web_3']]) {
    recordLadderAcknowledgedMaker(bids, { price, clientOrderId });
  }
  const asks = createLadderProgress();
  recordLadderAcknowledgedMaker(asks, { price: '81.1', clientOrderId: 'web_a' });
  recordLadderAcknowledgedMaker(asks, { price: '81.6', clientOrderId: 'web_b' });

  // When an unrelated order and then a middle maker are cancelled
  recordLadderCancelledOrder(bids, 'older-close-client');
  const afterUnrelated = getLadderReferenceMakerPrice(bids, 'BID');
  recordLadderCancelledOrder(bids, 'web_2');
  const afterMiddle = getLadderReferenceMakerPrice(bids, 'BID');

  // Then the reference stays on the outermost open maker in each direction
  assert.deepEqual([afterUnrelated, afterMiddle, getLadderReferenceMakerPrice(asks, 'ASK')], ['79.9', '79.9', '81.6']);
  assert.equal(bids.cancelledOrders, 2);
});

test('user falls back to the next open maker and then to the book as makers are cancelled', () => {
  // Given two acknowledged bid makers
  const progress = createLadderProgress();
  recordLadderAcknowledgedMaker(progress, { price: '80.9', clientOrderId: 'web_1' });
  recordLadderAcknowledgedMaker(progress, { price: '80.4', clientOrderId: 'web_2' });

  // When the outermost maker is cancelled, and then the remaining one
  recordLadderCancelledOrder(progress, 'web_2');
  const afterOutermost = getLadderReferenceMakerPrice(progress, 'BID');
  recordLadderCancelledOrder(progress, 'web_1');

  // Then the reference moves inward and finally clears so the next plan starts from the book
  assert.equal(afterOutermost, '80.9');
  assert.equal(getLadderReferenceMakerPrice(progress, 'BID'), null);
});

test('user rejects a maker without a usable client order ID or price', () => {
  // Given a progress with one acknowledged maker
  const progress = createLadderProgress();
  recordLadderAcknowledgedMaker(progress, { price: '80.9', clientOrderId: 'web_1' });

  // When invalid makers or cancellation identities are recorded
  const errors = [
    () => recordLadderAcknowledgedMaker(progress, { price: '80.4', clientOrderId: 'web_1' }),
    () => recordLadderAcknowledgedMaker(progress, { price: '80.4', clientOrderId: null }),
    () => recordLadderAcknowledgedMaker(progress, { price: '0', clientOrderId: 'web_2' }),
    () => recordLadderCancelledOrder(progress, ''),
    () => getLadderReferenceMakerPrice(progress, 'MID'),
  ].map((run) => captureThrownError(run).message);

  // Then each is refused and the recorded maker is unchanged
  assert.deepEqual(errors, [
    '阶梯挂单客户端订单编号重复',
    '阶梯挂单缺少客户端订单编号',
    '阶梯挂单价格无效',
    '已撤订单客户端编号无效',
    'Unknown ladder price side: MID',
  ]);
  assert.deepEqual(progress.makers, [{ price: '80.9', clientOrderId: 'web_1' }]);
});

test('user gets new makers priced from the book again after every order was cancelled', () => {
  // Given a round that still has two open asks.
  const progress = createLadderProgress();
  recordLadderAcknowledgedMaker(progress, { price: '100', clientOrderId: 'a' });
  recordLadderAcknowledgedMaker(progress, { price: '101', clientOrderId: 'b' });
  assert.equal(getLadderReferenceMakerPrice(progress, 'ASK'), '101');

  // When the user's cancellation cleared the contract.
  releaseLadderMakers(progress);

  // Then no earlier price limits the next maker.
  assert.equal(getLadderReferenceMakerPrice(progress, 'ASK'), null);
});
