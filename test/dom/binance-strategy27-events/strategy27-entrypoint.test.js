import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';
import test from 'node:test';
import { createStrategy27OverlayHost } from '../../helpers/strategy27-overlay-host.js';
import { createStrategyPromptBoundary, installStrategyClock, observeStrategyQueries } from '../../helpers/strategy-migration-boundaries.js';

const fixtures = JSON.parse(readFileSync(new URL('../../fixtures/strategy27-compound-candidates.json', import.meta.url), 'utf8'));
let importNumber = 0;

async function until(predicate) {
  const deadline = performance.now() + 2000;
  while (!predicate()) {
    if (performance.now() > deadline) throw new Error('Entrypoint condition deadline exceeded');
    await new Promise(setImmediate);
  }
}

async function harness(t, { generated = false, holdCandle = false, locale = 'zh-CN', routeSymbol = 'BTCUSDT', candidateFixture = fixtures[0], preferences = new Map() } = {}) {
  const host = createStrategy27OverlayHost({ symbol: routeSymbol,
    priceToCoordinate: price => 2000 - price * 10, coordinateToPrice: y => (2000 - y) / 10 });
  const { dom, chart, overlay } = host;
  dom.reconfigure({ url: `https://www.binance.com/${locale}/futures/${routeSymbol}` });
  const page = dom.window;
  const clock = installStrategyClock(t, page);
  const queries = observeStrategyQueries(page.document);
  const promptBoundary = createStrategyPromptBoundary();
  page.prompt = promptBoundary.pagePrompt;
  let candleHeld = holdCandle;
  let heldTime = null;
  overlay.timeScale.timePointToIndex = time => candleHeld || time === heldTime ? null : time;
  chart.getSeries = () => ({ data: () => ({ valueAt: time => [time, 100, 101, 99, 100] }) });
  const markers = () => new Map(host.markers().map(node => [node.getAttribute('data-marker-id'), node]));
  const timers = clock.intervals;
  const menus = new Map();
  const menuIds = new Map();
  const requests = [];
  const prompts = promptBoundary.messages;
  const preferenceWrites = [];
  const globals = {
    unsafeWindow: page,
    prompt: promptBoundary.sandboxPrompt,
    GM_getValue: (key, initial) => preferences.has(key) ? preferences.get(key) : key === 'strategy27GatewayAuthSecret' ? 'synthetic-test-value' : initial,
    GM_setValue: (key, value) => {
      if (!['strategy27StatusPosition', 'strategy27EventPanelCollapsed'].includes(key)) throw new Error('Unexpected settings write');
      preferences.set(key, value);
      preferenceWrites.push({ key, value });
    },
    GM_registerMenuCommand: (name, callback, options = {}) => {
      const id = options.id ?? menuIds.size + 1;
      if (menuIds.has(id)) menus.delete(menuIds.get(id));
      menuIds.set(id, name);
      menus.set(name, callback);
      return id;
    },
    GM_xmlhttpRequest: (options) => {
      const path = new URL(options.url).pathname;
      const request = { kind: path.includes('/compound-candidates') ? 'compound' : 'ordinary', options, settled: false, aborted: false };
      requests.push(request);
      return { abort() { request.aborted = true; request.settled = true; options.onabort(); } };
    },
  };
  for (const [name, value] of Object.entries(globals)) {
    assert.equal(Object.hasOwn(globalThis, name), false);
    globalThis[name] = value;
  }
  t.after(async () => {
    page.dispatchEvent(new page.Event('beforeunload'));
    await new Promise(setImmediate);
    for (const name of Object.keys(globals)) delete globalThis[name];
    assert.deepEqual([host.created.length, host.removed.length, host.saves.length], [0, 0, 0]);
    assert.deepEqual([...host.shapes.keys()], ['user-owned']);
    assert.deepEqual([host.interval.size, host.loaded.size, overlay.subscriptions], [0, 0, 0]);
    dom.window.close();
  });
  if (generated) {
    const artifact = new URL('../../../scripts/binance-strategy27-events.user.js', import.meta.url);
    runInThisContext(readFileSync(artifact, 'utf8'), { filename: artifact.pathname });
  } else {
    await import(`../../../src/binance-strategy27-events/index.user.js?entry-test=${++importNumber}`);
  }
  const pending = (kind) => requests.filter((request) => request.kind === kind && !request.settled);
  async function respond(kind, body, status = 200) {
    await until(() => pending(kind).length > 0);
    assert.equal(pending(kind).length, 1);
    const request = pending(kind)[0];
    request.settled = true;
    request.options.onload({ status, responseText: typeof body === 'string' ? body : JSON.stringify(body) });
  }
  async function candidate(sequence = 2, cursor = '1-0', next = '2-0') {
    await respond('compound', {
      schema_version: 1, status: 'ok', requested_cursor: cursor, next_cursor: next,
      messages: [{ schema_version: 1, projection_kind: 'compound_candidate', runtime_epoch: 'a'.repeat(32),
        sequence, message_kind: 'candidate', symbol: candidateFixture.symbol, observed_at_ms: 7000, payload: candidateFixture }],
    });
    await until(() => pending('compound').length === 1);
  }
  return {
    page, chart, overlay, interval: host.interval, markers, requests, pending, respond, candidate, timers, menus, prompts, queries, promptBoundary, preferences, preferenceWrites,
    reset: () => respond('compound', { schema_version: 1, status: 'bootstrap', projection_kind: 'compound_candidates', requested_cursor: null, next_cursor: '1-0', runtime_epoch: 'a'.repeat(32), last_sequence: 1, bootstrap_observed_at_ms: 7000, records: [] }),
    ordinaryBootstrap: () => respond('ordinary', { schema_version: 1, status: 'bootstrap', projection_kind: 'strategy27_events', requested_cursor: null, next_cursor: '1-0', runtime_epoch: 'a'.repeat(32), last_sequence: 1, bootstrap_observed_at_ms: 7000, records: [] }),
    rows: () => page.document.querySelectorAll('[data-role="compound-row"]').length,
    tick: () => clock.advance(1000),
    clear: () => menus.get('清除策略 27 图表标注')(),
    restart: () => menus.get('重新连接策略 27 并恢复历史')(),
    setNow: value => clock.setTime(value),
    setResolution: host.setResolution,
    holdTime(time) { heldTime = time; },
    releaseCandle() { candleHeld = false; heldTime = null; host.fireDataUpdated(); },
  };
}

for (const generated of [false, true]) {
  test(`user gets no Strategy27 panel or requests on home from the ${generated ? 'generated' : 'source'} entrypoint`, async t => {
    // Given a non-trading home route still contains stale native chart markup
    const h = await harness(t, { generated, routeSymbol: 'home' });
    // When retained route observation samples the page again
    h.tick();
    // Then neither strategy status nor clients nor drawings are created
    assert.equal(h.page.document.getElementById('jh-strategy27-event-status'), null);
    assert.equal(h.requests.length, 0);
    assert.deepEqual([...h.markers().keys()], []);
  });
}

