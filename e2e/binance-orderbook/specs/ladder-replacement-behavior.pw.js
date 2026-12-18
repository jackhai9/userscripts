import { test, expect } from '../test.js';
import { CURRENT_SYMBOL, OTHER_SYMBOL, createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { openUserscriptScenario, readFixtureState } from '../helpers/userscript-page.js';
import { installScenarioClock, pauseScenarioClock } from '../helpers/scenario-clock.js';

const ACTIONS = [
  { action: 'OPEN_LONG', label: '开多', opposite: '开空', mode: 'OPEN', side: 'LONG' },
  { action: 'OPEN_SHORT', label: '开空', opposite: '开多', mode: 'OPEN', side: 'SHORT' },
  { action: 'CLOSE_LONG', label: '平多', opposite: '平空', mode: 'CLOSE', side: 'LONG' },
  { action: 'CLOSE_SHORT', label: '平空', opposite: '平多', mode: 'CLOSE', side: 'SHORT' },
];

function replacementOrders(direction, quantity = '0.2') {
  const order = (id, side, extra = {}) => ({
    id, symbol: CURRENT_SYMBOL, kind: 'basic', side, price: '82', quantity, ...extra,
  });
  return [
    order('target-1', direction.label, { price: '83' }),
    order('target-2', direction.label, { price: '84' }),
    order('same-direction-extra', direction.label, { price: '85' }),
    order('opposite-direction', direction.opposite),
    order('other-symbol', direction.label, { symbol: OTHER_SYMBOL }),
    order('conditional-current', direction.label, { kind: 'conditional' }),
  ].map((item, index) => ({ ...item, orderId: 1001 + index, clientOrderId: item.id + '-client' }));
}

function scenarioFor(direction, overrides = {}) {
  return createCancelScenario({
    positions: [{ symbol: CURRENT_SYMBOL, side: direction.side, quantity: '100' }],
    orders: replacementOrders(direction),
    ...overrides,
    ui: {
      tradeMode: direction.mode, accountTab: 'history', openOrdersSubTab: 'conditional',
      hideOtherSymbols: false, openableQuantity: direction.mode === 'OPEN' ? '0.04' : '10',
      ...overrides.ui,
    },
    host: {
      // The first cancellation is not enough for an opening ladder, the second is.
      openableQuantityAfterRowCancel: direction.mode === 'OPEN' ? ['0.2', '10', '10'] : '10',
      submitApiResponses: [
        ...(direction.mode === 'CLOSE' ? [{
          outcome: 'rejected', delivery: 'immediate', code: '90802022', message: 'Reduce only order rejected',
        }] : []),
        ...Array.from({ length: 5 }, () => ({ outcome: 'success', delivery: 'immediate' })),
      ],
      ...overrides.host,
    },
  });
}

for (const direction of ACTIONS) {
  test(`user replaces only the required current-symbol basic ${direction.label} rows before completing the ladder`, async ({ page }) => {
    // Given matching, opposite, unrelated, and conditional rows coexist behind a different account tab.
    const scenario = scenarioFor(direction);
    const { errors } = await openUserscriptScenario(page, scenario, { replacementStream: true });
    const status = page.locator('#jh-binance-ladder-status');

    // When a minimum-quantity shortage or explicit reduce-only rejection triggers the real replacement workflow.
    await page.locator('[data-ladder-action="' + direction.action + '"]').click();

    // Then only enough matching SVG rows are cancelled, the complete ladder succeeds, and the original view returns.
    await expect(status).toContainText('已完成', { timeout: 12000 });
    await expect(status).toContainText('已挂 5/5');
    await expect(status).toContainText('已撤 2');
    const state = await readFixtureState(page);
    expect(state.events.filter(({ type }) => type === 'row-cancel-cleared').map(({ orderId }) => orderId))
      .toEqual(['target-1', 'target-2']);
    expect(state.orders).toEqual(scenario.orders.slice(2));
    expect(state.accountTab).toBe('history');
    expect(state.openOrdersSubTab).toBe('conditional');
    expect(state.hideOtherSymbols).toBe(false);
    expect(state.showOrders).toBe(true);
    expect(state.events.filter(({ type }) => type === 'cancel-requested' || type === 'dialog-opened')).toEqual([]);
    expect(state.events.filter(({ type }) => type === 'order-submit-api-success')).toHaveLength(5);
    expect(state.events.filter(({ type }) => type === 'order-submitted').map(({ action }) => action))
      .toEqual(Array(direction.mode === 'OPEN' ? 5 : 6).fill(direction.label));
    expect(errors).toEqual([]);
  });
}

for (const [name, orders, reason] of [
  ['insufficient matching quantity', replacementOrders(ACTIONS[0], '0.01'), '同向可撤挂单总量不足本轮目标'],
  ['opposite-direction orders only', replacementOrders(ACTIONS[0]).filter(order => order.id === 'opposite-direction'), '未找到开多方向的可撤基础单'],
  ['no basic orders', replacementOrders(ACTIONS[0]).filter(order => order.kind === 'conditional'), '未找到开多方向的可撤基础单'],
]) {
  test(`user keeps existing orders when replacement finds ${name}`, async ({ page }) => {
    // Given the visible native order scope cannot cover the captured replacement quantity.
    const scenario = scenarioFor(ACTIONS[0], { orders });
    const { errors } = await openUserscriptScenario(page, scenario, { replacementStream: true });

    // When the actual open-long ladder reaches its minimum-quantity replacement preflight.
    await page.locator('[data-ladder-action="OPEN_LONG"]').click();

    // Then the specific refusal preserves every order and restores the original account scope.
    await expect(page.locator('#jh-binance-ladder-status')).toContainText(reason);
    const state = await readFixtureState(page);
    expect(state.orders).toEqual(scenario.orders);
    expect(state.accountTab).toBe('history');
    expect(state.openOrdersSubTab).toBe('conditional');
    expect(state.hideOtherSymbols).toBe(false);
    expect(state.events.filter(({ type }) => type === 'row-cancel-requested' || type === 'order-submitted')).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('user can stop replacement while a native row decision is pending without another cancellation or submit', async ({ page }) => {
  // Given native row cancellation needs a user decision and cannot complete automatically.
  await installScenarioClock(page);
  const scenario = scenarioFor(ACTIONS[0], { host: { rowCancelMode: 'dialog' } });
  const { errors } = await openUserscriptScenario(page, scenario, { replacementStream: true });
  await page.locator('[data-ladder-action="OPEN_LONG"]').click();
  await expect(page.locator('[data-row-dialog-action="confirm"]')).toBeVisible();
  const before = await readFixtureState(page);
  expect(before.orders).toEqual(scenario.orders);
  expect(before.events.filter(({ type }) => type === 'row-cancel-cleared')).toEqual([]);

  // When the user stops the ladder and declines the outstanding native cancellation.
  await page.locator('[data-ladder-stop]').evaluate(button => button.click());
  await expect(page.locator('#jh-binance-ladder-status')).toContainText('阶梯开多已停止');
  await expect(page.locator('[data-row-dialog-action="cancel"]')).toBeVisible();
  const pending = await readFixtureState(page);
  expect(pending.accountTab).toBe('openOrders');
  expect(pending.openOrdersSubTab).toBe('basic');
  expect(pending.hideOtherSymbols).toBe(true);
  await page.locator('[data-row-dialog-action="cancel"]').click();
  await pauseScenarioClock(page);
  await page.clock.runFor(10000);

  // Then the stopped workflow has one unconfirmed request, no cancellations, and no submitted order.
  await expect(page.locator('#jh-binance-ladder-status')).toContainText('阶梯开多已停止');
  const state = await readFixtureState(page);
  expect(state.orders).toEqual(scenario.orders);
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested')).toHaveLength(1);
  expect(state.events.filter(({ type }) => type === 'row-cancel-cleared' || type === 'order-submitted')).toEqual([]);
  expect(errors).toEqual([]);
});

test('user must confirm each native row dialog before replacement can continue', async ({ page }) => {
  // Given enough matching rows exist but each native row action requires explicit confirmation.
  const scenario = scenarioFor(ACTIONS[0], { host: { rowCancelMode: 'dialog' } });
  const { errors } = await openUserscriptScenario(page, scenario, { replacementStream: true });

  // When the ladder opens the first native row dialog.
  await page.locator('[data-ladder-action="OPEN_LONG"]').click();
  const confirm = page.locator('[data-row-dialog-action="confirm"]');
  await expect(confirm).toBeVisible();

  // Then the script leaves the decision to the user with all orders still present.
  expect((await readFixtureState(page)).orders).toEqual(scenario.orders);
  expect((await readFixtureState(page)).events.filter(({ type }) => type === 'order-submitted')).toEqual([]);

  // When the user confirms the two required native cancellations in sequence.
  await confirm.click();
  await expect.poll(async () => (await readFixtureState(page)).events
    .filter(({ type }) => type === 'row-dialog-opened').length).toBe(2);
  await confirm.click();

  // Then only those two rows are removed and the real planner submits five acknowledged replacements.
  await expect(page.locator('#jh-binance-ladder-status')).toContainText('已挂 5/5', { timeout: 12000 });
  const state = await readFixtureState(page);
  expect(state.orders).toEqual(scenario.orders.slice(2));
  expect(state.events.filter(({ type }) => type === 'order-submit-api-success')).toHaveLength(5);
  expect(state.events.filter(({ type }) => type === 'cancel-requested')).toEqual([]);
  expect(errors).toEqual([]);
});

test('user counts the pending replacement cancellation after Stop and sends no further orders', async ({ page }) => {
  // Given the first cancellation is held by the native endpoint.
  const scenario = scenarioFor(ACTIONS[0]);
  const host = await openUserscriptScenario(page, scenario, { replacementStream: true, holdRowCancelResponses: true });
  await page.locator('[data-ladder-action="OPEN_LONG"]').click();
  const first = scenario.orders[0];
  await expect.poll(host.pendingCancelOrderIds).toEqual([first.orderId]);

  // When Stop arrives before the exact matching cancellation receipt.
  await page.locator('[data-ladder-stop]').evaluate(button => button.click());
  host.releaseCancelResponse(first.orderId);

  // Then the completed cancellation counts once, and no other cancellation or submission follows.
  const status = page.locator('#jh-binance-ladder-status');
  await expect(status).toContainText('阶梯开多已停止');
  await expect(status).toContainText('已撤 1 笔');
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId))
    .toEqual([first.id]);
  expect(state.events.filter(({ type }) => type === 'order-submitted')).toEqual([]);
  expect(host.errors).toEqual([]);
});

test('user stops replacement when the clicked row disappears but the response identifies another order', async ({ page }) => {
  // Given the first native row cancellation is pending and enough eligible rows remain.
  const scenario = scenarioFor(ACTIONS[0]);
  const host = await openUserscriptScenario(page, scenario, { replacementStream: true, holdRowCancelResponses: true });
  await page.locator('[data-ladder-action="OPEN_LONG"]').click();
  const [first, other] = scenario.orders;
  await expect.poll(host.pendingCancelOrderIds).toEqual([first.orderId]);

  // When the native list remounts without the first row and the exchange returns an unrelated ID.
  await page.evaluate(rows => window.__BINANCE_FIXTURE__.setOrders(rows), scenario.orders.slice(1));
  host.releaseCancelResponse(first.orderId, { status: 200, body: {
    success: true, code: '000000',
    data: { orderId: other.orderId, clientOrderId: other.clientOrderId, status: 'CANCELED' },
  } });

  // Then the replacement fails without claiming a cancellation or clicking another target.
  const status = page.locator('#jh-binance-ladder-status');
  await expect(status).toContainText('阶梯开多失败');
  await expect(status).not.toContainText('已撤');
  const state = await readFixtureState(page);
  expect(state.orders).toEqual(scenario.orders.slice(1));
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId))
    .toEqual([first.id]);
  expect(state.events.filter(({ type }) => type === 'order-submitted')).toEqual([]);
  expect(host.errors).toEqual([]);
});

