import { test, expect, reloadPageWithCoverage } from '../test.js';
import { ACCOUNT_PATHS, createAccountRebalanceApi } from '../fixtures/account-rebalance-api.js';
import { createCancelScenario, CURRENT_SYMBOL, ORDER_SETS } from '../scenarios/cancel-current-symbol.js';
import { openUserscriptScenario, readFixtureState } from '../helpers/userscript-page.js';
import { installScenarioClock, pauseScenarioClock } from '../helpers/scenario-clock.js';
import {
  REBALANCE_RATIO, REBALANCE_TARGET, REBALANCE_TOTAL, allIn, shiftedFromTarget, transferBody,
} from '../fixtures/usdt-allocation.js';

const PREFIX = 'userscripts:automatic-usdt-rebalance:v1:';
/** All USDT in Futures always plans one Funding and one Spot withdrawal for any valid allocation. */
const EXCESS = allIn('UMFUTURE');
const EXCESS_TRANSFERS = [
  transferBody(REBALANCE_TARGET.FUNDING, 'FUTURE_CARD'),
  transferBody(REBALANCE_TARGET.MAIN, 'FUTURE_MAIN'),
];
const AFTER_FIRST_EXCESS_TRANSFER = {
  FUNDING: REBALANCE_TARGET.FUNDING, MAIN: '0', UMFUTURE: String(REBALANCE_TOTAL - Number(REBALANCE_TARGET.FUNDING)),
};
const TARGET = REBALANCE_TARGET;
// Funding holds an eight-decimal surplus that Spot lacks while Futures is already on target.
const REPORTED_BALANCES = shiftedFromTarget({ FUNDING: '1.39319832', MAIN: '-1.39319832' });
const REPORTED_TARGET = REBALANCE_TARGET;
const transfers = api => api.snapshot().requests.filter(r => r.pathname === ACCOUNT_PATHS.transfer);

const skipReviewButton = page => page.getByRole('button', { name: '已核实，跳过本轮', exact: true });
const skippedStatus = '已核实，本轮已跳过自动再平衡';

async function episodeRecords(page) {
  return page.evaluate(prefix => Object.keys(localStorage).filter(k => k.startsWith(prefix))
    .map(k => JSON.parse(localStorage.getItem(k))), PREFIX);
}

async function episodes(page) {
  return (await episodeRecords(page)).map(record => record.status);
}

async function seedEpisode(page, record) {
  await page.evaluate(async ({ prefix, record }) => {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('fixture-account'));
    const accountKey = prefix + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(accountKey, JSON.stringify(record));
  }, { prefix: PREFIX, record });
}

async function openAutomatic(page, api) {
  await installScenarioClock(page);
  const loaded = await openUserscriptScenario(page, createCancelScenario({ orders: ORDER_SETS.current }));
  await pauseScenarioClock(page);
  await page.route('https://www.binance.com/bapi/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (!api.supports(url.pathname)) return route.fallback();
    expect(url.search).toBe(url.pathname === ACCOUNT_PATHS.wallets
      ? '?needBalanceDetail=true&quoteAsset=USDT' : '');
    const response = api.handle({ pathname: url.pathname, method: request.method(),
      body: request.postData() === null ? undefined : request.postDataJSON(), headers: request.headers() });
    await route.fulfill({ status: response.status, contentType: 'application/json', body: JSON.stringify(response.body) });
  });
  return loaded;
}

async function becomeFlat(page) {
  await page.evaluate(() => window.__BINANCE_FIXTURE__.setOrders([]));
  await page.clock.runFor(32);
  await page.clock.runFor(2000);
}

async function switchLocale(page, locale) {
  await page.evaluate(({ locale, symbol }) => {
    history.pushState({}, '', `/${locale}/futures/${symbol}`);
    window.__TM_CLOSE_LONG_DEBUG__.renderPanel();
  }, { locale, symbol: CURRENT_SYMBOL });
}

async function expectAutomaticStatus(page, text, title = text) {
  const status = page.locator('#jh-binance-auto-rebalance-status');
  await expect(status).toHaveText(text);
  await expect(status).toHaveAttribute('title', title);
}

test('user sees a localized account lock refusal without starting an order', async ({ page }) => {
  // Given another account operation holds the browser lock while orders prevent rebalancing.
  const api = createAccountRebalanceApi(EXCESS);
  await openAutomatic(page, api);
  await page.evaluate(() => new Promise(resolve => {
    navigator.locks.request('userscripts:usdt-account-operation:v1', () => new Promise(release => {
      window.__RELEASE_TRANSFER_LOCK__ = release;
      resolve();
    }));
  }));
  try {
    // When the user requests a ladder while that account operation is still pending.
    await page.getByRole('button', { name: '阶梯开多', exact: true }).click();

    // Then the refusal is Chinese and neither a trade nor transfer starts.
    const status = page.locator('#jh-binance-ladder-status');
    await expect(status).toHaveText('账户操作已阻止：其他标签页正在划转资金');
    await expect(status).toHaveAttribute('title', '账户操作已阻止：其他标签页正在划转资金');
    expect(transfers(api)).toEqual([]);
    expect((await readFixtureState(page)).events.filter(e => /order-submitted|cancel-requested/.test(e.type))).toEqual([]);

    // When the same refusal is retained through an English SPA route change.
    await switchLocale(page, 'en');

    // Then both text and tooltip translate without retrying the blocked operation.
    await expect(status).toHaveText('Account operation blocked: another tab is transferring funds');
    await expect(status).toHaveAttribute('title', 'Account operation blocked: another tab is transferring funds');
    expect(transfers(api)).toEqual([]);
    expect((await readFixtureState(page)).events.filter(e => /order-submitted|cancel-requested/.test(e.type))).toEqual([]);
  } finally {
    await page.evaluate(() => window.__RELEASE_TRANSFER_LOCK__());
  }
});

