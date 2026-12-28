import { test, expect } from '../test.js';

import {
  OTHER_SYMBOL,
  ORDER_SETS,
  POSITION_SETS,
  createCancelScenario,
} from '../scenarios/cancel-current-symbol.js';
import {
  openUserscriptScenario,
  readFixtureState,
} from '../helpers/userscript-page.js';
import { installScenarioClock, pauseScenarioClock } from '../helpers/scenario-clock.js';
import { installSimulatedVisibility, setSimulatedVisibility } from '../helpers/simulated-visibility.js';
import {
  assertResponsiveInteraction,
  assertStableGeometry,
  finishInteractionProbe,
  installInteractionProbe,
} from '../helpers/interaction-probe.js';

const CANCEL_BUTTON_SELECTOR = '[data-ladder-cancel-symbol="true"]';

function otherSymbolOrders(scenario) {
  return scenario.orders.filter((order) => order.symbol !== scenario.currentSymbol);
}

/**
 * Selects Conditional while Basic rows are still loading. The paused page clock owns the
 * fixture's row-mount timer, so the script's filter render cannot race past that window.
 * The clock stays paused so the caller can change the view before resuming it.
 */
async function selectConditionalBeforeBasicRowsMount(page) {
  await expect.poll(async () => (await readFixtureState(page)).events
    .filter(({ type }) => type === 'order-rows-mounted').length).toBe(1);
  await pauseScenarioClock(page);
  await page.getByRole('button', { name: '撤单', exact: true }).click();
  await expect.poll(async () => {
    await page.clock.runFor(20);
    return (await readFixtureState(page)).hideOtherSymbols;
  }).toBe(true);
  await page.locator('[data-open-orders-sub-tab="conditional"]').click();
  await page.clock.runFor(20);
  await expect.poll(async () => (await readFixtureState(page)).openOrdersSubTab).toBe('conditional');
}

async function expectRestoredState(page, scenario) {
  await expect.poll(async () => {
    const state = await readFixtureState(page);
    return {
      accountTab: state.accountTab,
      openOrdersSubTab: state.openOrdersSubTab,
      hideOtherSymbols: state.hideOtherSymbols,
      showOrders: state.showOrders,
    };
  }).toEqual({
    accountTab: scenario.ui.accountTab,
    openOrdersSubTab: scenario.ui.openOrdersSubTab,
    hideOtherSymbols: scenario.ui.hideOtherSymbols,
    showOrders: scenario.ui.showOrders,
  });
}

test('user receives immediate no-order feedback when the account is empty', async ({ page }) => {
  // Given the current-symbol page has no positions or orders and real-time interaction probes are armed.
  const scenario = createCancelScenario();
  const { errors } = await openUserscriptScenario(page, scenario);
  await installInteractionProbe(page, CANCEL_BUTTON_SELECTOR);

  // When the user requests cancellation.
  await page.getByRole('button', { name: '撤单' }).click();
  // Then the panel reports no orders promptly without opening a dialog or moving other controls.
  await expect(page.getByRole('button', { name: '无可撤单' })).toBeVisible();

  const state = await readFixtureState(page);
  expect(state.dialogOpen).toBe(false);
  expect(state.orders).toEqual([]);
  await expectRestoredState(page, scenario);
  const probe = await finishInteractionProbe(page);
  assertResponsiveInteraction(expect, probe);
  assertStableGeometry(expect, probe.baseline, probe.current);
  expect(errors).toEqual([]);
});

test('user cannot cancel orders on another symbol through the current-symbol action', async ({ page }) => {
  // Given only another symbol has positions and orders, and the symbol filter starts disabled.
  const scenario = createCancelScenario({
    positions: POSITION_SETS.other,
    orders: ORDER_SETS.other,
    ui: { hideOtherSymbols: false, accountTab: 'positions' },
  });
  const { errors } = await openUserscriptScenario(page, scenario);

  // When the user requests current-symbol cancellation.
  await page.getByRole('button', { name: '撤单' }).click();
  // Then the panel reports no current orders and preserves every other-symbol order.
  await expect(page.getByRole('button', { name: '无可撤单' })).toBeVisible();

  const state = await readFixtureState(page);
  expect(state.dialogOpen).toBe(false);
  expect(state.orders).toEqual(otherSymbolOrders(scenario));
  await expectRestoredState(page, scenario);
  expect(errors).toEqual([]);
});

