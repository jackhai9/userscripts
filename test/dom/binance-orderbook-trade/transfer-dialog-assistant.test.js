import test from 'node:test';
import assert from 'node:assert/strict';

import { loadFixtureDom } from '../../helpers/dom.js';
import { createTransferApi, installTransferDialogHost } from '../../../e2e/binance-orderbook/fixtures/transfer-dialog-host.js';
import { FIXTURE_CSRF_TOKEN } from '../../../e2e/binance-orderbook/fixtures/binance-session.js';
import { createTransferDialogAssistant } from '../../../src/binance-orderbook-trade/transfer-dialog/assistant.js';
import { TRANSFER_MIN_SOURCE_USDT, TRANSFER_PREFILL_SPLITS } from '../../../src/binance-orderbook-trade/config.js';

const KEY = 'userscripts:transfer-batch:v1:fixture';
const RESIDUAL = 'get-asset-residual-deposit';

/** Lets every pending response, promise chain and mutation observer finish; no timer is advanced. */
async function settle() {
  for (let turn = 0; turn < 20; turn += 1) await new Promise(setImmediate);
}

/** Wires the real assistant between the modeled dialog and its API, on a manually advanced clock. */
function openPage(options = {}) {
  const { host = {}, readStorageKey = async () => KEY, stored = null, ...funds } = options;
  const dom = loadFixtureDom('<!doctype html><head></head><body></body>');
  dom.reconfigure({ url: 'https://www.binance.com/zh-CN/futures/BTCUSDT' });
  const { window } = dom;
  const api = createTransferApi(funds);
  const timers = new Map();
  let now = 0;
  let nextTimer = 0;
  window.setTimeout = (run, ms = 0) => { timers.set(++nextTimer, { run, at: now + ms }); return nextTimer; };
  window.clearTimeout = (id) => timers.delete(id);
  window.performance.now = () => now;
  const breaks = [];
  const errors = [];
  if (stored) window.localStorage.setItem(KEY, stored);
  const assistant = createTransferDialogAssistant({
    view: window, storage: window.localStorage, splits: TRANSFER_PREFILL_SPLITS, minimum: TRANSFER_MIN_SOURCE_USDT,
    readStorageKey, copy: { loading: () => '加载中…', failed: () => '读取失败' },
    onContractBreak: (entry) => breaks.push(entry), onUnknownTransfer: () => {}, onError: (error) => errors.push(error.message),
  });
  const deliver = async (url, init) => {
    const body = init.body === undefined ? undefined : JSON.parse(init.body);
    const result = await api.handle({ pathname: new URL(url, window.location.href).pathname, body });
    if (result.networkError) throw new TypeError(result.networkError);
    return new Response(JSON.stringify(result.body), { status: result.status });
  };
  window.fetch = (url, init = {}) => assistant.request({
    url, method: init.method ?? 'GET', body: init.body, send: () => deliver(url, init),
  });
  const { loadCoins } = installTransferDialogHost(window, { ...host, csrftoken: FIXTURE_CSRF_TOKEN });
  const query = (selector) => window.document.querySelector(`.transfer-warp ${selector}`);
  return {
    api, assistant, breaks, errors, loadCoins, window,
    open: () => window.document.querySelector('[data-testid="orderform-transfer-button"]').click(),
    close: () => query('[data-close]').click(),
    confirm: () => query('[data-confirm]').click(),
    async advance(ms) {
      now += ms;
      for (const [id, timer] of [...timers]) if (timer.at <= now) { timers.delete(id); timer.run(); }
      await settle();
    },
    batch: () => JSON.parse(window.localStorage.getItem(KEY))?.baselines ?? null,
    view: () => ({
      from: query('[role="combobox"]').textContent.trim(),
      available: query('[data-available]').textContent,
      notice: query('[data-available]').getAttribute('data-jh-transfer-notice'),
      amount: query('input').value,
    }),
  };
}

const FUNDED = { MAIN: '10', CARD: '100', TOPTION: '30', FUTURE: '5' };

