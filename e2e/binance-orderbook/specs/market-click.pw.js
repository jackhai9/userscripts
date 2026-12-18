import { test, expect } from '../test.js';
import { CURRENT_SYMBOL, POSITION_SETS, createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { openUserscriptScenario, readFixtureState } from '../helpers/userscript-page.js';
import { advanceClockUntil, installScenarioClock } from '../helpers/scenario-clock.js';

const STATUS = '#jh-binance-ladder-status';
const DEPENDENCY_ALERT = '#jh-binance-dependency-alert';
const MARKET_TAB = '.order-type-tabs [data-tab-key="MARKET"]';
const success = { outcome: 'success', delivery: 'immediate' };
/** A request that never starts is reported after the 3.5 s request-start wait. */
const NO_REQUEST_REPORT_TIMEOUT_MS = 6_000;
/** An unknown outcome waits up to 5 s for the account stream after the response. */
const UNKNOWN_OUTCOME_REPORT_TIMEOUT_MS = 10_000;

function marketScenario({ ui = {}, host = {}, ...overrides } = {}) {
  return createCancelScenario({
    ...overrides,
    ui: { openableQuantity: '10', ...ui },
    host: { submitApiResponses: [success, success], ...host },
  });
}

async function openOnMarket(page, scenario, options) {
  const host = await openUserscriptScenario(page, scenario, options);
  await expect(page.locator('#jh-binance-close-qty-final')).not.toHaveText('最小量读取中');
  // The precision bootstrap briefly opens Binance's precision menu; a click meanwhile only closes it.
  await expect(page.locator('[data-orderbook-precision-value="0.01"]')).toBeEnabled({ timeout: 8_000 });
  await page.locator(MARKET_TAB).click();
  await expect(page.locator(MARKET_TAB)).toHaveAttribute('aria-selected', 'true');
  return host;
}

async function events(page, type) {
  return (await readFixtureState(page)).events.filter(event => event.type === type);
}

async function clickPrice(page, side, price) {
  await page.locator(`#futuresOrderbook .${side}-light.emit-price`, { hasText: new RegExp(`^${price}$`) }).click();
}

/**
 * The status reads submitted inside the click's account lock; a click before the lock is released is
 * ignored as a click during a running order. Waits until no account operation holds the lock.
 */
async function waitForClickFinished(page) {
  await expect.poll(() => page.evaluate(async () => (await navigator.locks.query()).held
    .filter(lock => lock.name === 'userscripts:usdt-account-operation:v1').length)).toBe(0);
}

async function failPlaceOrderWith503(page) {
  await page.route('**/bapi/futures/v1/private/future/order/place-order', route => route.fulfill({
    status: 503, contentType: 'application/json', body: JSON.stringify({ success: false }),
  }));
}

test('user sees the market click quantity in the panel before clicking', async ({ page }) => {
  // Given the open form on Market, which has no price field of its own.
  const { errors } = await openOnMarket(page, marketScenario());

  // When the panel renders on the Market form (the render after the tab switch is scheduled, so it is
  // forced here; the formula from the previous form would otherwise still be on screen).
  await page.evaluate(() => window.__TM_CLOSE_LONG_DEBUG__.renderPanel());

  // Then it shows the quantity a click sends: 5 USDT × 102% at the lowest of bid, ask and mark (the 81
  // best bid) needs 0.07, not the 0.01 market minimum.
  await expect(page.locator('[data-multiplier-formula-prefix]')).toHaveText('0.07 × 1 =');
  await expect(page.locator('#jh-binance-close-qty-final')).toHaveText('0.07');
  await expect(page.locator('#jh-binance-close-qty-min')).toHaveText('≥5U @ 81');

  // When the user clicks the 80.9 bid.
  await clickPrice(page, 'bid', '80.9');

  // Then the order carries the shown quantity.
  await expect(page.locator(STATUS)).toHaveText('单击市价开多已提交 · 数量 0.07');
  expect((await events(page, 'order-submitted')).map(({ requestBody }) => requestBody.quantity)).toEqual([0.07]);
  expect(errors).toEqual([]);
});

test('user opens a long at market from an orderbook click whose price is not used', async ({ page }) => {
  // Given the form is on Market in open mode.
  const { errors } = await openOnMarket(page, marketScenario());

  // When the user clicks the 80.9 bid.
  await clickPrice(page, 'bid', '80.9');

  // Then one market order is sent with exactly the live body's keys; 5 USDT × 102% at the lowest of
  // bid, ask and mark (80.9) needs 0.07 at step 0.01, and the form stays on Market.
  await expect(page.locator(STATUS)).toHaveText('单击市价开多已提交 · 数量 0.07');
  const submitted = await events(page, 'order-submitted');
  expect(submitted.map(({ endpoint, price, requestBody }) => ({ endpoint, price, requestBody }))).toEqual([{
    endpoint: 'place-order',
    price: '',
    requestBody: {
      symbol: CURRENT_SYMBOL,
      type: 'MARKET',
      side: 'BUY',
      positionSide: 'LONG',
      quantity: 0.07,
      newClientOrderId: 'web_fixture_1',
      placeType: 'order-form',
    },
  }]);
  expect((await readFixtureState(page)).orderType).toBe('MARKET');
  expect(errors).toEqual([]);
});

test('user closes a long at market with the close minimum and only the slippage option on the form', async ({ page }) => {
  // Given a long position and the close form on Market, which has no TP/SL option.
  const { errors } = await openOnMarket(page, marketScenario({ positions: POSITION_SETS.current, ui: { tradeMode: 'CLOSE' } }));

  // When the user clicks the 81.1 ask.
  await clickPrice(page, 'ask', '81.1');

  // Then one reduce-only-by-side market close of the market minimum is sent.
  await expect(page.locator(STATUS)).toHaveText('单击市价平多已提交 · 数量 0.01');
  const [submitted] = await events(page, 'order-submitted');
  expect(submitted.requestBody).toMatchObject({ type: 'MARKET', side: 'SELL', positionSide: 'LONG', quantity: 0.01 });
  expect(errors).toEqual([]);
});

for (const [name, marketFormOptions, status] of [
  ['slippage tolerance', { slippageTolerance: true, takeProfitStopLoss: false }, '单击市价开多失败：请先取消勾选滑点容差'],
  ['TP/SL', { slippageTolerance: false, takeProfitStopLoss: true }, '单击市价开多失败：请先取消勾选止盈/止损'],
]) {
  test(`user is asked to clear ${name} before a market click`, async ({ page }) => {
    // Given the open Market form with that option checked.
    const { errors } = await openOnMarket(page, marketScenario({ host: { marketFormOptions } }));

    // When the user clicks the 80.9 bid.
    await clickPrice(page, 'bid', '80.9');

    // Then nothing is submitted.
    await expect(page.locator(STATUS)).toHaveText(status);
    expect(await events(page, 'order-submitted')).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('user sees a dependency alert when the open Market form has no TP/SL option', async ({ page }) => {
  // Given an open Market form whose TP/SL checkbox is not where it was observed.
  const { errors } = await openOnMarket(page, marketScenario({
    host: { marketFormOptions: { slippageTolerance: false, takeProfitStopLoss: null } },
  }));

  // When the user clicks the 80.9 bid.
  await clickPrice(page, 'bid', '80.9');

  // Then the click stops before writing the form and the break is shown.
  await expect(page.locator(STATUS)).toHaveText('单击市价开多失败：未识别市价单表单选项，已停止');
  await expect(page.locator(DEPENDENCY_ALERT)).toHaveAttribute('title', /市价单击下单失效（滑点容差和止盈\/止损选项）/);
  expect(await events(page, 'order-submitted')).toEqual([]);
  expect(errors).toEqual([]);
});

test('user has a market click request with an unplanned field blocked', async ({ page }) => {
  // Given the native form adds a reduce-only flag the live body never carries.
  const { errors } = await openOnMarket(page, marketScenario({ host: { placeOrderBodyOverrides: { reduceOnly: true } } }));

  // When the user clicks the 80.9 bid.
  await clickPrice(page, 'bid', '80.9');

  // Then the request is refused before it leaves the page.
  await expect(page.locator(STATUS)).toHaveText('单击市价开多失败：下单请求与计划不一致（多余字段），已拦截并停止',
    { timeout: NO_REQUEST_REPORT_TIMEOUT_MS });
  expect(await events(page, 'order-submit-request-failed')).toEqual([
    expect.objectContaining({ message: 'Order request blocked' }),
  ]);
  expect(errors).toEqual([]);
});

test('user is held from another market click while the previous one stays unconfirmed', async ({ page }) => {
  // Given a market order answered with HTTP 503 and no account-stream frame for it.
  const { errors } = await openOnMarket(page, marketScenario(), { replacementStream: true });
  await failPlaceOrderWith503(page);

  // When the user clicks the bid, waits for the result and clicks again.
  await clickPrice(page, 'bid', '80.9');
  await expect(page.locator(STATUS)).toContainText('单击市价开多失败：Binance 服务异常，订单结果未确认',
    { timeout: UNKNOWN_OUTCOME_REPORT_TIMEOUT_MS });
  await clickPrice(page, 'bid', '80.9');

  // Then the second click is refused and only one market order was sent.
  await expect(page.locator(STATUS)).toHaveText('单击下单未执行：上一笔市价单结果未确认，请先核对当前委托和历史成交');
  expect(await events(page, 'order-submitted')).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('user sees an unknown market click counted as submitted once the account stream reports it', async ({ page }) => {
  // Given a market order answered with HTTP 503.
  await installScenarioClock(page);
  const host = await openOnMarket(page, marketScenario(), { replacementStream: true });
  await failPlaceOrderWith503(page);

  // When the account stream reports that exact order while its outcome is resolved.
  await clickPrice(page, 'bid', '80.9');
  await expect.poll(async () => (await events(page, 'order-submitted')).length).toBe(1);
  const [submitted] = await events(page, 'order-submitted');
  host.publishTerminalUpdate({
    s: CURRENT_SYMBOL, c: submitted.clientOrderId, S: 'BUY', ps: 'LONG', o: 'MARKET', x: 'NEW', X: 'NEW', i: 9001, q: '0.07', z: '0',
  });

  // Then the click is reported as submitted and the next market click, after the 150 ms click
  // cooldown, is not held.
  await advanceClockUntil(page, async () => (await page.locator(STATUS).textContent()) === '单击市价开多已提交 · 数量 0.07',
    'account stream proof shown');
  await page.unroute('**/bapi/futures/v1/private/future/order/place-order');
  await page.clock.runFor(200);
  await waitForClickFinished(page);
  await clickPrice(page, 'bid', '80.9');
  await expect.poll(async () => (await events(page, 'order-submitted')).length).toBe(2);
  expect(host.errors).toEqual([]);
});

test('user sees a rejected market click with its code and may click again', async ({ page }) => {
  // Given Binance rejects the first market order.
  await installScenarioClock(page);
  const { errors } = await openOnMarket(page, marketScenario({
    host: { submitApiResponses: [{ outcome: 'rejected', delivery: 'immediate', code: '-2019', message: 'Margin is insufficient.' }, success] },
  }));

  // When the user clicks, sees the rejection, and clicks again after the 150 ms click cooldown.
  await clickPrice(page, 'bid', '80.9');
  const statusText = () => page.locator(STATUS).textContent();
  await advanceClockUntil(page, async () => (await statusText()) === '单击市价开多失败：订单提交失败（错误码 -2019）', 'rejection shown');
  await page.clock.runFor(200);
  await waitForClickFinished(page);
  await clickPrice(page, 'bid', '80.9');

  // Then a settled rejection does not hold the next click.
  await advanceClockUntil(page, async () => (await statusText()) === '单击市价开多已提交 · 数量 0.07', 'second click placed');
  expect(await events(page, 'order-submitted')).toHaveLength(2);
  expect(errors).toEqual([]);
});

test('user stops a market click held by a confirmation dialog and leaves the dialog unconfirmed', async ({ page }) => {
  // Given the native page asks for confirmation before sending a market order.
  const { errors } = await openOnMarket(page, marketScenario());
  await page.evaluate(() => document.addEventListener('click', event => {
    if (event.target.textContent !== '开多' || document.querySelector('#market-confirm')) return;
    event.stopPropagation();
    const dialog = document.createElement('div');
    dialog.id = 'market-confirm';
    dialog.setAttribute('role', 'dialog');
    dialog.textContent = '确认下单';
    document.body.append(dialog);
  }, true));

  // When the user clicks the 80.9 bid.
  await clickPrice(page, 'bid', '80.9');

  // Then the click stops, the dialog stays open, nothing is sent and further market clicks are held.
  await expect(page.locator(STATUS)).toHaveText('单击市价开多失败：下单后出现确认弹窗，未自动确认，已停止',
    { timeout: NO_REQUEST_REPORT_TIMEOUT_MS });
  await expect(page.locator('#market-confirm')).toBeVisible();
  expect(await events(page, 'order-submitted')).toEqual([]);
  expect(errors).toEqual([]);
});

test('user is refused a market click after a ladder left the form on Market until choosing the type again', async ({ page }) => {
  // Given a one-round ladder at taker 50% that cannot return the form to Post Only.
  test.setTimeout(45_000);
  const { errors } = await openUserscriptScenario(page, marketScenario({ host: { submitApiResponses: Array(4).fill(success) } }),
    { replacementStream: true });
  await expect(page.locator('#jh-binance-close-qty-final')).not.toHaveText('最小量读取中');
  await page.evaluate(() => document.addEventListener('click', event => {
    // Only the script's own clicks on the Post Only slot are swallowed; the user's pass.
    if (!event.isTrusted && event.target.closest?.('[data-jh-order-type-slot], [role="option"]')) event.stopPropagation();
  }, true));
  await page.locator('[data-ladder-group="taker"][data-ladder-value="50"]').click();
  await page.locator('[data-ladder-action="OPEN_LONG"]').click();
  await expect(page.locator(STATUS)).toContainText('吃单后未能切回只做 Maker，已停止', { timeout: 30_000 });
  expect((await readFixtureState(page)).orderType).toBe('MARKET');
  const sentByLadder = (await events(page, 'order-submitted')).length;

  // When the user clicks the orderbook, then picks Limit and Market again and clicks once more.
  await clickPrice(page, 'bid', '80.9');
  await expect(page.locator(STATUS)).toHaveText('单击下单未执行：阶梯吃单后表单停在市价，请先手动选择下单类型');
  await page.locator('.order-type-tabs [data-tab-key="LIMIT"]').click();
  await page.locator(MARKET_TAB).click();
  await waitForClickFinished(page);
  await clickPrice(page, 'bid', '80.9');

  // Then only the click after the user's own choice is placed at market.
  await expect(page.locator(STATUS)).toHaveText('单击市价开多已提交 · 数量 0.07');
  expect((await events(page, 'order-submitted')).length).toBe(sentByLadder + 1);
  expect(errors).toEqual([]);
});