function terminalFor(order, executedQty) {
  return { s: order.symbol, i: order.orderId, c: order.clientOrderId, x: 'CANCELED', X: 'CANCELED',
    q: order.quantity, z: executedQty };
}

test('user stops replacement when a fill leaves the originally selected orders unable to cover the plan', async ({ page }) => {
  // Given only the first two eligible orders are needed at preflight.
  const scenario = scenarioFor(ACTIONS[0]);
  const host = await openUserscriptScenario(page, scenario, {
    replacementStream: true, holdRowCancelResponses: true, holdTerminalUpdates: true,
  });
  await page.locator('[data-ladder-action="OPEN_LONG"]').click();
  const [first] = scenario.orders;
  await expect.poll(host.pendingCancelOrderIds).toEqual([first.orderId]);

  // When intervening fills leave only 0.01 of the first order cancelled.
  host.publishTerminalUpdate(terminalFor(first, '0.19'));
  host.releaseCancelResponse(first.orderId);

  // Then the known cancellation counts once and neither the second target nor the spare is sacrificed.
  const status = page.locator('#jh-binance-ladder-status');
  await expect(status).toContainText('同向可撤挂单数量不足');
  await expect(status).toContainText('已撤 1 笔');
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId))
    .toEqual([first.id]);
  expect(state.events.filter(({ type }) => type === 'order-submitted')).toEqual([]);
  expect(host.errors).toEqual([]);
});

test('user requires a trusted account event even after the exchange confirms and removes the order', async ({ page }) => {
  // Given a successful cancellation awaits its server-originated final quantity.
  await installScenarioClock(page);
  const scenario = scenarioFor(ACTIONS[0]);
  const host = await openUserscriptScenario(page, scenario, { replacementStream: true, holdTerminalUpdates: true });
  await page.locator('[data-ladder-action="OPEN_LONG"]').click();
  const first = scenario.orders[0];
  await expect.poll(async () => (await readFixtureState(page)).orders).toEqual(scenario.orders.slice(1));

  // When page code dispatches a matching synthetic message and the native response deadline expires.
  await page.evaluate(order => {
    window.__fixtureReplacementSocket.dispatchEvent(new MessageEvent('message', {
      data: JSON.stringify({ data: { e: 'ORDER_TRADE_UPDATE', o: order } }),
    }));
  }, terminalFor(first, '0'));
  await page.clock.runFor(13000);

  // Then the HTTP success counts while the unverified quantity never authorizes another cancel or a replacement.
  const status = page.locator('#jh-binance-ladder-status');
  await expect(status).toContainText('无法确认已撤挂单数量');
  await expect(status).toContainText('已撤 1 笔');
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId))
    .toEqual([first.id]);
  expect(state.events.filter(({ type }) => type === 'order-submitted')).toEqual([]);
  expect(host.errors).toEqual([]);
});

