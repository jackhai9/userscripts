import {
  BINANCE_PAGE_TEXT,
  includesBinancePageText,
  matchesBinancePageText,
} from '../contracts/binance-page-text.js';
import { BINANCE_SYMBOL_CHARACTERS } from '../../shared/binance-symbol.js';

const AVAILABLE_BALANCE_PATTERN = new RegExp(`^([\\d,]+(?:\\.\\d+)?)\\s+([${BINANCE_SYMBOL_CHARACTERS}]+)$`, 'u');

function buttonTextMatches(button, labels) {
  return includesBinancePageText(button?.textContent, labels);
}

function isOwnPanelButton(button, panelId) {
  return !!button?.closest?.(`#${panelId}`);
}

const CLOSE_QUANTITY_SELECTOR = '[data-testid="max-sell-amount"], [data-testid="max-buy-amount"]';
const TRADE_MODE_TAB_SELECTOR = [
  '#position-direction [role="tab"][aria-selected="true"]',
  '.bn-tabs__buySell [role="tab"][aria-selected="true"]',
  '[role="tab"].bn-tab__buySell[aria-selected="true"]',
].join(',');
const TRADE_QTY_INPUT_SELECTOR = [
  'input[id^="unitAmount-"]',
  'input[aria-label="数量"]',
  'input[placeholder="数量"]',
].join(',');
const TRADE_PRICE_INPUT_SELECTOR = [
  'input[id^="limitPrice-"]',
  'input[aria-label="委托价格"]',
  'input[placeholder="委托价格"]',
].join(',');

/** The conditional form's trigger input, and the disabled price field it shows once 市价 is chosen. */
const TRADE_TRIGGER_PRICE_INPUT_SELECTOR = 'input[id^="triggerPrice-"]';
const TRADE_MARKET_PRICE_INPUT_SELECTOR = 'input[id^="marketPrice-"]';
const TRADE_LIMIT_PRICE_ID_SELECTOR = 'input[id^="limitPrice-"]';

export function parseTradeModeLabel(value) {
  if (matchesBinancePageText(value, BINANCE_PAGE_TEXT.tradeMode.OPEN)) return 'OPEN';
  if (matchesBinancePageText(value, BINANCE_PAGE_TEXT.tradeMode.CLOSE)) return 'CLOSE';
  return null;
}

export function readTradeAvailableBalance(root, { panelId, isVisibleElement }) {
  if (!root?.querySelectorAll || typeof isVisibleElement !== 'function') return null;
  const candidates = Array.from(root.querySelectorAll('span'))
    .filter((label) => (
      !label.closest(`#${panelId}`)
      && isVisibleElement(label)
      && matchesBinancePageText(label.textContent, BINANCE_PAGE_TEXT.availableBalance)
    ))
    .map((label) => {
      const valueNodes = Array.from(label.parentElement?.children || [])
        .filter((node) => node !== label && isVisibleElement(node));
      if (valueNodes.length !== 1) return null;
      const match = AVAILABLE_BALANCE_PATTERN.exec(
        String(valueNodes[0].textContent || '').replace(/\s+/g, ' ').trim(),
      );
      return match ? { amount: match[1].replace(/,/g, ''), asset: match[2] } : null;
    })
    .filter(Boolean);
  return candidates.length === 1 ? candidates[0] : null;
}

function isCloseQuantityNode(node) {
  const element = node?.nodeType === 1 ? node : node?.parentElement;
  if (!element) return false;
  return element.matches?.(CLOSE_QUANTITY_SELECTOR)
    || !!element.closest?.(CLOSE_QUANTITY_SELECTOR)
    || !!element.querySelector?.(CLOSE_QUANTITY_SELECTOR);
}

/**
 * The panel lives in the trade form: its own updates, and its insertion into or removal from the header,
 * are not native form changes.
 */
export function isPanelMutation(mutation, panelId) {
  const { target } = mutation;
  const element = target.nodeType === 1 ? target : target.parentElement;
  if (element?.closest(`#${panelId}`)) return true;
  if (mutation.type !== 'childList') return false;
  const nodes = [...mutation.addedNodes, ...mutation.removedNodes];
  return nodes.length > 0 && nodes.every(node => node.nodeType === 1 && node.id === panelId);
}