for (const action of ['ladder', 'single order']) {
  test(`user keeps this tab's automatic rebalance running when it refuses a ${action}`, async ({ page }) => {
    // Given this tab's automatic rebalance holds the account lock while its first transfer response is pending.
    const api = createAccountRebalanceApi(EXCESS);
    const { errors } = await openAutomatic(page, api);
    let releaseTransfer;
    const transferResponse = new Promise(resolve => { releaseTransfer = resolve; });
    await page.route('https://www.binance.com' + ACCOUNT_PATHS.transfer, async route => {
      await transferResponse;
      await route.fallback();
    });
    try {
      await becomeFlat(page);
      await expectAutomaticStatus(page, '自动再平衡中 · 1/2 笔');

      // When the user starts a trade during that transfer.
      if (action === 'ladder') await page.getByRole('button', { name: '阶梯开多', exact: true }).click();
      else await page.locator('#futuresOrderbook .bid-light').first().click();

      // Then the refusal names this tab's rebalance instead of another tab, and no order starts.
      const status = page.locator('#jh-binance-ladder-status');
      await expect(status).toHaveText('账户操作已阻止：本页正在进行账户再平衡');
      await expect(status).toHaveAttribute('title', '账户操作已阻止：本页正在进行账户再平衡');
      expect((await readFixtureState(page)).events.filter(e => /order-submitted|cancel-requested/.test(e.type))).toEqual([]);

      // When the page switches to English while the refusal is shown.
      await switchLocale(page, 'en');

      // Then the refusal and its tooltip translate, and the rebalance progress is kept.
      await expect(status).toHaveText('Account operation blocked: this tab is rebalancing the account');
      await expect(status).toHaveAttribute('title', 'Account operation blocked: this tab is rebalancing the account');
      await expectAutomaticStatus(page, 'Automatic USDT transfer 1/2');
      await switchLocale(page, 'zh-CN');
    } finally {
      releaseTransfer();
    }

    // When the held transfer response is delivered.
    await expect.poll(() => api.snapshot().balances).toEqual(TARGET);

    // Then the refused trade did not interrupt the plan: both transfers complete once and nothing traded.
    await expectAutomaticStatus(page, '已自动进行账户再平衡');
    expect(transfers(api)).toHaveLength(2);
    expect(await episodes(page)).toEqual(['consumed']);
    expect((await readFixtureState(page)).events.filter(e => /order-submitted|cancel-requested/.test(e.type))).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('user sees automatic rebalance status through SPA locale changes without repeating transfers', async ({ page }) => {
  // Given a Chinese account page with an external transfer response held pending.
  const api = createAccountRebalanceApi(EXCESS);
  const { errors } = await openAutomatic(page, api);
  let releaseTransfer;
  const transferResponse = new Promise(resolve => { releaseTransfer = resolve; });
  await page.route('https://www.binance.com' + ACCOUNT_PATHS.transfer, async route => {
    await transferResponse;
    await route.fallback();
  });

  try {
    // When the account first becomes empty before its qualification deadline.
    await page.evaluate(() => window.__BINANCE_FIXTURE__.setOrders([]));
    await page.clock.runFor(32);

    // Then the waiting status and tooltip use Chinese and no transfer has started.
    await expectAutomaticStatus(page, '自动再平衡：等待账户持续无持仓、无挂单');
    expect(transfers(api)).toEqual([]);

    // When the empty account qualifies and its first transfer waits for the response.
    await page.clock.runFor(2000);

    // Then the progress text and tooltip use the Chinese page language.
    await expectAutomaticStatus(page, '自动再平衡中 · 1/2 笔');
    expect(await episodes(page)).toEqual(['in_flight']);

    // When the same SPA page switches to English during the pending transfer.
    await switchLocale(page, 'en');

    // Then the rebuilt panel translates the retained progress and tooltip.
    await expectAutomaticStatus(page, 'Automatic USDT transfer 1/2');

    // When the same pending operation returns to the Chinese route.
    await switchLocale(page, 'zh-CN');

    // Then the retained progress returns to Chinese without a duplicate request.
    await expectAutomaticStatus(page, '自动再平衡中 · 1/2 笔');
    expect(transfers(api)).toEqual([]);

    // When the external response is released and the automatic plan completes.
    releaseTransfer();

    // Then both planned withdrawals complete once and retain a Chinese result.
    await expect.poll(() => api.snapshot().balances).toEqual(TARGET);
    await expectAutomaticStatus(page, '已自动进行账户再平衡');
    expect(transfers(api)).toHaveLength(2);
    expect(await episodes(page)).toEqual(['consumed']);

    // When the completed account page switches to English without reloading.
    await switchLocale(page, 'en');

    // Then the completed result and tooltip translate while the episode stays consumed.
    await expectAutomaticStatus(page, 'Account automatically rebalanced');
    expect(transfers(api)).toHaveLength(2);
    expect(await episodes(page)).toEqual(['consumed']);

    // When the completed account returns to Chinese and its watchdog advances.
    await switchLocale(page, 'zh-CN');
    await page.clock.runFor(5000);

    // Then the result returns to Chinese and no repeated allocation occurs.
    await expectAutomaticStatus(page, '已自动进行账户再平衡');
    expect(transfers(api)).toHaveLength(2);
    expect(api.snapshot().balances).toEqual(TARGET);
    expect(await episodes(page)).toEqual(['consumed']);
    expect(errors).toEqual([]);
  } finally {
    releaseTransfer();
  }
});

for (const diagnostic of [
  { name: 'unknown raw', zh: 'Fixture transfer refusal <unrecognized>', en: 'Fixture transfer refusal <unrecognized>' },
  { name: 'known localized', zh: '账户余额已变化，已停止账户再平衡', en: 'Account balances changed; account rebalance stopped' },
]) {
  test(`user retains ${diagnostic.name} diagnostics when automatic rebalance failure changes locale`, async ({ page }) => {
    // Given the external transfer endpoint refuses with a concrete diagnostic.
    const api = createAccountRebalanceApi(EXCESS);
    api.failNext(ACCOUNT_PATHS.transfer, { status: 200, body: { success: false, message: diagnostic.zh } });
    await openAutomatic(page, api);

    // When the automatic workflow attempts its first withdrawal.
    await becomeFlat(page);

    // Then the Chinese failure prefix preserves the diagnostic in text and tooltip.
    await expectAutomaticStatus(page, `自动再平衡已停止：${diagnostic.zh}`, diagnostic.zh);
    expect(transfers(api)).toHaveLength(1);
    expect(api.snapshot().balances).toEqual(EXCESS);
    expect(await episodes(page)).toEqual(['in_flight']);

    // When the failed account page switches to English without another transfer attempt.
    await switchLocale(page, 'en');

    // Then only known diagnostics translate and unknown details remain byte-for-byte intact.
    await expectAutomaticStatus(page, `Automatic USDT transfer stopped: ${diagnostic.en}`, diagnostic.en);
    expect(transfers(api)).toHaveLength(1);

    // When the same failed operation returns to the Chinese route.
    await switchLocale(page, 'zh-CN');

    // Then the original Chinese status returns without clearing the unresolved episode.
    await expectAutomaticStatus(page, `自动再平衡已停止：${diagnostic.zh}`, diagnostic.zh);
    expect(transfers(api)).toHaveLength(1);
    expect(await episodes(page)).toEqual(['in_flight']);
  });
}

/** Leaves the next `count` position requests unanswered so the userscript's own timeout aborts them. */
async function holdPositionRequests(page, count) {
  const held = [];
  let remaining = count;
  await page.route('https://www.binance.com' + ACCOUNT_PATHS.positions, async route => {
    if (remaining === 0) return route.fallback();
    remaining -= 1;
    held.push(route);
  });
  return {
    held: () => held.length,
    release: () => Promise.all(held.map(route => route.abort().catch(() => {}))),
  };
}

test('user sees the qualification retried once in the page language after a position request times out', async ({ page }) => {
  // Given an empty account whose first qualification position request never answers.
  const api = createAccountRebalanceApi(EXCESS);
  const { errors } = await openAutomatic(page, api);
  const positions = await holdPositionRequests(page, 1);

  try {
    // When the account qualifies and the position request reaches its 5-second timeout.
    await becomeFlat(page);
    await expect.poll(positions.held).toBe(1);
    await page.clock.runFor(5000);

    // Then the retry is announced in Chinese, then in English after a locale change, with no transfer yet.
    await expectAutomaticStatus(page, '自动再平衡：Binance 请求超时，3 秒后重试');
    await switchLocale(page, 'en');
    await expectAutomaticStatus(page, 'Automatic USDT transfer: Binance request timed out; retrying in 3s');
    await switchLocale(page, 'zh-CN');
    expect(transfers(api)).toEqual([]);

    // When the retry runs and the position request answers.
    await page.clock.runFor(3000);

    // Then the automatic allocation completes once.
    await expect.poll(() => api.snapshot().balances).toEqual(TARGET);
    await expectAutomaticStatus(page, '已自动进行账户再平衡');
    expect(transfers(api).map(r => r.body)).toEqual(EXCESS_TRANSFERS);
    expect(errors).toEqual([]);
  } finally {
    await positions.release();
  }
});

test('user sees a localized failed qualification after the retried position request also times out', async ({ page }) => {
  // Given an empty account whose qualification position requests never answer.
  const api = createAccountRebalanceApi(EXCESS);
  const { errors } = await openAutomatic(page, api);
  const positions = await holdPositionRequests(page, 2);

  try {
    // When both the first check and its single retry time out.
    await becomeFlat(page);
    await expect.poll(positions.held).toBe(1);
    await page.clock.runFor(5000);
    await expectAutomaticStatus(page, '自动再平衡：Binance 请求超时，3 秒后重试');
    await page.clock.runFor(3000);
    await expect.poll(positions.held).toBe(2);
    await expectAutomaticStatus(page, '自动再平衡：等待账户持续无持仓、无挂单');
    await page.clock.runFor(5000);

    // Then the failure reads as a timeout in the page language and nothing is transferred or retried again.
    await expectAutomaticStatus(page, '自动再平衡资格检查失败：Binance 请求超时', 'Binance 请求超时');
    await switchLocale(page, 'en');
    await expectAutomaticStatus(page, 'Automatic USDT eligibility check failed: Binance request timed out', 'Binance request timed out');
    await page.clock.runFor(10000);
    expect(positions.held()).toBe(2);
    expect(transfers(api)).toEqual([]);
    expect(api.snapshot().balances).toEqual(EXCESS);
    expect(errors).toEqual([]);
  } finally {
    await positions.release();
  }
});

test('user sees a localized timeout instead of the browser abort text when an automatic transfer request times out', async ({ page }) => {
  // Given a qualified empty account whose first transfer request never answers.
  const api = createAccountRebalanceApi(EXCESS);
  const { errors } = await openAutomatic(page, api);
  const held = [];
  await page.route('https://www.binance.com' + ACCOUNT_PATHS.transfer, route => { held.push(route); });

  try {
    // When the transfer request reaches its timeout.
    await becomeFlat(page);
    await expect.poll(() => held.length).toBe(1);
    await page.clock.runFor(5000);

    // Then the stop reason is the localized timeout in both page languages, and the episode stays unresolved.
    await expectAutomaticStatus(page, '自动再平衡已停止：Binance 请求超时', 'Binance 请求超时');
    await switchLocale(page, 'en');
    await expectAutomaticStatus(page, 'Automatic USDT transfer stopped: Binance request timed out', 'Binance request timed out');
    expect(await episodes(page)).toEqual(['in_flight']);
    expect(held).toHaveLength(1);
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(held.map(route => route.abort().catch(() => {})));
  }
});

test('user automatically withdraws excess once after a stable empty account without a confirmation dialog', async ({ page }) => {
  // Given all funds are in Futures while a native order blocks qualification.
  const api = createAccountRebalanceApi(EXCESS);
  const { errors } = await openAutomatic(page, api);

  // When the account becomes flat and stays empty for the qualification window.
  await becomeFlat(page);

  // Then only Futures withdrawals occur and the episode is durably consumed.
  await expect.poll(() => api.snapshot().balances).toEqual(TARGET);
  await expect.poll(() => episodes(page)).toEqual(['consumed']);
  expect(transfers(api).map(r => r.body)).toEqual(EXCESS_TRANSFERS);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await readFixtureState(page)).events.filter(e => /order-submitted|cancel-requested/.test(e.type))).toEqual([]);
  expect(errors).toEqual([]);

  // When the user reloads after every planned transfer and balance has been confirmed.
  await reloadPageWithCoverage(page);
  await becomeFlat(page);

  // Then the completed result survives without repeating a transfer.
  await expectAutomaticStatus(page, '已自动进行账户再平衡');
  expect(await episodeRecords(page)).toEqual([
    { version: 1, status: 'consumed', outcome: 'automatic_completed' },
  ]);
  expect(transfers(api)).toHaveLength(2);
  expect(api.snapshot().balances).toEqual(TARGET);
});

test('user automatically corrects Funding and Spot allocation when Futures is already on target', async ({ page }) => {
  // Given the reported account has excess Funding and a matching Spot deficit while Futures is on target.
  const api = createAccountRebalanceApi(REPORTED_BALANCES);
  const { errors } = await openAutomatic(page, api);

  // When native orders clear and the account stays empty for one millisecond less than two seconds.
  await page.evaluate(() => window.__BINANCE_FIXTURE__.setOrders([]));
  await page.clock.runFor(1999);

  // Then the stability gate keeps every balance untouched and does not expose a premature manual action.
  await expectAutomaticStatus(page, '自动再平衡：等待账户持续无持仓、无挂单');
  await expect(page.locator('[data-usdt-rebalance]')).toBeHidden();
  expect(transfers(api)).toEqual([]);
  expect(api.snapshot().balances).toEqual(REPORTED_BALANCES);

  // When the final millisecond qualifies the flat account through fresh API responses.
  await page.clock.runFor(1);

  // Then one exact Funding-to-Spot transfer reaches the complete allocation without a dialog or a trade.
  await expect.poll(() => api.snapshot().balances).toEqual(REPORTED_TARGET);
  await expectAutomaticStatus(page, '已自动进行账户再平衡');
  expect(transfers(api).map(request => request.body)).toEqual([
    { asset: 'USDT', amount: '1.39319832', kindType: 'CARD_MAIN' },
  ]);
  expect(await episodeRecords(page)).toEqual([
    { version: 1, status: 'consumed', outcome: 'automatic_completed' },
  ]);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await readFixtureState(page)).events.filter(event => /order-submitted|cancel-requested/.test(event.type))).toEqual([]);

  // When the user reloads and the same empty episode passes the full qualification window again.
  await reloadPageWithCoverage(page);
  await becomeFlat(page);

  // Then the automatic completion remains durable without repeating the reserve correction.
  await expectAutomaticStatus(page, '已自动进行账户再平衡');
  expect(await episodeRecords(page)).toEqual([
    { version: 1, status: 'consumed', outcome: 'automatic_completed' },
  ]);
  expect(transfers(api)).toHaveLength(1);
  expect(api.snapshot().balances).toEqual(REPORTED_TARGET);
  expect((await readFixtureState(page)).events.filter(event => /order-submitted|cancel-requested/.test(event.type))).toEqual([]);

  // When the completed episode's watchdog advances and the user requests the manual account plan.
  await page.clock.runFor(5000);
  await page.locator('[data-usdt-rebalance]').click();

  // Then the public manual workflow reports an already balanced account without another transfer to confirm.
  await expect(page.locator('#jh-binance-ladder-status')).toHaveText(`USDT 已按 ${REBALANCE_RATIO} 分配`);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(transfers(api)).toHaveLength(1);
  expect(api.snapshot().balances).toEqual(REPORTED_TARGET);
  expect(errors).toEqual([]);
});