for (const generated of [false, true]) {
  test(`user retains the Strategy27 detail fold choice across chart contexts in the ${generated ? 'generated' : 'source'} entrypoint`, async t => {
    // Given this installation has a saved collapsed event panel
    const preferences = new Map([['strategy27EventPanelCollapsed', true]]);
    const h = await harness(t, { generated, preferences });
    const body = () => h.page.document.querySelector('#jh-strategy27-event-panel [data-role="panel-body"]');
    assert.equal(body().style.display, 'none');

    // When the user expands it and switches away from and back to the one-second chart
    h.page.document.querySelector('#jh-strategy27-event-panel [data-role="collapse"]').click();
    h.setResolution('5');
    h.tick();
    h.setResolution('1S');
    h.tick();

    // Then the recreated panel uses the saved expanded state and no position was changed
    assert.equal(body().style.display, 'block');
    assert.deepEqual(h.preferenceWrites, [{ key: 'strategy27EventPanelCollapsed', value: false }]);
  });

  test(`user sees no Strategy27 status on another chart interval from the ${generated ? 'generated' : 'source'} entrypoint`, async t => {
    // Given the status is shown on the one-second chart.
    const h = await harness(t, { generated });
    const status = () => h.page.document.getElementById('jh-strategy27-event-status');
    assert.notEqual(status(), null);

    // When the user changes the interval and later returns.
    h.setResolution('5');
    h.tick();
    const onFiveMinutes = status();
    h.setResolution('1S');
    h.tick();

    // Then the status exists only on the one-second chart.
    assert.equal(onFiveMinutes, null);
    assert.match(status().textContent, /^策略 27 /);
  });

  test(`user drags and retains an independent readable Strategy27 status from the ${generated ? 'generated' : 'source'} entrypoint`, async t => {
    // Given the script has its own saved status position
    const preferences = new Map([['strategy27StatusPosition', { left: 120, top: 160 }]]);
    const h = await harness(t, { generated, preferences });
    const status = h.page.document.getElementById('jh-strategy27-event-status');
    const captured = new Set();
    status.setPointerCapture = id => captured.add(id);
    status.hasPointerCapture = id => captured.has(id);
    status.releasePointerCapture = id => captured.delete(id);
    status.getBoundingClientRect = () => ({ left: parseFloat(status.style.left), top: parseFloat(status.style.top), width: 260, height: 32 });
    const pointer = (type, x, y) => status.dispatchEvent(new h.page.PointerEvent(type, {
      bubbles: true, pointerId: 27, isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y,
    }));

    // When the user drags the status and the page changes its language
    pointer('pointerdown', 130, 170);
    pointer('pointermove', 190, 210);
    pointer('pointerup', 190, 210);
    h.page.history.pushState({}, '', '/en/futures/BTCUSDT');
    h.tick();

    // Then only its position is saved once and the text remains readable
    assert.equal(status.style.left, '180px');
    assert.equal(status.style.top, '200px');
    assert.equal(status.style.background, 'var(--color-BasicBg)');
    assert.equal(status.style.color, 'var(--color-PrimaryText)');
    assert.equal(status.style.pointerEvents, 'auto');
    assert.match(status.textContent, /^Strategy 27 /);
    assert.deepEqual(h.preferenceWrites, [{ key: 'strategy27StatusPosition', value: { left: 180, top: 200 } }]);
    assert.equal(captured.size, 0);

    // When navigation removes the status during another drag
    pointer('pointerdown', 190, 210);
    h.page.history.pushState({}, '', '/zh-CN/futures/home');
    pointer('pointermove', 290, 310);
    pointer('pointerup', 290, 310);
    h.page.dispatchEvent(new h.page.Event('blur'));

    // Then removed status listeners cannot write a preference or retain capture
    assert.equal(h.page.document.getElementById('jh-strategy27-event-status'), null);
    assert.equal(captured.size, 0);
    assert.equal(h.preferenceWrites.length, 1);
  });
}

test('user observes that real entrypoint starts independent clients and manual clear preserves compound replay identity', async (t) => {
  // Given the Binance page, gateway requests and Strategy 27 installation
  const h = await harness(t);
  assert.equal(h.timers.size, 1);
  assert.equal(h.pending('ordinary').length, 1);
  // When h.reset processes the configured inputs
  await h.reset();
  await h.candidate();
  // Then user observes that real entrypoint starts independent clients and manual clear preserves compound replay identity
  assert.equal(h.rows(), 1);
  assert.equal(h.markers().size, 2);
  h.clear();
  assert.equal(h.rows(), 0);
  assert.deepEqual([...h.markers().keys()], []);
  await h.candidate(3, '2-0', '3-0');
  assert.equal(h.rows(), 0);
  assert.equal(h.markers().size, 0);
  assert.equal(h.pending('ordinary').length, 1);
});

test('user observes that each context tick discovers the chart root once without restarting healthy clients', async (t) => {
  // Given the Binance page, gateway requests and Strategy 27 installation
  const h = await harness(t);
  // When h.queries.reset processes the configured inputs
  h.queries.reset();
  for (let index = 0; index < 10; index += 1) h.tick();
  // Then user observes that each context tick discovers the chart root once without restarting healthy clients
  assert.equal(h.queries.count('.chart-widget-root'), 10);
  assert.equal(h.pending('ordinary').length, 1);
  assert.equal(h.pending('compound').length, 1);
});

test('user observes that ordinary failure does not stop compound; the existing timer expires candidates and interval changes abort both', async (t) => {
  // Given the Binance page, gateway requests and Strategy 27 installation
  const h = await harness(t);
  // When h.respond processes the configured inputs
  await h.respond('ordinary', 'invalid JSON');
  await h.reset();
  await h.candidate();
  // Then user observes that ordinary failure does not stop compound; the existing timer expires candidates and interval changes abort both
  assert.equal(h.rows(), 1);
  h.setNow(7207001);
  h.tick();
  assert.equal(h.rows(), 0);
  assert.equal(h.markers().size, 0);
  assert.equal(h.pending('compound').length, 1);
  h.setResolution('1');
  h.tick();
  assert.equal(h.pending('compound').length, 0);
  assert.equal(h.requests.at(-1).aborted, true);
  assert.equal(h.page.document.querySelector('[data-role="compound-status"]'), null);
  assert.equal(h.markers().size, 0);
});

test('user observes that an unsupported compound route leaves ordinary polling alive without restarting on each context tick', async (t) => {
  // Given the Binance page, gateway requests and Strategy 27 installation
  const h = await harness(t);
  // When h.respond processes the configured inputs
  await h.respond('compound', '<html>missing route</html>', 404);
  await until(() => h.page.document.querySelector('[data-role="compound-status"]')?.textContent === '网关尚未启用复合候选');
  h.tick();
  h.tick();
  // Then user observes that an unsupported compound route leaves ordinary polling alive without restarting on each context tick
  assert.equal(h.requests.filter((request) => request.kind === 'compound').length, 1);
  assert.equal(h.pending('ordinary').length, 1);
  h.page.history.pushState({}, '', '/zh-CN/markets');
  assert.equal(h.pending('ordinary').length, 0);
  assert.equal(h.page.document.querySelector('[data-role="compound-status"]'), null);
  assert.equal(h.markers().size, 0);
});

test('user observes that a disappearing chart root retires both clients and removes only owned entities', async (t) => {
  // Given the Binance page, gateway requests and Strategy 27 installation
  const h = await harness(t);
  // When h.reset processes the configured inputs
  await h.reset();
  await h.candidate();
  h.page.document.querySelector('.chart-widget-root').setAttribute('data-hidden', '');
  h.tick();
  // Then user observes that a disappearing chart root retires both clients and removes only owned entities
  assert.equal(h.pending('ordinary').length, 0);
  assert.equal(h.pending('compound').length, 0);
  assert.equal(h.rows(), 0);
  assert.deepEqual([...h.markers().keys()], []);
});

test('user observes that generated install artifact receives a candidate and cleans up its paired entities without affecting ordinary polling', async (t) => {
  // Given the Binance page, gateway requests and Strategy 27 installation
  const h = await harness(t, { generated: true });
  // When h.reset processes the configured inputs
  await h.reset();
  await h.candidate();
  // Then user observes that generated install artifact receives a candidate and cleans up its paired entities without affecting ordinary polling
  assert.equal(h.rows(), 1);
  assert.equal(h.markers().size, 2);
  const [icon, label] = [...h.markers().values()];
  assert.equal(icon.localName, 'path');
  assert.equal(icon.getAttribute('d'), 'M 0 18 L -12 2 L -4 2 L -4 -18 L 4 -18 L 4 2 L 12 2 Z');
  assert.equal(label.textContent, '候选高');
  assert.equal(h.pending('ordinary').length, 1);
  h.clear();
  assert.equal(h.rows(), 0);
  assert.deepEqual([...h.markers().keys()], []);
  assert.equal(h.pending('ordinary').length, 1);
  h.setResolution('1');
  h.tick();
  assert.equal(h.pending('ordinary').length, 0);
  assert.equal(h.pending('compound').length, 0);
});

