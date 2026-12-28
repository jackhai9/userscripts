import { test, expect } from '../test.js';
import { CURRENT_SYMBOL, OTHER_SYMBOL, createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { openUserscriptScenario, readFixtureState } from '../helpers/userscript-page.js';
import { advanceClockUntil, installScenarioClock } from '../helpers/scenario-clock.js';

const PANEL = '#jh-binance-close-qty-multiplier-panel';
const STATUS = '#jh-binance-ladder-status';
const STOP = '[data-ladder-stop]';
const CANCEL = '[data-ladder-cancel-symbol="true"]';
const CLOSE_SHORT = '[data-ladder-action="CLOSE_SHORT"]';
const WAIT = { timeout: 15_000 };

function basicOrders(count, symbol = CURRENT_SYMBOL, prefix = 'basic') {
  return Array.from({ length: count }, (_, index) => ({
    id: `${prefix}-${index}`,
    orderId: (symbol === CURRENT_SYMBOL ? 2000 : 8000) + index,
    clientOrderId: `${prefix}-client-${index}`,
    symbol,
    kind: 'basic',
    side: '平空',
    price: String(82 + index * 0.1),
    quantity: '0.1',
  }));
}

function conditionalOrder(id, algoId, { closePosition = false, symbol = CURRENT_SYMBOL } = {}) {
  return {
    id,
    symbol,
    kind: 'conditional',
    side: '平空',
    price: '95.0',
    quantity: '0.2',
    algoId,
    closePosition,
  };
}

function immediateSuccesses(count) {
  return Array.from({ length: count }, () => ({ outcome: 'success', delivery: 'immediate' }));
}

async function openContinuousCleanupScenario(page, { orders, host = {}, ui = {} }) {
  const loaded = await openUserscriptScenario(page, createCancelScenario({
    positions: [{ symbol: CURRENT_SYMBOL, side: 'SHORT', quantity: '100' }],
    orders,
    ui: { tradeMode: 'CLOSE', orderbookPrecision: '0.1', accountTab: 'positions', hideOtherSymbols: false, ...ui },
    host: {
      cancelQuestion: 'counted',
      submitApiResponses: immediateSuccesses(20),
      ...host,
    },
  }));
  const panel = page.locator(PANEL);
  await panel.locator('[data-ladder-group="levels"][data-ladder-value="3"]').click();
  return { ...loaded, panel };
}

test('user keeps 39 current-symbol Basic orders untouched even when other symbols and conditionals push total count above 40', async ({ page }) => {
  // Given 39 current-symbol Basic orders, 15 other-symbol Basic orders, and 5 conditional orders (total 59 >= 40).
  const orders = [
    ...basicOrders(39, CURRENT_SYMBOL, 'cur'),
    ...basicOrders(15, OTHER_SYMBOL, 'oth'),
    ...Array.from({ length: 5 }, (_, i) => conditionalOrder(`cond-${i}`, 500 + i)),
  ];
  const host = await openContinuousCleanupScenario(page, {
    orders,
    host: {
      submitApiResponses: [
        { outcome: 'success', delivery: 'immediate' },
        { outcome: 'success', delivery: 'immediate' },
        { outcome: 'success', delivery: 'manual' },
      ],
    },
  });

  // When the user starts continuous close-short.
  await page.locator(CLOSE_SHORT).click({ modifiers: ['Alt'] });
  await expect.poll(host.pendingSubmitSequences, WAIT).toEqual([3]);
  await page.locator(STOP).click();
  await host.releaseSubmitResponse(3);
  await expect(page.locator(STATUS)).toContainText('已停止', WAIT);

  // Then open-orders was checked once, no Cancel All ran, and all 39 Basic orders remained untouched alongside the 3 submissions.
  expect(host.basicOrderReads()).toBe(1);
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'cancel-requested')).toEqual([]);
  expect(state.events.filter(({ type }) => type === 'order-submit-api-success')).toHaveLength(3);
  expect(state.orders.filter(({ symbol, kind }) => symbol === CURRENT_SYMBOL && kind === 'basic')).toHaveLength(39);
  expect(host.errors).toEqual([]);
});