test('user sees a loading label instead of zero until the balance and its part arrive', async () => {
  // Given a funded Spot account whose wallet response is still pending
  const page = openPage({ balances: FUNDED });
  const release = page.api.hold('balance');
  page.open();
  await settle();
  const loading = page.view();

  // When the wallet response arrives
  release();
  await settle();

  // Then the placeholder was never presented as the balance, and one fifth is filled in
  assert.deepEqual(loading, { from: '现货', available: '0 USDT', notice: '加载中…', amount: '' });
  assert.deepEqual(page.view(), { from: '现货', available: '10 USDT', notice: null, amount: '2' });
  assert.deepEqual([page.breaks, page.errors], [[], []]);
});

test('user gets the same part on every opening and then moves on to Funding', async () => {
  // Given Spot holds 10 and Funding 100
  const page = openPage({ balances: FUNDED });
  const filled = [];

  // When the user confirms the prefilled amount on six openings
  for (let opening = 0; opening < 6; opening += 1) {
    page.open();
    await settle();
    filled.push([page.view().from, page.view().amount]);
    page.confirm();
    await settle();
    page.close();
    await page.advance(1500);
  }

  // Then Spot drains in equal parts and Funding follows with one tenth
  assert.deepEqual(filled, [['现货', '2'], ['现货', '2'], ['现货', '2'], ['现货', '2'], ['现货', '2'], ['资金账户', '10']]);
  assert.deepEqual(page.batch(), { CARD: '100', TOPTION: '30' });
  assert.deepEqual([page.breaks, page.errors], [[], []]);
});

test('user reaches Options only after Spot and Funding are empty, in English too', async () => {
  // Given only Options holds USDT on an English page
  const page = openPage({ balances: { MAIN: null, CARD: '0.009', TOPTION: '30', FUTURE: '5' }, host: { labels: 'en' } });

  // When the dialog opens
  page.open();
  await settle();

  // Then Options is selected with one third, and the target stays unchanged
  assert.deepEqual(page.view(), { from: 'Options', available: '30 USDT', notice: null, amount: '10' });
  assert.equal(page.window.document.querySelectorAll('[role="combobox"]')[1].textContent.trim(), 'USDⓈ-M Futures');
});

test('user sees a real zero when every source account is empty', async () => {
  // Given no source holds USDT
  const page = openPage({ balances: { MAIN: null, CARD: '0', TOPTION: '0', FUTURE: '5' } });

  // When the dialog opens
  page.open();
  await settle();

  // Then the native zero is shown on the original account without an amount
  assert.deepEqual(page.view(), { from: '现货', available: '0 USDT', notice: null, amount: '' });
  assert.deepEqual(page.breaks, []);
});

test('user starts a new batch when the last part emptied the account before a smaller refill', async () => {
  // Given 2 left of a batch of 10
  const page = openPage({ balances: { ...FUNDED, MAIN: '2' }, stored: '{"version":1,"baselines":{"MAIN":"10"}}' });
  page.open();
  await settle();
  page.confirm();
  await settle();
  page.close();

  // When Spot is refilled to 8 before the dialog opens again
  page.api.state.balances.MAIN = '8';
  page.open();
  await settle();

  // Then the part comes from 8 rather than the finished batch
  assert.equal(page.view().amount, '1.6');
});

test('user is not offered a second amount while the dialog stays open after a transfer', async () => {
  // Given a confirmed transfer whose balance refresh has not arrived
  const page = openPage({ balances: FUNDED });
  page.open();
  await settle();
  page.confirm();
  await settle();
  const cleared = page.view();

  // When the refreshed balance arrives
  await page.advance(1500);

  // Then the native empty amount stays empty before and after the refresh
  assert.deepEqual([cleared.available, cleared.amount], ['10 USDT', '']);
  assert.deepEqual([page.view().available, page.view().amount], ['8 USDT', '']);
  assert.equal(page.api.count('transfer'), 1);
});

test('user waits for one deposit-limit request per opening instead of several', async () => {
  // Given one opening that already cached the wallets
  const page = openPage({ balances: FUNDED, residual: '1.5' });
  page.open();
  await settle();
  page.close();
  const before = page.api.count(RESIDUAL);

  // When the dialog opens again
  page.open();
  await settle();

  // Then its computations share one request and the limit caps the amount
  assert.equal(page.api.count(RESIDUAL) - before, 1);
  assert.deepEqual(page.view(), { from: '现货', available: '1.5 USDT', notice: null, amount: '1.5' });
});