for (const allocation of [
  {
    name: 'Spot excess to Funding when Futures is on target',
    before: shiftedFromTarget({ FUNDING: '-1', MAIN: '1' }),
    expectedTransfers: [transferBody('1', 'MAIN_CARD')],
  },
  {
    name: 'Funding and Futures excess to Spot',
    before: shiftedFromTarget({ FUNDING: '0.5', MAIN: '-2', UMFUTURE: '1.5' }),
    expectedTransfers: [transferBody('0.5', 'CARD_MAIN'), transferBody('1.5', 'FUTURE_MAIN')],
  },
  {
    name: 'Spot and Futures excess to Funding',
    before: shiftedFromTarget({ FUNDING: '-2', MAIN: '1.5', UMFUTURE: '0.5' }),
    expectedTransfers: [transferBody('1.5', 'MAIN_CARD'), transferBody('0.5', 'FUTURE_CARD')],
  },
]) {
  test(`user automatically transfers ${allocation.name}`, async ({ page }) => {
    // Given a globally flat account can reach the complete allocation without replenishing Futures.
    const api = createAccountRebalanceApi(allocation.before);
    const { errors } = await openAutomatic(page, api);

    // When the native account clears its last order and completes the qualification window.
    await becomeFlat(page);

    // Then the actual transfer requests reach every target once and preserve the completed episode.
    await expect.poll(() => api.snapshot().balances).toEqual(TARGET);
    await expectAutomaticStatus(page, '已自动进行账户再平衡');
    expect(transfers(api).map(request => request.body)).toEqual(allocation.expectedTransfers);
    expect(await episodeRecords(page)).toEqual([
      { version: 1, status: 'consumed', outcome: 'automatic_completed' },
    ]);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect((await readFixtureState(page)).events.filter(event => /order-submitted|cancel-requested/.test(event.type))).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('user restores the complete allocation after a loss only once per empty episode', async ({ page }) => {
  // Given a Futures loss left it below its allocation while Funding and Spot hold the difference.
  const below = shiftedFromTarget({ FUNDING: '1.5', MAIN: '0.5', UMFUTURE: '-2' });
  const api = createAccountRebalanceApi(below);
  await openAutomatic(page, api);

  // When the globally flat account completes its automatic qualification window.
  await becomeFlat(page);

  // Then Funding and Spot replenish Futures exactly once and the complete allocation is confirmed.
  await expect.poll(() => api.snapshot().balances).toEqual(TARGET);
  await expectAutomaticStatus(page, '已自动进行账户再平衡');
  expect(transfers(api).map(request => request.body)).toEqual([
    transferBody('1.5', 'CARD_FUTURE'),
    transferBody('0.5', 'MAIN_FUTURE'),
  ]);
  expect(await episodeRecords(page)).toEqual([
    { version: 1, status: 'consumed', outcome: 'automatic_completed' },
  ]);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await readFixtureState(page)).events.filter(event => /order-submitted|cancel-requested/.test(event.type))).toEqual([]);

  // When an external transfer changes balances and the user reloads the same empty episode.
  api.setBalances(EXCESS);
  await reloadPageWithCoverage(page);
  await becomeFlat(page);
  await expect(page.locator('[data-usdt-rebalance]')).toBeEnabled();

  // Then reloading never creates a second automatic execution entitlement.
  await expectAutomaticStatus(page, '已自动进行账户再平衡');
  expect(await episodeRecords(page)).toEqual([
    { version: 1, status: 'consumed', outcome: 'automatic_completed' },
  ]);
  expect(transfers(api)).toHaveLength(2);
  expect(api.snapshot().balances).toEqual(EXCESS);

  // When the retained completion is displayed in English.
  await switchLocale(page, 'en');

  // Then the historical completion translates without another replenishment or withdrawal.
  await expectAutomaticStatus(page, 'Account automatically rebalanced');
  expect(api.snapshot().balances).toEqual(EXCESS);
  expect(transfers(api)).toHaveLength(2);
});

/** A held response that the scenario releases explicitly; `seen` resolves once the request arrives. */
function heldResponse() {
  let release;
  let markSeen;
  const released = new Promise(resolve => { release = resolve; });
  const seen = new Promise(resolve => { markSeen = resolve; });
  return { released, seen, release, markSeen };
}

test('user keeps a pending qualification when the activity observation ends during it', async ({ page }) => {
  // Given an already balanced account whose automatic episode has been consumed once.
  const api = createAccountRebalanceApi(TARGET);
  await openAutomatic(page, api);
  await becomeFlat(page);
  await expectAutomaticStatus(page, '自动再平衡：无需划转');

  // When a reload with orders starts the activity observation and its final identity read is held,
  const observationIdentity = heldResponse();
  const qualificationPositions = heldResponse();
  let identityReadsAfterReload = 0;
  let holdNextPositions = false;
  await page.route('https://www.binance.com' + ACCOUNT_PATHS.identity, async route => {
    identityReadsAfterReload += 1;
    if (identityReadsAfterReload === 2) {
      observationIdentity.markSeen();
      await observationIdentity.released;
    }
    await route.fallback();
  });
  await page.route('https://www.binance.com' + ACCOUNT_PATHS.positions, async route => {
    if (holdNextPositions) {
      holdNextPositions = false;
      qualificationPositions.markSeen();
      await qualificationPositions.released;
    }
    await route.fallback();
  });
  await reloadPageWithCoverage(page);
  await observationIdentity.seen;
  // the account becomes flat and its qualification waits for the position response,
  await page.evaluate(() => window.__BINANCE_FIXTURE__.setOrders([]));
  holdNextPositions = true;
  await page.clock.runFor(32);
  await page.clock.runFor(2000);
  await qualificationPositions.seen;
  // and the observation completes before that response arrives.
  observationIdentity.release();
  await settleAccountObservations(page);
  qualificationPositions.release();

  // Then the pending qualification still reports the consumed episode without another window or transfer.
  await expectAutomaticStatus(page, '本轮不再自动执行账户再平衡');
  expect(await episodeRecords(page)).toEqual([{ version: 1, status: 'consumed' }]);
  expect(transfers(api)).toEqual([]);
  expect(api.snapshot().balances).toEqual(TARGET);
});

test('user sees a localized no-transfer result for an already balanced automatic episode', async ({ page }) => {
  // Given all three accounts already hold the exact full allocation.
  const api = createAccountRebalanceApi(TARGET);
  await openAutomatic(page, api);

  // When the account becomes empty and qualifies for its automatic check.
  await becomeFlat(page);

  // Then the Chinese result explains that no transfer was needed without marking a completed transfer.
  await expectAutomaticStatus(page, '自动再平衡：无需划转');
  expect(transfers(api)).toEqual([]);
  expect(api.snapshot().balances).toEqual(TARGET);
  expect(await episodeRecords(page)).toEqual([{ version: 1, status: 'consumed' }]);

  // When the same no-transfer result is displayed in English.
  await switchLocale(page, 'en');

  // Then both the status and tooltip translate without moving any balance.
  await expectAutomaticStatus(page, 'Automatic account rebalance: no transfer needed');
  expect(transfers(api)).toEqual([]);
  expect(api.snapshot().balances).toEqual(TARGET);

  // When the user reloads the same already consumed episode.
  await reloadPageWithCoverage(page);
  await becomeFlat(page);

  // Then the episode stays protected without inventing a successful financial operation.
  await expectAutomaticStatus(page, 'No further automatic rebalance in this round');
  expect(await episodeRecords(page)).toEqual([{ version: 1, status: 'consumed' }]);
  expect(api.snapshot().balances).toEqual(TARGET);
  expect(transfers(api)).toEqual([]);
});

for (const episode of [
  {
    name: 'status-only consumed',
    record: { version: 1, status: 'consumed' },
    expectedStatus: '本轮不再自动执行账户再平衡',
  },
  {
    name: 'completed automatic',
    record: { version: 1, status: 'consumed', outcome: 'automatic_completed' },
    expectedStatus: '已自动进行账户再平衡',
  },
]) {
  test(`user keeps misallocated balances unchanged for a stored ${episode.name} episode`, async ({ page }) => {
    // Given an earlier episode is consumed while the current Funding and Spot balances need correction.
    const api = createAccountRebalanceApi(REPORTED_BALANCES);
    await openAutomatic(page, api);
    await seedEpisode(page, episode.record);

    // When the current script observes the same empty episode with the stored record.
    await becomeFlat(page);

    // Then the stored outcome is preserved and no new allocation runs without verified account activity.
    await expectAutomaticStatus(page, episode.expectedStatus);
    expect(await episodeRecords(page)).toEqual([episode.record]);
    expect(transfers(api)).toEqual([]);
    expect(api.snapshot().balances).toEqual(REPORTED_BALANCES);
  });
}

test('user sees a localized refusal for an invalid persisted completion outcome', async ({ page }) => {
  // Given a stored completion marker conflicts with its in-flight protection.
  const api = createAccountRebalanceApi(EXCESS);
  await openAutomatic(page, api);
  await page.evaluate(async prefix => {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('fixture-account'));
    const accountKey = prefix + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(accountKey, JSON.stringify({ version: 1, status: 'in_flight', outcome: 'automatic_completed' }));
  }, PREFIX);

  // When the script reads the conflicting record on the Chinese route.
  await becomeFlat(page);

  // Then the refusal explains the invalid result without moving funds or resetting the record.
  await expectAutomaticStatus(page, '自动再平衡已停止：自动再平衡结果记录无效', '自动再平衡结果记录无效');
  expect(await episodeRecords(page)).toEqual([
    { version: 1, status: 'in_flight', outcome: 'automatic_completed' },
  ]);
  expect(transfers(api)).toEqual([]);

  // When the same refusal is retained on the English route.
  await switchLocale(page, 'en');

  // Then both its text and tooltip translate without retrying the refused action.
  await expectAutomaticStatus(page, 'Automatic USDT transfer stopped: Invalid automatic rebalance episode outcome', 'Invalid automatic rebalance episode outcome');
  expect(transfers(api)).toEqual([]);
});

