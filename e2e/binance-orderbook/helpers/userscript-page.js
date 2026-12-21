import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

import { routeReplacementAccountStream } from './replacement-account-stream.js';
import { renderBinanceFuturesFixture } from '../fixtures/binance-futures.js';
import { FIXTURE_SESSION, sessionCookie } from '../fixtures/binance-session.js';
import { checkpointBrowserCoverage } from '../../../scripts/test-coverage/collect-browser.mjs';

const USERSCRIPT_PATH = fileURLToPath(
  new URL('../../../scripts/binance-orderbook-trade.user.js', import.meta.url),
);
const evidenceByPage = new WeakMap();

function submitResponseBody(response) {
  if (response.outcome === 'success') return { success: true };
  if (response.outcome === 'rejected'
    && typeof response.code === 'string' && response.code
    && typeof response.message === 'string' && response.message) {
    return { success: false, code: response.code, message: response.message };
  }
  throw new Error('A released submit response must explicitly succeed or reject with a reason');
}

/** The live algo-order acceptance (2026-12-18) echoes the request's identity and trigger. */
function algoOrderResponseBody(response, request, sequence) {
  const body = submitResponseBody(response);
  if (!body.success) return body;
  return {
    code: '000000',
    success: true,
    data: {
      algoId: 4000000000 + sequence,
      clientAlgoId: request.clientAlgoId,
      // A declared status models an acceptance the script must not count as a NEW order.
      algoStatus: response.algoStatus ?? 'NEW',
      orderType: request.orderType,
      triggerPrice: request.triggerPrice,
      quantity: String(request.quantity),
      reduceOnly: request.timeInForce === 'GTE_GTC',
    },
  };
}

function readUserscriptVersion(source) {
  const match = source.match(/^\/\/\s*@version\s+(\S+)/m);
  if (!match) throw new Error('Generated userscript is missing @version metadata');
  return match[1];
}

export function readScenarioEvidence(page) {
  return evidenceByPage.get(page) || null;
}

