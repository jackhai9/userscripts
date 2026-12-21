import { test, expect } from '../test.js';
import { CURRENT_SYMBOL, OTHER_SYMBOL, createCancelScenario } from '../scenarios/cancel-current-symbol.js';
import { openUserscriptScenario, readFixtureState } from '../helpers/userscript-page.js';
import { advanceClockUntil, installScenarioClock, pauseScenarioClock } from '../helpers/scenario-clock.js';
import { STATUS, advanceTo, capacityOrders, capacityRejection, finishFirstRound, openCapacity, startContinuous } from '../helpers/order-capacity-scenario.js';

async function startOrdinaryClose(page) {
  await page.locator('[data-ladder-action="CLOSE_SHORT"]').evaluate(button => button.click());
}

async function finishOrdinaryRound(page, context) {
  await advanceClockUntil(page, () => context.pendingSubmitSequences().includes(6),
    'The native scenario did not reach the final pending response in the ordinary round', { step: 100 });
  await context.releaseSubmitResponse(6);
  await advanceTo(page, 'completed ordinary close ladder', async () => (await page.locator(STATUS).textContent()).includes('已完成'),
    { step: 50, limit: 1500 });
}

test('user frees the fifty farthest slots only after all two hundred current orders render despite stale React event caches', async ({ page }) => {
  // Given two hundred current-symbol Basic orders fit inside the 100 position (so preflight cancels none),
  // and when the first submit is rejected for capacity only fifty rows are mounted with stale React event caches.
  const orders = capacityOrders(199).map(order => ({ ...order, quantity: '0.1' }));
  const context = await openCapacity(page, orders, { orderRowsPageSize: 50 }, { hideOtherSymbols: true });
  let armedCapacityWindow = false;
  await page.route('**/bapi/futures/v1/private/future/order/place-order', async route => {
    if (!armedCapacityWindow) {
      armedCapacityWindow = true;
      await page.locator('.orders-content').evaluate(host => {
        const fixture = window.__BINANCE_FIXTURE__;
        fixture.setOrders(fixture.snapshot().orders);
        const initial = host.__reactFiber$fixture;
        const list = initial.return.memoizedProps;
        host.parentElement.__reactProps$fixture = { children: [null, null, { props: { children: {
          props: { ...list, data: list.data.slice(0, 199) },
        } } }] };
        host.__reactProps$fixture = { children: [null, { props: { children: [null, list.data.map(list.renderItem), null] } }] };
        const cachedParent = host.parentElement.__reactProps$fixture;
        const cachedHost = host.__reactProps$fixture;
        const holdNativeScroll = event => event.stopImmediatePropagation();
        host.addEventListener('scroll', holdNativeScroll, true);
        window.__releaseCapacityRows = () => {
          host.removeEventListener('scroll', holdNativeScroll, true);
          host.dispatchEvent(new Event('scroll'));
        };
        window.__capacityWindowObservations = [];
        const observe = () => {
          const current = initial.return.return.return.stateNode.current.child.child.child;
          window.__capacityWindowObservations.push({
            data: current.return.memoizedProps.data.length,
            rendered: current.memoizedProps.children[1].props.children[1].length,
            mounted: host.querySelectorAll('.open-order-row').length,
            cachedData: cachedParent.children[2].props.children.props.data.length,
            cachedRendered: cachedHost.children[1].props.children[1].length,
            sameCaches: cachedParent === host.parentElement.__reactProps$fixture && cachedHost === host.__reactProps$fixture,
            cancellations: window.__BINANCE_FIXTURE__.snapshot().events.filter(event => event.type === 'row-cancel-requested').length,
          });
        };
        observe();
        host.addEventListener('scroll', observe);
        host.addEventListener('click', () => host.removeEventListener('scroll', observe), { capture: true, once: true });
        const status = document.querySelector('#jh-binance-ladder-status');
        window.__capacityStatusObservations = [];
        const statusObserver = new MutationObserver(() => {
          window.__capacityStatusObservations.push({ text: status.textContent,
            mounted: host.querySelectorAll('.open-order-row').length,
            cancellations: window.__BINANCE_FIXTURE__.snapshot().events.filter(event => event.type === 'row-cancel-requested').length });
        });
        statusObserver.observe(status, { childList: true, characterData: true, subtree: true });
        window.__capacityStopObservingStatus = () => statusObserver.disconnect();
      });
    }
    await route.fallback();
  });

  // When an ordinary close ladder receives a capacity rejection while native pagination has not delivered more rows.
  await startOrdinaryClose(page);
  await advanceTo(page, 'visible incomplete-window progress', async () =>
    (await page.locator(STATUS).textContent()).includes('上限恢复：委托 50/200'), { step: 25, limit: 2500 });

  // Then the user sees the exact incomplete window and no native cancellation is issued.
  expect((await readFixtureState(page)).events.filter(event => event.type === 'row-cancel-requested')).toEqual([]);
  expect(await page.locator('.open-order-row').count()).toBe(50);

  // When the native pagination gate delivers the remaining windows and the ordinary close ladder finishes.
  await page.evaluate(() => window.__releaseCapacityRows());
  await finishOrdinaryRound(page, context);

  // Then stale caches remain unchanged while every actual row loads before the exact farthest fifty are cancelled.
  const observations = await page.evaluate(() => window.__capacityWindowObservations);
  const statuses = await page.evaluate(() => {
    window.__capacityStopObservingStatus();
    return window.__capacityStatusObservations;
  });
  expect(observations[0]).toEqual({ data: 200, rendered: 50, mounted: 50,
    cachedData: 199, cachedRendered: 200, sameCaches: true, cancellations: 0 });
  expect(observations.some(item => item.rendered === 200 && item.mounted === 200), JSON.stringify({ observations, statuses })).toBe(true);
  expect(observations.every(item => item.data === 200 && item.cachedData === 199 && item.cachedRendered === 200
    && item.sameCaches && item.cancellations === 0)).toBe(true);
  const state = await readFixtureState(page);
  const farthest = Array.from({ length: 50 }, (_, index) => 'same-' + (198 - index));
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId)).toEqual(farthest);
  // Two cancellations can be in flight, so the native page clears rows in receipt order.
  expect(state.events.filter(({ type }) => type === 'row-cancel-cleared').map(({ orderId }) => orderId).sort())
    .toEqual([...farthest].sort());
  expect(state.orders).toEqual([...orders.slice(0, 149), ...orders.slice(199)]);
  const completeIndex = state.events.findLastIndex(event => event.type === 'order-rows-page-loaded' && event.ids.length === 200);
  const firstCancelIndex = state.events.findIndex(event => event.type === 'row-cancel-requested');
  expect(completeIndex).toBeGreaterThanOrEqual(0);
  expect(firstCancelIndex).toBeGreaterThan(completeIndex);
  expect(state.events.filter(({ type }) => type === 'order-submit-api-success')).toHaveLength(5);
  expect(state.events.filter(({ type }) => type === 'order-submitted')).toHaveLength(6);
  expect(state.events.filter(({ type }) => type === 'cancel-requested')).toEqual([]);
  expect(state.accountTab).toBe('openOrders');
  expect(state.openOrdersSubTab).toBe('basic');
  expect(state.hideOtherSymbols).toBe(true);
  expect(state.showOrders).toBe(true);
  const waiting = statuses.find(item => item.text.includes('上限恢复：委托 50/200'));
  expect(waiting?.cancellations).toBe(0);
  await expect(page.locator(STATUS)).toContainText('已撤 50');
  await expect(page.locator(STATUS)).toContainText('已挂 5/5');
  expect(context.errors).toEqual([]);
});

