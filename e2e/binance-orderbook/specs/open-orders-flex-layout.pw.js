import { test, expect } from '../test.js';

import {
  CURRENT_SYMBOL, ORDER_SETS, OTHER_SYMBOL, POSITION_SETS, createCancelScenario,
} from '../scenarios/cancel-current-symbol.js';
import { installScenarioClock, pauseScenarioClock } from '../helpers/scenario-clock.js';
import { openUserscriptScenario, readFixtureState } from '../helpers/userscript-page.js';

const ALERT = '#jh-binance-dependency-alert';

/** Binance's FlexLayout bottom panel, with its default "All" sub-tab and the filter off. */
function flexScenario(overrides = {}) {
  return createCancelScenario({
    ...overrides,
    host: { accountLayout: 'flex', ...overrides.host },
    ui: { accountTab: 'positions', openOrdersSubTab: 'all', hideOtherSymbols: false, ...overrides.ui },
  });
}

function otherSymbolOrders(scenario) {
  return scenario.orders.filter((order) => order.symbol !== scenario.currentSymbol);
}

async function expectRestoredState(page, scenario) {
  await expect.poll(async () => {
    const state = await readFixtureState(page);
    return { accountTab: state.accountTab, openOrdersSubTab: state.openOrdersSubTab, hideOtherSymbols: state.hideOtherSymbols };
  }).toEqual({
    accountTab: scenario.ui.accountTab,
    openOrdersSubTab: scenario.ui.openOrdersSubTab,
    hideOtherSymbols: scenario.ui.hideOtherSymbols,
  });
}

/** Open Orders panel lines of the dependency alert; the fixture can raise unrelated areas. */
async function readAccountOrdersAlertLines(page) {
  const title = await page.locator(ALERT).getAttribute('title');
  return (title ?? '').split('\n').filter((line) => line.startsWith('当前委托面板失效'));
}

test('user gets no-order feedback in the FlexLayout panel while another symbol keeps its orders', async ({ page }) => {
  // Given the FlexLayout bottom panel where only another symbol has orders
  const scenario = flexScenario({ positions: POSITION_SETS.other, orders: ORDER_SETS.other });
  const { errors } = await openUserscriptScenario(page, scenario);

  // When the user requests current-symbol cancellation
  await page.getByRole('button', { name: '撤单', exact: true }).click();

  // Then the panel reports no current orders, keeps every other-symbol order, and restores the view
  await expect(page.getByRole('button', { name: '无可撤单' })).toBeVisible();
  const state = await readFixtureState(page);
  expect(state.dialogOpen).toBe(false);
  expect(state.orders).toEqual(otherSymbolOrders(scenario));
  await expectRestoredState(page, scenario);
  expect(errors).toEqual([]);
});