test('user does not see a manual rebalance reported as an automatic completion after reload', async ({ page }) => {
  // Given the automatic episode is already consumed and the user reviews a manual plan.
  const api = createAccountRebalanceApi(allIn('FUNDING'));
  await openAutomatic(page, api);
  await seedEpisode(page, { version: 1, status: 'consumed' });
  await becomeFlat(page);
  await expectAutomaticStatus(page, '本轮不再自动执行账户再平衡');
  await page.clock.runFor(32);
  await expect(page.locator('[data-usdt-rebalance]')).toBeVisible();
  await page.locator('[data-usdt-rebalance]').click();
  const dialog = page.getByRole('dialog', { name: '账户再平衡' });
  await expect(dialog).toBeVisible();

  // When the user confirms the complete manual allocation.
  await dialog.getByRole('button', { name: '确认再平衡', exact: true }).click();

  // Then the manual result reaches its target without an automatic completion marker.
  await expect(page.locator('#jh-binance-ladder-status')).toHaveText('账户再平衡已完成 · 2/2 笔');
  expect(await episodeRecords(page)).toEqual([{ version: 1, status: 'consumed' }]);
  expect(api.snapshot().balances).toEqual(TARGET);
  expect(transfers(api)).toHaveLength(2);

  // When the user reloads the same account episode.
  await reloadPageWithCoverage(page);
  await becomeFlat(page);

  // Then no automatic completion or duplicate transfer is reported.
  await expectAutomaticStatus(page, '本轮不再自动执行账户再平衡');
  expect(transfers(api)).toHaveLength(2);
});