export function mutationTouchesCloseQuantity(mutation) {
  if (!mutation) return false;
  if (mutation.type === 'characterData') return isCloseQuantityNode(mutation.target);
  if (mutation.type !== 'childList') return false;
  if (isCloseQuantityNode(mutation.target)) return true;
  return Array.from(mutation.addedNodes || []).some(isCloseQuantityNode);
}

/**
 * Resolve the live trade form without trusting Binance's duplicated tab-pane IDs.
 * React keeps the mode tabs and quantity input under one stable form owner even
 * when it replaces the active pane's descendants during an OPEN/CLOSE switch.
 */
export function findTradeFormRoot(activeTab, qtyInput) {
  if (!activeTab?.isConnected || !qtyInput?.isConnected) return null;
  if (activeTab.ownerDocument !== qtyInput.ownerDocument) return null;

  const ownerDocument = activeTab.ownerDocument;
  let candidate = qtyInput.parentElement;
  while (
    candidate
    && candidate !== ownerDocument.body
    && candidate !== ownerDocument.documentElement
  ) {
    if (candidate.contains(activeTab)) return candidate;
    candidate = candidate.parentElement;
  }
  return null;
}

/**
 * Resolve one coherent pair of live controlled inputs from the visible trade form.
 * Binance can leave hidden or replaced form nodes in the document during React
 * transitions, so global first-match selectors are not a safe submission contract.
 */
export function findActiveTradeInputs(ownerDocument, {
  panelId,
  isVisibleElement,
  requirePrice = true,
  priceField = 'limit',
}) {
  if (!ownerDocument?.querySelectorAll || typeof isVisibleElement !== 'function') return null;
  if (!['limit', 'trigger', 'none'].includes(priceField)) throw new Error(`Unknown trade price field: ${priceField}`);
  const visibleInputs = (root, selector) => Array.from(root.querySelectorAll(selector))
    .filter((input) => !input.closest(`#${panelId}`) && isVisibleElement(input));

  const activeTabs = Array.from(ownerDocument.querySelectorAll(TRADE_MODE_TAB_SELECTOR))
    .filter((tab) => !tab.closest(`#${panelId}`) && isVisibleElement(tab));
  const qtyInputs = Array.from(ownerDocument.querySelectorAll(TRADE_QTY_INPUT_SELECTOR))
    .filter((input) => !input.closest(`#${panelId}`) && isVisibleElement(input));
  const matches = [];

  for (const activeTab of activeTabs) {
    for (const qtyInput of qtyInputs) {
      const root = findTradeFormRoot(activeTab, qtyInput);
      if (!root) continue;
      if (priceField === 'none') {
        // The form owner and quantity only, for forms whose price inputs differ from the limit form's.
        matches.push({ root, activeTab, priceInput: null, qtyInput });
        continue;
      }
      if (priceField === 'trigger') {
        // A market conditional form: one trigger input, no limitPrice- input (observed replaced by the
        // disabled marketPrice- field when 市价 is chosen), and that disabled field.
        const triggerInputs = visibleInputs(root, TRADE_TRIGGER_PRICE_INPUT_SELECTOR);
        const marketPriceInputs = visibleInputs(root, TRADE_MARKET_PRICE_INPUT_SELECTOR);
        if (triggerInputs.length !== 1 || visibleInputs(root, TRADE_LIMIT_PRICE_ID_SELECTOR).length !== 0
          || marketPriceInputs.length !== 1 || !marketPriceInputs[0].disabled) continue;
        matches.push({ root, activeTab, priceInput: triggerInputs[0], qtyInput });
        continue;
      }
      const priceInputs = visibleInputs(root, TRADE_PRICE_INPUT_SELECTOR);
      if (priceInputs.length > 1 || (requirePrice && priceInputs.length !== 1)) continue;
      matches.push({ root, activeTab, priceInput: priceInputs[0] || null, qtyInput });
    }
  }

  return matches.length === 1 ? matches[0] : null;
}