test('user can cancel the second selected order while its predecessor remains visible after both receipts', async ({ page }) => {
  // Given the native list lags its confirmed cancellations and each HTTP response is held separately.
  await installScenarioClock(page);
  const scenario = scenarioFor(ACTIONS[0], { host: { rowCancelDelayMs: 3000, openableQuantityUpdatesOnReceipt: true } });
  const host = await openUserscriptScenario(page, scenario, {
    replacementStream: true, holdRowCancelResponses: true, holdTerminalUpdates: true,
  });
  await page.locator('[data-ladder-action="OPEN_LONG"]').click();
  const [first, second] = scenario.orders;
  await expect.poll(host.pendingCancelOrderIds).toEqual([first.orderId]);

  // When the first HTTP receipt arrives alone and a terminal update follows while the same row stays mounted.
  host.releaseCancelResponse(first.orderId);
  await expect.poll(async () => (await readFixtureState(page)).events.filter(({ type }) =>
    type === 'row-cancel-response').map(({ orderId }) => orderId)).toEqual([first.id]);
  expect(host.pendingCancelOrderIds()).toEqual([]);
  host.publishTerminalUpdate(terminalFor(first, '0'));

  // Then exactly the second selected ID is clicked without waiting for the first row's removal.
  await expect.poll(host.pendingCancelOrderIds).toEqual([second.orderId]);
  expect((await readFixtureState(page)).orders).toEqual(scenario.orders);
  // When the final cancellation is confirmed but its order still appears in the native list.
  host.publishTerminalUpdate(terminalFor(second, '0'));
  host.releaseCancelResponse(second.orderId);
  await expect.poll(async () => (await readFixtureState(page)).events.filter(({ type }) =>
    type === 'row-cancel-response').map(({ orderId }) => orderId)).toEqual([first.id, second.id]);
  await page.clock.runFor(500);

  // Then the script stays in the scoped list until its batch disappears, and only then replaces it.
  const pending = await readFixtureState(page);
  expect(pending.orders).toEqual(scenario.orders);
  expect(pending.accountTab).toBe('openOrders');
  expect(pending.events.filter(({ type }) => type === 'order-submitted')).toEqual([]);
  await page.clock.runFor(3000);
  await expect(page.locator('#jh-binance-ladder-status')).toContainText('已挂 5/5', { timeout: 10000 });
  expect((await readFixtureState(page)).orders).toEqual(scenario.orders.slice(2));
  expect(host.errors).toEqual([]);
});

test('user preserves a new order that remounts with the next selected row’s display values', async ({ page }) => {
  // Given the second selected order can be replaced externally while the first click awaits its receipt.
  const scenario = scenarioFor(ACTIONS[0]);
  const host = await openUserscriptScenario(page, scenario, { replacementStream: true, holdRowCancelResponses: true });
  await page.locator('[data-ladder-action="OPEN_LONG"]').click();
  const [first, second] = scenario.orders;
  await expect.poll(host.pendingCancelOrderIds).toEqual([first.orderId]);

  // When a different order takes the second row's place with identical visible values and the first cancellation succeeds.
  const newOrder = { ...second, id: 'external', orderId: 2345, clientOrderId: 'external' };
  const remounted = scenario.orders.map(item => item === second ? newOrder : item);
  await page.evaluate(orders => window.__BINANCE_FIXTURE__.setOrders(orders), remounted);
  host.releaseCancelResponse(first.orderId);

  // Then the new ID is untouched and the ladder reports only its confirmed first cancellation.
  const status = page.locator('#jh-binance-ladder-status');
  await expect(status).toContainText('无法确认待替换订单');
  await expect(status).toContainText('已撤 1 笔');
  const state = await readFixtureState(page);
  expect(state.orders).toContainEqual(newOrder);
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId))
    .toEqual([first.id]);
  expect(state.events.filter(({ type }) => type === 'order-submitted')).toEqual([]);
  expect(host.errors).toEqual([]);
});

test('user continues reduce-only close recovery when a selected order fills before its cancellation', async ({ page }) => {
  // Given continuous close hits a reduce-only rejection while the authoritative position is unchanged.
  test.setTimeout(40_000);
  const direction = ACTIONS[2];
  const rejected = { outcome: 'rejected', delivery: 'immediate', code: '90802022', message: 'Reduce only order rejected' };
  const accepted = Array.from({ length: 15 }, () => ({ outcome: 'success', delivery: 'immediate' }));
  const scenario = scenarioFor(direction, { host: { submitApiResponses: [rejected, ...accepted] } });
  const host = await openUserscriptScenario(page, scenario, { replacementStream: true, holdRowCancelResponses: true });
  const unchanged = ['100', '100'];
  const reads = [];
  let filled = false;
  await page.route('**/bapi/futures/v6/private/future/user-data/user-position', async route => {
    const quantity = unchanged.length ? unchanged.shift() : filled ? '99.8' : '100';
    reads.push(quantity);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      success: true, data: [{ symbol: CURRENT_SYMBOL, positionSide: direction.side, positionAmount: quantity }],
    }) });
  });
  // The recovery explanation is replaced by the next order's status at once, so every status is kept.
  await page.evaluate(() => {
    const status = document.querySelector('#jh-binance-ladder-status');
    window.__statusHistory = [status.textContent];
    new MutationObserver(() => window.__statusHistory.push(status.textContent))
      .observe(status, { childList: true, subtree: true, characterData: true });
  });
  await page.locator('[data-ladder-action="' + direction.action + '"]').click({ modifiers: ['Alt'] });
  const [first, second] = scenario.orders;
  await expect.poll(host.pendingCancelOrderIds, { timeout: 15_000 }).toEqual([first.orderId]);

  // When the second selected order fills and leaves the native list before the first cancellation completes.
  await page.evaluate(rows => window.__BINANCE_FIXTURE__.setOrders(rows), scenario.orders.filter(order => order !== second));
  filled = true;
  host.releaseCancelResponse(first.orderId);

  // Then the runner rereads the decreased position and submits the rebuilt plan instead of failing the task.
  const status = page.locator('#jh-binance-ladder-status');
  await expect.poll(() => page.evaluate(() => window.__statusHistory.some(text => text.includes('待替换挂单已成交或消失'))),
    { timeout: 10_000 }).toBe(true);
  await expect.poll(async () => (await readFixtureState(page)).events
    .filter(({ type }) => type === 'order-submit-api-success').length, { timeout: 15_000 }).toBeGreaterThanOrEqual(5);
  expect(reads).toContain('99.8');
  await expect(status).not.toContainText('失败');

  // When the user stops the task.
  await page.locator('[data-ladder-stop]').click();

  // Then only the first selected order was ever cancelled and the filled order was never clicked.
  await expect(page.locator('[data-ladder-stop]')).toHaveCount(0, { timeout: 10_000 });
  await expect(status).not.toContainText('失败');
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId))
    .toEqual([first.id]);
  expect(host.errors).toEqual([]);
});