test('user sees automatic completion only after the final transferred balance is confirmed', async ({ page }) => {
  // Given the only planned transfer will be acknowledged before its balance is published.
  const before = shiftedFromTarget({ MAIN: '-1', UMFUTURE: '1' });
  const api = createAccountRebalanceApi(before, { commitTransfers: false });
  await openAutomatic(page, api);

  // When the server accepts the transfer while its wallet still has the old balance.
  await becomeFlat(page);
  await expect.poll(() => api.snapshot().pendingTransfers).toBe(1);
  await expect.poll(() => api.snapshot().requests.filter(r => r.pathname === ACCOUNT_PATHS.wallets).length).toBe(3);

  // Then the result remains pending and cannot carry a completed marker.
  await expectAutomaticStatus(page, '自动再平衡中 · 1/1 笔');
  expect(await episodeRecords(page)).toEqual([{ version: 1, status: 'in_flight', attemptId: expect.stringMatching(/^[a-f0-9-]{36}$/) }]);
  expect(api.snapshot().balances).toEqual(before);

  // When the authoritative balance publishes the accepted transfer.
  api.commitPendingTransfers();
  await page.clock.runFor(1000);

  // Then the complete result is shown and persisted only after the balance matches.
  await expectAutomaticStatus(page, '已自动进行账户再平衡');
  expect(await episodeRecords(page)).toEqual([
    { version: 1, status: 'consumed', outcome: 'automatic_completed' },
  ]);
  expect(api.snapshot().balances).toEqual(TARGET);
  expect(transfers(api)).toHaveLength(1);
});

test('user does not see partial automatic transfers reported as completed after reload', async ({ page }) => {
  // Given the next account check will fail after the first transfer has committed.
  const api = createAccountRebalanceApi(EXCESS);
  await openAutomatic(page, api);
  await page.route('https://www.binance.com' + ACCOUNT_PATHS.transfer, async route => {
    const response = api.handle({ pathname: ACCOUNT_PATHS.transfer, method: 'POST', body: route.request().postDataJSON(), headers: route.request().headers() });
    api.failNext(ACCOUNT_PATHS.identity, { status: 401, body: { success: false } });
    await route.fulfill({ status: response.status, contentType: 'application/json', body: JSON.stringify(response.body) });
  });

  // When the automatic plan stops between the first and second transfer.
  await becomeFlat(page);

  // Then a confirmed partial transfer does not claim the whole plan completed.
  await expectAutomaticStatus(page, '自动再平衡已停止：Binance 登录态已失效', 'Binance 登录态已失效');
  expect(api.snapshot().balances).toEqual(AFTER_FIRST_EXCESS_TRANSFER);
  expect(await episodeRecords(page)).toEqual([{ version: 1, status: 'consumed' }]);
  expect(transfers(api)).toHaveLength(1);

  // When the user reloads the partially processed episode.
  await reloadPageWithCoverage(page);
  await becomeFlat(page);

  // Then the result remains non-successful and the remaining transfer is not retried.
  await expectAutomaticStatus(page, '本轮不再自动执行账户再平衡');
  expect(transfers(api)).toHaveLength(1);
  expect(api.snapshot().balances).toEqual(AFTER_FIRST_EXCESS_TRANSFER);
});

for (const kind of ['basic', 'conditional']) {
  test(`user keeps funds when an authoritative other-symbol ${kind} order is missing from native counters`, async ({ page }) => {
    // Given an API order exists even though the visible counters will show zero.
    const api = createAccountRebalanceApi(EXCESS);
    api.setOrders({ basic: [], conditional: [], [kind]: [{ symbol: 'BTCUSDT' }] });
    await openAutomatic(page, api);

    // When native counters qualify but fresh all-symbol order reads disagree.
    await becomeFlat(page);

    // Then the server-side order prevents every transfer.
    await expect.poll(() => api.snapshot().requests.filter(r => r.pathname === ACCOUNT_PATHS.conditionalOrders).length).toBeGreaterThan(0);
    await expect(page.locator('[data-usdt-rebalance]')).toBeEnabled();
    expect(transfers(api)).toEqual([]);
    expect(api.snapshot().balances).toEqual(EXCESS);
  });
}

for (const allocation of [
  {
    name: 'Futures withdrawals',
    before: EXCESS,
    target: TARGET,
    expectedTransfers: EXCESS_TRANSFERS,
  },
  {
    name: 'Funding-to-Spot correction',
    before: REPORTED_BALANCES,
    target: REPORTED_TARGET,
    expectedTransfers: [{ asset: 'USDT', amount: '1.39319832', kindType: 'CARD_MAIN' }],
  },
]) {
  test(`user receives ${allocation.name} only once across two simultaneous currency tabs`, async ({ page, context }) => {
    // Given two pages share one browser storage partition and the same account balances.
    const api = createAccountRebalanceApi(allocation.before);
    const firstLoaded = await openAutomatic(page, api);
    await page.clock.resume();
    const second = await context.newPage();
    const secondLoaded = await openAutomatic(second, api);

    // When both pages qualify for the same empty account at the same time.
    await Promise.all([page, second].map(tab => tab.evaluate(() => window.__BINANCE_FIXTURE__.setOrders([]))));
    await page.clock.runFor(2032);
    await second.clock.runFor(2032);

    // Then shared locking and durable state permit exactly one complete allocation across both pages.
    await expect.poll(() => api.snapshot().balances).toEqual(allocation.target);
    await expectAutomaticStatus(page, '已自动进行账户再平衡');
    await expectAutomaticStatus(second, '已自动进行账户再平衡');
    expect(transfers(api).map(request => request.body)).toEqual(allocation.expectedTransfers);
    expect(await episodeRecords(page)).toEqual([
      { version: 1, status: 'consumed', outcome: 'automatic_completed' },
    ]);
    expect(await episodeRecords(second)).toEqual([
      { version: 1, status: 'consumed', outcome: 'automatic_completed' },
    ]);
    expect((await readFixtureState(page)).events.filter(event => /order-submitted|cancel-requested/.test(event.type))).toEqual([]);
    expect((await readFixtureState(second)).events.filter(event => /order-submitted|cancel-requested/.test(event.type))).toEqual([]);
    expect(firstLoaded.errors).toEqual([]);
    expect(secondLoaded.errors).toEqual([]);
  });
}

test('user qualifies again only after independently verified new account activity', async ({ page }) => {
  // Given the first automatic episode has completed both transfers.
  const api = createAccountRebalanceApi(EXCESS);
  await openAutomatic(page, api);
  await becomeFlat(page);
  // A bare consumed status also marks the plan before and between transfers.
  await expect.poll(() => episodeRecords(page)).toEqual([
    { version: 1, status: 'consumed', outcome: 'automatic_completed' },
  ]);
  expect(transfers(api)).toHaveLength(2);

  // When a new server-side order is observed before its later removal.
  api.setOrders({ basic: [{ symbol: 'BTCUSDT' }], conditional: [] });
  await page.evaluate(orders => window.__BINANCE_FIXTURE__.setOrders(orders), ORDER_SETS.other);
  await page.clock.runFor(32);
  await expect.poll(() => episodes(page)).toEqual(['active']);
  expect(await episodeRecords(page)).toEqual([{ version: 1, status: 'active' }]);
  api.setOrders({ basic: [], conditional: [] });
  api.setBalances(EXCESS);
  await becomeFlat(page);

  // Then this distinct empty episode performs its own single allocation.
  await expect.poll(() => transfers(api).length).toBe(4);
  await expect.poll(() => episodes(page)).toEqual(['consumed']);
  expect(api.snapshot().balances).toEqual(TARGET);
});