/**
 * Cache only the proven form owner. React may replace its controlled inputs on
 * any frame, so every read still resolves the live descendants inside that
 * small root. A connected root may be temporarily incomplete while React is
 * replacing descendants, so only a disconnected root triggers full-document
 * discovery and establishes the next owner.
 */
export function createTradeInputResolver(ownerDocument, {
  initialRoot = null,
  panelId,
  isVisibleElement,
}) {
  if (!ownerDocument?.querySelectorAll || typeof isVisibleElement !== 'function') {
    throw new Error('交易表单解析依赖异常');
  }
  let cachedRoot = initialRoot;
  const resolveInputs = (options = null) => {
    const requirePrice = options?.requirePrice !== false;
    const priceField = options?.priceField ?? 'limit';
    if (cachedRoot?.isConnected) {
      const cachedInputs = findActiveTradeInputs(cachedRoot, {
        panelId,
        isVisibleElement,
        requirePrice,
        priceField,
      });
      if (cachedInputs) {
        cachedRoot = cachedInputs.root;
        return cachedInputs;
      }
      return null;
    }

    cachedRoot = null;
    const discoveredInputs = findActiveTradeInputs(ownerDocument, {
      panelId,
      isVisibleElement,
      requirePrice,
      priceField,
    });
    if (discoveredInputs) cachedRoot = discoveredInputs.root;
    return discoveredInputs;
  };
  return resolveInputs;
}

export function createBoundedInputWriter({ writeValue, maxWriteAttempts }) {
  if (typeof writeValue !== 'function') {
    throw new Error('输入框写入依赖异常');
  }
  if (!Number.isInteger(maxWriteAttempts) || maxWriteAttempts < 1) {
    throw new Error('输入框写入次数必须为正整数');
  }

  const attemptsByInput = new WeakMap();
  return (input, value) => {
    const attempts = attemptsByInput.get(input) || 0;
    if (attempts >= maxWriteAttempts) return false;
    attemptsByInput.set(input, attempts + 1);
    writeValue(input, value);
    return true;
  };
}

export function isScriptOwnedTradeInputRecoveryState({
  preWriteValue,
  rollbackValue,
  submittedValue,
  previousSubmittedValue,
  compareValues,
}) {
  if (typeof compareValues !== 'function') {
    throw new Error('输入框恢复校验依赖异常');
  }

  const isScriptOwnedOrEmpty = (value) => (
    value === null
    || (
      previousSubmittedValue != null
      && compareValues(previousSubmittedValue, value) === 0
    )
  );

  return (
    isScriptOwnedOrEmpty(preWriteValue)
    && isScriptOwnedOrEmpty(rollbackValue)
    && isScriptOwnedOrEmpty(submittedValue)
  );
}

/**
 * Synchronize each live React input identity with a bounded post-transition budget.
 * Binance can synchronously restore a controlled input while a replacement form is
 * settling. A caller may preserve the pre-write value as a provisional rollback
 * contract because React can restore it after the write returns but before the
 * first frame observation. Stability duration is measured in elapsed time instead
 * of assuming a display refresh rate; frame counts remain a minimum observation
 * guard. Recovery policy owns the accepted state transition; generic callers retain
 * exact rollback matching while ladder callers may identify a previous acknowledged
 * script-owned value or Binance's empty post-submit state.
 */