test('user automatically clears 40 current-symbol Basic orders across continuous rounds despite a delayed dialog', async ({ page }) => {
  // Given 37 current-symbol Basic orders, one quantity conditional, one closePosition TP/SL, and two other-symbol Basic orders.
  const initialOrders = [
    ...basicOrders(37, CURRENT_SYMBOL, 'cur'),
    conditionalOrder('cond-qty', 601, { closePosition: false }),
    conditionalOrder('cond-tpsl', 602, { closePosition: true }),
    ...basicOrders(2, OTHER_SYMBOL, 'oth'),
  ];
  const roundOneAddedOrders = basicOrders(3, CURRENT_SYMBOL, 'round1').map((order, index) => ({
    ...order,
    orderId: 5000 + index,
  }));
  const host = await openContinuousCleanupScenario(page, {
    orders: initialOrders,
    host: {
      dialogRevealDelayMs: 2200,
      submitApiResponses: [
        ...immediateSuccesses(2),
        { outcome: 'success', delivery: 'manual' },
        { outcome: 'success', delivery: 'manual' },
        ...immediateSuccesses(6),
      ],
    },
  });

  // When round 1 places 3 orders (which Binance lists, bringing current-symbol Basic orders from 37 to 40) and round 2 begins.
  await page.locator(CLOSE_SHORT).click({ modifiers: ['Alt'] });
  await expect.poll(host.pendingSubmitSequences, WAIT).toEqual([3]);
  // Mirror Binance listing the 3 newly placed orders in the Basic open-orders book.
  await page.evaluate((nextOrders) => window.__BINANCE_FIXTURE__.setOrders(nextOrders), [
    ...initialOrders,
    ...roundOneAddedOrders,
  ]);
  await host.releaseSubmitResponse(3);
  await expect.poll(host.pendingSubmitSequences, WAIT).toEqual([4]);

  // Then round 2 ran current-symbol Basic Cancel All automatically before its first order, keeping conditionals and other symbols.
  const stateBeforeStop = await readFixtureState(page);
  const timeline = stateBeforeStop.events
    .filter(({ type }) => ['order-submitted', 'cancel-requested'].includes(type))
    .map(({ type, symbol }) => (type === 'cancel-requested' ? `cancel:${symbol}` : 'submit'));
  expect(timeline).toEqual(['submit', 'submit', 'submit', `cancel:${CURRENT_SYMBOL}`, 'submit']);
  expect(stateBeforeStop.orders.filter(({ symbol, kind }) => symbol === CURRENT_SYMBOL && kind === 'conditional').map(({ id }) => id).sort())
    .toEqual(['cond-qty', 'cond-tpsl']);
  expect(stateBeforeStop.orders.filter(({ symbol }) => symbol === OTHER_SYMBOL)).toHaveLength(2);
  expect(stateBeforeStop.orders.filter(({ symbol, kind }) => symbol === CURRENT_SYMBOL && kind === 'basic')).toHaveLength(0);
  expect(stateBeforeStop.accountTab).toBe('positions');
  expect(stateBeforeStop.hideOtherSymbols).toBe(false);

  await page.locator(STOP).click();
  await host.releaseSubmitResponse(4);
  await expect(page.locator(STATUS)).toContainText('已停止', WAIT);
  expect(host.errors).toEqual([]);
});

test('user sees continuous close stop cleanly without retrying when automatic cleanup fails', async ({ page }) => {
  // Given 40 current-symbol Basic orders and a host whose native cancellation dialog never appears.
  const host = await openContinuousCleanupScenario(page, {
    orders: basicOrders(40),
    host: { dialogMode: 'missing' },
  });

  // When the user starts continuous close-short.
  await page.locator(CLOSE_SHORT).click({ modifiers: ['Alt'] });

  // Then continuous close ends as failed with its continuous identity and issues no order or second Cancel All.
  await expect(page.locator(STATUS)).toContainText('连续阶梯平空 · 失败', WAIT);
  await expect(page.locator(STATUS)).toContainText('未识别到撤单确认弹窗');
  await expect(page.locator(STOP)).toHaveCount(0);
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'order-submitted')).toEqual([]);
  expect(state.events.filter(({ type }) => type === 'cancel-requested')).toEqual([]);
  expect(host.errors).toEqual([]);
});

