import { test, expect } from '../test.js';
import { createAccountRebalanceApi } from '../fixtures/account-rebalance-api.js';
import { createTransferApi, installTransferDialogHost } from '../fixtures/transfer-dialog-host.js';
import { FIXTURE_CSRF_TOKEN } from '../fixtures/binance-session.js';
import { REBALANCE_TARGET, allIn } from '../fixtures/usdt-allocation.js';
import { createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { openUserscriptScenario, readFixtureState } from '../helpers/userscript-page.js';
import { advanceClockUntil, installScenarioClock } from '../helpers/scenario-clock.js';
import { installSimulatedVisibility, setSimulatedVisibility } from '../helpers/simulated-visibility.js';

const DIALOG_ENDPOINTS = ['balance', 'get-asset-residual-deposit', 'transfer'];
const ALERT = '#jh-binance-dependency-alert';

/**
 * Serves the dialog from `transfers` and the script's own account calls from `account`, as the page
 * would: the dialog's wallet read carries `includeOption`, the script's does not. The default account
 * already matches the configured allocation, so no automatic rebalance restarts a batch.
 */
async function openTransferPage(page, balances, { accountBalances = REBALANCE_TARGET, dialog: dialogOptions = {}, sources = ['MAIN'] } = {}) {
  await installScenarioClock(page);
  const { errors } = await openUserscriptScenario(page, createCancelScenario());
  const transfers = createTransferApi({ balances });
  const account = createAccountRebalanceApi(accountBalances);
  await page.route('https://www.binance.com/bapi/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const body = request.postData() === null ? undefined : request.postDataJSON();
    const fromDialog = DIALOG_ENDPOINTS.includes(url.pathname.split('/').at(-1))
      && (url.pathname.endsWith('get-asset-residual-deposit') || url.searchParams.has('includeOption') || sources.includes(body?.kindType?.split('_')[0]));
    let response;
    if (fromDialog) response = await transfers.handle({ pathname: url.pathname, body });
    else if (account.supports(url.pathname)) response = account.handle({ pathname: url.pathname, method: request.method(), body, headers: await request.allHeaders() });
    else return route.fallback();
    return route.fulfill({ status: response.status, contentType: 'application/json', body: JSON.stringify(response.body) });
  });
  await page.evaluate(`(${installTransferDialogHost})(window, ${JSON.stringify({ ...dialogOptions, csrftoken: FIXTURE_CSRF_TOKEN })})`);
  const button = page.getByTestId('orderform-transfer-button');
  const dialog = page.locator('.transfer-warp');
  return {
    account, dialog, errors, transfers,
    /** Option/Alt+click leaves the confirmation to the user. */
    open: () => button.click({ modifiers: ['Alt'] }),
    /** A plain click lets the script confirm. */
    transfer: () => button.click(),
    /** The icon beside the available balance opens the same dialog. */
    transferWithIcon: () => page.locator('svg[aria-label="划转"]').click(),
    sent: () => transfers.state.requests.filter(({ endpoint }) => endpoint === 'transfer').map(({ body }) => body),
    button,
    close: () => dialog.locator('[data-close]').click(),
    source: dialog.locator('[role="combobox"]').first(),
    amount: dialog.locator('input'),
    available: dialog.locator('[data-available]'),
    option: (code) => dialog.locator(`[role="listbox"] >> nth=0`).locator(`[data-code="${code}"]`),
  };
}

const FUNDED = { MAIN: '10', CARD: '100', TOPTION: '30', FUTURE: '5' };