for (const mountDelay of [0, 120]) {
  test(`user frees only the fifty farthest same-direction slots with a native row mount delay of ${mountDelay} ms`, async ({ page }) => {
    // Given sixty matching orders span native pages and unrelated farther orders must remain untouched.
    const orders = capacityOrders(60);
    const context = await openCapacity(page, orders, { orderRowsPageSize: 8, orderRowsMountDelayMs: mountDelay });
    const initialScroll = await page.locator('.orders-content').evaluate(element => {
      element.scrollTop = 12;
      return element.scrollTop;
    });

    // When the ordinary close ladder receives a capacity rejection and completes after freeing capacity.
    await startOrdinaryClose(page);
    await finishOrdinaryRound(page, context);

    // Then the full list determines exactly fifty farthest cancellations and preserves all other orders and confirmed progress.
    const state = await readFixtureState(page);
    const farthest = Array.from({ length: 50 }, (_, index) => 'same-' + (59 - index));
    expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId)).toEqual(farthest);
    expect(state.events.filter(({ type }) => type === 'row-cancel-response').map(({ orderId }) => orderId).sort()).toEqual([...farthest].sort());
    expect(state.orders).toEqual([...orders.slice(0, 10), ...orders.slice(60)]);
    const lastPage = state.events.findLast(event => event.type === 'order-rows-page-loaded' && event.ids.includes('opposite'));
    const firstCancel = state.events.find(event => event.type === 'row-cancel-requested');
    expect(firstCancel.at - lastPage.at).toBeGreaterThanOrEqual(0);
    expect(firstCancel.at - lastPage.at).toBeLessThan(700);
    expect(state.events.filter(({ type }) => type === 'order-submit-api-success')).toHaveLength(5);
    expect(state.events.filter(({ type }) => type === 'order-submitted')).toHaveLength(6);
    expect(state.events.filter(({ type }) => type === 'cancel-requested')).toEqual([]);
    expect(state.accountTab).toBe('openOrders');
    expect(state.hideOtherSymbols).toBe(false);
    expect(state.showOrders).toBe(true);
    expect(await page.locator('.orders-content').evaluate(element => element.scrollTop)).toBe(initialScroll);
    await expect(page.locator(STATUS)).toContainText('已挂 5/5');
    await expect(page.locator(STATUS)).toContainText('已撤 50');
    expect(context.errors).toEqual([]);
  });
}

