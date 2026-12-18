import { test, expect } from '../test.js';
import { OTHER_SYMBOL, createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { openUserscriptScenario, readFixtureState } from '../helpers/userscript-page.js';
import { installScenarioClock, pauseScenarioClock } from '../helpers/scenario-clock.js';
import { binanceThemeRgb } from '../fixtures/binance-theme.js';

const FINAL_QUANTITY = '#jh-binance-close-qty-final';
const STATUS = '#jh-binance-ladder-status';
const FILTERS = [
  { filterType: 'LOT_SIZE', minQty: '0.01', stepSize: '0.01' },
  { filterType: 'MARKET_LOT_SIZE', minQty: '0.2', stepSize: '0.1' },
  { filterType: 'MIN_NOTIONAL', notional: '5' },
];

async function orderSubmissions(page) {
  return (await readFixtureState(page)).events.filter(({ type }) => type === 'order-submitted');
}

const RULES_URL = 'https://fapi.binance.com/fapi/v1/exchangeInfo';

async function switchSymbol(page, symbol) {
  await page.evaluate(next => window.__BINANCE_FIXTURE__.switchSymbol(next), symbol);
  await page.clock.runFor(100);
}

async function renderPanel(page) {
  await page.evaluate(() => window.__TM_CLOSE_LONG_DEBUG__.renderPanel());
  await page.clock.runFor(16);
}

/** Binance ignores query parameters on this endpoint and returns every contract. */
function expectWholeTableRequest(route) {
  expect(route.request().url()).toBe(RULES_URL);
}

for (const failure of ['http', 'no symbols array', 'invalid json', 'network']) {
  test(`user waits through the rule cooldown after a ${failure} table failure before the next request recovers`, async ({ page }) => {
    // Given the loaded rules have passed their one-hour usable age and the next table request fails once.
    await installScenarioClock(page);
    const scenario = createCancelScenario();
    const host = await openUserscriptScenario(page, scenario);
    await expect(page.locator(FINAL_QUANTITY)).toHaveText('0.07');
    await pauseScenarioClock(page);
    let requests = 0;
    const recoveredRules = Promise.withResolvers();
    await page.route(`${RULES_URL}**`, async route => {
      expectWholeTableRequest(route);
      requests += 1;
      if (requests > 1) {
        await recoveredRules.promise;
        await route.fulfill({ json: { symbols: [{ symbol: scenario.currentSymbol, filters: FILTERS }] } });
      } else if (failure === 'http') {
        await route.fulfill({ status: 503, json: { message: 'Exchange info unavailable' } });
      } else if (failure === 'no symbols array') {
        await route.fulfill({ json: { code: -1000 } });
      } else if (failure === 'invalid json') {
        await route.fulfill({ contentType: 'application/json', body: '{' });
      } else {
        await route.abort('failed');
      }
    });

    try {
      // When the panel refreshes the expired table and a real price click occurs within the cooldown.
      await page.clock.fastForward(61 * 60 * 1000);
      await renderPanel(page);
      await expect.poll(() => requests).toBe(1);
      await page.clock.runFor(100);
      await page.locator('#futuresOrderbook .bid-light').first().click();

      // Then the real click reports loading rules and cannot submit an order.
      await expect(page.locator(FINAL_QUANTITY)).toHaveText('最小量读取中');
      await expect(page.locator(STATUS)).toHaveText('单击下单未执行：数量规则读取中');
      expect(await orderSubmissions(page)).toEqual([]);

      // When several normal renders occur within the five-second rule cooldown.
      await page.clock.runFor(4000);
      await renderPanel(page);

      // Then no additional table request or order can be produced during that cooldown.
      expect(requests).toBe(1);
      expect(await orderSubmissions(page)).toEqual([]);

      // When the cooldown ends but the recovery response is still held beyond the next browser frames.
      await page.clock.runFor(1100);
      await renderPanel(page);
      await expect.poll(() => requests).toBe(2);
      await page.clock.runFor(100);

      // Then receiving the second request alone cannot mark the quantity rules as ready.
      await expect(page.locator(FINAL_QUANTITY)).toHaveText('最小量读取中');
      expect(await orderSubmissions(page)).toEqual([]);

      // When the successful table is released and normal browser frame scheduling resumes.
      recoveredRules.resolve();
      await page.clock.resume();

      // Then the returned quantity contract updates the panel without another request or order submission.
      await expect(page.locator(FINAL_QUANTITY)).toHaveText('0.07');
      await expect(page.locator('#jh-binance-close-qty-min')).toHaveText('≥5U @ 81');
      expect(requests).toBe(2);
      expect(await orderSubmissions(page)).toEqual([]);
      expect(host.errors).toEqual([]);
    } finally {
      recoveredRules.resolve();
    }
  });
}

for (const rule of [
  { label: 'no filters field', entry: {} },
  { label: 'empty filters', entry: { filters: [] } },
  { label: 'missing lot minimum', entry: { filters: [{ filterType: 'LOT_SIZE', stepSize: '0.01' }] } },
  { label: 'missing lot increment', entry: { filters: [{ filterType: 'LOT_SIZE', minQty: '0.01' }] } },
]) {
  test(`user cannot submit a ladder while the contract's table row contains ${rule.label}`, async ({ page }) => {
    // Given the earlier rules have expired and the refreshed table has an incomplete row for this contract only.
    // A position on an unrelated contract keeps the account from qualifying for automatic rebalance, whose
    // account lock would otherwise refuse the ladder click while it is queued outside the page clock.
    await installScenarioClock(page);
    const scenario = createCancelScenario({ positions: [{ symbol: 'ETHUSDT', side: 'LONG', quantity: '1' }] });
    const host = await openUserscriptScenario(page, scenario);
    await expect(page.locator(FINAL_QUANTITY)).toHaveText('0.07');
    await pauseScenarioClock(page);
    let requests = 0;
    await page.route(`${RULES_URL}**`, async route => {
      requests += 1;
      await route.fulfill({ json: { symbols: [
        { symbol: scenario.currentSymbol, ...rule.entry },
        { symbol: OTHER_SYMBOL, filters: FILTERS },
      ] } });
    });
    await page.clock.fastForward(61 * 60 * 1000);
    await renderPanel(page);
    await expect.poll(() => requests).toBe(1);
    await page.clock.runFor(100);

    // When the user explicitly starts the ordinary open-long ladder.
    await page.locator('[data-ladder-action="OPEN_LONG"]').evaluate(button => button.click());
    await page.clock.runFor(300);
    await page.clock.resume();

    // Then the malformed row is reported as invalid rules, not as a missing contract, and no order is sent.
    await expect(page.locator(FINAL_QUANTITY)).toHaveText('合约规则无效');
    await expect(page.locator(STATUS)).toContainText('此合约交易规则无效');
    expect(requests).toBe(1);
    expect(await orderSubmissions(page)).toEqual([]);

    // When the user switches to the other contract from the same table.
    await switchSymbol(page, OTHER_SYMBOL);

    // Then that contract is unaffected by the malformed row.
    await expect(page.locator(FINAL_QUANTITY)).toHaveText('0.07');
    expect(requests).toBe(1);
    expect(host.errors).toEqual([]);
  });
}

test('user switches between contracts with different minimums from one exchange table', async ({ page }) => {
  // Given one refreshed table gives three contracts different lot minimums and increments.
  await installScenarioClock(page);
  const scenario = createCancelScenario();
  const host = await openUserscriptScenario(page, scenario);
  await expect(page.locator(FINAL_QUANTITY)).toHaveText('0.07');
  await pauseScenarioClock(page);
  const contracts = [
    { symbol: scenario.currentSymbol, filters: FILTERS, quantity: '0.07' },
    { symbol: OTHER_SYMBOL, filters: [{ filterType: 'LOT_SIZE', minQty: '0.3', stepSize: '0.1' }, ...FILTERS.slice(1)], quantity: '0.3' },
    { symbol: 'ETHUSDT', filters: [{ filterType: 'LOT_SIZE', minQty: '1', stepSize: '1' }, ...FILTERS.slice(1)], quantity: '1' },
  ];
  let requests = 0;
  await page.route(`${RULES_URL}**`, async route => {
    expectWholeTableRequest(route);
    requests += 1;
    await route.fulfill({ json: { symbols: contracts.map(({ symbol, filters }) => ({ symbol, filters })) } });
  });
  await page.clock.fastForward(10 * 60 * 1000);
  await renderPanel(page);
  await expect.poll(() => requests).toBe(1);
  await page.clock.resume();

  // When the user switches through every contract and back in the same tab.
  const shown = [];
  for (const contract of [contracts[1], contracts[2], contracts[0], contracts[1]]) {
    await page.evaluate(symbol => window.__BINANCE_FIXTURE__.switchSymbol(symbol), contract.symbol);
    await expect(page.locator(FINAL_QUANTITY)).toHaveText(contract.quantity);
    shown.push([contract.symbol, await page.locator('[data-multiplier-formula-prefix]').textContent()]);
  }

  // Then each contract showed its own minimum from the same single table request.
  expect(shown).toEqual([
    [OTHER_SYMBOL, '0.3 × 1 ='],
    ['ETHUSDT', '1 × 1 ='],
    [scenario.currentSymbol, '0.07 × 1 ='],
    [OTHER_SYMBOL, '0.3 × 1 ='],
  ]);
  expect(requests).toBe(1);
  expect(await orderSubmissions(page)).toEqual([]);
  expect(host.errors).toEqual([]);
});

test('user cannot trade a contract that the refreshed exchange table no longer lists', async ({ page }) => {
  // Given the refreshed table lists only the current contract.
  await installScenarioClock(page);
  const scenario = createCancelScenario();
  const host = await openUserscriptScenario(page, scenario);
  await expect(page.locator(FINAL_QUANTITY)).toHaveText('0.07');
  await pauseScenarioClock(page);
  let requests = 0;
  await page.route(`${RULES_URL}**`, async route => {
    requests += 1;
    await route.fulfill({ json: { symbols: [{ symbol: scenario.currentSymbol, filters: FILTERS }] } });
  });
  await page.clock.fastForward(10 * 60 * 1000);
  await renderPanel(page);
  await expect.poll(() => requests).toBe(1);
  await page.clock.runFor(100);

  // When the user switches to the removed contract, renders repeatedly and clicks the orderbook.
  await switchSymbol(page, OTHER_SYMBOL);
  await page.clock.runFor(6000);
  await renderPanel(page);
  await page.locator('#futuresOrderbook .bid-light').first().click();

  // Then its earlier rules are not inherited, the page says the table has no such contract, and nothing is requested or sent.
  await expect(page.locator(FINAL_QUANTITY)).toHaveText('无此合约规则');
  await expect(page.locator(STATUS)).toHaveText('单击下单未执行：交易规则中无此合约');
  expect(requests).toBe(1);
  expect(await orderSubmissions(page)).toEqual([]);
  expect(host.errors).toEqual([]);
});

test('user shares one pending exchange-table request across renders and clicks', async ({ page }) => {
  // Given the loaded rules have expired and the next table response is held.
  await installScenarioClock(page);
  const host = await openUserscriptScenario(page, createCancelScenario());
  await expect(page.locator(FINAL_QUANTITY)).toHaveText('0.07');
  await pauseScenarioClock(page);
  let requests = 0;
  const released = Promise.withResolvers();
  await page.route(`${RULES_URL}**`, async route => {
    requests += 1;
    await released.promise;
    await route.fallback();
  });

  try {
    // When renders, orderbook clicks and a contract switch happen while the request is pending.
    await page.clock.fastForward(61 * 60 * 1000);
    await renderPanel(page);
    await page.locator('#futuresOrderbook .bid-light').first().click();
    await switchSymbol(page, OTHER_SYMBOL);
    await renderPanel(page);
    await page.locator('#futuresOrderbook .bid-light').first().click();

    // Then only one table request is in flight and no order is sent.
    await expect.poll(() => requests).toBe(1);
    expect(await orderSubmissions(page)).toEqual([]);

    // When the table arrives.
    released.resolve();
    await page.clock.resume();

    // Then the switched contract is ready from that single request.
    await expect(page.locator(FINAL_QUANTITY)).toHaveText('0.07');
    expect(requests).toBe(1);
    expect(host.errors).toEqual([]);
  } finally {
    released.resolve();
  }
});

for (const rules of [
  { label: 'market-specific increments', filters: FILTERS, quantity: '0.2' },
  { label: 'the declared lot increment when market filters are absent', filters: [FILTERS[0]], quantity: '0.01' },
]) {
  test(`user sees market quantity calculated from ${rules.label}`, async ({ page }) => {
    // Given the refreshed exchange table gives the other contract an explicit quantity contract and the user switches to it.
    await installScenarioClock(page);
    const scenario = createCancelScenario();
    const host = await openUserscriptScenario(page, scenario);
    await expect(page.locator(FINAL_QUANTITY)).toHaveText('0.07');
    await pauseScenarioClock(page);
    let requests = 0;
    await page.route(`${RULES_URL}**`, async route => {
      requests += 1;
      await route.fulfill({ json: { symbols: [
        { symbol: scenario.currentSymbol, filters: FILTERS },
        { symbol: OTHER_SYMBOL, filters: rules.filters },
      ] } });
    });
    await page.clock.fastForward(10 * 60 * 1000);
    await renderPanel(page);
    await expect.poll(() => requests).toBe(1);
    await switchSymbol(page, OTHER_SYMBOL);

    // When the native page selects its Market order tab.
    await page.evaluate(() => {
      document.querySelector('.order-type-tabs [data-tab-key="POST_ONLY"]').setAttribute('aria-selected', 'false');
      document.querySelector('.order-type-tabs [data-tab-key="MARKET"]').setAttribute('aria-selected', 'true');
    });
    await page.clock.runFor(100);
    await page.clock.resume();

    // Then the panel uses the correct market minimum and increment while keeping the exchange rules cached.
    await expect(page.locator(FINAL_QUANTITY)).toHaveText(rules.quantity);
    await expect(page.locator('[data-multiplier-formula-prefix]')).toHaveText(`${rules.quantity} × 1 =`);
    expect(requests).toBe(1);
    expect(await orderSubmissions(page)).toEqual([]);
    expect(host.errors).toEqual([]);
  });
}

for (const mark of [
  { label: 'a numeric mark price', value: 10, quantity: '0.5', constraint: '≥5U @ 10' },
  { label: 'a string mark price', value: '20', quantity: '0.25', constraint: '≥5U @ 20' },
  { label: 'an unavailable mark price', value: null, quantity: '0.01', constraint: '' },
  { label: 'a malformed application payload', malformed: true, quantity: '0.01', constraint: '' },
]) {
  test(`user recalculates the minimum from ${mark.label} when the native price input is empty`, async ({ page }) => {
    // Given cached exchange rules require five USDT and the current native price is about to be cleared.
    await installScenarioClock(page);
    const host = await openUserscriptScenario(page, createCancelScenario());
    await expect(page.locator(FINAL_QUANTITY)).toHaveText('0.07');
    await pauseScenarioClock(page);

    // When the native application publishes its mark price and clears the editable limit-price field.
    await page.evaluate(mark => {
      document.querySelector('#__APP_DATA').textContent = mark.malformed
        ? '{'
        : JSON.stringify({ appState: { loader: { dataByRouteId: { bd56: { reactQueryData: {
          'queryMarkPrice,HYPEUSDT': { markPrice: mark.value },
        } } } } } });
      const input = document.querySelector('#limitPrice-open');
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, mark);
    // The five-second route watchdog renders the panel.
    await page.clock.runFor(5000);

    // Then the visible quantity and notional explanation match the available reference exactly.
    await expect(page.locator(FINAL_QUANTITY)).toHaveText(mark.quantity);
    await expect(page.locator('#jh-binance-close-qty-min')).toHaveText(mark.constraint);
    expect(await orderSubmissions(page)).toEqual([]);
    expect(host.errors).toEqual([]);
  });
}

test('user sees the amount constraint separated from the formula only while an opening notional applies', async ({ page }) => {
  // Given the open panel displays both a minimum-quantity formula and its notional constraint.
  const host = await openUserscriptScenario(page, createCancelScenario());
  const divider = page.locator('[data-multiplier-constraint-divider]');
  await expect(page.locator('#jh-binance-close-qty-min')).toHaveText('≥5U @ 81');

  // When the complete open calculation is rendered.
  const geometry = await divider.boundingBox();

  // Then a fixed-width decorative divider visibly separates the two pieces of information.
  await expect(divider).toBeVisible();
  await expect(divider).toHaveAttribute('aria-hidden', 'true');
  await expect(divider).toHaveCSS('display', 'block');
  await expect(divider).toHaveCSS('flex-shrink', '0');
  await expect(divider).toHaveCSS('background-color', binanceThemeRgb('light', 'InputLine'));
  expect({ width: geometry.width, height: geometry.height }).toEqual({ width: 1, height: 12 });

  // When the native page switches to a close order without an opening notional requirement.
  await page.locator('[data-trade-mode="CLOSE"]').click();

  // Then the formula remains while its obsolete constraint and divider both leave the visible calculation.
  await expect(page.locator('[data-multiplier-formula-prefix]')).toHaveText('0.01 × 1 =');
  await expect(divider).toHaveCount(1);
  await expect(divider).toBeHidden();
  await expect(divider).toHaveCSS('display', 'none');
  await expect(page.locator('#jh-binance-close-qty-min')).toBeHidden();

  // When the native form returns to open mode.
  await page.locator('[data-trade-mode="OPEN"]').click();

  // Then both the original constraint and its separator return without submitting an order.
  await expect(divider).toBeVisible();
  await expect(page.locator('#jh-binance-close-qty-min')).toHaveText('≥5U @ 81');
  expect(await orderSubmissions(page)).toEqual([]);
  expect(host.errors).toEqual([]);
});

test('user gets refreshed exchange rules after ten minutes while earlier rules keep serving clicks', async ({ page }) => {
  // Given the current symbol's rules were loaded and Binance later raises its minimum notional.
  await installScenarioClock(page);
  const scenario = createCancelScenario();
  const host = await openUserscriptScenario(page, scenario);
  await expect(page.locator(FINAL_QUANTITY)).toHaveText('0.07');
  await pauseScenarioClock(page);
  let requests = 0;
  const released = Promise.withResolvers();
  await page.route(`${RULES_URL}**`, async route => {
    expectWholeTableRequest(route);
    requests += 1;
    await released.promise;
    await route.fulfill({ json: { symbols: [{ symbol: scenario.currentSymbol, filters: [
      ...FILTERS.slice(0, 2), { filterType: 'MIN_NOTIONAL', notional: '10' },
    ] }] } });
  });

  try {
    // When the rules become ten minutes old and the panel renders while the refresh is pending.
    await page.clock.fastForward(10 * 60 * 1000);
    await renderPanel(page);
    await expect.poll(() => requests).toBe(1);

    // Then the earlier rules remain in use instead of blocking the click quantity.
    await expect(page.locator(FINAL_QUANTITY)).toHaveText('0.07');

    // When the refreshed rules arrive.
    released.resolve();
    await page.clock.resume();

    // Then the click quantity follows the new minimum notional after one request.
    await expect(page.locator(FINAL_QUANTITY)).toHaveText('0.13');
    await expect(page.locator('#jh-binance-close-qty-min')).toHaveText('≥10U @ 81');
    expect(requests).toBe(1);
    expect(host.errors).toEqual([]);
  } finally {
    released.resolve();
  }
});

test('user cannot click-trade on exchange rules older than one hour while every refresh fails', async ({ page }) => {
  // Given the current symbol's rules were loaded and every later rules request fails.
  await installScenarioClock(page);
  const host = await openUserscriptScenario(page, createCancelScenario());
  await expect(page.locator(FINAL_QUANTITY)).toHaveText('0.07');
  await pauseScenarioClock(page);
  let requests = 0;
  await page.route(`${RULES_URL}**`, async route => {
    requests += 1;
    await route.fulfill({ status: 503, json: { message: 'Exchange info unavailable' } });
  });

  // When a refresh fails after eleven minutes.
  await page.clock.fastForward(11 * 60 * 1000);
  await renderPanel(page);
  await expect.poll(() => requests).toBe(1);
  await renderPanel(page);

  // Then the loaded rules are still usable.
  await expect(page.locator(FINAL_QUANTITY)).toHaveText('0.07');

  // When the rules pass one hour of age and the user clicks the orderbook.
  // The first failure reaches the page outside its clock and can start its retry cooldown after this
  // advance, so keep rendering across that cooldown until the next refresh is requested.
  await page.clock.fastForward(50 * 60 * 1000);
  await expect.poll(async () => {
    await renderPanel(page);
    await page.clock.runFor(1_000);
    return requests;
  }, { intervals: [16] }).toBe(2);
  await renderPanel(page);
  await page.locator('#futuresOrderbook .bid-light').first().click();

  // Then the expired rules cannot size an order.
  await expect(page.locator(FINAL_QUANTITY)).toHaveText('最小量读取中');
  await expect(page.locator(STATUS)).toHaveText('单击下单未执行：数量规则读取中');
  expect(await orderSubmissions(page)).toEqual([]);
  expect(host.errors).toEqual([]);
});

for (const refresh of [
  { label: 'no filters', filters: [] },
  { label: 'a non-numeric lot increment', filters: [{ filterType: 'LOT_SIZE', minQty: '0.01', stepSize: 'invalid' }] },
  { label: 'a comma-formatted lot minimum', filters: [{ filterType: 'LOT_SIZE', minQty: '0,01', stepSize: '0.01' }, ...FILTERS.slice(1)] },
  { label: 'a corrupted minimum notional', filters: [...FILTERS.slice(0, 2), { filterType: 'MIN_NOTIONAL', notional: 'invalid' }] },
  { label: 'a corrupted market lot increment', filters: [FILTERS[0], { filterType: 'MARKET_LOT_SIZE', minQty: '0.2', stepSize: '-0.1' }, FILTERS[2]] },
]) {
  test(`user keeps loaded exchange rules only within their original hour when a refresh returns ${refresh.label}`, async ({ page }) => {
    // Given the current contract's rules were loaded and every refreshed table has an unusable row for it.
    await installScenarioClock(page);
    const scenario = createCancelScenario();
    const host = await openUserscriptScenario(page, scenario);
    await expect(page.locator(FINAL_QUANTITY)).toHaveText('0.07');
    await pauseScenarioClock(page);
    let requests = 0;
    await page.route(`${RULES_URL}**`, async route => {
      requests += 1;
      await route.fulfill({ json: { symbols: [{ symbol: scenario.currentSymbol, filters: refresh.filters }] } });
    });

    // When the table becomes ten minutes old and the panel renders.
    await page.clock.fastForward(10 * 60 * 1000);
    await renderPanel(page);
    await expect.poll(() => requests).toBe(1);
    await renderPanel(page);

    // Then the loaded rules still size the click quantity.
    await expect(page.locator(FINAL_QUANTITY)).toHaveText('0.07');

    // When the five-second failure cooldown passes and the panel renders again.
    await page.clock.fastForward(5100);
    await renderPanel(page);

    // Then the successful table is not refetched before its ten-minute refresh age.
    expect(requests).toBe(1);
    await expect(page.locator(FINAL_QUANTITY)).toHaveText('0.07');

    // When the earlier rules pass one hour since their own load and the refreshed row is still unusable.
    await page.clock.fastForward(51 * 60 * 1000);
    await renderPanel(page);
    await expect.poll(() => requests).toBe(2);
    await renderPanel(page);
    await page.locator('#futuresOrderbook .bid-light').first().click();

    // Then the refresh did not extend their age, so the contract reports invalid rules and no order is sent.
    await expect(page.locator(FINAL_QUANTITY)).toHaveText('合约规则无效');
    await expect(page.locator(STATUS)).toHaveText('单击下单未执行：此合约交易规则无效');
    expect(await orderSubmissions(page)).toEqual([]);
    expect(host.errors).toEqual([]);
  });
}

test('user can stop a ladder that is waiting for expired exchange rules to load', async ({ page }) => {
  // Given the current symbol's rules are older than one hour and the next rules response is held.
  await installScenarioClock(page);
  const host = await openUserscriptScenario(page, createCancelScenario());
  await expect(page.locator(FINAL_QUANTITY)).toHaveText('0.07');
  await pauseScenarioClock(page);
  let requests = 0;
  const released = Promise.withResolvers();
  await page.route(`${RULES_URL}**`, async route => {
    requests += 1;
    await released.promise;
    await route.fulfill({ status: 503, json: { message: 'Exchange info unavailable' } });
  });
  await page.clock.fastForward(61 * 60 * 1000);

  try {
    // When the user starts a ladder that must wait for rules and then stops it.
    await page.locator('[data-ladder-action="OPEN_LONG"]').evaluate(button => button.click());
    await page.clock.runFor(100);
    await expect.poll(() => requests).toBe(1);
    await page.locator('[data-ladder-stop]').evaluate(button => button.click());
    await page.clock.resume();

    // Then the ladder stops while the rules request is still pending and nothing is submitted.
    await expect(page.locator(STATUS)).toContainText('已停止');
    expect(requests).toBe(1);
    expect(await orderSubmissions(page)).toEqual([]);
    expect(host.errors).toEqual([]);
  } finally {
    released.resolve();
  }
});
