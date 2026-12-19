import { test, expect } from '../test.js';
import { createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { openUserscriptScenario, readFixtureState } from '../helpers/userscript-page.js';
import { installScenarioClock, pauseScenarioClock } from '../helpers/scenario-clock.js';
import { csrfTokenFor } from '../fixtures/binance-session.js';

const PANEL = '#jh-binance-close-qty-multiplier-panel';
const ALERT = '#jh-binance-dependency-alert';

test('user sees a persistent panel alert when the TradingView bootstrap no longer matches the save filter', async ({ page }) => {
  // Given the generated orderbook runs on a trading page with its panel ready and no dependency break.
  const consoleErrors = [];
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  const host = await openUserscriptScenario(page, createCancelScenario());
  await expect(page.locator(PANEL)).toBeVisible();
  await expect(page.locator(ALERT)).toBeHidden();

  // When a TradingView frame finishes its bootstrap without the widgetReady hook.
  await page.evaluate(() => new Promise(resolve => {
    const frame = document.createElement('iframe');
    frame.id = 'tradingview_contract_probe';
    // A second visible chart frame is itself a chart-host failure; keep the probe out of layout.
    frame.style.display = 'none';
    frame.addEventListener('load', () => queueMicrotask(() => queueMicrotask(() => {
      frame.contentWindow.dispatchEvent(new frame.contentWindow.Event('innerWindowLoad'));
      resolve();
    })), { once: true });
    document.querySelector('.chart-widget-root').append(frame);
  }));

  // Then the panel shows the alert with the broken dependency, and the native save state is exposed for diagnosis.
  await expect(page.locator(ALERT)).toBeVisible();
  await expect(page.locator(ALERT)).toHaveText('⚠ 币安依赖检查异常，可能需更新脚本');
  await expect(page.locator(ALERT)).toHaveAttribute('title', /^挂单线保存过滤失效（图表启动钩子）：已回退币安原生保存.*widgetReady/);
  expect(await page.evaluate(() => self.__BINANCE_CHART_STORAGE__.orderLineSaves().breaks)).toEqual([
    { reason: 'bootstrap', detail: 'TradingView bootstrap no longer defines widgetReady at innerWindowLoad' },
  ]);
  expect(consoleErrors.filter(text => text.includes('Binance dependency check failed'))).toHaveLength(1);

  // When the panel re-renders after a user edit.
  await page.locator('#jh-binance-close-qty-multiplier-input').fill('2');
  await page.locator('#jh-binance-close-qty-multiplier-input').blur();

  // Then the alert remains until the page reloads, and no financial action was taken.
  await expect(page.locator(ALERT)).toBeVisible();
  expect((await readFixtureState(page)).events.filter(({ type }) => ['order-submitted', 'cancel-requested'].includes(type))).toEqual([]);
  expect(host.errors).toEqual([]);
});

/** The alert's lines for one dependency area, by its Chinese label prefix. */
async function readAlertLines(page, label) {
  const title = await page.locator(ALERT).getAttribute('title');
  return (title ?? '').split('\n').filter(line => line.startsWith(label));
}

test('user is alerted once when the trade form keeps rendering without its quantity ids for a minute', async ({ page }) => {
  // Given the open form on a paused virtual clock with its quantity ids in place.
  await installScenarioClock(page);
  const { errors } = await openUserscriptScenario(page, createCancelScenario());
  await pauseScenarioClock(page);
  await page.clock.runFor(5_000);
  expect(await readAlertLines(page, '可开/可平数量')).toEqual([]);

  // When Binance drops both quantity ids while the form and its buttons stay up.
  await page.evaluate(() => document.querySelectorAll('.order-entry [data-testid^="max-"]').forEach(element => element.remove()));
  await page.clock.runFor(55_000);
  const beforeMinute = await readAlertLines(page, '可开/可平数量');
  await page.clock.runFor(15_000);

  // Then nothing is reported within the grace period and the break is reported once after it.
  expect(beforeMinute).toEqual([]);
  expect(await readAlertLines(page, '可开/可平数量')).toEqual([
    '可开/可平数量失效（数量字段标识）：读不到可开和可平数量，阶梯下单和平仓方向判断都停在等待状态。细节：no max-buy-amount or max-sell-amount for 60 s on a rendered trade form',
  ]);
  expect(errors).toEqual([]);
});

for (const { name, sendBootstrapAfterMs, expected } of [
  {
    name: 'is alerted once when no Binance request carries its headers for a minute',
    sendBootstrapAfterMs: null,
    expected: ['币安请求头失效（币安自身接口请求）：自动杠杆重置、持仓检查和自动账户再平衡等直接调用币安接口的功能不可用。细节：no csrftoken in 0 /bapi/ requests for 60 s'],
  },
  { name: 'sees no header alert when Binance sends its first request within the minute', sendBootstrapAfterMs: 40_000, expected: [] },
]) {
  test(`user ${name}`, async ({ page }) => {
    // Given a signed-in trading page whose own /bapi/ request is held back, on a paused virtual clock.
    await installScenarioClock(page);
    const { errors } = await openUserscriptScenario(page, createCancelScenario({ host: { holdBootstrap: true } }));
    await pauseScenarioClock(page);

    // When route syncs run past the grace period, with or without Binance's first request.
    if (sendBootstrapAfterMs !== null) {
      await page.clock.runFor(sendBootstrapAfterMs);
      await page.evaluate(() => window.__BINANCE_FIXTURE__.sendBootstrap());
    }
    await page.clock.runFor(75_000 - (sendBootstrapAfterMs ?? 0));

    // Then the header break is reported only when no headers arrived.
    expect(await readAlertLines(page, '币安请求头')).toEqual(expected);
    expect(errors).toEqual([]);
  });
}

const NATIVE_PRIVATE_PATH = '/bapi/futures/v1/private/future/fixture/native-read';

for (const { name, signedOut, status, expected } of [
  {
    name: 'is alerted once when Binance accepts a csrftoken that is not derived from cr00',
    signedOut: false,
    status: 200,
    expected: ['币安请求头失效（csrftoken 与 cr00 会话 cookie 的对应关系）：自动杠杆重置、持仓检查和自动账户再平衡等直接调用币安接口的功能不可用。细节：'
      + NATIVE_PRIVATE_PATH + ' was accepted although csrftoken is not md5(cr00)'],
  },
  {
    name: 'is alerted once when Binance accepts a private request on a page without cr00',
    signedOut: true,
    status: 200,
    expected: ['币安请求头失效（csrftoken 与 cr00 会话 cookie 的对应关系）：自动杠杆重置、持仓检查和自动账户再平衡等直接调用币安接口的功能不可用。细节：'
      + NATIVE_PRIVATE_PATH + ' was accepted although 币安未登录：缺少 cr00 cookie'],
  },
  { name: 'sees no alert when a request signed for the previous session is refused', signedOut: false, status: 401, expected: [] },
]) {
  test(`user ${name}`, async ({ page }) => {
    // Given a signed-in trading page whose Binance private endpoint answers with the scenario's status.
    const { errors } = await openUserscriptScenario(page, createCancelScenario());
    await page.route('https://www.binance.com' + NATIVE_PRIVATE_PATH, route => route.fulfill({
      status, contentType: 'application/json', body: JSON.stringify({ success: status === 200 }),
    }));
    if (signedOut) await page.context().clearCookies({ name: 'cr00' });

    // When Binance sends two private requests signed for an earlier session.
    const statuses = await page.evaluate(async ({ path, csrftoken }) => {
      const send = () => fetch(path, { method: 'POST', headers: { csrftoken, lang: 'zh-CN' }, body: '{}' }).then(response => response.status);
      return [await send(), await send()];
    }, { path: NATIVE_PRIVATE_PATH, csrftoken: csrfTokenFor('previous-session') });

    // Then Binance's own requests pass through, and only an accepted mismatch is reported, once.
    expect(statuses).toEqual([status, status]);
    await expect.poll(() => readAlertLines(page, '币安请求头')).toEqual(expected);
    expect(errors).toEqual([]);
  });
}