test('user completes the same fifty capacity cancellations after a native publication hides the remaining selected rows', async ({ page }) => {
  // Given two cancellation receipts are held after selecting the fifty farthest orders from the complete native list.
  const orders = capacityOrders(60);
  const context = await openCapacity(page, orders, { orderRowsPageSize: 8 }, { hideOtherSymbols: true },
    { holdRowCancelResponses: true });
  await startOrdinaryClose(page);
  await advanceTo(page, 'the first two held cancellations', () => context.pendingCancelOrderIds().length === 2,
    { step: 25, limit: 2500 });
  expect(context.pendingCancelOrderIds()).toEqual([1059, 1058]);

  // When a native publication resets the window and acknowledged receipts allow the same selected batch to continue.
  const publishedRows = await page.evaluate(() => {
    const fixture = window.__BINANCE_FIXTURE__;
    fixture.setOrders(fixture.snapshot().orders);
    return document.querySelectorAll('.open-order-row').length;
  });
  expect(publishedRows).toBe(8);
  context.releaseCancelResponse(1059);
  await advanceTo(page, 'the third selected cancellation after reloading hidden rows',
    () => context.pendingCancelOrderIds().includes(1057), { step: 25, limit: 2500 });
  for (let id = 1058; id >= 1010; id -= 1) {
    await advanceTo(page, 'the pending cancellation for ' + id, () => context.pendingCancelOrderIds().includes(id),
      { step: 25, limit: 1500 });
    context.releaseCancelResponse(id);
  }
  await finishOrdinaryRound(page, context);

  // Then the reloaded list preserves the original fifty identities, unrelated orders, and resumed submission progress.
  const state = await readFixtureState(page);
  const farthest = Array.from({ length: 50 }, (_, index) => 'same-' + (59 - index));
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId)).toEqual(farthest);
  expect(state.events.filter(({ type }) => type === 'row-cancel-cleared')).toHaveLength(50);
  expect(state.orders).toEqual([...orders.slice(0, 10), ...orders.slice(60)]);
  const publication = state.events.findLastIndex(event => event.type === 'native-orders-updated');
  const thirdCancel = state.events.findIndex(event => event.type === 'row-cancel-requested' && event.orderId === 'same-57');
  expect(publication).toBeGreaterThanOrEqual(0);
  expect(state.events.slice(publication, thirdCancel).some(event => event.type === 'order-rows-page-loaded'
    && event.ids.includes('opposite'))).toBe(true);
  expect(state.events.filter(({ type }) => type === 'order-submit-api-success')).toHaveLength(5);
  await expect(page.locator(STATUS)).toContainText('已撤 50');
  await expect(page.locator(STATUS)).toContainText('已挂 5/5');
  expect(context.errors).toEqual([]);
});

