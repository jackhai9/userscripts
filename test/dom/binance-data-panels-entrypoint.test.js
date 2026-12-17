import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createContractTypeFetch, createDataPanelHost, tradingDataset, completeTradingBatch, cmcDetail, completeCmcData, afterDataMediaResponseTurn,
} from '../helpers/data-media-migration-host.js';

async function activateTrading(host, dataset = tradingDataset(Date.now()), options) {
  const time = await host.network.waitForRequest(request => !request.settled && request.url.pathname.endsWith('/time'));
  time.respond({ serverTime: Date.now() });
  await completeTradingBatch(host, dataset, options);
  await afterDataMediaResponseTurn();
}

for (const scenario of [
  { name: 'long', values: {}, oi: '200万 ▲', composite: '偏多 7:0' },
  { name: 'short', values: { oi: 2_000, previousOi: 4_000, ratio: 0.5, basis: -0.01, funding: 0.0002 }, oi: '2000 ▼', composite: '偏空 0:7' },
  { name: 'neutral', values: { oi: 50, previousOi: 50, ratio: 1, basis: 0, funding: 0, supply: 0 }, oi: '50', composite: '中性 0:0' },
  { name: 'billion', values: { oi: 2_000_000_000 }, oi: '20亿 ▲', composite: '偏多 7:0' },
]) {
  test(`user sees ${scenario.name} indicators and the corresponding fresh directional votes`, { timeout: 5_000 }, async t => {
    // Given a futures page with complete data for one directional scenario
    const host = createDataPanelHost(t, 'trading');
    const dataset = tradingDataset(Date.now(), scenario.values);

    // When the complete installed script receives all seven endpoint responses
    await host.start();
    await activateTrading(host, dataset);

    // Then the visible quantities, votes, and endpoint parameters match that data
    assert.match(host.element('rows').textContent, new RegExp(scenario.oi.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.match(host.element('composite').textContent, new RegExp(scenario.composite));
    assert.equal(host.element('symbol').textContent, 'BTCUSDT');
    assert.equal(host.element('rows').children.length, 8);
    const basisRequest = host.network.requests.find(request => request.url.pathname.endsWith('/basis'));
    assert.equal(basisRequest.url.searchParams.get('pair'), 'BTCUSDT');
    assert.equal(basisRequest.url.searchParams.get('contractType'), 'PERPETUAL');
    assert.equal(basisRequest.url.searchParams.get('period'), '5m');
  });
}

test('user sees missing endpoint data explicitly and receives no retry for client errors', { timeout: 5_000 }, async t => {
  // Given all endpoints return a deterministic 400 error for the current symbol
  const host = createDataPanelHost(t, 'trading');
  const dataset = tradingDataset(Date.now());
  const statuses = Object.fromEntries(Object.keys(dataset).map(key => [key, 400]));

  // When the first complete fetch fails at each endpoint
  await host.start();
  await activateTrading(host, dataset, { status: statuses });

  // Then missing rows remain visible and cannot contribute directional votes
  assert.deepEqual([...host.element('rows').querySelectorAll('.td-number')].map(value => value.textContent), Array(8).fill('--'));
  assert.match(host.element('composite').textContent, /中性 0:0/);
  assert.equal(host.network.requests.length, 10);
  assert.equal(host.errors.length, 9);
});

test('user sees cached rows without their directional votes after a failed refresh', { timeout: 5_000 }, async t => {
  // Given a completed bullish fetch with data available in the current-symbol cache
  const host = createDataPanelHost(t, 'trading');
  await host.start();
  await activateTrading(host);

  // When the next historical refresh encounters failures for every endpoint
  host.clock.tick(305_000);
  const dataset = tradingDataset(Date.now());
  await completeTradingBatch(host, dataset, { status: Object.fromEntries(Object.keys(dataset).map(key => [key, 400])) });
  await host.rendered(() => host.element('composite').textContent.includes('中性 0:0'));

  // Then cached values are retained with hollow markers and no fresh votes
  assert.match(host.element('rows').textContent, /200万 ▲/);
  assert.equal([...host.element('rows').children].every(row => row.classList.contains('td-cached')), true);
  assert.match(host.element('composite').textContent, /中性 0:0/);
});

test('user receives one retry for transient endpoint errors and then sees fresh data', { timeout: 5_000 }, async t => {
  // Given a trading panel whose first endpoint request has a server failure
  const host = createDataPanelHost(t, 'trading');
  await host.start();
  const time = await host.network.waitForRequest(request => request.url.pathname.endsWith('/time'));
  time.respond({ serverTime: Date.now() });
  const dataset = tradingDataset(Date.now());

  // When the initial request fails and its single recovery request succeeds
  await completeTradingBatch(host, dataset, { status: { openInterestHist: 503 } });
  const retry = await host.network.waitForRequest(request => !request.settled && request.url.pathname.endsWith('/openInterestHist'));
  retry.respond(dataset.openInterestHist);
  await host.rendered(panel => panel?.querySelector('[data-role="updated-at"]')?.textContent.startsWith('更新于'));

  // Then the rendered value is fresh and exactly two calls targeted that endpoint
  assert.match(host.element('rows').textContent, /200万 ▲/);
  assert.equal(host.network.requests.filter(request => request.url.pathname.endsWith('/openInterestHist')).length, 2);
  assert.match(host.element('composite').textContent, /偏多 7:0/);
});

test('user sees the current period fetched only after the server boundary delay', { timeout: 5_000 }, async t => {
  // Given the page opens exactly on a five-minute boundary with the previous period
  const host = createDataPanelHost(t, 'trading');
  await host.start();
  await activateTrading(host, tradingDataset(Date.now() - 300_000));
  const previousCount = host.network.requests.length;

  // When virtual time approaches and then reaches the five-second publication delay
  host.clock.tick(4_999);
  assert.equal(host.network.requests.length, previousCount);
  host.clock.tick(1);
  await completeTradingBatch(host, tradingDataset(Date.now(), { ratio: 0.5 }));
  await host.rendered(() => host.element('composite').textContent.includes('偏空 3:4'));

  // Then one new batch updates the votes and highlights the changed ratios
  assert.equal(host.network.requests.length, previousCount + 8);
  assert.match(host.element('composite').textContent, /偏空 3:4/);
  assert.equal(host.element('rows').querySelectorAll('.jh-td-flash').length, 4);
});

for (const kind of ['trading', 'cmc']) {
  test(`user activates the ${kind} panel only on a trading route and retains their collapse choice`, { timeout: 5_000 }, async t => {
    // Given an idle wallet route with an existing saved collapsed preference
    const prefix = kind === 'trading' ? 'jh_binance_trading_data' : 'jh_binance_cmc_data';
    const host = createDataPanelHost(t, kind, { path: '/zh-CN/futures', storage: { [`${prefix}_collapsed`]: '1', [`${prefix}_pos`]: '{invalid' } });
    await host.start();
    assert.equal(host.panel(), null);
    assert.equal(host.network.requests.length, 0);

    // When navigation enters a trading route and the upstream data arrives
    host.navigate('/zh-CN/futures/BTCUSDT');
    if (kind === 'trading') await activateTrading(host);
    else await completeCmcData(host);
    assert.equal(host.element('body').style.display, 'none');
    host.element('collapse').click();

    // Then expanding is persisted and leaving the trading route removes the panel
    assert.equal(host.element('body').style.display, 'block');
    assert.equal(host.window.localStorage.getItem(`${prefix}_collapsed`), '0');
    host.element('collapse').click();
    assert.equal(host.window.localStorage.getItem(`${prefix}_collapsed`), '1');
    host.navigate('/zh-CN/my/wallet/futures/overview');
    assert.equal(host.panel(), null);
    const count = host.network.requests.length;
    host.clock.tick(60_000);
    assert.equal(host.network.requests.length, count);
  });

  test(`user closes the ${kind} panel without visibility or route events restarting it`, { timeout: 5_000 }, async t => {
    // Given a running panel with one completed data refresh
    const host = createDataPanelHost(t, kind);
    await host.start();
    if (kind === 'trading') await activateTrading(host);
    else await completeCmcData(host);

    // When the user closes it, hides the document, and navigates while returning
    host.element('close').click();
    const count = host.network.requests.length;
    host.setHidden(true);
    host.navigate('/zh-CN/futures/ETHUSDT');
    host.setHidden(false);
    host.clock.tick(3_600_000);

    // Then it remains closed and none of the business timers request more data
    assert.equal(host.panel().style.display, 'none');
    assert.equal(host.network.requests.length, count);
  });

  test(`user drags the ${kind} panel within the viewport and stops dragging after route removal`, { timeout: 5_000 }, async t => {
    // Given a visible panel with a valid persisted position
    const prefix = kind === 'trading' ? 'jh_binance_trading_data' : 'jh_binance_cmc_data';
    const host = createDataPanelHost(t, kind, { storage: { [`${prefix}_pos`]: '{"left":40,"top":80}' } });
    await host.start();
    if (kind === 'trading') await activateTrading(host);
    else await completeCmcData(host);
    const panel = host.panel();
    const mouse = (target, type, x, y) => target.dispatchEvent(new host.window.MouseEvent(type, {
      bubbles: true, clientX: x, clientY: y, button: 0, buttons: type === 'mouseup' ? 0 : 1,
    }));

    // When dragging updates the position and navigation removes the panel
    mouse(host.element('header'), 'mousedown', 10, 10);
    mouse(host.document, 'mousemove', 100, 120);
    mouse(host.document, 'mousemove', 130, 150);
    assert.equal(panel.style.left, '120px');
    assert.equal(panel.style.top, '140px');
    host.clock.tick(16);
    mouse(host.document, 'mouseup', 130, 150);
    host.window.dispatchEvent(new host.window.Event('beforeunload'));
    host.window.dispatchEvent(new host.window.Event('resize'));
    const beforeRemoval = panel.style.cssText;
    host.navigate('/zh-CN/futures');
    mouse(host.document, 'mousemove', 500, 600);
    mouse(host.document, 'mouseup', 500, 600);

    // Then the retained detached element no longer responds to drag events
    assert.equal(host.panel(), null);
    assert.equal(panel.style.cssText, beforeRemoval);
    assert.deepEqual(Object.keys(JSON.parse(host.window.localStorage.getItem(`${prefix}_pos`))).sort(), ['left', 'top']);
  });
}

test('user sees CMC API provenance and all valuation rows after a deterministic asset mapping', { timeout: 5_000 }, async t => {
  // Given a Bitcoin futures route with a unique active CMC mapping
  const host = createDataPanelHost(t, 'cmc');

  // When the complete installed script receives map, detail, and holder responses
  await host.start();
  await completeCmcData(host);

  // Then values, ranking, holder count, and source appear in the real panel DOM
  assert.equal(host.element('symbol').textContent, 'BTC #1');
  assert.equal(host.element('rows').querySelectorAll('tr[data-metric]').length, 12);
  assert.equal(host.element('rows').querySelector('[data-metric="market-cap"] [data-role="metric-value"]').textContent, '$1.2万亿');
  assert.equal(host.element('rows').querySelector('[data-metric="price"] .cmc-change').textContent, '+2.50% · 24h');
  assert.equal(host.element('rows').querySelector('[data-metric="market-cap"] .cmc-change'), null);
  assert.equal(host.element('rows').querySelector('[data-metric="holders"] [data-role="metric-value"]').textContent, '1万');
  assert.equal(host.element('rows').querySelector('[data-metric="profile"] [data-role="metric-value"]').textContent, '85%');
  assert.equal(host.element('footer').querySelector('a').href, 'https://coinmarketcap.com/zh/currencies/bitcoin/');
  assert.match(host.element('footer').textContent, /CMC data-api/);
});

for (const scenario of [
  { name: 'missing', rows: [], error: 'CMC symbol not found: BTC' },
  { name: 'ambiguous', rows: [{ id: 1, symbol: 'BTC', slug: 'bitcoin', is_active: 1 }, { id: 2, symbol: 'BTC', slug: 'other', is_active: 1 }], error: 'CMC symbol ambiguous: BTC' },
  { name: 'inactive', rows: [{ id: 1, symbol: 'BTC', slug: 'bitcoin', is_active: 0 }], error: 'CMC symbol not found: BTC' },
]) {
  test(`user sees an explicit error for a ${scenario.name} CMC asset mapping`, { timeout: 5_000 }, async t => {
    // Given the current symbol has no single valid mapping response
    const host = createDataPanelHost(t, 'cmc');

    // When the map endpoint returns the specified candidate set
    await host.start();
    const request = await host.network.waitForRequest(request => request.url.pathname.endsWith('/map'));
    request.respond({ data: scenario.rows });
    await host.rendered(() => host.element('rows').textContent.includes(scenario.error));

    // Then the panel reports that exact reason without choosing another asset
    assert.equal(host.element('rows').textContent, `读取失败${scenario.error}`);
    assert.equal(host.network.requests.length, 1);
  });
}

for (const outcome of ['http', 'network', 'timeout', 'json', 'statistics']) {
  test(`user sees page-snapshot provenance when the CMC API has a ${outcome} failure`, { timeout: 5_000 }, async t => {
    // Given the RAVE override resolves directly to its documented asset
    const host = createDataPanelHost(t, 'cmc', { path: '/futures/RAVEUSDT' });
    const detail = cmcDetail({ id: 38967, symbol: 'RAVE', showTreasuriesFlag: true, treasuryHoldings: 1200 });

    // When the API fails and the page snapshot supplies valid detail statistics
    await host.start();
    const api = await host.network.waitForRequest(request => request.url.pathname.endsWith('/detail'));
    if (outcome === 'http') api.respond({}, 503);
    else if (outcome === 'network') api.fail('error');
    else if (outcome === 'timeout') api.fail('timeout');
    else if (outcome === 'json') api.respond('{invalid');
    else api.respond({ data: {} });
    const page = await host.network.waitForRequest(request => request.url.hostname === 'coinmarketcap.com');
    page.respond(`<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { detailRes: { detail } } } })}</script>`);
    await host.rendered(() => host.element('footer').textContent.includes('CMC page snapshot'));

    // Then the source remains visibly a page snapshot and the override bypasses mapping
    assert.equal(host.element('footer').querySelector('a').href, 'https://coinmarketcap.com/currencies/ravedao/');
    assert.equal(host.element('rows').querySelector('[data-metric="treasury"] [data-role="metric-value"]').textContent, '1.2K');
    assert.equal(host.element('rows').querySelector('[data-metric="treasury"] .cmc-unit').textContent, 'RAVE');
    assert.equal(host.network.requests.length, 2);
  });
}

test('user can refresh CMC data from the cached asset mapping without losing their current rows', { timeout: 5_000 }, async t => {
  // Given one successful refresh with a cached symbol mapping
  const host = createDataPanelHost(t, 'cmc');
  await host.start();
  await completeCmcData(host);
  const previousRows = host.element('rows').textContent;

  // When a scheduled refresh starts and receives updated market statistics
  host.clock.tick(30_000);
  assert.equal(host.element('rows').textContent, previousRows);
  const detail = cmcDetail({ profileCompletionScore: 95, holders: { holderCount: 50 } });
  detail.statistics.price = -123;
  detail.statistics.rank = 'unknown';
  await completeCmcData(host, detail, { map: false, holder: { showFlag: false } });
  await host.rendered(() => host.element('rows').textContent.includes('-$123'));

  // Then the new value appears and no second map request was made
  assert.match(host.element('rows').textContent, /价格-\$123/);
  assert.equal(host.element('symbol').textContent, 'BTC');
  assert.equal(host.element('rows').querySelector('[data-metric="profile"] [data-role="metric-value"]').textContent, '95%');
  assert.equal(host.network.requests.filter(request => request.url.pathname.endsWith('/map')).length, 1);
});

// Binance answers the same query with either status (both observed on 2026-12-17).
for (const status of [400, 200]) {
  test(`user sees the basis of a stock contract after Binance rejects the crypto contract type with HTTP ${status}`, { timeout: 5_000 }, async t => {
    // Given Binance lists TSLAUSDT under its own contract type
    const host = createDataPanelHost(t, 'trading', { path: '/zh-CN/futures/TSLAUSDT' });
    const dataset = tradingDataset(Date.now(), { symbol: 'TSLAUSDT' });
    const basisRequests = () => host.network.requests.filter(request => request.url.pathname.endsWith('/basis'));
    await host.start();

    // When the first basis request is answered with the invalid-contract-type error
    await activateTrading(host, { ...dataset, basis: { code: -4104, msg: 'Invalid contract type.' } }, { symbol: 'TSLAUSDT', status: { basis: status } });
    const second = await host.network.waitForRequest(request => !request.settled && request.url.pathname.endsWith('/basis'));
    second.respond(dataset.basis);
    await afterDataMediaResponseTurn();

    // Then the row shows the stock contract's basis
    assert.deepEqual(basisRequests().map(request => request.url.searchParams.get('contractType')), ['PERPETUAL', 'TRADIFI_PERPETUAL']);
    assert.equal(host.panel().querySelector('[data-metric="basis"] .td-number').textContent, '+1.00%');

    // When the next five-minute history is requested
    host.clock.tick(305_000);
    await host.network.waitForRequest(request => !request.settled && request.url.pathname.endsWith('/basis'));

    // Then the accepted contract type is requested directly
    assert.equal(basisRequests().length, 3);
    assert.equal(basisRequests()[2].url.searchParams.get('contractType'), 'TRADIFI_PERPETUAL');
  });
}

test('user keeps receiving the other metrics when one history request never answers', { timeout: 5_000 }, async t => {
  // Given every history endpoint answers except open interest
  const host = createDataPanelHost(t, 'trading');
  await host.start();
  host.network.requests[0].respond({ serverTime: Date.now() });
  await host.network.waitForRequest(request => request.url.pathname.endsWith('/fundingRate'));
  const dataset = tradingDataset(Date.now());
  const stalled = host.network.requests.find(request => request.url.pathname.endsWith('/openInterestHist'));
  for (const request of host.network.requests.filter(request => !request.settled && request !== stalled)) {
    request.respond(dataset[request.url.pathname.split('/').at(-1)]);
  }
  await afterDataMediaResponseTurn();

  // When the silent request reaches its fifteen-second limit
  host.clock.tick(14_999);
  assert.equal(stalled.settled, false);
  host.clock.tick(1);
  await afterDataMediaResponseTurn();

  // Then only that metric reports a failure and the next attempt fills it in
  assert.equal(stalled.aborted, true);
  assert.equal(host.panel().querySelector('[data-metric="oi"] .td-data-status').textContent, '加载失败');
  assert.equal(host.panel().querySelector('[data-metric="basis"] .td-number').textContent, '+1.00%');
  host.clock.tick(10_000);
  const retry = await host.network.waitForRequest(request => !request.settled && request.url.pathname.endsWith('/openInterestHist'));
  assert.notEqual(retry, stalled);
  await completeTradingBatch(host, dataset);
  await afterDataMediaResponseTurn();
  assert.equal(host.panel().querySelector('[data-metric="oi"] .td-number').textContent, '200万 ▲');
});

test('user keeps the last CMC values with a failure note when a refresh fails', { timeout: 5_000 }, async t => {
  // Given the CMC panel shows a complete snapshot
  const host = createDataPanelHost(t, 'cmc');
  await host.start();
  await completeCmcData(host);
  const rows = host.element('rows').textContent;
  const times = host.element('footer').querySelector('.cmc-times').textContent;

  // When the next scheduled refresh fails on the API and on the page fallback
  host.clock.tick(30_000);
  (await host.network.waitForRequest(request => !request.settled && request.url.pathname.endsWith('/detail'))).fail('error');
  (await host.network.waitForRequest(request => !request.settled && request.url.pathname.includes('/currencies/'))).fail('error');
  await afterDataMediaResponseTurn();

  // Then the old values keep their own fetch time and the failure is visible
  assert.equal(host.element('rows').textContent, rows);
  assert.equal(host.element('footer').querySelector('.cmc-times').textContent, times);
  assert.equal(host.element('footer').querySelector('[role="status"]').textContent, '更新失败，显示上次数据');

  // When the following refresh succeeds
  host.clock.tick(30_000);
  await completeCmcData(host, cmcDetail(), { map: false });
  await afterDataMediaResponseTurn();

  // Then the failure note is gone
  assert.equal(host.element('footer').querySelector('[role="status"]'), null);
});

test('user can repeat a CMC asset lookup by hand after it stopped for an unknown asset', { timeout: 5_000 }, async t => {
  // Given CMC answered that no active asset matches this contract
  const host = createDataPanelHost(t, 'cmc');
  await host.start();
  (await host.network.waitForRequest(request => !request.settled)).respond({ data: [] });
  await afterDataMediaResponseTurn();

  // When several refresh intervals and a tab switch pass
  host.clock.tick(120_000);
  host.setHidden(true);
  host.setHidden(false);
  host.clock.tick(0);

  // Then the same question is not sent again until the user presses refresh
  assert.equal(host.network.requests.length, 1);
  assert.match(host.element('rows').textContent, /CMC symbol not found: BTC/);
  host.element('refresh').click();
  await host.network.waitForRequest(request => !request.settled);
  assert.equal(host.network.requests.length, 2);
});

test('user sees the Baby Doge Coin data on its million-unit contract', { timeout: 5_000 }, async t => {
  // Given the CMC lookup cannot resolve the token behind 1MBABYDOGEUSDT
  const host = createDataPanelHost(t, 'cmc', { path: '/zh-CN/futures/1MBABYDOGEUSDT' });

  // When the panel loads that contract
  await host.start();
  await completeCmcData(host, cmcDetail({ id: 10407, symbol: 'BabyDoge' }), { map: false });

  // Then the known asset is read directly
  assert.equal(host.element('symbol').textContent, 'BabyDoge #1');
  assert.equal(host.network.requests.some(request => request.url.pathname.endsWith('/map')), false);
});

test('user gets the CMC lookup repeated after a provider error without an asset list', { timeout: 5_000 }, async t => {
  // Given the map endpoint answers with an error object instead of assets
  const host = createDataPanelHost(t, 'cmc');
  await host.start();
  (await host.network.waitForRequest(request => !request.settled)).respond({ status: { error_code: '1008', error_message: 'Try again later' } });
  await afterDataMediaResponseTurn();

  // When the normal refresh interval passes
  host.clock.tick(30_000);

  // Then the lookup is sent again
  await host.network.waitForRequest(request => !request.settled);
  assert.equal(host.network.requests.length, 2);
  assert.equal(host.network.requests[1].url.pathname.endsWith('/map'), true);
});

for (const status of [400, 200]) {
  test(`user sees no CMC panel on a stock contract and gets it back on a coin, with HTTP ${status} for the wrong type`, { timeout: 5_000 }, async t => {
    // Given the page opens on a stock contract whose ticker an unrelated coin may share.
    const contractTypes = createContractTypeFetch({ tradFi: ['TSLAUSDT'], status });
    const host = createDataPanelHost(t, 'cmc', { path: '/zh-CN/futures/TSLAUSDT', contractTypes });
    await host.start();

    // When Binance names the contract type.
    await host.rendered(panel => panel === null);

    // Then CoinMarketCap is never asked, not even after the refresh interval.
    host.clock.tick(60_000);
    assert.equal(host.network.requests.length, 0);
    assert.deepEqual(contractTypes.requests, ['TSLAUSDT']);

    // When the user opens a coin contract and then returns to the stock.
    host.navigate('/zh-CN/futures/BTCUSDT');
    await completeCmcData(host);
    const coinPanel = host.panel();
    host.navigate('/zh-CN/futures/TSLAUSDT');
    await host.rendered(panel => panel === null);

    // Then the coin has its data and the known stock is not asked about again.
    assert.notEqual(coinPanel, null);
    assert.deepEqual(contractTypes.requests, ['TSLAUSDT', 'BTCUSDT']);
  });
}

test('user sees the CMC failure and a later retry when the contract type cannot be read', { timeout: 5_000 }, async t => {
  // Given Binance limits the first contract-type request.
  const contractTypes = createContractTypeFetch();
  const answers = [Response.json({ code: -1003, msg: 'Too many requests' }, { status: 429 })];
  const fetch = async url => answers.shift() ?? contractTypes.fetch(url);
  const host = createDataPanelHost(t, 'cmc', { contractTypes: { fetch } });

  // When the panel loads and its refresh interval passes.
  await host.start();
  await host.rendered(panel => panel?.textContent.includes('Binance contract type HTTP 429'));
  assert.equal(host.network.requests.length, 0);
  host.clock.tick(30_000);
  await completeCmcData(host);

  // Then the data appears.
  assert.equal(host.element('rows').querySelector('.cmc-error-title'), null);
});