test('user dismisses cancellation from Binance native button and keeps every order and original UI setting', async ({ page }) => {
  // Given both symbols have orders and the initial view uses the conditional sub-tab.
  const scenario = createCancelScenario({
    positions: POSITION_SETS.both,
    orders: ORDER_SETS.both,
    ui: {
      hideOtherSymbols: false,
      accountTab: 'positions',
      openOrdersSubTab: 'conditional',
      showOrders: true,
    },
  });
  const { errors } = await openUserscriptScenario(page, scenario);
  await installInteractionProbe(page, CANCEL_BUTTON_SELECTOR);

  // When the user opens the native confirmation and chooses Cancel.
  await page.getByRole('button', { name: '撤单' }).click();
  const nativeCancelAll = page.locator('#OPEN_ORDERS [data-cancel-all]');
  await expect(nativeCancelAll).toHaveJSProperty('tagName', 'BUTTON');
  await expect(nativeCancelAll).toHaveClass(/bn-button/);
  await expect(nativeCancelAll).not.toHaveClass(/cursor-pointer/);
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect.poll(async () => (await readFixtureState(page)).showOrders).toBe(true);
  await page.getByRole('button', { name: '取消' }).click();
  // Then all orders and original tabs, filters, chart visibility, and control geometry are restored.
  await expect(page.getByText('撤单已取消')).toBeVisible();
  await expect(page.locator('#jh-binance-dependency-alert')).toBeHidden();

  const state = await readFixtureState(page);
  expect(state.orders).toEqual(ORDER_SETS.both);
  await expectRestoredState(page, scenario);
  const probe = await finishInteractionProbe(page);
  assertResponsiveInteraction(expect, probe);
  assertStableGeometry(expect, probe.baseline, probe.current);
  expect(errors).toEqual([]);
});