test('user waits for the native order list to mount before choosing capacity cancellations', async ({ page }) => {
  // Given the Basic scope appears before any of its delayed native rows are rendered.
  const orders = capacityOrders(3);
  const context = await openCapacity(page, orders, { orderRowsMountDelayMs: 900 });
  expect(await page.locator('.open-order-row').count()).toBe(0);

  // When the real continuous close workflow receives its first capacity rejection.
  await startContinuous(page);
  await advanceTo(page, 'a capacity-rejected request', async () => (await readFixtureState(page)).events
    .some(({ type }) => type === 'order-submit-api-rejected'), { step: 50, limit: 1500 });

  // Then a still-unmounted list has not been treated as permission to submit or cancel.
  expect((await readFixtureState(page)).events.filter(({ type }) => type === 'row-cancel-requested')).toEqual([]);

  // When the delayed native rows arrive and the captured round completes.
  await finishFirstRound(page, context);

  // Then the actual three same-direction rows are cancelled in distance order before five successful replacements.
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId))
    .toEqual(['same-2', 'same-1', 'same-0']);
  expect(state.orders).toEqual(orders.slice(3));
  expect(state.events.filter(({ type }) => type === 'order-submitted')).toHaveLength(6);
  expect(context.errors).toEqual([]);
});

test('user receives a bounded capacity recovery failure when no matching native row can be found', async ({ page }) => {
  // Given only opposite-direction, other-symbol, and conditional orders exist.
  const orders = capacityOrders(0);
  const context = await openCapacity(page, orders, { submitApiResponses: [capacityRejection] });

  // When a capacity-rejected continuous close round searches the fully observed native scope.
  await startContinuous(page);
  await advanceTo(page, 'the precise no-matching-row reason', async () => (await page.locator(STATUS).textContent())
    .includes('未找到平空方向的可撤基础单'), { step: 50, limit: 2500 });
  await page.locator('[data-ladder-stop]').evaluate(button => button.click());
  await page.clock.runFor(1000);

  // Then no unrelated cancellation or second submit is issued and all orders are retained.
  const state = await readFixtureState(page);
  expect(state.orders).toEqual(orders);
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested')).toEqual([]);
  expect(state.events.filter(({ type }) => type === 'order-submitted')).toHaveLength(1);
  await expect(page.locator(STATUS)).toContainText('已停止');
  expect(context.errors).toEqual([]);
});

for (const [name, retainedOrders, restoredSubTab] of [
  ['a short opposite-direction list', [capacityOrders(0)[0]], 'basic'],
  ['only another symbol', [capacityOrders(0)[1]], 'basic'],
  ['an explicit empty list', [], 'basic'],
  ['the original Conditional list', Array.from({ length: 10 }, (_, index) => ({
    ...capacityOrders(0)[2], id: 'conditional-' + index, orderId: 20 + index, clientOrderId: 'conditional-' + index,
  })), 'conditional'],
]) {
  test(`user finishes delayed scroll restoration with ${name} after freeing capacity`, async ({ page }) => {
    // Given the original native scroll position belongs to a list that will change after cancellations.
    const orders = [...capacityOrders(10).slice(0, 10), ...retainedOrders];
    const context = await openCapacity(page, orders, { orderRowsPageSize: 8, orderRowsMountDelayMs: 120 },
      { openOrdersSubTab: restoredSubTab });
    await advanceTo(page, 'the original visible rows', async () => await page.locator('.open-order-row').count() === 8,
      { step: 20, limit: 200 });
    await page.locator('.orders-content').evaluate(element => { element.scrollTop = 12; });

    // When the user completes one capacity recovery round through the actual continuous action.
    await startContinuous(page);
    await finishFirstRound(page, context);

    // Then mounted short and empty lists complete immediately and a still-scrollable Conditional list restores its position.
    const state = await readFixtureState(page);
    expect(state.orders).toEqual(retainedOrders);
    expect(state.openOrdersSubTab).toBe(restoredSubTab);
    expect(state.hideOtherSymbols).toBe(false);
    expect(await page.locator('.orders-content').evaluate(element => element.scrollTop))
      .toBe(restoredSubTab === 'conditional' ? 12 : 0);
    const filterRestoredAt = state.events.filter(event => event.type === 'hide-other-symbols' && event.value === false).at(-1).at;
    const resumedAt = state.events.filter(event => event.type === 'order-submitted')[1].at;
    expect(resumedAt - filterRestoredAt).toBeLessThan(1000);
    expect(state.events.filter(({ type }) => type === 'row-cancel-cleared')).toHaveLength(10);
    expect(state.events.filter(({ type }) => type === 'order-submit-api-success')).toHaveLength(5);
    expect(state.events.filter(({ type }) => type === 'cancel-requested')).toEqual([]);
    expect(context.errors).toEqual([]);
  });
}

