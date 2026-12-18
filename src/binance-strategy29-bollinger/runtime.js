import { createBollingerMonitor } from './monitor.js';
import { isChartMutationBlocked } from '../shared/chart-mutation-owners.js';
import { isFuturesTradingPathname, parseFuturesTradingSymbolFromPathname } from '../shared/binance-futures-route.js';
import { ensureSpaRouteChangePatched, installSpaRouteChangeListener } from '../shared/spa-route-change.js';
import { createStrategy29RemoteSummary } from './remote-summary.js';
import { createStrategy29StatusBadge } from './dom/strategy29-status-badge.js';
import { SIGNAL_GATEWAY_BRIDGE } from '../shared/signal-gateway-bridge.js';

import { SUMMARY_COPY as COPY, formatLocalizedText, resolveUiLocaleFromPathname } from './ui-copy.js';

const INSTANCE = Symbol.for('jh-userscripts.strategy29-bollinger');

/** Page-context singleton with no exchange/account operations and an optional loopback read projection. */
export function installStrategy29(view, remoteAdapters = null) {
  if (view[INSTANCE] !== undefined) return view[INSTANCE];
  const document = view.document;
  let timer = null;
  let failed = null;
  let disposed = false;
  let removeRouteListener = null;
  let remoteFailure = null;
  const statusBadge = createStrategy29StatusBadge(document);
  const remoteSummary = remoteAdapters === null
    ? null
    : createStrategy29RemoteSummary({
      view,
      ...remoteAdapters,
      onModuleFailure(copy) { remoteFailure = copy; renderStatus(); },
    });
  /**
   * One badge for every problem. A runtime failure is permanent; a chart failure ends when the monitor
   * starts a new chart context. The missing-client check waits for the loaded page, because Strategy 27
   * installs the bridge at document-idle, after this document-start script has started sampling.
   */
  function renderStatus() {
    if (disposed) { statusBadge.remove(); return; }
    const chartFailure = monitor.chartFailure;
    const problems = [
      failed ?? (chartFailure === null ? null : COPY.chartStopped(chartFailure)),
      remoteFailure,
      document.readyState === 'complete' && isFuturesTradingPathname(view.location.pathname)
        && view[SIGNAL_GATEWAY_BRIDGE]?.version !== 1 ? COPY.upgradeClient : null,
    ].filter(copy => copy !== null);
    const locale = resolveUiLocaleFromPathname(view.location.pathname);
    statusBadge.render(
      formatLocalizedText(COPY.statusBadge, locale),
      problems.map(copy => formatLocalizedText(copy, locale)),
    );
  }
  const monitor = createBollingerMonitor({
    document,
    getCurrentSymbol: () => parseFuturesTradingSymbolFromPathname(view.location.pathname),
    isFuturesTradingPage: () => !disposed && !failed && isFuturesTradingPathname(view.location.pathname),
    isTradingViewDrawingMutationBusy: () => isChartMutationBlocked(view),
    err: (...args) => view.console.error('[Strategy29]', ...args),
    warn: (...args) => view.console.warn('[Strategy29]', ...args),
  });
  function pause() {
    if (timer !== null) view.clearInterval(timer);
    timer = null;
    monitor.stop();
    remoteSummary?.pause();
  }
  function fail(message) {
    failed = message;
    pause();
    remoteSummary?.dispose();
    renderStatus();
  }
  function sample() {
    if (disposed || document.hidden) return;
    if (failed) { renderStatus(); return; }
    ensureSpaRouteChangePatched(view);
    void remoteSummary?.sample(Date.now());
    if (!isFuturesTradingPathname(view.location.pathname)) { monitor.stop(); renderStatus(); return; }
    // Job boundary: unexpected synchronization errors stop this observer only.
    void monitor.tick().catch(error => fail(COPY.localStopped(error.message)));
    renderStatus();
  }
  function resume() {
    if (disposed || failed || document.hidden) return;
    sample();
    if (!failed && timer === null) timer = view.setInterval(sample, 1000);
  }
  function onVisibility() { if (document.hidden) pause(); else resume(); }
  function onPageHide(event) { if (event.persisted) pause(); else runtime.dispose(); }
  function onPageShow() { resume(); }
  const runtime = Object.freeze({
    get diagnostics() {
      return {
        ...monitor.diagnostics,
        runtimeFailure: failed === null ? null : formatLocalizedText(failed, 'en'),
        disposed,
        timerRunning: timer !== null,
        remoteSummary: remoteSummary?.diagnostics ?? Object.freeze({ enabled: false, state: 'unavailable_in_this_installation' }),
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      pause();
      remoteSummary?.dispose();
      removeRouteListener();
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('DOMContentLoaded', renderStatus);
      view.removeEventListener('load', sample);
      view.removeEventListener('pagehide', onPageHide);
      view.removeEventListener('pageshow', onPageShow);
      statusBadge.remove();
    },
  });
  Object.defineProperty(view, INSTANCE, { value: runtime });
  Object.defineProperty(view, '__TM_STRATEGY29_DEBUG__', { value: runtime });
  removeRouteListener = installSpaRouteChangeListener(view, sample);
  document.addEventListener('visibilitychange', onVisibility);
  document.addEventListener('DOMContentLoaded', renderStatus, { once: true });
  view.addEventListener('load', sample, { once: true });
  view.addEventListener('pagehide', onPageHide);
  view.addEventListener('pageshow', onPageShow);
  resume();
  return runtime;
}