for (const generated of [false, true]) {
  test(`user observes that ${generated ? 'generated' : 'source'} context timer preserves SVG candidates without gateway traffic or native writes`, async (t) => {
    // Given the Binance page, gateway requests and Strategy 27 installation
    const h = await harness(t, { generated });
    // When h.reset processes the configured inputs
    await h.reset();
    await h.candidate();
    const oldIds = [...h.markers().keys()];
    h.tick();
    await until(() => h.markers().size === 2);
    // Then user observes that the selected case context timer preserves SVG candidates without gateway traffic or native writes
    assert.equal(h.rows(), 1);
    assert.deepEqual([...h.markers().keys()], oldIds);
    const retainedIds = [...h.markers().keys()];
    h.tick();
    await new Promise(setImmediate);
    assert.deepEqual([...h.markers().keys()], retainedIds);
    h.clear();
    h.tick();
    await new Promise(setImmediate);
    assert.equal(h.markers().size, 0);
    assert.equal(h.rows(), 0);
    await h.candidate(3, '2-0', '3-0');
    assert.equal(h.rows(), 0);
    assert.deepEqual([...h.markers().keys()], []);
  });
}

function ordinaryMessage() {
  const snapshot = {
    bucket_start_ms: 1000, bucket_end_ms: 1250, source_bucket_count: 1,
    bucket_trigger_reasons: ['aggressive_buy_to_ask_depth'],
    candidate_observations: ['bullish_sell_impact_failure'],
    aggressive_buy: { notional: '1200', trade_count: 3, to_opposite_depth: '0.4' },
    aggressive_sell: { notional: '200', trade_count: 1, to_opposite_depth: '0.1' },
    bid: { observed_addition_notional: '300', observed_decrease_notional: '100', best_price_migration_bps: '0.2', addition_to_depth: '0.3', decrease_to_depth: '0.1' },
    ask: { observed_addition_notional: '100', observed_decrease_notional: '500', best_price_migration_bps: '-0.4', addition_to_depth: '0.1', decrease_to_depth: '0.5' },
    price_response: { mid: '100', mid_return_bps: '2.5', spread_bps: '1.2', spread_change_bps: '-0.2' },
  };
  return {
    schema_version: 2, strategy_id: '27', spec_version: '27_2_spec_v10', runtime_epoch: 'a'.repeat(32),
    sequence: 2, message_kind: 'event_updated', symbol: 'BTC/USDT:USDT', event_id: 'b'.repeat(64),
    observed_at_ms: 2000, event_time_ms: 2000, data_status: 'active',
    payload: { event: {
      event_kind: 'orderflow_event', analysis_start_at_ms: 0, triggered_at_ms: 1000,
      active_end_at_ms: null, event_status: 'active', close_reason: null,
      trigger_reasons: ['aggressive_buy_to_ask_depth'],
      trigger_snapshot: { ...snapshot, candidate_observations: [] },
      latest_snapshot: { ...snapshot, source_bucket_count: 4, bucket_end_ms: 2000 },
    } },
  };
}

function ordinaryOutcomeMessage() {
  const ordinary = ordinaryMessage();
  return {
    ...ordinary,
    sequence: 3,
    message_kind: 'event_outcome',
    event_id: ordinary.event_id,
    observed_at_ms: 7000,
    event_time_ms: 7000,
    data_status: 'complete',
    payload: {
      event: {
        ...ordinary.payload.event,
        active_end_at_ms: 2000,
        event_status: 'complete',
        close_reason: 'quiet_period',
      },
      outcome: {
        window_seconds: 5,
        outcome_boundary_at_ms: 7000,
        outcome_status: 'complete',
        terminated_at_ms: null,
        termination_reason: null,
        boundary_mid: '99',
        return_from_trigger_bps: '-100',
        return_from_active_end_bps: '-100',
        maximum_upward_excursion_bps: '0',
        maximum_downward_excursion_bps: '100',
        pre_event_range_break_up: false,
        pre_event_range_break_down: true,
        spread_change_from_active_end_bps: '0.1',
        eligible_orderbook_observation_count: 4,
        impulse_direction: 'down',
        directional_outcome: 'continuation',
      },
    },
  };
}

function compoundMessage(payload = fixtures[0], sequence = 2, epoch = 'a'.repeat(32)) {
  return {
    schema_version: 1,
    projection_kind: 'compound_candidate',
    runtime_epoch: epoch,
    sequence,
    message_kind: 'candidate',
    symbol: payload.symbol,
    observed_at_ms: 7000,
    payload,
  };
}

