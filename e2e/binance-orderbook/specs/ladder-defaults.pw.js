import { test, expect } from '../test.js';
import { CURRENT_SYMBOL, OTHER_SYMBOL, createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { openUserscriptScenario, readFixtureState } from '../helpers/userscript-page.js';
import { installScenarioClock } from '../helpers/scenario-clock.js';

const LONG = { symbol: CURRENT_SYMBOL, side: 'LONG', quantity: '100' };
const SHORT = { symbol: CURRENT_SYMBOL, side: 'SHORT', quantity: '50' };
const OTHER = { symbol: OTHER_SYMBOL, side: 'LONG', quantity: '1' };
const OPEN_DEFAULTS = { taker: '20', percent: '2', levels: '5', step: '7', precision: '0.01' };
const DEFAULTS = { taker: '50', percent: '0.3', levels: '5', step: '7', precision: '0.01' };
const CHANGED = { taker: '80', percent: '30', levels: '9', step: '1', precision: '1' };
const POSITION_PATH = '/bapi/futures/v6/private/future/user-data/user-position';

async function openClose(page, positions, host = {}, ui = {}) {
  const scenario = createCancelScenario({
    positions, orders: [], ui: { tradeMode: 'CLOSE', ...ui }, host: { savedLadderOptions: false, ...host },
  });
  const opened = await openUserscriptScenario(page, scenario);
  return { ...opened, scenario };
}

async function expectSelected(page, expected) {
  for (const [group, value] of Object.entries(expected)) {
    const selector = group === 'precision'
      ? `[data-orderbook-precision-value="${value}"]`
      : `[data-ladder-group="${group}"][data-ladder-value="${value}"]`;
    // The ratio, count and gap buttons mark their selection only with the highlight border.
    await expect(page.locator(selector)).toHaveAttribute('style', /border-color:var\(--color-PrimaryYellow\)/);
  }
}

async function choose(page, values) {
  // The other options are stored per precision, so precision is chosen first.
  await page.locator(`[data-orderbook-precision-value="${values.precision}"]`).click();
  await expectSelected(page, { precision: values.precision });
  for (const group of ['taker', 'percent', 'levels', 'step']) {
    await page.locator(`[data-ladder-group="${group}"][data-ladder-value="${values[group]}"]`).click();
  }
  await expectSelected(page, values);
}

/** Publishes positions the way Binance does: the account API and the native counter agree. */
async function publishPositions(page, scenario, positions) {
  scenario.positions = positions;
  const checked = page.waitForResponse(response => response.url().includes(POSITION_PATH));
  await page.evaluate(value => window.__BINANCE_FIXTURE__.setPositions(value), positions);
  await checked;
}

async function expectNoTrading(page) {
  expect((await readFixtureState(page)).events
    .filter(({ type }) => /order-submitted|cancel-requested/.test(type))).toEqual([]);
}

test('user starts closing a contract without saved options on the close defaults', async ({ page }) => {
  // Given a position on a contract whose close options were never changed.
  const positions = [LONG];

  // When the user opens the close tab.
  const { errors } = await openClose(page, positions);

  // Then every close option shows its default, including the second native precision.
  await expectSelected(page, DEFAULTS);
  await expectNoTrading(page);
  expect(errors).toEqual([]);
});

test('user starts with the recommended precision when no precision was saved', async ({ page }) => {
  // Given the current contract has no saved precision and its stored samples recommend the third native option.
  const scenario = createCancelScenario({
    ui: { tradeMode: 'OPEN', orderbookPrecision: '0.01' },
    host: { savedLadderOptions: false, precisionSamples: ['0.1', '0.1', '0.1', '0.1', '0.1'] },
  });
  const { errors } = await openUserscriptScenario(page, scenario);

  // When the user opens the close mode after the native precision options finish loading.
  await page.locator('[data-trade-mode="CLOSE"]').click();
  // Then the recommended third option is selected instead of the second option.
  await expectSelected(page, { precision: '0.1' });
  await expect(page.locator('#futuresOrderbook .tick-content')).toHaveText('0.1');
  expect((await readFixtureState(page)).events.filter((event) => event.type === 'precision-selected'))
    .toEqual([expect.objectContaining({ value: '0.1' })]);
  expect(errors).toEqual([]);
});

test('user keeps a saved precision when the samples recommend another precision', async ({ page }) => {
  // Given the close mode has a saved precision that differs from the symbol recommendation.
  const scenario = createCancelScenario({
    ui: { tradeMode: 'OPEN', orderbookPrecision: '0.01' },
    host: { savedLadderOptions: true, precisionSamples: ['0.1', '0.1', '0.1', '0.1', '0.1'] },
  });
  const { errors } = await openUserscriptScenario(page, scenario);

  // When the user opens the close mode after the native precision options finish loading.
  await page.locator('[data-trade-mode="CLOSE"]').click();
  // Then the saved mode precision remains selected.
  await expectSelected(page, { precision: '0.01' });
  await expect(page.locator('#futuresOrderbook .tick-content')).toHaveText('0.01');
  expect((await readFixtureState(page)).events.filter((event) => event.type === 'precision-selected'))
    .toEqual([]);
  expect(errors).toEqual([]);
});

test('user falls back to the second shortcut when the recommendation is outside the visible shortcuts', async ({ page }) => {
  // Given Binance offers the recommendation as a native option beyond the four visible shortcuts.
  const scenario = createCancelScenario({
    ui: { tradeMode: 'OPEN', orderbookPrecision: '0.1' },
    host: {
      savedLadderOptions: false,
      precisionOptions: ['0.001', '0.01', '0.1', '1', '100'],
      precisionSamples: ['100', '100', '100', '100', '100'],
    },
  });
  const { errors } = await openUserscriptScenario(page, scenario);

  // When the user opens the close mode after the native precision options finish loading.
  await page.locator('[data-trade-mode="CLOSE"]').click();
  // Then the second visible shortcut precision is selected because the recommendation has no shortcut.
  await expectSelected(page, { precision: '0.01' });
  await expect(page.locator('#futuresOrderbook .tick-content')).toHaveText('0.01');
  expect(errors).toEqual([]);
});

test('user gets the close defaults back once the contract has no position left', async ({ page }) => {
  // Given both directions are held and the user enlarged every close option.
  const { errors, scenario } = await openClose(page, [LONG, SHORT]);
  await expectSelected(page, DEFAULTS);
  await choose(page, CHANGED);

  // When only one direction closes.
  await publishPositions(page, scenario, [SHORT]);

  // Then the choices stay, because the contract still has a position.
  await expectSelected(page, CHANGED);

  // When the last position closes.
  await publishPositions(page, scenario, []);

  // Then every close option returns to its default without any trading action.
  await expectSelected(page, DEFAULTS);

  // When the user changes options while flat and another contract's position opens and closes.
  await choose(page, CHANGED);
  await publishPositions(page, scenario, [OTHER]);
  await publishPositions(page, scenario, []);

  // Then the flat contract keeps them: one closed position restores the defaults once.
  await expectSelected(page, CHANGED);
  await expectNoTrading(page);
  expect(errors).toEqual([]);
});

test('user gets the close defaults back after the position closed while the page was away', async ({ page }) => {
  // Given changed close options on a held contract.
  const { errors, scenario } = await openClose(page, [LONG]);
  await expectSelected(page, DEFAULTS);
  await choose(page, CHANGED);

  // When the position closes elsewhere and the page is loaded again.
  scenario.positions = [];
  await page.reload();

  // Then the returning page restores the defaults.
  await expectSelected(page, DEFAULTS);
  expect(errors).toEqual([]);
});

test('user gets both tabs back on their defaults when the position closes in the open tab', async ({ page }) => {
  // Given a held contract with changed options in both tabs.
  const { errors, scenario } = await openClose(page, [LONG]);
  await expectSelected(page, DEFAULTS);
  await choose(page, CHANGED);
  await page.locator('[data-trade-mode="OPEN"]').click();
  await expectSelected(page, OPEN_DEFAULTS);
  await choose(page, { taker: '80', percent: '70', levels: '3', step: '2', precision: '0.1' });

  // When the position closes while the open tab is active.
  await publishPositions(page, scenario, []);

  // Then each tab shows its own defaults.
  await expectSelected(page, OPEN_DEFAULTS);
  await page.locator('[data-trade-mode="CLOSE"]').click();
  await expectSelected(page, DEFAULTS);
  await expectNoTrading(page);
  expect(errors).toEqual([]);
});

test('user finishes an open ladder on its chosen options when the old position is confirmed closed meanwhile', async ({ page }) => {
  // Given changed open options on a held contract and an open ladder waiting for its first response.
  const submitApiResponses = [{ outcome: 'success', delivery: 'manual' },
    ...Array.from({ length: 2 }, () => ({ outcome: 'success', delivery: 'immediate' }))];
  const host = await openClose(page, [LONG], { submitApiResponses }, { tradeMode: 'OPEN', openableQuantity: '100' });
  await expectSelected(page, OPEN_DEFAULTS);
  const chosen = { taker: '0', percent: '10', levels: '3', step: '2', precision: '0.1' };
  await choose(page, chosen);
  await page.locator('[data-ladder-action="OPEN_LONG"]').click();
  await expect.poll(() => host.pendingSubmitSequences()).toEqual([1]);

  // When the old position is confirmed closed before the ladder finishes.
  await publishPositions(page, host.scenario, []);
  await expectSelected(page, chosen);
  await host.releaseSubmitResponse(1);

  // Then all three orders are placed first, and only then the defaults return.
  await expect.poll(async () => (await readFixtureState(page)).events
    .filter(({ type }) => type === 'order-submitted').length, { timeout: 15_000 }).toBe(3);
  await expectSelected(page, OPEN_DEFAULTS);
  expect(host.errors).toEqual([]);
});

test('user gets the close defaults back for a contract opened from another contract in close mode', async ({ page }) => {
  // Given the close tab is open on a flat contract while another contract has a position and saved choices.
  const { errors, scenario } = await openClose(page, []);
  await expectSelected(page, DEFAULTS);
  scenario.positions = [OTHER];
  await page.evaluate(value => window.__BINANCE_FIXTURE__.setPositions(value), [OTHER]);
  const checked = page.waitForResponse(response => response.url().includes(POSITION_PATH));
  await page.evaluate(symbol => window.__BINANCE_FIXTURE__.replacePrecisionControl({
    scope: 'root', symbol, options: ['0.001', '0.01', '0.1', '1'], value: '0.1',
  }), OTHER_SYMBOL);
  await checked;
  await expectSelected(page, DEFAULTS);
  await choose(page, CHANGED);

  // When that position closes.
  await publishPositions(page, scenario, []);

  // Then the contract returns to the close defaults.
  await expectSelected(page, DEFAULTS);
  await expectNoTrading(page);
  expect(errors).toEqual([]);
});

test('user keeps the open options chosen while a finished position waits for the running ladder', async ({ page }) => {
  // Given changed options in both tabs and an open ladder running while the old position is confirmed closed.
  const submitApiResponses = [{ outcome: 'success', delivery: 'manual' },
    ...Array.from({ length: 2 }, () => ({ outcome: 'success', delivery: 'immediate' }))];
  const host = await openClose(page, [LONG], { submitApiResponses }, { openableQuantity: '100' });
  await expectSelected(page, DEFAULTS);
  await choose(page, CHANGED);
  await page.locator('[data-trade-mode="OPEN"]').click();
  await expectSelected(page, OPEN_DEFAULTS);
  const chosen = { taker: '20', percent: '10', levels: '3', step: '2', precision: '0.1' };
  await choose(page, chosen);
  await page.locator('[data-ladder-action="OPEN_LONG"]').click();
  await expect.poll(() => host.pendingSubmitSequences()).toEqual([1]);
  await publishPositions(page, host.scenario, []);

  // When the user turns taker off for the next round before this one finishes.
  await page.locator('[data-ladder-group="taker"][data-ladder-value="0"]').click();
  const rechecked = page.waitForResponse(response => response.url().includes(POSITION_PATH));
  await host.releaseSubmitResponse(1);
  await rechecked;

  // Then the open tab keeps every choice, and only the untouched close tab returns to its defaults.
  await page.locator('[data-trade-mode="CLOSE"]').click();
  await expectSelected(page, DEFAULTS);
  await page.locator('[data-trade-mode="OPEN"]').click();
  await expectSelected(page, { ...chosen, taker: '0' });
  expect(host.errors).toEqual([]);
});

for (const problem of ['fails', 'still reports the closed position']) {
  test(`user gets the close defaults back when the first position read ${problem}`, async ({ page }) => {
    // Given changed close options on a held contract.
    await installScenarioClock(page);
    const { errors, scenario } = await openClose(page, [LONG]);
    await expectSelected(page, DEFAULTS);
    await choose(page, CHANGED);
    let reads = 0;
    await page.route('**' + POSITION_PATH, async route => {
      reads += 1;
      if (reads > 1) return route.fallback();
      if (problem === 'fails') return route.abort();
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        success: true, data: [{ symbol: CURRENT_SYMBOL, positionSide: 'LONG', positionAmount: '100' }],
      }) });
    });

    // When the position closes but that read is unusable, and the retry delay passes.
    scenario.positions = [];
    await page.evaluate(() => window.__BINANCE_FIXTURE__.setPositions([]));
    await expect.poll(() => reads).toBe(1);
    await expectSelected(page, CHANGED);
    await page.clock.runFor(3500);

    // Then one later read restores the defaults, and no further read follows.
    await expectSelected(page, DEFAULTS);
    const readsUntilRestored = reads;
    await page.clock.runFor(10_000);
    expect(reads).toBe(readsUntilRestored);
    await expectNoTrading(page);
    expect(errors).toEqual([]);
  });
}