test('user cancels seventy orders while chart drawings stay visible and save once at completion', async ({ page }) => {
  // Given seventy current-symbol Basic orders are drawn on the chart.
  const orders = Array.from({ length: 70 }, (_, index) => ({
    id: `current-${index + 1}`,
    symbol: 'HYPEUSDT',
    kind: 'basic',
    side: 'SELL',
    price: String(90 + (index / 100)),
    quantity: '0.01',
  }));
  const scenario = createCancelScenario({
    positions: POSITION_SETS.current,
    orders,
    ui: { hideOtherSymbols: false, accountTab: 'positions', showOrders: true },
  });
  const { errors } = await openUserscriptScenario(page, scenario);
  await installInteractionProbe(page, CANCEL_BUTTON_SELECTOR);

  // When the user requests cancellation and confirms the native dialog.
  await page.getByRole('button', { name: '撤单' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect.poll(async () => (await readFixtureState(page)).showOrders).toBe(true);
  await page.getByRole('button', { name: '确认' }).click();
  // Then all seventy orders disappear and their drawing removals share one serialization across seventy callbacks.
  await expect(page.getByText('撤单已完成')).toBeVisible();

  const state = await readFixtureState(page);
  expect(state.orders).toEqual([]);
  expect(
    state.events.filter((event) => event.type === 'chart-save-requested'),
  ).toHaveLength(70);
  expect(state.events.filter((event) => event.type === 'chart-saved')).toHaveLength(70);
  expect(state.events.filter((event) => event.type === 'chart-serialized')).toHaveLength(1);
  expect(state.events.filter((event) => event.type === 'chart-saved').map(({ requestId }) => requestId))
    .toEqual(state.events.filter((event) => event.type === 'chart-save-requested').map(({ requestId }) => requestId));
  expect(
    state.events
      .filter((event) => event.type === 'chart-orders-checked')
      .map((event) => event.value),
  ).toEqual([]);
  const finalSaveRequestIndex = state.events.findLastIndex(
    (event) => event.type === 'chart-save-requested',
  );
  const fullSaveIndex = state.events.findIndex((event) => event.type === 'chart-serialized');
  expect(fullSaveIndex).toBeGreaterThan(finalSaveRequestIndex);
  await expectRestoredState(page, scenario);
  const probe = await finishInteractionProbe(page);
  assertResponsiveInteraction(expect, probe);
  assertStableGeometry(expect, probe.baseline, probe.current);
  expect(errors).toEqual([]);
});

test('user dismisses cancellation even when the unrelated chart orders popover cannot close', async ({ page }) => {
  // Given current-symbol orders exist while the chart orders popover has a stuck-close behavior.
  const scenario = createCancelScenario({
    positions: POSITION_SETS.current,
    orders: ORDER_SETS.current,
    ui: { hideOtherSymbols: false, accountTab: 'positions', showOrders: true },
    host: { chartOrdersPopoverCloseMode: 'stuck' },
  });
  const { errors } = await openUserscriptScenario(page, scenario);

  // When the user opens the native cancellation dialog and cancels it.
  await page.getByRole('button', { name: '撤单' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: '取消' }).click();
  // Then orders and drawings remain intact without any chart-popover or chart-save operation.
  await expect(page.getByText('撤单已取消')).toBeVisible();

  const state = await readFixtureState(page);
  expect(state.dialogOpen).toBe(false);
  expect(state.orders).toEqual(ORDER_SETS.current);
  expect(state.showOrders).toBe(true);
  expect(state.events.filter((event) => event.type === 'chart-save-requested')).toHaveLength(0);
  expect(state.events.filter((event) => event.type === 'chart-saved')).toHaveLength(0);
  expect(
    state.events.filter((event) => event.type === 'chart-orders-popover-close-requested'),
  ).toHaveLength(0);
  expect(errors).toEqual([]);
});

test('user confirms cancellation for the current symbol while other-symbol orders survive', async ({ page }) => {
  // Given both symbols have positions and Basic orders, with the filter initially disabled.
  const scenario = createCancelScenario({
    positions: POSITION_SETS.both,
    orders: ORDER_SETS.both,
    ui: { hideOtherSymbols: false, accountTab: 'positions', showOrders: true },
  });
  const { errors } = await openUserscriptScenario(page, scenario);

  // When the user requests and confirms current-symbol cancellation.
  await page.getByRole('button', { name: '撤单' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: '确认' }).click();
  // Then only the current-symbol order is removed by one native cancellation request.
  await expect(page.getByText('撤单已完成')).toBeVisible();

  const state = await readFixtureState(page);
  expect(state.orders).toEqual(otherSymbolOrders(scenario));
  expect(state.events.filter((event) => event.type === 'cancel-requested')).toHaveLength(1);
  await expectRestoredState(page, scenario);
  expect(errors).toEqual([]);
});

test('user finishes confirmed current-symbol cancellation after the tab becomes hidden', async ({ page }) => {
  // Given a native confirmation is open for current and other-symbol Basic orders.
  const scenario = createCancelScenario({
    positions: POSITION_SETS.both,
    orders: ORDER_SETS.both,
    ui: { hideOtherSymbols: false, accountTab: 'positions', showOrders: true },
  });
  const { errors } = await openUserscriptScenario(page, scenario);
  await installSimulatedVisibility(page);
  await page.getByRole('button', { name: '撤单' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  // When the user confirms, then moves the page to a background tab.
  await dialog.getByRole('button', { name: '确认' }).evaluate(button => {
    button.click();
    window.__SIMULATED_VISIBILITY__.setHidden(true);
  });

  // Then only the captured current-symbol order is cancelled and UI state is restored.
  await expect.poll(async () => (await readFixtureState(page)).events
    .filter(({ type }) => type === 'cancel-requested')).toHaveLength(1);
  await setSimulatedVisibility(page, false);
  await expect(page.getByText('撤单已完成')).toBeVisible();
  expect((await readFixtureState(page)).orders).toEqual(otherSymbolOrders(scenario));
  await expectRestoredState(page, scenario);
  expect(errors).toEqual([]);
});

test('user keeps an already enabled symbol filter after confirming cancellation', async ({ page }) => {
  // Given the initial open-orders view has Hide Other Symbols enabled and chart orders hidden.
  const scenario = createCancelScenario({
    positions: POSITION_SETS.current,
    orders: ORDER_SETS.both,
    ui: { hideOtherSymbols: true, accountTab: 'openOrders', showOrders: false },
  });
  const { errors } = await openUserscriptScenario(page, scenario);

  // When the user confirms the current-symbol cancellation.
  await page.getByRole('button', { name: '撤单' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: '确认' }).click();
  // Then other-symbol orders survive and the original filter and chart visibility remain unchanged.
  await expect(page.getByText('撤单已完成')).toBeVisible();

  const state = await readFixtureState(page);
  expect(state.orders).toEqual(otherSymbolOrders(scenario));
  await expectRestoredState(page, scenario);
  expect(state.events.filter((event) => event.type === 'chart-orders-checked')).toEqual([]);
  expect(errors).toEqual([]);
});

test('user can click cancellation twice rapidly without opening duplicate dialogs', async ({ page }) => {
  // Given current-symbol orders exist and host UI mutations are delayed.
  const scenario = createCancelScenario({
    positions: POSITION_SETS.current,
    orders: ORDER_SETS.current,
    host: { mutationDelayMs: 20 },
  });
  const { errors } = await openUserscriptScenario(page, scenario);

  // When the user issues two cancellation clicks before the host commits its state.
  await page.locator(CANCEL_BUTTON_SELECTOR).evaluate((button) => {
    button.click();
    button.click();
  });
  // Then exactly one native dialog is opened and cancellation can restore the original view.
  await expect(page.getByRole('dialog')).toBeVisible();
  const state = await readFixtureState(page);
  expect(state.events.filter((event) => event.type === 'dialog-opened')).toHaveLength(1);
  await page.getByRole('button', { name: '取消' }).click();
  await expectRestoredState(page, scenario);
  expect(errors).toEqual([]);
});

for (const closeMethod of ['Escape', 'backdrop']) {
  test(`user dismisses native cancellation with ${closeMethod} and restores the original view`, async ({ page }) => {
    // Given both symbols have orders and temporary cancellation filtering must be restored.
    const scenario = createCancelScenario({
      positions: POSITION_SETS.both,
      orders: ORDER_SETS.both,
      ui: {
        hideOtherSymbols: false,
        accountTab: 'positions',
        openOrdersSubTab: 'conditional',
        showOrders: true,
      },
    });
    const { errors } = await openUserscriptScenario(page, scenario);

    // When the user opens confirmation and dismisses it using the selected native closing method.
    await page.getByRole('button', { name: '撤单' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    if (closeMethod === 'Escape') {
      await page.keyboard.press('Escape');
    } else {
      await page.locator('.bn-modal-root').click({ position: { x: 4, y: 4 } });
    }
    // Then all orders remain and no native cancel request is sent.
    await expect(page.getByText('撤单已取消')).toBeVisible();

    const state = await readFixtureState(page);
    expect(state.orders).toEqual(ORDER_SETS.both);
    expect(state.events.filter((event) => event.type === 'cancel-requested')).toEqual([]);
    await expectRestoredState(page, scenario);
    expect(errors).toEqual([]);
  });
}

test('user can resume a cancellation dialog after a BFCache pagehide', async ({ page }) => {
  // Given the current symbol has orders and the native cancellation dialog can open.
  const scenario = createCancelScenario({
    positions: POSITION_SETS.current,
    orders: ORDER_SETS.current,
    ui: { hideOtherSymbols: false, accountTab: 'positions', showOrders: true },
  });
  const { errors } = await openUserscriptScenario(page, scenario);

  // When the page enters BFCache while confirmation is open, then the user dismisses the dialog.
  await page.getByRole('button', { name: '撤单' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', {
    persisted: true,
  })));
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: '取消' }).click();
  // Then the active workflow accepts the decision and restores the original UI.
  await expect(page.getByText('撤单已取消')).toBeVisible();
  await expectRestoredState(page, scenario);
  expect(errors).toEqual([]);
});

test('user leaving the page stops cancellation tracking without changing orders', async ({ page }) => {
  // Given current-symbol orders exist before the native cancellation dialog opens.
  const scenario = createCancelScenario({
    positions: POSITION_SETS.current,
    orders: ORDER_SETS.current,
    ui: { hideOtherSymbols: false, accountTab: 'positions', showOrders: true },
  });
  const { errors } = await openUserscriptScenario(page, scenario);

  // When the page leaves without BFCache while confirmation is pending.
  await page.getByRole('button', { name: '撤单' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', {
    persisted: false,
  })));
  // Then tracking ends with the original orders intact and no native cancellation request.
  await expect(page.getByText('原交易对 HYPE 页面已离开，撤单确认跟踪已停止')).toBeVisible();

  const state = await readFixtureState(page);
  expect(state.orders).toEqual(ORDER_SETS.current);
  expect(state.events.filter((event) => event.type === 'cancel-requested')).toEqual([]);
  expect(state.showOrders).toBe(true);
  expect(state.hideOtherSymbols).toBe(true);
  expect(errors).toEqual([]);
});