for (const generated of [false, true]) {
  test(`user observes that ${generated ? 'generated' : 'source'} compound recovery retains exact paired entities across epochs, stale cursors and 503`, async (t) => {
    // Given the Binance page, gateway requests and Strategy 27 installation
    const h = await harness(t, { generated });
    // When h.ordinaryBootstrap processes the configured inputs
    await h.ordinaryBootstrap();
    await h.respond('ordinary', { schema_version: 1, status: 'ok', requested_cursor: '1-0', next_cursor: '2-0', messages: [ordinaryMessage()] });
    await until(() => h.pending('ordinary').length === 1);
    await h.reset();
    await h.respond('compound', { schema_version: 1, status: 'ok', requested_cursor: '1-0', next_cursor: '2-0', messages: [compoundMessage(fixtures[0], 2), compoundMessage(fixtures[1], 3)] });
    await until(() => h.pending('compound').length === 1);
    const ids = [...h.markers().keys()];
    const points = ids.map(id => h.markers().get(id).getAttribute('transform'));
    // Then user observes that the selected case compound recovery retains exact paired entities across epochs, stale cursors and 503
    assert.equal(ids.length, 5);
    assert.equal(h.rows(), 2);
    const epoch = 'b'.repeat(32);
    await h.respond('compound', { schema_version: 1, status: 'ok', requested_cursor: '2-0', next_cursor: '3-0', messages: [
      { ...compoundMessage(fixtures[0], 1, epoch), message_kind: 'stream_state', symbol: null, payload: { state: 'ready', reason: 'transport_recovered' } },
      compoundMessage(fixtures[0], 2, epoch), compoundMessage(fixtures[1], 3, epoch),
    ] });
    await until(() => h.pending('compound').length === 1);
    assert.deepEqual([...h.markers().keys()], ids);
    assert.equal(h.rows(), 2);
    await h.respond('compound', { schema_version: 1, status: 'reset', reason: 'stale_cursor', requested_cursor: '3-0', next_cursor: '5-0', messages: [] }, 409);
    await until(() => h.pending('compound').length === 1);
    assert.equal(new URL(h.pending('compound')[0].options.url).pathname, '/v1/strategy27/compound-candidates/bootstrap');
    assert.deepEqual([...h.markers().keys()], ids);
    await h.respond('compound', { schema_version: 1, status: 'bootstrap', projection_kind: 'compound_candidates', requested_cursor: null, next_cursor: '5-0', runtime_epoch: 'c'.repeat(32), last_sequence: 4, bootstrap_observed_at_ms: 7000, records: [compoundMessage(fixtures[0], 3, 'c'.repeat(32))] });
    await until(() => h.pending('compound').length === 1);
    assert.deepEqual([...h.markers().keys()], ids);
    assert.equal(h.rows(), 2, 'the candidate absent from the new snapshot remains visible');
    await h.respond('compound', { schema_version: 1, status: 'error', error_code: 'redis_unavailable' }, 503);
    await until(() => h.page.document.querySelector('[data-role="compound-status"]').dataset.state === 'inactive');
    assert.deepEqual([...h.markers().keys()], ids);
    assert.equal(h.pending('compound').length, 0);
    t.mock.timers.tick(2000);
    await until(() => h.pending('compound').length === 1);
    assert.equal(new URL(h.pending('compound')[0].options.url).pathname, '/v1/strategy27/compound-candidates/bootstrap');
    await h.respond('compound', { schema_version: 1, status: 'bootstrap', projection_kind: 'compound_candidates', requested_cursor: null, next_cursor: '8-0', runtime_epoch: 'd'.repeat(32), last_sequence: 1, bootstrap_observed_at_ms: 7000, records: [] });
    await until(() => h.pending('compound').length === 1);
    assert.deepEqual([...h.markers().keys()], ids);
    assert.deepEqual(ids.map(id => h.markers().get(id).getAttribute('transform')), points);
    assert.equal(h.rows(), 2);
    assert.equal(h.pending('ordinary').length, 1);
    h.setNow(7207001);
    h.tick();
    assert.deepEqual([...h.markers().keys()], []);
    assert.equal(h.rows(), 0);
  });

  test(`user observes that ${generated ? 'generated' : 'source'} compound projection failure clears invalid SVG and retains history until explicit recovery`, async (t) => {
    // Given the Binance page, gateway requests and Strategy 27 installation
    const h = await harness(t, { generated });
    // When h.reset processes the configured inputs
    await h.reset();
    await h.respond('compound', { schema_version: 1, status: 'ok', requested_cursor: '1-0', next_cursor: '2-0', messages: [compoundMessage(fixtures[0], 2), compoundMessage(fixtures[1], 3)] });
    await until(() => h.pending('compound').length === 1);
    const ids = [...h.markers().keys()];
    // Then user observes that the selected case compound projection failure clears invalid SVG and retains history until explicit recovery
    assert.equal(ids.length, 4);
    h.overlay.setProjection({ price: () => Number.NaN });
    h.overlay.events.modeChanged.emit();
    h.overlay.flushFrames();
    await until(() => h.page.document.querySelector('[data-role="compound-status"]').dataset.state === 'error');
    const surviving = [];
    assert.deepEqual([...h.markers().keys()], surviving);
    assert.equal(h.rows(), 2);
    assert.equal(h.pending('compound').length, 0);
    assert.equal(h.pending('ordinary').length, 1);
    assert.match(h.page.document.querySelector('[data-role="compound-status"]').textContent, /历史记录已保留.*coordinates are invalid/);
    h.tick();
    await new Promise(setImmediate);
    assert.deepEqual([...h.markers().keys()], surviving);
    h.clear();
    assert.deepEqual([...h.markers().keys()], []);
    assert.equal(h.rows(), 0);
    assert.match(h.page.document.querySelector('[data-role="compound-status"]').textContent, /coordinates are invalid/);
    h.overlay.setProjection({ price: value => 2000 - value * 10 });
    h.restart();
    await h.reset();
    await h.candidate();
    assert.equal(h.rows(), 1);
    assert.equal(h.markers().size, 2);
    await h.respond('compound', 'invalid JSON');
    await until(() => h.page.document.querySelector('[data-role="compound-status"]').dataset.state === 'error');
    h.setResolution('1');
    h.tick();
    assert.deepEqual([...h.markers().keys()], []);
    assert.equal(h.rows(), 0);
    assert.equal(h.pending('compound').length, 0);
  });

  test(`user observes that ${generated ? 'generated' : 'source'} refresh bootstrap rebuilds ordinary and compound markers before live polling`, async (t) => {
    // Given the Binance page, gateway requests and Strategy 27 installation
    const h = await harness(t, { generated });
    // When ordinaryMessage processes the configured inputs
    const ordinary = ordinaryMessage();
    const outcome = ordinaryOutcomeMessage();
    await h.respond('ordinary', {
      schema_version: 1,
      status: 'bootstrap',
      projection_kind: 'strategy27_events',
      requested_cursor: null,
      next_cursor: '3-0',
      runtime_epoch: ordinary.runtime_epoch,
      last_sequence: outcome.sequence,
      bootstrap_observed_at_ms: 7000,
      records: [{
        event_id: ordinary.event_id,
        event_envelope: ordinary,
        marker_envelope: ordinary,
        outcome_envelope: null,
      }, {
        event_id: outcome.event_id,
        event_envelope: outcome,
        marker_envelope: null,
        outcome_envelope: outcome,
      }],
    });
    await h.respond('compound', {
      schema_version: 1,
      status: 'bootstrap',
      projection_kind: 'compound_candidates',
      requested_cursor: null,
      next_cursor: '2-0',
      runtime_epoch: 'a'.repeat(32),
      last_sequence: 2,
      bootstrap_observed_at_ms: 7000,
      records: [compoundMessage()],
    });
    await until(() => h.markers().size === 3);
    // Then user observes that the selected case refresh bootstrap rebuilds ordinary and compound markers before live polling
    assert.equal(h.page.document.querySelectorAll('[data-role="event-row"]').length, 1);
    assert.equal(h.rows(), 1);
    assert.equal(h.pending('ordinary').length, 1);
    assert.equal(h.pending('compound').length, 1);
    assert.deepEqual(
      h.requests.slice(0, 2).map(({ options }) => new URL(options.url).pathname).sort(),
      ['/v1/strategy27/compound-candidates/bootstrap', '/v1/strategy27/events/bootstrap'],
    );
  });
}

for (const generated of [false, true]) {
  test(`user observes that ${generated ? 'generated' : 'source'} timer preserves ordinary SVG nodes and prunes both retained lifecycles`, async (t) => {
    // Given the Binance page, gateway requests and Strategy 27 installation
    const h = await harness(t, { generated });
    // When h.ordinaryBootstrap processes the configured inputs
    await h.ordinaryBootstrap();
    await h.respond('ordinary', { schema_version: 1, status: 'ok', requested_cursor: '1-0', next_cursor: '2-0', messages: [ordinaryMessage()] });
    await until(() => h.markers().size === 1 || h.page.document.getElementById('jh-strategy27-event-status')?.dataset.state === 'error');
    // Then user observes that the selected case timer preserves ordinary SVG nodes and prunes both retained lifecycles
    assert.equal(h.markers().size, 1, h.page.document.getElementById('jh-strategy27-event-status')?.textContent);
    const oldOrdinary = [...h.markers().keys()][0];
    h.tick();
    await until(() => h.markers().size === 1);
    assert.equal(h.markers().has(oldOrdinary), true);
    assert.equal(h.pending('ordinary').length, 1);
    await h.reset();
    await h.candidate();
    assert.equal(h.markers().size, 3);
    h.setNow(7207001);
    h.tick();
    await new Promise(setImmediate);
    assert.equal(h.rows(), 0);
    assert.equal(h.page.document.querySelectorAll('[data-role="event-row"]').length, 0);
    assert.deepEqual([...h.markers().keys()], []);
  });
}

test('user observes that timer expiry cancels an ordinary first creation that is still awaiting TradingView', async (t) => {
  // Given the Binance page, gateway requests and Strategy 27 installation
  const h = await harness(t, { holdCandle: true });
  // When h.ordinaryBootstrap processes the configured inputs
  await h.ordinaryBootstrap();
  await h.respond('ordinary', { schema_version: 1, status: 'ok', requested_cursor: '1-0', next_cursor: '2-0', messages: [ordinaryMessage()] });
  await until(() => h.overlay.events.dataUpdated.size > 0);
  h.setNow(7207001);
  h.tick();
  h.releaseCandle();
  await until(() => h.pending('ordinary').length === 1);
  // Then user observes that timer expiry cancels an ordinary first creation that is still awaiting TradingView
  assert.deepEqual([...h.markers().keys()], []);
  assert.equal(h.page.document.querySelectorAll('[data-role="event-row"]').length, 0);
});