test('user gets the close defaults back when the page sent its first signed request late', async ({ page }) => {
  // Given a held contract opened in the close tab, whose first signed request comes after the wait for it ended.
  await installScenarioClock(page);
  const { errors, scenario } = await openClose(page, [LONG], { holdBootstrap: true });
  await page.clock.runFor(6000);
  const checked = page.waitForResponse(response => response.url().includes(POSITION_PATH));
  await page.evaluate(() => window.__BINANCE_FIXTURE__.sendBootstrap());
  await checked;
  await choose(page, CHANGED);

  // When the position closes.
  await publishPositions(page, scenario, []);

  // Then the defaults return, because the position had been recorded.
  await expectSelected(page, DEFAULTS);
  expect(errors).toEqual([]);
});

test('user keeps taker turned off after visiting another contract while the restore was waiting', async ({ page }) => {
  // Given an open ladder running while the old position is confirmed closed.
  const submitApiResponses = [{ outcome: 'success', delivery: 'manual' }];
  const host = await openClose(page, [LONG], { submitApiResponses }, { tradeMode: 'OPEN', openableQuantity: '100' });
  await expectSelected(page, OPEN_DEFAULTS);
  const chosen = { taker: '20', percent: '10', levels: '3', step: '2', precision: '0.1' };
  await choose(page, chosen);
  await page.locator('[data-ladder-action="OPEN_LONG"]').click();
  await expect.poll(() => host.pendingSubmitSequences()).toEqual([1]);
  await publishPositions(page, host.scenario, []);

  // When the user turns taker off, opens another contract, which ends the ladder, and comes back.
  await page.locator('[data-ladder-group="taker"][data-ladder-value="0"]').click();
  for (const symbol of [OTHER_SYMBOL, CURRENT_SYMBOL]) {
    const checked = page.waitForResponse(response => response.url().includes(POSITION_PATH));
    await page.evaluate(value => window.__BINANCE_FIXTURE__.replacePrecisionControl({
      scope: 'root', symbol: value, options: ['0.001', '0.01', '0.1', '1'], value: '0.1',
    }), symbol);
    if (symbol === OTHER_SYMBOL) {
      await host.releaseSubmitResponse(1);
      await expect(page.locator('[data-ladder-stop]')).toHaveCount(0);
    }
    await checked;
  }

  // Then the open tab still holds every choice.
  await expect.poll(() => page.evaluate(symbol =>
    localStorage.getItem('jh_binance_position_seen:' + symbol), CURRENT_SYMBOL)).toBeNull();
  await expectSelected(page, { ...chosen, taker: '0' });
  expect(host.errors).toEqual([]);
});