test('user keeps the new symbol scope when a route switch interrupts delayed scroll restoration', async ({ page }) => {
  // Given capacity recovery has an original scroll position and restoration rows arrive after their filter.
  const context = await openCapacity(page, capacityOrders(10), { orderRowsPageSize: 8, orderRowsMountDelayMs: 300 });
  await advanceTo(page, 'the original visible rows', async () => await page.locator('.open-order-row').count() === 8,
    { step: 20, limit: 400 });
  await page.locator('.orders-content').evaluate(element => { element.scrollTop = 12; });
  await startContinuous(page);
  // A 100 ms probe still observes the 300 ms native mount window while keeping
  // ten-row cancellation progress bounded under precise coverage instrumentation.
  await advanceTo(page, 'the filter restored before its rows', async () => (await readFixtureState(page)).events
    .some(event => event.type === 'hide-other-symbols' && event.value === false), { step: 100, limit: 25000 });
  expect(await page.locator('[data-orders-loading]').count()).toBe(1);

  // When Binance changes symbol while the old restoration is waiting for the native rows.
  await page.evaluate(symbol => window.__BINANCE_FIXTURE__.switchSymbol(symbol), OTHER_SYMBOL);
  await page.clock.runFor(3000);

  // Then old cleanup cannot change the new scope, and the rejected order is never retried for the new symbol.
  const state = await readFixtureState(page);
  expect(new URL(page.url()).pathname).toBe('/zh-CN/futures/' + OTHER_SYMBOL);
  expect(state.events.filter(({ type }) => type === 'order-submitted')).toHaveLength(1);
  expect(state.events.filter(({ type }) => type === 'row-cancel-cleared')).toHaveLength(10);
  expect(state.events.filter(({ type }) => type === 'cancel-requested')).toEqual([]);
  expect(await page.locator('.orders-content').evaluate(element => element.scrollTop)).toBe(0);
  expect(context.errors).toEqual([]);
});

test('user does not cancel another capacity batch after a second confirmed rejection in the same round', async ({ page }) => {
  // Given thirty matching rows exist (below the 40-order continuous auto-cleanup threshold, while other contracts fill the cap)
  // and the native API rejects both the initial and resumed submission.
  const orders = capacityOrders(30);
  const context = await openCapacity(page, orders, {
    orderRowsPageSize: 8, submitApiResponses: [capacityRejection, capacityRejection],
  });

  // When one full recovery still cannot satisfy capacity and the user stops in the declared recovery wait.
  await startContinuous(page);
  await advanceTo(page, 'the second rejected response', async () => (await readFixtureState(page)).events
    .filter(({ type }) => type === 'order-submit-api-rejected').length === 2);
  await page.clock.runFor(100);
  await page.locator('[data-ladder-stop]').evaluate(button => button.click());
  await page.clock.runFor(3000);

  // Then only the first thirty cancellations are counted and no duplicated or third submission occurs.
  const state = await readFixtureState(page);
  expect(state.orders).toEqual(orders.slice(30));
  expect(state.events.filter(({ type }) => type === 'row-cancel-cleared')).toHaveLength(30);
  expect(state.events.filter(({ type }) => type === 'order-submitted')).toHaveLength(2);
  expect(state.events.filter(({ type }) => type === 'order-submit-api-success')).toEqual([]);
  await expect(page.locator(STATUS)).toContainText('撤 30 笔');
  await expect(page.locator(STATUS)).toContainText('累计 0 笔');
  expect(context.errors).toEqual([]);
});