test('user qualifies again when brief verified activity ends during its observation', async ({ page }) => {
  // Given the first automatic episode has completed both transfers.
  const api = createAccountRebalanceApi(EXCESS);
  await openAutomatic(page, api);
  await becomeFlat(page);
  await expect.poll(() => episodeRecords(page)).toEqual([
    { version: 1, status: 'consumed', outcome: 'automatic_completed' },
  ]);
  expect(transfers(api)).toHaveLength(2);

  // When a new order is verified by the activity observation and its final identity read is held,
  const finalIdentity = heldResponse();
  let identityReads = 0;
  await page.route('https://www.binance.com' + ACCOUNT_PATHS.identity, async route => {
    identityReads += 1;
    if (identityReads === 2) {
      finalIdentity.markSeen();
      await finalIdentity.released;
    }
    await route.fallback();
  });
  api.setOrders({ basic: [{ symbol: 'BTCUSDT' }], conditional: [] });
  await page.evaluate(orders => window.__BINANCE_FIXTURE__.setOrders(orders), ORDER_SETS.other);
  await page.clock.runFor(32);
  await finalIdentity.seen;
  // the order is cancelled and the account becomes flat before that observation completes,
  api.setOrders({ basic: [], conditional: [] });
  api.setBalances(EXCESS);
  await page.evaluate(() => window.__BINANCE_FIXTURE__.setOrders([]));
  finalIdentity.release();
  await settleAccountObservations(page);
  // and the account stays flat for the full qualification window.
  await page.clock.runFor(32);
  await page.clock.runFor(2000);

  // Then the verified activity rearms the episode and the new empty episode performs its own allocation.
  await expect.poll(() => transfers(api).length).toBe(4);
  await expect.poll(() => episodes(page)).toEqual(['consumed']);
  expect(api.snapshot().balances).toEqual(TARGET);
});

async function completeFirstAutomaticEpisode(page) {
  const api = createAccountRebalanceApi(EXCESS);
  await openAutomatic(page, api);
  await becomeFlat(page);
  await expect.poll(() => episodeRecords(page)).toEqual([
    { version: 1, status: 'consumed', outcome: 'automatic_completed' },
  ]);
  expect(transfers(api)).toHaveLength(2);
  await settleAccountObservations(page);
  return api;
}

async function placeOtherSymbolOrder(page, api) {
  api.setOrders({ basic: [{ symbol: 'BTCUSDT' }], conditional: [] });
  await page.evaluate(orders => window.__BINANCE_FIXTURE__.setOrders(orders), ORDER_SETS.other);
  await page.clock.runFor(32);
}

async function cancelOrdersAndQualify(page, api) {
  api.setOrders({ basic: [], conditional: [] });
  api.setBalances(EXCESS);
  await page.evaluate(() => window.__BINANCE_FIXTURE__.setOrders([]));
  await page.clock.runFor(32);
  await page.clock.runFor(2000);
}

test('user qualifies again after an order placed while another tab held the account lock', async ({ page }) => {
  // Given the first automatic episode has completed and another tab holds the account lock exclusively,
  const api = await completeFirstAutomaticEpisode(page);
  await page.evaluate(() => new Promise(resolve => {
    navigator.locks.request('userscripts:usdt-account-operation:v1', () => new Promise(release => {
      window.__RELEASE_OTHER_TAB_LOCK__ = release;
      resolve();
    }));
  }));

  // When an order appears during that hold, rests after the other tab releases the lock,
  await placeOtherSymbolOrder(page, api);
  await page.evaluate(() => window.__RELEASE_OTHER_TAB_LOCK__());
  await settleAccountObservations(page);
  await page.clock.runFor(5000);
  // and is later cancelled so the account stays flat for the full qualification window.
  await cancelOrdersAndQualify(page, api);

  // Then that activity rearms the episode and the new empty episode performs its own allocation.
  await expect.poll(() => transfers(api).length).toBe(4);
  await expect.poll(() => episodes(page)).toEqual(['consumed']);
  expect(api.snapshot().balances).toEqual(TARGET);
});

test('user qualifies again after an order placed while an automatic transfer was in flight', async ({ page }) => {
  // Given an empty account whose first automatic transfer response is held,
  const api = createAccountRebalanceApi(EXCESS);
  await openAutomatic(page, api);
  const firstTransfer = heldResponse();
  let transferRequests = 0;
  await page.route('https://www.binance.com' + ACCOUNT_PATHS.transfer, async route => {
    transferRequests += 1;
    if (transferRequests === 1) {
      firstTransfer.markSeen();
      await firstTransfer.released;
    }
    await route.fallback();
  });
  await becomeFlat(page);
  await firstTransfer.seen;

  // When an order appears before that transfer completes, the plan stops at its next account check,
  await placeOtherSymbolOrder(page, api);
  firstTransfer.release();
  await settleAccountObservations(page);
  expect(transfers(api)).toHaveLength(1);
  // and the resting order is later cancelled so the account stays flat for the full qualification window.
  await page.clock.runFor(5000);
  api.setOrders({ basic: [], conditional: [] });
  await page.evaluate(() => window.__BINANCE_FIXTURE__.setOrders([]));
  await page.clock.runFor(32);
  await page.clock.runFor(2000);

  // Then that order rearms the episode and the new empty episode completes the allocation.
  await expect.poll(() => transfers(api).length).toBe(2);
  await expect.poll(() => episodes(page)).toEqual(['consumed']);
  expect(api.snapshot().balances).toEqual(TARGET);
});

test('user qualifies again after an order placed while an earlier observation found the account flat', async ({ page }) => {
  // Given the first automatic episode has completed,
  const api = await completeFirstAutomaticEpisode(page);
  const firstIdentity = heldResponse();
  const finalIdentity = heldResponse();
  let identityReads = 0;
  await page.route('https://www.binance.com' + ACCOUNT_PATHS.identity, async route => {
    identityReads += 1;
    if (identityReads === 1) {
      firstIdentity.markSeen();
      await firstIdentity.released;
    }
    if (identityReads === 2) {
      finalIdentity.markSeen();
      await finalIdentity.released;
    }
    await route.fallback();
  });
  // and a brief order starts an observation but is cancelled before its authoritative snapshot.
  await placeOtherSymbolOrder(page, api);
  await firstIdentity.seen;
  api.setOrders({ basic: [], conditional: [] });
  await page.evaluate(() => window.__BINANCE_FIXTURE__.setOrders([]));
  await page.clock.runFor(32);
  firstIdentity.release();
  await finalIdentity.seen;

  // When a new order appears after that flat snapshot but before the observation completes,
  await placeOtherSymbolOrder(page, api);
  finalIdentity.release();
  await settleAccountObservations(page);
  await page.clock.runFor(5000);
  // and is later cancelled so the account stays flat for the full qualification window.
  await cancelOrdersAndQualify(page, api);

  // Then the later order rearms the episode and the new empty episode performs its own allocation.
  await expect.poll(() => transfers(api).length).toBe(4);
  await expect.poll(() => episodes(page)).toEqual(['consumed']);
  expect(api.snapshot().balances).toEqual(TARGET);
});

const identityRequests = api => api.snapshot().requests.filter(request => request.pathname === ACCOUNT_PATHS.identity);

async function seedRawEpisode(page, account, value) {
  await page.evaluate(async ({ prefix, account, value }) => {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(account));
    localStorage.setItem(prefix + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join(''), value);
  }, { prefix: PREFIX, account, value });
}

/** An observation holds or awaits the shared account lock until its requests settle. */
async function settleAccountObservations(page) {
  await expect.poll(() => page.evaluate(async () => {
    const { held, pending } = await navigator.locks.query();
    return [...held, ...pending].filter(lock => lock.name === 'userscripts:usdt-account-operation:v1').length;
  })).toBe(0);
}

