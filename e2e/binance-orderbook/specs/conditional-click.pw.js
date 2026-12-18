import { test, expect } from '../test.js';
import { CURRENT_SYMBOL, POSITION_SETS, createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { openUserscriptScenario, readFixtureState } from '../helpers/userscript-page.js';

const STATUS = '#jh-binance-ladder-status';
const DEPENDENCY_ALERT = '#jh-binance-dependency-alert';
const success = { outcome: 'success', delivery: 'immediate' };
/** A blocked request never starts, so the click reports it after the 3.5 s request-start wait. */
const BLOCKED_REPORT_TIMEOUT_MS = 6_000;

function conditionalScenario({ ui = {}, host = {}, ...overrides } = {}) {
  return createCancelScenario({
    ...overrides,
    ui: { openableQuantity: '10', ...ui },
    host: { orderTypeMenu: true, menuOrderType: 'CONDITIONAL', submitApiResponses: [success], ...host },
  });
}

async function events(page, type) {
  return (await readFixtureState(page)).events.filter(event => event.type === type);
}

async function clickPrice(page, side, price) {
  await page.locator(`#futuresOrderbook .${side}-light.emit-price`, { hasText: new RegExp(`^${price}$`) }).click();
}

test('user places a last-price market conditional open long at the clicked bid', async ({ page }) => {
  // Given the form is on Conditional with its price type left on 限价.
  const { errors } = await openUserscriptScenario(page, conditionalScenario());
  await expect(page.locator('#jh-binance-close-qty-final')).not.toHaveText('最小量读取中');

  // When the user clicks the 80.9 bid.
  await clickPrice(page, 'bid', '80.9');

  // Then the form is switched to 市价 and one algo order carries the clicked trigger.
  // 5 USDT × 102% at the lowest of the trigger, bid, ask and mark (80.9) needs 0.07 at step 0.01.
  await expect(page.locator(STATUS)).toHaveText('单击条件开多已提交 · 触发 80.9 × 0.07');
  expect((await events(page, 'conditional-select-pick')).map(({ name, value }) => [name, value]))
    .toEqual([['price-type', '市价']]);
  const submitted = await events(page, 'order-submitted');
  expect(submitted.map(({ endpoint, requestBody }) => ({ endpoint, requestBody }))).toEqual([{
    endpoint: 'algo-order',
    requestBody: {
      symbol: CURRENT_SYMBOL,
      side: 'BUY',
      positionSide: 'LONG',
      quantity: 0.07,
      newClientOrderId: 'web_coin_fixture_1',
      workingType: 'CONTRACT_PRICE',
      priceProtect: true,
      algoType: 'CONDITIONAL',
      orderType: 'TAKE_PROFIT_MARKET',
      clientAlgoId: 'web_algo_coin_fixture_1',
      triggerPrice: '80.9',
    },
  }]);
  expect((await readFixtureState(page)).orderType).toBe('CONDITIONAL');
  expect(errors).toEqual([]);
});

test('user sees the conditional click quantity in the panel with its trigger caveat', async ({ page }) => {
  // Given the open form on Conditional, whose price type is not a number.
  const { errors } = await openUserscriptScenario(page, conditionalScenario());

  // When the panel renders on the Conditional form.
  await page.evaluate(() => window.__TM_CLOSE_LONG_DEBUG__.renderPanel());

  // Then it shows the market-sized quantity a click sends, 0.07 at the lowest of bid, ask and mark (the 81 best bid),
  // and its title says a lower trigger sends more.
  await expect(page.locator('[data-multiplier-formula-prefix]')).toHaveText('0.07 × 1 =');
  await expect(page.locator('#jh-binance-close-qty-final')).toHaveText('0.07');
  await expect(page.locator('#jh-binance-close-qty-min')).toHaveText('≥5U @ 81');
  await expect(page.locator('[data-multiplier-calculation]')).toHaveAttribute('title',
    '0.07 × 1 = 0.07 ≥5U @ 81 条件委托还按触发价核算最小金额：触发价低于盘口和标记价格时，实际数量会更大');

  // When the user clicks a trigger at the 80.9 bid.
  await clickPrice(page, 'bid', '80.9');

  // Then the algo order carries the shown quantity.
  await expect(page.locator(STATUS)).toHaveText('单击条件开多已提交 · 触发 80.9 × 0.07');
  expect((await events(page, 'order-submitted')).map(({ requestBody }) => requestBody.quantity)).toEqual([0.07]);
  expect(errors).toEqual([]);
});

test('user places a reduce-only market conditional close long with the mark trigger switched to the last price', async ({ page }) => {
  // Given a long position, the close form on Conditional, already 市价 but triggered by the mark price.
  const { errors } = await openUserscriptScenario(page, conditionalScenario({
    positions: POSITION_SETS.current,
    ui: { tradeMode: 'CLOSE' },
    host: { conditionalPriceType: '市价', conditionalTriggerType: '标记' },
  }));
  await expect(page.locator('#jh-binance-close-qty-final')).not.toHaveText('最小量读取中');

  // When the user clicks the 81.1 ask.
  await clickPrice(page, 'ask', '81.1');

  // Then only the trigger type is changed, and the close body carries Binance's GTE_GTC.
  await expect(page.locator(STATUS)).toHaveText('单击条件平多已提交 · 触发 81.1 × 0.01');
  expect((await events(page, 'conditional-select-pick')).map(({ name, value }) => [name, value]))
    .toEqual([['trigger-type', '最新']]);
  expect((await events(page, 'order-submitted')).map(({ requestBody }) => requestBody)).toEqual([{
    symbol: CURRENT_SYMBOL,
    side: 'SELL',
    positionSide: 'LONG',
    quantity: 0.01,
    newClientOrderId: 'web_coin_fixture_1',
    timeInForce: 'GTE_GTC',
    workingType: 'CONTRACT_PRICE',
    priceProtect: true,
    algoType: 'CONDITIONAL',
    orderType: 'TAKE_PROFIT_MARKET',
    clientAlgoId: 'web_algo_coin_fixture_1',
    triggerPrice: '81.1',
  }]);
  expect(errors).toEqual([]);
});

for (const [override, field] of [
  [{ reduceOnly: true }, '多余字段'],
  [{ triggerPrice: '80.8' }, '触发价格'],
]) {
  test(`user has the conditional order blocked before it leaves the page when its body has a different ${field}`, async ({ page }) => {
    // Given Binance would send a conditional body that differs from the clicked order.
    const { errors } = await openUserscriptScenario(page, conditionalScenario({ host: { algoOrderBodyOverrides: override } }));
    await expect(page.locator('#jh-binance-close-qty-final')).not.toHaveText('最小量读取中');

    // When the user clicks the 80.9 bid.
    await clickPrice(page, 'bid', '80.9');

    // Then the request never reaches the exchange and the reason is shown.
    await expect(page.locator(STATUS)).toHaveText(`单击条件开多失败：下单请求与计划不一致（${field}），已拦截并停止`,
      { timeout: BLOCKED_REPORT_TIMEOUT_MS });
    expect((await events(page, 'order-submit-request-failed')).map(({ message }) => message)).toEqual(['Order request blocked']);
    expect((await readFixtureState(page)).events.filter(({ type }) => type.startsWith('order-submit-api-'))).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('user is asked to clear TP/SL, and the click changes and submits nothing', async ({ page }) => {
  // Given the Conditional form has TP/SL checked.
  const { errors } = await openUserscriptScenario(page, conditionalScenario({ host: { conditionalTakeProfitStopLoss: true } }));
  await expect(page.locator('#jh-binance-close-qty-final')).not.toHaveText('最小量读取中');

  // When the user clicks the 80.9 bid.
  await clickPrice(page, 'bid', '80.9');

  // Then the click stops before touching the form.
  await expect(page.locator(STATUS)).toHaveText('单击条件开多失败：请先取消勾选止盈/止损');
  expect(await events(page, 'conditional-select-opened')).toEqual([]);
  expect(await events(page, 'trade-input-written')).toEqual([]);
  expect(await events(page, 'order-submitted')).toEqual([]);
  expect(errors).toEqual([]);
});

test('user sees a dependency alert and no order when the price type list has no 市价 option', async ({ page }) => {
  // Given Binance's price type select no longer offers 市价.
  const { errors } = await openUserscriptScenario(page, conditionalScenario({
    host: { conditionalPriceTypeOptions: ['限价', '最优价'] },
  }));
  await expect(page.locator('#jh-binance-close-qty-final')).not.toHaveText('最小量读取中');

  // When the user clicks the 80.9 bid.
  await clickPrice(page, 'bid', '80.9');

  // Then the click stops, the select is closed again, and the break is reported.
  await expect(page.locator(STATUS)).toHaveText('单击条件开多失败：未识别条件委托表单，已停止');
  await expect(page.locator(DEPENDENCY_ALERT)).toBeVisible();
  await expect(page.locator(DEPENDENCY_ALERT)).toHaveAttribute('title', /条件委托单击下单失效（选择框选项）/);
  await expect(page.locator('[data-conditional-list]')).toHaveCount(0);
  expect(await events(page, 'order-submitted')).toEqual([]);
  expect(errors).toEqual([]);
});

test('user sees the exchange rejection of a conditional order', async ({ page }) => {
  // Given the exchange refuses the next conditional order.
  const { errors } = await openUserscriptScenario(page, conditionalScenario({
    host: { submitApiResponses: [{ outcome: 'rejected', delivery: 'immediate', code: '-2021', message: 'Order would immediately trigger.' }] },
  }));
  await expect(page.locator('#jh-binance-close-qty-final')).not.toHaveText('最小量读取中');

  // When the user clicks the 80.9 bid.
  await clickPrice(page, 'bid', '80.9');

  // Then the status names the failure with the exchange's code.
  await expect(page.locator(STATUS)).toHaveText('单击条件开多失败：订单提交失败（错误码 -2021）');
  expect(await events(page, 'order-submit-api-rejected')).toHaveLength(1);
  expect(errors).toEqual([]);
});

for (const [menuOrderType, endpoint, status] of [
  ['POST_ONLY', 'algo-order', '单击开多失败：下单请求与计划不一致（下单接口），已拦截并停止'],
  ['CONDITIONAL', 'place-order', '单击条件开多失败：下单请求与计划不一致（下单接口），已拦截并停止'],
]) {
  test(`user has a ${endpoint} request blocked while a ${menuOrderType} click is being submitted`, async ({ page }) => {
    // Given a form whose submit button sends an order to the other endpoint instead of its own.
    const { errors } = await openUserscriptScenario(page, conditionalScenario({ host: { menuOrderType } }));
    await expect(page.locator('#jh-binance-close-qty-final')).not.toHaveText('最小量读取中');
    await page.evaluate((path) => {
      document.querySelector('.order-entry').addEventListener('click', (event) => {
        if (event.target.textContent !== '开多') return;
        event.stopImmediatePropagation();
        window.fetch('/bapi/futures/v1/private/future/order/' + path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ symbol: 'HYPEUSDT', side: 'BUY' }),
        }).catch(error => document.body.setAttribute('data-foreign-request-error', error.message));
      }, true);
    }, endpoint);

    // When the user clicks the 80.9 bid.
    await clickPrice(page, 'bid', '80.9');

    // Then the request is stopped as the wrong endpoint for the clicked order.
    await expect(page.locator(STATUS)).toHaveText(status, { timeout: BLOCKED_REPORT_TIMEOUT_MS });
    await expect(page.locator('body')).toHaveAttribute('data-foreign-request-error', 'Order request blocked');
    expect(await events(page, 'order-submitted')).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('user does not count a conditional order as placed when Binance answers with another status', async ({ page }) => {
  // Given Binance accepts the request but reports the algo order as not NEW.
  const { errors } = await openUserscriptScenario(page, conditionalScenario({
    host: { submitApiResponses: [{ ...success, algoStatus: 'CANCELED' }] },
  }));
  await expect(page.locator('#jh-binance-close-qty-final')).not.toHaveText('最小量读取中');

  // When the user clicks the 80.9 bid.
  await clickPrice(page, 'bid', '80.9');

  // Then the click reports an unconfirmed result instead of a submitted order.
  await expect(page.locator(STATUS)).toContainText('单击条件开多失败：未确认单击条件开多成功（下单请求已返回，但结果未识别');
  expect(await events(page, 'order-submit-api-success')).toHaveLength(1);
  expect(errors).toEqual([]);
});