export function createTradeInputStateReader({
  resolveInputs,
  expectedPrice,
  expectedQty,
  includePrice,
  normalizeValue,
  compareValues,
  writeValue,
  requiredStableMismatchFrames = 2,
  requiredStableMismatchMs = 0,
  requiredStableMatchFrames = 1,
  requiredStableMatchMs = 0,
  maxWriteAttempts = 2,
  recoverProvisionalMatchRollback = false,
  isRecoveryWriteAllowed = ({ rollbackValue, submittedValue }) => (
    rollbackValue === submittedValue
  ),
  readNowMs = Date.now,
}) {
  if (
    typeof resolveInputs !== 'function'
    || typeof normalizeValue !== 'function'
    || typeof compareValues !== 'function'
    || typeof writeValue !== 'function'
    || typeof isRecoveryWriteAllowed !== 'function'
    || typeof readNowMs !== 'function'
  ) {
    throw new Error('交易输入框同步依赖异常');
  }
  if (
    !Number.isInteger(requiredStableMismatchFrames)
    || requiredStableMismatchFrames < 1
  ) {
    throw new Error('输入框回退稳定帧数必须为正整数');
  }
  if (!Number.isInteger(requiredStableMatchFrames) || requiredStableMatchFrames < 1) {
    throw new Error('输入框写入稳定帧数必须为正整数');
  }
  if (!Number.isFinite(requiredStableMismatchMs) || requiredStableMismatchMs < 0) {
    throw new Error('输入框回退稳定时间不能为负数');
  }
  if (!Number.isFinite(requiredStableMatchMs) || requiredStableMatchMs < 0) {
    throw new Error('输入框写入稳定时间不能为负数');
  }
  if (!Number.isInteger(maxWriteAttempts) || maxWriteAttempts < 1) {
    throw new Error('输入框写入次数必须为正整数');
  }
  if (typeof recoverProvisionalMatchRollback !== 'boolean') {
    throw new Error('输入框临时恢复标记必须为布尔值');
  }

  const createSyncSlot = (field) => {
    let root = null;
    let input = null;
    let writeCount = 0;
    let preWriteValue = null;
    let rollbackValue = null;
    let recoveryEligible = false;
    let stableRollbackFrames = 0;
    let stableRollbackStartedAt = null;
    let stableRollbackValue = null;
    let stableMatchFrames = 0;
    let stableMatchStartedAt = null;

    const clearRecovery = () => {
      preWriteValue = null;
      rollbackValue = null;
      recoveryEligible = false;
      stableRollbackFrames = 0;
      stableRollbackStartedAt = null;
      stableRollbackValue = null;
    };

    const clearMatchStability = () => {
      stableMatchFrames = 0;
      stableMatchStartedAt = null;
    };

    const hasStableDuration = (startedAt, requiredMs, nowMs) => (
      requiredMs === 0
      || (startedAt != null && nowMs - startedAt >= requiredMs)
    );

    const observeRollbackStability = (submittedValue) => {
      const nowMs = readNowMs();
      if (stableRollbackFrames === 0 || stableRollbackValue !== submittedValue) {
        stableRollbackFrames = 1;
        stableRollbackStartedAt = nowMs;
        stableRollbackValue = submittedValue;
      } else {
        stableRollbackFrames += 1;
      }
      return (
        stableRollbackFrames >= requiredStableMismatchFrames
        && hasStableDuration(stableRollbackStartedAt, requiredStableMismatchMs, nowMs)
      );
    };

    const writeExpectedValue = (currentInput, expectedValue, submittedValue) => {
      preWriteValue = submittedValue;
      const wrote = writeValue(currentInput, expectedValue);
      if (wrote === false) {
        writeCount = maxWriteAttempts;
        clearRecovery();
        stableMatchFrames = 0;
        return;
      }
      writeCount += 1;
      const postWriteValue = normalizeValue(currentInput.value);
      const rejected = compareValues(expectedValue, postWriteValue) !== 0;
      recoveryEligible = (
        writeCount < maxWriteAttempts
        && (rejected || recoverProvisionalMatchRollback)
      );
      rollbackValue = rejected ? postWriteValue : submittedValue;
      stableRollbackFrames = 0;
      stableMatchFrames = 0;
    };

    return ({
      currentRoot,
      currentInput,
      expectedValue,
      submittedValue,
      matchesExpected,
    }) => {
      if (root !== currentRoot || input !== currentInput) {
        root = currentRoot;
        input = currentInput;
        writeCount = 0;
        clearRecovery();
        clearMatchStability();
      }

      if (matchesExpected) {
        recoveryEligible = false;
        stableRollbackFrames = 0;
        stableRollbackStartedAt = null;
        stableRollbackValue = null;
        const nowMs = readNowMs();
        if (stableMatchFrames === 0) stableMatchStartedAt = nowMs;
        stableMatchFrames += 1;
        return (
          stableMatchFrames >= requiredStableMatchFrames
          && hasStableDuration(stableMatchStartedAt, requiredStableMatchMs, nowMs)
        );
      }

      if (stableMatchFrames > 0) {
        clearMatchStability();
        recoveryEligible = writeCount < maxWriteAttempts;
        stableRollbackFrames = 0;
        stableRollbackStartedAt = null;
        stableRollbackValue = null;
        if (!recoveryEligible) clearRecovery();
      }

      if (writeCount === 0) {
        writeExpectedValue(currentInput, expectedValue, submittedValue);
        return false;
      }
      if (writeCount >= maxWriteAttempts || !recoveryEligible) return false;

      if (!isRecoveryWriteAllowed({
        field,
        currentRoot,
        currentInput,
        expectedValue,
        preWriteValue,
        rollbackValue,
        submittedValue,
        writeCount,
      })) {
        clearRecovery();
        return false;
      }

      if (!observeRollbackStability(submittedValue)) return false;

      writeExpectedValue(currentInput, expectedValue, submittedValue);
      return false;
    };
  };

  const syncQty = createSyncSlot('qty');
  const syncPrice = createSyncSlot('price');
  return () => {
    const inputs = resolveInputs();
    if (!inputs?.qtyInput || (includePrice && !inputs.priceInput)) return null;

    const submittedQty = normalizeValue(inputs.qtyInput.value);
    const qtyMatches = compareValues(expectedQty, submittedQty) === 0;
    const qtyStable = syncQty({
      currentRoot: inputs.root,
      currentInput: inputs.qtyInput,
      expectedValue: expectedQty,
      submittedValue: submittedQty,
      matchesExpected: qtyMatches,
    });
    if (!qtyMatches || !qtyStable) return null;

    if (!includePrice) {
      return { ...inputs, submittedQty };
    }

    const submittedPrice = normalizeValue(inputs.priceInput.value);
    const priceMatches = compareValues(expectedPrice, submittedPrice) === 0;
    const priceStable = syncPrice({
      currentRoot: inputs.root,
      currentInput: inputs.priceInput,
      expectedValue: expectedPrice,
      submittedValue: submittedPrice,
      matchesExpected: priceMatches,
    });
    if (!priceMatches || !priceStable) return null;

    return { ...inputs, submittedPrice, submittedQty };
  };
}