for (const generated of [false, true]) {
  test(`user observes that ${generated ? 'generated' : 'source'} live 503 retains ordinary history and resumes at the same cursor`, async (t) => {
    // Given the Binance page, gateway requests and Strategy 27 installation
    const h = await harness(t, { generated });
    // When h.ordinaryBootstrap processes the configured inputs
    await h.ordinaryBootstrap();
    await h.respond('ordinary', { schema_version: 1, status: 'ok', requested_cursor: '1-0', next_cursor: '2-0', messages: [ordinaryMessage()] });
    await until(() => h.pending('ordinary').length === 1);
    const ids = [...h.markers().keys()];
    // Then user observes that the selected case live 503 retains ordinary history and resumes at the same cursor
    assert.equal(ids.length, 1);
    await h.respond('ordinary', { schema_version: 1, status: 'error', error_code: 'redis_unavailable' }, 503);
    await until(() => h.page.document.getElementById('jh-strategy27-event-status') !== null);
    assert.equal(h.page.document.getElementById('jh-strategy27-event-status').dataset.state, 'inactive');
    h.tick();
    assert.deepEqual([...h.markers().keys()], ids);
    assert.equal(h.page.document.querySelectorAll('[data-role="event-row"]').length, 1);
    t.mock.timers.tick(999);
    assert.equal(h.pending('ordinary').length, 0);
    t.mock.timers.tick(1);
    await until(() => h.pending('ordinary').length === 1);
    assert.equal(new URL(h.pending('ordinary')[0].options.url).searchParams.get('cursor'), '2-0');
    await h.respond('ordinary', { schema_version: 1, status: 'ok', requested_cursor: '2-0', next_cursor: '3-0', messages: [{ ...ordinaryMessage(), sequence: 3 }] });
    await until(() => h.pending('ordinary').length === 1);
    assert.deepEqual([...h.markers().keys()], ids);
    assert.equal(h.page.document.querySelectorAll('[data-role="event-row"]').length, 1);
    assert.equal(h.page.document.getElementById('jh-strategy27-event-status'), null);
  });

  test(`user observes that ${generated ? 'generated' : 'source'} fatal projection retains panel history until expiry or explicit restart`, async (t) => {
    // Given the Binance page, gateway requests and Strategy 27 installation
    const h = await harness(t, { generated });
    // When h.ordinaryBootstrap processes the configured inputs
    await h.ordinaryBootstrap();
    const first = ordinaryMessage();
    const second = { ...ordinaryMessage(), event_id: 'c'.repeat(64), sequence: 3 };
    await h.respond('ordinary', { schema_version: 1, status: 'ok', requested_cursor: '1-0', next_cursor: '3-0', messages: [first, second] });
    await until(() => h.pending('ordinary').length === 1);
    // Then user observes that the selected case fatal projection retains panel history until expiry or explicit restart
    assert.equal(h.markers().size, 2);
    const ids = [...h.markers().keys()];
    h.overlay.setProjection({ price: () => Number.NaN });
    h.overlay.events.modeChanged.emit();
    h.overlay.flushFrames();
    await until(() => h.page.document.getElementById('jh-strategy27-event-status')?.dataset.state === 'error');
    assert.match(h.page.document.getElementById('jh-strategy27-event-status').textContent, /coordinates are invalid/);
    assert.deepEqual([...h.markers().keys()], []);
    assert.equal(h.page.document.querySelectorAll('[data-role="event-row"]').length, 2);
    assert.equal(h.pending('ordinary').length, 0);
    h.tick();
    await new Promise(setImmediate);
    assert.deepEqual([...h.markers().keys()], []);
    h.setNow(7207001);
    h.tick();
    assert.deepEqual([...h.markers().keys()], []);
    assert.equal(h.page.document.querySelectorAll('[data-role="event-row"]').length, 0);
    h.overlay.setProjection({ price: value => 2000 - value * 10 });
    h.setNow(7000);
    h.restart();
    assert.equal(h.pending('ordinary').length, 1);
    assert.equal(new URL(h.pending('ordinary')[0].options.url).pathname, '/v1/strategy27/events/bootstrap');
    await h.ordinaryBootstrap();
    await h.respond('ordinary', { schema_version: 1, status: 'ok', requested_cursor: '1-0', next_cursor: '2-0', messages: [first] });
    await until(() => h.pending('ordinary').length === 1);
    assert.equal(h.markers().size, 1);
    assert.equal(h.page.document.querySelectorAll('[data-role="event-row"]').length, 1);
  });
}

function ordinaryStreamReset(epoch = 'c'.repeat(32)) {
  return { ...ordinaryMessage(), runtime_epoch: epoch, sequence: 1,
    message_kind: 'stream_state', symbol: null, event_id: null,
    observed_at_ms: 7000, event_time_ms: 7000, data_status: 'ready',
    payload: { state: 'ready', reason: 'transport_recovered' } };
}

for (const generated of [false, true]) {
  test(`user observes that ${generated ? 'generated' : 'source'} transport epoch reset retains historical arrows and rehydrates without duplication`, async (t) => {
    // Given the Binance page, gateway requests and Strategy 27 installation
    const h = await harness(t, { generated });
    // When h.ordinaryBootstrap processes the configured inputs
    await h.ordinaryBootstrap();
    await h.respond('ordinary', { schema_version: 1, status: 'ok', requested_cursor: '1-0', next_cursor: '2-0', messages: [ordinaryMessage()] });
    await until(() => h.pending('ordinary').length === 1);
    const ids = [...h.markers().keys()];
    // Then user observes that the selected case transport epoch reset retains historical arrows and rehydrates without duplication
    assert.equal(ids.length, 1);
    await h.respond('ordinary', { schema_version: 1, status: 'ok', requested_cursor: '2-0', next_cursor: '3-0', messages: [ordinaryStreamReset()] });
    await until(() => h.pending('ordinary').length === 1);
    assert.deepEqual([...h.markers().keys()], ids);
    assert.equal(h.page.document.querySelectorAll('[data-role="event-row"]').length, 1);
    assert.match(h.page.document.body.textContent, /历史记录/);
    const replay = { ...ordinaryMessage(), runtime_epoch: 'c'.repeat(32), sequence: 2 };
    await h.respond('ordinary', { schema_version: 1, status: 'ok', requested_cursor: '3-0', next_cursor: '4-0', messages: [replay] });
    await until(() => h.pending('ordinary').length === 1);
    assert.deepEqual([...h.markers().keys()], ids);
    assert.equal(h.page.document.querySelectorAll('[data-role="event-row"]').length, 1);
    assert.doesNotMatch(h.page.document.body.textContent, /历史记录/);
    await h.respond('ordinary', { schema_version: 1, status: 'ok', requested_cursor: '4-0', next_cursor: '5-0', messages: [ordinaryStreamReset('d'.repeat(32))] });
    await until(() => h.pending('ordinary').length === 1);
    h.setNow(7207001);
    h.tick();
    await new Promise(setImmediate);
    assert.deepEqual([...h.markers().keys()], []);
    assert.equal(h.page.document.querySelectorAll('[data-role="event-row"]').length, 0);
  });
}