test('user dismisses FlexLayout cancellation and gets every order, tab, filter and the All sub-tab back', async ({ page }) => {
  // Given the FlexLayout bottom panel with orders on both symbols
  const scenario = flexScenario({ positions: POSITION_SETS.both, orders: ORDER_SETS.both });
  const { errors } = await openUserscriptScenario(page, scenario);

  // When the user opens the native confirmation through the script and chooses Cancel
  await page.getByRole('button', { name: '撤单', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const during = await readFixtureState(page);
  await page.getByRole('button', { name: '取消' }).click();

  // Then the script filtered to the current symbol on Basic before asking, and restores everything afterwards
  expect({ accountTab: during.accountTab, openOrdersSubTab: during.openOrdersSubTab, hideOtherSymbols: during.hideOtherSymbols })
    .toEqual({ accountTab: 'openOrders', openOrdersSubTab: 'basic', hideOtherSymbols: true });
  await expect(page.getByText('撤单已取消')).toBeVisible();
  const state = await readFixtureState(page);
  expect(state.orders).toEqual(ORDER_SETS.both);
  await expectRestoredState(page, scenario);
  await expect(page.locator(ALERT)).toBeHidden();
  expect(errors).toEqual([]);
});

test('user confirms FlexLayout cancellation and only current-symbol Basic orders are cancelled', async ({ page }) => {
  // Given the FlexLayout bottom panel with orders on both symbols
  const scenario = flexScenario({ positions: POSITION_SETS.both, orders: ORDER_SETS.both });
  const { errors } = await openUserscriptScenario(page, scenario);

  // When the user requests and confirms current-symbol cancellation
  await page.getByRole('button', { name: '撤单', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: '确认' }).click();

  // Then one native request removes only the current-symbol order and the view is restored
  await expect(page.getByText('撤单已完成')).toBeVisible();
  const state = await readFixtureState(page);
  expect(state.orders).toEqual(otherSymbolOrders(scenario));
  expect(state.events.filter((event) => event.type === 'cancel-requested')).toHaveLength(1);
  await expectRestoredState(page, scenario);
  expect(errors).toEqual([]);
});

test('user is alerted once when the bottom Open Orders tab stays missing for a visible minute', async ({ page }) => {
  // Given the FlexLayout page on a paused virtual clock
  await installScenarioClock(page);
  const { errors } = await openUserscriptScenario(page, flexScenario());
  await pauseScenarioClock(page);
  await page.clock.runFor(5_000);
  expect(await readAccountOrdersAlertLines(page)).toEqual([]);

  // When the account tabs disappear and route syncs keep missing them for over a minute
  await page.evaluate(() => document.querySelectorAll('#account-widget [role="tab"]').forEach((tab) => tab.remove()));
  await page.clock.runFor(55_000);
  const beforeMinute = await readAccountOrdersAlertLines(page);
  await page.clock.runFor(15_000);

  // Then nothing is reported within the grace period, and the Open Orders panel break is reported once after it
  expect(beforeMinute).toEqual([]);
  await expect(page.locator(ALERT)).toBeVisible();
  expect(await readAccountOrdersAlertLines(page)).toEqual([
    '当前委托面板失效（底部当前委托标签结构）：阶梯下单前的挂单读取、撤单、挂单数量和自动账户再平衡都无法使用；请确认底部「当前委托」标签仍在页面布局中。细节：no unique bottom Open Orders tab for 60 s (0 labelled tabs)',
  ]);
  expect(errors).toEqual([]);
});

test('user sees no Open Orders panel alert while the FlexLayout tabs stay resolvable', async ({ page }) => {
  // Given the FlexLayout page on a paused virtual clock
  await installScenarioClock(page);
  const { errors } = await openUserscriptScenario(page, flexScenario());
  await pauseScenarioClock(page);

  // When route syncs run for more than a minute with the tabs in place
  await page.clock.runFor(70_000);

  // Then no Open Orders panel break is reported
  expect(await readAccountOrdersAlertLines(page)).toEqual([]);
  expect(errors).toEqual([]);
});

const LADDER_DIRECTIONS = [
  { action: 'CLOSE_LONG', label: '平多', opposite: '平空', mode: 'CLOSE', side: 'LONG' },
  { action: 'OPEN_LONG', label: '开多', opposite: '开空', mode: 'OPEN', side: 'LONG' },
];

/** Matching, opposite, other-symbol and conditional rows, as in the grid-layout replacement scenarios. */
function replacementOrders(direction) {
  const order = (id, side, extra = {}) => ({ id, symbol: CURRENT_SYMBOL, kind: 'basic', side, price: '82', quantity: '0.2', ...extra });
  return [
    order('target-1', direction.label, { price: '83' }),
    order('target-2', direction.label, { price: '84' }),
    order('same-direction-extra', direction.label, { price: '85' }),
    order('opposite-direction', direction.opposite),
    order('other-symbol', direction.label, { symbol: OTHER_SYMBOL }),
    order('conditional-current', direction.label, { kind: 'conditional' }),
  ].map((item, index) => ({ ...item, orderId: 1001 + index, clientOrderId: item.id + '-client' }));
}

for (const direction of LADDER_DIRECTIONS) {
  test(`user replaces only the required current-symbol Basic ${direction.label} rows in the FlexLayout panel`, async ({ page }) => {
    // Given the FlexLayout panel with matching, opposite, other-symbol and conditional rows behind another tab
    const scenario = flexScenario({
      positions: [{ symbol: CURRENT_SYMBOL, side: direction.side, quantity: '100' }],
      orders: replacementOrders(direction),
      ui: { tradeMode: direction.mode, accountTab: 'history', openableQuantity: direction.mode === 'OPEN' ? '0.04' : '10' },
      host: {
        openableQuantityAfterRowCancel: ['0.2', '10'],
        submitApiResponses: [
          ...(direction.mode === 'CLOSE' ? [{ outcome: 'rejected', delivery: 'immediate', code: '90802022', message: 'Reduce only order rejected' }] : []),
          ...Array.from({ length: 5 }, () => ({ outcome: 'success', delivery: 'immediate' })),
        ],
      },
    });
    const { errors } = await openUserscriptScenario(page, scenario, { replacementStream: true });
    const status = page.locator('#jh-binance-ladder-status');

    // When the ladder needs room and runs the replacement workflow
    await page.locator('[data-ladder-action="' + direction.action + '"]').click();

    // Then only the two needed rows are cancelled, the ladder completes, and the FlexLayout view is restored
    await expect(status).toContainText('已完成', { timeout: 12000 });
    await expect(status).toContainText('已挂 5/5');
    await expect(status).toContainText('已撤 2');
    const state = await readFixtureState(page);
    expect(state.events.filter(({ type }) => type === 'row-cancel-cleared').map(({ orderId }) => orderId))
      .toEqual(['target-1', 'target-2']);
    expect(state.orders).toEqual(scenario.orders.slice(2));
    expect({ accountTab: state.accountTab, openOrdersSubTab: state.openOrdersSubTab, hideOtherSymbols: state.hideOtherSymbols })
      .toEqual({ accountTab: 'history', openOrdersSubTab: 'all', hideOtherSymbols: false });
    expect(state.events.filter(({ type }) => type === 'cancel-requested' || type === 'dialog-opened')).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('user frees only the excess from the farthest close-long order before a close ladder in the FlexLayout panel', async ({ page }) => {
  // Given same-direction close-long orders at 83, 84 and 85 reserve 99.9 of a 100 long position in the FlexLayout panel
  const direction = LADDER_DIRECTIONS.find(({ action }) => action === 'CLOSE_LONG');
  const orders = replacementOrders(direction).map((order, index) => (index < 3 ? { ...order, quantity: '33.3' } : order));
  const scenario = flexScenario({
    positions: [{ symbol: CURRENT_SYMBOL, side: 'LONG', quantity: '100' }],
    orders,
    ui: { tradeMode: 'CLOSE', accountTab: 'history', openableQuantity: '10' },
    host: { submitApiResponses: Array.from({ length: 5 }, () => ({ outcome: 'success', delivery: 'immediate' })) },
  });
  const { errors } = await openUserscriptScenario(page, scenario, { replacementStream: true });
  const status = page.locator('#jh-binance-ladder-status');

  // When the user starts a close-long ladder whose total no longer fits beside those orders
  await page.locator('[data-ladder-action="CLOSE_LONG"]').click();
  await expect(status).toContainText('已完成', { timeout: 12000 });

  // Then the complete list is read, only the farthest order is cancelled before the first maker, and the view is restored
  const state = await readFixtureState(page);
  const types = state.events.map(({ type }) => type);
  expect(types.lastIndexOf('row-cancel-cleared')).toBeLessThan(types.indexOf('order-submitted'));
  expect(state.events.filter(({ type }) => type === 'row-cancel-cleared').map(({ orderId }) => orderId)).toEqual(['same-direction-extra']);
  expect(state.events.filter(({ type }) => type === 'order-submitted')).toHaveLength(5);
  await expect(status).toContainText('已挂 5/5');
  expect({ accountTab: state.accountTab, openOrdersSubTab: state.openOrdersSubTab, hideOtherSymbols: state.hideOtherSymbols })
    .toEqual({ accountTab: 'history', openOrdersSubTab: 'all', hideOtherSymbols: false });
  expect(state.events.filter(({ type }) => type === 'cancel-requested' || type === 'dialog-opened')).toEqual([]);
  expect(errors).toEqual([]);
});
