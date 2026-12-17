import { compareDecimalStrings, isPositiveDecimalString, normalizeDecimalString } from '../core/decimal.js';
import {
  advanceTransferBatch,
  dropTransferBaselines,
  parseResidualDeposit,
  parseTransferWallets,
  readTransferBatch,
  resolveTransferAvailable,
  resolveTransferSlice,
  selectTransferSource,
  settleTransferBatch,
  TRANSFER_SOURCE_ORDER,
} from '../core/transfer-batch.js';
import {
  findTransferDialog,
  isManualTransferControl,
  isTransferDialogSourceSelectable,
  readTransferDialog,
  selectTransferDialogSource,
  setTransferDialogAmount,
  setTransferDialogNotice,
  TRANSFER_BUTTON_SELECTOR,
} from '../dom/transfer-dialog.js';

const WALLET_PATH = '/bapi/asset/v2/private/asset-service/wallet/balance';
const RESIDUAL_PATH = '/bapi/futures/v1/private/future/user-data/get-asset-residual-deposit';
const TRANSFER_PATH = '/bapi/asset/v1/private/asset-service/wallet/transfer';
const PATHS = [WALLET_PATH, RESIDUAL_PATH, TRANSFER_PATH];
/** The limit only caps an amount that Binance checks again on transfer, so a few seconds of age is harmless. */
const RESIDUAL_REUSE_MS = 10_000;
/** How long the native text may lag behind the responses it is computed from. */
const AVAILABLE_SETTLE_MS = 5000;
const DIALOG_REQUEST_GRACE_MS = 5000;
const SOURCE_SWITCH_GRACE_MS = 1000;
/** Binance enables the source accounts a few milliseconds after the wallet response that this script also reads. */
const SOURCE_OPTION_GRACE_MS = 5000;
/** Binance replaces the whole dialog element about 10 ms after opening; its first requests serve both. */
const DIALOG_REPLACE_MS = 2000;
/** The wallet request starts with the dialog, so its absence is known long before a slow response. */
const WALLET_REQUEST_GRACE_MS = 3000;
/** Binance's asset list normally arrives within seconds; a busy first page load can take much longer. */
const COIN_GRACE_MS = 20_000;

async function readPayload(response) {
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const payload = await response.json();
  if (payload?.success !== true) throw new Error(payload?.message || 'Binance rejected the request');
  return payload;
}

/**
 * Assists Binance's native transfer dialog for USDT into USD-M Futures: a loading label instead of
 * the placeholder `0`, the first funded source, and an equal part of that source's batch. It never
 * confirms a transfer.
 *
 * One session covers one opening and starts at the dialog's own first request, so no observer runs on
 * the trading page while the dialog is closed.
 */