export function findTradePanelInsertionPoint(root) {
  const modeTabs = root?.querySelector?.('#position-direction');
  if (!modeTabs) return null;

  const modeAndOrderTypeColumn = modeTabs.parentElement;
  const modeAndOrderTypeRow = modeAndOrderTypeColumn?.parentElement;
  const tradeHeader = modeAndOrderTypeRow?.parentElement;
  const ownerDocument = modeTabs.ownerDocument;
  const tradeModes = new Set(
    Array.from(modeTabs.querySelectorAll('[role="tab"]'))
      .map((tab) => parseTradeModeLabel(tab.textContent))
      .filter(Boolean),
  );

  if (
    !modeAndOrderTypeColumn
    || !modeAndOrderTypeRow
    || !tradeHeader
    || modeAndOrderTypeRow === ownerDocument?.body
    || tradeHeader === ownerDocument?.documentElement
    || modeAndOrderTypeRow.firstElementChild !== modeAndOrderTypeColumn
    || modeAndOrderTypeRow.children.length !== 1
    || tradeHeader.firstElementChild === modeAndOrderTypeRow
    || !tradeModes.has('OPEN')
    || !tradeModes.has('CLOSE')
  ) {
    return null;
  }

  return {
    parent: tradeHeader,
    before: modeAndOrderTypeRow,
  };
}

/** Marks the trade header holding the panel; the compact order form rules query its width. */
export const TRADE_HEADER_ATTR = 'data-jh-trade-header';

/** Puts the panel in the native trade header, in normal flow, so it scrolls with the form. */
export function placeTradePanel(panel, insertionPoint) {
  const { parent, before } = insertionPoint || {};
  if (!panel || !parent || !before || before.parentElement !== parent) return false;
  if (panel.parentElement !== parent || panel.nextElementSibling !== before) {
    parent.insertBefore(panel, before);
  }
  if (!parent.hasAttribute(TRADE_HEADER_ATTR)) parent.setAttribute(TRADE_HEADER_ATTR, '');
  return true;
}