test('user who opens the dialog with Option transfers only after confirming each time', async ({ page }) => {
  // Given Spot holds 10 USDT.
  const host = await openTransferPage(page, FUNDED);

  // When the user opens the dialog with Option and waits.
  await host.open();
  await expect(host.amount).toHaveValue('2');
  await page.clock.runFor(6000);

  // Then nothing is sent until the user confirms.
  expect(host.transfers.count('transfer')).toBe(0);

  // When the user confirms, closes the dialog and opens it again.
  await host.dialog.locator('[data-confirm]').click();
  await expect(host.amount).toHaveValue('');
  await host.close();
  await host.open();

  // Then the remaining 8 USDT still offer the part of the initial 10.
  await expect(host.available).toHaveText('8 USDT');
  await expect(host.amount).toHaveValue('2');
  expect(host.transfers.state.requests.filter(({ endpoint }) => endpoint === 'transfer').map(({ body }) => body))
    .toEqual([{ asset: 'USDT', amount: '2', kindType: 'MAIN_FUTURE' }]);
  await expect(page.locator(ALERT)).toBeHidden();
  expect(host.errors).toEqual([]);
});

test('user with an empty Spot account gets Funding and one tenth of it', async ({ page }) => {
  // Given Spot is empty and Funding holds 100 USDT.
  const host = await openTransferPage(page, { ...FUNDED, MAIN: null });

  // When the dialog opens.
  await host.open();

  // Then Funding is selected with its own part.
  await expect(host.source).toHaveText('资金账户');
  await expect(host.amount).toHaveValue('10');
  expect(host.errors).toEqual([]);
});

test('user sees the loading text instead of zero while the balance is pending', async ({ page }) => {
  // Given a wallet response that has not arrived.
  const host = await openTransferPage(page, FUNDED);
  const release = host.transfers.hold('balance');

  // When the dialog opens.
  await host.open();

  // Then the number is visually replaced by the loading text.
  await expect(host.available).toHaveAttribute('data-jh-transfer-notice', '加载中…');
  await expect(host.available).toHaveCSS('visibility', 'hidden');
  expect(await host.available.evaluate((element) => {
    const { content, visibility } = getComputedStyle(element, '::after');
    return { content, visibility };
  })).toEqual({ content: '"加载中…"', visibility: 'visible' });

  // When the response arrives.
  release();

  // Then the native balance is visible again.
  await expect(host.available).not.toHaveAttribute('data-jh-transfer-notice');
  await expect(host.available).toHaveCSS('visibility', 'visible');
});

test('user keeps a typed amount and a chosen account', async ({ page }) => {
  // Given the balance is still loading.
  const host = await openTransferPage(page, { ...FUNDED, MAIN: '0' });
  const release = host.transfers.hold('balance');
  await host.open();

  // When the user types an amount before the balance arrives.
  await host.amount.pressSequentially('1');
  release();

  // Then neither the account nor the amount is changed.
  await expect(host.available).not.toHaveAttribute('data-jh-transfer-notice');
  await expect(host.source).toHaveText('现货');
  await expect(host.amount).toHaveValue('1');

  // When the user opens the dialog again and picks another account before the balance arrives.
  await host.close();
  const releaseAgain = host.transfers.hold('balance');
  await host.open();
  await host.option('TOPTION').click();
  releaseAgain();

  // Then that choice stays and its amount is left to the user.
  await expect(host.available).toHaveText('30 USDT');
  await expect(host.source).toHaveText('期权账户');
  await expect(host.amount).toHaveValue('');
});

test('user starts new parts after the account rebalance moved the funds', async ({ page }) => {
  // Given a flat account whose automatic rebalance will move funds, and stored batches from before it.
  const host = await openTransferPage(page, { ...FUNDED, MAIN: '8' }, { accountBalances: allIn('FUNDING') });
  await page.evaluate(async () => {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('fixture-account'));
    const id = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(`userscripts:transfer-batch:v1:${id}`, JSON.stringify({ version: 1, baselines: { MAIN: '10', TOPTION: '60' } }));
  });

  // When the automatic rebalance completes and the user opens the dialog.
  await page.clock.runFor(2000);
  await expect.poll(() => host.account.snapshot().balances).toEqual(REBALANCE_TARGET);
  await expect(page.locator('#jh-binance-auto-rebalance-status')).toHaveText('已自动进行账户再平衡');
  await host.open();

  // Then Spot restarts from its present 8 USDT.
  await expect(host.amount).toHaveValue('1.6');
  expect(host.errors).toEqual([]);
});