test('user still gets the balance when the shared deposit-limit request fails', async () => {
  // Given cached wallets and one failing limit request of each kind
  const failures = [{ networkError: 'offline' }, { status: 500, body: {} }, { status: 200, body: { success: false, message: 'busy' } }];
  const results = [];

  // When the first request of an opening fails
  for (const failure of failures) {
    const page = openPage({ balances: FUNDED });
    page.open();
    await settle();
    page.close();
    page.api.failNext(RESIDUAL, failure);
    page.open();
    await settle();
    results.push(page.view());
  }

  // Then the dialog's own next request decides the balance
  assert.deepEqual(results, failures.map(() => ({ from: '现货', available: '10 USDT', notice: null, amount: '2' })));
});

test('user is told when the balance could not be read, and nothing is filled in', async () => {
  // Given a wallet request that fails
  const page = openPage({ balances: FUNDED });
  page.api.failNext('balance', { status: 502, body: {} });

  // When the dialog opens
  page.open();
  await settle();

  // Then the zero is replaced by the failure text
  assert.deepEqual(page.view(), { from: '现货', available: '0 USDT', notice: '读取失败', amount: '' });
});

test('user transferring to another account keeps the native dialog unchanged', async () => {
  // Given a dialog whose target is Earn
  const page = openPage({ balances: { ...FUNDED, MAIN: '0' }, host: { to: 'SAVING' } });

  // When it opens
  page.open();
  await settle();

  // Then neither source nor amount changes and no batch is stored
  assert.deepEqual(page.view(), { from: '现货', available: '0 USDT', notice: null, amount: '' });
  assert.equal(page.window.localStorage.getItem(KEY), null);
});

for (const [moment, hold] of [['after the part was filled in', false], ['while the balance loads', true]]) {
  test(`user who swaps the accounts ${moment} gets the native dialog without an alert`, async () => {
    // Given the dialog is open for a transfer into Futures.
    const page = openPage({ balances: FUNDED });
    const release = hold ? page.api.hold('balance') : () => {};
    page.open();
    await settle();

    // When the user swaps the direction and every response has arrived.
    page.window.document.querySelector('.transfer-warp [data-convert]').click();
    await settle();
    const swapped = page.view();
    release();
    await settle();
    await page.advance(20_000);

    // Then the Futures balance is shown natively and nothing is filled in or reported.
    assert.equal(swapped.notice, null);
    assert.deepEqual(page.view(), { from: 'U本位合约账户', available: '5 USDT', notice: null, amount: hold ? '' : '2' });
    assert.deepEqual([page.breaks, page.errors], [[], []]);

    // When the user swaps back.
    page.window.document.querySelector('.transfer-warp [data-convert]').click();
    await settle();

    // Then the balance of the first direction is readable again.
    assert.deepEqual([page.view().from, page.view().available, page.view().notice], ['现货', '10 USDT', null]);
    assert.deepEqual([page.breaks, page.errors], [[], []]);
  });
}

test('user keeps a usable dialog and sees one alert when Binance renames its structure', async () => {
  // Given a dialog whose amount field was renamed
  const page = openPage({ balances: FUNDED, host: { structure: 'renamed-amount' } });

  // When it opens twice
  page.open();
  await settle();
  const first = page.view();
  page.close();
  page.open();
  await settle();

  // Then the native balance remains and the break is reported once
  assert.deepEqual(first, { from: '现货', available: '10 USDT', notice: null, amount: '' });
  assert.deepEqual(page.breaks, [{ reason: 'dialog-structure', detail: 'transfer dialog lacks: amount input' }]);
});

test('user sees an alert when a wallet, source, balance or request no longer matches', async () => {
  // Given one page per broken contract
  const wallet = openPage({ balances: FUNDED });
  wallet.api.failNext('balance', { status: 200, body: { success: true, data: [{ accountType: 'MAIN', activate: true, assetBalances: [] }, { accountType: 'MAIN', activate: true, assetBalances: [] }] } });
  const source = openPage({ balances: { ...FUNDED, MAIN: '0' }, host: { sources: 'inactive' } });
  const balance = openPage({ balances: FUNDED });
  const release = balance.api.hold('balance');
  const request = openPage({ balances: FUNDED, host: { structure: 'renamed-dialog' } });

  // When each dialog is opened and its grace period passes
  wallet.open();
  source.open();
  balance.open();
  await settle();
  balance.window.document.querySelector('[data-available]').replaceChildren('-- USDT');
  release();
  request.open();
  await settle();
  for (const page of [wallet, source, balance, request]) {
    await page.advance(5000);
    await page.advance(5000);
  }

  // Then each names its own contract, and no amount is filled
  assert.deepEqual([wallet, source, balance, request].map(({ breaks }) => breaks.map(({ reason }) => reason)), [
    ['wallet-response'], ['source-select'], ['available-balance'], ['dialog-request'],
  ]);
  assert.deepEqual([wallet, source, balance].map((page) => [page.view().amount, page.view().notice]), [['', null], ['', null], ['', null]]);
});