test('user stops reduce-only close recovery when a selected order disappears but the position never decreases', async ({ page }) => {
  // Given every close submission is rejected as reduce-only while the authoritative position stays unchanged.
  test.setTimeout(40_000);
  const direction = ACTIONS[2];
  const rejected = { outcome: 'rejected', delivery: 'immediate', code: '90802022', message: 'Reduce only order rejected' };
  const scenario = scenarioFor(direction, { host: { submitApiResponses: Array.from({ length: 6 }, () => rejected) } });
  const host = await openUserscriptScenario(page, scenario, { replacementStream: true, holdRowCancelResponses: true });
  await page.route('**/bapi/futures/v6/private/future/user-data/user-position', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ success: true, data: [{ symbol: CURRENT_SYMBOL, positionSide: direction.side, positionAmount: '100' }] }),
  }));
  await page.locator('[data-ladder-action="' + direction.action + '"]').click({ modifiers: ['Alt'] });
  const [first, second] = scenario.orders;
  await expect.poll(host.pendingCancelOrderIds, { timeout: 15_000 }).toEqual([first.orderId]);

  // When the second selected order leaves the list without any position decrease.
  await page.evaluate(rows => window.__BINANCE_FIXTURE__.setOrders(rows), scenario.orders.filter(order => order !== second));
  host.releaseCancelResponse(first.orderId);

  // Then the runner stops on the persisting conflict without cancelling the spare order.
  const status = page.locator('#jh-binance-ladder-status');
  await expect(status).toContainText('替换后仍有只减仓冲突', { timeout: 25_000 });
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId))
    .toEqual([first.id]);
  expect(state.orders).toContainEqual(expect.objectContaining({ id: 'same-direction-extra' }));
  expect(host.errors).toEqual([]);
});

test('user stops reduce-only close recovery when a selected order is committed but not rendered', async ({ page }) => {
  // Given the native list renders two rows at a time and a reduce-only replacement awaits its first cancellation.
  test.setTimeout(40_000);
  const direction = ACTIONS[2];
  const scenario = scenarioFor(direction, { host: { orderRowsPageSize: 2 } });
  const host = await openUserscriptScenario(page, scenario, { replacementStream: true, holdRowCancelResponses: true });
  await page.route('**/bapi/futures/v6/private/future/user-data/user-position', route => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ success: true, data: [{ symbol: CURRENT_SYMBOL, positionSide: direction.side, positionAmount: '100' }] }),
  }));
  await page.locator('[data-ladder-action="' + direction.action + '"]').click({ modifiers: ['Alt'] });
  const [first, second, ...rest] = scenario.orders;
  await expect.poll(host.pendingCancelOrderIds, { timeout: 15_000 }).toEqual([first.orderId]);

  // When an external order is listed ahead of the second target, pushing it out of the rendered rows only.
  const external = { ...second, id: 'external', orderId: 2345, clientOrderId: 'external', price: '86' };
  await page.evaluate(rows => window.__BINANCE_FIXTURE__.setOrders(rows), [first, external, second, ...rest]);
  host.releaseCancelResponse(first.orderId);

  // Then the still-committed target stays unconfirmable and the task stops without clicking it or the external order.
  const status = page.locator('#jh-binance-ladder-status');
  await expect(status).toContainText('无法确认待替换订单', { timeout: 15_000 });
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId))
    .toEqual([first.id]);
  expect(state.orders).toContainEqual(external);
  expect(host.errors).toEqual([]);
});

const UNKNOWN_ORDER = { status: 200, body: { success: false, code: '-2011', message: 'Unknown order sent.', data: null } };
/** Observed on BTCUSDT on 2026-12-06 after Binance's reduce-only competition expired the order first. */
const LIVE_UNKNOWN_ORDER_BODY = {
  code: '90802011', message: '撤单失败，该委托单已经被撤销或者成交，请刷新您的委托列表', data: null, success: false,
};

function fillFor(order, executedQty = order.quantity) {
  return { s: order.symbol, i: order.orderId, c: order.clientOrderId, x: 'TRADE',
    X: executedQty === order.quantity ? 'FILLED' : 'PARTIALLY_FILLED', q: order.quantity, z: executedQty };
}

async function startReduceOnlyRecovery(page, positionReads, { beforeStart } = {}) {
  const direction = ACTIONS[2];
  const diagnostics = [];
  page.on('console', async message => {
    if (message.type() === 'error' && message.text().includes('Cancellation not confirmed')) {
      diagnostics.push(await message.args()[1].jsonValue());
    }
  });
  const rejected = { outcome: 'rejected', delivery: 'immediate', code: '90802022', message: 'Reduce only order rejected' };
  const accepted = Array.from({ length: 15 }, () => ({ outcome: 'success', delivery: 'immediate' }));
  const scenario = scenarioFor(direction, { host: { submitApiResponses: [rejected, ...accepted] } });
  const host = await openUserscriptScenario(page, scenario, { replacementStream: true, holdRowCancelResponses: true });
  const reads = [];
  await page.route('**/bapi/futures/v6/private/future/user-data/user-position', async route => {
    const quantity = positionReads();
    reads.push(quantity);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      success: true, data: [{ symbol: CURRENT_SYMBOL, positionSide: direction.side, positionAmount: quantity }],
    }) });
  });
  await beforeStart?.(scenario, host);
  await page.locator('[data-ladder-action="' + direction.action + '"]').click({ modifiers: ['Alt'] });
  await expect.poll(host.pendingCancelOrderIds, { timeout: 15_000 }).toEqual([scenario.orders[0].orderId]);
  return { scenario, host, reads, diagnostics };
}