for (const generated of [false, true]) {
  test(`user observes that ${generated ? 'generated' : 'source'} stale cursor bootstrap merges retained history and context exit removes it`, async (t) => {
    // Given the Binance page, gateway requests and Strategy 27 installation
    const h = await harness(t, { generated });
    // When h.ordinaryBootstrap processes the configured inputs
    await h.ordinaryBootstrap();
    const ordinary = ordinaryMessage();
    await h.respond('ordinary', { schema_version: 1, status: 'ok', requested_cursor: '1-0', next_cursor: '2-0', messages: [ordinary] });
    await until(() => h.pending('ordinary').length === 1);
    const ids = [...h.markers().keys()];
    await h.respond('ordinary', { schema_version: 1, status: 'reset', reason: 'stale_cursor', requested_cursor: '2-0', next_cursor: '5-0', messages: [] }, 409);
    await until(() => h.pending('ordinary').length === 1);
    // Then user observes that the selected case stale cursor bootstrap merges retained history and context exit removes it
    assert.deepEqual([...h.markers().keys()], ids);
    await h.respond('ordinary', { schema_version: 1, status: 'bootstrap', projection_kind: 'strategy27_events', requested_cursor: null,
      next_cursor: '6-0', runtime_epoch: ordinary.runtime_epoch, last_sequence: 2, bootstrap_observed_at_ms: 7000,
      records: [{ event_id: ordinary.event_id, event_envelope: ordinary, marker_envelope: ordinary, outcome_envelope: null }] });
    await until(() => h.pending('ordinary').length === 1);
    assert.deepEqual([...h.markers().keys()], ids);
    assert.equal(h.page.document.querySelectorAll('[data-role="event-row"]').length, 1);
    h.setResolution('1');
    h.tick();
    assert.deepEqual([...h.markers().keys()], []);
    assert.equal(h.page.document.querySelectorAll('[data-role="event-row"]').length, 0);
  });

  test(`user observes that ${generated ? 'generated' : 'source'} retained display history stays bounded across epochs and manual clear removes it`, async (t) => {
    // Given the Binance page, gateway requests and Strategy 27 installation
    const h = await harness(t, { generated });
    // When h.ordinaryBootstrap processes the configured inputs
    await h.ordinaryBootstrap();
    const messages = Array.from({ length: 80 }, (_, i) => ({ ...ordinaryMessage(), sequence: i + 2, event_id: i.toString(16).padStart(64, '0') }));
    await h.respond('ordinary', { schema_version: 1, status: 'ok', requested_cursor: '1-0', next_cursor: '81-0', messages });
    await until(() => h.pending('ordinary').length === 1);
    // Then user observes that the selected case retained display history stays bounded across epochs and manual clear removes it
    assert.equal(h.markers().size, 80);
    const firstId = [...h.markers().keys()][0];
    await h.respond('ordinary', { schema_version: 1, status: 'ok', requested_cursor: '81-0', next_cursor: '82-0', messages: [ordinaryStreamReset()] });
    await until(() => h.pending('ordinary').length === 1);
    assert.equal(h.markers().size, 80);
    await h.respond('ordinary', { schema_version: 1, status: 'ok', requested_cursor: '82-0', next_cursor: '83-0', messages: [{ ...ordinaryMessage(), runtime_epoch: 'c'.repeat(32), sequence: 2 }] });
    await until(() => h.pending('ordinary').length === 1);
    assert.equal(h.markers().size, 80);
    assert.equal(h.markers().has(firstId), false);
    assert.equal(h.page.document.querySelectorAll('[data-role="event-row"]').length, 8);
    h.clear();
    assert.deepEqual([...h.markers().keys()], []);
    h.tick();
    await new Promise(setImmediate);
    assert.deepEqual([...h.markers().keys()], []);
    assert.equal(h.page.document.querySelectorAll('[data-role="event-row"]').length, 0);
  });
}

test('user observes that display capacity uses last observation rather than insertion order after epoch rehydration', async (t) => {
  // Given the Binance page, gateway requests and Strategy 27 installation
  const h = await harness(t);
  // When h.ordinaryBootstrap processes the configured inputs
  await h.ordinaryBootstrap();
  const events = Array.from({ length: 80 }, (_, i) => ({ ...ordinaryMessage(), sequence: i + 2, event_id: i.toString(16).padStart(64, '0') }));
  await h.respond('ordinary', { schema_version: 1, status: 'ok', requested_cursor: '1-0', next_cursor: '81-0', messages: events });
  await until(() => h.pending('ordinary').length === 1);
  const ids = [...h.markers().keys()];
  await h.respond('ordinary', { schema_version: 1, status: 'ok', requested_cursor: '81-0', next_cursor: '82-0', messages: [ordinaryStreamReset(), { ...events[0], runtime_epoch: 'c'.repeat(32), sequence: 2, observed_at_ms: 7000 }] });
  await until(() => h.pending('ordinary').length === 1);
  await h.respond('ordinary', { schema_version: 1, status: 'ok', requested_cursor: '82-0', next_cursor: '83-0', messages: [{ ...ordinaryMessage(), runtime_epoch: 'c'.repeat(32), sequence: 3, observed_at_ms: 7000 }] });
  await until(() => h.pending('ordinary').length === 1);
  // Then user observes that display capacity uses last observation rather than insertion order after epoch rehydration
  assert.equal(h.markers().size, 80);
  assert.equal(h.markers().has(ids[0]), true);
  assert.equal(h.markers().has(ids[1]), false);
  h.setNow(7202001);
  h.tick();
  await new Promise(setImmediate);
  assert.equal(h.markers().size, 2);
  assert.equal(h.markers().has(ids[0]), true);
});

test('user observes that older bootstrap replay cannot shorten the retained display lifetime', async (t) => {
  // Given the Binance page, gateway requests and Strategy 27 installation
  const h = await harness(t);
  // When h.ordinaryBootstrap processes the configured inputs
  await h.ordinaryBootstrap();
  await h.respond('ordinary', { schema_version: 1, status: 'ok', requested_cursor: '1-0', next_cursor: '2-0', messages: [{ ...ordinaryMessage(), observed_at_ms: 7000 }] });
  await until(() => h.pending('ordinary').length === 1);
  const ids = [...h.markers().keys()];
  await h.respond('ordinary', { schema_version: 1, status: 'reset', reason: 'stale_cursor', requested_cursor: '2-0', next_cursor: '5-0', messages: [] }, 409);
  await until(() => h.pending('ordinary').length === 1);
  const old = ordinaryMessage();
  await h.respond('ordinary', { schema_version: 1, status: 'bootstrap', projection_kind: 'strategy27_events', requested_cursor: null,
    next_cursor: '6-0', runtime_epoch: old.runtime_epoch, last_sequence: 2, bootstrap_observed_at_ms: 7000,
    records: [{ event_id: old.event_id, event_envelope: old, marker_envelope: old, outcome_envelope: null }] });
  await until(() => h.pending('ordinary').length === 1);
  h.setNow(7202001);
  h.tick();
  await new Promise(setImmediate);
  // Then user observes that older bootstrap replay cannot shorten the retained display lifetime
  assert.deepEqual([...h.markers().keys()], ids);
  assert.equal(h.page.document.querySelectorAll('[data-role="event-row"]').length, 1);
  h.setNow(7207001);
  h.tick();
  await new Promise(setImmediate);
  assert.deepEqual([...h.markers().keys()], []);
  assert.equal(h.page.document.querySelectorAll('[data-role="event-row"]').length, 0);
});

for (const generated of [false, true]) {
  test(`user observes that ${generated ? 'generated' : 'source'} removed-symbol bootstrap exposes monitoring status across stream reset`, async (t) => {
    // Given the Binance page, gateway requests and Strategy 27 installation
    const h = await harness(t, { generated });
    const removed = { ...ordinaryMessage(), message_kind: 'event_closed', data_status: 'incomplete',
      payload: { event: { ...ordinaryOutcomeMessage().payload.event, event_status: 'incomplete', close_reason: 'universe_removed' } } };
    // When h.respond processes the configured inputs
    await h.respond('ordinary', { schema_version: 1, status: 'bootstrap', projection_kind: 'strategy27_events', requested_cursor: null,
      next_cursor: '2-0', runtime_epoch: removed.runtime_epoch, last_sequence: 2, bootstrap_observed_at_ms: 7000,
      records: [{ event_id: removed.event_id, event_envelope: removed, marker_envelope: removed, outcome_envelope: null }] });
    await until(() => h.pending('ordinary').length === 1);
    const status = h.page.document.querySelector('[data-role="ordinary-monitoring-status"]');
    // Then user observes that the selected case removed-symbol bootstrap exposes monitoring status across stream reset
    assert.equal(status?.dataset.state, 'removed');
    assert.match(status.textContent, /已移出监控范围/);
    await h.respond('ordinary', { schema_version: 1, status: 'ok', requested_cursor: '2-0', next_cursor: '3-0', messages: [ordinaryStreamReset()] });
    await until(() => h.pending('ordinary').length === 1);
    assert.equal(status.dataset.state, 'removed');
    const connection = h.page.document.querySelector('[data-role="ordinary-connection-status"]');
    assert.match(connection.textContent, /已连接/);
    assert.equal(h.markers().size, 1);
    h.setResolution('1'); h.tick();
    assert.equal(h.page.document.querySelector('[data-role="ordinary-monitoring-status"]'), null);
  });
}