test('user cancels no orders while the native list renders a previous snapshot of the same size', async ({ page }) => {
  // Given the Basic filter is active but its native data changed before the rendered rows did.
  const orders = capacityOrders(4);
  await openCapacity(page, orders, {}, { hideOtherSymbols: true });
  await page.locator('.orders-content').evaluate(host => {
    const list = host.__reactFiber$fixture.return.return.return.stateNode.current.child.child.memoizedProps;
    list.data = list.data.map((item, i) => i ? item : { ...item, clientOrderId: 'replacement-order' });
  });

  // When Binance rejects a submission and never commits the matching window.
  await startContinuous(page);
  await advanceTo(page, 'the incomplete native list deadline', async () =>
    (await page.locator(STATUS).textContent()).includes('7 秒内未加载完成'), { step: 250, limit: 10500 });

  // Then the stale rows cannot authorize a single cancellation.
  const state = await readFixtureState(page);
  expect(state.events.filter(event => event.type === 'row-cancel-requested')).toEqual([]);
  expect(state.orders).toEqual(orders);
});

test('user can free capacity after scrolling restores an outdated native window', async ({ page }) => {
  // Given the native list replaced an order while the mounted window was away from both ends.
  const orders = capacityOrders(10);
  const context = await openCapacity(page, orders, { orderRowsPageSize: 8 }, { hideOtherSymbols: true });
  await page.locator('.orders-content').evaluate(host => {
    host.scrollTop = 12;
    const currentHost = host.__reactFiber$fixture.return.return.return.stateNode.current.child.child.child;
    const rendered = currentHost.memoizedProps.children[1].props.children[1];
    const current = rendered[0];
    rendered[0] = { ...current, props: { ...current.props, orderId: 'obsolete' } };
    currentHost.child.memoizedProps = rendered[0].props;
    host.addEventListener('scroll', () => {
      if (host.scrollTop !== 0) return;
      rendered[0] = current;
      currentHost.child.memoizedProps = current.props;
      host.firstElementChild.replaceWith(host.firstElementChild);
    });
  });

  // When capacity recovery needs the whole current list.
  await startContinuous(page);
  await finishFirstRound(page, context);

  // Then only the ten current matching IDs were clicked, in farthest-first order.
  const state = await readFixtureState(page);
  expect(state.events.filter(event => event.type === 'row-cancel-requested').map(event => event.orderId))
    .toEqual(Array.from({ length: 10 }, (_, i) => 'same-' + (9 - i)));
});

for (const condition of ['loading', 'hasMore', 'previous symbol filter']) {
  test(`user cancels no orders when the visible list is complete but native ${condition} is active`, async ({ page }) => {
    // Given all rows are visible while the native owner says its data may still change.
    const orders = capacityOrders(3);
    await openCapacity(page, orders, {}, { hideOtherSymbols: true });
    await page.locator('.orders-content').evaluate((host, flag) => {
      const current = host.__reactFiber$fixture.return.return.return.stateNode.current.child.child.child;
      const list = current.return.memoizedProps;
      if (flag === 'previous symbol filter') {
        const first = { ...list.data[0], symbol: 'BTCUSDT' };
        list.data = [first, ...list.data.slice(1)];
        current.memoizedProps.children[1].props.children[1][0] = list.renderItem(first);
      } else list[flag] = true;
    }, condition);

    // When a capacity rejection requires ranking the entire native list.
    await startContinuous(page);
    await advanceTo(page, 'the incomplete native list deadline', async () =>
      (await page.locator(STATUS).textContent()).includes('7 秒内未加载完成'), { step: 250, limit: 10500 });

    // Then visible rows alone cannot authorize any cancellation.
    const state = await readFixtureState(page);
    expect(state.events.filter(event => event.type === 'row-cancel-requested')).toEqual([]);
    expect(state.orders).toEqual(orders);
  });
}

const immediateSuccess = { outcome: 'success', delivery: 'immediate' };