test('user sees the loading label on the same line as the text before it', async ({ page }) => {
  // Given the balance is loading in a row styled as Binance's (measured live on 2026-12-17).
  const host = await openTransferPage(page, FUNDED);
  const release = host.transfers.hold('balance');
  await page.addStyleTag({ content: `
    [data-row-copy] { position: fixed; left: 0; top: 60px; z-index: 99999; width: 300px; background: #fff; color: #000; }
    [data-row-copy] .flex-align { display: flex; align-items: center; font: 14px/22px sans-serif; }
    [data-row-copy] .transfer-available-tooltips-wrap { display: flex; align-items: center; margin-right: 4px; }
    [data-row-copy] .transfer-available-label { display: block; border-bottom: 0.555556px dashed; }
  ` });
  await host.open();
  await expect(host.available).toHaveAttribute('data-jh-transfer-notice', '加载中…');

  // When the row is drawn with the script's label and with the same words as Binance's own text.
  const draw = async (native) => {
    await page.evaluate((asText) => {
      document.querySelector('[data-row-copy]')?.remove();
      const copy = document.createElement('div');
      copy.dataset.rowCopy = '';
      copy.append(document.querySelector('.transfer-warp [data-available]').parentElement.cloneNode(true));
      const value = copy.querySelector('[data-available]');
      if (asText) {
        value.textContent = value.getAttribute('data-jh-transfer-notice');
        value.removeAttribute('data-jh-transfer-notice');
      }
      document.body.append(copy);
    }, native);
    return page.locator('[data-row-copy]').screenshot();
  };
  const [label, text] = [await draw(false), await draw(true)];
  await test.info().attach('label', { body: label, contentType: 'image/png' });
  await test.info().attach('text', { body: text, contentType: 'image/png' });

  // Then both look exactly the same.
  expect(label.equals(text)).toBe(true);
  release();
  expect(host.errors).toEqual([]);
});

const CLOSES = { dialog: { afterTransfer: 'close' } };
const SPOT_PART = { asset: 'USDT', amount: '2', kindType: 'MAIN_FUTURE' };
const STATUS = '#jh-binance-ladder-status';
const WARNING = '#jh-binance-transfer-warning';

test('user transfers one part per click without confirming', async ({ page }) => {
  // Given Spot holds 10 USDT and Binance closes the dialog after a transfer.
  const host = await openTransferPage(page, FUNDED, CLOSES);

  // When the user clicks the transfer button twice, waiting for each transfer.
  for (const parts of [1, 2]) {
    await host.transfer();
    await expect(host.dialog).toHaveCount(0);
    expect(host.sent()).toHaveLength(parts);
  }

  // Then each click moved one equal part and nothing else.
  await page.clock.runFor(10_000);
  expect(host.sent()).toEqual([SPOT_PART, SPOT_PART]);
  await expect(page.locator(ALERT)).toBeHidden();
  expect(host.errors).toEqual([]);
});

test('user transfers one part with one click on the transfer icon beside the available balance', async ({ page }) => {
  // Given Spot holds 10 USDT and Binance closes the dialog after a transfer.
  const host = await openTransferPage(page, FUNDED, CLOSES);

  // When the user clicks the transfer icon instead of the order form's button.
  await host.transferWithIcon();
  await expect(host.dialog).toHaveCount(0);

  // Then one equal part was confirmed without a second click.
  await page.clock.runFor(10_000);
  expect(host.sent()).toEqual([SPOT_PART]);
  await expect(page.locator(ALERT)).toBeHidden();
  expect(host.errors).toEqual([]);
});