test('user sees a clear failure when the native cancellation dialog never appears', async ({ page }) => {
  // Given the native host is configured not to render the requested dialog.
  await installScenarioClock(page);
  const scenario = createCancelScenario({
    positions: POSITION_SETS.current,
    orders: ORDER_SETS.current,
    ui: { hideOtherSymbols: false, accountTab: 'positions', showOrders: true },
    host: { dialogMode: 'missing' },
  });
  const { errors } = await openUserscriptScenario(page, scenario);

  // When the user requests current-symbol cancellation.
  await page.getByRole('button', { name: '撤单' }).click();
  await expect.poll(async () => (await readFixtureState(page)).events.filter(({ type }) => type === 'dialog-missing')).toHaveLength(1);
  await pauseScenarioClock(page);
  await page.clock.runFor(2000);
  // Then the script is still waiting past the old discovery deadline.
  await expect(page.locator('#jh-binance-dependency-alert')).toBeHidden();

  // When the full five-second window expires.
  await page.clock.runFor(3000);
  // Then the panel reports the missing confirmation and restores the original order view.
  await expect(page.getByText('未识别到撤单确认弹窗，无法确认撤单结果，请核对当前委托')).toBeVisible();
  await expect(page.locator('#jh-binance-dependency-alert')).toHaveAttribute('title', /未观察到符合约定的弹窗.*"visibleCandidates":0/);

  const state = await readFixtureState(page);
  expect(state.orders).toEqual(ORDER_SETS.current);
  expect(state.events.filter(({ type }) => type === 'dialog-missing')).toHaveLength(1);
  expect(state.events.filter(({ type }) => type === 'cancel-requested')).toEqual([]);
  await expectRestoredState(page, scenario);
  expect(errors).toEqual([]);
});

for (const dialogMode of ['extraAction', 'missingPrimary']) {
  test(`user cannot continue cancellation through an invalid ${dialogMode} native dialog`, async ({ page }) => {
    // Given the host renders the selected malformed native-dialog contract.
    const scenario = createCancelScenario({
      positions: POSITION_SETS.current,
      orders: ORDER_SETS.current,
      ui: { hideOtherSymbols: false, accountTab: 'positions', showOrders: true },
      host: { dialogMode },
    });
    const { errors } = await openUserscriptScenario(page, scenario);

    // When the user requests cancellation.
    await page.getByRole('button', { name: '撤单' }).click();
    // Then the script reports the structural error without cancel requests or chart mutations.
    await expect(page.getByText(
      '撤单确认弹窗结构异常，未执行弹窗操作',
    )).toBeVisible();
    await expect(page.locator('#jh-binance-dependency-alert')).toHaveAttribute('title', /弹窗操作结构不符.*"matchedCandidates":3/);

    const state = await readFixtureState(page);
    expect(state.orders).toEqual(ORDER_SETS.current);
    expect(state.events.filter((event) => event.type === 'cancel-requested')).toEqual([]);
    expect(state.events.filter((event) => event.type === 'chart-orders-checked')).toEqual([]);
    expect(state.showOrders).toBe(true);
    expect(state.hideOtherSymbols).toBe(true);
    expect(errors).toEqual([]);
  });
}