for (const generated of [false, true]) {
  test(`user observes that ${generated ? 'generated' : 'source'} outcome-only bootstrap restores removed-symbol status`, async (t) => {
    // Given the Binance page, gateway requests and Strategy 27 installation
    const h = await harness(t, { generated });
    // When ordinaryOutcomeMessage processes the configured inputs
    const outcome = ordinaryOutcomeMessage();
    outcome.data_status = 'terminated';
    outcome.payload.event.event_status = 'incomplete';
    outcome.payload.event.close_reason = 'universe_removed';
    Object.assign(outcome.payload.outcome, { outcome_status: 'terminated', terminated_at_ms: 2000, termination_reason: 'universe_removed', directional_outcome: null });
    await h.respond('ordinary', { schema_version: 1, status: 'bootstrap', projection_kind: 'strategy27_events', requested_cursor: null,
      next_cursor: '3-0', runtime_epoch: outcome.runtime_epoch, last_sequence: 3, bootstrap_observed_at_ms: 7000,
      records: [{ event_id: outcome.event_id, event_envelope: outcome, marker_envelope: null, outcome_envelope: outcome }] });
    await until(() => h.pending('ordinary').length === 1);
    // Then user observes that the selected case outcome-only bootstrap restores removed-symbol status
    assert.equal(h.page.document.querySelector('[data-role="ordinary-monitoring-status"]').dataset.state, 'removed');
    assert.equal(h.page.document.querySelector('[data-role="ordinary-connection-status"]').dataset.state, 'connected');
  });
}

for (const generated of [false, true]) {
  test(`user observes that ${generated ? 'generated' : 'source'} English route localizes ordinary and compound content and language switching updates menus`, async (t) => {
    // Given the Binance page, gateway requests and Strategy 27 installation
    const h = await harness(t, { generated, locale: 'en' });
    // When h.ordinaryBootstrap processes the configured inputs
    await h.ordinaryBootstrap();
    await h.respond('ordinary', { schema_version: 1, status: 'ok', requested_cursor: '1-0', next_cursor: '2-0', messages: [ordinaryMessage()] });
    await until(() => h.pending('ordinary').length === 1);
    await h.reset(); await h.candidate();
    const panel = () => h.page.document.getElementById('jh-strategy27-event-panel');
    // Then user observes that the selected case English route localizes ordinary and compound content and language switching updates menus
    assert.doesNotMatch(panel().textContent, /\p{Script=Han}/u);
    assert.match(panel().textContent, /Compound|candidate/i);
    h.page.document.querySelector('[data-role="event-row"]').click();
    assert.match(panel().textContent, /Order-flow observation/);
    assert.doesNotMatch(panel().textContent, /\p{Script=Han}/u);
    assert.equal(h.menus.size, 4);
    assert.equal([...h.menus.keys()].some(text => /\p{Script=Han}/u.test(text)), false);
    const priorPanel = panel();
    const ordinaryRequest = h.pending('ordinary')[0];
    const compoundRequest = h.pending('compound')[0];
    const shapeIds = [...h.markers().keys()];
    assert.equal([...h.markers().values()].filter(shape => shape.textContent === 'High candidate').length, 1);
    h.page.history.pushState({}, '', '/zh-CN/futures/BTCUSDT');
    await until(() => h.menus.has('重新连接策略 27 并恢复历史'));
    assert.equal(panel(), priorPanel);
    assert.equal(h.pending('ordinary')[0], ordinaryRequest);
    assert.equal(h.pending('compound')[0], compoundRequest);
    assert.deepEqual([...h.markers().keys()], shapeIds);
    assert.equal([...h.markers().values()].filter(shape => shape.textContent === '候选高').length, 1);
    assert.match(panel().textContent, /已收到观察记录/);
    assert.doesNotMatch(panel().textContent, /Monitoring|Connected|Historical/);
    assert.equal(h.menus.size, 4);
    assert.equal(h.menus.has('重新连接策略 27 并恢复历史'), true);
    h.page.history.pushState({}, '', '/en/futures/BTCUSDT');
    await until(() => h.menus.has('Reconnect Strategy 27 and restore history'));
    assert.equal(panel(), priorPanel);
    assert.equal(h.pending('ordinary')[0], ordinaryRequest);
    assert.equal(h.pending('compound')[0], compoundRequest);
    assert.deepEqual([...h.markers().keys()], shapeIds);
    assert.doesNotMatch(panel().textContent, /\p{Script=Han}/u);
    assert.equal(h.menus.size, 4);
  });
}

for (const generated of [false, true]) {
  test(`user gets the shared transport without a Strategy29 panel from the ${generated ? 'generated' : 'source'} entrypoint`, async (t) => {
    // Given the Binance page, gateway requests and Strategy 27 installation
    const h = await harness(t, { generated });
    assert.equal(h.page[Symbol.for('jh-userscripts.signal-gateway')].version, 1);
    assert.equal(h.page.__TM_SIGNAL_CLIENT_DEBUG__, undefined);
    assert.equal(h.pending('ordinary').length, 1);
    assert.equal(h.pending('compound').length, 1);
    // When h.ordinaryBootstrap processes the configured inputs
    await h.ordinaryBootstrap();
    await until(() => h.pending('ordinary').length === 1);
    // Then Strategy27 owns only its own panel while supplying shared transport
    assert.equal(h.pending('ordinary').length, 1);
    assert.equal(h.page.document.querySelectorAll('#jh-strategy29-summary-panel').length, 0);
  });

  test(`user observes that ${generated ? 'generated' : 'source'} locale switch updates stopped status and prompts without reconnecting`, async (t) => {
    // Given the Binance page, gateway requests and Strategy 27 installation
    const h = await harness(t, { generated, locale: 'en' });
    const prompts = h.prompts;
    // When h.menus.get('Set CorsairQuant gateway secret') processes the configured inputs
    h.menus.get('Set CorsairQuant gateway secret')();
    h.menus.get('Set CorsairQuant local gateway URL')();
    // Then user observes that the selected case locale switch updates stopped status and prompts without reconnecting
    assert.equal(prompts.length, 2);
    assert.doesNotMatch(prompts.join(' '), /\p{Script=Han}/u);
    await h.respond('ordinary', 'invalid JSON');
    await until(() => h.page.document.querySelector('[data-role="ordinary-connection-status"]').dataset.state === 'stopped');
    const count = h.requests.length;
    const status = h.page.document.getElementById('jh-strategy27-event-status');
    assert.match(status.textContent, /stopped; history retained/);
    h.page.history.pushState({}, '', '/zh-CN/futures/BTCUSDT');
    assert.equal(h.requests.length, count);
    assert.match(status.textContent, /已停止，历史记录已保留/);
    assert.equal(h.page.document.querySelector('[data-role="ordinary-connection-status"]').textContent, '事件数据：已停止');
    h.menus.get('设置 CorsairQuant 网关密钥')();
    h.menus.get('设置 CorsairQuant 本机网关地址')();
    assert.match(prompts[2], /输入 CorsairQuant/);
    assert.match(prompts[3], /输入 SSH/);
    assert.equal(h.menus.size, 4);
    assert.deepEqual(h.promptBoundary.pageAttempts, []);
  });
}


for (const generated of [false, true]) {
test(`user observes that ${generated ? 'generated' : 'source'} Unicode URL and chart symbol start both clients and draw the Python candidate`, async (t) => {
  // Given the Binance page, gateway requests and Strategy 27 installation
  const candidateFixture = JSON.parse(readFileSync(new URL('../../fixtures/strategy27-unicode-candidate.json', import.meta.url), 'utf8'));
  const h = await harness(t, {generated, routeSymbol: '币安人生USDT', candidateFixture});
  assert.equal(h.pending('ordinary').length, 1);
  assert.equal(h.pending('compound').length, 1);
  // When h.reset processes the configured inputs
  await h.reset();
  await h.candidate();
  // Then user observes that the selected case Unicode URL and chart symbol start both clients and draw the Python candidate
  assert.equal(h.rows(), 1);
  assert.equal(h.markers().size, 2);
  assert.ok(h.requests.every((request) => new URL(request.options.url).searchParams.get('symbol') === candidateFixture.symbol));
});
}