test('user is alerted once when the transfer icon loses its transfer label for a minute', async ({ page }) => {
  // Given the order form's transfer button and its icon.
  const host = await openTransferPage(page, FUNDED);
  await page.clock.runFor(5_000);

  // When Binance renames the icon's label and route syncs keep missing it.
  await page.locator('svg[aria-label="划转"]').evaluate((icon) => icon.setAttribute('aria-label', 'move-funds'));
  await page.clock.runFor(55_000);
  const beforeMinute = await page.locator(ALERT).getAttribute('title');
  await page.clock.runFor(15_000);

  // Then nothing is reported within the grace period and the icon break is reported once after it.
  expect(beforeMinute ?? '').not.toContain('划转图标');
  const lines = ((await page.locator(ALERT).getAttribute('title')) ?? '').split('\n').filter((line) => line.startsWith('划转图标'));
  expect(lines).toEqual([
    "划转图标失效（图标的划转标签）：点「可用」旁的划转图标只会填好金额、不会自动确认；下单区的「划转」按钮不受影响。细节：0 visible svgs labelled as transfer beside the order form's transfer button for 60 s",
  ]);
  expect(host.errors).toEqual([]);
});

test('user with an empty Spot account transfers one tenth of Funding with one click', async ({ page }) => {
  // Given only Funding can pay, and Binance keeps the dialog open after a transfer.
  const host = await openTransferPage(page, { ...FUNDED, MAIN: null }, { sources: ['CARD'] });

  // When the user clicks the transfer button and the balances refresh afterwards.
  await host.transfer();
  await expect.poll(host.sent).toEqual([{ asset: 'USDT', amount: '10', kindType: 'CARD_FUTURE' }]);
  await page.clock.runFor(10_000);

  // Then the open dialog does not transfer again.
  await expect(host.available).toHaveText('90 USDT');
  await expect(host.amount).toHaveValue('');
  expect(host.sent()).toHaveLength(1);
  expect(host.errors).toEqual([]);
});

for (const [reason, act] of [
  ['presses a key', (page) => page.keyboard.press('Shift')],
  ['presses the mouse', (page) => page.mouse.click(5, 400)],
  ['waits longer than 20 seconds', (page) => page.clock.runFor(20_001)],
]) {
  test(`user who ${reason} while the balance loads confirms by hand`, async ({ page }) => {
    // Given a transfer whose balance is still loading.
    const host = await openTransferPage(page, FUNDED);
    const release = host.transfers.hold('balance');
    await host.transfer();
    await expect(host.available).toHaveAttribute('data-jh-transfer-notice', '加载中…');

    // When that happens before the balance arrives.
    await act(page);
    release();
    await expect(host.amount).toHaveValue('2');
    await page.clock.runFor(6000);

    // Then the filled amount waits for the user without an alert.
    expect(host.sent()).toEqual([]);
    await expect(page.locator(ALERT)).toBeHidden();
    await host.dialog.locator('[data-confirm]').click();
    await expect.poll(host.sent).toEqual([SPOT_PART]);
    expect(host.errors).toEqual([]);
  });
}

test('user confirms by hand when the transfer button was clicked by a script', async ({ page }) => {
  // Given a funded Spot account.
  const host = await openTransferPage(page, FUNDED);

  // When page code clicks the transfer button.
  await host.button.evaluate((button) => button.click());
  await expect(host.amount).toHaveValue('2');
  await page.clock.runFor(6000);

  // Then nothing is sent.
  expect(host.sent()).toEqual([]);
  expect(host.errors).toEqual([]);
});

test('user confirms by hand while another tab rebalances the account', async ({ page }) => {
  // Given another rebalance holds the account lock.
  const host = await openTransferPage(page, FUNDED);
  await page.evaluate(() => new Promise((ready) => {
    void navigator.locks.request('userscripts:usdt-account-operation:v1', () => { ready(); return new Promise(() => {}); });
  }));

  // When the user clicks the transfer button.
  await host.transfer();

  // Then the amount is filled in, the reason is shown and nothing is sent.
  await expect(page.locator(STATUS)).toHaveText('账户操作已阻止：其他标签页正在划转资金');
  await expect(host.amount).toHaveValue('2');
  await page.clock.runFor(6000);
  expect(host.sent()).toEqual([]);
  expect(host.errors).toEqual([]);
});

