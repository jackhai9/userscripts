// ==UserScript==
// @name         【自写】Binance Strategy 27 事件标注
// @namespace    binance.strategy27.events
// @icon         data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2064%2064%22%3E%3Crect%20width%3D%2264%22%20height%3D%2264%22%20rx%3D%2214%22%20fill%3D%22%23f0b90b%22%2F%3E%3Ctext%20x%3D%2232%22%20y%3D%2249%22%20text-anchor%3D%22middle%22%20font-family%3D%22Arial%2C%20sans-serif%22%20font-size%3D%2242%22%20font-weight%3D%22800%22%20fill%3D%22%23111827%22%3EJ%3C%2Ftext%3E%3C%2Fsvg%3E
// @icon64       data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2064%2064%22%3E%3Crect%20width%3D%2264%22%20height%3D%2264%22%20rx%3D%2214%22%20fill%3D%22%23f0b90b%22%2F%3E%3Ctext%20x%3D%2232%22%20y%3D%2249%22%20text-anchor%3D%22middle%22%20font-family%3D%22Arial%2C%20sans-serif%22%20font-size%3D%2242%22%20font-weight%3D%22800%22%20fill%3D%22%23111827%22%3EJ%3C%2Ftext%3E%3C%2Fsvg%3E
// @version      0.6.24
// @author       jackhai9
// @description  Display Strategy 27 events and provide the shared private CorsairQuant gateway connection
// @match        https://www.binance.com/*/futures/*
// @match        https://www.binance.com/futures/*
// @exclude      https://www.binance.com/*/my/wallet/futures/*
// @exclude      https://www.binance.com/my/wallet/futures/*
// @connect      127.0.0.1
// @updateURL    https://raw.githubusercontent.com/jackhai9/userscripts/main/scripts/binance-strategy27-events.user.js
// @downloadURL  https://raw.githubusercontent.com/jackhai9/userscripts/main/scripts/binance-strategy27-events.user.js
// @run-at       document-idle
// @grant        unsafeWindow
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// ==/UserScript==

import {
  canonicalSymbolToRoute,
  LiveEventLifecycle,
  routeSymbolToCanonical,
} from './core/live-event-contract.js';
import {
  createGmJsonRequest,
  createLiveEventClient,
  normalizeGatewayBaseUrl,
} from './core/live-event-client.js';
import {
  buildEventAnnotation,
  stabilizeCandidatePresentation,
} from './core/event-annotation.js';
import {
  createTradingViewEventLayer,
  findStrategy27ChartRoot,
  findStrategy27ChartTarget,
} from './dom/tradingview-event-layer.js';
import { createStrategy27EventPanel } from './dom/strategy27-event-panel.js';
import { createCompoundCandidateController } from './core/compound-candidate-controller.js';
import { createTradingViewCompoundLayer } from './dom/tradingview-compound-layer.js';
import { parseFuturesTradingSymbolFromPathname } from '../shared/binance-futures-route.js';
import { createStrategy27Translator, localizeAnnotation, resolveUiLocaleFromPathname } from './core/ui-copy.js';
import { installSpaRouteChangeListener } from '../shared/spa-route-change.js';
import { SIGNAL_GATEWAY_ORIGIN, SIGNAL_GATEWAY_ORIGIN_KEY, SIGNAL_GATEWAY_SECRET_KEY } from '../shared/signal-client-settings.js';
import { installSignalGatewayBridge } from '../shared/signal-gateway-bridge.js';
import { createDraggableStatusView } from '../shared/draggable-status-view.js';

const promptUser = globalThis.prompt.bind(globalThis);

