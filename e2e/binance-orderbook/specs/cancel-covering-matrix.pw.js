import { test, expect } from '../test.js';

import { CANCEL_COVERING_SCENARIOS } from '../scenarios/cancel-covering-matrix.js';
import {
  openUserscriptScenario,
  readFixtureState,
} from '../helpers/userscript-page.js';
import {
  assertResponsiveInteraction,
  assertStableGeometry,
  finishInteractionProbe,
  installInteractionProbe,
} from '../helpers/interaction-probe.js';

const CANCEL_BUTTON_SELECTOR = '[data-ladder-cancel-symbol="true"]';

function currentSymbolOrders(scenario) {
  return scenario.orders.filter((order) => order.symbol === scenario.currentSymbol);
}

function otherSymbolOrders(scenario) {
  return scenario.orders.filter((order) => order.symbol !== scenario.currentSymbol);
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

for (const entry of CANCEL_COVERING_SCENARIOS) {
  test(`user preserves scoped cancellation and restores UI for ${entry.id}`, async ({ page }) => {
    // Given the covering scenario declares positions, orders, initial UI, host timing, and a native dialog decision.
    const { scenario, vector } = entry;
    const hasCurrentOrders = currentSymbolOrders(scenario).length > 0;
    const { errors } = await openUserscriptScenario(page, scenario);
    await installInteractionProbe(page, CANCEL_BUTTON_SELECTOR);

    // When the user requests cancellation and makes the declared native decision if current orders exist.
    await page.getByRole('button', { name: '撤单' }).click();
    if (!hasCurrentOrders) {
      await expect(page.getByRole('button', { name: '无可撤单' })).toBeVisible();
    } else {
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect.poll(async () => (await readFixtureState(page)).showOrders).toBe(
        scenario.ui.showOrders,
      );
      await page.getByRole('button', {
        name: vector.dialogOutcome === 'confirm' ? '确认' : '取消',
      }).click();
      await expect(page.getByText(
        vector.dialogOutcome === 'confirm'
          ? '撤单已完成'
          : '撤单已取消',
      )).toBeVisible();
    }

    // Then orders, restored UI, chart saves, geometry, and real-time responsiveness satisfy the scenario invariants.
    await expectRestoredState(page, scenario);
    const probe = await finishInteractionProbe(page);
    assertResponsiveInteraction(expect, probe);
    assertStableGeometry(expect, probe.baseline, probe.current);

    const state = await readFixtureState(page);
    const expectedOrders = hasCurrentOrders && vector.dialogOutcome === 'confirm'
      ? otherSymbolOrders(scenario)
      : scenario.orders;
    expect(state.orders).toEqual(expectedOrders);
    expect(state.events.filter((event) => event.type === 'dialog-opened')).toHaveLength(
      hasCurrentOrders ? 1 : 0,
    );
    expect(state.events.filter((event) => event.type === 'cancel-requested')).toHaveLength(
      hasCurrentOrders && vector.dialogOutcome === 'confirm' ? 1 : 0,
    );
    const currentOrderCount = currentSymbolOrders(scenario).length;
    const expectsChartRemovalSave = hasCurrentOrders
      && scenario.ui.showOrders
      && vector.dialogOutcome === 'confirm';
    const expectedChartSaveRequestCount = expectsChartRemovalSave ? currentOrderCount : 0;
    expect(state.events.filter((event) => event.type === 'chart-orders-checked')).toHaveLength(0);
    expect(state.events.filter((event) => event.type === 'chart-save-requested')).toHaveLength(
      expectedChartSaveRequestCount,
    );
    expect(state.events.filter((event) => event.type === 'chart-saved')).toHaveLength(
      expectedChartSaveRequestCount,
    );
    expect(state.events.filter((event) => event.type === 'chart-serialized')).toHaveLength(expectsChartRemovalSave ? 1 : 0);
    expect(state.events.filter((event) => event.type === 'chart-saved').map(({ requestId }) => requestId))
      .toEqual(state.events.filter((event) => event.type === 'chart-save-requested').map(({ requestId }) => requestId));
    expect(errors).toEqual([]);
  });
}