for (const generated of [false, true]) {
  test(`user keeps the ${generated ? 'generated' : 'source'} observer stopped when a pending candle arrives after an asynchronous render failure`, async t => {
    // Given one retained event and a second accepted event waiting on its exact candle
    const h = await harness(t, { generated });
    await h.ordinaryBootstrap();
    await h.respond('ordinary', { schema_version: 1, status: 'ok', requested_cursor: '1-0', next_cursor: '2-0', messages: [ordinaryMessage()] });
    await until(() => h.pending('ordinary').length === 1);
    h.holdTime(2);
    const second = ordinaryMessage();
    Object.assign(second, { sequence: 3, event_id: 'c'.repeat(64), event_time_ms: 3000, observed_at_ms: 3000 });
    Object.assign(second.payload.event.latest_snapshot, { bucket_start_ms: 2000, bucket_end_ms: 3000, source_bucket_count: 4 });
    await h.respond('ordinary', { schema_version: 1, status: 'ok', requested_cursor: '2-0', next_cursor: '3-0', messages: [second] });
    await until(() => h.overlay.events.dataUpdated.size === 2 || h.page.document.getElementById('jh-strategy27-event-status')?.dataset.state === 'error');
    assert.equal(h.overlay.events.dataUpdated.size, 2, h.page.document.getElementById('jh-strategy27-event-status')?.textContent);
    // When a viewport frame fails and the pending candle subsequently becomes available
    h.overlay.setProjection({ price: () => Number.NaN });
    h.overlay.events.modeChanged.emit();
    h.overlay.flushFrames();
    h.overlay.setProjection({ price: value => 2000 - value * 10 });
    h.releaseCandle();
    await new Promise(setImmediate);
    h.tick();
    // Then neither the late candle nor the context timer resurrects chart presentation or polling
    assert.equal(h.markers().size, 0);
    assert.equal(h.pending('ordinary').length, 0);
    assert.equal(h.page.document.querySelectorAll('[data-role="event-row"]').length, 1);
    assert.equal(h.page.document.getElementById('jh-strategy27-event-status').dataset.state, 'error');
  });
}

for (const generated of [false, true]) {
  test(`user restarts the ${generated ? 'generated' : 'source'} chart context after an interval round trip between polls`, async t => {
    // Given a one-second chart with a verified compound candidate and pending live requests
    const h = await harness(t, { generated });
    await h.reset();
    await h.candidate();
    const oldRequest = h.pending('compound')[0];
    const oldOrdinary = h.pending('ordinary')[0];
    // When the chart leaves and returns to one second before the next context poll
    h.setResolution('1');
    h.setResolution('1S');
    h.tick();
    // Then the old interval epoch is retired and fresh bootstrap requests replace it
    assert.equal(oldRequest.aborted, true);
    assert.equal(oldOrdinary.aborted, true);
    assert.equal(h.markers().size, 0);
    assert.equal(new URL(h.pending('compound')[0].options.url).pathname, '/v1/strategy27/compound-candidates/bootstrap');
    assert.equal(new URL(h.pending('ordinary')[0].options.url).pathname, '/v1/strategy27/events/bootstrap');
  });
}

for (const generated of [false, true]) {
  test(`user discards the ${generated ? 'generated' : 'source'} first pending marker when the interval changes before an overlay exists`, async t => {
    // Given the first ordinary marker is waiting for a candle and no SVG has been installed
    const h = await harness(t, { generated, holdCandle: true });
    await h.ordinaryBootstrap();
    await h.respond('ordinary', { schema_version: 1, status: 'ok', requested_cursor: '1-0', next_cursor: '2-0', messages: [ordinaryMessage()] });
    await until(() => h.overlay.events.dataUpdated.size === 1);
    assert.equal(h.overlay.pane.querySelectorAll('svg').length, 0);
    // When an interval round trip occurs and the previous candle wait can finally complete
    h.setResolution('1');
    h.setResolution('1S');
    h.releaseCandle();
    await new Promise(setImmediate);
    // Then the invalidated epoch cannot publish a first marker and the next poll replaces its owner
    assert.equal(h.markers().size, 0);
    assert.equal(h.page.document.querySelectorAll('[data-role="event-row"]').length, 0);
    assert.equal(h.pending('ordinary').length, 0);
    h.tick();
    assert.equal(h.interval.size, 1);
    assert.equal(new URL(h.pending('ordinary')[0].options.url).pathname, '/v1/strategy27/events/bootstrap');
  });
}

for (const generated of [false, true]) {
  test(`user observes ${generated ? 'generated' : 'source'} ready ordinary events and concurrent compound candidates while a later candle waits`, async t => {
    // Given an active one-second chart where the second ordinary message waits on a missing candle
    const h = await harness(t, { generated });
    await h.ordinaryBootstrap();
    await h.reset();
    h.holdTime(2);
    const first = ordinaryMessage();
    const waiting = ordinaryMessage();
    Object.assign(waiting, { sequence: 3, event_id: 'd'.repeat(64), event_time_ms: 3000, observed_at_ms: 3000 });
    Object.assign(waiting.payload.event.latest_snapshot, { bucket_start_ms: 2000, bucket_end_ms: 3000, source_bucket_count: 4 });
    // When a multi-message ordinary batch arrives and a compound candidate arrives during the candle wait
    await h.respond('ordinary', {
      schema_version: 1,
      status: 'ok',
      requested_cursor: '1-0',
      next_cursor: '3-0',
      messages: [first, waiting],
    });
    await until(() => h.overlay.events.dataUpdated.size === 2);
    const markersDuringWait = h.markers().size;
    const ordinaryRowsDuringWait = h.page.document.querySelectorAll('[data-role="event-row"]').length;
    await h.candidate();
    const compoundRowsDuringWait = h.rows();
    h.releaseCandle();
    await until(() => h.pending('ordinary').length === 1);
    // Then the first ready ordinary event and concurrent compound candidate are visible during the wait, and the second event appears once released
    assert.equal(markersDuringWait, 1);
    assert.equal(ordinaryRowsDuringWait, 1);
    assert.equal(compoundRowsDuringWait, 1);
    assert.equal(h.page.document.querySelectorAll('[data-role="event-row"]').length, 2);
  });
}

for (const generated of [false, true]) {
  test(`user observes no ${generated ? 'generated' : 'source'} panel repaint after context teardown interrupts an active multi-message batch`, async t => {
    // Given a multi-message ordinary batch paused mid-flight while waiting for a missing candle
    const h = await harness(t, { generated });
    await h.ordinaryBootstrap();
    h.holdTime(2);
    const first = ordinaryMessage();
    const waiting = ordinaryMessage();
    Object.assign(waiting, { sequence: 3, event_id: 'e'.repeat(64), event_time_ms: 3000, observed_at_ms: 3000 });
    Object.assign(waiting.payload.event.latest_snapshot, { bucket_start_ms: 2000, bucket_end_ms: 3000, source_bucket_count: 4 });
    await h.respond('ordinary', {
      schema_version: 1,
      status: 'ok',
      requested_cursor: '1-0',
      next_cursor: '3-0',
      messages: [first, waiting],
    });
    await until(() => h.overlay.events.dataUpdated.size === 2);
    const detachedPanel = h.page.document.getElementById('jh-strategy27-event-panel');
    assert.ok(detachedPanel);
    // When the user leaves the 1S chart so the active panel is destroyed while the batch unwinds
    h.setResolution('1');
    h.tick();
    assert.equal(detachedPanel.isConnected, false);
    detachedPanel.innerHTML = '';
    await new Promise(setImmediate);
    // Then the destroyed panel receives zero DOM repaints when the batch finally exits
    assert.equal(detachedPanel.isConnected, false);
    assert.equal(detachedPanel.innerHTML, '');
  });
}