test('user frees the fifty farthest slots and completes an ordinary close ladder at the order cap', async ({ page }) => {
  // Given sixty matching close orders and unrelated rows fill the symbol's order capacity.
  const orders = capacityOrders(60);
  const context = await openCapacity(page, orders, {
    submitApiResponses: [capacityRejection, ...Array.from({ length: 5 }, () => immediateSuccess)],
  });

  // When an ordinary click starts a close-short ladder whose first maker is rejected for the order cap.
  await startOrdinaryClose(page);
  await advanceClockUntil(page, async () => (await page.locator(STATUS).textContent()).includes('已完成'),
    'The ordinary close ladder must finish after freeing capacity', { step: 100 });
  // The status proves the task ended; the advance delivers the panel render that removes Stop.
  await page.clock.runFor(1_000);

  // Then only the fifty farthest same-direction rows are cancelled and the same ladder resumes to completion.
  const state = await readFixtureState(page);
  const farthest = Array.from({ length: 50 }, (_, index) => 'same-' + (59 - index));
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId)).toEqual(farthest);
  expect(state.orders).toEqual([...orders.slice(0, 10), ...orders.slice(60)]);
  expect(state.events.filter(({ type }) => type === 'order-submit-api-success')).toHaveLength(5);
  expect(state.events.filter(({ type }) => type === 'order-submitted')).toHaveLength(6);
  expect(state.events.filter(({ type }) => type === 'cancel-requested')).toEqual([]);
  await expect(page.locator(STATUS)).toContainText('已挂 5/5');
  await expect(page.locator(STATUS)).toContainText('已撤 50');
  await expect(page.locator('[data-ladder-stop]')).toHaveCount(0);
  expect(context.errors).toEqual([]);
});

test('user stops an ordinary close ladder that reaches the order cap again after freeing slots once', async ({ page }) => {
  // Given sixty matching close orders fill the capacity and the exchange keeps rejecting for the cap.
  const orders = capacityOrders(60);
  const context = await openCapacity(page, orders, {
    submitApiResponses: [capacityRejection, capacityRejection, ...Array.from({ length: 5 }, () => immediateSuccess)],
  });

  // When an ordinary click starts the close-short ladder.
  await startOrdinaryClose(page);
  await advanceClockUntil(page, async () => (await page.locator(STATUS).textContent()).includes('失败'),
    'The repeated capacity rejection must end the ordinary ladder', { step: 100 });

  // Then capacity is freed only once in that click, and nothing else is cancelled or placed.
  await expect(page.locator(STATUS)).toContainText('已释放挂单名额，但本轮仍达到最大下单限制');
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested')).toHaveLength(50);
  expect(state.events.filter(({ type }) => type === 'order-submit-api-success')).toEqual([]);
  expect(context.errors).toEqual([]);
});

test('user frees order capacity at most once per click when the reduce-only replacement then reaches the cap', async ({ page }) => {
  // Given sixty matching close orders, a first maker rejected as a reduce-only conflict, and a replacement maker rejected for the cap.
  const orders = capacityOrders(60);
  const reduceOnly = { outcome: 'rejected', delivery: 'immediate', code: '90802022', message: 'Reduce only order rejected' };
  const context = await openCapacity(page, orders, {
    submitApiResponses: [reduceOnly, capacityRejection, ...Array.from({ length: 5 }, () => immediateSuccess)],
  }, {}, { replacementStream: true });

  // When an ordinary click starts the close-short ladder.
  await startOrdinaryClose(page);
  await advanceClockUntil(page, async () => (await page.locator(STATUS).textContent()).includes('失败'),
    'The capacity rejection after the replacement must end the click', { step: 100 });

  // Then only the replacement's own cancellation ran, and the capacity rejection was not recovered again.
  await expect(page.locator(STATUS)).toContainText('90802025');
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested')).toHaveLength(1);
  expect(state.events.filter(({ type }) => type === 'order-submit-api-success')).toEqual([]);
  expect(context.errors).toEqual([]);
});