for (const [when, fillsEarly] of [['while its cancellation is in flight', false], ['before the recovery batch starts', true]]) {
  test(`user continues reduce-only close recovery when a clicked order fully fills ${when}`, async ({ page }) => {
    // Given continuous close hits a reduce-only rejection and the first selected order's cancellation is in flight.
    test.setTimeout(40_000);
    const unchanged = ['100', '100'];
    let filled = false;
    const { scenario, host, reads, diagnostics } = await startReduceOnlyRecovery(page,
      () => unchanged.length ? unchanged.shift() : filled ? '99.8' : '100',
      { beforeStart: fillsEarly ? (scenario, host) => host.publishTerminalUpdate(fillFor(scenario.orders[0])) : undefined });
    const [first] = scenario.orders;

    // When that order's full fill is known, it leaves the list, and its cancellation is rejected as unknown.
    if (!fillsEarly) host.publishTerminalUpdate(fillFor(first));
    await page.evaluate(rows => window.__BINANCE_FIXTURE__.setOrders(rows), scenario.orders.slice(1));
    filled = true;
    host.releaseCancelResponse(first.orderId, UNKNOWN_ORDER);

    // Then the fill explains the rejection, and the runner rereads the decreased position and submits the rebuilt plan.
    const status = page.locator('#jh-binance-ladder-status');
    await expect.poll(() => diagnostics, { timeout: 10_000 }).toEqual([
      { orderId: first.orderId, reason: 'response code -2011 status undefined (Unknown order sent.)',
        ended: { x: 'TRADE', X: 'FILLED', q: first.quantity, z: first.quantity } },
    ]);
    await expect.poll(async () => (await readFixtureState(page)).events
      .filter(({ type }) => type === 'order-submit-api-success').length, { timeout: 15_000 }).toBeGreaterThanOrEqual(5);
    expect(reads).toContain('99.8');
    await expect(status).not.toContainText('失败');

    // When the user stops the task.
    await page.locator('[data-ladder-stop]').click();

    // Then no other selected order was clicked and the task never reported a failure.
    await expect(page.locator('[data-ladder-stop]')).toHaveCount(0, { timeout: 10_000 });
    await expect(status).not.toContainText('失败');
    const state = await readFixtureState(page);
    expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId))
      .toEqual([first.id]);
    expect(host.errors).toEqual([]);
  });
}

test('user continues reduce-only close recovery when a clicked order expired under Binance reduce-only competition', async ({ page }) => {
  // Given continuous close hits a reduce-only rejection and the first selected order's cancellation is in flight.
  test.setTimeout(40_000);
  const { scenario, host, diagnostics } = await startReduceOnlyRecovery(page, () => '100');
  const [first] = scenario.orders;

  // When the account stream reports that order expired (reason 4) and its cancellation is answered as unknown.
  host.publishTerminalUpdate({ s: first.symbol, i: first.orderId, c: first.clientOrderId,
    x: 'EXPIRED', X: 'EXPIRED', q: first.quantity, z: '0', er: '4' });
  host.releaseCancelResponse(first.orderId, { status: 200, body: LIVE_UNKNOWN_ORDER_BODY });

  // Then the expiry explains the rejection and the runner rebuilds and submits without a failure.
  const status = page.locator('#jh-binance-ladder-status');
  await expect.poll(() => diagnostics, { timeout: 10_000 }).toEqual([
    { orderId: first.orderId, reason: 'response code 90802011 status undefined (撤单失败，该委托单已经被撤销或者成交，请刷新您的委托列表)',
      ended: { x: 'EXPIRED', X: 'EXPIRED', er: '4', q: first.quantity, z: '0' } },
  ]);
  await expect.poll(async () => (await readFixtureState(page)).events
    .filter(({ type }) => type === 'order-submit-api-success').length, { timeout: 15_000 }).toBeGreaterThanOrEqual(5);
  await expect(status).not.toContainText('失败');

  // When the user stops the task.
  await page.locator('[data-ladder-stop]').click();

  // Then no other selected order was clicked and the task never reported a failure.
  await expect(page.locator('[data-ladder-stop]')).toHaveCount(0, { timeout: 10_000 });
  await expect(status).not.toContainText('失败');
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId))
    .toEqual([first.id]);
  expect(host.errors).toEqual([]);
});

for (const [name, update] of [
  ['no account fill arrives', () => null],
  ['the account reports only a partial fill', order => fillFor(order, '0.1')],
]) {
  test(`user stops reduce-only close recovery when a cancellation fails and ${name}`, async ({ page }) => {
    // Given continuous close hits a reduce-only rejection and the first selected order's cancellation is in flight.
    test.setTimeout(40_000);
    const { scenario, host, diagnostics } = await startReduceOnlyRecovery(page, () => '100');
    const [first] = scenario.orders;

    // When the cancellation is rejected without a full fill of that exact order.
    const frame = update(first);
    if (frame) host.publishTerminalUpdate(frame);
    host.releaseCancelResponse(first.orderId, UNKNOWN_ORDER);

    // Then the unconfirmed cancellation stops the task without clicking another order or resubmitting.
    const status = page.locator('#jh-binance-ladder-status');
    await expect(status).toContainText('未收到匹配的成功撤单回执', { timeout: 15_000 });
    // Console arguments are serialized asynchronously, after the status may already show the stop.
    await expect.poll(() => diagnostics).toEqual([{ orderId: first.orderId, reason: 'response code -2011 status undefined (Unknown order sent.)', ended: null }]);
    const state = await readFixtureState(page);
    expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId))
      .toEqual([first.id]);
    expect(state.events.filter(({ type }) => type === 'order-submit-api-success')).toEqual([]);
    expect(host.errors).toEqual([]);
  });
}

test('user stops reduce-only close recovery cleanly while an unconfirmed cancellation awaits fill evidence', async ({ page }) => {
  // Given continuous close hits a reduce-only rejection and the first selected order's cancellation is rejected.
  test.setTimeout(40_000);
  const { scenario, host, diagnostics } = await startReduceOnlyRecovery(page, () => '100');
  const [first] = scenario.orders;
  host.releaseCancelResponse(first.orderId, UNKNOWN_ORDER);

  // When the user stops the task before any fill evidence can arrive.
  await page.locator('[data-ladder-stop]').click();

  // Then the task stops without a failure, another cancellation, or a resubmission.
  const status = page.locator('#jh-binance-ladder-status');
  await expect(page.locator('[data-ladder-stop]')).toHaveCount(0, { timeout: 10_000 });
  await expect(status).toContainText('已停止');
  await expect(status).not.toContainText('失败');
  await expect(status).not.toContainText('未收到匹配的成功撤单回执');
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId))
    .toEqual([first.id]);
  expect(state.events.filter(({ type }) => type === 'order-submit-api-success')).toEqual([]);
  expect(diagnostics).toEqual([]);
  expect(host.errors).toEqual([]);
});

test('user stops an ordinary replacement on an unconfirmed cancellation even when the order fully filled', async ({ page }) => {
  // Given an ordinary open-ladder replacement awaits its first native cancellation.
  const scenario = scenarioFor(ACTIONS[0]);
  const host = await openUserscriptScenario(page, scenario, { replacementStream: true, holdRowCancelResponses: true });
  await page.locator('[data-ladder-action="OPEN_LONG"]').click();
  const [first] = scenario.orders;
  await expect.poll(host.pendingCancelOrderIds).toEqual([first.orderId]);

  // When that order fully fills and its cancellation is rejected as unknown.
  host.publishTerminalUpdate(fillFor(first));
  host.releaseCancelResponse(first.orderId, UNKNOWN_ORDER);

  // Then the replacement fails without clicking another order or submitting.
  const status = page.locator('#jh-binance-ladder-status');
  await expect(status).toContainText('未收到匹配的成功撤单回执', { timeout: 10_000 });
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId))
    .toEqual([first.id]);
  expect(state.events.filter(({ type }) => type === 'order-submitted')).toEqual([]);
  expect(host.errors).toEqual([]);
});