test('user sees cancellation progress while the current-symbol clear is delayed', async ({ page }) => {
  // Given both symbols have orders and the native clear is delayed by 250 ms.
  const scenario = createCancelScenario({
    positions: POSITION_SETS.both,
    orders: ORDER_SETS.both,
    ui: { hideOtherSymbols: false, accountTab: 'positions', showOrders: true },
    host: { clearDelayMs: 250 },
  });
  const { errors } = await openUserscriptScenario(page, scenario);

  // When the user confirms the native cancellation.
  await page.getByRole('button', { name: '撤单' }).click();
  await page.getByRole('button', { name: '确认' }).click();
  // Then progress stays visible until only the captured current-symbol orders are cleared.
  await expect(page.getByText('撤单已确认，等待挂单清空')).toBeVisible();
  await expect(page.getByText('撤单已完成')).toBeVisible();

  const state = await readFixtureState(page);
  expect(state.orders).toEqual(otherSymbolOrders(scenario));
  await expectRestoredState(page, scenario);
  expect(errors).toEqual([]);
});

test('user can dismiss cancellation after the host replaces the dialog subtree', async ({ page }) => {
  // Given the host replaces the current-symbol confirmation dialog after it opens.
  const scenario = createCancelScenario({
    positions: POSITION_SETS.current,
    orders: ORDER_SETS.current,
    ui: { hideOtherSymbols: false, accountTab: 'positions', showOrders: true },
    host: { dialogReplacementDelayMs: 20 },
  });
  const { errors } = await openUserscriptScenario(page, scenario);

  // When the user opens confirmation, waits for replacement, and chooses Cancel.
  await page.getByRole('button', { name: '撤单' }).click();
  await expect.poll(async () => (
    await readFixtureState(page)
  ).events.filter((event) => event.type === 'dialog-replaced').length).toBe(1);
  await page.getByRole('button', { name: '取消' }).click();
  // Then the replacement decision is observed and all orders and UI settings are restored.
  await expect(page.getByText('撤单已取消')).toBeVisible();

  const state = await readFixtureState(page);
  expect(state.orders).toEqual(ORDER_SETS.current);
  await expectRestoredState(page, scenario);
  expect(errors).toEqual([]);
});

test('user receives an incomplete-cancellation result when confirmed orders never clear', async ({ page }) => {
  // Given the native host accepts confirmation but intentionally leaves the current orders unchanged.
  test.setTimeout(15_000);
  const scenario = createCancelScenario({
    positions: POSITION_SETS.current,
    orders: ORDER_SETS.current,
    ui: { hideOtherSymbols: false, accountTab: 'positions', showOrders: true },
    host: { clearMode: 'none' },
  });
  const { errors } = await openUserscriptScenario(page, scenario);

  // When the user requests cancellation and confirms it.
  await page.getByRole('button', { name: '撤单' }).click();
  await page.getByRole('button', { name: '确认' }).click();
  // Then the script reports incomplete clearing and preserves the remaining orders and original UI.
  await expect(page.getByText('当前交易对挂单仍存在，撤单未完成')).toBeVisible({
    timeout: 10_000,
  });

  const state = await readFixtureState(page);
  expect(state.orders).toEqual(ORDER_SETS.current);
  await expectRestoredState(page, scenario);
  expect(errors).toEqual([]);
});