test('user never re-clicks a close order the preflight saw expire when the same click frees order capacity', async ({ page }) => {
  // Given sixty matching close orders reserve a 60 short position, so the preflight must free the farthest one.
  await installScenarioClock(page);
  const orders = capacityOrders(60);
  const scenario = createCancelScenario({
    positions: [{ symbol: CURRENT_SYMBOL, side: 'SHORT', quantity: '60' }],
    orders,
    ui: { tradeMode: 'CLOSE', accountTab: 'openOrders', hideOtherSymbols: false },
    host: { submitApiResponses: [capacityRejection, ...Array.from({ length: 5 }, () => immediateSuccess)] },
  });
  const context = await openUserscriptScenario(page, scenario, { replacementStream: true, holdRowCancelResponses: true });
  await pauseScenarioClock(page);
  const expired = orders.find(({ id }) => id === 'same-59');

  // When that order expires before its preflight cancellation, its row lingers, and the first maker then hits the cap.
  await startOrdinaryClose(page);
  await advanceClockUntil(page, () => context.pendingCancelOrderIds().includes(expired.orderId),
    'The preflight must select the farthest close order', { step: 100 });
  context.publishTerminalUpdate({ s: expired.symbol, i: expired.orderId, c: expired.clientOrderId,
    x: 'EXPIRED', X: 'EXPIRED', q: expired.quantity, z: '0', er: '4' });
  context.releaseCancelResponse(expired.orderId, { status: 200, body: {
    code: '90802011', message: '撤单失败，该委托单已经被撤销或者成交，请刷新您的委托列表', data: null, success: false,
  } });
  const released = new Set([expired.orderId]);
  await advanceClockUntil(page, async () => {
    for (const id of context.pendingCancelOrderIds()) {
      if (released.has(id)) continue;
      released.add(id);
      context.releaseCancelResponse(id);
    }
    return (await page.locator(STATUS).textContent()).includes('已完成');
  }, 'Capacity recovery must finish the ladder', { step: 100, timeout: 20_000 });

  // Then capacity recovery skipped the expired row and freed the next fifty farthest orders instead.
  const state = await readFixtureState(page);
  const capacity = Array.from({ length: 50 }, (_, index) => 'same-' + (58 - index));
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId))
    .toEqual(['same-59', ...capacity]);
  expect(state.events.filter(({ type }) => type === 'order-submit-api-success')).toHaveLength(5);
  expect(context.errors).toEqual([]);
});

test('user stops an ordinary close ladder when every preflight pass finds its farthest order already expired', async ({ page }) => {
  // Given sixty matching close orders reserve more than a 55 short position.
  await installScenarioClock(page);
  const orders = capacityOrders(60);
  const scenario = createCancelScenario({
    positions: [{ symbol: CURRENT_SYMBOL, side: 'SHORT', quantity: '55' }],
    orders,
    ui: { tradeMode: 'CLOSE', accountTab: 'openOrders', hideOtherSymbols: false },
    host: { submitApiResponses: Array.from({ length: 5 }, () => immediateSuccess) },
  });
  const context = await openUserscriptScenario(page, scenario, { replacementStream: true, holdRowCancelResponses: true });
  await pauseScenarioClock(page);

  // When the farthest selected order of each of three preflight passes has already expired.
  await startOrdinaryClose(page);
  for (const id of ['same-59', 'same-58', 'same-57']) {
    const order = orders.find(item => item.id === id);
    await advanceClockUntil(page, () => context.pendingCancelOrderIds().includes(order.orderId),
      `The preflight must select ${id}`, { step: 100 });
    context.publishTerminalUpdate({ s: order.symbol, i: order.orderId, c: order.clientOrderId,
      x: 'EXPIRED', X: 'EXPIRED', q: order.quantity, z: '0', er: '4' });
    context.releaseCancelResponse(order.orderId, { status: 200, body: {
      code: '90802011', message: '撤单失败，该委托单已经被撤销或者成交，请刷新您的委托列表', data: null, success: false,
    } });
  }
  await advanceClockUntil(page, async () => (await page.locator(STATUS).textContent()).includes('失败'),
    'The third vanished pass must stop the ladder', { step: 100 });

  // Then the ladder stops after three passes, each clicking only its own new target, and places nothing.
  await expect(page.locator(STATUS)).toContainText('已有同向平仓挂单持续变化，已停止');
  const state = await readFixtureState(page);
  expect(state.events.filter(({ type }) => type === 'row-cancel-requested').map(({ orderId }) => orderId))
    .toEqual(['same-59', 'same-58', 'same-57']);
  expect(state.events.filter(({ type }) => type === 'order-submitted')).toEqual([]);
  expect(context.errors).toEqual([]);
});