test('user can transfer again with one click after Binance rejected a transfer', async ({ page }) => {
  // Given Binance rejects the first transfer.
  const host = await openTransferPage(page, FUNDED);
  host.transfers.failNext('transfer', { status: 200, body: { success: false, message: 'denied' } });
  await host.transfer();
  await expect.poll(() => host.sent().length).toBe(1);
  await page.clock.runFor(6000);

  // When the user closes the dialog and clicks the transfer button again.
  expect(host.sent()).toHaveLength(1);
  await host.close();
  await host.transfer();

  // Then the rejection is not reported as an unfilled amount, and the second click transfers.
  await expect(page.locator('#jh-binance-ladder-status')).not.toContainText('划转金额未自动填写');
  await expect.poll(host.sent).toEqual([SPOT_PART, SPOT_PART]);
  expect(host.errors).toEqual([]);
});

test('user confirms the next transfer by hand after one with an unknown result', async ({ page }) => {
  // Given the server fails after it may have accepted the first transfer.
  const host = await openTransferPage(page, FUNDED);
  host.transfers.failNext('transfer', { status: 502, body: {} });
  await host.transfer();
  await expect(page.locator(WARNING)).toHaveText('划转结果未知，请核对余额；下次打开划转不会自动确认');
  await host.close();

  // When the user clicks the transfer button again.
  await host.transfer();
  await expect(host.amount).toHaveValue('2');
  await page.clock.runFor(6000);

  // Then that opening waits for the user, and the warning no longer announces it.
  expect(host.sent()).toHaveLength(1);
  await expect(page.locator(WARNING)).toBeHidden();

  // When the user closes it and clicks once more.
  await host.close();
  await host.transfer();

  // Then transfers are confirmed automatically again.
  await expect.poll(() => host.sent().length).toBe(2);
});

test('user who reopens the dialog while a transfer is unanswered confirms by hand', async ({ page }) => {
  // Given the first transfer was sent and Binance has not answered.
  const host = await openTransferPage(page, FUNDED);
  const release = host.transfers.hold('transfer');
  await host.transfer();
  await expect.poll(() => host.sent().length).toBe(1);

  // When the user closes the dialog and clicks the transfer button again.
  await host.close();
  await host.transfer();
  await expect(host.amount).toHaveValue('2');
  await page.clock.runFor(6000);

  // Then no second transfer is sent by itself.
  expect(host.sent()).toHaveLength(1);

  // When the first answer arrives and the user clicks once more.
  const answered = page.waitForResponse((response) => response.url().endsWith('/wallet/transfer'));
  release();
  await (await answered).finished();
  await host.close();
  await host.transfer();

  // Then transfers are confirmed automatically again.
  await expect.poll(() => host.sent().length).toBe(2);
  expect(host.errors).toEqual([]);
});

test('user who reopens the dialog while their own transfer is unanswered confirms by hand', async ({ page }) => {
  // Given the user confirmed a transfer by hand and Binance has not answered.
  const host = await openTransferPage(page, FUNDED);
  const release = host.transfers.hold('transfer');
  await host.open();
  await expect(host.amount).toHaveValue('2');
  await host.dialog.locator('[data-confirm]').click();
  await expect.poll(() => host.sent().length).toBe(1);

  // When the user closes the dialog and clicks the transfer button without Option.
  await host.close();
  await host.transfer();
  await expect(host.amount).toHaveValue('2');
  await page.clock.runFor(6000);

  // Then no second transfer is sent by itself.
  expect(host.sent()).toHaveLength(1);

  // When the answer stays away for 30 seconds.
  await page.clock.runFor(30_000);

  // Then the panel asks the user to check the balances.
  await expect(page.locator(WARNING)).toBeVisible();
  release();
  expect(host.errors).toEqual([]);
});