test('user sees why the amount is missing when the account identity or stored batch is unusable', async () => {
  // Given an unreadable identity and a damaged batch record
  const identity = openPage({ balances: FUNDED, readStorageKey: async () => { throw new Error('identity unavailable'); } });
  const damaged = openPage({ balances: FUNDED, stored: '{"version":9}' });

  // When each dialog opens and the script rebalances afterwards
  for (const page of [identity, damaged]) {
    page.open();
    await settle();
  }
  damaged.assistant.resetAfterRebalance(KEY);

  // Then the balance is shown without an amount and the reason is reported, never thrown into the rebalance
  assert.deepEqual([identity, damaged].map((page) => [page.view().available, page.view().amount]), [['10 USDT', ''], ['10 USDT', '']]);
  assert.deepEqual(identity.errors, ['identity unavailable']);
  assert.deepEqual(damaged.errors, ['Invalid transfer batch record', 'Invalid transfer batch record']);
});

test('user starts from the new balances after the script rebalances with the dialog open', async () => {
  // Given an open dialog in a batch of 10 and Options in its own batch
  const page = openPage({ balances: { ...FUNDED, MAIN: '8', TOPTION: '20' }, stored: '{"version":1,"baselines":{"MAIN":"10","TOPTION":"30"}}' });
  page.open();
  await settle();
  const before = page.view().amount;
  page.close();

  // When the rebalance resets the batches and the dialog opens again
  page.assistant.resetAfterRebalance(KEY);
  page.open();
  await settle();

  // Then Spot restarts at 8 and Options keeps its batch
  assert.deepEqual([before, page.view().amount], ['2', '1.6']);
  assert.deepEqual(page.batch(), { MAIN: '8', CARD: '100', TOPTION: '30' });
});

test('user sees an alert instead of endless loading when the dialog never asks for the balance', async () => {
  // Given a dialog that only requests the deposit limit
  const page = openPage({ balances: FUNDED });
  const nativeFetch = page.window.fetch;
  page.open();
  await settle();
  page.close();
  await page.advance(10_000);
  page.window.fetch = (url, init) => (url.includes('wallet/balance') ? new Promise(() => {}) : nativeFetch(url, init));

  // When it stays open past the request grace period
  page.open();
  await settle();
  const loading = page.view().notice;
  await page.advance(3000);

  // Then the label goes away and the break names the missing request
  assert.equal(loading, '加载中…');
  assert.equal(page.view().notice, null);
  assert.deepEqual(page.breaks, [{ reason: 'dialog-request', detail: 'the dialog sent no wallet balance request' }]);
});

test('user closing the dialog while it loads sees no later alert', async () => {
  // Given a dialog whose balance never arrives in time
  const page = openPage({ balances: FUNDED });
  const release = page.api.hold('balance');
  page.open();
  await settle();

  // When the user closes it and every grace period passes before the response arrives
  page.close();
  await settle();
  await page.advance(10_000);
  release();
  await settle();

  // Then nothing is reported or stored
  assert.deepEqual([page.breaks, page.errors], [[], []]);
  assert.equal(page.window.localStorage.getItem(KEY), null);
});

test('user gets the amount on the first opening, whose coin field is still empty at first', async () => {
  // Given a freshly loaded page where the asset list arrives after both balance responses
  const page = openPage({ balances: FUNDED, host: { coins: 'pending' } });
  page.open();
  await settle();
  const loading = page.view();

  // When the asset list arrives
  page.loadCoins();
  await settle();

  // Then the wait was shown as loading, the part is filled in, and nothing is reported
  assert.deepEqual(loading, { from: '现货', available: '10 USDT', notice: '加载中…', amount: '' });
  assert.deepEqual(page.view(), { from: '现货', available: '10 USDT', notice: null, amount: '2' });
  assert.deepEqual([page.breaks, page.errors], [[], []]);
});