export async function openUserscriptScenario(page, scenario, {
  beforeOrderbook = '', afterOrderbook = '', afterNavigation, holdRowCancelResponses = false, replacementStream = false, holdTerminalUpdates = false,
  session = true,
} = {}) {
  const stream = replacementStream ? await routeReplacementAccountStream(page) : null;
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error?.stack || error)));
  const userscriptSource = await readFile(USERSCRIPT_PATH, 'utf8');
  const userscript = {
    version: readUserscriptVersion(userscriptSource),
    sha256: createHash('sha256').update(userscriptSource).digest('hex'),
  };
  evidenceByPage.set(page, { scenario, userscript, errors });
  let placeOrderRequestCount = 0;
  let basicOrderReadCount = 0;
  const heldBasicOrderReads = [];
  let conditionalOrderReadCount = 0;
  const heldConditionalOrderReads = [];
  const conditionalCancelRequests = [];
  let documentLoadCount = 0;
  const pendingSubmitResponses = new Map();
  const pendingCancelResponses = new Map();
  await page.route('https://www.binance.com/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/__binance_orderbook_userscript__.js') {
      await route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: beforeOrderbook + '\n' + userscriptSource + '\n' + afterOrderbook,
      });
      return;
    }
    if (url.pathname === '/bapi/fixture-bootstrap') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true }),
      });
      return;
    }
    const algoOrder = url.pathname === '/bapi/futures/v1/private/future/order/algo-order';
    if (algoOrder || url.pathname === '/bapi/futures/v1/private/future/order/place-order') {
      // Both order endpoints consume the declared responses in request order.
      let response = scenario.host.submitApiResponses[placeOrderRequestCount];
      placeOrderRequestCount += 1;
      if (!response) {
        throw new Error('Fixture received an undeclared order request');
      }
      let delivered;
      if (response.delivery === 'manual') {
        const release = Promise.withResolvers();
        delivered = Promise.withResolvers();
        pendingSubmitResponses.set(placeOrderRequestCount, { response, release, delivered });
        response = await release.promise;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(algoOrder
          ? algoOrderResponseBody(response, route.request().postDataJSON(), placeOrderRequestCount)
          : submitResponseBody(response)),
      });
      delivered?.resolve();
      return;
    }
    if (url.pathname === '/bapi/futures/v1/private/future/order/cancel-algoOrder') {
      const { algoId, clientAlgoId } = route.request().postDataJSON();
      if (!scenario.orders.some(order => order.kind === 'conditional' && order.algoId === algoId)) {
        throw new Error('Native conditional cancellation must POST the algoId of a declared conditional order');
      }
      conditionalCancelRequests.push(algoId);
      const fails = conditionalCancelRequests.length <= scenario.host.conditionalCancelFailures;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(fails
          ? { code: '-2011', message: 'Unknown order sent.', messageDetail: null, data: null, success: false }
          : { code: '000000', message: null, messageDetail: null, success: true,
            data: { algoId, clientAlgoId, code: '200', msg: 'success', updateTime: 1797751588524 } }),
      });
      return;
    }
    if (url.pathname === '/bapi/futures/v1/private/future/order/cancel-order') {
      const request = route.request();
      const { symbol, orderId, clientOrderId } = request.postDataJSON();
      if (request.method() !== 'POST' || !scenario.orders.some(order => order.symbol === symbol
        && order.orderId === orderId && order.clientOrderId === clientOrderId)) {
        throw new Error('Native cancellation must POST the identity of a declared order');
      }
      let receipt = { status: 200, body: { success: true, code: '000000', data: { orderId, clientOrderId, status: 'CANCELED' } } };
      if (holdRowCancelResponses) {
        const release = Promise.withResolvers();
        pendingCancelResponses.set(orderId, { receipt, release });
        receipt = await release.promise;
      }
      if (stream && !holdTerminalUpdates && receipt.status === 200 && receipt.body.data?.status === 'CANCELED') {
        const order = scenario.orders.find(item => item.orderId === orderId);
        stream.publish({ s: symbol, i: orderId, c: clientOrderId, x: 'CANCELED', X: 'CANCELED',
          q: order.quantity, z: String(order.executedQty ?? 0) });
      }
      await route.fulfill({ status: receipt.status, contentType: 'application/json', body: JSON.stringify(receipt.body) });
      return;
    }
    if (url.pathname === '/bapi/futures/v1/private/future/order/open-orders') {
      const request = route.request();
      const body = request.postDataJSON();
      if (request.method() !== 'POST' || !body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 0) {
        throw new Error('Basic open-orders request must POST an empty JSON object');
      }
      basicOrderReadCount += 1;
      if (basicOrderReadCount <= scenario.host.heldBasicOrderReads) {
        const release = Promise.withResolvers();
        heldBasicOrderReads.push(release);
        await release.promise;
      }
      if (scenario.host.basicOrderReadResponse) {
        const { status = 200, headers = {}, body: overrideBody } = scenario.host.basicOrderReadResponse;
        await route.fulfill({
          status,
          headers,
          contentType: 'application/json',
          body: typeof overrideBody === 'string' ? overrideBody : JSON.stringify(overrideBody),
        });
        return;
      }
      if (basicOrderReadCount <= scenario.host.basicOrderReadFailures) {
        await route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
        return;
      }
      const { orders } = await page.evaluate(() => window.__BINANCE_FIXTURE__.snapshot());
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          code: '000000',
          data: orders.filter((order) => order.kind === 'basic').map((order) => ({
            symbol: order.symbol,
            orderId: order.orderId ?? order.id,
            clientOrderId: order.clientOrderId ?? order.id,
            side: order.side,
            price: order.price,
            origQty: order.quantity,
            status: 'NEW',
          })),
        }),
      });
      return;
    }
    if (url.pathname === '/bapi/futures/v1/private/future/order/open-algo-order') {
      conditionalOrderReadCount += 1;
      if (conditionalOrderReadCount <= scenario.host.conditionalOrderReadFailures) {
        await route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
        return;
      }
      if (conditionalOrderReadCount <= scenario.host.heldConditionalOrderReads) {
        const release = Promise.withResolvers();
        heldConditionalOrderReads.push(release);
        await release.promise;
      }
      // Binance's open conditional orders, in the fields observed on 2026-12-19; a fixture order's price is its trigger.
      const { orders } = await page.evaluate(() => window.__BINANCE_FIXTURE__.snapshot());
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: orders.filter((order) => order.kind === 'conditional').map((order) => ({
            algoId: order.algoId,
            clientAlgoId: 'web_algo_coin_' + order.algoId,
            symbol: order.symbol,
            algoType: 'CONDITIONAL',
            orderType: 'STOP_MARKET',
            algoStatus: 'NEW',
            quantity: order.closePosition ? '0.0' : order.quantity,
            triggerPrice: order.price,
            closePosition: order.closePosition ?? false,
          })),
        }),
      });
      return;
    }
    if (url.pathname === '/bapi/futures/v6/private/future/user-data/user-position') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: scenario.positions.map((position) => ({
            symbol: position.symbol,
            positionSide: position.side,
            positionAmount: position.side === 'SHORT'
              ? `-${position.quantity}`
              : position.quantity,
          })),
        }),
      });
      return;
    }
    if (url.pathname === '/bapi/futures/v1/private/future/user-data/adjustLeverage') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true }),
      });
      return;
    }
    if (route.request().isNavigationRequest() && route.request().frame() === page.mainFrame()) {
      documentLoadCount += 1;
      // A reload the page starts itself: keep the outgoing document's coverage, as reloadPageWithCoverage does.
      if (documentLoadCount > 1 && process.env.USERSCRIPTS_BROWSER_COVERAGE_DIRECTORY) {
        await checkpointBrowserCoverage(page, 'before-page-reload');
      }
    }
    await route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: renderBinanceFuturesFixture(scenario),
    });
  });
  await page.route('https://fapi.binance.com/fapi/v1/exchangeInfo**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        symbols: [scenario.currentSymbol, 'BTCUSDT'].map((symbol) => ({
          symbol,
          filters: [
            { filterType: 'LOT_SIZE', minQty: '0.01', stepSize: '0.01' },
            { filterType: 'MARKET_LOT_SIZE', ...scenario.host.marketLotSize },
            { filterType: 'MIN_NOTIONAL', notional: scenario.host.minNotional },
          ],
        })),
      }),
    });
  });

  if (session) await page.context().addCookies([sessionCookie(FIXTURE_SESSION)]);
  await page.goto(`https://www.binance.com/zh-CN/futures/${scenario.currentSymbol}`);
  if (stream) await stream.connect();
  if (afterNavigation) await afterNavigation(page);
  if (scenario.ui.signedOut) {
    // A signed-out page has no trade header, so the panel stays parked; wait for the script itself.
    await page.waitForFunction(() => Boolean(window.__TM_CLOSE_LONG_DEBUG__));
  } else {
    await page.locator('#jh-binance-close-qty-multiplier-panel').waitFor({ state: 'visible' });
    await page.locator('#jh-binance-ladder-body').waitFor({ state: 'visible' });
  }
  await page.evaluate(() => new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  }));
  return {
    errors,
    userscript,
    /**
     * Network delivery is controlled separately from the page's simulated clock. This
     * resolves when the route is fulfilled, not when the page has handled the response,
     * so wait for a page signal before advancing the clock: timers the page starts
     * after a clock run stay pending while the clock is paused.
     */
    async releaseSubmitResponse(submitSequence, response) {
      const pending = pendingSubmitResponses.get(submitSequence);
      if (!pending) throw new Error('No pending submit response exists for this sequence');
      const settledResponse = response === undefined ? pending.response : response;
      submitResponseBody(settledResponse);
      pendingSubmitResponses.delete(submitSequence);
      pending.release.resolve(settledResponse);
      await pending.delivered.promise;
    },
    pendingSubmitSequences: () => [...pendingSubmitResponses.keys()],
    basicOrderReads: () => basicOrderReadCount,
    /** Answers the oldest Basic order read held by `host.heldBasicOrderReads`. */
    releaseBasicOrderRead() {
      const pending = heldBasicOrderReads.shift();
      if (!pending) throw new Error('No held basic order read');
      pending.resolve();
    },
    conditionalOrderReads: () => conditionalOrderReadCount,
    /** algoIds of the `cancel-algoOrder` requests that reached Binance, in order. */
    conditionalCancelRequests: () => [...conditionalCancelRequests],
    /** Answers the oldest conditional order read held by `host.heldConditionalOrderReads`. */
    releaseConditionalOrderRead() {
      const pending = heldConditionalOrderReads.shift();
      if (!pending) throw new Error('No held conditional order read');
      pending.resolve();
    },
    documentLoads: () => documentLoadCount,
    publishTerminalUpdate: stream?.publish,
    pendingCancelOrderIds: () => [...pendingCancelResponses.keys()],
    releaseCancelResponse(orderId, receipt) {
      const pending = pendingCancelResponses.get(orderId);
      if (!pending) throw new Error('No pending native cancellation for order ' + orderId);
      pendingCancelResponses.delete(orderId);
      pending.release.resolve(receipt ?? pending.receipt);
    },
  };
}

export async function readFixtureState(page) {
  return page.evaluate(() => window.__BINANCE_FIXTURE__.snapshot());
}