export function createTransferDialogAssistant({
  view, storage, splits, minimum, readStorageKey, copy, onContractBreak, onError,
}) {
  const { document } = view;
  const reported = new Set();
  let session = null;
  let sessionCount = 0;

  function report(reason, error) {
    if (reported.has(reason)) return;
    reported.add(reason);
    onContractBreak({ reason, detail: String(error?.message || error) });
  }

  function endSession(current) {
    if (current.ended) return;
    current.ended = true;
    current.observer.disconnect();
    view.clearTimeout(current.settleTimer);
    view.clearTimeout(current.sourceTimer);
    view.clearTimeout(current.walletTimer);
    view.clearTimeout(current.coinTimer);
    document.removeEventListener('click', current.onManual, true);
    document.removeEventListener('input', current.onManual, true);
    if (current.available) setTransferDialogNotice(current.available, null);
  }

  /** Everything decided on an element belongs to it; the responses belong to the opening. */
  function attachDialog(current, dialog) {
    current.observer.disconnect();
    view.clearTimeout(current.settleTimer);
    view.clearTimeout(current.sourceTimer);
    Object.assign(current, {
      dialog, manual: false, sourceDecided: false, filled: false,
      settledSource: null, settleTimer: null, sourceTimer: null, available: null,
    });
    current.observer.observe(dialog, { subtree: true, childList: true, characterData: true });
    // The first element is inline; its replacement mounts under <body>, and closing removes it there.
    current.observer.observe(document.body, { childList: true });
  }

  /** Follows the element that replaced the session's own one; otherwise the opening is over. */
  function followDialog(current, dialog) {
    if (current.ended || current.dialog === dialog) return current.dialog === dialog;
    if (dialog && view.performance.now() - current.startedAt < DIALOG_REPLACE_MS) {
      attachDialog(current, dialog);
      return true;
    }
    endSession(current);
    return false;
  }

  function ensureSession() {
    const dialog = findTransferDialog(document);
    if (!dialog) return null;
    if (session && followDialog(session, dialog)) return session;
    const current = {
      ended: false, startedAt: view.performance.now(),
      wallets: null, walletFailed: false, walletTimer: null, coinTimer: null, residual: undefined, shared: null,
      batch: null, batchRequested: false,
    };
    current.onManual = (event) => {
      if (!current.dialog.isConnected) endSession(current);
      else if (isManualTransferControl(event, current.dialog)) current.manual = true;
    };
    current.observer = new view.MutationObserver(() => render(current));
    attachDialog(current, dialog);
    current.walletTimer = view.setTimeout(() => {
      endSession(current);
      report('dialog-request', 'the dialog sent no wallet balance request');
    }, WALLET_REQUEST_GRACE_MS);
    current.coinTimer = view.setTimeout(() => {
      if (!current.dialog.isConnected || readTransferDialog(current.dialog)?.coin !== null) return;
      endSession(current);
      report('dialog-structure', 'the coin field stayed empty');
    }, COIN_GRACE_MS);
    document.addEventListener('click', current.onManual, true);
    document.addEventListener('input', current.onManual, true);
    session = current;
    sessionCount += 1;
    return current;
  }

  function loadBatch(current) {
    if (current.batchRequested) return;
    current.batchRequested = true;
    readStorageKey().then((key) => {
      if (current.ended) return;
      const record = advanceTransferBatch(readTransferBatch(storage.getItem(key)), current.wallets.balances, minimum);
      storage.setItem(key, JSON.stringify(record));
      current.batch = record;
      render(current);
    }).catch(onError);
  }

  function fillAmount(current, state) {
    if (current.manual || current.filled || current.batch === null || state.amountInput.value !== '') return;
    const baseline = current.batch.baselines[state.from];
    if (!baseline) return;
    const amount = resolveTransferSlice({
      baseline, splits: splits[state.from], available: normalizeDecimalString(state.availableText), minimum,
    });
    if (amount === null) return;
    // At most once per opening: the dialog clears the input after a transfer, before its balance updates.
    current.filled = true;
    setTransferDialogAmount(state.amountInput, amount);
    view.setTimeout(() => {
      if (!current.ended && !current.manual && compareDecimalStrings(state.amountInput.value, amount) !== 0) {
        report('amount-input', `wrote ${amount}, dialog kept "${state.amountInput.value}"`);
      }
    }, 0);
  }

  function awaitAvailable(current, source, expected) {
    if (current.settleTimer !== null) return;
    current.settleTimer = view.setTimeout(() => {
      current.settleTimer = null;
      if (current.ended) return;
      const state = current.dialog.isConnected ? readTransferDialog(current.dialog) : null;
      if (!state?.managed || state.from !== source) {
        render(current);
        return;
      }
      // A live balance push can legitimately change the number, so only an unusable one is a break.
      // An unexplained number is still never used to fill an amount.
      current.settledSource = source;
      current.filled = true;
      setTransferDialogNotice(state.available, null);
      if (!isPositiveDecimalString(state.availableText)) {
        report('available-balance', `expected ${expected}, dialog shows "${state.availableText}"`);
      }
    }, AVAILABLE_SETTLE_MS);
  }

  function switchSource(current, target) {
    try {
      selectTransferDialogSource(current.dialog, target);
    } catch (error) {
      current.manual = true;
      report('source-select', error);
      return;
    }
    view.setTimeout(() => {
      if (current.ended || current.manual || !current.dialog.isConnected) return;
      const state = readTransferDialog(current.dialog);
      if (state?.from === target && state.to === 'FUTURE') return;
      current.manual = true;
      report('source-select', `selected ${target}, dialog shows ${state?.from} to ${state?.to}`);
    }, SOURCE_SWITCH_GRACE_MS);
  }

  /** The observer renders again when the option becomes selectable; this only ends a wait that never does. */
  function awaitSourceOption(current, target) {
    if (current.sourceTimer !== null) return;
    current.sourceTimer = view.setTimeout(() => {
      if (current.ended || current.sourceDecided || !current.dialog.isConnected) return;
      current.sourceDecided = true;
      switchSource(current, target);
      render(current);
    }, SOURCE_OPTION_GRACE_MS);
  }

  function renderState(current, state) {
    current.available = state.available;
    const show = (text) => setTransferDialogNotice(state.available, text);
    const { to, coin, from } = state;
    if (to !== 'FUTURE' || (coin !== null && coin !== 'USDT') || !TRANSFER_SOURCE_ORDER.includes(from)) {
      show(null);
      return;
    }
    if (current.walletFailed) {
      show(copy.failed());
      return;
    }
    if (current.wallets === null || coin === null) {
      show(copy.loading());
      return;
    }
    loadBatch(current);
    const { balances, depositLimited } = current.wallets;
    if (!current.sourceDecided) {
      const target = current.manual ? null : selectTransferSource(balances, state.from, minimum);
      const switching = target !== null && target !== state.from;
      if (switching && !isTransferDialogSourceSelectable(current.dialog, target)) {
        show(copy.loading());
        awaitSourceOption(current, target);
        return;
      }
      current.sourceDecided = true;
      if (switching) {
        show(copy.loading());
        switchSource(current, target);
        // React may commit the switch synchronously or in a later mutation; both render again.
        renderSoon(current);
        return;
      }
    }
    if (current.settledSource === state.from) {
      show(null);
      fillAmount(current, state);
      return;
    }
    if (balances[state.from] === null) {
      show(null);
      return;
    }
    if (depositLimited && current.residual === undefined) {
      show(copy.loading());
      return;
    }
    const expected = resolveTransferAvailable(balances[state.from], depositLimited ? current.residual : null);
    if (compareDecimalStrings(state.availableText, expected) !== 0) {
      show(copy.loading());
      awaitAvailable(current, state.from, expected);
      return;
    }
    view.clearTimeout(current.settleTimer);
    current.settleTimer = null;
    current.settledSource = state.from;
    show(null);
    fillAmount(current, state);
  }

  function render(current) {
    if (current.ended) return;
    if (!current.dialog.isConnected && !followDialog(current, findTransferDialog(document))) return;
    let state;
    try {
      state = readTransferDialog(current.dialog);
    } catch (error) {
      endSession(current);
      report('dialog-structure', error);
      return;
    }
    if (state?.managed) renderState(current, state);
    else if (state && current.available) setTransferDialogNotice(current.available, null);
  }

  /** Runs outside the page's own call, so a failure here can never reach Binance's request. */
  function renderSoon(current) {
    queueMicrotask(() => render(current));
  }

  function observeWallet(current, response) {
    view.clearTimeout(current.walletTimer);
    response.then(readPayload).then((payload) => {
      if (current.ended) return;
      try {
        current.wallets = parseTransferWallets(payload);
      } catch (error) {
        endSession(current);
        report('wallet-response', error);
        return;
      }
      current.walletFailed = false;
      render(current);
    }, () => {
      // A later refresh may fail after a good first read; that read stays in use.
      current.walletFailed = current.wallets === null;
      render(current);
    });
  }

  function requestResidual(current, body, send) {
    const reuse = current.shared;
    if (reuse && reuse.body === body && view.performance.now() - reuse.at < RESIDUAL_REUSE_MS) {
      // Only a success is shared; after a failure every caller keeps its own native attempt.
      return reuse.accepted.then((response) => response.clone(), () => sendResidual(current, body, send));
    }
    return sendResidual(current, body, send);
  }

  function sendResidual(current, body, send) {
    const request = send();
    // Cloned before Binance receives the response, because its body can be read only once.
    const copyOf = request.then((response) => response.clone());
    const payload = copyOf.then((response) => readPayload(response.clone()));
    const accepted = Promise.all([copyOf, payload]).then(([response]) => response);
    // Often nobody reuses a failed entry; Binance's own promise still reports that failure to the page.
    accepted.catch(() => {});
    const entry = { body, at: view.performance.now(), accepted };
    current.shared = entry;
    payload.then(parseResidualDeposit).then((residual) => {
      current.residual = residual;
    }, () => {
      if (current.shared === entry) current.shared = null;
      // The dialog computes with zero after a failed request.
      current.residual = '0';
    }).then(() => render(current));
    return request;
  }

  function observeTransfer(current, body, response) {
    const balances = current.wallets?.balances ?? {};
    endSession(current);
    response.then(readPayload).then(async () => {
      const { asset, amount, kindType } = JSON.parse(body);
      const source = kindType.split('_')[0];
      const balance = balances[source] ?? null;
      if (asset !== 'USDT' || balance === null) return;
      const key = await readStorageKey();
      const record = readTransferBatch(storage.getItem(key));
      storage.setItem(key, JSON.stringify(settleTransferBatch(record, { source, balance, amount, minimum })));
    }).catch(onError);
  }

  // Without this check a renamed dialog or request would silently turn the assistant off. A click that opened
  // nothing is not a break: Binance shows the button before it responds to clicks. Neither is a repeated click on
  // an observed dialog, nor one that appeared too late to have sent its first request.
  document.addEventListener('click', (event) => {
    if (!event.target.closest?.(TRANSFER_BUTTON_SELECTOR)) return;
    const before = sessionCount;
    const check = (seen) => view.setTimeout(() => {
      const opened = document.querySelector('.bn-modal [role="dialog"]');
      if (!opened || sessionCount !== before || session?.dialog.isConnected) return;
      if (opened === seen) report('dialog-request', 'the transfer button opened no recognized dialog request');
      else check(opened);
    }, DIALOG_REQUEST_GRACE_MS);
    check(null);
  }, true);

  return {
    /** Sends one page request, sharing or observing it when it belongs to the open dialog. */
    request({ url, method, body, send }) {
      // Every page request passes here, so unrelated URLs leave before any parsing.
      if (!PATHS.some((path) => url.includes(path))) return send();
      const { origin, pathname } = new URL(url, view.location.href);
      if (origin !== view.location.origin || !PATHS.includes(pathname)) return send();
      const current = ensureSession();
      if (!current || current.ended) return send();
      if (pathname === RESIDUAL_PATH && method === 'POST' && body === '{"asset":"USDT"}') {
        renderSoon(current);
        return requestResidual(current, body, send);
      }
      const request = send();
      // Cloned before Binance receives the response, because its body can be read only once.
      const observe = () => request.then((response) => response.clone());
      if (pathname === WALLET_PATH && method === 'GET') {
        observeWallet(current, observe());
        renderSoon(current);
      } else if (pathname === TRANSFER_PATH && method === 'POST') {
        observeTransfer(current, body, observe());
      }
      return request;
    },
    /**
     * The script's own rebalance moves Spot and Funding, which starts a new batch for both. A damaged
     * record is reported instead of stopping a rebalance whose transfers may be half done.
     */
    resetAfterRebalance(storageKey) {
      if (session) endSession(session);
      try {
        const record = readTransferBatch(storage.getItem(storageKey));
        storage.setItem(storageKey, JSON.stringify(dropTransferBaselines(record, ['MAIN', 'CARD'])));
      } catch (error) {
        onError(error);
      }
    },
  };
}
