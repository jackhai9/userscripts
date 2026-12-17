import { test, expect } from '../test.js';
import { createAccountRebalanceApi } from '../fixtures/account-rebalance-api.js';
import { createTransferApi, installTransferDialogHost } from '../fixtures/transfer-dialog-host.js';
import { REBALANCE_TARGET, allIn } from '../fixtures/usdt-allocation.js';
import { createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { openUserscriptScenario } from '../helpers/userscript-page.js';
import { installScenarioClock } from '../helpers/scenario-clock.js';

const DIALOG_ENDPOINTS = ['balance', 'get-asset-residual-deposit', 'transfer'];
const ALERT = '#jh-binance-dependency-alert';

/**
 * Serves the dialog from `transfers` and the script's own account calls from `account`, as the page
 * would: the dialog's wallet read carries `includeOption`, the script's does not. The default account
 * already matches the configured allocation, so no automatic rebalance restarts a batch.
 */
async function openTransferPage(page, balances, { accountBalances = REBALANCE_TARGET } = {}) {
  await installScenarioClock(page);
  const { errors } = await openUserscriptScenario(page, createCancelScenario());
  const transfers = createTransferApi({ balances });
  const account = createAccountRebalanceApi(accountBalances);
  await page.route('https://www.binance.com/bapi/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const body = request.postData() === null ? undefined : request.postDataJSON();
    const fromDialog = DIALOG_ENDPOINTS.includes(url.pathname.split('/').at(-1))
      && (url.pathname.endsWith('get-asset-residual-deposit') || url.searchParams.has('includeOption') || body?.kindType?.startsWith('MAIN_'));
    let response;
    if (fromDialog) response = await transfers.handle({ pathname: url.pathname, body });
    else if (account.supports(url.pathname)) response = account.handle({ pathname: url.pathname, method: request.method(), body, headers: request.headers() });
    else return route.fallback();
    return route.fulfill({ status: response.status, contentType: 'application/json', body: JSON.stringify(response.body) });
  });
  await page.evaluate(`(${installTransferDialogHost})(window)`);
  const dialog = page.locator('.transfer-warp');
  return {
    account, dialog, errors, transfers,
    open: () => page.getByTestId('orderform-transfer-button').click(),
    close: () => dialog.locator('[data-close]').click(),
    source: dialog.locator('[role="combobox"]').first(),
    amount: dialog.locator('input'),
    available: dialog.locator('[data-available]'),
    option: (code) => dialog.locator(`[role="listbox"] >> nth=0`).locator(`[data-code="${code}"]`),
  };
}

const FUNDED = { MAIN: '10', CARD: '100', TOPTION: '30', FUTURE: '5' };

test('user transfers the same Spot part twice and only after confirming each one', async ({ page }) => {
  // Given Spot holds 10 USDT.
  const host = await openTransferPage(page, FUNDED);

  // When the user opens the dialog and waits.
  await host.open();
  await expect(host.amount).toHaveValue('2');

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
  await expect(host.available).toHaveCSS('font-size', '0px');
  expect(await host.available.evaluate((element) => getComputedStyle(element, '::after').content)).toBe('"加载中…"');

  // When the response arrives.
  release();

  // Then the native balance is visible again.
  await expect(host.available).not.toHaveAttribute('data-jh-transfer-notice');
  await expect(host.available).toHaveCSS('font-size', '16px');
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