test('user retains a newly selected Conditional tab while the cancelled batch is clearing', async ({ page }) => {
  // Given both native cancellations are accepted but their rows remain on the current Basic tab.
  const scenario = scenarioFor(ACTIONS[0], { host: { rowCancelDelayMs: 5000, openableQuantityUpdatesOnReceipt: true } });
  const host = await openUserscriptScenario(page, scenario, { replacementStream: true });
  await page.locator('[data-ladder-action="OPEN_LONG"]').click();
  await expect.poll(async () => (await readFixtureState(page)).events.filter(({ type }) =>
    type === 'row-cancel-response').map(({ orderId }) => orderId)).toEqual(['target-1', 'target-2']);

  // When the user switches to Conditional before the completed batch's list update.
  await page.locator('[data-open-orders-sub-tab="conditional"]').click();

  // Then no trade is submitted, both HTTP receipts count, and cleanup keeps the user's new scope.
  const status = page.locator('#jh-binance-ladder-status');
  await expect(status).toContainText('当前委托范围已变化');
  await expect(status).toContainText('已撤 2 笔');
  const state = await readFixtureState(page);
  expect(state.openOrdersSubTab).toBe('conditional');
  expect(state.accountTab).toBe('openOrders');
  expect(state.hideOtherSymbols).toBe(true);
  expect(state.events.filter(({ type }) => type === 'order-submitted')).toEqual([]);
  expect(host.errors).toEqual([]);
});

test('user restarts a replaced close ladder from the book after its own makers were cancelled', async ({ page }) => {
  // Given an older close-short order still occupies closable quantity and Binance lists each new maker first.
  const older = {
    id: 'older-close', symbol: CURRENT_SYMBOL, kind: 'basic', side: '平空', price: '70', quantity: '0.2',
    orderId: 2001, clientOrderId: 'older-close-client',
  };
  const scenario = createCancelScenario({
    positions: [{ symbol: CURRENT_SYMBOL, side: 'SHORT', quantity: '100' }],
    orders: [older],
    ui: { tradeMode: 'CLOSE', orderbookPrecision: '0.1' },
  });
  const { errors } = await openUserscriptScenario(page, scenario, { replacementStream: true });
  let submissions = 0;
  await page.route('**/bapi/futures/v1/private/future/order/place-order', async (route) => {
    submissions += 1;
    const body = route.request().postDataJSON();
    if (submissions === 4) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        success: false, code: '90802022', message: 'Reduce-only order failed',
      }) });
      return;
    }
    scenario.orders.unshift({
      id: 'maker-' + submissions, symbol: CURRENT_SYMBOL, kind: 'basic', side: '平空', price: String(body.price),
      quantity: String(body.quantity), orderId: 3000 + submissions, clientOrderId: body.newClientOrderId,
    });
    await page.evaluate(orders => window.__BINANCE_FIXTURE__.setOrders(orders), scenario.orders);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) });
  });

  // When the fourth maker hits a reduce-only conflict and the replacement cancels the newest rows first.
  await page.locator('[data-ladder-action="CLOSE_SHORT"]').click();
  const status = page.locator('#jh-binance-ladder-status');
  await expect(status).toContainText('已完成', { timeout: 12000 });

  // Then the round's own makers and the older order are cancelled, and the rebuilt plan starts from the book again.
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'row-cancel-cleared').map(({ orderId }) => orderId))
    .toEqual(['maker-3', 'maker-2', 'maker-1', 'older-close']);
  expect(state.events.filter(({ type }) => type === 'order-submitted').map(({ price }) => price)).toEqual([
    '80.9', '80.4', '79.9', '79.4',
    '80.9', '80.4', '79.9', '79.4', '78.9',
  ]);
  await expect(status).toContainText('已挂 5/5');
  expect(errors).toEqual([]);
});

for (const { label, quantities, cleared } of [
  { label: 'the farthest order frees enough', quantities: ['33.3', '33.3', '33.3'], cleared: ['same-direction-extra'] },
  { label: 'the farthest order frees too little', quantities: ['33.3', '66.5', '0.1'], cleared: ['same-direction-extra', 'target-2'] },
]) {
  test(`user frees only the excess from the farthest close orders before a close ladder when ${label}`, async ({ page }) => {
    // Given same-direction close orders at 83, 84 and 85 reserve 99.9 of a 100 short position next to unrelated rows.
    const direction = ACTIONS.find(({ action }) => action === 'CLOSE_SHORT');
    const orders = replacementOrders(direction).map((order, index) => (index < 3 ? { ...order, quantity: quantities[index] } : order));
    const scenario = scenarioFor(direction, {
      orders,
      host: { submitApiResponses: Array.from({ length: 5 }, () => ({ outcome: 'success', delivery: 'immediate' })) },
    });
    const { errors } = await openUserscriptScenario(page, scenario, { replacementStream: true });
    const status = page.locator('#jh-binance-ladder-status');

    // When the user starts a close-short ladder whose 0.3 total no longer fits beside those orders.
    await page.locator('[data-ladder-action="CLOSE_SHORT"]').click();
    await expect(status).toContainText('已完成', { timeout: 12000 });

    // Then only the farthest rows covering the 0.2 excess are cancelled before the first maker, and the full ladder is placed.
    const state = await readFixtureState(page);
    const types = state.events.map(({ type }) => type);
    expect(types.lastIndexOf('row-cancel-cleared')).toBeLessThan(types.indexOf('order-submitted'));
    expect(state.events.filter(({ type }) => type === 'row-cancel-cleared').map(({ orderId }) => orderId)).toEqual(cleared);
    expect(state.events.filter(({ type }) => type === 'order-submitted').map(({ price }) => price))
      .toEqual(['80.9', '80.4', '79.9', '79.4', '78.9']);
    expect(state.events.filter(({ type }) => type === 'order-submit-api-rejected')).toEqual([]);
    expect(state.orders).toEqual(scenario.orders.filter(({ id }) => !cleared.includes(id)));
    await expect(status).toContainText('已挂 5/5');
    await expect(status).toContainText(`已撤 ${cleared.length}`);
    expect(state.accountTab).toBe('history');
    expect(state.openOrdersSubTab).toBe('conditional');
    expect(state.hideOtherSymbols).toBe(false);
    expect(state.events.filter(({ type }) => type === 'cancel-requested' || type === 'dialog-opened')).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('user cancels nothing before a close ladder when existing orders and the new ladder exactly fill the position', async ({ page }) => {
  // Given same-direction close orders reserve 99.7 of a 100 short position, leaving exactly the ladder's 0.3.
  const direction = ACTIONS.find(({ action }) => action === 'CLOSE_SHORT');
  const quantities = ['33.3', '33.3', '33.1'];
  const scenario = scenarioFor(direction, {
    orders: replacementOrders(direction).map((order, index) => (index < 3 ? { ...order, quantity: quantities[index] } : order)),
    host: { submitApiResponses: Array.from({ length: 5 }, () => ({ outcome: 'success', delivery: 'immediate' })) },
  });
  const { errors } = await openUserscriptScenario(page, scenario, { replacementStream: true });
  const status = page.locator('#jh-binance-ladder-status');

  // When the user starts the close-short ladder.
  await page.locator('[data-ladder-action="CLOSE_SHORT"]').click();
  await expect(status).toContainText('已完成', { timeout: 12000 });

  // Then every existing order stays and the full ladder is placed beside them.
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => /cancel-requested/.test(type))).toEqual([]);
  expect(state.orders).toEqual(scenario.orders);
  expect(state.events.filter(({ type }) => type === 'order-submitted')).toHaveLength(5);
  expect(state.accountTab).toBe('history');
  expect(errors).toEqual([]);
});

test('user places no close ladder order when the preflight cancellation reports the order unknown', async ({ page }) => {
  // Given the farthest same-direction close order must be freed and its native cancellation response is held.
  const direction = ACTIONS.find(({ action }) => action === 'CLOSE_SHORT');
  const scenario = scenarioFor(direction, {
    orders: replacementOrders(direction, '33.3'),
    host: { submitApiResponses: Array.from({ length: 5 }, () => ({ outcome: 'success', delivery: 'immediate' })) },
  });
  const host = await openUserscriptScenario(page, scenario, { replacementStream: true, holdRowCancelResponses: true });
  const farthest = scenario.orders.find(({ id }) => id === 'same-direction-extra');

  // When the user starts the close-short ladder and Binance answers that the order is no longer in the book.
  await page.locator('[data-ladder-action="CLOSE_SHORT"]').click();
  await expect.poll(() => host.pendingCancelOrderIds(), { timeout: 12000 }).toEqual([farthest.orderId]);
  host.releaseCancelResponse(farthest.orderId, {
    status: 200, body: LIVE_UNKNOWN_ORDER_BODY,
  });

  // Then the unconfirmed cancellation stops the ladder before any maker is submitted.
  const status = page.locator('#jh-binance-ladder-status');
  await expect(status).toContainText('未收到匹配的成功撤单回执', { timeout: 15_000 });
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'order-submitted')).toEqual([]);
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId))
    .toEqual([farthest.id]);
  expect(host.errors).toEqual([]);
});