test('user keeps options and leverage changed before a failed position read is repeated', async ({ page }) => {
  // Given a held contract in the open tab, and a first read after closing that fails.
  await installScenarioClock(page);
  const { errors, scenario } = await openClose(page, [LONG], {}, { tradeMode: 'OPEN', leverage: 20 });
  await expectSelected(page, OPEN_DEFAULTS);
  const leverageRequests = [];
  page.on('request', request => { if (request.url().includes('/adjustLeverage')) leverageRequests.push(request.url()); });
  let reads = 0;
  await page.route('**' + POSITION_PATH, route => {
    reads += 1;
    return reads === 1 ? route.abort() : route.fallback();
  });
  scenario.positions = [];
  await page.evaluate(() => window.__BINANCE_FIXTURE__.setPositions([]));
  await expect.poll(() => reads).toBe(1);

  // When the user changes the options before the read is repeated.
  const chosen = { taker: '0', percent: '10', levels: '3', step: '2', precision: '0.1' };
  await choose(page, chosen);
  await page.clock.runFor(3500);
  await expect.poll(() => page.evaluate(symbol =>
    localStorage.getItem('jh_binance_position_seen:' + symbol), CURRENT_SYMBOL)).toBeNull();

  // Then the repeated read leaves the leverage alone and keeps the choices.
  await page.clock.runFor(2000);
  expect(leverageRequests).toEqual([]);
  await expectSelected(page, chosen);
  expect(errors).toEqual([]);
});
