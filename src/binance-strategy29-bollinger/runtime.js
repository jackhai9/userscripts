import { createBollingerMonitor } from './monitor.js';
import { isChartMutationBlocked } from '../shared/chart-mutation-owners.js';
import { isFuturesTradingPathname, parseFuturesTradingSymbolFromPathname } from '../shared/binance-futures-route.js';
import { ensureSpaRouteChangePatched, installSpaRouteChangeListener } from '../shared/spa-route-change.js';
import { createStrategy29RemoteSummary } from './remote-summary.js';
import { BINANCE_THEME } from '../shared/binance-theme.js';
import { BINANCE_SCRIPT_LAYERS } from '../shared/binance-layers.js';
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
  const remoteSummary = remoteAdapters === null
    ? null
    : createStrategy29RemoteSummary({ view, ...remoteAdapters });
  const noticeId = 'jh-strategy29-bollinger-status';
  const upgradeNoticeId = 'jh-strategy29-client-upgrade';
  function showUpgradeNotice() {
    if (disposed || view[SIGNAL_GATEWAY_BRIDGE]?.version === 1 || !isFuturesTradingPathname(view.location.pathname)) {
      document.getElementById(upgradeNoticeId)?.remove();
      return;
    }
    if (!document.body) return;
    let notice = document.getElementById(upgradeNoticeId);
    if (!notice) {
      notice = document.createElement('div');
      notice.id = upgradeNoticeId;
      notice.setAttribute('role', 'status');
      notice.style.cssText = `position:fixed;left:16px;top:16px;z-index:${BINANCE_SCRIPT_LAYERS.status};max-width:420px;padding:10px;background:${BINANCE_THEME.warningSurface};color:${BINANCE_THEME.text};border:1px solid ${BINANCE_THEME.yellow};font:13px sans-serif;pointer-events:none`;
      document.body.append(notice);
    }
    notice.textContent = formatLocalizedText(COPY.upgradeClient, resolveUiLocaleFromPathname(view.location.pathname));
  }
  /** A runtime failure is permanent; a chart failure ends when the monitor starts a new chart context. */
  function showFailure() {
    const chartFailure = monitor.chartFailure;
    const copy = failed ?? (chartFailure === null ? null : COPY.chartStopped(chartFailure));
    if (copy === null) { document.getElementById(noticeId)?.remove(); return; }
    if (!document.body) return;
    let notice = document.getElementById(noticeId);
    if (!notice) {
      notice = document.createElement('div');
      notice.id = noticeId;
      notice.setAttribute('role', 'status');
      notice.style.cssText = `position:fixed;left:16px;bottom:16px;z-index:${BINANCE_SCRIPT_LAYERS.status};max-width:420px;padding:10px;background:${BINANCE_THEME.warningSurface};color:${BINANCE_THEME.text};border:1px solid ${BINANCE_THEME.yellow};font:13px sans-serif;pointer-events:none`;
      document.body.append(notice);
    }
    notice.textContent = formatLocalizedText(copy, resolveUiLocaleFromPathname(view.location.pathname));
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
    showFailure();
  }
  function sample() {
    if (disposed || document.hidden) return;
    showUpgradeNotice();
    if (failed) { showFailure(); return; }
    ensureSpaRouteChangePatched(view);
    void remoteSummary?.sample(Date.now());
    if (!isFuturesTradingPathname(view.location.pathname)) { monitor.stop(); showFailure(); return; }
    // Job boundary: unexpected synchronization errors stop this observer only.
    void monitor.tick().catch(error => fail(COPY.localStopped(error.message)));
    showFailure();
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
      document.removeEventListener('DOMContentLoaded', showFailure);
      document.removeEventListener('DOMContentLoaded', showUpgradeNotice);
      view.removeEventListener('pagehide', onPageHide);
      view.removeEventListener('pageshow', onPageShow);
      document.getElementById(noticeId)?.remove();
      document.getElementById(upgradeNoticeId)?.remove();
    },
  });
  Object.defineProperty(view, INSTANCE, { value: runtime });
  Object.defineProperty(view, '__TM_STRATEGY29_DEBUG__', { value: runtime });
  removeRouteListener = installSpaRouteChangeListener(view, sample);
  document.addEventListener('visibilitychange', onVisibility);
  document.addEventListener('DOMContentLoaded', showFailure, { once: true });
  document.addEventListener('DOMContentLoaded', showUpgradeNotice, { once: true });
  view.addEventListener('pagehide', onPageHide);
  view.addEventListener('pageshow', onPageShow);
  resume();
  return runtime;
}