test('user places the close ladder after a preflight cancellation finds the order already expired by Binance', async ({ page }) => {
  // Given the farthest same-direction close order must be freed and its native cancellation response is held.
  const direction = ACTIONS.find(({ action }) => action === 'CLOSE_SHORT');
  const scenario = scenarioFor(direction, {
    orders: replacementOrders(direction, '33.3'),
    host: { submitApiResponses: Array.from({ length: 5 }, () => ({ outcome: 'success', delivery: 'immediate' })) },
  });
  const host = await openUserscriptScenario(page, scenario, { replacementStream: true, holdRowCancelResponses: true });
  const farthest = scenario.orders.find(({ id }) => id === 'same-direction-extra');
  await page.locator('[data-ladder-action="CLOSE_SHORT"]').click();
  await expect.poll(() => host.pendingCancelOrderIds(), { timeout: 12000 }).toEqual([farthest.orderId]);

  // When the account stream reports that order expired, its row still lingers, and the cancellation is rejected as unknown.
  host.publishTerminalUpdate({ s: farthest.symbol, i: farthest.orderId, c: farthest.clientOrderId,
    x: 'EXPIRED', X: 'EXPIRED', q: farthest.quantity, z: '0', er: '4' });
  host.releaseCancelResponse(farthest.orderId, {
    status: 200, body: LIVE_UNKNOWN_ORDER_BODY,
  });

  // Then the re-check no longer counts the expired order, cancels nothing else, and places the full ladder.
  const status = page.locator('#jh-binance-ladder-status');
  await expect(status).toContainText('已完成', { timeout: 15_000 });
  await expect(status).toContainText('已挂 5/5');
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId))
    .toEqual([farthest.id]);
  expect(state.events.filter(({ type }) => type === 'order-submitted').map(({ price }) => price))
    .toEqual(['80.9', '80.4', '79.9', '79.4', '78.9']);
  expect(host.errors).toEqual([]);
});

test('user neither recounts nor re-clicks close orders a preflight pass already cancelled or saw expire', async ({ page }) => {
  // Given the 0.2 excess needs the two farthest close orders, and a cancelled row lingers in the native list.
  const direction = ACTIONS.find(({ action }) => action === 'CLOSE_SHORT');
  const quantities = ['33.3', '66.5', '0.1'];
  const orders = replacementOrders(direction).map((order, index) => (index < 3 ? { ...order, quantity: quantities[index] } : order));
  const lingering = orders.find(({ id }) => id === 'same-direction-extra');
  const expiring = orders.find(({ id }) => id === 'target-2');
  const scenario = scenarioFor(direction, {
    orders,
    host: { submitApiResponses: Array.from({ length: 5 }, () => ({ outcome: 'success', delivery: 'immediate' })) },
  });
  const host = await openUserscriptScenario(page, scenario, { replacementStream: true, holdRowCancelResponses: true });
  await page.locator('[data-ladder-action="CLOSE_SHORT"]').click();

  // When the farthest order's cancellation is confirmed while its row stays listed, and the next one has expired.
  await expect.poll(() => host.pendingCancelOrderIds(), { timeout: 12000 }).toEqual([lingering.orderId]);
  host.releaseCancelResponse(lingering.orderId);
  await expect.poll(() => host.pendingCancelOrderIds(), { timeout: 12000 }).toEqual([expiring.orderId]);
  const listed = (await readFixtureState(page)).orders;
  await page.evaluate(rows => window.__BINANCE_FIXTURE__.setOrders(rows), [lingering, ...listed]);
  host.publishTerminalUpdate({ s: expiring.symbol, i: expiring.orderId, c: expiring.clientOrderId,
    x: 'EXPIRED', X: 'EXPIRED', q: expiring.quantity, z: '0', er: '4' });
  host.releaseCancelResponse(expiring.orderId, {
    status: 200, body: LIVE_UNKNOWN_ORDER_BODY,
  });

  // Then the next pass counts neither lingering row, clicks nothing again, and places the full ladder.
  const status = page.locator('#jh-binance-ladder-status');
  await expect(status).toContainText('已完成', { timeout: 15_000 });
  await expect(status).toContainText('已挂 5/5');
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId))
    .toEqual([lingering.id, expiring.id]);
  expect(state.events.filter(({ type }) => type === 'order-submitted')).toHaveLength(5);
  expect(host.errors).toEqual([]);
});

test('user sees a close ladder stopped when Stop arrives during the position check after a failed replacement', async ({ page }) => {
  // Given a preflight cancellation is in flight and later position requests never answer.
  const direction = ACTIONS.find(({ action }) => action === 'CLOSE_SHORT');
  const scenario = scenarioFor(direction, { orders: replacementOrders(direction, '33.3') });
  const host = await openUserscriptScenario(page, scenario, { replacementStream: true, holdRowCancelResponses: true });
  const farthest = scenario.orders.find(({ id }) => id === 'same-direction-extra');
  await page.locator('[data-ladder-action="CLOSE_SHORT"]').click();
  await expect.poll(() => host.pendingCancelOrderIds(), { timeout: 12000 }).toEqual([farthest.orderId]);
  const held = [];
  await page.route('**/bapi/futures/v6/private/future/user-data/user-position', route => { held.push(route); });

  // When the cancellation fails and the user presses Stop while the position is being checked.
  host.releaseCancelResponse(farthest.orderId, { status: 200, body: LIVE_UNKNOWN_ORDER_BODY });
  await expect.poll(() => held.length, { timeout: 15_000 }).toBeGreaterThan(0);
  await page.locator('[data-ladder-stop]').click();

  // Then the task reads as stopped, not failed, and no order was submitted.
  const status = page.locator('#jh-binance-ladder-status');
  await expect(status).toContainText('阶梯平空已停止');
  await expect(status).not.toContainText('失败');
  expect((await readFixtureState(page)).events.filter(({ type }) => type === 'order-submitted')).toEqual([]);
  await Promise.all(held.map(route => route.abort()));
  expect(host.errors).toEqual([]);
});