test('user still sees the unknown result after checking the balances in another tab', async ({ page }) => {
  // Given a flat account whose transfer ended with an unknown result.
  const host = await openTransferPage(page, FUNDED);
  host.transfers.failNext('transfer', { status: 502, body: {} });
  await host.transfer();
  await expect(page.locator(WARNING)).toBeVisible();

  // When the user leaves the page and returns, which restarts the automatic rebalance check.
  await installSimulatedVisibility(page);
  await setSimulatedVisibility(page, true);
  await page.clock.runFor(1000);
  await setSimulatedVisibility(page, false);
  await expect(page.locator('#jh-binance-auto-rebalance-status')).not.toHaveText('');
  await page.clock.runFor(6000);

  // Then the warning is still shown.
  await expect(page.locator(WARNING)).toHaveText('划转结果未知，请核对余额；下次打开划转不会自动确认');
});

test('user can change the amount and confirm by hand after the automatic click had no effect', async ({ page }) => {
  // Given Binance ignored the automatic click and the panel reported it.
  const host = await openTransferPage(page, FUNDED, { dialog: { confirm: 'ignores-first-click' } });
  await host.transfer();
  await expect(host.amount).toHaveValue('2');
  await page.clock.runFor(6000);
  await expect(page.locator(ALERT)).toBeVisible();

  // When the user enters another amount and confirms.
  await host.amount.fill('1');
  await host.dialog.locator('[data-confirm]').click();

  // Then exactly that transfer is sent.
  await expect.poll(host.sent).toEqual([{ ...SPOT_PART, amount: '1' }]);
  expect(host.errors).toEqual([]);
});

test('user sees only the Binance error when the account may not transfer', async ({ page }) => {
  // Given Binance shows a field error and keeps the confirm button inactive.
  const host = await openTransferPage(page, FUNDED, { dialog: { confirm: 'restricted' } });

  // When the user clicks the transfer button and the grace period passes.
  await host.transfer();
  await expect(host.amount).toHaveValue('2');
  await page.clock.runFor(6000);

  // Then the script neither sends a transfer nor reports a changed page.
  expect(host.sent()).toEqual([]);
  await expect(page.locator(ALERT)).toBeHidden();
  expect(host.errors).toEqual([]);
});

for (const [confirm, reason] of [
  ['wrong-amount', '自动确认的划转请求'],
  ['never-active', '确认按钮'],
  ['renamed', '确认按钮'],
  ['dead', '自动确认的划转请求'],
]) {
  test(`user sees an alert and no transfer leaves the page when the confirm button is ${confirm}`, async ({ page }) => {
    // Given Binance changed how its confirm button works.
    const host = await openTransferPage(page, FUNDED, { dialog: { confirm } });

    // When the user clicks the transfer button and the grace period passes.
    await host.transfer();
    await expect(host.available).toHaveText('10 USDT');
    await advanceClockUntil(page, () => page.locator(ALERT).isVisible(), 'the changed confirm button is reported');

    // Then the changed part is named and nothing was sent.
    await expect(page.locator(ALERT)).toBeVisible();
    await expect(page.locator(ALERT)).toHaveAttribute('title', new RegExp(reason));
    expect(host.sent()).toEqual([]);
    expect(host.errors).toEqual([]);
  });
}

test('user who still clicks where the confirm button was does not place an order after a transfer', async ({ page }) => {
  // Given a transfer that closed its dialog.
  const host = await openTransferPage(page, FUNDED, CLOSES);
  await page.evaluate(() => { const frozen = performance.now(); performance.now = () => frozen; });
  await host.transfer();
  await expect(host.dialog).toHaveCount(0);

  // When the next click lands on an orderbook price.
  await page.locator('#futuresOrderbook .bid-light.emit-price').first().click();

  // Then no order is sent and the panel says why.
  await expect(page.locator(STATUS)).toHaveText('单击下单未执行：确认弹窗刚自动关闭');
  expect((await readFixtureState(page)).events.filter(({ type }) => type === 'order-submitted')).toEqual([]);
  expect(host.errors).toEqual([]);
});
