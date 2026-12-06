import { test, expect } from '../test.js';
import { OTHER_SYMBOL, ORDER_SETS, createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { openUserscriptScenario, readFixtureState } from '../helpers/userscript-page.js';
import { installScenarioClock, pauseScenarioClock } from '../helpers/scenario-clock.js';
import { holdNextAccountLockGrant } from '../helpers/account-lock-grant.js';

const STATUS = '#jh-binance-ladder-status';

/** The refusal is written when the granted callback runs, outside the page clock. */
async function advanceUntilStatus(page, text) {
  await expect.poll(async () => {
    await page.clock.runFor(50);
    return page.locator(STATUS).textContent();
  }, { intervals: [16] }).toContain(text);
  await page.clock.runFor(1_000);
}

test('user starts no cancellation flow when the symbol changes before the account lock is granted', async ({ page }) => {
  // Given both contracts have open orders and the current-symbol cancel is clicked while its lock grant is in flight.
  await installScenarioClock(page);
  const host = await openUserscriptScenario(page, createCancelScenario({ orders: ORDER_SETS.both }));
  const before = await readFixtureState(page);
  const grant = await holdNextAccountLockGrant(page);
  await pauseScenarioClock(page);
  await page.locator('[data-ladder-cancel-symbol="true"]').click();
  await expect.poll(grant.granted).toBe(true);

  // When the page switches to the other contract before the granted cancellation starts.
  await page.evaluate(symbol => window.__BINANCE_FIXTURE__.switchSymbol(symbol), OTHER_SYMBOL);
  await grant.release();
  await advanceUntilStatus(page, '撤单未执行：交易对已变化');

  // Then the other contract's orders and the account widget are left exactly as they were.
  const state = await readFixtureState(page);
  await expect(page.locator(STATUS)).toHaveText('撤单未执行：交易对已变化，点击时 HYPE，当前 BTC');
  expect(state.events.filter(({ type }) => /dialog-opened|cancel-requested|hide-other-symbols|account-tab|open-orders-sub-tab/.test(type)))
    .toEqual([]);
  expect(state.orders).toEqual(before.orders);
  expect(state.accountTab).toBe(before.accountTab);
  expect(state.hideOtherSymbols).toBe(before.hideOtherSymbols);
  expect(state.currentSymbol).toBe(OTHER_SYMBOL);
  expect(host.errors).toEqual([]);
});

test('user keeps the other contract form untouched when the symbol changes before a single order is granted', async ({ page }) => {
  // Given a single open-long order is clicked while its account-lock grant is in flight.
  await installScenarioClock(page);
  const host = await openUserscriptScenario(page, createCancelScenario());
  await expect(page.locator('#jh-binance-close-qty-final')).not.toHaveText('最小量读取中');
  const grant = await holdNextAccountLockGrant(page);
  await pauseScenarioClock(page);
  await page.locator('#futuresOrderbook .bid-light').first().click();
  await expect.poll(grant.granted).toBe(true);

  // When the page switches to the other contract before the granted order starts.
  await page.evaluate(symbol => window.__BINANCE_FIXTURE__.switchSymbol(symbol), OTHER_SYMBOL);
  const form = { price: await page.locator('#limitPrice-open').inputValue(), quantity: await page.locator('#unitAmount-open').inputValue() };
  const writesBefore = (await readFixtureState(page)).events.filter(({ type }) => type === 'trade-input-written').length;
  await grant.release();
  await advanceUntilStatus(page, '交易对已变化，点击时 HYPE，当前 BTC');

  // Then nothing is submitted and the other contract's form is never written.
  const events = (await readFixtureState(page)).events;
  expect(events.filter(({ type }) => type === 'order-submitted')).toEqual([]);
  expect(events.filter(({ type }) => type === 'trade-input-written')).toHaveLength(writesBefore);
  await expect(page.locator('#limitPrice-open')).toHaveValue(form.price);
  await expect(page.locator('#unitAmount-open')).toHaveValue(form.quantity);
  expect((await readFixtureState(page)).currentSymbol).toBe(OTHER_SYMBOL);
  expect(host.errors).toEqual([]);
});