test('user is told the Basic list has not finished loading instead of having no orders', async ({ page }) => {
  // Given current-symbol orders whose loading Basic list shows the empty text and no Cancel All for 2.5 s.
  test.setTimeout(20_000);
  const scenario = createCancelScenario({
    orders: ORDER_SETS.both,
    ui: { accountTab: 'positions', hideOtherSymbols: true },
    host: { orderRowsMountDelayMs: 2500, loadingRendersEmptyState: true },
  });
  const { errors } = await openUserscriptScenario(page, scenario);

  // When the user starts cancellation and the list is still loading at the final order read.
  await page.getByRole('button', { name: '撤单', exact: true }).click();

  // Then the script reports the unconfirmed list, opens no dialog and restores the original view.
  await expect(page.getByText('读取挂单时未确认当前委托列表已加载完成')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('当前交易对无基础单')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const state = await readFixtureState(page);
  expect(state.orders).toEqual(ORDER_SETS.both);
  expect(state.events.filter(({ type }) => type === 'dialog-opened')).toEqual([]);
  await expect.poll(async () => (await readFixtureState(page)).accountTab).toBe('positions');
  expect(errors).toEqual([]);
});

test('user does not see cancellation completed while the reloading Basic list still hides a remaining order', async ({ page }) => {
  // Given other-symbol orders keep the tab count non-zero, the symbol filter is on and every Basic list render loads for 2 s.
  test.setTimeout(20_000);
  await installScenarioClock(page);
  const scenario = createCancelScenario({
    orders: ORDER_SETS.both,
    ui: { accountTab: 'openOrders', openOrdersSubTab: 'basic', hideOtherSymbols: true },
    host: { clearMode: 'none', orderRowsMountDelayMs: 2000 },
  });
  const { errors } = await openUserscriptScenario(page, scenario);
  await page.clock.runFor(scenario.host.orderRowsMountDelayMs);
  expect((await readFixtureState(page)).events.filter(({ type }) => type === 'order-rows-mounted')).toHaveLength(1);

  // When the user confirms cancellation but the host leaves the current-symbol orders in place.
  await page.getByRole('button', { name: '撤单', exact: true }).click();
  await page.getByRole('button', { name: '确认', exact: true }).click();

  // Then the empty loading window is not reported as a completed cancellation.
  await expect(page.getByText('当前交易对挂单仍存在，撤单未完成')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('撤单已完成')).toHaveCount(0);
  const state = await readFixtureState(page);
  expect(state.orders).toEqual(ORDER_SETS.both);
  expect(errors).toEqual([]);
});

test('user sees cancellation completed once the reloading Basic list commits its empty state', async ({ page }) => {
  // Given other-symbol orders keep the tab count non-zero, the symbol filter is on and every Basic list render loads for 2 s.
  test.setTimeout(20_000);
  await installScenarioClock(page);
  const scenario = createCancelScenario({
    orders: ORDER_SETS.both,
    ui: { accountTab: 'openOrders', openOrdersSubTab: 'basic', hideOtherSymbols: true },
    host: { orderRowsMountDelayMs: 2000 },
  });
  const { errors } = await openUserscriptScenario(page, scenario);
  await page.clock.runFor(scenario.host.orderRowsMountDelayMs);
  expect((await readFixtureState(page)).events.filter(({ type }) => type === 'order-rows-mounted')).toHaveLength(1);

  // When the user confirms cancellation and the host removes the current-symbol orders.
  await page.getByRole('button', { name: '撤单', exact: true }).click();
  await page.getByRole('button', { name: '确认', exact: true }).click();

  // Then completion is reported after the list finishes loading, and only other-symbol orders remain.
  await expect(page.getByText('撤单已完成')).toBeVisible({ timeout: 15_000 });
  const state = await readFixtureState(page);
  expect(state.orders).toEqual(otherSymbolOrders(scenario));
  expect(state.events.filter(({ type }) => type === 'order-rows-mounted').at(-1)?.ids).toEqual([]);
  expect(errors).toEqual([]);
});

test('user is told the Basic list never finished loading instead of a cancellation result', async ({ page }) => {
  // Given other-symbol orders keep the tab count non-zero and every Basic list render loads for 8 s.
  test.setTimeout(45_000);
  const scenario = createCancelScenario({
    orders: ORDER_SETS.both,
    ui: { accountTab: 'openOrders', openOrdersSubTab: 'basic', hideOtherSymbols: true },
    host: { orderRowsMountDelayMs: 8000 },
  });
  const { errors } = await openUserscriptScenario(page, scenario);
  await expect.poll(async () => (await readFixtureState(page)).events
    .filter(({ type }) => type === 'order-rows-mounted').length, { timeout: 15_000 }).toBe(1);

  // When the user confirms cancellation and the list is still loading when the clear deadline passes.
  await page.getByRole('button', { name: '撤单', exact: true }).click();
  await page.getByRole('button', { name: '确认', exact: true }).click();

  // Then the script reports the unconfirmed list instead of completion or a remaining order.
  await expect(page.getByText('等待撤单完成时未确认当前委托列表已加载完成')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('撤单已完成')).toHaveCount(0);
  expect((await readFixtureState(page)).orders).toEqual(otherSymbolOrders(scenario));
  expect(errors).toEqual([]);
});

test('user stops the original cancellation workflow by changing symbol during confirmation', async ({ page }) => {
  // Given both symbols have orders and the page clock controls route-change observation.
  await installScenarioClock(page);
  const scenario = createCancelScenario({
    positions: POSITION_SETS.both,
    orders: ORDER_SETS.both,
    ui: { hideOtherSymbols: false, accountTab: 'positions', showOrders: true },
  });
  const { errors } = await openUserscriptScenario(page, scenario);

  // When the user opens confirmation, switches symbol, advances the route timer, and dismisses the dialog.
  await page.getByRole('button', { name: '撤单' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await pauseScenarioClock(page);
  await page.evaluate((symbol) => {
    window.__BINANCE_FIXTURE__.switchSymbol(symbol);
  }, OTHER_SYMBOL);
  await expect.poll(() => page.evaluate(() => location.pathname)).toContain(OTHER_SYMBOL);
  await page.clock.runFor(600);
  await page.getByRole('button', { name: '取消' }).click();
  // Then the original workflow reports the symbol change and neither symbol loses orders.
  await expect(page.getByText('确认撤单前交易对已变化')).toBeVisible();

  const state = await readFixtureState(page);
  expect(state.orders).toEqual(ORDER_SETS.both);
  expect(state.events.filter((event) => event.type === 'cancel-requested')).toEqual([]);
  expect(errors).toEqual([]);
});

test('user cancels only current-symbol basic orders while keeping conditional orders intact', async ({ page }) => {
  // Given both symbols have Basic and conditional orders and the initial tab is conditional.
  const protectedOrders = ORDER_SETS.both.map((order) => ({
    ...order, id: 'conditional-' + order.id, kind: 'conditional',
  }));
  const scenario = createCancelScenario({
    orders: [...ORDER_SETS.both, ...protectedOrders],
    ui: { accountTab: 'openOrders', openOrdersSubTab: 'conditional', hideOtherSymbols: false },
  });
  const { errors } = await openUserscriptScenario(page, scenario);

  // When the user requests cancellation and accepts the native confirmation.
  await page.getByRole('button', { name: '撤单', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: '确认', exact: true }).click();

  // Then the host receives a filtered Basic scope and every protected order survives.
  await expect(page.getByText('撤单已完成')).toBeVisible();
  const state = await readFixtureState(page);
  expect(state.orders).toEqual([ORDER_SETS.both[1], ...protectedOrders]);
  expect(state.events.filter(({ type }) => type === 'cancel-requested')).toEqual([
    expect.objectContaining({
      symbol: scenario.currentSymbol,
      accountTab: 'openOrders',
      openOrdersSubTab: 'basic',
      hideOtherSymbols: true,
      orderIds: ['current-1'],
    }),
  ]);
  await expectRestoredState(page, scenario);
  expect(errors).toEqual([]);
});

for (const conditional of ['current-symbol', 'other-symbol']) {
  test(`user gets no cancellation result from ${conditional} conditional orders after leaving Basic while orders load`, async ({ page }) => {
    // Given current-symbol Basic orders and conditional orders load slowly while the view starts on Basic.
    const conditionalOrders = ORDER_SETS.both
      .filter((order) => (conditional === 'current-symbol') === (order.symbol !== OTHER_SYMBOL))
      .map((order) => ({ ...order, id: 'conditional-' + order.id, kind: 'conditional' }));
    const scenario = createCancelScenario({
      orders: [...ORDER_SETS.both, ...conditionalOrders],
      ui: { accountTab: 'openOrders', openOrdersSubTab: 'basic', hideOtherSymbols: false },
      host: { orderRowsMountDelayMs: 400 },
    });
    await installScenarioClock(page);
    const { errors } = await openUserscriptScenario(page, scenario);

    // When the user selects conditional orders after the script has limited Basic to the current symbol.
    await selectConditionalBeforeBasicRowsMount(page);
    await page.clock.resume();

    // Then neither a conditional confirmation nor a no-order result is produced and every order remains.
    await expect(page.getByText('读取挂单时当前委托已离开基础单')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const state = await readFixtureState(page);
    expect(state.orders).toEqual(scenario.orders);
    expect(state.events.filter(({ type }) => type === 'cancel-requested')).toEqual([]);

    // Then the user's sub-tab choice stays while the script's own filter change is restored.
    await expect.poll(async () => {
      const { accountTab, openOrdersSubTab, hideOtherSymbols } = await readFixtureState(page);
      return { accountTab, openOrdersSubTab, hideOtherSymbols };
    }).toEqual({ accountTab: 'openOrders', openOrdersSubTab: 'conditional', hideOtherSymbols: false });
    expect(errors).toEqual([]);
  });
}

test('user does not see cancellation completed from an empty conditional list while Basic orders remain', async ({ page }) => {
  // Given the native host accepts confirmation but leaves the current Basic order in place.
  test.setTimeout(15_000);
  const scenario = createCancelScenario({
    orders: ORDER_SETS.current,
    ui: { accountTab: 'openOrders', openOrdersSubTab: 'basic', hideOtherSymbols: false },
    host: { clearMode: 'none' },
  });
  const { errors } = await openUserscriptScenario(page, scenario);

  // When the user confirms cancellation and then selects the empty conditional list.
  await page.getByRole('button', { name: '撤单', exact: true }).click();
  await page.getByRole('button', { name: '确认', exact: true }).click();
  await page.locator('[data-open-orders-sub-tab="conditional"]').click();

  // Then the workflow reports that Basic could not be observed instead of a completed cancellation.
  await expect(page.getByText('等待撤单完成时当前委托已离开基础单')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('撤单已完成')).toHaveCount(0);
  const state = await readFixtureState(page);
  expect(state.orders).toEqual(ORDER_SETS.current);
  expect(errors).toEqual([]);
});

test('user gets no conditional cancellation when both sub-tabs disappear after leaving Basic', async ({ page }) => {
  // Given current-symbol Basic and conditional orders load slowly while the view starts on Basic.
  const conditionalOrders = ORDER_SETS.current.map((order) => ({
    ...order, id: 'conditional-' + order.id, kind: 'conditional',
  }));
  const scenario = createCancelScenario({
    orders: [...ORDER_SETS.both, ...conditionalOrders],
    ui: { accountTab: 'openOrders', openOrdersSubTab: 'basic', hideOtherSymbols: false },
    host: { orderRowsMountDelayMs: 400 },
  });
  await installScenarioClock(page);
  const { errors } = await openUserscriptScenario(page, scenario);

  // When the user selects conditional orders and both sub-tabs are hidden while its rows load.
  await selectConditionalBeforeBasicRowsMount(page);
  await page.locator('.sub-tabs').evaluate((tabs) => { tabs.style.display = 'none'; });
  await page.clock.resume();

  // Then missing tabs cannot stand in for Basic and the conditional order remains.
  await expect(page.getByText('读取挂单时当前委托已离开基础单')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const state = await readFixtureState(page);
  expect(state.orders).toEqual(scenario.orders);
  expect(state.events.filter(({ type }) => type === 'cancel-requested')).toEqual([]);
  expect(errors).toEqual([]);
});

test('user gets no conditional cancellation when sub-tabs are hidden from the first check', async ({ page }) => {
  // Given a current-symbol conditional order is selected and the sub-tabs are not visible.
  const conditionalOrders = ORDER_SETS.current.map((order) => ({
    ...order, id: 'conditional-' + order.id, kind: 'conditional',
  }));
  const scenario = createCancelScenario({
    orders: [...ORDER_SETS.both, ...conditionalOrders],
    ui: { accountTab: 'openOrders', openOrdersSubTab: 'conditional', hideOtherSymbols: false },
  });
  const { errors } = await openUserscriptScenario(page, scenario);
  await page.addStyleTag({ content: '.sub-tabs { display: none !important; }' });

  // When the user requests cancellation.
  await page.getByRole('button', { name: '撤单', exact: true }).click();

  // Then Basic cannot be confirmed, no native confirmation opens, and every order remains.
  await expect(page.getByText('未找到当前委托基础单')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const state = await readFixtureState(page);
  expect(state.orders).toEqual(scenario.orders);
  expect(state.events.filter(({ type }) => type === 'cancel-requested')).toEqual([]);
  expect(errors).toEqual([]);
});

test('user keeps a sub-tab chosen while cleanup restores the symbol filter', async ({ page }) => {
  // Given the view starts on Basic with other symbols visible and the user will dismiss cancellation.
  const scenario = createCancelScenario({
    orders: ORDER_SETS.both,
    ui: { accountTab: 'openOrders', openOrdersSubTab: 'basic', hideOtherSymbols: false },
  });
  const { errors } = await openUserscriptScenario(page, scenario);
  await page.evaluate(() => {
    // The user selects Conditional at the moment cleanup clears the script's symbol filter.
    document.addEventListener('click', (event) => {
      const filter = event.target.closest?.('[name="hideOtherSymbol"]');
      if (!filter || filter.getAttribute('aria-checked') !== 'true' || window.__userChoseConditional) return;
      window.__userChoseConditional = true;
      document.querySelector('[data-open-orders-sub-tab="conditional"]').click();
    }, true);
  });

  // When the user opens the native confirmation and dismisses it.
  await page.getByRole('button', { name: '撤单', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: '取消', exact: true }).click();

  // Then the filter is restored, the chosen sub-tab stays, and no order is cancelled.
  await expect.poll(async () => {
    const { accountTab, openOrdersSubTab, hideOtherSymbols } = await readFixtureState(page);
    return { accountTab, openOrdersSubTab, hideOtherSymbols };
  }).toEqual({ accountTab: 'openOrders', openOrdersSubTab: 'conditional', hideOtherSymbols: false });
  expect(await page.evaluate(() => window.__userChoseConditional)).toBe(true);
  const state = await readFixtureState(page);
  expect(state.orders).toEqual(scenario.orders);
  expect(errors).toEqual([]);
});

test('user keeps a chosen conditional sub-tab even when it is hidden during cleanup', async ({ page }) => {
  // Given Basic and conditional current-symbol orders load slowly while the view starts on Basic.
  const conditionalOrders = ORDER_SETS.current.map((order) => ({
    ...order, id: 'conditional-' + order.id, kind: 'conditional',
  }));
  const scenario = createCancelScenario({
    orders: [...ORDER_SETS.both, ...conditionalOrders],
    ui: { accountTab: 'openOrders', openOrdersSubTab: 'basic', hideOtherSymbols: false },
    host: { orderRowsMountDelayMs: 400 },
  });
  await installScenarioClock(page);
  const { errors } = await openUserscriptScenario(page, scenario);

  // When the user selects Conditional during loading and only that tab becomes hidden.
  await selectConditionalBeforeBasicRowsMount(page);
  await page.addStyleTag({ content: '[data-open-orders-sub-tab="conditional"] { display: none !important; }' });
  await page.clock.resume();

  // Then the workflow stops and cleanup does not switch the user back to Basic.
  await expect(page.getByText('读取挂单时当前委托已离开基础单')).toBeVisible();
  await expect.poll(async () => {
    const { openOrdersSubTab, hideOtherSymbols } = await readFixtureState(page);
    return { openOrdersSubTab, hideOtherSymbols };
  }).toEqual({ openOrdersSubTab: 'conditional', hideOtherSymbols: false });
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type, value }) => type === 'open-orders-sub-tab' && value === 'basic')).toEqual([]);
  expect(state.orders).toEqual(scenario.orders);
  expect(errors).toEqual([]);
});