for (const episode of [
  { name: 'no stored episode', account: null, value: null, requestsIdentity: false },
  { name: 'a stored active episode', account: 'fixture-account', value: '{"version":1,"status":"active"}', requestsIdentity: false },
  { name: 'an unresolved transfer with an attempt ID', account: 'fixture-account',
    value: '{"version":1,"status":"in_flight","attemptId":"0d138c51-c5c4-428e-b0c0-1b5120b05a69"}', requestsIdentity: false },
  { name: 'an unrecognized stored record', account: 'fixture-account', value: '{"version":1,"status":"active","note":true}', requestsIdentity: true },
  { name: 'a consumed episode of another account', account: 'other-account', value: '{"version":1,"status":"consumed"}', requestsIdentity: true },
]) {
  test(`user ${episode.requestsIdentity ? 'still verifies' : 'skips'} account identity on trading activity with ${episode.name}`, async ({ page }) => {
    // Given an account with open orders and the stored automatic episode state.
    const api = createAccountRebalanceApi(EXCESS);
    const loaded = await openAutomatic(page, api);
    await page.clock.runFor(32);
    await settleAccountObservations(page);
    if (episode.value !== null) await seedRawEpisode(page, episode.account, episode.value);
    const before = identityRequests(api).length;
    const storedBefore = await page.evaluate(prefix => Object.fromEntries(Object.keys(localStorage)
      .filter(key => key.startsWith(prefix)).map(key => [key, localStorage.getItem(key)])), PREFIX);

    // When the open-order counters change repeatedly during trading.
    await page.evaluate(orders => window.__BINANCE_FIXTURE__.setOrders(orders), ORDER_SETS.both);
    await page.clock.runFor(32);
    await settleAccountObservations(page);
    await page.evaluate(orders => window.__BINANCE_FIXTURE__.setOrders(orders), ORDER_SETS.other);
    await page.clock.runFor(32);
    await settleAccountObservations(page);

    // Then identity is requested only when a stored record could change, and stored state stays intact.
    expect(identityRequests(api).length > before).toBe(episode.requestsIdentity);
    expect(await page.evaluate(prefix => Object.fromEntries(Object.keys(localStorage)
      .filter(key => key.startsWith(prefix)).map(key => [key, localStorage.getItem(key)])), PREFIX)).toEqual(storedBefore);
    expect(loaded.errors).toEqual([]);
  });
}

test('user never repeats a transfer with an unknown response after reloading', async ({ page }) => {
  // Given the server commits a transfer but its response is lost.
  const api = createAccountRebalanceApi(EXCESS);
  await openAutomatic(page, api);
  let interrupted = false;
  await page.route('https://www.binance.com' + ACCOUNT_PATHS.transfer, async route => {
    if (interrupted) return route.fallback();
    interrupted = true;
    api.handle({ pathname: ACCOUNT_PATHS.transfer, method: 'POST', body: route.request().postDataJSON(), headers: route.request().headers() });
    await route.abort('failed');
  });

  // When the first transfer response fails after the server has moved funds.
  await becomeFlat(page);

  // Then the pending record survives and no second transfer is attempted.
  await expect.poll(() => episodes(page)).toEqual(['in_flight']);
  await expect(page.locator('[data-usdt-rebalance]')).toBeEnabled();
  expect(transfers(api)).toHaveLength(1);
  expect(api.snapshot().balances).toEqual(AFTER_FIRST_EXCESS_TRANSFER);
  await expect(skipReviewButton(page)).toBeVisible();

  // When the user reloads the page with the unresolved operation.
  await reloadPageWithCoverage(page);
  await becomeFlat(page);
  await expectAutomaticStatus(page, '自动再平衡已阻止：请先核实上次划转结果');

  // Then no automatic retry can duplicate the unknown transaction.
  expect(transfers(api)).toHaveLength(1);
  expect(await episodes(page)).toEqual(['in_flight']);
});

test('user keeps funds when the account identity indicates portfolio margin', async ({ page }) => {
  // Given this account does not satisfy the ordinary Futures mode contract.
  const api = createAccountRebalanceApi(EXCESS);
  api.setIdentity({ userId: 'portfolio-fixture', isExistFutureAccount: true, isPortfolioMarginRetailUser: true });
  await openAutomatic(page, api);

  // When the visible account becomes flat.
  await becomeFlat(page);

  // Then the unverified account mode is refused before any wallet transfer.
  await expectAutomaticStatus(page, '自动再平衡已停止：账户身份或模式不受支持或尚未核实', '账户身份或模式不受支持或尚未核实');
  expect(transfers(api)).toEqual([]);
  expect(await episodes(page)).toEqual([]);
});

test('user completes automatic allocation after another account observer releases its shared lock', async ({ page }) => {
  // Given an independent observer owns the same real browser shared lock.
  const api = createAccountRebalanceApi(EXCESS);
  await openAutomatic(page, api);
  await page.evaluate(() => new Promise(resolve => {
    navigator.locks.request('userscripts:usdt-account-operation:v1', { mode: 'shared' }, () => new Promise(release => {
      window.__RELEASE_ACCOUNT_OBSERVER__ = release;
      resolve();
    }));
  }));

  // When the flat qualification window expires while that observer is still running.
  await becomeFlat(page);
  await expect.poll(() => page.evaluate(async () => (await navigator.locks.query()).pending
    .filter(lock => lock.name === 'userscripts:usdt-account-operation:v1').length)).toBe(1);

  // Then no transfer starts before exclusive ownership is available.
  expect(transfers(api)).toEqual([]);

  // When the observer releases its lock without another counter change.
  await page.evaluate(() => window.__RELEASE_ACCOUNT_OBSERVER__());

  // Then the waiting operation reacquires fresh evidence and completes exactly once.
  await expect.poll(() => api.snapshot().balances).toEqual(TARGET);
  await expect.poll(() => episodes(page)).toEqual(['consumed']);
  expect(transfers(api)).toHaveLength(2);
});

test('user cannot auto-transfer from a copy-trading query route', async ({ page }) => {
  // Given a regular account page switches to the native copy-trading query mode.
  const api = createAccountRebalanceApi(EXCESS);
  await openAutomatic(page, api);
  await page.evaluate(() => history.replaceState(null, '', location.pathname + '?cl=public'));

  // When its native account counters become empty.
  await becomeFlat(page);

  // Then the unverified route is refused before any transfer.
  await expectAutomaticStatus(page, '自动再平衡已停止：自动划转仅支持普通 U 本位合约账户', '自动划转仅支持普通 U 本位合约账户');
  expect(transfers(api)).toEqual([]);
  expect(api.snapshot().balances).toEqual(EXCESS);
});

test('user sees a paused automatic check when new orders invalidate a pending transfer lock', async ({ page }) => {
  // Given another operation owns the lock while this flat account waits for access.
  const api = createAccountRebalanceApi(EXCESS);
  await openAutomatic(page, api);
  await page.evaluate(() => new Promise(resolve => {
    navigator.locks.request('userscripts:usdt-account-operation:v1', () => new Promise(release => {
      window.__RELEASE_TRANSFER_LOCK__ = release;
      resolve();
    }));
  }));
  await becomeFlat(page);
  await expectAutomaticStatus(page, '自动再平衡：等待账户操作完成');

  // When a new native order invalidates the pending flat qualification.
  await page.evaluate(orders => window.__BINANCE_FIXTURE__.setOrders(orders), ORDER_SETS.current);
  await page.clock.runFor(32);
  await page.evaluate(() => window.__RELEASE_TRANSFER_LOCK__());

  // Then the obsolete request is cancelled and the visible waiting state ends.
  await expectAutomaticStatus(page, '自动再平衡已暂停：执行条件已变化');
  await expect.poll(() => page.evaluate(async () => (await navigator.locks.query()).pending.length)).toBe(0);
  expect(transfers(api)).toEqual([]);
  expect(api.snapshot().balances).toEqual(EXCESS);
});