const FLEX_LAYOUT_SELECTOR = '.flexlayout__layout';
const ORDER_FORM_AREA_SELECTOR = '[style*="grid-area: orderform"]';

/**
 * On Binance's FlexLayout futures page the order form sits outside FlexLayout in a sidebar box whose height is
 * `calc(var(--base-height-of-sidebar-in-flexLayout)*0.6+94px)` capped at 730px; the form scrolls inside it
 * (NVDAUSDT, 2026-12-18). Returns that box, the parent of the `grid-area: orderform` element, so it can be fitted
 * to its content. The grid page has no FlexLayout and places the same element as an item of its page grid, which
 * is left alone.
 *
 * @returns {{ layout: 'grid' } | { layout: 'flex', box: Element | null }}
 */
export function findFlexLayoutOrderFormBox(document) {
  if (!document.querySelector(FLEX_LAYOUT_SELECTOR)) return { layout: 'grid' };
  const areas = document.querySelectorAll(ORDER_FORM_AREA_SELECTOR);
  const box = areas.length === 1 ? areas[0].parentElement : null;
  if (!box || box === document.body || document.defaultView.getComputedStyle(box).display === 'grid') {
    return { layout: 'flex', box: null };
  }
  return { layout: 'flex', box };
}

export function waitForTradeFormMutationState(observationRoot, readState, timeoutMs) {
  const currentState = readState();
  if (currentState) return Promise.resolve(currentState);
  const MutationObserverClass = observationRoot?.ownerDocument?.defaultView?.MutationObserver;
  if (!observationRoot || !MutationObserverClass) return Promise.resolve(null);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      observer.disconnect();
      clearTimeout(timer);
      resolve(value);
    };
    const check = () => {
      const value = readState();
      if (value) finish(value);
    };
    const observer = new MutationObserverClass(check);
    const timer = setTimeout(() => finish(readState()), timeoutMs);
    observer.observe(observationRoot, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['aria-selected', 'class'],
    });
    check();
  });
}

/**
 * Observe live trade controls on paint frames while visible and separate timer
 * tasks while hidden. Chrome pauses paint frames in background tabs; a wall
 * timeout there could expire before the second independent observation.
 */
