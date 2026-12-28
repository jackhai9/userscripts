import { test, expect } from '../test.js';
import { CURRENT_SYMBOL, OTHER_SYMBOL, ORDER_SETS, POSITION_SETS, createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { openUserscriptScenario, readFixtureState } from '../helpers/userscript-page.js';
import { installScenarioClock } from '../helpers/scenario-clock.js';

const CANCEL = '[data-ladder-cancel-symbol="true"]';
const STATUS = '#jh-binance-ladder-status';
const COUNTED = { cancelQuestion: 'counted', dialogRevealDelayMs: 90 };

async function openCancel(page, host) {
  const loaded = await openUserscriptScenario(page, createCancelScenario({
    orders: ORDER_SETS.both, positions: POSITION_SETS.current, host,
  }));
  const requests = async () => (await readFixtureState(page)).events.filter(({ type }) => type === 'cancel-requested');
  return { ...loaded, requests };
}

test('user cancels the current contract with one click and keeps the other contract orders', async ({ page }) => {
  // Given both contracts have orders and Binance names the contract in a dialog that it reveals late.
  const host = await openCancel(page, COUNTED);

  // When the user clicks cancel once.
  await page.locator(CANCEL).click();

  // Then one native cancellation covers exactly the current contract.
  await expect(page.locator(STATUS)).toHaveText('撤单已完成');
  expect((await host.requests()).map(({ symbol }) => symbol)).toEqual([CURRENT_SYMBOL]);
  expect((await readFixtureState(page)).orders.map(({ symbol }) => symbol)).toEqual([OTHER_SYMBOL]);
  expect(host.errors).toEqual([]);
});

for (const [reason, hostOptions, click] of [
  ['the question does not name the contract', { cancelQuestion: 'static' }, (button) => button.click()],
  ['the click did not come from the user', COUNTED, (button) => button.evaluate((element) => element.click())],
]) {
  test(`user confirms the cancellation by hand when ${reason}`, async ({ page }) => {
    // Given the current contract has an order.
    await installScenarioClock(page);
    const host = await openCancel(page, hostOptions);

    // When the cancel button is activated and the dialog stays open for a second.
    await click(page.locator(CANCEL));
    await expect(page.locator(STATUS)).toHaveText('撤单确认弹窗已打开');
    await page.clock.runFor(1000);

    // Then nothing is cancelled until the user confirms.
    expect(await host.requests()).toEqual([]);
    await page.locator('[data-dialog-action="confirm"]').click();
    await expect(page.locator(STATUS)).toHaveText('撤单已完成');
    expect(await host.requests()).toHaveLength(1);
    expect(host.errors).toEqual([]);
  });
}

test('user sees the dialog waiting until its confirm button becomes active', async ({ page }) => {
  // Given Binance keeps the confirm button inactive for three seconds.
  await installScenarioClock(page);
  const host = await openCancel(page, { cancelQuestion: 'counted', confirmEnableDelayMs: 3000 });

  // When the user clicks cancel once.
  await page.locator(CANCEL).click();

  // Then the panel does not claim to be cancelling yet.
  await expect(page.locator(STATUS)).toHaveText('撤单确认弹窗已打开');
  expect(await host.requests()).toEqual([]);

  // When the button becomes active.
  await page.clock.runFor(3000);

  // Then the orders are cancelled without another click.
  await expect(page.locator(STATUS)).toHaveText('撤单已完成');
  expect(await host.requests()).toHaveLength(1);
  expect(host.errors).toEqual([]);
});

test('user cancels once when Binance reveals the contract dialog after 2.2 seconds', async ({ page }) => {
  // Given Binance reveals the current-symbol confirmation only after 2.2 seconds.
  const host = await openCancel(page, { cancelQuestion: 'counted', dialogRevealDelayMs: 2200 });

  // When the user clicks the panel cancel button once.
  await page.locator(CANCEL).click();

  // Then the delayed dialog is still auto-confirmed, while another symbol remains untouched.
  await expect(page.locator(STATUS)).toHaveText('撤单已完成', { timeout: 5000 });
  expect((await host.requests()).map(({ symbol }) => symbol)).toEqual([CURRENT_SYMBOL]);
  expect((await readFixtureState(page)).orders.map(({ symbol }) => symbol)).toEqual([OTHER_SYMBOL]);
  expect(host.errors).toEqual([]);
});

test('user who still clicks where the confirm button was does not place an order', async ({ page }) => {
  // Given a cancellation that was confirmed automatically and has just completed.
  await installScenarioClock(page);
  const host = await openCancel(page, { cancelQuestion: 'counted' });
  await expect(page.locator('#jh-binance-close-qty-final')).not.toHaveText('最小量读取中');
  await page.evaluate(() => {
    window.__FROZEN_NOW__ = null;
    const now = performance.now.bind(performance);
    performance.now = () => window.__FROZEN_NOW__ ?? now();
    document.addEventListener('click', (event) => {
      if (event.target.closest('[data-dialog-action="confirm"]')) window.__FROZEN_NOW__ = now();
    }, true);
  });
  await page.locator(CANCEL).click();
  await expect(page.locator(STATUS)).toHaveText('撤单已完成');

  // When the habitual second click lands on an orderbook price within the guard.
  await page.locator('#futuresOrderbook .bid-light.emit-price').first().click();

  // Then no order is sent and the panel says why.
  await expect(page.locator(STATUS)).toHaveText('单击下单未执行：确认弹窗刚自动关闭');
  expect((await readFixtureState(page)).events.filter(({ type }) => type === 'order-submitted')).toEqual([]);

  // When the guard has passed.
  await page.evaluate(() => { window.__FROZEN_NOW__ += 1001; });
  await page.locator('#futuresOrderbook .bid-light.emit-price').first().click();

  // Then a price click places an order again.
  await expect.poll(async () => (await readFixtureState(page)).events.filter(({ type }) => type === 'order-submitted').length).toBe(1);
  expect(host.errors).toEqual([]);
});