test('user loses only one open order when its cancellation frees no openable quantity', async ({ page }) => {
  // Given the margin freed by a cancelled order only covers a deficit, so the openable quantity stays too small.
  const direction = ACTIONS[0];
  const scenario = scenarioFor(direction, { host: { openableQuantityAfterRowCancel: '0.05' } });
  const { errors } = await openUserscriptScenario(page, scenario, { replacementStream: true });

  // When the user opens a ladder that needs more than is openable.
  await page.locator('[data-ladder-action="OPEN_LONG"]').click();

  // Then the first cancellation is the last one, nothing is placed, and the reason names the margin.
  await expect(page.locator('#jh-binance-ladder-status')).toHaveText(
    '阶梯开多失败：已撤 1 笔 · 撤单后可开数量未恢复，可用保证金不足', { timeout: 15_000 },
  );
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId)).toEqual(['target-1']);
  expect(state.events.filter(({ type }) => type === 'order-submitted')).toEqual([]);
  expect(errors).toEqual([]);
});

test('user keeps the remaining open orders once the openable quantity suffices', async ({ page }) => {
  // Given the first cancellation already frees enough for the whole ladder.
  const direction = ACTIONS[1];
  const scenario = scenarioFor(direction, { host: { openableQuantityAfterRowCancel: ['10'] } });
  const { errors } = await openUserscriptScenario(page, scenario, { replacementStream: true });

  // When the user opens the ladder.
  await page.locator('[data-ladder-action="OPEN_SHORT"]').click();

  // Then one order was replaced and the ladder completes.
  await expect(page.locator('#jh-binance-ladder-status')).toContainText('已挂 5/5', { timeout: 15_000 });
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId)).toEqual(['target-1']);
  expect(errors).toEqual([]);
});

test('user gets the ladder although Binance shows the freed quantity after the order left the list', async ({ page }) => {
  // Given the form shows each freed quantity 1.2 seconds late and both orders are needed.
  const direction = ACTIONS[0];
  const scenario = scenarioFor(direction, {
    host: { openableQuantityAfterRowCancel: ['0.2', '10'], openableQuantityUpdateDelayMs: 1200 },
  });
  const { errors } = await openUserscriptScenario(page, scenario, { replacementStream: true });

  // When the user opens the ladder.
  await page.locator('[data-ladder-action="OPEN_LONG"]').click();

  // Then each step waits for the new quantity and the ladder completes.
  await expect(page.locator('#jh-binance-ladder-status')).toContainText('已挂 5/5', { timeout: 15_000 });
  const types = ['row-cancel-requested', 'openable-quantity-updated', 'order-submitted'];
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => types.includes(type)).slice(0, 5).map(({ type }) => type))
    .toEqual([types[0], types[1], types[0], types[1], types[2]]);
  expect(errors).toEqual([]);
});

test('user keeps every open order when the openable quantity recovers before the first cancellation', async ({ page }) => {
  // Given the openable quantity is too small for the ladder until its order list opens.
  const scenario = scenarioFor(ACTIONS[0], { host: { openableQuantityAfterRowCancel: [] } });
  const { errors } = await openUserscriptScenario(page, scenario, { replacementStream: true });
  await page.evaluate(() => {
    const status = document.querySelector('#jh-binance-ladder-status');
    new MutationObserver(() => {
      if (!status.textContent.includes('查找当前委托')) return;
      document.querySelectorAll('.order-entry [data-testid^="max-"]').forEach((element) => {
        if (element.textContent !== '可开 10 HYPE') element.textContent = '可开 10 HYPE';
      });
    }).observe(status, { childList: true, subtree: true, characterData: true });
  });

  // When the user opens the ladder.
  await page.locator('[data-ladder-action="OPEN_LONG"]').click();

  // Then the ladder completes and nothing was cancelled.
  await expect(page.locator('#jh-binance-ladder-status')).toContainText('已挂 5/5', { timeout: 15_000 });
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested')).toEqual([]);
  expect(errors).toEqual([]);
});

test('user gets the refused opening ladder again after orders of its quantity were replaced', async ({ page }) => {
  // Given the form shows enough openable quantity, the exchange refuses for margin, and the form does not change.
  const scenario = scenarioFor(ACTIONS[0], {
    ui: { openableQuantity: '10' },
    host: {
      openableQuantityAfterRowCancel: null,
      submitFailureFeedback: '可用保证金不足，请取消挂单后重试',
      submitApiResponses: [
        { outcome: 'rejected', delivery: 'immediate', code: '90802019', message: 'Margin is insufficient' },
        ...Array.from({ length: 5 }, () => ({ outcome: 'success', delivery: 'immediate' })),
      ],
    },
  });
  const { errors } = await openUserscriptScenario(page, scenario, { replacementStream: true });

  // When the user opens the ladder.
  await page.locator('[data-ladder-action="OPEN_LONG"]').click();

  // Then the unchanged form does not stop the replacement and the second attempt completes.
  await expect(page.locator('#jh-binance-ladder-status')).toContainText('已挂 5/5', { timeout: 15_000 });
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId)).toEqual(['target-1', 'target-2']);
  expect(errors).toEqual([]);
});

test('user gets the ladder when the last replaced order filled partly and the openable quantity still suffices', async ({ page }) => {
  // Given both selected orders are needed and the second one fills partly while it is being cancelled.
  const scenario = scenarioFor(ACTIONS[0]);
  const host = await openUserscriptScenario(page, scenario, {
    replacementStream: true, holdRowCancelResponses: true, holdTerminalUpdates: true,
  });
  await page.locator('[data-ladder-action="OPEN_LONG"]').click();
  const [first, second] = scenario.orders;
  await expect.poll(host.pendingCancelOrderIds).toEqual([first.orderId]);
  host.publishTerminalUpdate(terminalFor(first, '0'));
  host.releaseCancelResponse(first.orderId);
  await expect.poll(host.pendingCancelOrderIds).toEqual([second.orderId]);

  // When the cancellations free less than planned but the form shows enough openable quantity.
  host.publishTerminalUpdate(terminalFor(second, '0.1'));
  host.releaseCancelResponse(second.orderId);

  // Then the ladder is placed instead of reporting a shortage.
  await expect(page.locator('#jh-binance-ladder-status')).toContainText('已挂 5/5', { timeout: 15_000 });
  expect((await readFixtureState(page)).events.filter(({ type }) => type === 'row-cancel-requested')
    .map(({ orderId }) => orderId)).toEqual([first.id, second.id]);
  expect(host.errors).toEqual([]);
});