test('user stops continuous close without re-opening the dialog when dismissing a non-auto-confirmed cleanup dialog', async ({ page }) => {
  // Given 40 current-symbol Basic orders and a static Cancel All dialog that does not name the contract.
  const host = await openContinuousCleanupScenario(page, {
    orders: basicOrders(40),
    host: { cancelQuestion: 'static' },
  });

  // When the user starts continuous close-short and clicks Cancel on the manual dialog.
  await page.locator(CLOSE_SHORT).click({ modifiers: ['Alt'] });
  await expect(page.getByRole('dialog')).toBeVisible(WAIT);
  await expect(page.locator(STATUS)).toContainText('连续阶梯平空');
  await page.getByRole('button', { name: '取消' }).click();

  // Then the continuous session ends cleanly without opening another dialog or submitting orders.
  await expect(page.locator(STATUS)).toContainText('连续阶梯平空 · 失败', WAIT);
  await expect(page.locator(STATUS)).toContainText('撤单已取消');
  await expect(page.locator(STOP)).toHaveCount(0);
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'order-submitted')).toEqual([]);
  expect(state.orders.filter(({ symbol, kind }) => symbol === CURRENT_SYMBOL && kind === 'basic')).toHaveLength(40);
  expect(host.errors).toEqual([]);
});

test('user stops continuous close immediately while the open-orders cleanup check is in flight', async ({ page }) => {
  // Given 40 current-symbol Basic orders and a held open-orders read.
  const host = await openContinuousCleanupScenario(page, {
    orders: basicOrders(40),
    host: { heldBasicOrderReads: 1 },
  });

  // When the user starts continuous close-short and clicks Stop before open-orders answers.
  await page.locator(CLOSE_SHORT).click({ modifiers: ['Alt'] });
  await expect.poll(host.basicOrderReads, WAIT).toBe(1);
  await page.locator(STOP).click();
  await expect(page.locator(STATUS)).toContainText('连续阶梯平空 · 已停止', WAIT);
  await expect(page.locator(STOP)).toHaveCount(0);

  // When the held response finally arrives.
  host.releaseBasicOrderRead();
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

  // Then neither cancellation nor order placement ever ran.
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => ['cancel-requested', 'dialog-opened', 'order-submitted'].includes(type))).toEqual([]);
  expect(host.errors).toEqual([]);
});

test('user stops continuous close without hanging when Stop is clicked while a manual cleanup dialog is open', async ({ page }) => {
  // Given 40 current-symbol Basic orders and a static Cancel All dialog requiring manual confirmation.
  const host = await openContinuousCleanupScenario(page, {
    orders: basicOrders(40),
    host: { cancelQuestion: 'static' },
  });

  // When the manual dialog opens and the user triggers Stop in the panel.
  await page.locator(CLOSE_SHORT).click({ modifiers: ['Alt'] });
  await expect(page.getByRole('dialog')).toBeVisible(WAIT);
  await page.locator(STOP).evaluate((button) => button.click());

  // Then continuous close exits immediately without confirming the dialog or holding the stop state.
  await expect(page.locator(STATUS)).toContainText('连续阶梯平空 · 已停止', WAIT);
  await expect(page.locator(STOP)).toHaveCount(0);
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'cancel-requested')).toEqual([]);
  expect(state.events.filter(({ type }) => type === 'order-submitted')).toEqual([]);
  expect(host.errors).toEqual([]);
});

