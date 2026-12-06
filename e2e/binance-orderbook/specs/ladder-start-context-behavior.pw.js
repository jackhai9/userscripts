import { test, expect } from '../test.js';
import { CURRENT_SYMBOL, createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { openUserscriptScenario, readFixtureState } from '../helpers/userscript-page.js';
import { installScenarioClock, pauseScenarioClock } from '../helpers/scenario-clock.js';

const STATUS = '#jh-binance-ladder-status';
const ACCOUNT_LOCK = 'userscripts:usdt-account-operation:v1';

async function readSubmissions(page) {
  return (await readFixtureState(page)).events.filter(({ type }) => type === 'order-submitted');
}

/**
 * Web Locks grants the callback in a later task over browser IPC, so a click and the work it starts
 * are separated by real time the page can spend switching contracts. Hold the next account-lock grant
 * at the start of its callback to give that window a controlled length.
 */
async function holdNextAccountLockGrant(page) {
  await page.evaluate((lockName) => {
    const request = navigator.locks.request.bind(navigator.locks);
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const grant = { armed: true, granted: false, release };
    window.__HELD_ACCOUNT_LOCK_GRANT__ = grant;
    navigator.locks.request = (name, options, callback) => {
      if (name !== lockName || !grant.armed) return request(name, options, callback);
      grant.armed = false;
      return request(name, options, async (lock) => {
        grant.granted = true;
        await gate;
        return callback(lock);
      });
    };
  }, ACCOUNT_LOCK);
  return {
    granted: () => page.evaluate(() => window.__HELD_ACCOUNT_LOCK_GRANT__.granted),
    release: () => page.evaluate(() => window.__HELD_ACCOUNT_LOCK_GRANT__.release()),
  };
}

/** The refusal waits for the minimum ladder feedback on the page clock after the real-time grant. */
async function advanceUntilStatus(page, text) {
  await expect.poll(async () => {
    await page.clock.runFor(50);
    return page.locator(STATUS).textContent();
  }, { intervals: [16] }).toContain(text);
  await page.clock.runFor(1_000);
}

async function changeOrderbookPrecision(page, precision) {
  await page.locator('#futuresOrderbook .bn-select-trigger').click();
  await page.getByRole('option', { name: precision, exact: true }).click();
}

for (const change of [
  { name: 'symbol', refusal: '交易对已切换', currentSymbol: 'BTCUSDT' },
  { name: 'precision', refusal: '开始前价格精度已变化，已停止', currentSymbol: CURRENT_SYMBOL },
]) {
  test(`user places no ladder order when the ${change.name} changes before the account lock is granted`, async ({ page }) => {
    // Given an open-long ladder is clicked while its account-lock grant is still in flight.
    await installScenarioClock(page);
    const host = await openUserscriptScenario(page, createCancelScenario());
    await expect(page.locator('#jh-binance-close-qty-final')).not.toHaveText('最小量读取中');
    const grant = await holdNextAccountLockGrant(page);
    await pauseScenarioClock(page);
    await page.locator('[data-ladder-action="OPEN_LONG"]').click();
    await expect.poll(grant.granted).toBe(true);

    // When the native context changes before the granted ladder starts its work.
    if (change.name === 'symbol') {
      await page.evaluate(() => window.__BINANCE_FIXTURE__.switchSymbol('BTCUSDT'));
    } else {
      await changeOrderbookPrecision(page, '0.01');
    }
    await grant.release();
    await advanceUntilStatus(page, change.refusal);

    // Then the clicked ladder submits nothing in the changed context and ends with its refusal.
    expect(await readSubmissions(page)).toEqual([]);
    await expect(page.locator(STATUS)).toContainText(change.refusal);
    await expect(page.locator('[data-ladder-stop]')).toHaveCount(0);
    expect((await readFixtureState(page)).currentSymbol).toBe(change.currentSymbol);
    expect(host.errors).toEqual([]);
  });
}

test('user cannot start a ladder from a stale button after the precision becomes unrecognized', async ({ page }) => {
  // Given a ready open-long ladder button is still rendered.
  await installScenarioClock(page);
  const host = await openUserscriptScenario(page, createCancelScenario());
  await expect(page.locator('#jh-binance-close-qty-final')).not.toHaveText('最小量读取中');
  await pauseScenarioClock(page);

  // When the native precision disappears and the button is clicked before the panel re-renders.
  await page.evaluate(() => {
    document.querySelector('#futuresOrderbook .tick-content').remove();
    document.querySelector('[data-ladder-action="OPEN_LONG"]').click();
  });
  await page.clock.runFor(1_000);

  // Then the ladder refuses to start instead of planning under a profile the user never saw.
  await expect(page.locator(STATUS)).toContainText('尚未开始：未识别价格精度');
  await expect(page.locator('[data-ladder-stop]')).toHaveCount(0);
  expect(await readSubmissions(page)).toEqual([]);
  expect(host.errors).toEqual([]);
});

test('user places no continuous close order when the symbol changes before the account lock is granted', async ({ page }) => {
  // Given both contracts hold shorts and a continuous close-short is started without a visible chart (so no chart-save drain re-checks
  // the symbol) while its account-lock grant is still in flight.
  await installScenarioClock(page);
  const host = await openUserscriptScenario(page, createCancelScenario({
    positions: [
      { symbol: CURRENT_SYMBOL, side: 'SHORT', quantity: '100' },
      { symbol: 'BTCUSDT', side: 'SHORT', quantity: '1' },
    ],
    ui: { tradeMode: 'CLOSE' },
  }));
  await page.locator('.chart-widget-root').evaluate((chart) => { chart.style.display = 'none'; });
  await page.locator('[data-ladder-group="levels"][data-ladder-value="3"]').click();
  const grant = await holdNextAccountLockGrant(page);
  await pauseScenarioClock(page);
  await page.locator('[data-ladder-action="CLOSE_SHORT"]').click({ modifiers: ['Alt'] });
  await expect.poll(grant.granted).toBe(true);

  // When the page switches to another contract before the granted session starts its first round.
  await page.evaluate(() => window.__BINANCE_FIXTURE__.switchSymbol('BTCUSDT'));
  await grant.release();
  await advanceUntilStatus(page, '交易对已切换');

  // Then the session stops on the symbol change without trading either contract.
  expect(await readSubmissions(page)).toEqual([]);
  await expect(page.locator(STATUS)).toContainText('已停止');
  await expect(page.locator(STATUS)).toContainText('交易对已切换');
  await expect(page.locator('[data-ladder-stop]')).toHaveCount(0);
  expect(host.errors).toEqual([]);
});
