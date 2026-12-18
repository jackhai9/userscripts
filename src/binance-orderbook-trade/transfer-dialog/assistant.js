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
  findTransferOpener,
  isManualTransferControl,
  isTransferDialogSourceSelectable,
  readTransferDialog,
  selectTransferDialogSource,
  setTransferDialogAmount,
  setTransferDialogNotice,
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
/** A click older than this did not open the dialog that now appears. */
const AUTO_CONFIRM_OPEN_MS = 10_000;
/** Later than this after the click, the user may no longer expect a transfer and confirms it by hand. */
const AUTO_CONFIRM_MAX_MS = 20_000;
const CONFIRM_READY_GRACE_MS = 5000;
const CONFIRM_REQUEST_GRACE_MS = 5000;
const TRANSFER_RESPONSE_MAX_MS = 30_000;

async function readPayload(response) {
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const payload = await response.json();
  if (payload?.success !== true) throw new Error(payload?.message || 'Binance rejected the request');
  return payload;
}

/**
 * Assists Binance's native transfer dialog for USDT into USD-M Futures: a loading label instead of
 * the placeholder `0`, the first funded source, and an equal part of that source's batch.
 *
 * It confirms the amount it filled in when the user opened the dialog with a plain click on the order
 * form's transfer button or the transfer icon beside its available balance and has not touched the mouse or keyboard since; Option/Alt+click leaves the
 * confirmation to the user. One click confirms at most once. After an unknown result the next opening
 * is manual, because the funds may already have moved.
 *
 * One session covers one opening and starts at the dialog's own first request, so no observer runs on
 * the trading page while the dialog is closed.
 */