(function () {
  'use strict';

  const DEFAULT_GATEWAY_ORIGIN = SIGNAL_GATEWAY_ORIGIN;
  const GATEWAY_ORIGIN_KEY = SIGNAL_GATEWAY_ORIGIN_KEY;
  const GATEWAY_SECRET_KEY = SIGNAL_GATEWAY_SECRET_KEY;
  const PANEL_POSITION_KEY = 'strategy27EventPanelPosition';
  const PANEL_COLLAPSED_KEY = 'strategy27EventPanelCollapsed';
  const STATUS_POSITION_KEY = 'strategy27StatusPosition';
  const CONTEXT_CHECK_INTERVAL_MS = 1_000;
  const MAX_RETAINED_EVENTS = 80;
  const MAX_PANEL_EVENTS = 8;
  const MAX_EVENT_AGE_MS = 2 * 60 * 60 * 1_000;
  const page = unsafeWindow;
  const pageDocument = page.document;
  const request = createGmJsonRequest(GM_xmlhttpRequest);
  let active = null;
  let statusChartRoot = null;
  let uiLocale = resolveUiLocaleFromPathname(page.location.pathname);
  let t = createStrategy27Translator(uiLocale);
  let statusCopy = null;
  const gatewayBridge = installSignalGatewayBridge(page, { getValue: GM_getValue, gmXmlHttpRequest: GM_xmlhttpRequest });
  const statusView = createDraggableStatusView(page, {
    id: 'jh-strategy27-event-status',
    loadPosition: () => GM_getValue(STATUS_POSITION_KEY, null),
    savePosition: position => GM_setValue(STATUS_POSITION_KEY, position),
    defaultPosition: node => {
      const chartRect = statusChartRoot.getBoundingClientRect();
      return { left: chartRect.right - node.getBoundingClientRect().width - 84, top: chartRect.top + 42 };
    },
  });

  function stopActive(resetReason) {
    if (!active) return;
    active.intervalEvent.unsubscribe(active.intervalOwner, active.onIntervalChanged);
    active.controller.abort();
    active.compound.stop(resetReason);
    active.lifecycle.reset(resetReason);
    active.layer.clear();
    active.panel.destroy();
    active = null;
  }

  function showStatus(chartRoot, text, state = 'normal') {
    statusChartRoot = chartRoot;
    statusCopy = { text, state };
    statusView.show(text(uiLocale), state);
  }

  function hideStatus() {
    statusView.hide();
    statusChartRoot = null;
    statusCopy = null;
  }

  function removeOrdinaryEvent(context, eventId) {
    context.ordinaryHistory.delete(eventId);
    context.layer.remove(eventId);
    context.panel.remove(eventId);
    context.candidatePresentations.delete(eventId);
  }

  function pruneOrdinaryEvents(context) {
    const now = Date.now();
    context.lifecycle.prune(now);
    for (const [eventId, observedAtMs] of context.ordinaryHistory) {
      if (now - observedAtMs > MAX_EVENT_AGE_MS) removeOrdinaryEvent(context, eventId);
    }
  }

  /** Transport epochs reset validation, not the lifetime of verified chart evidence. */
  function retainOrdinaryEvent(context, eventId, observedAtMs) {
    const previous = context.ordinaryHistory.get(eventId);
    const retainedAtMs = previous === undefined ? observedAtMs : Math.max(previous, observedAtMs);
    context.ordinaryHistory.set(eventId, retainedAtMs);
    const oldestFirst = [...context.ordinaryHistory].sort(([leftId, leftTime], [rightId, rightTime]) => (
      leftTime - rightTime || leftId.localeCompare(rightId)
    ));
    while (context.ordinaryHistory.size > MAX_RETAINED_EVENTS) {
      removeOrdinaryEvent(context, oldestFirst.shift()[0]);
    }
    return retainedAtMs;
  }

  function failOrdinary(context, error) {
    if (error.name === 'AbortError' || active !== context || context.failed || context.intervalRevision !== 0) return;
    context.failed = true;
    context.controller.abort();
    context.layer.suspend();
    context.panel.setOrdinaryConnection('stopped');
    showStatus(context.target.chartRoot, (locale) => createStrategy27Translator(locale)('策略 27 已停止，历史记录已保留。请使用重新连接菜单恢复：', 'Strategy 27 stopped; history retained. Use the reconnect menu to resume: ') + error.message, 'error');
  }

  function reconcileOrdinary(context) {
    try {
      pruneOrdinaryEvents(context);
      if (context.failed) return;
      if (context.reconciliation) return;
      context.reconciliation = context.layer.reconcile()
        .catch((error) => failOrdinary(context, error))
        .finally(() => { context.reconciliation = null; });
    } catch (error) {
      failOrdinary(context, error);
    }
  }

  async function renderGatewayResponse(context, response) {
    if (active !== context || context.failed || context.intervalRevision !== 0) return;
    context.panel.setOrdinaryConnection('connected');
    pruneOrdinaryEvents(context);
    if (response.status === 'reset') {
      context.lifecycle.reset(response.reason);
      context.panel.retainHistory();
      hideStatus();
      return;
    }

    let messages = response.messages;
    if (response.status === 'bootstrap') {
      context.lifecycle.beginBootstrap({
        runtimeEpoch: response.runtime_epoch,
        observedAtMs: response.bootstrap_observed_at_ms,
      });
      context.panel.retainHistory();
      const bySequence = new Map();
      for (const record of response.records) {
        for (const message of [record.marker_envelope, record.event_envelope, record.outcome_envelope]) {
          if (message === null) continue;
          const existing = bySequence.get(message.sequence);
          if (existing && JSON.stringify(existing) !== JSON.stringify(message)) {
            throw new Error('Strategy 27 bootstrap sequence identifies different envelopes');
          }
          bySequence.set(message.sequence, message);
        }
      }
      messages = [...bySequence.values()].sort((left, right) => left.sequence - right.sequence);
    }

    const applyMessages = async () => {
      for (const message of messages) {
        if (active !== context || context.failed || context.intervalRevision !== 0) return;
        const action = context.lifecycle.apply(message);
        if (action.type === 'stream_reset') {
          context.panel.retainHistory();
          hideStatus();
          continue;
        }
        if (action.type === 'event_evicted') continue;
        context.panel.observeOrdinaryEvent(action.event, action.observedAtMs);
        const retainedAtMs = retainOrdinaryEvent(context, action.eventId, action.observedAtMs);
        if (!context.ordinaryHistory.has(action.eventId)) continue;
        const annotation = stabilizeCandidatePresentation(
          context.candidatePresentations,
          action.eventId,
          buildEventAnnotation({
            event: action.event,
            rehydrated: action.rehydrated,
            locale: context.locale,
          }),
        );
        const renderMethod = {
          event_opened: 'renderOpened',
          event_updated: 'renderUpdated',
          event_closed: 'renderClosed',
          event_outcome: 'renderOutcome',
        }[action.messageKind];
        const rendered = await context.layer[renderMethod](action.eventId, annotation, retainedAtMs);
        if (!rendered || active !== context || context.failed || context.intervalRevision !== 0 || !context.ordinaryHistory.has(action.eventId)) continue;
        context.panel.upsert(action.eventId, localizeAnnotation(annotation, context.locale), retainedAtMs);
        hideStatus();
      }
    };
    if (messages.length > 1) {
      await context.layer.batch(
        () => context.panel.batch(applyMessages),
        { onBeforeWait: () => context.panel.flush() },
      );
    } else {
      await applyMessages();
    }
    if (response.status === 'bootstrap' && active === context && context.intervalRevision === 0) {
      context.lifecycle.finishBootstrap(response.last_sequence);
      hideStatus();
    }
  }

  function startContext({ routeSymbol, canonicalSymbol, target, gatewayOrigin, authSecret }) {
    const context = {
      signature: `${routeSymbol}|${target.resolution}`,
      routeSymbol,
      locale: uiLocale,
      canonicalSymbol,
      target,
      controller: new AbortController(),
      lifecycle: new LiveEventLifecycle(canonicalSymbol, {
        maxEvents: MAX_RETAINED_EVENTS,
        maxAgeMs: MAX_EVENT_AGE_MS,
      }),
      layer: createTradingViewEventLayer(target, {
        maxEvents: MAX_RETAINED_EVENTS,
        maxAgeMs: MAX_EVENT_AGE_MS,
        onRenderError: error => failOrdinary(context, error),
      }),
      panel: createStrategy27EventPanel(pageDocument, target.chartRoot, {
        locale: uiLocale,
        maxEvents: MAX_PANEL_EVENTS,
        maxCompoundEvents: MAX_PANEL_EVENTS,
        loadPosition: () => GM_getValue(PANEL_POSITION_KEY, null),
        savePosition: (position) => GM_setValue(PANEL_POSITION_KEY, position),
        loadCollapsed: () => GM_getValue(PANEL_COLLAPSED_KEY, false),
        saveCollapsed: collapsed => GM_setValue(PANEL_COLLAPSED_KEY, collapsed),
      }),
      candidatePresentations: new Map(),
      ordinaryHistory: new Map(),
      reconciliation: null,
      intervalOwner: {},
      intervalEvent: target.chart.onIntervalChanged(),
      intervalRevision: 0,
      onIntervalChanged: null,
      failed: false,
    };
    active = context;
    context.compound = createCompoundCandidateController({
      locale: context.locale, request, gatewayBaseUrl: gatewayOrigin, authSecret, canonicalSymbol,
      panel: context.panel, isCurrent: () => active === context && context.intervalRevision === 0,
      maxCandidates: MAX_RETAINED_EVENTS, maxAgeMs: MAX_EVENT_AGE_MS,
      createLayer: ({ onRenderError }) => createTradingViewCompoundLayer(target, {
        maxCandidates: MAX_RETAINED_EVENTS, locale: context.locale, onRenderError,
      }),
    });
    // Invalidate even before the first marker exists: a candle wait must not
    // survive a complete interval round trip between context polls.
    context.onIntervalChanged = () => {
      context.intervalRevision += 1;
      context.controller.abort();
      context.layer.suspend();
      context.compound.stop('interval_changed');
    };
    context.intervalEvent.subscribe(context.intervalOwner, context.onIntervalChanged);
    void context.compound.run();
    showStatus(target.chartRoot, (locale) => createStrategy27Translator(locale)('策略 27 正在连接', 'Strategy 27 connecting'));
    const client = createLiveEventClient({
      request,
      gatewayBaseUrl: gatewayOrigin,
      authSecret,
      canonicalSymbol,
      onConnectionStateChange: (state) => {
        if (active !== context || context.failed || context.intervalRevision !== 0) return;
        context.panel.setOrdinaryConnection(state);
        if (state === 'reconnecting') {
          showStatus(context.target.chartRoot, (locale) => createStrategy27Translator(locale)('策略 27 网关连接中断，正在重连', 'Strategy 27 gateway disconnected; reconnecting'), 'inactive');
        } else {
          hideStatus();
        }
      },
      onResponse: (response) => renderGatewayResponse(context, response),
    });
    client.run(context.controller.signal).catch((error) => failOrdinary(context, error));
  }

  function synchronizeContext() {
    const nextLocale = resolveUiLocaleFromPathname(page.location.pathname);
    if (nextLocale !== uiLocale) {
      uiLocale = nextLocale;
      t = createStrategy27Translator(uiLocale);
      if (active) {
        active.locale = uiLocale;
        active.panel.setLocale(uiLocale);
        active.compound.setLocale(uiLocale);
      }
      if (statusView.visible && statusCopy) statusView.show(statusCopy.text(uiLocale), statusCopy.state);
    }
    synchronizeMenus();
    const routeSymbol = parseFuturesTradingSymbolFromPathname(page.location.pathname);
    if (!routeSymbol) {
      stopActive('route_changed');
      hideStatus();
      return;
    }

    const chartRoot = findStrategy27ChartRoot(pageDocument);
    if (!chartRoot) {
      stopActive('interval_changed');
      hideStatus();
      return;
    }
    let canonicalSymbol;
    try {
      canonicalSymbol = routeSymbolToCanonical(routeSymbol);
      if (canonicalSymbolToRoute(canonicalSymbol) !== routeSymbol) {
        throw new Error('Binance route symbol does not round-trip');
      }
    } catch (error) {
      stopActive('route_changed');
      showStatus(chartRoot, (locale) => createStrategy27Translator(locale)('策略 27 已停止：', 'Strategy 27 stopped: ') + error.message, 'error');
      return;
    }

    let target;
    try {
      target = findStrategy27ChartTarget(chartRoot, routeSymbol);
    } catch (error) {
      stopActive('interval_changed');
      // Events exist on the one-second chart only; on any other one there is nothing to report.
      if (error.message.includes('one-second chart')) {
        hideStatus();
        return;
      }
      showStatus(
        chartRoot,
        (locale) => createStrategy27Translator(locale)('策略 27 已停止：', 'Strategy 27 stopped: ') + error.message,
        'error',
      );
      return;
    }
    if (!target) {
      stopActive('interval_changed');
      showStatus(chartRoot, (locale) => createStrategy27Translator(locale)('策略 27 正在等待图表接口', 'Strategy 27 waiting for the chart interface'), 'inactive');
      return;
    }

    if (
      active
      && active.intervalRevision === 0
      && active.routeSymbol === routeSymbol
      && active.target.chart === target.chart
      && active.target.chartRoot === target.chartRoot
    ) {
      reconcileOrdinary(active);
      void active.compound.reconcile();
      return;
    }
    stopActive('route_changed');

    const authSecret = GM_getValue(GATEWAY_SECRET_KEY, '');
    if (typeof authSecret !== 'string' || authSecret.length === 0) {
      showStatus(chartRoot, (locale) => createStrategy27Translator(locale)('策略 27 未配置网关密钥（请使用油猴菜单设置）', 'Strategy 27 gateway secret is not configured (use the userscript menu)'), 'inactive');
      return;
    }
    let gatewayOrigin;
    try {
      gatewayOrigin = normalizeGatewayBaseUrl(GM_getValue(GATEWAY_ORIGIN_KEY, DEFAULT_GATEWAY_ORIGIN));
    } catch (error) {
      showStatus(chartRoot, (locale) => createStrategy27Translator(locale)('策略 27 已停止：', 'Strategy 27 stopped: ') + error.message, 'error');
      return;
    }
    startContext({ routeSymbol, canonicalSymbol, target, gatewayOrigin, authSecret });
  }

  function restart() {
    stopActive('route_changed');
    gatewayBridge.settingsChanged();
    synchronizeContext();
  }

  const menuDefinitions = [
    { label: () => t('设置 CorsairQuant 网关密钥', 'Set CorsairQuant gateway secret'), run: () => {
      const value = promptUser(t('输入 CorsairQuant 网关密钥。所有远程策略模块共用此配置，仅保存在当前用户脚本私有存储中。', 'Enter the CorsairQuant gateway secret. All remote strategy modules share this private userscript configuration.'));
      if (value === null) return;
      if (value.length === 0) throw new Error(t('CorsairQuant 网关密钥不能为空', 'CorsairQuant gateway secret must not be empty'));
      GM_setValue(GATEWAY_SECRET_KEY, value);
      restart();
    } },
    { label: () => t('设置 CorsairQuant 本机网关地址', 'Set CorsairQuant local gateway URL'), run: () => {
      const current = GM_getValue(GATEWAY_ORIGIN_KEY, DEFAULT_GATEWAY_ORIGIN);
      const value = promptUser(t('输入 SSH 本地转发地址（仅允许 http://127.0.0.1:<端口>）', 'Enter the SSH local forwarding URL (only http://127.0.0.1:<port> is allowed)'), current);
      if (value === null) return;
      GM_setValue(GATEWAY_ORIGIN_KEY, normalizeGatewayBaseUrl(value));
      restart();
    } },
    { label: () => t('清除策略 27 图表标注', 'Clear Strategy 27 chart annotations'), run: () => {
      active?.compound.clear();
      active?.layer.clear();
      active?.panel.clear();
      active?.ordinaryHistory.clear();
      active?.candidatePresentations.clear();
      if (!active?.failed) hideStatus();
    } },
    { label: () => t('重新连接策略 27 并恢复历史', 'Reconnect Strategy 27 and restore history'), run: restart },
  ];
  let menuLocale = null;
  function synchronizeMenus() {
    if (menuLocale === uiLocale) return;
    for (const menu of menuDefinitions) {
      menu.id = GM_registerMenuCommand(menu.label(), menu.run, menuLocale === null ? undefined : { id: menu.id });
    }
    menuLocale = uiLocale;
  }

  const removeRouteListener = installSpaRouteChangeListener(page, synchronizeContext);
  const contextTimer = page.setInterval(synchronizeContext, CONTEXT_CHECK_INTERVAL_MS);
  page.addEventListener('beforeunload', () => {
    page.clearInterval(contextTimer);
    removeRouteListener();
    gatewayBridge.dispose();
    stopActive('route_changed');
    statusView.dispose();
  }, { once: true });
  synchronizeContext();
})();