test('user skips the reviewed transfer on both tabs and rebalances only after new activity', async ({ page, context }) => {
  // Given two currency tabs show the same unresolved transfer from an earlier session.
  const api = createAccountRebalanceApi(EXCESS);
  await openAutomatic(page, api);
  await seedEpisode(page, { version: 1, status: 'in_flight' });
  await becomeFlat(page);
  await expect(skipReviewButton(page)).toBeVisible();
  await page.clock.resume();
  const second = await context.newPage();
  await openAutomatic(second, api);
  await becomeFlat(second);
  await expect(skipReviewButton(second)).toBeVisible();

  // When the user acknowledges the reviewed episode in the first tab.
  await skipReviewButton(page).click();

  // Then both tabs show the skipped result without sending a transfer, even after reload.
  for (const tab of [page, second]) {
    await expectAutomaticStatus(tab, skippedStatus);
    await expect(skipReviewButton(tab)).toBeHidden();
  }
  expect(await episodeRecords(page)).toEqual([{ version: 1, status: 'consumed',
    outcome: 'reviewed_skipped', reviewId: expect.stringMatching(/^[a-f0-9-]{36}$/) }]);
  await second.close();
  await reloadPageWithCoverage(page);
  await becomeFlat(page);
  await expectAutomaticStatus(page, skippedStatus);
  expect(transfers(api)).toEqual([]);

  // When the account acquires a new open order and subsequently becomes flat again.
  api.setOrders({ basic: [{ symbol: CURRENT_SYMBOL }], conditional: [] });
  await page.evaluate(orders => window.__BINANCE_FIXTURE__.setOrders(orders), ORDER_SETS.current);
  await page.clock.runFor(32);
  await expect.poll(() => episodes(page)).toEqual(['active']);
  api.setOrders({ basic: [], conditional: [] });
  await becomeFlat(page);

  // Then the new episode completes the allocation exactly once.
  await expectAutomaticStatus(page, '已自动进行账户再平衡');
  expect(transfers(api).map(r => r.body)).toEqual(EXCESS_TRANSFERS);
});

test('user cannot skip an unresolved transfer belonging to a different account', async ({ page }) => {
  // Given a known blocked account and a second account awaiting its own review.
  const api = createAccountRebalanceApi(EXCESS);
  await openAutomatic(page, api);
  const record = { version: 1, status: 'blocked' };
  await seedEpisode(page, record);
  await seedRawEpisode(page, 'other-account', JSON.stringify(record));
  await becomeFlat(page);
  await expect(skipReviewButton(page)).toBeVisible();

  // When the account identity changes before the old button is clicked.
  api.setIdentity({ userId: 'other-account', isExistFutureAccount: true, isPortfolioMarginRetailUser: false });
  await skipReviewButton(page).click();

  // Then the status reports the account change and both records remain unresolved.
  await expect(page.locator('#jh-binance-auto-rebalance-status')).toContainText('账户身份已变化');
  expect(await episodes(page)).toEqual(['blocked', 'blocked']);
  expect(transfers(api)).toEqual([]);
});

test('user cannot use an old review to skip a newer attempt on the same account', async ({ page }) => {
  // Given the review button is bound to an earlier unresolved transfer.
  const api = createAccountRebalanceApi(EXCESS);
  await openAutomatic(page, api);
  await seedEpisode(page, { version: 1, status: 'in_flight', attemptId: '0d138c51-c5c4-428e-b0c0-1b5120b05a69' });
  await becomeFlat(page);
  await expect(skipReviewButton(page)).toBeVisible();

  // When storage already contains a newer attempt before the old UI receives a notification.
  const newer = { version: 1, status: 'in_flight', attemptId: '2aca63f7-699a-450b-8d29-1845ad9c2ddd' };
  await seedEpisode(page, newer);
  await skipReviewButton(page).click();

  // Then the new attempt survives unchanged and the obsolete review button disappears.
  await expectAutomaticStatus(page, '待核实的划转记录已变化');
  await expect(skipReviewButton(page)).toBeHidden();
  expect(await episodeRecords(page)).toEqual([newer]);
  expect(transfers(api)).toEqual([]);
});

test('user can retry a reviewed skip after a busy account lock without queuing a transfer', async ({ page }) => {
  // Given a blocked account with another operation holding the account lock.
  const api = createAccountRebalanceApi(EXCESS);
  await openAutomatic(page, api);
  await seedEpisode(page, { version: 1, status: 'blocked' });
  await becomeFlat(page);
  await expect(skipReviewButton(page)).toBeVisible();
  await page.evaluate(() => new Promise(ready => {
    navigator.locks.request('userscripts:usdt-account-operation:v1', () => new Promise(release => {
      window.__RELEASE_REVIEW_LOCK__ = release;
      ready();
    }));
  }));

  // When the user tries to skip before the other operation finishes.
  await skipReviewButton(page).click();

  // Then the account stays blocked until the user clicks again after the lock becomes free.
  await expectAutomaticStatus(page, '账户操作进行中，请稍后再点击跳过');
  expect(await episodes(page)).toEqual(['blocked']);
  await page.evaluate(() => window.__RELEASE_REVIEW_LOCK__());
  await settleAccountObservations(page);
  await skipReviewButton(page).click();
  await expectAutomaticStatus(page, skippedStatus);
  expect(transfers(api)).toEqual([]);
});

for (const [name, initial, record, expected] of [
  ['an unresolved transfer', { version: 1, status: 'consumed' },
    { version: 1, status: 'in_flight' }, '自动再平衡已阻止：请先核实上次划转结果'],
  ['a reviewed skip', { version: 1, status: 'consumed' },
    { version: 1, status: 'consumed', outcome: 'reviewed_skipped', reviewId: 'a1a11ea9-e21e-4e67-bca2-966629f4772a' }, skippedStatus],
  ['a second reviewed skip', { version: 1, status: 'consumed', outcome: 'reviewed_skipped', reviewId: '81e31d78-e0dd-4643-abe6-0cd4e12dd243' },
    { version: 1, status: 'consumed', outcome: 'reviewed_skipped', reviewId: 'a1a11ea9-e21e-4e67-bca2-966629f4772a' }, skippedStatus],
]) {
  test(`user cannot submit an old manual preview after another tab records ${name}`, async ({ page }) => {
    // Given the user has a manual preview open while automatic transfers are already consumed.
    const api = createAccountRebalanceApi(EXCESS);
    await openAutomatic(page, api);
    await seedEpisode(page, initial);
    await becomeFlat(page);
    await expectAutomaticStatus(page, initial.outcome ? skippedStatus : '本轮不再自动执行账户再平衡');
    await settleAccountObservations(page);
    await page.clock.runFor(32);
    await page.locator('[data-usdt-rebalance]').click();
    const confirm = page.getByRole('button', { name: '确认再平衡', exact: true });
    await expect(confirm).toBeVisible();

    // When the stored episode changes before the user confirms the original preview.
    await seedEpisode(page, record);
    await confirm.click();

    // Then the stale preview never transfers funds; only an unresolved record offers review.
    if (record.status === 'in_flight') {
      await expectAutomaticStatus(page, expected);
      await expect(skipReviewButton(page)).toBeVisible();
    } else {
      await expect(page.locator('#jh-binance-ladder-status')).toHaveText(expected);
      await expectAutomaticStatus(page, expected);
      await expect(skipReviewButton(page)).toBeHidden();
    }
    expect(transfers(api)).toEqual([]);
    expect(await episodeRecords(page)).toEqual([record]);
  });
}

test('user sees a damaged stored record and cannot skip it from an old review button', async ({ page }) => {
  // Given a valid blocked record has already offered the review action.
  const api = createAccountRebalanceApi(EXCESS);
  await openAutomatic(page, api);
  await seedEpisode(page, { version: 1, status: 'blocked' });
  await becomeFlat(page);
  await expect(skipReviewButton(page)).toBeVisible();

  // When the stored record becomes unreadable before acknowledgement.
  await seedRawEpisode(page, 'fixture-account', '{');
  await skipReviewButton(page).click();

  // Then the stale control disappears and the unreadable record remains intact.
  await expectAutomaticStatus(page, '自动再平衡记录无效');
  await expect(skipReviewButton(page)).toBeHidden();
  expect(await page.evaluate(prefix => localStorage.getItem(Object.keys(localStorage).find(k => k.startsWith(prefix))), PREFIX)).toBe('{');
  expect(transfers(api)).toEqual([]);
});
