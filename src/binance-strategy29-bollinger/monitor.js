import { applyBollingerAlertTaskFailure } from './core/bearish-bollinger-pattern.js';
import { createIncrementalBollingerSignalDetector } from './core/incremental-bollinger-signals.js';
import {
  createBollingerIntervalSession,
  createBollingerMarkerLayer,
  exportClosedTradingViewBars,
  findBearishBollingerChartTarget,
  isBearishBollingerChartTargetCurrent,
  reconcileBearishBollingerAlertWindow,
} from './dom/tradingview-bearish-alerts.js';
import { isTradingViewChartDataLoaded } from '../shared/tradingview-target.js';


/** Keeps strategy lifecycle independent of trading UI and makes the host boundary testable. */
export function createBollingerMonitor({
  document, getCurrentSymbol, isFuturesTradingPage, isTradingViewDrawingMutationBusy,
  err, warn,
}) {
  let bearishBollingerAlertTask = null;
  let bearishBollingerAlertContext = null;
  let bollingerIntervalSession = null;
  let lastLocalFailure = null;
  const retiredBollingerLayers = new Set();

  function clearBearishBollingerAlertContext() {
    if (bearishBollingerAlertContext) {
      retiredBollingerLayers.add(bearishBollingerAlertContext.layer);
      bearishBollingerAlertContext = null;
    }
    return clearRetiredBollingerLayers();
  }

  function clearRetiredBollingerLayers() {
    for (const layer of retiredBollingerLayers) {
      if (layer.clear()) retiredBollingerLayers.delete(layer);
    }
    return retiredBollingerLayers.size === 0;
  }

  function disposeBollingerIntervalSession() {
    if (bollingerIntervalSession) {
      bollingerIntervalSession.session.dispose();
      bollingerIntervalSession = null;
    }
  }

  function isBearishBollingerAlertContextCurrent(context) {
    return (
      bearishBollingerAlertContext === context
      && !context.failed
      && context.intervalSession === bollingerIntervalSession?.session
      && context.intervalSession.isCurrent(context.intervalRevision)
      && !document.hidden
      && isFuturesTradingPage()
      && !isTradingViewDrawingMutationBusy()
      && getCurrentSymbol() === context.routeSymbol
      && isBearishBollingerChartTargetCurrent(document, context.target)
    );
  }

  async function synchronizeBearishBollingerAlerts() {
    if (document.hidden || !isFuturesTradingPage()) return;
    const routeSymbol = getCurrentSymbol();
    if (!routeSymbol) return;

    let target;
    try {
      target = findBearishBollingerChartTarget(document, routeSymbol);
    } catch (error) {
      disposeBollingerIntervalSession();
      clearBearishBollingerAlertContext();
      err('Bollinger chart lookup failed for this sample:', error);
      return;
    }
    if (!target) {
      disposeBollingerIntervalSession();
      clearBearishBollingerAlertContext();
      return;
    }

    if (
      !bollingerIntervalSession
      || bollingerIntervalSession.chart !== target.chart
      || bollingerIntervalSession.routeSymbol !== routeSymbol
    ) {
      disposeBollingerIntervalSession();
      bollingerIntervalSession = {
        chart: target.chart,
        routeSymbol,
        session: createBollingerIntervalSession(target.chart),
      };
    }
    const intervalSession = bollingerIntervalSession.session;

    const contextMatches = bearishBollingerAlertContext
      && bearishBollingerAlertContext.target.chart === target.chart
      && bearishBollingerAlertContext.target.chartRoot === target.chartRoot
      && bearishBollingerAlertContext.target.tradingViewApi === target.tradingViewApi
      && bearishBollingerAlertContext.routeSymbol === routeSymbol
      && bearishBollingerAlertContext.resolution === target.resolution
      && bearishBollingerAlertContext.intervalSession === intervalSession
      && bearishBollingerAlertContext.intervalRevision === intervalSession.revision;
    if (!contextMatches) {
      if (!clearBearishBollingerAlertContext()) return;
      if (!intervalSession.isCurrent(intervalSession.revision) || isTradingViewDrawingMutationBusy()) return;
      const nextContext = {
        routeSymbol,
        resolution: target.resolution,
        intervalSession,
        intervalRevision: intervalSession.revision,
        target,
        layer: createBollingerMarkerLayer(target, {
          canMutate: () => !isTradingViewDrawingMutationBusy(),
          onRenderError: (error) => handleFailure(nextContext, error, 'render'),
        }),
        detector: createIncrementalBollingerSignalDetector(),
        failed: false,
        failureMessage: null,
        cleanupPending: false,
        lastProcessedClosedBarsWindowKey: null,
        lastProcessedClosedBarsContentSnapshot: null,
        lastProcessedSignals: null,
        layerMatchesCachedSignals: false,
      };
      bearishBollingerAlertContext = nextContext;
    }

    if (isTradingViewDrawingMutationBusy() || !clearRetiredBollingerLayers()) return;

    const context = bearishBollingerAlertContext;
    if (context.cleanupPending) {
      context.layer.clear();
      context.cleanupPending = false;
    }
    if (context.failed || bearishBollingerAlertTask) return;
    let stage = 'export';
    const task = (async () => {
      const bars = await exportClosedTradingViewBars(context.target, context.intervalSession);
      if (!bars || !isBearishBollingerAlertContextCurrent(context)) return;
      if (bars.length === 0) return;
      stage = 'reconcile';
      const result = await reconcileBearishBollingerAlertWindow({
        bars,
        cachedWindowKey: context.lastProcessedClosedBarsWindowKey,
        cachedContentSnapshot: context.lastProcessedClosedBarsContentSnapshot,
        cachedSignals: context.lastProcessedSignals,
        detectSignals: (bars) => {
          stage = 'detect';
          const signals = context.detector.detect(bars);
          stage = 'reconcile';
          return signals;
        },
        renderSignals: async (signals, { contentUnchanged }) => {
          stage = 'render';
          const options = {
            isCurrent: () => isBearishBollingerAlertContextCurrent(context),
          };
          const canReconcile = contentUnchanged && context.layerMatchesCachedSignals;
          // Rendering and cache publication straddle awaits; interrupted work
          // must not be reused as the last committed candle snapshot.
          context.layerMatchesCachedSignals = false;
          const rendered = await (canReconcile
            ? context.layer.reconcile(options)
            : context.layer.render(signals, options));
          stage = 'reconcile';
          return rendered;
        },
      });
      if (result.rendered && isBearishBollingerAlertContextCurrent(context)) {
        context.lastProcessedClosedBarsWindowKey = result.closedBarsWindowKey;
        context.lastProcessedClosedBarsContentSnapshot = result.closedBarsContentSnapshot;
        context.lastProcessedSignals = result.signals;
        context.layerMatchesCachedSignals = true;
      }
    })();
    bearishBollingerAlertTask = task;
    task.catch((error) => handleFailure(context, error, stage)).finally(() => {
      if (bearishBollingerAlertTask === task) bearishBollingerAlertTask = null;
    });
  }

  function handleFailure(context, error, stage) {
    if (
      bearishBollingerAlertContext !== context
      || context.intervalSession !== bollingerIntervalSession?.session
      || context.intervalRevision !== context.intervalSession.revision
    ) return;
    let failureKind;
    let classificationFailed = false;
    try {
      failureKind = applyBollingerAlertTaskFailure(context, error);
    } catch {
      // A revoked host Proxy can throw during instanceof; an unclassifiable rejection must stop this context.
      classificationFailed = true;
      context.failed = true;
      context.cleanupPending = true;
      failureKind = 'fatal';
    }
    if (failureKind === 'retry') {
      // TradingView can expose one feed-update race through exportData(). Keep the
      // already-rendered layer and retry the next poll instead of turning a transient
      // snapshot into a permanent failed context.
      warn('布林带形态预警本轮快照不一致，保留现有标记并等待下一次采样:', error);
      return;
    }
    /** Preserve host rejection types without serializing arbitrary objects or stacks. */
    const details = { name: null, message: null };
    const unreadableFields = [];
    for (const [key, limit] of [['name', 64], ['message', 512]]) {
      try {
        const value = key === 'message' && typeof error === 'string' ? error : error?.[key];
        details[key] = typeof value === 'string' ? value.slice(0, limit) : null;
      } catch {
        // Host rejection accessors may throw; preserve that fact without replacing the original failure.
        unreadableFields.push(key);
      }
    }
    context.failureMessage = details.message ?? details.name ?? (error === null ? 'null' : typeof error);
    lastLocalFailure = Object.freeze({
      thrownType: error === null ? 'null' : typeof error,
      classificationFailed,
      ...details,
      unreadableFields: Object.freeze(unreadableFields),
      stage,
      routeSymbol: context.routeSymbol,
      resolution: context.resolution,
      cachedSignalCount: context.lastProcessedSignals === null ? null : context.lastProcessedSignals.length,
      layerSizeBeforeCleanup: context.layer.size,
      sessionRevision: context.intervalSession.revision,
      contextIntervalRevision: context.intervalRevision,
    });
    context.layer.clear();
    context.cleanupPending = false;
    err('布林带形态预警已停止:', error);
  }

  function stopBearishBollingerAlertMonitor() {
    // Independent SVG cleanup is safe while a native drawing owner is busy.
    disposeBollingerIntervalSession();
    clearBearishBollingerAlertContext();
  }

  /** On-demand lifecycle diagnostics; never exports market data or mutates drawings. */
  function getBollingerAlertDiagnostics() {
    const context = bearishBollingerAlertContext;
    const session = bollingerIntervalSession?.session || null;
    const chart = bollingerIntervalSession?.chart || context?.target.chart || null;
    const nativeModelReady = chart ? chart.hasModel() : null;
    return {
      taskPending: bearishBollingerAlertTask !== null,
      contextPresent: context !== null,
      failed: context ? context.failed : null,
      lastLocalFailure,
      cleanupPending: context ? context.cleanupPending : null,
      cachedSignalCount: context?.lastProcessedSignals === null || !context
        ? null : context.lastProcessedSignals.length,
      layerSize: context ? context.layer.size : null,
      lastAnalyzedBarCount: context ? context.detector.lastAnalyzedBarCount : null,
      markerOverlayStats: context ? context.layer.overlayStats : null,
      retiredCount: retiredBollingerLayers.size,
      sessionPresent: session !== null,
      sessionRevision: session ? session.revision : null,
      contextIntervalRevision: context ? context.intervalRevision : null,
      sessionMatchesContext: context && session ? context.intervalSession === session : null,
      sessionCurrent: session && nativeModelReady ? session.isCurrent(session.revision) : null,
      nativeModelReady,
      nativeDataReady: nativeModelReady ? isTradingViewChartDataLoaded(chart) : null,
      mutationBlocked: isTradingViewDrawingMutationBusy(),
    };
  }

  return Object.freeze({
    tick: synchronizeBearishBollingerAlerts,
    stop: stopBearishBollingerAlertMonitor,
    get diagnostics() { return getBollingerAlertDiagnostics(); },
    /** Why the current chart context stopped, or null while it is running or absent. */
    get chartFailure() { return bearishBollingerAlertContext?.failureMessage ?? null; },
  });
}