export function createTransferDialogAssistant({
  view, storage, splits, minimum, readStorageKey, copy, onContractBreak, onError,
  runTransfer, onAutoConfirmed, onUnknownTransfer,
}) {
  const { document } = view;
  const reported = new Set();
  let session = null;
  let sessionCount = 0;
  /** The time of the click that permits the next session to confirm by itself. */
  let confirmRequestedAt = null;
  /** Transfers without an answer yet, whoever confirmed them, and an automatic click that has sent none yet. */
  const unanswered = new Set();
  let resultUnknown = false;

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
    current.observer.observe(dialog, {
      subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-disabled', 'disabled'],
    });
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

  /** The warning is shown exactly as long as it holds: until the one opening that it makes manual. */
  function setResultUnknown(unknown) {
    resultUnknown = unknown;
    onUnknownTransfer(unknown);
  }

  /** Belongs to the opening, not to an element, so a replaced dialog can neither renew nor repeat it. */
  function takeAutoConfirm() {
    const requestedAt = confirmRequestedAt;
    confirmRequestedAt = null;
    if (requestedAt === null || view.performance.now() - requestedAt > AUTO_CONFIRM_OPEN_MS) return null;
    if (unanswered.size > 0) return null;
    if (resultUnknown) {
      setResultUnknown(false);
      return null;
    }
    return {
      deadline: requestedAt + AUTO_CONFIRM_MAX_MS, source: null, amount: null,
      pending: false, clicked: false, settled: false, finish: null,
    };
  }

  /**
   * Any trusted input after the opening click hands the confirmation back, even outside the dialog's fields.
   * While the automatic click is unanswered its request stays checked; afterwards the user may send another amount.
   */
  function releaseAutoConfirm() {
    confirmRequestedAt = null;
    if (session?.auto && (!session.auto.clicked || session.auto.settled)) session.auto = null;
  }

  function readConfirmable(current, auto) {
    if (current.ended || current.auto !== auto || current.manual || view.performance.now() > auto.deadline) return null;
    const state = current.dialog.isConnected ? readTransferDialog(current.dialog) : null;
    const ready = state?.managed && state.confirmButton && !state.hasError
      && state.to === 'FUTURE' && state.coin === 'USDT' && state.from === auto.source && current.settledSource === auto.source
      && compareDecimalStrings(state.amountInput.value, auto.amount) === 0
      && compareDecimalStrings(state.availableText, auto.amount) >= 0;
    return ready ? state.confirmButton : null;
  }

  /** The account lock keeps this transfer apart from a rebalance in any tab; it is held until the result is known. */
  function confirmWhenReady(current) {
    const { auto } = current;
    if (!auto || auto.amount === null || auto.pending || auto.clicked || !readConfirmable(current, auto)) return;
    auto.pending = true;
    runTransfer(async () => {
      auto.pending = false;
      const button = readConfirmable(current, auto);
      // The dialog may have changed while the lock was requested; its next change tries again.
      if (!button) return;
      const result = new Promise((resolve) => {
        auto.finish = (outcome) => {
          auto.settled = true;
          resolve(outcome);
        };
      });
      auto.clicked = true;
      unanswered.add(auto);
      const requestTimer = view.setTimeout(() => {
        report('confirm-request', 'the confirm button sent no transfer request');
        auto.finish('unknown');
      }, CONFIRM_REQUEST_GRACE_MS);
      auto.requestSent = () => view.clearTimeout(requestTimer);
      button.click();
      const outcome = await result;
      view.clearTimeout(requestTimer);
      unanswered.delete(auto);
      if (outcome === 'success') onAutoConfirmed();
      if (outcome === 'unknown') setResultUnknown(true);
    }).then((result) => {
      // A busy lock already told the user why; the filled dialog stays for a manual confirmation.
      if (result?.status === 'not_started') current.auto = null;
    }).catch(onError);
  }

  function ensureSession() {
    const dialog = findTransferDialog(document);
    if (!dialog) return null;
    if (session && followDialog(session, dialog)) return session;
    const current = {
      ended: false, startedAt: view.performance.now(),
      wallets: null, walletFailed: false, walletTimer: null, coinTimer: null, residual: undefined, shared: null,
      batch: null, batchRequested: false, auto: takeAutoConfirm(),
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
      if (current.ended || current.manual) return;
      if (compareDecimalStrings(state.amountInput.value, amount) !== 0) {
        report('amount-input', `wrote ${amount}, dialog kept "${state.amountInput.value}"`);
        return;
      }
      armAutoConfirm(current, state.from, amount);
    }, 0);
  }

  function armAutoConfirm(current, source, amount) {
    const { auto } = current;
    if (!auto || auto.amount !== null) return;
    Object.assign(auto, { source, amount });
    view.setTimeout(() => {
      if (current.ended || current.auto !== auto || auto.clicked || auto.pending || !current.dialog.isConnected) return;
      current.auto = null;
      const state = readTransferDialog(current.dialog);
      // With a field error Binance refuses the transfer itself and says why.
      if (state?.confirmButton === null && !state.hasError) {
        report('confirm-button', `the confirm button stayed unavailable for ${amount}`);
      }
    }, CONFIRM_READY_GRACE_MS);
    confirmWhenReady(current);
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
    const { coin, from } = state;
    if ((coin !== null && coin !== 'USDT') || !TRANSFER_SOURCE_ORDER.includes(from)) {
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
    if (state?.managed) {
      renderState(current, state);
      confirmWhenReady(current);
    }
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

  /** A rejection by Binance is final; a lost, failed or unreadable response may still have moved the funds. */
  async function readTransferOutcome(response) {
    try {
      const { ok, body } = await response.then(async (value) => ({ ok: value.ok, body: await value.clone().json() }));
      if (!ok || typeof body?.success !== 'boolean') return 'unknown';
      return body.success ? 'success' : 'rejected';
    } catch {
      return 'unknown';
    }
  }

  /** Follows any transfer of the page until it is answered; a late answer no longer changes the result. */
  async function trackTransfer(response) {
    const transfer = {};
    unanswered.add(transfer);
    const outcome = await new Promise((resolve) => {
      const timer = view.setTimeout(() => resolve('unknown'), TRANSFER_RESPONSE_MAX_MS);
      void readTransferOutcome(response).then((value) => {
        view.clearTimeout(timer);
        resolve(value);
      });
    });
    unanswered.delete(transfer);
    if (outcome === 'unknown') setResultUnknown(true);
    return outcome;
  }

  function matchesConfirmed(auto, body) {
    const { asset, amount, kindType } = JSON.parse(body);
    return asset === 'USDT' && kindType === `${auto.source}_FUTURE` && compareDecimalStrings(String(amount), auto.amount) === 0;
  }

  function observeTransfer(current, body, outcome) {
    const balances = current.wallets?.balances ?? {};
    const { auto } = current;
    endSession(current);
    if (auto?.clicked) {
      auto.requestSent();
      void outcome.then(auto.finish);
    }
    // Binance reports a rejected transfer itself, and an unknown one raises the warning row; only a success settles.
    outcome.then(async (result) => {
      if (result !== 'success') return;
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
    const opening = findTransferOpener(event.target) !== null;
    // The second click of a double click belongs to the first one.
    if (event.isTrusted && event.detail <= 1) {
      releaseAutoConfirm();
      if (opening && !event.altKey) confirmRequestedAt = view.performance.now();
    }
    if (!opening) return;
    const before = sessionCount;
    const check = (seen) => view.setTimeout(() => {
      const opened = document.querySelector('.bn-modal [role="dialog"]');
      if (!opened || sessionCount !== before || session?.dialog.isConnected) return;
      if (opened === seen) report('dialog-request', 'the transfer button opened no recognized dialog request');
      else check(opened);
    }, DIALOG_REQUEST_GRACE_MS);
    check(null);
  }, true);
  for (const type of ['pointerdown', 'keydown']) {
    document.addEventListener(type, (event) => { if (event.isTrusted) releaseAutoConfirm(); }, true);
  }

  return {
    /** Sends one page request, sharing or observing it when it belongs to the open dialog. */
    request({ url, method, body, send }) {
      // Every page request passes here, so unrelated URLs leave before any parsing.
      if (!PATHS.some((path) => url.includes(path))) return send();
      const { origin, pathname } = new URL(url, view.location.href);
      if (origin !== view.location.origin || !PATHS.includes(pathname)) return send();
      const current = ensureSession();
      const transfers = pathname === TRANSFER_PATH && method === 'POST';
      if (!current || current.ended) {
        const request = send();
        if (transfers) void trackTransfer(request.then((response) => response.clone()));
        return request;
      }
      if (pathname === RESIDUAL_PATH && method === 'POST' && body === '{"asset":"USDT"}') {
        renderSoon(current);
        return requestResidual(current, body, send);
      }
      if (transfers && current.auto?.clicked && !matchesConfirmed(current.auto, body)) {
        // Nothing left the page, and the session stays so that Binance's own retry is refused as well.
        report('confirm-request', 'the confirmed transfer differs from the filled one');
        current.auto.finish('rejected');
        return Promise.reject(new TypeError('Transfer request blocked'));
      }
      const request = send();
      // Cloned before Binance receives the response, because its body can be read only once.
      const observe = () => request.then((response) => response.clone());
      if (pathname === WALLET_PATH && method === 'GET') {
        observeWallet(current, observe());
        renderSoon(current);
      } else if (transfers) {
        observeTransfer(current, body, trackTransfer(observe()));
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