test('user sees an alert when the coin field has content without a recognizable coin', async () => {
  // Given a dialog whose coin markup was renamed
  const page = openPage({ balances: FUNDED, host: { coins: 'pending' } });
  page.open();
  await settle();

  // When the renamed coin appears
  page.loadCoins('<div class="renamed-coin">USDT</div>');
  await settle();

  // Then the break names the coin and no amount is filled
  assert.deepEqual(page.breaks, [{ reason: 'dialog-structure', detail: 'transfer dialog lacks: coin' }]);
  assert.deepEqual([page.view().amount, page.view().notice], ['', null]);
});

test('user whose click came before Binance was ready sees no alert and can click again', async () => {
  // Given a transfer button that Binance has not connected yet
  const page = openPage({ balances: FUNDED });
  const button = page.window.document.querySelector('[data-testid]');
  const ignore = (event) => event.stopImmediatePropagation();
  button.addEventListener('click', ignore, true);

  // When the first click opens nothing and a later click works
  page.open();
  await page.advance(5000);
  button.removeEventListener('click', ignore, true);
  page.open();
  await settle();

  // Then the amount is filled in without an alert
  assert.equal(page.view().amount, '2');
  assert.deepEqual([page.breaks, page.errors], [[], []]);
});

test('user sees the native balance and an alert when the coin field never fills', async () => {
  // Given a dialog whose asset list never arrives
  const page = openPage({ balances: FUNDED, host: { coins: 'pending' } });
  page.open();
  await settle();

  // When the wait for it ends
  await page.advance(19_999);
  const waiting = page.view().notice;
  await page.advance(1);

  // Then the label goes away, the break is named, and nothing was filled in
  assert.equal(waiting, '加载中…');
  assert.deepEqual(page.view(), { from: '现货', available: '10 USDT', notice: null, amount: '' });
  assert.deepEqual(page.breaks, [{ reason: 'dialog-structure', detail: 'the coin field stayed empty' }]);
});

test('user with an empty Spot account gets Funding on the first opening, once its option is selectable', async () => {
  // Given a freshly loaded page, whose source options stay inactive until Binance applies the balances
  const page = openPage({ balances: { ...FUNDED, MAIN: '0' } });
  const release = page.api.hold('balance');
  page.open();
  await settle();
  const options = () => Array.from(page.window.document.querySelector('[role="listbox"]').children, (option) => option.getAttribute('aria-disabled'));
  const before = options();

  // When the balances arrive
  release();
  await settle();

  // Then the script waited for the option, selected Funding and filled in one tenth
  assert.deepEqual([before, options()], [Array(4).fill('true'), Array(4).fill('false')]);
  assert.deepEqual(page.view(), { from: '资金账户', available: '100 USDT', notice: null, amount: '10' });
  await page.advance(10_000);
  assert.deepEqual([page.breaks, page.errors], [[], []]);
});

test('user clicking again while the dialog opens, or opening it late, sees no alert', async () => {
  // Given one page where the button is clicked twice, and one whose dialog sends its first request late
  const twice = openPage({ balances: FUNDED });
  const late = openPage({ balances: FUNDED });
  const button = late.window.document.querySelector('[data-testid]');
  const ignore = (event) => event.stopImmediatePropagation();
  button.addEventListener('click', ignore, true);

  // When the second click reaches the already open dialog
  twice.open();
  await settle();
  twice.window.document.querySelector('[data-testid]').addEventListener('click', ignore, true);
  twice.open();
  await twice.advance(5000);
  await twice.advance(5000);

  // When the dialog is already visible at the end of the click's grace period but asks for balances later
  late.open();
  const placeholder = late.window.document.createElement('div');
  placeholder.className = 'bn-modal transfer-warp';
  placeholder.innerHTML = '<div role="dialog"></div>';
  late.window.document.body.append(placeholder);
  await late.advance(5000);
  placeholder.remove();
  button.removeEventListener('click', ignore, true);
  late.open();
  await settle();
  await late.advance(5000);

  // Then both are filled in without an alert
  assert.deepEqual([twice.view().amount, late.view().amount], ['2', '2']);
  assert.deepEqual([twice.breaks, late.breaks], [[], []]);
});