test('user recovers from a transient open-orders 503 during cleanup check and still clears at 40 on retry', async ({ page }) => {
  // Given 40 current-symbol Basic orders and one transient HTTP 503 on the first open-orders read.
  await installScenarioClock(page);
  const host = await openContinuousCleanupScenario(page, {
    orders: basicOrders(40),
    host: {
      basicOrderReadFailures: 1,
      submitApiResponses: [{ outcome: 'success', delivery: 'manual' }, ...immediateSuccesses(5)],
    },
  });

  // When the user starts continuous close-short and virtual time advances past the 3 s recovery cooldown.
  await page.locator(CLOSE_SHORT).click({ modifiers: ['Alt'] });
  await advanceClockUntil(page, async () => (await page.locator(STATUS).textContent()).includes('基础委托查询暂未完成'),
    'transient open-orders failure must enter recovery cooldown');
  expect((await readFixtureState(page)).events.filter(({ type }) => type === 'cancel-requested')).toEqual([]);

  await advanceClockUntil(page, () => host.pendingSubmitSequences().includes(1),
    'retry after cooldown must auto-cancel 40 orders and start round 1', { step: 250, timeout: 15_000 });

  // Then the retry succeeded, cleared the 40 orders, and placed round 1.
  expect(host.basicOrderReads()).toBe(2);
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'cancel-requested')).toHaveLength(1);
  await page.locator(STOP).click();
  await host.releaseSubmitResponse(1);
  await expect(page.locator(STATUS)).toContainText('已停止', WAIT);
  expect(host.errors).toEqual([]);
});

test('user sees continuous close fail fast when open-orders violates its payload contract', async ({ page }) => {
  // Given 40 orders in the tab and an open-orders response whose item omits `symbol`.
  const host = await openContinuousCleanupScenario(page, {
    orders: basicOrders(40),
    host: {
      basicOrderReadResponse: {
        status: 200,
        body: { success: true, code: '000000', data: [{ orderId: 1 }] },
      },
    },
  });

  // When the user starts continuous close-short.
  await page.locator(CLOSE_SHORT).click({ modifiers: ['Alt'] });

  // Then continuous close fails fast without cancelling or submitting orders.
  await expect(page.locator(STATUS)).toContainText('连续阶梯平空 · 失败', WAIT);
  await expect(page.locator(STATUS)).toContainText('基础委托接口返回项缺少交易对');
  await expect(page.locator(STOP)).toHaveCount(0);
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => ['cancel-requested', 'order-submitted'].includes(type))).toEqual([]);
  expect(host.errors).toEqual([]);
});

test('user who manually cancels while the open-orders check is in flight sees continuous close wait and resume cleanly', async ({ page }) => {
  // Given 30 current-symbol Basic orders plus 15 other-symbol Basic orders (tab count 45 >= 40) and a held open-orders read.
  const host = await openContinuousCleanupScenario(page, {
    orders: [...basicOrders(30, CURRENT_SYMBOL, 'cur'), ...basicOrders(15, OTHER_SYMBOL, 'oth')],
    host: {
      heldBasicOrderReads: 1,
      submitApiResponses: [{ outcome: 'success', delivery: 'manual' }, ...immediateSuccesses(5)],
    },
  });

  // When continuous close-short waits on open-orders and the user clicks manual Cancel in the meantime.
  await page.locator(CLOSE_SHORT).click({ modifiers: ['Alt'] });
  await expect.poll(host.basicOrderReads, WAIT).toBe(1);
  await page.locator(CANCEL).click();
  host.releaseBasicOrderRead();

  // Then continuous close waits for the manual cancellation to finish, does not misreport waiting-for-page, and places round 1.
  await expect.poll(host.pendingSubmitSequences, WAIT).toEqual([1]);
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'cancel-requested')).toHaveLength(1);
  expect(state.events.filter(({ type }) => type === 'order-submitted')).toHaveLength(1);
  expect(state.orders.filter(({ symbol, kind }) => symbol === CURRENT_SYMBOL && kind === 'basic')).toHaveLength(0);
  await page.locator(STOP).click();
  await host.releaseSubmitResponse(1);
  await expect(page.locator(STATUS)).toContainText('已停止', WAIT);
  expect(host.errors).toEqual([]);
});