function waitForStableTradeControl(
  observationRoot,
  readCandidate,
  isSameCandidate,
  timeoutMs,
  requiredStableFrames,
  abortSignal,
  missingSchedulerMessage,
  foregroundObservation = null,
) {
  const document = observationRoot?.ownerDocument || observationRoot;
  const view = document?.defaultView;
  if (
    !view
    || typeof view.requestAnimationFrame !== 'function'
    || typeof view.cancelAnimationFrame !== 'function'
  ) {
    throw new Error(missingSchedulerMessage);
  }
  if (!Number.isInteger(requiredStableFrames) || requiredStableFrames < 1) {
    throw new Error('稳定帧数必须为正整数');
  }
  if (foregroundObservation && (
    !Number.isFinite(foregroundObservation.observationGapMs)
    || foregroundObservation.observationGapMs <= 0
    || !Number.isFinite(foregroundObservation.supplementalTimeoutMs)
    || foregroundObservation.supplementalTimeoutMs <= 0
  )) {
    throw new Error('Invalid foreground observation window');
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    let frameHandle = 0;
    let observationTimer = 0;
    let deadlineTimer = 0;
    let stableFrames = 0;
    let stableCandidate = null;
    let hiddenObservations = 0;
    let lastForegroundObservationAt = view.performance.now();
    let foregroundDeadlineAt = lastForegroundObservationAt + timeoutMs;
    let observationStarved = false;
    let supplementalDeadlineAt = null;
    const maxHiddenObservations = Math.max(requiredStableFrames, Math.ceil(timeoutMs / 100));
    const finish = (value, error = null) => {
      if (settled) return;
      settled = true;
      if (frameHandle) view.cancelAnimationFrame(frameHandle);
      view.clearTimeout(observationTimer);
      view.clearTimeout(deadlineTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      abortSignal?.removeEventListener('abort', onAbort);
      if (error) reject(error);
      else resolve(value);
    };
    const onAbort = () => finish(null, abortSignal.reason);
    const cannotObserve = () => {
      if (settled) return true;
      if (abortSignal?.aborted) {
        onAbort();
        return true;
      }
      if (supplementalDeadlineAt !== null && view.performance.now() >= supplementalDeadlineAt) {
        finish(null);
        return true;
      }
      return false;
    };
    const observeForegroundGap = () => {
      const now = view.performance.now();
      if (now - lastForegroundObservationAt >= foregroundObservation.observationGapMs) {
        observationStarved = true;
      }
      lastForegroundObservationAt = now;
    };
    const scheduleObservation = () => {
      if (supplementalDeadlineAt !== null || document.hidden) {
        observationTimer = view.setTimeout(check, 100);
      } else {
        frameHandle = view.requestAnimationFrame(check);
      }
    };
    const check = () => {
      frameHandle = 0;
      observationTimer = 0;
      if (cannotObserve()) return;
      if (foregroundObservation && supplementalDeadlineAt === null && !document.hidden) {
        observeForegroundGap();
        if (view.performance.now() >= foregroundDeadlineAt) {
          onForegroundDeadline();
          return;
        }
      }
      const candidate = readCandidate();
      // Input events can synchronously stop the task or consume the remaining budget.
      if (cannotObserve()) return;
      if (foregroundObservation && supplementalDeadlineAt === null && !document.hidden
        && view.performance.now() >= foregroundDeadlineAt) {
        onForegroundDeadline();
        return;
      }
      if (candidate) {
        stableFrames = isSameCandidate(candidate, stableCandidate) ? stableFrames + 1 : 1;
        stableCandidate = candidate;
        if (stableFrames >= requiredStableFrames) {
          finish(candidate);
          return;
        }
      } else {
        stableFrames = 0;
        stableCandidate = null;
      }
      if (document.hidden && supplementalDeadlineAt === null) {
        hiddenObservations += 1;
        if (hiddenObservations >= maxHiddenObservations) {
          finish(null);
          return;
        }
      }
      scheduleObservation();
    };
    const onForegroundDeadline = () => {
      if (cannotObserve()) return;
      if (!foregroundObservation) {
        finish(null);
        return;
      }
      observeForegroundGap();
      if (!observationStarved) {
        finish(null);
        return;
      }
      // Anchor to the original deadline, not callback delivery. A stalled event
      // loop must not earn a fresh budget when its overdue timeout finally runs.
      supplementalDeadlineAt = foregroundDeadlineAt + foregroundObservation.supplementalTimeoutMs;
      if (cannotObserve()) return;
      if (frameHandle) view.cancelAnimationFrame(frameHandle);
      frameHandle = 0;
      view.clearTimeout(deadlineTimer);
      deadlineTimer = view.setTimeout(() => finish(null), supplementalDeadlineAt - view.performance.now());
      scheduleObservation();
    };
    const onVisibilityChange = () => {
      // Once granted, the supplement keeps its timer observations and absolute
      // endpoint across visibility changes. Ordinary hidden waits keep their
      // existing observation-count budget because Chrome can throttle timers.
      if (supplementalDeadlineAt !== null || cannotObserve()) return;
      if (frameHandle) view.cancelAnimationFrame(frameHandle);
      view.clearTimeout(observationTimer);
      view.clearTimeout(deadlineTimer);
      frameHandle = 0;
      observationTimer = 0;
      if (!document.hidden) {
        lastForegroundObservationAt = view.performance.now();
        foregroundDeadlineAt = lastForegroundObservationAt + timeoutMs;
        observationStarved = false;
        deadlineTimer = view.setTimeout(onForegroundDeadline, timeoutMs);
      }
      scheduleObservation();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    abortSignal?.addEventListener('abort', onAbort, { once: true });
    if (abortSignal?.aborted) {
      onAbort();
      return;
    }
    if (!document.hidden) deadlineTimer = view.setTimeout(onForegroundDeadline, timeoutMs);
    scheduleObservation();
  });
}

/**
 * MutationObserver cannot observe React restoring an input's value property, so
 * trade submission must read the current live inputs after React has settled.
 */
export function waitForTradeFormFrameState(
  observationRoot,
  readState,
  timeoutMs,
  requiredStableFrames = 2,
  abortSignal = null,
  foregroundObservation = null,
) {
  return waitForStableTradeControl(
    observationRoot,
    readState,
    () => true,
    timeoutMs,
    requiredStableFrames,
    abortSignal,
    '交易表单帧调度器不可用',
    foregroundObservation,
  );
}

/**
 * Binance can mark the requested trade mode active before React replaces the
 * native action buttons. Require one live button identity to remain actionable
 * across independent observations so callers never click the outgoing node.
 */
export function waitForTradeActionButtonFrameState(
  observationRoot,
  findButton,
  isVisibleElement,
  timeoutMs,
  requiredStableFrames = 2,
  abortSignal = null,
) {
  if (typeof findButton !== 'function' || typeof isVisibleElement !== 'function') {
    throw new Error('下单按钮定位器不可用');
  }
  return waitForStableTradeControl(
    observationRoot,
    () => {
      const button = findButton();
      const actionable = Boolean(
        button
        && button.isConnected
        && isVisibleElement(button)
        && !button.disabled
        && button.getAttribute('aria-disabled') !== 'true'
      );
      return actionable ? button : null;
    },
    (button, previousButton) => button === previousButton,
    timeoutMs,
    requiredStableFrames,
    abortSignal,
    '下单按钮帧调度器不可用',
  );
}

export function isTradeModeTab(node, { panelId }) {
  if (!node?.matches?.('[role="tab"]')) return false;
  if (node.closest(`#${panelId}`)) return false;
  if (
    !node.matches('#position-direction [role="tab"], .bn-tabs__buySell [role="tab"], [role="tab"].bn-tab__buySell')
  ) {
    return false;
  }
  return parseTradeModeLabel(node.textContent) !== null;
}

export function isTradeActionButton(node, { panelId }) {
  if (!node?.matches) return false;
  const button = node.matches('button') ? node : node.closest('button');
  if (!button || isOwnPanelButton(button, panelId)) return false;
  return Object.values(BINANCE_PAGE_TEXT.tradeAction)
    .some((labels) => buttonTextMatches(button, labels));
}

export function collectTradeButtonsFromScopes(scopes, mode, {
  panelId,
  isVisibleElement,
}) {
  const modeLabels = mode === 'OPEN'
    ? [BINANCE_PAGE_TEXT.tradeAction.OPEN_LONG, BINANCE_PAGE_TEXT.tradeAction.OPEN_SHORT]
    : [BINANCE_PAGE_TEXT.tradeAction.CLOSE_LONG, BINANCE_PAGE_TEXT.tradeAction.CLOSE_SHORT];
  const buttons = [];
  const seen = new Set();
  const collectFrom = (scope) => {
    if (!scope) return;
    for (const candidate of scope.querySelectorAll('button')) {
      if (seen.has(candidate) || isOwnPanelButton(candidate, panelId) || !isVisibleElement(candidate)) continue;
      seen.add(candidate);
      if (modeLabels.some((labels) => buttonTextMatches(candidate, labels))) buttons.push(candidate);
    }
  };

  for (const scope of scopes) collectFrom(scope);
  return buttons;
}

export function parseLeverageButtonText(text) {
  const match = String(text || '').trim().match(/^(\d{1,3})\s*[xX]$/);
  if (!match) return null;
  const leverage = Number(match[1]);
  return leverage >= 1 && leverage <= 125 ? leverage : null;
}

export function findCurrentLeverageButtonFromScopes(scopes, {
  panelId,
  isVisibleElement,
}) {
  const buttons = [];
  const seen = new Set();
  for (const scope of scopes) {
    if (!scope) continue;
    for (const button of scope.querySelectorAll('button')) {
      if (
        seen.has(button)
        || isOwnPanelButton(button, panelId)
        || !isVisibleElement(button)
      ) {
        continue;
      }
      seen.add(button);
      if (parseLeverageButtonText(button.textContent) != null) buttons.push(button);
    }
  }
  return buttons.length === 1 ? buttons[0] : null;
}
