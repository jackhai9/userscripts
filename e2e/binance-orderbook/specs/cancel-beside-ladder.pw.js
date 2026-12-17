import { test, expect } from '../test.js';
import { CURRENT_SYMBOL, OTHER_SYMBOL, ORDER_SETS, createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { openUserscriptScenario, readFixtureState } from '../helpers/userscript-page.js';

const PANEL = '#jh-binance-close-qty-multiplier-panel';
const STATUS = '#jh-binance-ladder-status';
const FAILURE = '#jh-binance-cancel-failure';
const CANCEL = '[data-ladder-cancel-symbol="true"]';
/** A cancellation observes the native list for seconds before and after its dialog. */
const WAIT = { timeout: 15_000 };
const EVENTS = ['order-submitted', 'cancel-requested'];

/** `gates` names the submissions whose acknowledgement the test releases by hand. */
async function openLadder(page, { gates, continuous, orders = ORDER_SETS.both, host = {} }) {
  const loaded = await openUserscriptScenario(page, createCancelScenario({
    positions: [{ symbol: CURRENT_SYMBOL, side: 'SHORT', quantity: '100' }],
    // An ordinary close ladder first frees occupied quantity; this contract's orders appear after that step.
    orders: continuous ? orders : [],
    ui: { tradeMode: 'CLOSE', orderbookPrecision: '0.1' },
    host: {
      cancelQuestion: 'counted',
      submitApiResponses: Array.from({ length: 9 }, (_, index) => ({
        outcome: 'success', delivery: gates.includes(index + 1) ? 'manual' : 'immediate',
      })),
      ...host,
    },
  }));
  const panel = page.locator(PANEL);
  await panel.locator('[data-ladder-group="levels"][data-ladder-value="3"]').click();
  await panel.getByRole('button', { name: '阶梯平空', exact: true })
    .click(continuous ? { modifiers: ['Alt'] } : {});
  await expect.poll(loaded.pendingSubmitSequences, WAIT).toEqual([gates[0]]);
  if (!continuous) await page.evaluate((value) => window.__BINANCE_FIXTURE__.setOrders(value), orders);
  return {
    ...loaded,
    panel,
    cancel: panel.locator(CANCEL),
    stop: panel.getByRole('button', { name: '停止平空', exact: true }),
    /** Orders and cancellations in the sequence the native host received them. */
    async timeline() {
      return (await readFixtureState(page)).events.filter(({ type }) => EVENTS.includes(type))
        .map(({ type, price, symbol }) => (type === 'order-submitted' ? price : `cancel ${symbol}`));
    },
  };
}

test('user cancels during a continuous round and the ladder continues after the cancellation', async ({ page }) => {
  // Given the first of three orders still waits for its acknowledgement.
  const host = await openLadder(page, { gates: [1, 4], continuous: true });

  // When the user clicks cancel.
  await host.cancel.click();

  // Then the click is accepted and nothing is cancelled while that order is undecided.
  await expect(host.cancel).toHaveText('撤单处理中');
  await expect(host.cancel).toBeDisabled();
  expect(await host.timeline()).toEqual(['80.9']);

  // When the order is acknowledged.
  await host.releaseSubmitResponse(1);

  // Then the cancellation runs alone, the round completes from the best price, and the next round starts.
  await expect.poll(host.pendingSubmitSequences, WAIT).toEqual([4]);
  expect(await host.timeline()).toEqual(['80.9', `cancel ${CURRENT_SYMBOL}`, '80.9', '80.4', '80.9']);
  expect((await readFixtureState(page)).orders.map(({ symbol }) => symbol)).toEqual([OTHER_SYMBOL]);
  await expect(host.cancel).toBeEnabled();
  await expect(host.stop).toBeVisible();
  await host.stop.click();
  await expect(page.locator(STATUS)).toContainText('已停止');
  expect(host.errors).toEqual([]);
});

test('user cancels between two continuous rounds and the next round waits for it', async ({ page }) => {
  // Given the first round completed and the session waits for its next round.
  const host = await openLadder(page, { gates: [3, 4], continuous: true });
  await host.releaseSubmitResponse(3);
  await expect(page.locator(STATUS)).toContainText('1s 后继续');

  // When the user clicks cancel.
  await host.cancel.click();

  // Then the cancellation precedes the first order of the next round.
  await expect.poll(host.pendingSubmitSequences, WAIT).toEqual([4]);
  expect(await host.timeline()).toEqual(['80.9', '80.4', '79.9', `cancel ${CURRENT_SYMBOL}`, '80.9']);
  expect(host.errors).toEqual([]);
});

test('user cancels during the last order of an ordinary ladder and the cancellation still runs', async ({ page }) => {
  // Given an ordinary ladder waits for the acknowledgement of its last order.
  const host = await openLadder(page, { gates: [3], continuous: false });

  // When the user clicks cancel and that order is acknowledged.
  await host.cancel.click();
  await host.releaseSubmitResponse(3);

  // Then the ladder ends and the orders are cancelled.
  await expect(page.locator(STATUS)).toHaveText('撤单已完成', WAIT);
  expect(await host.timeline()).toEqual(['80.9', '80.4', '79.9', `cancel ${CURRENT_SYMBOL}`]);
  expect(host.errors).toEqual([]);
});

test('user keeps reading why a cancellation failed while the ladder continues', async ({ page }) => {
  // Given Binance opens no cancellation dialog and the first order waits for its acknowledgement.
  const host = await openLadder(page, { gates: [1, 3], continuous: true, host: { dialogMode: 'missing' } });

  // When the user clicks cancel and the order is acknowledged.
  await host.cancel.click();
  await host.releaseSubmitResponse(1);

  // Then the ladder places its remaining orders beyond the one still open and the reason stays visible.
  await expect.poll(host.pendingSubmitSequences, WAIT).toEqual([3]);
  expect(await host.timeline()).toEqual(['80.9', '80.4', '79.9']);
  await expect(page.locator(STATUS)).toContainText('连续阶梯平空');
  await expect(page.locator(FAILURE)).toHaveText('撤单未完成：未识别到撤单确认弹窗，无法确认撤单结果，请核对当前委托');
});

test('user stops the ladder while it is paused for a cancellation that waits for a manual confirmation', async ({ page }) => {
  // Given the cancellation question does not name the contract, so the user must confirm it.
  const host = await openLadder(page, { gates: [1], continuous: true, host: { cancelQuestion: 'static' } });
  await host.cancel.click();
  await host.releaseSubmitResponse(1);
  await expect(page.getByRole('dialog')).toBeVisible();

  // When the user stops the ladder and then confirms the dialog.
  await host.stop.evaluate((button) => button.click());
  await expect(host.stop).toHaveCount(0);
  await page.locator('[data-dialog-action="confirm"]').click();

  // Then the cancellation completes and the stopped ladder places nothing more.
  await expect(page.locator(STATUS)).toHaveText('撤单已完成', WAIT);
  expect(await host.timeline()).toEqual(['80.9', `cancel ${CURRENT_SYMBOL}`]);
  expect(host.errors).toEqual([]);
});

test('user cancels right after the first order although the native list shows it later', async ({ page }) => {
  // Given no open orders and a ladder whose first order waits for its acknowledgement.
  const host = await openLadder(page, { gates: [1, 2], continuous: false, orders: [] });
  await host.cancel.click();

  // When the acknowledgement arrives before Binance lists the order.
  await host.releaseSubmitResponse(1);
  await page.waitForFunction(() => window.__BINANCE_FIXTURE__.snapshot().events.some(({ type }) => type === 'order-submitted'));
  await expect(host.cancel).toHaveText('撤单处理中');
  await page.evaluate((orders) => setTimeout(() => window.__BINANCE_FIXTURE__.setOrders(orders), 400), ORDER_SETS.current);

  // Then the click is not answered with "no orders": the listed order is cancelled before the next one.
  await expect.poll(host.pendingSubmitSequences, WAIT).toEqual([2]);
  expect(await host.timeline()).toEqual(['80.9', `cancel ${CURRENT_SYMBOL}`, '80.9']);
  expect(host.errors).toEqual([]);
});

test('user who cancels and then stops keeps no order that Binance accepts afterwards', async ({ page }) => {
  // Given the first order has left the page without an answer.
  const host = await openLadder(page, { gates: [1], continuous: false });
  await host.cancel.click();

  // When the user stops the ladder before the answer.
  await host.stop.evaluate((button) => button.click());
  await expect(host.stop).toHaveCount(0);

  // Then the cancellation waits for that order and runs after its answer.
  await expect(host.cancel).toHaveText('撤单处理中');
  expect(await host.timeline()).toEqual(['80.9']);
  await host.releaseSubmitResponse(1);
  await expect(page.locator(STATUS)).toHaveText('撤单已完成', WAIT);
  const types = (await readFixtureState(page)).events.map(({ type }) => type);
  expect(types.indexOf('order-submit-api-success')).toBeGreaterThan(-1);
  expect(types.indexOf('cancel-requested')).toBeGreaterThan(types.indexOf('order-submit-api-success'));
  expect(host.errors).toEqual([]);
});

test('user who cancels and stops before the order request leaves keeps no order it creates', async ({ page }) => {
  // Given the native button was clicked and Binance has not sent its request yet.
  const host = await openUserscriptScenario(page, createCancelScenario({
    positions: [{ symbol: CURRENT_SYMBOL, side: 'SHORT', quantity: '100' }],
    ui: { tradeMode: 'CLOSE', orderbookPrecision: '0.1' },
    host: { cancelQuestion: 'counted' },
  }));
  await page.evaluate((panelSelector) => {
    document.addEventListener('click', (event) => {
      const button = event.target.closest?.('button');
      if (window.__sendOrder || button?.textContent.trim() !== '平空' || button.closest(panelSelector)) return;
      event.stopImmediatePropagation();
      window.__sendOrder = () => button.click();
    }, true);
  }, PANEL);
  const panel = page.locator(PANEL);
  await panel.getByRole('button', { name: '阶梯平空', exact: true }).click();
  await page.waitForFunction(() => typeof window.__sendOrder === 'function');
  await page.evaluate((orders) => window.__BINANCE_FIXTURE__.setOrders(orders), ORDER_SETS.both);

  // When the user cancels and stops, and the request leaves afterwards.
  await panel.locator(CANCEL).click();
  await panel.getByRole('button', { name: '停止平空', exact: true }).evaluate((button) => button.click());
  await expect(panel.getByRole('button', { name: '停止平空', exact: true })).toHaveCount(0);
  await page.evaluate(() => window.__sendOrder());

  // Then the cancellation follows that order.
  await expect(page.locator(STATUS)).toHaveText('撤单已完成', WAIT);
  const types = (await readFixtureState(page)).events.map(({ type }) => type);
  expect(types.indexOf('order-submit-api-success')).toBeGreaterThan(-1);
  expect(types.indexOf('cancel-requested')).toBeGreaterThan(types.indexOf('order-submit-api-success'));
  expect(host.errors).toEqual([]);
});

test('user is told to check the account when an accepted order never reaches the native list', async ({ page }) => {
  // Given no open orders and a first order that waits for its answer.
  const host = await openLadder(page, { gates: [1, 2], continuous: true, orders: [] });
  await host.cancel.click();

  // When Binance accepts the order but neither lists nor ends it.
  await host.releaseSubmitResponse(1);

  // Then the cancellation does not claim that there are no orders, and the ladder continues.
  await expect(page.locator(FAILURE)).toHaveText('撤单未完成：刚提交的订单未出现在当前委托，结果未确认，请核对当前委托和历史成交', WAIT);
  await expect.poll(host.pendingSubmitSequences, WAIT).toEqual([2]);
  expect(await host.timeline()).toEqual(['80.9', '80.4']);
  expect(host.errors).toEqual([]);
});

test('user cancels while a reduce-only recovery waits and no order is cancelled a second time', async ({ page }) => {
  // Given the exchange refused the first close order because other orders reserve the position.
  const accepted = Array.from({ length: 8 }, () => ({ outcome: 'success', delivery: 'manual' }));
  const host = await openLadder(page, {
    gates: [1], continuous: true,
    host: { submitApiResponses: [
      { outcome: 'rejected', delivery: 'manual', code: '90802022', message: 'Reduce only order rejected' }, ...accepted,
    ] },
  });
  await host.releaseSubmitResponse(1);
  await expect(page.locator(STATUS)).toContainText('3s 后复核仓位', WAIT);

  // When the user clicks cancel during the wait.
  await host.cancel.click();

  // Then that cancellation frees the position and the ladder continues without its own replacement.
  await expect.poll(host.pendingSubmitSequences, WAIT).toEqual([2]);
  expect(await host.timeline()).toEqual(['80.9', `cancel ${CURRENT_SYMBOL}`, '80.9']);
  expect((await readFixtureState(page)).events.filter(({ type }) => type === 'row-cancel-requested')).toEqual([]);
  expect(host.errors).toEqual([]);
});

for (const continuous of [false, true]) {
  test(`user keeps reading why a ${continuous ? 'continuous' : 'single'} ladder failed while the cancellation reports its result`, async ({ page }) => {
    // Given the exchange will refuse the first order and the user has clicked cancel.
    const host = await openLadder(page, {
      gates: [1], continuous,
      host: { submitApiResponses: [{ outcome: 'rejected', delivery: 'manual', code: '-2010', message: 'Order rejected by fixture' }] },
    });
    await host.cancel.click();

    // When the refusal arrives.
    await host.releaseSubmitResponse(1);

    // Then the orders are cancelled and the refusal is still shown in its own row.
    await expect(page.locator(STATUS)).toHaveText('撤单已完成', WAIT);
    await expect(page.locator(FAILURE)).toContainText('-2010');
    expect(await host.timeline()).toEqual(['80.9', `cancel ${CURRENT_SYMBOL}`]);

    // When the user cancels again.
    await host.cancel.click();

    // Then the old reason is gone.
    await expect(page.locator(FAILURE)).toBeHidden();
  });
}
