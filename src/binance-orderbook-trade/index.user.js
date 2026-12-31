// ==UserScript==
// @name         【自写】Binance 订单簿单击下单
// @namespace    binance.orderbook.trade
// @icon         data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2064%2064%22%3E%3Crect%20width%3D%2264%22%20height%3D%2264%22%20rx%3D%2214%22%20fill%3D%22%23f0b90b%22%2F%3E%3Ctext%20x%3D%2232%22%20y%3D%2249%22%20text-anchor%3D%22middle%22%20font-family%3D%22Arial%2C%20sans-serif%22%20font-size%3D%2242%22%20font-weight%3D%22800%22%20fill%3D%22%23111827%22%3EJ%3C%2Ftext%3E%3C%2Fsvg%3E
// @icon64       data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2064%2064%22%3E%3Crect%20width%3D%2264%22%20height%3D%2264%22%20rx%3D%2214%22%20fill%3D%22%23f0b90b%22%2F%3E%3Ctext%20x%3D%2232%22%20y%3D%2249%22%20text-anchor%3D%22middle%22%20font-family%3D%22Arial%2C%20sans-serif%22%20font-size%3D%2242%22%20font-weight%3D%22800%22%20fill%3D%22%23111827%22%3EJ%3C%2Ftext%3E%3C%2Fsvg%3E
// @version      2.7.336
// @author       jackhai9
// @description  单击订单簿价格，按当前开仓/平仓 tab 自动填数量并执行下单，内置数量倍率面板
// @match        https://www.binance.com/*/futures/*
// @match        https://www.binance.com/futures/*
// @exclude      https://www.binance.com/*/my/wallet/futures/*
// @exclude      https://www.binance.com/my/wallet/futures/*
// @updateURL    https://raw.githubusercontent.com/jackhai9/userscripts/main/scripts/binance-orderbook-trade.user.js
// @downloadURL  https://raw.githubusercontent.com/jackhai9/userscripts/main/scripts/binance-orderbook-trade.user.js
// @run-at       document-start
// @sandbox      raw
// @grant        none
// ==/UserScript==

import {
  hasCurrentSymbolOpenOrdersEvidence,
  isFilteredCurrentSymbolOpenOrdersEmpty,
  isCurrentSymbolOpenOrdersFilterReady,
  isCurrentSymbolOpenOrdersClearCandidate,
  isCurrentSymbolOpenOrdersDefinitivelyClear,
  isOpenOrderRowCurrentSymbol,
  isOpenOrdersScopeConfirmedForSymbolText,
  isOpenOrdersTabText,
  isOpenOrdersScopeLimitedToSymbolText,
  normalizeText,
  parseOpenOrdersTabCount,
  readVisibleOpenOrderSymbolsText,
  resolveCancelSymbolButtonPresentation,
  shouldContinueOpenOrdersClearObservation,
  updateOpenOrdersClearStability,
} from './core/cancel-orders.js';
import {
  BINANCE_PAGE_TEXT,
  hasBinanceCurrentSymbolOpenOrdersEmptyText,
  includesBinancePageText,
  includesCompactBinancePageText,
  isBinanceCancelAllText,
  matchesBinancePageText,
} from './contracts/binance-page-text.js';
import {
  DEPENDENCY_ALERT,
  PANEL_COPY,
  TRANSFER_DIALOG_COPY,
  formatDependencyAlertTooltip,
  formatPrecisionRefreshTooltip,
  formatUsdtRebalanceAllocatedStatus,
  formatUsdtRebalanceTooltip,
} from './contracts/panel-copy.js';
import {
  combineLocalizedText,
  formatLocalizedText,
  isLocalizedText,
  localizedText,
  resolveUiLocaleFromPathname,
} from '../shared/ui-locale.js';
import {
  resolveCloseDisplayQuantities,
  resolveConfirmedCloseDirection,
  shouldDisableCloseControl,
} from './core/close-action.js';
import {
  observeAutoOpenLeveragePositionState,
  resolveSymbolPositionSideStatus,
  resolveSymbolPositionStatus,
} from './core/auto-open-leverage.js';
import { readAutomaticRebalanceEpisode, observeAutomaticRebalanceActivity, assertCompleteOpenOrders } from './core/automatic-usdt-rebalance.js';
import {
  applyUsdtTransferToBalances,
  areUsdtBalancesEqual,
  buildUsdtRebalancePlan,
  formatUsdtRebalanceRatio,
  parseUsdtWalletBalances,
  resolveAllFuturesPositionStatus,
  withFuturesTransferableBalance,
} from './core/usdt-rebalance.js';
import {
  TRANSFER_MIN_SOURCE_USDT,
  TRANSFER_PREFILL_SPLITS,
  USDT_REBALANCE_TARGET_PERCENTS,
} from './config.js';
import {
  addDecimalStrings,
  ceilQtyByNotional,
  compareDecimalStrings,
  maxDecimalString,
  multiplyDecimalByInt,
  multiplyDecimalByRatio,
  normalizeDecimalString,
  subtractDecimalStrings,
  isDecimalAtLeast,
  isPositiveDecimalString,
} from './core/decimal.js';
import {
  formatOrderbookPrecisionShortcutLabel,
  getOrderbookPrecisionShortcutOptions,
  recommendOrderbookPrecision,
  recommendOrderbookPrecisionWithExpandingWindow,
} from './core/precision.js';
import { allocateLadderQuantities } from './core/quantity.js';
import {
  fitLadderPlanForMinimumQty,
  getLadderActionSpec as getLadderActionSpecData,
  getUnavailableLadderQuantityMessage,
} from './core/ladder-plan.js';
import { keepInteractionFeedbackVisible } from './core/interaction-feedback.js';
import { capCloseLadderBaseQty, runCloseLadderWithPositionRecovery } from './core/close-ladder-recovery.js';
import {
  CONTINUOUS_LADDER_AUTO_CLEANUP_THRESHOLD,
  CONTINUOUS_LADDER_RECOVERY_COOLDOWN_MS,
  OpenOrdersPayloadContractError,
  countCurrentSymbolBasicOrders,
  createContinuousLadderProgress,
  formatActiveContinuousLadderProgress,
  formatContinuousLadderProgress,
  formatContinuousLadderPositionClosedProgress,
  formatContinuousLadderWaitProgress,
  recordContinuousLadderRound,
  resolveContinuousLadderRecovery,
  waitForContinuousLadderNextRound,
} from './core/continuous-ladder.js';
import {
  createLadderProgress,
  formatCompletedLadderProgress,
  formatFailedLadderProgress,
  formatInterruptedLadderProgress,
  formatPositionClosedLadderProgress,
  formatStoppedLadderProgress,
  getLadderReferenceMakerPrice,
  releaseLadderMakers,
  recordLadderAcknowledgedMaker,
  recordLadderCancelledOrder,
  recordLadderSubmittedOrder,
  setLadderPlannedOrders,
  snapshotLadderProgress,
} from './core/ladder-progress.js';
import {
  throwIfAborted,
  waitForPromiseOrAbort,
} from '../shared/abort.js';
import { formatStatusBaseAsset } from './core/status-symbol.js';
import {
  createNativeCancelReceipts,
  isOrderEndEvidence,
  isTerminalOrderFrame,
  sameNativeOrder,
} from './core/capacity-cancel-receipts.js';
import {
  LADDER_TAKER_PERCENTS,
  DEFAULT_LADDER_TAKER_PERCENTS,
  TAKER_SAMPLE_HORIZONS_SECONDS,
  allocateLadderTakerOrders,
  createTakerCarry,
  returnUnspentTakerOrders,
  validateMarketOrderQty,
  isConfirmedTakerRejection,
  raiseQtyToMarketNotional,
  isMarkPriceNearBook,
  matchPlaceOrderRequest,
  createTakerStats,
  recordTakerSubmitted,
  applyTakerOrderUpdate,
  recordTakerSample,
  formatTakerStatsLines,
} from './core/ladder-taker.js';
import {
  BINANCE_ALGO_ORDER_BAPI_PATH,
  isConditionalOrderAccepted,
  matchConditionalOrderRequest,
} from './core/conditional-order.js';
import {
  ORDER_ACTION_SIDES,
  matchMarketClickRequest,
  resolveMarketClickQty,
} from './core/market-click.js';
import { selectFarthestOpenOrders } from './core/open-order-capacity.js';
import {
  evaluateOrderSubmitAcknowledgement,
  formatBinancePlaceOrderResponseDiagnostic,
  getBinanceApiErrorCode,
  isBinanceMaxOpenOrdersErrorCode,
  isBinancePlaceOrderSuccessPayload,
  isBinancePostOnlyMakerRejectCode,
  isOpenLadderOpenOrdersCapacityFeedback,
  isPostOnlyMakerRejectionFeedback,
  isReduceOnlyOpenOrdersConflictFeedback,
  readConfirmedOrderRejection,
  readConfirmedReduceOnlyRejection,
  resolveBinanceRateLimitCooldownMs,
  resolveBinanceSubmitResponseRecovery,
  summarizeBinancePlaceOrderPayload,
} from './core/order-feedback.js';
import {
  isFuturesTradingPathname,
  parseFuturesTradingSymbolFromPathname,
} from '../shared/binance-futures-route.js';
import {
  ensureSpaRouteChangePatched,
  installSpaRouteChangeListener,
} from '../shared/spa-route-change.js';
import {
  createAccountOrdersMutationSignal,
  findAccountOrdersTabByIdentity as findAccountOrdersTabByIdentityDom,
  findAccountPositionTab as findAccountPositionTabDom,
  findOpenOrdersBasicSubTab as findOpenOrdersBasicSubTabDom,
  findOpenOrdersConditionalSubTab as findOpenOrdersConditionalSubTabDom,
  findOpenOrdersSubTabByIdentity as findOpenOrdersSubTabByIdentityDom,
  findOpenOrdersTab as findOpenOrdersTabDom,
  findSelectedAccountOrdersTab as findSelectedAccountOrdersTabDom,
  findSelectedOpenOrdersSubTab as findSelectedOpenOrdersSubTabDom,
  getAccountOrdersTabIdentity as getAccountOrdersTabIdentityDom,
  getAccountOrdersTabGroup as getAccountOrdersTabGroupDom,
  getActiveOpenOrdersScope as getActiveOpenOrdersScopeDom,
  describeMissingOpenOrdersScope as describeMissingOpenOrdersScopeDom,
  getAccountOrdersObservationRoots as getAccountOrdersObservationRootsDom,
  getOpenOrdersFilterSearchRoots,
  getOpenOrdersSubTabIdentity as getOpenOrdersSubTabIdentityDom,
  parseAccountPositionTabCount,
  waitForAccountOrdersMutationState,
} from './dom/account-orders.js';
import {
  OrderbookPrecisionDomError,
  findNativeOrderbookPrecisionOverlay,
  isNativeOrderbookPrecisionMenuOpen,
} from './dom/orderbook-precision.js';
import {
  collectTradeButtonsFromScopes,
  createBoundedInputWriter,
  createTradeInputResolver,
  createTradeInputStateReader,
  findActiveTradeInputs as findActiveTradeInputsDom,
  findTradeFormRoot,
  findTradePanelInsertionPoint,
  findCurrentLeverageButtonFromScopes,
  findFlexLayoutOrderFormBox,
  isPanelMutation,
  isScriptOwnedTradeInputRecoveryState,
  isTradeActionButton as isTradeActionButtonDom,
  isTradeModeTab as isTradeModeTabDom,
  mutationTouchesCloseQuantity,
  parseTradeModeLabel,
  parseLeverageButtonText,
  placeTradePanel,
  readTradeAvailableBalance,
  waitForTradeActionButtonFrameState,
  waitForTradeFormFrameState,
  waitForTradeFormMutationState,
} from './dom/trade-form.js';
import { LADDER_HEADER_ATTR, buildCompactOrderFormCss } from './dom/compact-order-form.js';
import {
  ORDER_TYPE_MENU_OPTION,
  ORDER_TYPE_SLOT_ATTR,
  ORDER_TYPE_CONDITIONAL_BUTTON_ATTR,
  buildOrderTypeTabsCss,
  findOrderTypeMenu as findOrderTypeMenuDom,
  findOrderTypeMenuOption as findOrderTypeMenuOptionDom,
  findOrderTypeMenuSlot as findOrderTypeMenuSlotDom,
  findOrderTypeTab as findOrderTypeTabDom,
  findOrderTypeTabList as findOrderTypeTabListDom,
  hoverOrderTypeMenuSlot as hoverOrderTypeMenuSlotDom,
  markOrderTypeMenu as markOrderTypeMenuDom,
  orderTypeSlotHoldsConditional,
  syncOrderTypeTabs as syncOrderTypeTabsDom,
} from './dom/order-type-tabs.js';
import {
  findConditionalFormSelects,
  findConditionalSelectOption,
  findConditionalSelectTrigger,
  isConditionalTakeProfitStopLossChecked,
  readConditionalSelectValue,
  readTradeFormOptionStates,
} from './dom/conditional-form.js';
import {
  planBufferedMakerPrices,
  repriceRemainingLadderOrders,
} from './core/orderbook.js';
import {
  isModeSymbolOptionStorageKey,
  isSymbolScopedSideStorageKey,
  loadModeSymbolPrecisionNumberOption,
  loadSymbolSide,
  migrateModeSymbolPrecisionNumberOption,
  modeSymbolPrecisionOptionStorageKey,
  readSymbolOptions,
  removeSymbolOptions,
  saveModeSymbolPrecisionNumberOption,
  saveSymbolSide,
} from './core/panel-options.js';
import {
  CHART_ORDERS_RECOVERY_STORAGE_KEY,
  parseChartOrdersRecoveryRecord,
} from './core/chart-orders-recovery.js';
import {
  coalesceChartOrderVisibilitySaves,
  createTradingViewContinuousSaveController,
  createTradingViewRemovalSaveController,
} from './core/chart-save-coalescer.js';
import { findBinanceTradingViewTarget } from '../shared/tradingview-target.js';
import { setElementText } from '../shared/dom-text.js';
import { BINANCE_THEME } from '../shared/binance-theme.js';
import { registerChartMutationOwner } from '../shared/chart-mutation-owners.js';
import {
  afterTradingViewMarkerSaves,
} from '../shared/chart-marker-save-controller.js';
import { installBinanceNativeDepthSource } from './core/binance-native-depth-source.js';
import { createDepthProfileSession } from './core/depth-profile-session.js';
import {
  clearDepthProfile,
  ensureDepthProfileView,
  findDepthProfileHost,
  getTradingViewDepthProfileGeometry,
  removeDepthProfileView,
  renderDepthProfile,
  setDepthProfileGeometry,
  setDepthProfileViewState,
} from './dom/depth-profile.js';
import { resolveCancelDialogDecision } from './core/cancel-dialog-decision.js';
import {
  classifyBinanceCancelAllDialogAction,
  classifyBinanceCancelAllDialogKeyboardAction,
  createDialogMutationSignal,
  findBinanceCancelAllDialog,
  readCancelDialogDiagnostics,
  waitForDialogMutationState,
} from './dom/cancel-all-dialog.js';
import {
  findOpenOrderRowElements,
  getOpenOrderRowKey,
  NativeOrderRowShapeError,
  readNativeOrderIdentity as readNativeOrderIdentityDom,
  readNativeReplacementOrder as readNativeReplacementOrderDom,
  getOpenOrderRowCells,
  readOpenOrdersScopeText as readOpenOrdersScopeTextDom,
} from './dom/open-order-rows.js';
import { describeMissingOpenOrderListOwner, readNativeOpenOrderWindow } from './dom/open-orders-pagination.js';
import { buildExchangeRulesIndex } from './core/exchange-rules-table.js';
import { readVisibleOrderFeedbackEntries as readVisibleOrderFeedbackEntriesDom } from './dom/order-feedback-scan.js';
import {
  assertSameBinanceChartOrdersTarget,
  findActiveBinanceChartOrdersPopover,
  findBinanceChartOrdersTarget as findBinanceChartOrdersTargetDom,
  getBinanceChartOrdersTarget as getBinanceChartOrdersTargetDom,
} from './dom/chart-orders.js';
import { buildLegendChartUrl, removeLegendLink, syncLegendLink } from './dom/legend-link.js';
import { createPanelPlacementObserver } from './dom/panel-placement-observer.js';
import { installChartWriteFilter } from './chart-storage/install.js';
import { installOrderSoundScope } from './order-sound/install.js';
import {
  CONDITIONAL_CANCEL_PATH,
  classifyConditionalRow,
  createConditionalCancelGuard,
  formatOptionCancelStatus,
  isConditionalCancelConfirmed,
  readCancellableConditionalOrders,
} from './core/conditional-cancel.js';
import { installBinanceI18nUsageBlock } from './i18n-usage/install.js';
import { createTransferDialogAssistant } from './transfer-dialog/assistant.js';
import { readBinanceCsrfToken, readBinanceSessionCookie } from './core/binance-csrf-token.js';
import {
  SIGNED_OUT_RELOAD_STORAGE_KEY,
  decideSignedOutRecovery,
  parseSignedOutReloadRecord,
} from './core/signed-out-recovery.js';
import { isSignedInRender, isSignedOutRender } from './dom/signed-out-render.js';
import { findTransferIcons, TRANSFER_BUTTON_SELECTOR } from './dom/transfer-dialog.js';
import {
  ensureOrderbookOrderDotStyle,
  markConditionalTriggerRows,
  OrderbookPriceCellError,
  readConditionalTriggerPrices,
} from './dom/orderbook-order-dots.js';

let activeCancelReceipts = null;
/** Set by the trading runtime: market-order evidence and taker statistics read the same trusted frames. */
let observeTakerOrderUpdate = null;
/**
 * Fills, expiries and cancellations are terminal, so such a frame seen before a cancellation batch
 * still proves that the order left the book.
 */
const recentTerminalOrders = [];
const RECENT_TERMINAL_ORDER_LIMIT = 200;
function observeAccountOrderUpdate(order) {
  if (isTerminalOrderFrame(order)) {
    recentTerminalOrders.push(order);
    if (recentTerminalOrders.length > RECENT_TERMINAL_ORDER_LIMIT) recentTerminalOrders.shift();
  }
  activeCancelReceipts?.observeOrderUpdate(order);
  observeTakerOrderUpdate?.(order);
}
/** Mismatches of hooks into Binance/TradingView internals; shown until the page reloads. */
const dependencyBreaks = [];
let renderDependencyAlert = null;
function reportDependencyBreak(area) {
  return ({ reason, detail }) => {
    const entry = Object.freeze({ area, reason, detail });
    dependencyBreaks.push(entry);
    // Binance mutes console.log/warn/info; errors stay visible in DevTools.
    console.error('[订单簿下单] Binance dependency check failed', entry);
    renderDependencyAlert?.();
  };
}
installBinanceI18nUsageBlock({ onContractBreak: reportDependencyBreak('i18n-usage') });
installChartWriteFilter({
  onOrderLineContractBreak: reportDependencyBreak('chart-save'),
  onWriteFilterContractBreak: reportDependencyBreak('chart-write'),
});
const hasCancellationAccountStream = installOrderSoundScope(
  observeAccountOrderUpdate,
  { onContractBreak: reportDependencyBreak('trade-sound') },
);

(function initializeOrderbookTrade() {
  'use strict';

  // Page-world injection may precede HTML creation; storage capture must still start immediately.
  if (!document.documentElement) {
    const rootObserver = new MutationObserver(() => {
      if (!document.documentElement) return;
      rootObserver.disconnect();
      initializeOrderbookTrade();
    });
    rootObserver.observe(document, { childList: true });
    return;
  }

  function isFuturesTradingPage() {
    return isFuturesTradingPathname(location.pathname);
  }

  if (!isFuturesTradingPage()) {
    // Defer trading initialization while retaining SPA entry from the futures landing pages.
    const stopWaitingForTradingRoute = installSpaRouteChangeListener(window, () => {
      if (!isFuturesTradingPage()) return;
      stopWaitingForTradingRoute();
      initializeOrderbookTrade();
    });
    return;
  }

  const nativeDepthSource = installBinanceNativeDepthSource(window);

  const CFG = {
    // true=只填数量；false=填数量并自动点“开多/开空/平多/平空”
    SAFE_MODE: false,
    // Only suppress duplicate dispatch from the same physical click, not deliberate fast clicks.
    COOLDOWN_MS: 150,
    DEBUG: false,
  };
  const LOCAL_QTY_MULTIPLIER_PREFIX = 'jh_binance_qty_multiplier_v2';
  const LOCAL_CLOSE_SIDE_KEY = 'jh_binance_close_side';
  const LOCAL_OPEN_SIDE_KEY = 'jh_binance_open_side';
  const LOCAL_LADDER_OPEN_PERCENT_KEY = 'jh_binance_ladder_open_percent';
  const LOCAL_LADDER_CLOSE_PERCENT_KEY = 'jh_binance_ladder_close_percent';
  const LOCAL_LADDER_OPEN_LEVELS_KEY = 'jh_binance_ladder_open_levels';
  const LOCAL_LADDER_CLOSE_LEVELS_KEY = 'jh_binance_ladder_close_levels';
  const LOCAL_LADDER_OPEN_STEP_KEY = 'jh_binance_ladder_open_step';
  const LOCAL_LADDER_CLOSE_STEP_KEY = 'jh_binance_ladder_close_step';
  const LOCAL_LADDER_OPEN_TAKER_KEY = 'jh_binance_ladder_open_taker';
  const LOCAL_LADDER_CLOSE_TAKER_KEY = 'jh_binance_ladder_close_taker';
  const LOCAL_ORDERBOOK_PRECISION_SAMPLES_PREFIX = 'jh_binance_orderbook_precision_samples_v3';
  const BINANCE_PERSIST_KEY = 'persist:futures-trade-ui';
  const BINANCE_POST_ONLY_ORDER_TYPE = 'POST_ONLY';
  const BINANCE_CONDITIONAL_ORDER_TYPE = 'CONDITIONAL';
  const BINANCE_POST_ONLY_TIME_IN_FORCE = 'GTC';
  const PANEL_ID = 'jh-binance-close-qty-multiplier-panel';
  const INPUT_ID = 'jh-binance-close-qty-multiplier-input';
  const DEC_ID = 'jh-binance-close-qty-multiplier-dec';
  const INC_ID = 'jh-binance-close-qty-multiplier-inc';
  const RESET_ID = 'jh-binance-close-qty-multiplier-reset';
  const SIDE_LONG_ID = 'jh-binance-close-side-long';
  const SIDE_SHORT_ID = 'jh-binance-close-side-short';
  const LADDER_BODY_ID = 'jh-binance-ladder-body';
  const LADDER_TITLE_ID = 'jh-binance-ladder-title';
  const LADDER_TAKER_OPTIONS_ID = 'jh-binance-ladder-taker-options';
  const LADDER_STATUS_ID = 'jh-binance-ladder-status';
  const LADDER_STATUS_ROW_ID = 'jh-binance-ladder-status-row';
  const AUTOMATIC_USDT_REBALANCE_STATUS_ID = 'jh-binance-auto-rebalance-status';
  const DEPENDENCY_ALERT_ID = 'jh-binance-dependency-alert';
  const TRANSFER_WARNING_ID = 'jh-binance-transfer-warning';
  const CANCEL_FAILURE_ID = 'jh-binance-cancel-failure';
  const USDT_REBALANCE_ACTION_ID = 'jh-binance-usdt-rebalance-action';
  const MULTIPLIER_PRESS_FEEDBACK_ATTR = 'data-jh-press-feedback';
  const ORDERBOOK_PRECISION_RECOMMENDATION_ID = 'jh-binance-orderbook-precision-recommendation';
  const DEPTH_PROFILE_ENABLED_KEY = 'jh_binance_depth_profile_enabled_v1';
  const DEFAULT_MULTIPLIER = '1';
  const DEFAULT_CLOSE_SIDE = 'LONG';
  const DEFAULT_OPEN_SIDE = 'LONG';
  const DEFAULT_LADDER_OPEN_PERCENT = 2;
  const DEFAULT_LADDER_CLOSE_PERCENT = 0.3;
  const DEFAULT_LADDER_LEVELS = 5;
  const DEFAULT_LADDER_STEP = 7;
  const LADDER_OPEN_PERCENTS = [2, 10, 30, 50, 70];
  const LADDER_CLOSE_PERCENTS = [0.3, 1, 5, 10, 30];
  const LADDER_LEVEL_OPTIONS = [3, 5, 7, 9];
  const LADDER_STEP_MIN = 1;
  const LADDER_STEP_MAX = 7;
  const LADDER_STEP_OPTIONS = [1, 2, 3, 5, 7];
  const MULTIPLIER_STORAGE_KEYS = {
    OPEN: `${LOCAL_QTY_MULTIPLIER_PREFIX}:OPEN`,
    CLOSE: `${LOCAL_QTY_MULTIPLIER_PREFIX}:CLOSE`,
  };
  const LADDER_PERCENT_STORAGE_KEYS = {
    OPEN: LOCAL_LADDER_OPEN_PERCENT_KEY,
    CLOSE: LOCAL_LADDER_CLOSE_PERCENT_KEY,
  };
  const LADDER_LEVELS_STORAGE_KEYS = {
    OPEN: LOCAL_LADDER_OPEN_LEVELS_KEY,
    CLOSE: LOCAL_LADDER_CLOSE_LEVELS_KEY,
  };
  const LADDER_STEP_STORAGE_KEYS = {
    OPEN: LOCAL_LADDER_OPEN_STEP_KEY,
    CLOSE: LOCAL_LADDER_CLOSE_STEP_KEY,
  };
  const LADDER_TAKER_STORAGE_KEYS = {
    OPEN: LOCAL_LADDER_OPEN_TAKER_KEY,
    CLOSE: LOCAL_LADDER_CLOSE_TAKER_KEY,
  };
  const LADDER_MODE_OPTION_STORAGE_KEYS = {
    OPEN: [
      LOCAL_LADDER_OPEN_TAKER_KEY,
      LOCAL_LADDER_OPEN_PERCENT_KEY,
      LOCAL_LADDER_OPEN_LEVELS_KEY,
      LOCAL_LADDER_OPEN_STEP_KEY,
    ],
    CLOSE: [
      LOCAL_LADDER_CLOSE_TAKER_KEY,
      LOCAL_LADDER_CLOSE_PERCENT_KEY,
      LOCAL_LADDER_CLOSE_LEVELS_KEY,
      LOCAL_LADDER_CLOSE_STEP_KEY,
    ],
  };
  const LADDER_OPTION_STORAGE_KEYS = Object.values(LADDER_MODE_OPTION_STORAGE_KEYS).flat();
  /** Marks a contract seen with a position, so its ladder defaults return once after it is flat. */
  const LOCAL_POSITION_SEEN_PREFIX = 'jh_binance_position_seen';
  const LADDER_SUBMIT_START_TIMEOUT_MS = 3500;
  /**
   * Binance's order toasts are not scoped to a contract or an order, so one about another order can appear
   * between the click and its request. A request that starts within this time overrides the toast.
   */
  const LADDER_SUBMIT_FAILURE_FEEDBACK_GRACE_MS = 1000;
  // Binance can take up to 10 seconds to resolve an accepted order request.
  // Once the exact fetch is observed, keep waiting for that response instead of
  // treating the original UI-start deadline as the response deadline too.
  const LADDER_SUBMIT_RESPONSE_TIMEOUT_MS = 12000;
  /** Binance recalculates the openable quantity separately from the order list. */
  const OPENABLE_QTY_RECOVERY_TIMEOUT_MS = 5000;
  const OPENABLE_QTY_RECOVERY_POLL_MS = 100;
  /** An accepted order reaches Binance's order list through the account stream, after its own response. */
  const SUBMITTED_ORDER_LISTING_TIMEOUT_MS = 2000;
  /**
   * A cancellation that loses the race to a fill is rejected about when the FILLED account frame
   * arrives, in either order. Waiting this long for that frame is bounded so an unexplained
   * rejection still stops the task promptly.
   */
  const CANCEL_FILL_EVIDENCE_TIMEOUT_MS = 3000;
  const CLOSE_ORDERS_PREFLIGHT_MAX_PASSES = 3;
  const LADDER_ACTION_FEEDBACK_MIN_MS = 240;
  const CONTINUOUS_CLOSE_POSITION_CHECK_MS = 1000;
  const MULTIPLIER_PRESS_FEEDBACK_MS = 140;
  const LADDER_REPLACE_OPEN_ORDERS_CLEAR_TIMEOUT_MS = 6500;
  const LADDER_REPLACE_ROW_SETTLE_MS = 240;
  const MAX_OPEN_ORDERS_RECOVERY_CANCEL_COUNT = 50;
  const OPEN_ORDERS_LAZY_LOAD_TIMEOUT_MS = 7000;
  const CANCEL_OPEN_ORDERS_CLEAR_SETTLE_MS = 1200;
  const ROW_CANCEL_DIALOG_CLOSE_TIMEOUT_MS = 60000;
  const CANCEL_DIALOG_DISCOVERY_TIMEOUT_MS = 5000;
  const CANCEL_DIALOG_VISIBLE_POLL_MS = 25;
  const AUTO_CONFIRM_CLICK_GUARD_MS = 1000;
  const CANCEL_NO_ORDERS_FEEDBACK_MS = 600;
  const CHART_ORDERS_MENU_TIMEOUT_MS = 1800;
  const CHART_ORDERS_MENU_POLL_MS = 50;
  const CONTINUOUS_CHART_REMOVE_SAVE_QUIET_MS = 120;
  const CONTINUOUS_CHART_REMOVE_SAVE_MAX_WAIT_MS = 400;
  const CONTINUOUS_CHART_SUBMIT_EVENT_WAIT_MS = 250;
  let coalescerToolNameBreakReported = false;
  /** Order lines are no longer matched, so continuous orders save the whole chart again: report it once. */
  function reportCoalescerToolNameBreak(error) {
    if (coalescerToolNameBreakReported) return;
    coalescerToolNameBreakReported = true;
    reportDependencyBreak('chart-save')({ reason: 'coalescer-tool-name', detail: error.message });
  }
  const LADDER_MAKER_BUFFER_LEVELS = 1;
  const LADDER_REPRICE_PAUSE_EVERY_ATTEMPTS = 5;
  const LADDER_REPRICE_PAUSE_MS = 3000;
  const LADDER_REPRICE_DELAY_MS = 180;
  const BINANCE_PLACE_ORDER_BAPI_PATH = '/bapi/futures/v1/private/future/order/place-order';
  const BINANCE_USER_POSITION_BAPI_PATH = '/bapi/futures/v6/private/future/user-data/user-position';
  const BINANCE_WALLET_BALANCE_BAPI_PATH = '/bapi/asset/v2/private/asset-service/wallet/balance?needBalanceDetail=true&quoteAsset=USDT';
  const BINANCE_FUTURES_MAX_WITHDRAW_BAPI_PATH = '/bapi/futures/v1/private/future/user-data/getMaxWithdrawAmount';
  const BINANCE_WALLET_TRANSFER_BAPI_PATH = '/bapi/asset/v1/private/asset-service/wallet/transfer';
  const USDT_REBALANCE_FLAT_STABLE_MS = 2000;
  /** Retry delay after the qualification check's position request times out; matches the retry copy. */
  const USDT_REBALANCE_TIMEOUT_RETRY_MS = 3000;
  /** Request timeout of every rebalance read and of the transfer itself, which all run under the account lock. */
  const USDT_REBALANCE_REQUEST_TIMEOUT_MS = 5000;
  /** How long balances may take to show a confirmed transfer; a confirmation window, not a request timeout. */
  const USDT_REBALANCE_BALANCE_CONFIRM_MS = 5000;
  /**
   * Request timeout of the account reads that trading depends on: position checks (close confirmation,
   * reduce-only recovery, the leverage check) and conditional trigger prices. On 2026-12-20 Binance's own
   * reads took 12 to 15 s on a slow network and the former 5 s let them fail in series; a position read
   * failing inside reduce-only recovery ends the round. Rebalance reads keep 5 s: they hold the account lock
   * that every trading click needs, and a slow read must not carry a rebalance on to a transfer.
   */
  const ACCOUNT_READ_TIMEOUT_MS = 15_000;
  const USDT_REBALANCE_BALANCE_POLL_MS = 1000;
  const POSITION_CHECK_RETRY_MS = 3000;
  const AUTOMATIC_USDT_REBALANCE_EPISODE_PREFIX = 'userscripts:automatic-usdt-rebalance:v2:';
  const TRANSFER_BATCH_PREFIX = 'userscripts:transfer-batch:v1:';
  // The exact record of the only episode state that new account activity never changes.
  const UNREARMABLE_AUTOMATIC_USDT_REBALANCE_EPISODE = JSON.stringify({ version: 1, status: 'active' });
  // An invalid allocation stops the script at load instead of at the first transfer.
  const USDT_REBALANCE_RATIO = formatUsdtRebalanceRatio(USDT_REBALANCE_TARGET_PERCENTS);
  const USDT_REBALANCE_COPY = Object.freeze({
    allocated: formatUsdtRebalanceAllocatedStatus(USDT_REBALANCE_RATIO),
    tooltip: formatUsdtRebalanceTooltip(USDT_REBALANCE_RATIO),
  });
  const LADDER_OPEN_QTY_READY_TIMEOUT_MS = 1200;
  const TRADE_INPUT_SYNC_TIMEOUT_MS = 350;
  // A clicked limit price has no ladder-style maker-price recheck after a long background stall.
  const SINGLE_ORDER_DRAFT_MAX_AGE_MS = 15000;
  const TRADE_INPUT_SYNC_STABLE_FRAMES = 2;
  const LADDER_INPUT_SETTLE_TIMEOUT_MS = 1200;
  const LADDER_INPUT_SETTLE_STABLE_MS = 180;
  const LADDER_INPUT_SETTLE_MAX_WRITES = 5;
  const ORDERBOOK_PRECISION_READY_POLL_MS = 100;
  const ORDERBOOK_PRECISION_READY_TIMEOUT_MS = 5000;
  const ORDERBOOK_PRECISION_OPTION_WAIT_MS = 1200;
  const ORDERBOOK_PRECISION_INITIAL_TRADE_LIMIT = 10;
  const ORDERBOOK_PRECISION_TRADE_EXPANSION_STEP = 10;
  const ORDERBOOK_PRECISION_MIN_EFFECTIVE_MOVES = 5;
  const ORDERBOOK_PRECISION_SHORTCUT_LIMIT = 4;
  const ORDERBOOK_PRECISION_REFRESH_FEEDBACK_MS = 900;
  const ORDERBOOK_PRECISION_CANDIDATE_OPTIONS = [
    '0.00000001',
    '0.0000001',
    '0.000001',
    '0.00001',
    '0.0001',
    '0.001',
    '0.01',
    '0.1',
    '1',
    '10',
    '100',
    '1000',
  ];
  const DEFAULT_OPEN_LEVERAGE = 2;
  const BNC_HEADERS_READY_TIMEOUT_MS = 5000;
  /** A ladder changes the count once per order; one read follows the burst. */
  const CONDITIONAL_TRIGGER_DEBOUNCE_MS = 500;
  /**
   * A read that got no answer in time is repeated after these delays, then every last one until it succeeds.
   * The first account reads of a page load regularly timed out at 5 s while Binance's own load still held
   * the network (both Macs, 2026-12-18 to 2026-12-20; NVDAUSDT lost its conditional dots that way), and
   * waiting for the next Open Orders count change could leave the dots missing for good.
   */
  const CONDITIONAL_TRIGGER_RETRY_DELAYS_MS = Object.freeze([10_000, 20_000, 40_000, 60_000]);
  const AUTO_OPEN_LEVERAGE_DEDUPE_MS = 1200;
  const DOM_LOOKUP_CACHE_MS = 250;
  const INPUT_BORDER_COLOR = 'var(--color-InputLine)';
  const INPUT_ERROR_COLOR = 'var(--color-Error)';
  const INPUT_FOCUS_COLOR = 'var(--color-PrimaryYellow)';
  const INPUT_DEFAULT_BG = 'transparent';
  const PRIMARY_EMPHASIS_COLOR = BINANCE_THEME.text;
  const PRIMARY_EMPHASIS_FONT_WEIGHT = '500';
  const CONTROL_BORDER_COLOR = BINANCE_THEME.controlLine;
  const PANEL_DIVIDER_COLOR = BINANCE_THEME.line;
  const CONTROL_BACKGROUND_COLOR = BINANCE_THEME.surface;
  const CONTROL_TEXT_COLOR = BINANCE_THEME.textMuted;
  const CONTROL_FONT_WEIGHT = '500';
  const MUTED_TEXT_COLOR = BINANCE_THEME.textMuted;
  const NEUTRAL_CONTROL_STYLE = `border-color:${CONTROL_BORDER_COLOR};background:${CONTROL_BACKGROUND_COLOR};color:${CONTROL_TEXT_COLOR};font-weight:${CONTROL_FONT_WEIGHT};cursor:pointer;opacity:1;`;
  const DISABLED_CONTROL_BORDER = CONTROL_BORDER_COLOR;
  const DISABLED_CONTROL_BG = BINANCE_THEME.disabledSurface;
  const DISABLED_CONTROL_TEXT = BINANCE_THEME.disabledText;
  const DISABLED_CONTROL_OPACITY = '0.65';
  /**
   * Label column shared by the ladder option rows and the precision row so their buttons align.
   * English needs room for "Precision" (55.5px in BinancePlex at 13px; the former 52px let it touch the first button).
   */
  const OPTION_LABEL_COLUMN_WIDTH = Object.freeze({ 'zh-CN': 36, en: 60 });
  const LADDER_CONTROL_BUTTON_HEIGHT = 32;
  const LADDER_CONTROL_BUTTON_FONT_SIZE = 14;
  const TRADE_UI_STATE_TIMEOUT_MS = 1000;
  const ORDER_TYPE_MENU_TIMEOUT_MS = 10000;
  const ORDER_TYPE_MENU_POLL_MS = 50;
  const ORDER_TYPE_TABS_RECHECK_MS = 3000;
  const ORDER_TYPE_COPY = Object.freeze({
    conditional: localizedText('条件委托', 'Conditional'),
    postOnly: localizedText('只做 Maker', 'Post Only'),
    conditionalFailed: localizedText('未能切换到条件委托', 'Could not switch to Conditional'),
    postOnlyFailed: localizedText('未能切换到只做 Maker', 'Could not switch to Post Only'),
  });
  const reportedOrderTypeMenuBreaks = new Set();
  let orderTypeTabList = null;
  let orderTypeTabsObserver = null;
  let orderTypeMenuDecoration = null;
  let orderTypeTabsRecheckTimer = 0;
  const TRADE_ACTION_BUTTON_READY_TIMEOUT_SECONDS = 3;
  const TRADE_ACTION_BUTTON_READY_TIMEOUT_MS = TRADE_ACTION_BUTTON_READY_TIMEOUT_SECONDS * 1000;
  const ROUTE_WATCHDOG_MS = 5000;
  /** Native forms mount within seconds; longer waits mean the page cannot host the panel. */
  const PANEL_PLACEMENT_WAIT_LIMIT_MS = 15000;

  let lastTs = 0;
  let isEditingMultiplier = false;
  let multiplierEditContext = null;
  let renderPanelQueued = false;
  let renderPanelFollowUpTimer = 0;
  let tradeUiMutationObserver = null;
  let tradeUiMutationTimeout = 0;
  let tradeUiMutationDebounceTimer = 0;
  let tradeModeTabObserver = null;
  let tradeModeTabObserverRoot = null;
  let accountPositionObserver = null;
  let accountPositionObserverRoot = null;
  let lastObservedAccountPositionCount = null;
  let lastObservedAccountOpenOrdersCount = null;
  let lastObservedAccountPositionState = null;
  let lastConfirmedCloseState = null;  // 第三层：已确认的稳定缓存（仅 CLOSE 模式下写入）
  let lastDisplayCloseState = null;   // 第二层：仅供脚本面板展示的缓存态
  let closeGuard = null;              // 切 tab 快照门控（OPEN→CLOSE 时创建，500ms 后过期）
  let autoOpenLeverageTask = null;
  let pendingAutoOpenLeverageReset = null;
  let autoOpenLeveragePositionCheckTask = null;
  let pendingAutoOpenLeveragePositionCheck = null;
  let lastAutoOpenLeverage = { symbol: null, at: 0 };
  let tradeButtonCache = { mode: null, expiresAt: 0, buttons: [] };
  let tradeScopeCache = { activeTab: null, expiresAt: 0, scopes: [] };
  let ladderTask = null;
  let continuousLadderTask = null;
  let singleOrderTask = null;
  let singleOrderPresentation = null;
  /** A market click whose outcome stayed unknown: { symbol, clientOrderId, until }; see readMarketClickRefusal. */
  let unresolvedMarketClick = null;
  /** Set when a ladder could not return the form to Post Only; cleared by the user's own order-type choice. */
  let marketFormLeftByLadder = false;
  let ladderAbortController = null;
  let continuousLadderAbortController = null;
  let continuousChartSaveController = null;
  let activeLadderActionType = null;
  let activeContinuousLadderActionType = null;
  let activeContinuousLadderProgress = null;
  let activeContinuousLadderRoundProgress = null;
  let activeLadderPanelContext = null;
  let cancelCurrentSymbolOpenOrdersTask = null;
  /** A cancellation waiting for the running ladder to finish its current order: { symbol, options, resolve, promise }. */
  let pendingLadderCancel = null;
  /** The last cancellation that failed beside a ladder: { symbol, text }. */
  let ladderCancelFailure = null;
  /** Place-order requests of this page that a cancellation may still have to wait for. */
  let recentLadderSubmissions = [];
  /** Stop arrived after the native click and before its request, which can still leave the page. */
  let abandonedLadderSubmission = null;
  let orderbookClicksIgnoredUntil = 0;
  let cancelCurrentSymbolOpenOrdersBlocksLadderActions = false;
  let cancelNoOrdersFeedbackActive = false;
  let cancelNoOrdersFeedbackTimer = 0;
  let chartOrdersRecoveryPendingAtStartup =
    sessionStorage.getItem(CHART_ORDERS_RECOVERY_STORAGE_KEY) !== null;
  let chartOrdersRecoveryTask = null;
  let chartOrdersRecoveryLastError = null;
  let ladderStopRequested = false;
  let activeUiLocale = resolveUiLocaleFromPathname(location.pathname);
  let ladderStatusText = PANEL_COPY.state.idle;
  let ladderStatusTitle = PANEL_COPY.state.idle;
  let automaticUsdtRebalanceStatusText = '';
  let transferResultUnknown = false;
  let automaticUsdtRebalanceStatusTitle = '';
  let usdtRebalanceEligibilityTimer = 0;
  let usdtRebalanceEligibilityEpoch = 0;
  let usdtRebalanceEligibilityTask = null;
  let usdtRebalanceEligible = false;
  let usdtRebalanceTask = null;
  let automaticUsdtRebalanceObservationTask = null;
  let automaticUsdtRebalanceObservationRequested = false;
  /** Exclusive account-lock requests from this tab, queued or held: only rebalances and their review take one. */
  let ownExclusiveAccountOperationRequests = 0;
  let automaticUsdtRebalanceLockController = null;
  let automaticUsdtRebalanceStatusPending = false;
  let ladderPanelBodySignature = '';
  /** Taker fills of the latest ladder task; kept after it ends until the next task starts. */
  let latestTakerStats = null;
  let panelPositionInvalidated = true;
  /** The panel element, kept while React has it out of the page (see `ensurePanel`). */
  let panelElement = null;
  const panelPlacementObserver = createPanelPlacementObserver(document, {
    panelId: PANEL_ID,
    waitLimitMs: PANEL_PLACEMENT_WAIT_LIMIT_MS,
    setTimeout: window.setTimeout.bind(window),
    clearTimeout: window.clearTimeout.bind(window),
    onReady() {
      if (document.hidden || !isFuturesTradingPage()) return;
      panelPositionInvalidated = true;
      scheduleRenderPanel();
    },
  });
  let ladderSubmitCaptureSequence = 0;
  let activeLadderSubmitCapture = null;
  const multiplierPressFeedbackTimers = new WeakMap();
  let orderbookPrecisionSelectionTask = null;
  let precisionPreferenceContext = null;
  /** Contracts whose restore is waiting, with each tab's options as they were when the position was gone. */
  const ladderDefaultsPending = new Map();
  let pendingNativePrecisionChoice = null;
  let orderbookPrecisionOptionsLoadRequestedSymbol = null;
  let orderbookPrecisionOptionsLoadAttemptedSymbol = null;
  let orderbookPrecisionObserver = null;
  let orderbookPrecisionObserverRoot = null;
  let lastObservedOrderbookPrecision = null;
  let orderbookPrecisionRefreshFeedback = { symbol: null, state: 'idle' };
  let orderbookPrecisionRefreshFeedbackTimer = null;
  let orderbookPrecisionState = {
    symbol: null,
    samples: [],
    recommendation: null,
    current: null,
    nativeOptions: [],
    nativeOptionsStatus: null,
    status: PANEL_COPY.status.precisionInsufficient,
  };
  let depthProfileEnabled = localStorage.getItem(DEPTH_PROFILE_ENABLED_KEY) !== '0';
  let depthProfileSession = null;
  let depthProfileView = null;
  let depthProfileFrame = null;
  let depthProfileData = null;
  let depthProfileStatus = { status: 'connecting', detail: '' };
  let depthProfileFailedSymbol = null;
  let depthProfileObserver = null;
  let depthProfileObserverRoot = null;
  let depthProfileRenderQueued = false;
  let depthProfileSyncQueued = false;
  const controlledNativeButtons = new Set();
  let lastObservedSymbol = getCurrentSymbol();

  const MODE_HINT_ID = 'jh-binance-trade-mode-hint';
  const MULTIPLIER_HINT_ID = 'jh-binance-qty-multiplier-hint';
  const NATIVE_ACTION_DISABLED_ATTR = 'data-jh-native-action-disabled';
  const PREFIX = '[订单簿下单]';

  // A single disabled-state contract covers controlled Binance buttons and every panel button,
  // including future controls that correctly use the native disabled attribute.
  (function injectDisabledControlStyle() {
    const styleId = 'jh-disabled-control-style';
    if (document.getElementById(styleId)) return;
    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = `
      button[${NATIVE_ACTION_DISABLED_ATTR}="true"],
      #${PANEL_ID} button:disabled {
        background: ${DISABLED_CONTROL_BG} !important;
        color: ${DISABLED_CONTROL_TEXT} !important;
        border-color: ${DISABLED_CONTROL_BORDER} !important;
        opacity: ${DISABLED_CONTROL_OPACITY} !important;
        font-weight: ${CONTROL_FONT_WEIGHT} !important;
        cursor: not-allowed !important;
      }
      #${PANEL_ID} button[${MULTIPLIER_PRESS_FEEDBACK_ATTR}="true"] {
        background: ${DISABLED_CONTROL_BG} !important;
        color: ${DISABLED_CONTROL_TEXT} !important;
        border-color: ${DISABLED_CONTROL_BORDER} !important;
        opacity: ${DISABLED_CONTROL_OPACITY} !important;
      }
      button[${NATIVE_ACTION_DISABLED_ATTR}="true"] {
        pointer-events: none !important;
      }
      /* A compositor animation shows activity without layout changes or progress-driven DOM writes. */
      #${PANEL_ID} button[data-jh-action-running="true"] {
        position: relative;
        overflow: hidden;
      }
      #${PANEL_ID} button[data-jh-action-running="true"]::after {
        content: "";
        position: absolute;
        left: 0;
        bottom: 1px;
        width: 35%;
        height: 3px;
        border-radius: 999px;
        background: ${BINANCE_THEME.yellow};
        pointer-events: none;
        animation: jh-action-running 1.25s ease-in-out infinite;
      }
      @keyframes jh-action-running {
        from { transform: translateX(-100%); }
        to { transform: translateX(300%); }
      }
      @media (prefers-reduced-motion: reduce) {
        #${PANEL_ID} button[data-jh-action-running="true"]::after {
          animation: none;
          transform: translateX(93%);
        }
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  })();

  (function injectCompactOrderFormStyle() {
    const styleId = 'jh-compact-order-form-style';
    if (document.getElementById(styleId)) return;
    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = buildCompactOrderFormCss({ panelId: PANEL_ID, takerOptionsId: LADDER_TAKER_OPTIONS_ID });
    (document.head || document.documentElement).appendChild(style);
  })();

  (function injectOrderTypeTabsStyle() {
    const styleId = 'jh-order-type-tabs-style';
    if (document.getElementById(styleId)) return;
    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = buildOrderTypeTabsCss();
    (document.head || document.documentElement).appendChild(style);
  })();

  function emit(level, ...args) {
    if (!CFG.DEBUG && level !== 'ERR') return;
    // Do not switch this back to console.log/warn/info/debug.
    // Binance page code mutes those methods to noop when enableLog is absent,
    // so our own logs would disappear from DevTools again.
    console.error(PREFIX, `[${level}]`, ...args);
  }

  function log(...args) {
    emit('LOG', ...args);
  }

  function warn(...args) {
    emit('WARN', ...args);
  }

  function err(...args) {
    emit('ERR', ...args);
  }

  // Signal overlays defer reconciliation while order automation owns the chart
  // so chart exports and presentation work do not compete with active tasks.
  const unregisterChartMutationOwner = registerChartMutationOwner(window, 'orderbook', () => {
    return [
      ladderTask,
      continuousLadderTask,
      singleOrderTask,
      cancelCurrentSymbolOpenOrdersTask,
      chartOrdersRecoveryTask,
      continuousChartSaveController,
    ].some(value => value !== null);
  });
  window.addEventListener('pagehide', event => {
    if (!event.persisted) unregisterChartMutationOwner();
  });


  function parseJsonSafe(raw) {
    if (!raw || typeof raw !== 'string') return null;
    try {
      return JSON.parse(raw);
    } catch (_e) {
      return null;
    }
  }

  function parsePersistedField(state, key) {
    const value = state?.[key];
    if (typeof value === 'string') return parseJsonSafe(value) || {};
    return value && typeof value === 'object' ? value : {};
  }

  function readPersistedBinanceOrderForm() {
    try {
      const state = parseJsonSafe(window.localStorage?.getItem(BINANCE_PERSIST_KEY));
      return parsePersistedField(state, 'futuresOrderForm');
    } catch (_e) {
      return {};
    }
  }

  function isPersistedPostOnlyOrderType() {
    const form = readPersistedBinanceOrderForm();
    return (
      form.orderType === BINANCE_POST_ONLY_ORDER_TYPE &&
      form.subOrderType === BINANCE_POST_ONLY_ORDER_TYPE
    );
  }

  function ensurePostOnlyPreferencePersisted() {
    try {
      const raw = window.localStorage?.getItem(BINANCE_PERSIST_KEY);
      const state = parseJsonSafe(raw) || {};
      const form = parsePersistedField(state, 'futuresOrderForm');
      const nextForm = {
        ...form,
        orderType: BINANCE_POST_ONLY_ORDER_TYPE,
        subOrderType: BINANCE_POST_ONLY_ORDER_TYPE,
        timeInForce: BINANCE_POST_ONLY_TIME_IN_FORCE,
      };

      if (
        form.orderType === nextForm.orderType &&
        form.subOrderType === nextForm.subOrderType &&
        form.timeInForce === nextForm.timeInForce
      ) {
        return { ok: true, changed: false };
      }

      const nextState = {
        ...state,
        futuresOrderForm: JSON.stringify(nextForm),
        _persist: state._persist || JSON.stringify({ version: 1, rehydrated: true }),
      };
      window.localStorage?.setItem(BINANCE_PERSIST_KEY, JSON.stringify(nextState));
      return { ok: true, changed: true };
    } catch (e) {
      return { ok: false, changed: false, error: e };
    }
  }

  const postOnlyPreferenceInit = ensurePostOnlyPreferencePersisted();
  if (!postOnlyPreferenceInit.ok) {
    warn('无法写入只做Maker偏好', postOnlyPreferenceInit.error);
  } else if (postOnlyPreferenceInit.changed) {
    log('已写入只做Maker偏好，Binance 会在页面初始化时读取');
  }

  function setInputValueReact(input, value) {
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value'
    )?.set;
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.blur();
  }

  function delay(ms) {
    return new Promise((resolve) => {
      window.setTimeout(resolve, ms);
    });
  }

  function createLadderStoppedError() {
    const error = new Error('已停止');
    error.name = 'LadderStoppedError';
    return error;
  }

  function isLadderStoppedError(error) {
    return error?.name === 'LadderStoppedError';
  }

  function createContinuousRecoverableLadderError(kind, message) {
    const localizedMessage = localizeKnownUiStatus(message);
    const error = new Error(formatLocalizedText(localizedMessage, 'zh-CN'));
    error.safeNoSubmit = true;
    error.continuousRecoveryKind = kind;
    error.localizedText = localizedMessage;
    return error;
  }

  function createContinuousUnconfirmedSubmitError(message) {
    if (!isLocalizedText(message)) throw new Error('未确认下单结果文案必须提供中英文');
    const error = new Error(formatLocalizedText(message, 'zh-CN'));
    error.continuousRecoveryKind = 'submit_unconfirmed';
    error.localizedText = message;
    return error;
  }

  function removeContinuousTerminalWording(message) {
    const localizedMessage = localizeKnownUiStatus(message);
    const zh = formatLocalizedText(localizedMessage, 'zh-CN')
      .replace(/[，；]\s*已停止(?:重新挂单)?/g, '');
    const en = formatLocalizedText(localizedMessage, 'en')
      .replace(/;\s*(?:replacement\s+)?stopped\b/gi, '');
    return localizedText(zh, en);
  }

  function createContinuousRoundRecoveryError(kind, message, cooldownMs = null) {
    const localizedMessage = removeContinuousTerminalWording(message);
    const error = new Error(formatLocalizedText(localizedMessage, 'zh-CN'));
    error.continuousRecoveryKind = kind;
    error.localizedText = localizedMessage;
    if (cooldownMs !== null) error.continuousRecoveryCooldownMs = cooldownMs;
    return error;
  }

  function getLadderOpenPercent(
    symbol = getCurrentSymbol(),
    precision = readCurrentOrderbookPrecisionValue(),
  ) {
    return loadModeSymbolPrecisionNumberOption(
      localStorage,
      LADDER_PERCENT_STORAGE_KEYS,
      'OPEN',
      symbol,
      precision,
      LADDER_OPEN_PERCENTS,
      DEFAULT_LADDER_OPEN_PERCENT
    );
  }

  function setLadderOpenPercent(
    value,
    symbol = getCurrentSymbol(),
    precision = readCurrentOrderbookPrecisionValue(),
  ) {
    const saved = saveModeSymbolPrecisionNumberOption(
      localStorage,
      LADDER_PERCENT_STORAGE_KEYS,
      'OPEN',
      symbol,
      precision,
      value,
      LADDER_OPEN_PERCENTS
    );
    if (!saved) return false;
    scheduleRenderPanel();
    return true;
  }

  function getLadderClosePercent(
    symbol = getCurrentSymbol(),
    precision = readCurrentOrderbookPrecisionValue(),
  ) {
    migrateModeSymbolPrecisionNumberOption(
      localStorage,
      LADDER_PERCENT_STORAGE_KEYS,
      'CLOSE',
      symbol,
      precision,
      100,
      DEFAULT_LADDER_CLOSE_PERCENT,
      LADDER_CLOSE_PERCENTS,
    );
    return loadModeSymbolPrecisionNumberOption(
      localStorage,
      LADDER_PERCENT_STORAGE_KEYS,
      'CLOSE',
      symbol,
      precision,
      LADDER_CLOSE_PERCENTS,
      DEFAULT_LADDER_CLOSE_PERCENT
    );
  }

  function setLadderClosePercent(
    value,
    symbol = getCurrentSymbol(),
    precision = readCurrentOrderbookPrecisionValue(),
  ) {
    const saved = saveModeSymbolPrecisionNumberOption(
      localStorage,
      LADDER_PERCENT_STORAGE_KEYS,
      'CLOSE',
      symbol,
      precision,
      value,
      LADDER_CLOSE_PERCENTS
    );
    if (!saved) return false;
    scheduleRenderPanel();
    return true;
  }

  function getLadderLevels(
    mode = getActiveTradeMode(),
    symbol = getCurrentSymbol(),
    precision = readCurrentOrderbookPrecisionValue(),
  ) {
    return loadModeSymbolPrecisionNumberOption(
      localStorage,
      LADDER_LEVELS_STORAGE_KEYS,
      mode,
      symbol,
      precision,
      LADDER_LEVEL_OPTIONS,
      DEFAULT_LADDER_LEVELS
    );
  }

  function setLadderLevels(
    value,
    mode = getActiveTradeMode(),
    symbol = getCurrentSymbol(),
    precision = readCurrentOrderbookPrecisionValue(),
  ) {
    const saved = saveModeSymbolPrecisionNumberOption(
      localStorage,
      LADDER_LEVELS_STORAGE_KEYS,
      mode,
      symbol,
      precision,
      value,
      LADDER_LEVEL_OPTIONS
    );
    if (!saved) return false;
    scheduleRenderPanel();
    return true;
  }

  function getLadderTakerPercent(
    mode = getActiveTradeMode(),
    symbol = getCurrentSymbol(),
    precision = readCurrentOrderbookPrecisionValue(),
  ) {
    return loadModeSymbolPrecisionNumberOption(
      localStorage,
      LADDER_TAKER_STORAGE_KEYS,
      mode,
      symbol,
      precision,
      LADDER_TAKER_PERCENTS,
      DEFAULT_LADDER_TAKER_PERCENTS[mode],
    );
  }

  function setLadderTakerPercent(
    value,
    mode = getActiveTradeMode(),
    symbol = getCurrentSymbol(),
    precision = readCurrentOrderbookPrecisionValue(),
  ) {
    const saved = saveModeSymbolPrecisionNumberOption(
      localStorage,
      LADDER_TAKER_STORAGE_KEYS,
      mode,
      symbol,
      precision,
      value,
      LADDER_TAKER_PERCENTS,
    );
    if (!saved) return false;
    scheduleRenderPanel();
    return true;
  }

  function getLadderStep(
    mode = getActiveTradeMode(),
    symbol = getCurrentSymbol(),
    precision = readCurrentOrderbookPrecisionValue(),
  ) {
    return loadModeSymbolPrecisionNumberOption(
      localStorage,
      LADDER_STEP_STORAGE_KEYS,
      mode,
      symbol,
      precision,
      LADDER_STEP_OPTIONS,
      DEFAULT_LADDER_STEP
    );
  }

  function setLadderStep(
    value,
    mode = getActiveTradeMode(),
    symbol = getCurrentSymbol(),
    precision = readCurrentOrderbookPrecisionValue(),
  ) {
    const numericValue = Number(value);
    if (!Number.isInteger(numericValue)) return false;
    const normalizedValue = Math.max(LADDER_STEP_MIN, Math.min(numericValue, LADDER_STEP_MAX));
    const saved = saveModeSymbolPrecisionNumberOption(
      localStorage,
      LADDER_STEP_STORAGE_KEYS,
      mode,
      symbol,
      precision,
      normalizedValue,
      LADDER_STEP_OPTIONS
    );
    if (!saved) return false;
    scheduleRenderPanel();
    return true;
  }

  function readLadderOptionContext(spec, symbol, precision) {
    const percent = spec.mode === 'OPEN'
      ? getLadderOpenPercent(symbol, precision)
      : getLadderClosePercent(symbol, precision);
    return {
      percent,
      levels: getLadderLevels(spec.mode, symbol, precision),
      ladderStep: getLadderStep(spec.mode, symbol, precision),
    };
  }

  function areLadderOptionContextsEqual(left, right) {
    return (
      left.percent === right.percent
      && left.levels === right.levels
      && left.ladderStep === right.ladderStep
    );
  }

  function hasLadderOptionContextChanged(plan) {
    const current = readLadderOptionContext(plan.spec, plan.symbol, plan.precision);
    return !areLadderOptionContextsEqual(current, plan.optionContext);
  }

  function ui(text) {
    return formatLocalizedText(text, activeUiLocale);
  }

  const LOCALIZED_STATUS_EXACT = new Map([
    ['未知阶梯动作', 'Unknown ladder action'],
    ['未识别当前交易对', 'Current symbol not recognized'],
    ['交易对正在切换', 'Symbol is changing'],
    ['当前交易对无基础单', 'No basic orders for this symbol'],
    ['当前交易对无挂单', 'No open orders for this symbol'],
    ['打开当前委托时交易对已变化', 'Symbol changed while opening Open Orders'],
    ['未能打开当前委托', 'Could not open Open Orders'],
    ['未找到当前委托面板', 'Open Orders panel not found'],
    ['未找到当前委托基础单', 'Basic Open Orders tab not found'],
    ['未确认仅显示当前交易对挂单', 'Could not confirm that only this symbol is shown'],
    ['读取挂单时交易对已变化', 'Symbol changed while reading open orders'],
    ['未找到当前委托的全撤按钮', 'Cancel All was not found in Open Orders'],
    ['撤单前交易对已变化', 'Symbol changed before cancellation'],
    ['准备撤单时未找到当前委托面板', 'Open Orders panel was not found while preparing cancellation'],
    ['准备撤单时未确认仅显示当前交易对挂单', 'Could not confirm this-symbol-only orders while preparing cancellation'],
    ['准备撤单时未找到全撤按钮', 'Cancel All was not found while preparing cancellation'],
    ['准备撤单时当前委托已离开基础单', 'Open Orders left the Basic tab while preparing cancellation'],
    ['读取挂单时当前委托已离开基础单', 'Open Orders left the Basic tab while reading orders'],
    ['等待撤单完成时当前委托已离开基础单', 'Open Orders left the Basic tab while waiting for cancellation'],
    ['撤单确认弹窗已打开', 'Cancellation confirmation opened'],
    ['撤单确认弹窗结构异常，未执行弹窗操作', 'Cancellation dialog changed; no dialog action was taken'],
    ['未能准备撤单图表保存，未执行撤单', 'Could not prepare chart saving; cancellation was not executed'],
    ['确认撤单前交易对已变化', 'Symbol changed before cancellation was confirmed'],
    ['未识别到撤单确认弹窗，无法确认撤单结果，请核对当前委托', 'Cancellation dialog was not recognized; the result is unknown. Check open orders'],
    ['撤单已取消', 'Cancellation cancelled'],
    ['撤单已确认，等待挂单清空', 'Cancellation confirmed; waiting for open orders to clear'],
    ['等待撤单完成时交易对已变化', 'Symbol changed while waiting for cancellation'],
    ['等待撤单完成时未找到当前委托面板', 'Open Orders panel was not found while waiting for cancellation'],
    ['等待撤单完成时未确认仅显示当前交易对挂单', 'Could not confirm this-symbol-only orders while waiting for cancellation'],
    ['等待撤单完成时未确认当前委托列表已加载完成', 'Could not confirm the Open Orders list finished loading while waiting for cancellation'],
    ['读取挂单时未确认当前委托列表已加载完成', 'Could not confirm the Open Orders list finished loading while reading orders'],
    ['当前交易对挂单仍存在，已停止重新挂单', 'Open orders still exist for this symbol; replacement stopped'],
    ['当前交易对挂单仍存在，撤单未完成', 'Open orders still exist for this symbol; cancellation is incomplete'],
    ['原挂单已撤，继续阶梯挂单', 'Previous orders cancelled; continuing ladder placement'],
    ['撤单已完成', 'Cancellation completed'],
    ['撤单已执行，但图表保存合并失败', 'Cancellation executed, but chart-save coalescing failed'],
    ['正在读取账户再平衡计划', 'Loading account rebalance plan'],
    ['已全部平仓', 'All positions closed'],
    ['空闲', 'Idle'],
    ['单击下单未执行：交易对正在切换', 'Single order not placed: symbol is changing'],
    ['单击下单未执行：仓位确认中', 'Single order not placed: confirming positions'],
    ['单击下单未执行：未找到数量输入框', 'Single order not placed: quantity input not found'],
    ['单击下单未执行：未找到价格输入框', 'Single order not placed: price input not found'],
    ['单击下单未执行：数量规则读取中', 'Single order not placed: loading quantity rules'],
    ['交易对已切换', 'Symbol changed'],
    ['开仓/平仓模式已切换', 'Trade mode changed'],
    ['当前方向已无持仓', 'No position in this direction'],
    ['价格精度已变化，下一轮按新精度继续', 'Precision changed; the next round will use the new precision'],
    ['比例、笔数或间距已变化，下一轮按新设置继续', 'Ratio, orders, or gap changed; the next round will use the new settings'],
    ['价格框或数量框未稳定', 'Price or quantity input did not stabilize'],
    ['未找到价格输入框', 'Price input not found'],
    ['未找到数量输入框', 'Quantity input not found'],
    ['交易规则尚未就绪，请稍后重试', 'Trading rules are not ready; try again shortly'],
    ['交易规则中无此合约', 'No exchange rules for this contract'],
    ['此合约交易规则无效', 'Exchange rules for this contract are invalid'],
    ['下单数量规则尚未就绪，请稍后重试', 'Order quantity rules are not ready; try again shortly'],
    ['只做 Maker 未生效，请刷新页面后重试', 'Post Only is not active; refresh the page and try again'],
    ['未识别价格精度', 'Price precision not recognized'],
    ['重挂前价格精度已变化，已停止', 'Precision changed before replacement; stopped'],
    ['开始前价格精度已变化，已停止', 'Precision changed before start; stopped'],
    ['读取交易规则时价格精度已变化，已停止', 'Precision changed while reading trading rules; stopped'],
    ['读取下单数量时比例、笔数或间距已变化', 'Ratio, orders, or gap changed while reading order quantity'],
    ['盘口已刷新，未读取到对手盘价格', 'Order book refreshed, but the opposite-side price is unavailable'],
    ['刷新盘口后最小下单量未就绪', 'Minimum order quantity is not ready after refreshing the order book'],
    ['执行中价格精度已变化，已停止', 'Precision changed during execution; stopped'],
    ['执行中比例、笔数或间距已变化', 'Ratio, orders, or gap changed during execution'],
    ['未能确定唯一的当前交易表单输入框', 'Could not identify one active trade-form input set'],
    ['执行中价格输入框已消失', 'Price input disappeared during execution'],
    ['执行中数量输入框已消失', 'Quantity input disappeared during execution'],
    ['当前方向暂无可平数量', 'No closable quantity in this direction'],
    ['查找当前委托', 'Locating Open Orders'],
    ['当前委托完整列表 7 秒内未加载完成', 'The complete open-order list did not load within 7 seconds'],
    ['同向可撤挂单总量不足本轮目标，未撤销已有挂单', 'Cancellable same-direction order quantity is below the target for this round; existing orders were not cancelled'],
    ['原挂单未完成替换，已停止重新挂单', 'Previous orders were not fully replaced; replacement stopped'],
    ['撤销待替换挂单前交易对已变化', 'Symbol changed before cancelling replacement orders'],
    ['撤销待替换挂单时交易对已变化', 'Symbol changed while cancelling replacement orders'],
    ['可开数量已足够，未撤单，继续阶梯挂单', 'Openable quantity is sufficient; nothing cancelled, continuing the ladder'],
    ['撤单后可开数量未恢复，可用保证金不足', 'Cancelling did not restore the openable quantity: not enough available margin'],
    ['未读取到可开数量，无法核对撤单效果', 'Openable quantity is unavailable; cannot check what a cancellation freed'],
    ['同向可撤挂单数量不足，已停止重新挂单', 'Not enough cancellable same-direction orders; replacement stopped'],
    ['待替换挂单的撤单按钮已失效，已停止重新挂单', 'Replacement-order cancel control became unavailable; replacement stopped'],
    ['无法确认原生订单数量，已停止撤单', 'Could not verify the native order quantity; cancellation stopped'],
    ['原生订单数量不一致，已停止撤单', 'Native order quantities are inconsistent; cancellation stopped'],
    ['无法确认待替换订单，已停止重新挂单', 'Could not identify the replacement order; replacement stopped'],
    ['未收到匹配的成功撤单回执，已停止重新挂单', 'Cancellation was not confirmed; replacement stopped'],
    ['无法确认已撤挂单数量，已停止重新挂单', 'Could not verify the cancelled quantity; replacement stopped'],
    ['当前委托范围已变化或存在弹窗，已停止撤单', 'Open-order scope changed or a dialog is open; cancellation stopped'],
    ['待撤挂单包含重复订单编号，已停止撤单', 'Selected orders contain a duplicate order ID; cancellation stopped'],
    ['订单行身份发生变化，已停止撤单', 'The native order ID changed; cancellation stopped'],
    ['无法确认原生订单编号，已停止撤单', 'Could not verify the native order ID; cancellation stopped'],
    ['已撤订单列表尚未更新，已停止重新挂单', 'Cancelled orders have not cleared from the list; replacement stopped'],
    ['已撤订单身份发生冲突，已停止重新挂单', 'Cancelled order identity conflicts; replacement stopped'],
    ['未连接到账户订单更新，已停止撤单', 'Account order updates are unavailable; cancellation stopped'],
    ['已有撤单任务正在执行', 'A cancellation is already running'],
    ['待替换挂单的撤单按钮点击失败，已停止重新挂单', 'Could not click the replacement-order cancel control; replacement stopped'],
    ['待替换挂单状态未稳定，已停止重新挂单', 'Replacement-order state did not stabilize; replacement stopped'],
    ['未能恢复隐藏其他合约状态', 'Could not restore Hide Other Symbols'],
    ['账户余额已变化，已停止账户再平衡', 'Account balances changed; account rebalance stopped'],
    ['划转后账户余额未及时更新', 'Account balances did not update after the transfer'],
    ['当前不在可操作的合约页面', 'The current page is not an operable Futures trading page'],
    ['当前仍有交易任务运行', 'A trading task is still running'],
    ['未读取到全账户持仓数量', 'Could not read the account-wide position count'],
    ['全账户仍有持仓', 'Positions still exist in the account'],
    ['未读取到全账户当前委托数量', 'Could not read the account-wide open-order count'],
    ['全账户仍有当前委托', 'Open orders still exist in the account'],
    ['Binance 登录态已失效', 'Binance session has expired'],
    ['未登录自动刷新记录写入失败，不自动刷新', 'Could not store the signed-out reload record; not reloading'],
    ['Binance 请求超时', 'Binance request timed out'],
    ['已停止', 'Stopped'],
    ['未知阶梯模式', 'Unknown ladder mode'],
    ['单击下单处理中', 'A single order is in progress'],
    ['仓位确认暂未完成', 'Position confirmation is not complete yet'],
    ['币安请求头尚未就绪', 'Binance request headers are not ready'],
    ['仓位接口仍返回持仓', 'The position API still reports an open position'],
    ['仓位确认请求频率受限', 'Position confirmation is rate-limited'],
    ['最新成交价样本状态异常', 'Latest trade price samples are in an invalid state'],
    ['确认平仓结果时交易对已变化', 'Symbol changed while confirming the close result'],
    ['确认平仓结果时下单模式已变化', 'Trade mode changed while confirming the close result'],
    ['确认平仓结果时币安请求头尚未就绪', 'Binance request headers were not ready while confirming the close result'],
    ['下单结果跟踪状态异常，已停止', 'Order result tracking entered an invalid state; stopped'],
    ['未确认下单结果文案必须提供中英文', 'An unconfirmed order message must provide Chinese and English text'],
    ['读取交易规则时交易对已变化，已停止', 'Symbol changed while reading trading rules; stopped'],
    ['未读取到当前成交价，无法选择最远挂单', 'Latest trade price unavailable; cannot choose the farthest orders'],
    ['已释放挂单名额，但本轮仍达到最大下单限制', 'Order slots were freed, but this round still hit the maximum open orders'],
    ['价格精度已变化，已停止提交', 'Precision changed; submission stopped'],
    ['刷新盘口后数量校验失败，已停止', 'Quantity check failed after refreshing the order book; stopped'],
    ['加载待撤挂单时交易对已变化', 'Symbol changed while loading orders to cancel'],
    ['单行撤单确认弹窗仍未关闭，未恢复页面状态', 'The single-order cancellation dialog is still open; page state was not restored'],
    ['原挂单未完成替换', 'Previous orders were not fully replaced'],
    ['图表“显示当前委托”控件已变化', 'The chart "Show open orders" control changed'],
    ['图表“显示当前委托”菜单未关闭', 'The chart "Show open orders" menu did not close'],
    ['图表“显示当前委托”菜单未打开', 'The chart "Show open orders" menu did not open'],
    ['图表“显示当前委托”菜单标识缺失', 'The chart "Show open orders" menu identifier is missing'],
    ['未找到图表“显示当前委托”控件', 'Chart "Show open orders" control not found'],
    ['图表委托线保存参数异常', 'Chart order-line save options are invalid'],
    ['已有容量撤单任务正在执行', 'A capacity cancellation is already running'],
    ['开仓/平仓模式已变化，已停止提交', 'Trade mode changed; submission stopped'],
    ['当前委托状态无法观察，已停止', 'Open orders cannot be observed; stopped'],
    ['待撤订单按钮已失效', 'The cancel button for the order is no longer valid'],
    ['待替换挂单已成交或消失，重新核对持仓', 'Orders to replace were filled or removed; rechecking positions'],
    ['待替换挂单撤销失败，已停止重新挂单', 'Cancelling orders to replace failed; replacement stopped'],
    ['执行中下单模式已变化，已停止', 'Trade mode changed during execution; stopped'],
    ['执行中交易对已变化，已停止', 'Symbol changed during execution; stopped'],
    ['执行中只做 Maker 已失效，请刷新页面后重试', 'Post Only became inactive during execution; refresh the page and try again'],
    ['持仓接口数据格式异常', 'Position API returned an unexpected format'],
    ['持仓接口缺少交易对', 'Position API response is missing the symbol'],
    ['持仓接口返回失败', 'Position API returned a failure'],
    ['提交前交易对已变化，已停止', 'Symbol changed before submission; stopped'],
    ['撤单图表保存合并已启动', 'Chart-save coalescing for cancellation is already running'],
    ['撤单确认回调无效', 'Cancellation confirmation callback is invalid'],
    ['撤单确认弹窗状态无法观察，已停止', 'The cancellation dialog cannot be observed; stopped'],
    ['最大挂单限制响应缺少 success=false', 'Maximum open orders response is missing success=false'],
    ['未找到图表保存接口', 'Chart save interface not found'],
    ['未知交易输入字段', 'Unknown trade input field'],
    ['下单类型已变化，已停止提交', 'Order type changed; submission stopped'],
    ['未能释放挂单名额', 'Could not free order slots'],
    ['未读取到可开数量', 'Openable quantity unavailable'],
    ['未读取到可平数量', 'Closable quantity unavailable'],
    ['可用余额不足', 'Insufficient available balance'],
    ['当前可开数量为 0', 'Openable quantity is 0'],
    ['当前方向没有可平仓位', 'No closable position in this direction'],
    ['本次连续任务已有未确认的撤单，已停止', 'This continuous task already has an unconfirmed cancellation; stopped'],
    ['没有待重定价的阶梯订单', 'No ladder orders to reprice'],
    ['点击后等待过久，已停止提交', 'Waited too long after the click; submission stopped'],
    ['盘口价格校验失败', 'Order book price check failed'],
    ['自动杠杆检查缺少交易对', 'Automatic leverage check is missing the symbol'],
    ['订单簿点击提交失败', 'Order book click submission failed'],
    ['运行中的连续阶梯任务缺少轮次进度', 'The running continuous ladder task has no round progress'],
    ['运行中的阶梯任务缺少动作类型', 'The running ladder task has no action type'],
    ['连续交易仅支持阶梯平仓', 'Continuous trading supports ladder close only'],
    ['重挂前交易对已变化，已停止', 'Symbol changed before replacement; stopped'],
    ['当前委托列表与原生数据不一致，已停止撤单', 'The open-order list does not match the native data; cancellation stopped'],
    ['已有同向平仓挂单持续变化，已停止', 'Existing close orders kept changing; stopped'],
    ['开始前交易对已变化，已停止', 'Symbol changed before start; stopped'],
    ['重挂前开仓/平仓模式已变化，已停止', 'Trade mode changed before replacement; stopped'],
    ['钱包余额接口数据格式异常', 'Wallet balance API returned an unexpected format'],
    ['钱包余额接口返回失败', 'Wallet balance API returned a failure'],
    ['阶梯重挂流程异常', 'Ladder replacement flow failed'],
    ['USDT 余额精度超过 8 位', 'USDT balance has more than 8 decimal places'],
    ['USDT 再平衡比例合计必须为 100', 'USDT rebalance ratios must total 100'],
    ['USDT 再平衡比例必须且只能包含资金、现货和 U本位合约', 'USDT rebalance ratios must cover exactly Funding, Spot, and USDⓈ-M Futures'],
    ['USDT 再平衡比例必须是不小于 1 的整数百分比', 'USDT rebalance ratios must be whole percentages of at least 1'],
    ['USDT 再平衡计划出现非正划转金额', 'USDT rebalance plan contains a non-positive transfer'],
    ['USDT 再平衡计划未闭合', 'USDT rebalance plan does not balance'],
    ['USDT 再平衡计划超过两笔划转', 'USDT rebalance plan needs more than two transfers'],
    ['USDT 划出账户余额不足', 'Insufficient USDT in the source account'],
    ['USDT 划转失败', 'USDT transfer failed'],
    ['USDT 划转账户不能相同', 'USDT transfer accounts must differ'],
    ['USDT 划转账户无效', 'USDT transfer account is invalid'],
    ['USDT 划转金额必须大于 0', 'USDT transfer amount must be greater than 0'],
    ['达到最大下单限制', 'Maximum open orders reached'],
    ['基础委托接口返回缺少列表数据', 'Basic open-orders response has no data list'],
    ['统计当前交易对基础委托时缺少交易对', 'Basic open-orders count needs a symbol'],
    ['基础委托接口返回项缺少交易对', 'Basic open-orders item lacks symbol'],
    ['检查挂单堆积时币安请求头尚未就绪', 'Binance headers are not ready while checking open orders'],
    ['基础委托查询请求频率受限', 'Basic open-orders check was rate-limited'],
    ['基础委托查询暂未完成', 'Basic open-orders check did not complete'],
    ['挂单自动清理失败', 'Automatic open-order cleanup failed'],
    ['未知错误', 'Unknown error'],
  ]);

  /** English for labels the script interpolates into status messages; other values (amounts, codes, Binance text) stay unchanged. */
  const STATUS_TERMS_EN = Object.freeze({
    开仓: 'Open', 平仓: 'Close', 开多: 'Open Long', 开空: 'Open Short', 平多: 'Close Long', 平空: 'Close Short',
    可开数量: 'openable quantity', 可平数量: 'closable quantity',
    点击价: 'clicked price', 目标量: 'target quantity', 计划价: 'planned price', 计划量: 'planned quantity', 吃单量: 'taker quantity',
    资金: 'Funding', 现货: 'Spot', U本位合约: 'USDⓈ-M Futures',
    钱包余额接口: 'Wallet balance API', U本位可划转余额接口: 'USDⓈ-M transferable balance API', 'USDT 划转接口': 'USDT transfer API',
    持仓接口: 'Position API', 杠杆调整接口: 'Leverage API', 基础委托接口: 'Basic open-orders API', 'Binance 接口': 'Binance API',
    显示: 'shown', 隐藏: 'hidden', 未捕获错误码: 'no error code captured',
  });

  function statusTermEn(value) {
    return STATUS_TERMS_EN[value] ?? value;
  }

  /** Status messages with runtime values; each renderer receives the match and returns English. */
  const LOCALIZED_STATUS_PATTERNS = Object.freeze([
    [/^切换至(.+)时交易对已变化，已停止$/, (m) => `Symbol changed while switching to ${statusTermEn(m[1])} mode; stopped`],
    [/^读取(.+)时交易对已变化，已停止$/, (m) => `Symbol changed while reading the ${statusTermEn(m[1])}; stopped`],
    [/^读取(.+)时下单模式已变化，已停止$/, (m) => `Trade mode changed while reading the ${statusTermEn(m[1])}; stopped`],
    [/^读取(.+)时只做 Maker 已失效，请刷新页面后重试$/, (m) => `Post Only became inactive while reading the ${statusTermEn(m[1])}; refresh the page and try again`],
    [/^提交前(.+)按钮状态已变化，已停止$/, (m) => `${statusTermEn(m[1])} button changed before submission; stopped`],
    [/^未找到可用(.+)动作$/, (m) => `No available ${statusTermEn(m[1])} action`],
    [/^交易对已变化，点击时 (.+)，当前 (.+)$/, (m) => `Symbol changed: ${m[1]} when clicked, ${m[2]} now`],
    [/^撤单未执行：交易对已变化，点击时 (.+)，当前 (.+)$/, (m) => `Cancellation not started: symbol changed, ${m[1]} when clicked, ${m[2]} now`],
    [/^价格框未同步，(.+?) (\S+)，当前提交价 (.*)$/, (m) => `Price input did not sync: ${statusTermEn(m[1])} ${m[2]}, submitted price ${m[3]}`],
    [/^数量框未同步，(.+?) (\S+)，当前提交量 (.*)$/, (m) => `Quantity input did not sync: ${statusTermEn(m[1])} ${m[2]}, submitted quantity ${m[3]}`],
    [/^盘口已移动，买单 (\S+) 可能吃单，对手卖一 (\S+)$/, (m) => `Order book moved: buy order ${m[1]} could take liquidity at best ask ${m[2]}`],
    [/^盘口已移动，卖单 (\S+) 可能吃单，对手买一 (\S+)$/, (m) => `Order book moved: sell order ${m[1]} could take liquidity at best bid ${m[2]}`],
    [/^刷新盘口后第 (\d+) 档数量 (\S+) 低于最小下单量 (\S+)，已停止$/, (m) => `After refreshing the order book, level ${m[1]} quantity ${m[2]} is below the minimum ${m[3]}; stopped`],
    [/^Maker 挂单被拒绝（错误码 (.+)）$/, (m) => `Maker order rejected (error code ${m[1]})`],
    [/^(.+)（错误码 ([^（）]+)）$/, (m) => `${formatLocalizedText(localizeKnownUiStatus(m[1]), 'en')} (error code ${m[2]})`],
    [/^(.+)（(未捕获错误码|错误码 [^（）]+)）$/, (m) => `${formatLocalizedText(localizeKnownUiStatus(m[1]), 'en')} (${m[2] === '未捕获错误码' ? statusTermEn(m[2]) : m[2].replace('错误码', 'error code')})`],
    [/^(.+)异常：HTTP (\d+)$/, (m) => `${statusTermEn(m[1])} failed: HTTP ${m[2]}`],
    [/^U本位可划转余额读取失败：(.*)$/, (m) => `Could not read the USDⓈ-M transferable balance: ${formatLocalizedText(localizeKnownUiStatus(m[1]), 'en')}`],
    [/^(.+)账户未启用$/, (m) => `${statusTermEn(m[1])} account is not activated`],
    [/^(.+)账户余额格式异常$/, (m) => `${statusTermEn(m[1])} account balance has an unexpected format`],
    [/^(.+)账户存在重复的 USDT 余额$/, (m) => `${statusTermEn(m[1])} account has duplicate USDT balances`],
    [/^(.+)账户仍有不可划转 USDT$/, (m) => `${statusTermEn(m[1])} account still has non-transferable USDT`],
    [/^(.+)账户 USDT (可用|锁定|冻结|划出中)余额无效$/, (m) => `${statusTermEn(m[1])} account USDT ${{ 可用: 'available', 锁定: 'locked', 冻结: 'frozen', 划出中: 'withdrawing' }[m[2]]} balance is invalid`],
    [/^钱包余额缺少 (.+)账户$/, (m) => `Wallet balances are missing the ${statusTermEn(m[1])} account`],
    [/^钱包余额存在重复的(.+)账户$/, (m) => `Wallet balances contain duplicate ${statusTermEn(m[1])} accounts`],
    [/^币安请求头缺少 lang，钱包余额不会返回 U本位合约账户$/, () => 'Binance request headers lack lang, so wallet balances omit the USDⓈ-M Futures account'],
    [/^USDT 余额无效：(.*)$/, (m) => `Invalid USDT balance: ${m[1]}`],
    [/^U本位可划转余额无效$/, () => 'USDⓈ-M transferable balance is invalid'],
    [/^持仓数量无效：(.*)$/, (m) => `Invalid position amount: ${m[1]}`],
    [/^持仓方向无效：(.*)$/, (m) => `Invalid position side: ${m[1]}`],
    [/^目标持仓方向无效：(.*)$/, (m) => `Invalid target position side: ${m[1]}`],
    [/^自动杠杆持仓状态无效：(.*)$/, (m) => `Invalid automatic leverage position state: ${m[1]}`],
    [/^未知阶梯数量模式：(.*)$/, (m) => `Unknown ladder quantity mode: ${m[1]}`],
    [/^未知连续交易停止原因：(.*)$/, (m) => `Unknown continuous trading stop reason: ${m[1]}`],
    [/^无效的价格精度快捷值: (.*)$/, (m) => `Invalid precision shortcut: ${m[1]}`],
    [/^价格精度刷新反馈状态异常：(.*)$/, (m) => `Invalid precision refresh feedback state: ${m[1]}`],
    [/^撤单确认弹窗按钮数量异常：(\d+)$/, (m) => `Unexpected cancellation dialog button count: ${m[1]}`],
    [/^撤单确认按钮数量异常：(\d+)$/, (m) => `Unexpected cancellation confirm button count: ${m[1]}`],
    [/^撤单确认弹窗操作区域数量异常：(\d+)$/, (m) => `Unexpected cancellation dialog action area count: ${m[1]}`],
    [/^图表工具栏数量异常：(\d+)$/, (m) => `Unexpected chart toolbar count: ${m[1]}`],
    [/^图表“显示当前委托”菜单入口数量异常：(\d+)$/, (m) => `Unexpected chart "Show open orders" menu entry count: ${m[1]}`],
    [/^图表“显示当前委托”选项数量异常：(\d+)$/, (m) => `Unexpected chart "Show open orders" option count: ${m[1]}`],
    [/^图表“显示当前委托”状态异常：(.*)$/, (m) => `Unexpected chart "Show open orders" state: ${m[1]}`],
    [/^图表“显示当前委托”未切换为(.+)$/, (m) => `Chart open orders were not ${statusTermEn(m[1])}`],
  ]);

  const LOCALIZED_REBALANCE_ERRORS = new Map(Object.values(PANEL_COPY.rebalanceErrors)
    .flatMap((copy) => [[copy.zhCN, copy], [copy.en, copy]]));

  function localizeKnownUiStatus(text) {
    if (typeof text !== 'string') return text;
    const rebalanceError = LOCALIZED_REBALANCE_ERRORS.get(text);
    if (rebalanceError) return rebalanceError;
    const exactEnglish = LOCALIZED_STATUS_EXACT.get(text);
    if (exactEnglish) return localizedText(text, exactEnglish);

    let match = /^原交易对 (.+) 页面已离开，撤单确认跟踪已停止$/.exec(text);
    if (match) return localizedText(text, `Left the original ${match[1]} page; cancellation tracking stopped`);

    match = /^账户再平衡中 · (\d+\/\d+) 笔$/.exec(text);
    if (match) return localizedText(text, `Account rebalance · ${match[1]} transfers`);
    match = /^账户再平衡已完成 · (\d+\/\d+) 笔$/.exec(text);
    if (match) return localizedText(text, `Account rebalance completed · ${match[1]} transfers`);
    match = /^账户再平衡部分完成 · (\d+\/\d+) 笔 · (.+)$/.exec(text);
    if (match) return localizedText(
      `账户再平衡部分完成 · ${match[1]} 笔 · ${formatLocalizedText(localizeKnownUiStatus(match[2]), 'zh-CN')}`,
      `Account rebalance partially completed · ${match[1]} transfers · ${formatLocalizedText(localizeKnownUiStatus(match[2]), 'en')}`,
    );
    match = /^账户再平衡失败 · (.+)$/.exec(text);
    if (match) return localizedText(
      `账户再平衡失败 · ${formatLocalizedText(localizeKnownUiStatus(match[1]), 'zh-CN')}`,
      `Account rebalance failed · ${formatLocalizedText(localizeKnownUiStatus(match[1]), 'en')}`,
    );

    match = /^单击下单未执行：未找到可用(开仓|平仓)动作$/.exec(text);
    if (match) return localizedText(
      text,
      `Single order not placed: no available ${match[1] === '开仓' ? 'open' : 'close'} action`,
    );

    const actionEnglish = {
      开多: 'Open Long',
      开空: 'Open Short',
      平多: 'Close Long',
      平空: 'Close Short',
    };
    match = /^单击(开多|开空|平多|平空)(准备中|确认中|已提交)(.*)$/.exec(text);
    if (match) {
      const phaseEnglish = {
        准备中: 'preparing',
        确认中: 'confirming',
        已提交: 'submitted',
      }[match[2]];
      return localizedText(text, `${actionEnglish[match[1]]} single order ${phaseEnglish}${match[3]}`);
    }
    match = /^单击(开多|开空|平多|平空)失败：(.+)$/.exec(text);
    if (match) return localizedText(
      text,
      `${actionEnglish[match[1]]} single order failed: ${formatLocalizedText(localizeKnownUiStatus(match[2]), 'en')}`,
    );
    match = /^单击下单失败：(.+)$/.exec(text);
    if (match) return localizedText(
      text,
      `Single order failed: ${formatLocalizedText(localizeKnownUiStatus(match[1]), 'en')}`,
    );

    match = /^未能切换至(开仓|平仓)$/.exec(text);
    if (match) return localizedText(text, `Could not switch to ${match[1] === '开仓' ? 'Open' : 'Close'} mode`);
    match = /^订单簿(买盘|卖盘)不足 (\d+) 档，档幅 (\d+)$/.exec(text);
    if (match) return localizedText(
      text,
      `${match[1] === '买盘' ? 'Bid' : 'Ask'} depth is below ${match[2]} levels at gap ${match[3]}`,
    );
    match = /^刷新后订单簿(买盘|卖盘)不足 (\d+) 档$/.exec(text);
    if (match) return localizedText(
      text,
      `After refresh, ${match[1] === '买盘' ? 'bid' : 'ask'} depth is below ${match[2]} levels`,
    );
    match = /^读取(可开数量|可平数量)时价格精度已变化，已停止$/.exec(text);
    if (match) return localizedText(text, `Precision changed while reading ${match[1] === '可开数量' ? 'openable' : 'closable'} quantity; stopped`);
    match = /^下单按钮 (\d+) 秒内未(渲染完成|恢复可点击|达到可点击状态)$/.exec(text);
    if (match) {
      const ending = {
        渲染完成: 'finish rendering',
        恢复可点击: 'become clickable again',
        达到可点击状态: 'become clickable',
      }[match[2]];
      return localizedText(text, `Order button did not ${ending} within ${match[1]} seconds`);
    }
    match = /^未找到(.*)方向的可撤基础单$/.exec(text);
    if (match) return localizedText(text, `No cancellable Basic orders found for ${match[1] || 'the current'} direction`);
    match = /^撤销 (\d+) 笔同向挂单$/.exec(text);
    if (match) return localizedText(text, `Cancelling ${match[1]} same-direction orders`);

    for (const [pattern, renderEnglish] of LOCALIZED_STATUS_PATTERNS) {
      match = pattern.exec(text);
      if (match) return localizedText(text, renderEnglish(match));
    }
    return text;
  }

  function setLadderStatus(text = PANEL_COPY.state.idle, title = null) {
    ladderStatusText = localizeKnownUiStatus(text);
    ladderStatusTitle = localizeKnownUiStatus(title ?? text);
    const renderedText = ui(ladderStatusText);
    const renderedTitle = ui(ladderStatusTitle);
    const statusEl = document.getElementById(LADDER_STATUS_ID);
    if (statusEl) {
      setElementText(statusEl, renderedText);
      if (statusEl.title !== renderedTitle) statusEl.title = renderedTitle;
    }
  }

  function renderAutomaticUsdtRebalanceStatus(element) {
    if (!element) return;
    const text = ui(automaticUsdtRebalanceStatusText);
    const title = ui(automaticUsdtRebalanceStatusTitle);
    setElementText(element, text);
    if (element.title !== title) element.title = title;
    if (element.hidden !== (text === '')) element.hidden = text === '';
  }

  /** Has its own row, because ladder progress and rebalance checks keep replacing the other status rows. */
  function renderTransferWarningRow(element) {
    if (!element) return;
    if (element.hidden === transferResultUnknown) element.hidden = !transferResultUnknown;
    const text = transferResultUnknown ? ui(PANEL_COPY.transferResultUnknown) : '';
    setElementText(element, text);
    if (element.title !== text) element.title = text;
  }

  /** Has its own row for the same reason; it names one contract, so another contract hides it. */
  function renderCancelFailureRow(element) {
    if (!element) return;
    const text = ladderCancelFailure?.symbol === getCurrentSymbol() ? ui(ladderCancelFailure.text) : '';
    if (element.hidden !== (text === '')) element.hidden = text === '';
    setElementText(element, text);
    if (element.title !== text) element.title = text;
  }

  /** The cancellation that runs after a failed ladder takes over the status row, so the reason gets its own. */
  function keepLadderFailureBesideCancel(symbol, text) {
    if (pendingLadderCancel || cancelCurrentSymbolOpenOrdersTask) setLadderCancelFailure({ symbol, text, fromLadder: true });
  }

  function clearKeptLadderFailure() {
    if (ladderCancelFailure?.fromLadder) setLadderCancelFailure(null);
  }

  function setLadderCancelFailure(failure) {
    ladderCancelFailure = failure;
    renderCancelFailureRow(document.getElementById(CANCEL_FAILURE_ID));
  }

  function renderDependencyAlertRow(element) {
    if (!element) return;
    const hidden = dependencyBreaks.length === 0;
    if (element.hidden !== hidden) element.hidden = hidden;
    if (hidden) return;
    const text = ui(DEPENDENCY_ALERT);
    const title = ui(formatDependencyAlertTooltip(dependencyBreaks));
    setElementText(element, text);
    if (element.title !== title) element.title = title;
  }
  renderDependencyAlert = () => renderDependencyAlertRow(document.getElementById(DEPENDENCY_ALERT_ID));

  /** Automatic background outcomes must never replace a retained trading result. */
  function setAutomaticUsdtRebalanceStatus(text, title = text, pending = false) {
    automaticUsdtRebalanceStatusPending = pending;
    automaticUsdtRebalanceStatusText = localizeKnownUiStatus(text);
    automaticUsdtRebalanceStatusTitle = localizeKnownUiStatus(title);
    renderAutomaticUsdtRebalanceStatus(document.getElementById(AUTOMATIC_USDT_REBALANCE_STATUS_ID));
  }

  /** Outcomes of an earlier flat account say nothing once it trades again; failure reasons stay. */
  function clearFinishedAutomaticUsdtRebalanceStatus() {
    const { completed, notRepeated, noTransfer, paused } = PANEL_COPY.automaticRebalance;
    if ([completed, notRepeated, noTransfer, paused].includes(automaticUsdtRebalanceStatusText)) {
      setAutomaticUsdtRebalanceStatus('');
    }
  }

  function isValidMultiplier(value) {
    return /^\d+$/.test(String(value || '').trim()) && Number(value) > 0;
  }

  function applyInputVisualState(input, multiplier) {
    if (!input) return;

    const isFocused = document.activeElement === input;
    const isValid = isValidMultiplier(multiplier);

    if (!isValid) {
      input.style.borderColor = INPUT_ERROR_COLOR;
      input.style.background = INPUT_DEFAULT_BG;
      input.style.boxShadow = 'none';
      return;
    }

    input.style.borderColor = isFocused ? INPUT_FOCUS_COLOR : INPUT_BORDER_COLOR;
    input.style.background = INPUT_DEFAULT_BG;
    input.style.boxShadow = 'none';
  }

  function findQtyInput() {
    return findTradeInputs({ requirePrice: false })?.qtyInput || null;
  }

  function findPriceInput() {
    return findTradeInputs()?.priceInput || null;
  }

  function findTradeInputs(options = null) {
    return findActiveTradeInputsDom(document, {
      panelId: PANEL_ID,
      isVisibleElement,
      requirePrice: options?.requirePrice !== false,
      priceField: options?.priceField ?? 'limit',
    });
  }

  function isOwnPanelButton(button) {
    return !!button?.closest?.(`#${PANEL_ID}`);
  }

  function getActiveTradeMode() {
    const activeTab =
      document.querySelector('#position-direction [role="tab"][aria-selected="true"]') ||
      document.querySelector('.bn-tabs__buySell [role="tab"][aria-selected="true"]') ||
      document.querySelector('[role="tab"].bn-tab__buySell[aria-selected="true"]');
    return parseTradeModeLabel(activeTab?.textContent) || 'UNKNOWN';
  }

  /** The selected order-type tab's key, or null when no order-type tab is selected or none is visible. */
  function getCurrentOrderType() {
    const activeTab = findVisibleTradeScopeElement(
      '[role="tab"][aria-selected="true"][data-tab-key]',
      (tab) => !isTradeModeTab(tab)
    );
    const key = activeTab?.getAttribute('data-tab-key');
    return key ? key.toUpperCase() : null;
  }

  function isPostOnlyOrderTypeActive() {
    if (getCurrentOrderType() !== BINANCE_POST_ONLY_ORDER_TYPE) return false;
    return !!findVisibleTradeScopeElement(
      '[role="tab"][aria-selected="true"][data-tab-key]',
      (tab) => (
        String(tab.getAttribute('data-tab-key') || '').toUpperCase() === BINANCE_POST_ONLY_ORDER_TYPE
        && includesBinancePageText(tab.textContent, BINANCE_PAGE_TEXT.postOnly)
      )
    );
  }

  function getActiveTradeTab() {
    return (
      document.querySelector('#position-direction [role="tab"][aria-selected="true"]') ||
      document.querySelector('.bn-tabs__buySell [role="tab"][aria-selected="true"]') ||
      document.querySelector('[role="tab"].bn-tab__buySell[aria-selected="true"]') ||
      null
    );
  }

  function isTradeModeTab(node) {
    return isTradeModeTabDom(node, { panelId: PANEL_ID });
  }

  function isVisibleElement(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    const rects = Array.from(el.getClientRects());
    if (!rects.length) return false;
    if (el.offsetWidth || el.offsetHeight) return true;
    return rects.some((rect) => rect.width > 0 && rect.height > 0);
  }

  function buttonTextMatches(button, labels) {
    return includesBinancePageText(button?.textContent, labels);
  }

  function isTradeActionButton(node) {
    return isTradeActionButtonDom(node, { panelId: PANEL_ID });
  }

  function isTradeUiNode(node) {
    if (!(node instanceof Element)) return false;
    if (node.closest(`#${PANEL_ID}`)) return false;
    if (isTradeModeTab(node) || isTradeActionButton(node)) return true;
    return !!node.closest(
      '#position-direction, .bn-tabs__buySell, [data-testid="max-sell-amount"], [data-testid="max-buy-amount"], input[id^="unitAmount-"], input[id^="limitPrice-"]'
    );
  }

  function mutationTouchesTradeUi(mutation) {
    if (!mutation) return false;
    if (mutation.type === 'attributes') {
      return isTradeUiNode(mutation.target);
    }
    if (mutation.type === 'characterData') {
      return isTradeUiNode(mutation.target?.parentElement || null);
    }
    if (mutation.type === 'childList') {
      if (isTradeUiNode(mutation.target)) return true;
      for (const node of mutation.addedNodes || []) {
        if (isTradeUiNode(node)) return true;
        if (node instanceof Element && node.querySelector?.(
          '#position-direction [role="tab"], .bn-tabs__buySell [role="tab"], [data-testid="max-sell-amount"], [data-testid="max-buy-amount"], input[id^="unitAmount-"], input[id^="limitPrice-"], button'
        )) {
          return true;
        }
      }
    }
    return false;
  }

  function invalidateTradeButtonCache() {
    tradeButtonCache = { mode: null, expiresAt: 0, buttons: [] };
    tradeScopeCache = { activeTab: null, expiresAt: 0, scopes: [] };
  }

  function getTradeSearchScopes() {
    const now = Date.now();
    const activeTab = getActiveTradeTab();
    if (
      tradeScopeCache.activeTab === activeTab &&
      tradeScopeCache.expiresAt > now &&
      tradeScopeCache.scopes.every((scope) => scope?.isConnected)
    ) {
      return tradeScopeCache.scopes;
    }

    const scopes = [];
    const seen = new Set();
    const pushScope = (node) => {
      if (!node || seen.has(node)) return;
      seen.add(node);
      scopes.push(node);
    };

    const tradeFormRoot = findTradeFormRoot(activeTab, findQtyInput());
    pushScope(tradeFormRoot);

    const tabRoot =
      activeTab?.closest('#position-direction') ||
      activeTab?.closest('.bn-tabs__buySell') ||
      activeTab?.parentElement ||
      null;
    if (tabRoot) {
      let node = tabRoot.parentElement;
      let depth = 0;
      while (node && node !== document.body && depth < 6) {
        pushScope(node);
        node = node.parentElement;
        depth += 1;
      }
    }

    tradeScopeCache = activeTab && scopes.length
      ? {
        activeTab,
        expiresAt: now + DOM_LOOKUP_CACHE_MS,
        scopes,
      }
      : { activeTab: null, expiresAt: 0, scopes: [] };
    return scopes;
  }

  function findVisibleElementInScopes(scopes, selector, predicate = () => true) {
    const seen = new Set();
    for (const scope of scopes) {
      if (!scope) continue;
      for (const el of scope.querySelectorAll(selector)) {
        if (seen.has(el) || !isVisibleElement(el) || el.closest(`#${PANEL_ID}`)) continue;
        seen.add(el);
        if (predicate(el)) return el;
      }
    }
    return null;
  }

  function findVisibleTradeScopeElement(selector, predicate) {
    return findVisibleElementInScopes(getTradeSearchScopes(), selector, predicate);
  }

  function getTradeMutationRoot() {
    return findTradeInputs({ requirePrice: false })?.root || null;
  }

  function collectTradeButtons(mode) {
    const now = Date.now();
    if (tradeButtonCache.mode === mode && tradeButtonCache.expiresAt > now) {
      return tradeButtonCache.buttons;
    }

    const buttons = collectTradeButtonsFromScopes(getTradeSearchScopes(), mode, {
      panelId: PANEL_ID,
      isVisibleElement,
    });

    tradeButtonCache = {
      mode,
      expiresAt: now + DOM_LOOKUP_CACHE_MS,
      buttons,
    };
    return buttons;
  }

  function findTradeButton(labels, mode) {
    return collectTradeButtons(mode).find((candidate) => buttonTextMatches(candidate, labels)) || null;
  }

  function findCloseLongButton() {
    return findTradeButton(BINANCE_PAGE_TEXT.tradeAction.CLOSE_LONG, 'CLOSE');
  }

  function findCloseShortButton() {
    return findTradeButton(BINANCE_PAGE_TEXT.tradeAction.CLOSE_SHORT, 'CLOSE');
  }

  function findOpenLongButton() {
    return findTradeButton(BINANCE_PAGE_TEXT.tradeAction.OPEN_LONG, 'OPEN');
  }

  function findOpenShortButton() {
    return findTradeButton(BINANCE_PAGE_TEXT.tradeAction.OPEN_SHORT, 'OPEN');
  }

  /**
   * Direct Binance API calls copy the client headers (bnc-uuid, device-info, lang, …) from Binance's own
   * `/bapi/` fetches. The `csrftoken` header is not copied: it is the MD5 of the `cr00` session cookie, which
   * Binance reissues when the session refreshes, and a long-open page can go long stretches without a native
   * private request, so a copied value goes stale and the script's calls return 401 (observed 2026-12-19).
   * `getBncHeaders` derives it from the current cookie at each call instead. A native request carrying
   * csrftoken still marks the headers ready.
   */
  let cachedBncHeaders = null;
  let bapiFetchSeenCount = 0;
  let bncHeaderExtractError = null;
  let resolveBncHeadersReady;
  const bncHeadersReady = new Promise((resolve) => {
    resolveBncHeadersReady = resolve;
  });
  const HEADER_KEYS_TO_CACHE = [
    'bnc-uuid', 'device-info', 'fvideo-id',
    'clienttype', 'x-passthrough-token', 'lang',
  ];

  function readHeaderValue(headers, key) {
    if (!headers) return null;
    // Headers 实例：只能用 .get()
    if (typeof headers.get === 'function') {
      return headers.get(key) || headers.get(key.toUpperCase()) || null;
    }
    // 普通对象：直接读属性
    return headers[key]
      || headers[key.toUpperCase()]
      || headers[key.toLowerCase()]
      || null;
  }

  function extractHeadersFromFetchArgs(args) {
    // fetch(url, { headers }) 或 fetch(Request, { headers })
    const url = getFetchRequestUrl(args);
    if (!url.includes('/bapi/')) return null;
    bapiFetchSeenCount += 1;

    // headers 可能在 args[1] 或 args[0]（Request 对象）上
    let headers = args[1]?.headers;
    if (!headers && args[0] instanceof Request) {
      headers = args[0].headers;
    }
    if (!headers) return null;

    const csrftoken = readHeaderValue(headers, 'csrftoken');
    if (!csrftoken) return null;
    const snapshot = {};
    for (const key of HEADER_KEYS_TO_CACHE) {
      const val = readHeaderValue(headers, key);
      if (val != null && val !== '') snapshot[key] = val;
    }
    return { csrftoken, headers: snapshot };
  }

  /**
   * The header derivation is checked against every native private request. Only a mismatched token that the
   * server still accepts proves the rule changed: around a session reissue Binance can sign a request with the
   * previous `cr00` while the cookie already holds the new one, and the server answers that with 401.
   * Reported once; the detail never carries a token or cookie value.
   */
  let csrfDerivationBreakReported = false;

  function checkNativeCsrfTokenDerivation(requestUrl, nativeCsrfToken, request) {
    const { pathname } = new URL(requestUrl, window.location.href);
    if (!pathname.includes('/private/')) return;
    let derivation;
    try {
      derivation = readBinanceCsrfToken(document.cookie) === nativeCsrfToken ? null : 'csrftoken is not md5(cr00)';
    } catch (error) {
      // A missing or ambiguous cr00 on a page whose private request succeeds is the break being checked for.
      derivation = error.message;
    }
    if (derivation === null) return;
    request.then((response) => {
      if (!response.ok || csrfDerivationBreakReported) return;
      csrfDerivationBreakReported = true;
      reportDependencyBreak('request-headers')({
        reason: 'csrf-derivation',
        detail: `${pathname} was accepted although ${derivation}`,
      });
    }, () => {});
  }

  function getFetchRequestUrl(args) {
    if (typeof args[0] === 'string') return args[0];
    if (args[0] instanceof Request) return args[0].url;
    if (args[0] instanceof URL) return args[0].href;
    return args[0]?.url || '';
  }

  /** The two native order endpoints: Basic orders and conditional (algo) orders. */
  function readBinanceOrderEndpoint(rawUrl) {
    const requestUrl = new URL(rawUrl, window.location.href);
    if (requestUrl.origin !== window.location.origin) return null;
    if (requestUrl.pathname === BINANCE_PLACE_ORDER_BAPI_PATH) return 'placeOrder';
    if (requestUrl.pathname === BINANCE_ALGO_ORDER_BAPI_PATH) return 'algoOrder';
    return null;
  }

  /** Checks a captured order request against its plan; an order at the other endpoint is never the planned one. */
  function matchCapturedOrderRequest(endpoint, requestBody, expectation) {
    const expectedEndpoint = expectation?.kind === 'conditional' ? 'algoOrder' : 'placeOrder';
    if (endpoint !== expectedEndpoint) return { ok: false, reason: 'endpoint' };
    if (!expectation) return { ok: true, clientOrderId: null };
    if (expectation.kind === 'conditional') return matchConditionalOrderRequest(requestBody, expectation);
    if (expectation.kind === 'marketClick') return matchMarketClickRequest(requestBody, expectation);
    return matchPlaceOrderRequest(requestBody, expectation);
  }

  function getFetchRequestMethod(args) {
    const method = args[1]?.method
      || (args[0] instanceof Request ? args[0].method : null)
      || 'GET';
    return String(method).toUpperCase();
  }

  /**
   * @param {{kind: 'maker', symbol: string} | {kind: 'taker', symbol: string, side: string, positionSide: string, quantity: string}
   *   | {kind: 'conditional', mode: string, symbol: string, side: string, positionSide: string, quantity: string, triggerPrice: string}
   *   | null} expectation
   *   Checked against the native request body before it leaves the page; a mismatch is blocked. Without an
   *   expectation only the endpoint is checked: a Basic order capture never lets a conditional order through.
   */
  function beginLadderSubmitResponseCapture(expectation = null) {
    ladderSubmitCaptureSequence += 1;
    let resolveRequestStarted;
    const requestStarted = new Promise((resolve) => {
      resolveRequestStarted = resolve;
    });
    activeLadderSubmitCapture = {
      captureId: ladderSubmitCaptureSequence,
      apiErrors: [],
      apiSuccesses: [],
      responseDiagnostics: [],
      responseObservations: [],
      requestStarted,
      resolveRequestStarted,
      expectation,
      blockedReason: null,
      clientOrderId: null,
      requestStartedAt: null,
      pendingResponses: 0,
      acceptedAt: null,
      abandonedAt: null,
    };
    return activeLadderSubmitCapture.captureId;
  }

  function endLadderSubmitResponseCapture(captureId, { stopped = false } = {}) {
    if (activeLadderSubmitCapture?.captureId !== captureId) return;
    const capture = activeLadderSubmitCapture;
    activeLadderSubmitCapture = null;
    if (stopped && capture.requestStartedAt === null && capture.blockedReason === null) {
      capture.abandonedAt = Date.now();
      abandonedLadderSubmission = capture;
    }
  }

  /** The user can place an own order meanwhile, so only a request of the stopped order's kind and contract is it. */
  function claimAbandonedLadderSubmission(requestBody) {
    const capture = abandonedLadderSubmission;
    if (!capture || Date.now() - capture.abandonedAt >= LADDER_SUBMIT_START_TIMEOUT_MS) return null;
    const check = matchPlaceOrderRequest(requestBody, capture.expectation);
    if (!check.ok || JSON.parse(requestBody).symbol !== capture.expectation.symbol) return null;
    abandonedLadderSubmission = null;
    capture.clientOrderId = check.clientOrderId;
    return capture;
  }

  function readLadderSubmitResponseDiagnosticHeaders(response) {
    return {
      httpStatus: response.status,
      contentType: response.headers.get('content-type') || '',
      retryAfter: response.headers.get('retry-after'),
      orderCount10s: response.headers.get('x-mbx-order-count-10s'),
      orderCount1m: response.headers.get('x-mbx-order-count-1m'),
      usedWeight1m: response.headers.get('x-mbx-used-weight-1m'),
    };
  }

  async function observeLadderSubmitResponse(response, capture, requestUrl) {
    const responseHeaders = readLadderSubmitResponseDiagnosticHeaders(response);
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      capture.responseDiagnostics.push({
        ...responseHeaders,
        bodyKind: 'non_json',
        payloadSummary: null,
        errorName: null,
      });
      return;
    }
    let payload;
    try {
      payload = await response.clone().json();
    } catch (error) {
      capture.responseDiagnostics.push({
        ...responseHeaders,
        bodyKind: 'invalid_json',
        payloadSummary: null,
        errorName: error?.name || 'Error',
      });
      return;
    }
    const payloadSummary = summarizeBinancePlaceOrderPayload(payload);
    capture.responseDiagnostics.push({
      ...responseHeaders,
      bodyKind: 'json',
      payloadSummary,
      errorName: null,
    });
    const code = getBinanceApiErrorCode(payload);
    if (code != null) {
      capture.apiErrors.push({
        requestUrl,
        code,
        message: payloadSummary.message,
        success: payloadSummary.success,
      });
      return;
    }
    if (response.ok && isBinancePlaceOrderSuccessPayload(payload)
      && (capture.expectation?.kind !== 'conditional' || isConditionalOrderAccepted(payload, capture.clientOrderId))) {
      capture.apiSuccesses.push({ requestUrl });
      capture.acceptedAt = Date.now();
    }
  }

  function trackLadderSubmitResponse(request, capture, requestUrl) {
    const observation = request
      .then(
        (response) => observeLadderSubmitResponse(response, capture, requestUrl),
        (error) => {
          capture.responseDiagnostics.push({
            httpStatus: null,
            contentType: '',
            retryAfter: null,
            orderCount10s: null,
            orderCount1m: null,
            usedWeight1m: null,
            bodyKind: 'network_error',
            payloadSummary: null,
            errorName: error?.name || 'Error',
          });
        },
      )
      .catch((error) => {
        capture.responseDiagnostics.push({
          httpStatus: null,
          contentType: '',
          retryAfter: null,
          orderCount10s: null,
          orderCount1m: null,
          usedWeight1m: null,
          bodyKind: 'observation_error',
          payloadSummary: null,
          errorName: error?.name || 'Error',
        });
      });
    capture.responseObservations.push(observation);
    capture.requestStartedAt = Date.now();
    capture.pendingResponses += 1;
    recentLadderSubmissions = recentLadderSubmissions.filter((submission) => (
      submission !== capture && (isLadderSubmissionInFlight(submission)
        || isLadderSubmissionAwaitingList(submission) || isLadderSubmissionOutcomeUnknown(submission))
    ));
    recentLadderSubmissions.push(capture);
    void observation.then(() => { capture.pendingResponses -= 1; });
    capture.resolveRequestStarted();
  }

  function isLadderSubmissionInFlight(submission) {
    return submission.pendingResponses > 0
      && Date.now() - submission.requestStartedAt < LADDER_SUBMIT_RESPONSE_TIMEOUT_MS;
  }

  /** Only a maker rests in the order list, and one that already ended never appears there. */
  function isLadderSubmissionAwaitingList(submission) {
    return submission.expectation?.kind === 'maker'
      && submission.acceptedAt !== null
      && Date.now() - submission.acceptedAt < SUBMITTED_ORDER_LISTING_TIMEOUT_MS
      && !hasLadderSubmissionEnded(submission);
  }

  /** No answer, a server error or an unknown-execution code leaves open whether the order exists. */
  function isLadderSubmissionOutcomeUnknown(submission) {
    const { expectation, acceptedAt, requestStartedAt, responseDiagnostics, apiErrors, apiSuccesses } = submission;
    return expectation?.kind === 'maker'
      && acceptedAt === null
      && Date.now() - requestStartedAt < LADDER_SUBMIT_RESPONSE_TIMEOUT_MS + SUBMITTED_ORDER_LISTING_TIMEOUT_MS
      && !hasLadderSubmissionEnded(submission)
      && readConfirmedOrderRejection({ settled: true, diagnostics: responseDiagnostics, apiErrors }, apiSuccesses) === null
      && resolveBinanceSubmitResponseRecovery(responseDiagnostics, apiErrors)?.kind !== 'rate_limited';
  }

  function hasLadderSubmissionEnded(submission) {
    return recentTerminalOrders.some((order) => order.c === submission.clientOrderId);
  }

  function getSubmissionsAwaitingList(symbol) {
    return recentLadderSubmissions.filter((submission) => (
      submission.expectation?.symbol === symbol && isLadderSubmissionAwaitingList(submission)
    ));
  }

  function isSubmittedOrderAwaitingList(symbol) {
    return getSubmissionsAwaitingList(symbol).length > 0;
  }

  /** Stop ends a ladder without its last response; an order accepted later would outlive the cancellation. */
  function waitForLadderSubmissionsInFlight() {
    const unstarted = abandonedLadderSubmission;
    const startWaitMs = unstarted ? LADDER_SUBMIT_START_TIMEOUT_MS - (Date.now() - unstarted.abandonedAt) : 0;
    if (startWaitMs <= 0 && !recentLadderSubmissions.some(isLadderSubmissionInFlight)) return null;
    const waitForResponses = () => Promise.all(
      recentLadderSubmissions.filter(isLadderSubmissionInFlight).map((submission) => Promise.race([
        Promise.all(submission.responseObservations),
        delay(LADDER_SUBMIT_RESPONSE_TIMEOUT_MS - (Date.now() - submission.requestStartedAt)),
      ])),
    );
    return startWaitMs > 0
      ? Promise.race([unstarted.requestStarted, delay(startWaitMs)]).then(waitForResponses)
      : waitForResponses();
  }

  function cacheBncHeaders(snapshot) {
    const becameReady = !cachedBncHeaders;
    cachedBncHeaders = snapshot;
    if (!becameReady) return;
    resolveBncHeadersReady();
    resolveBncHeadersReady = null;
    queueMicrotask(() => {
      // A check that is still waiting for these headers continues by itself.
      if (isFuturesTradingPage() && (getActiveTradeMode() === 'OPEN' || !autoOpenLeveragePositionCheckTask)) {
        queueAutoOpenLeveragePositionCheck('headers_ready');
      }
      if (isFuturesTradingPage() && (readAccountPositionCount() > 0 || getOpenOrdersTabCount() > 0)) {
        queueAutomaticUsdtRebalanceActivityObservation();
      }
      scheduleConditionalTriggerRefresh();
    });
  }

  async function waitForLadderSubmitResponseObservations(
    captureId,
    timeoutMs,
    abortSignal = null,
  ) {
    const capture = activeLadderSubmitCapture?.captureId === captureId
      ? activeLadderSubmitCapture
      : null;
    if (!capture) throw new Error('下单结果跟踪状态异常，已停止');
    const observations = capture.responseObservations.slice();
    let settled = observations.length === 0;
    if (observations.length > 0) {
      const allObservations = Promise.all(observations).then(() => {
        settled = true;
      });
      await waitForPromiseOrAbort(
        Promise.race([
          allObservations,
          delay(timeoutMs),
        ]),
        abortSignal,
      );
    }
    return {
      settled,
      apiErrors: capture.apiErrors.slice(),
      diagnostics: capture.responseDiagnostics.slice(),
    };
  }

  function readLadderSubmitApiErrors(captureId) {
    const capture = activeLadderSubmitCapture?.captureId === captureId
      ? activeLadderSubmitCapture
      : null;
    if (!capture) throw new Error('下单结果跟踪状态异常，已停止');
    return capture.apiErrors.slice();
  }

  function readLadderSubmitApiSuccesses(captureId) {
    const capture = activeLadderSubmitCapture?.captureId === captureId
      ? activeLadderSubmitCapture
      : null;
    if (!capture) throw new Error('下单结果跟踪状态异常，已停止');
    return capture.apiSuccesses.slice();
  }


  const BLOCKED_ORDER_RETENTION_MS = 60_000;
  /** Exact bodies refused by the order check; each stays refused briefly in case the page retries it. */
  const blockedOrderBodies = new Map();
  /**
   * The Option/Alt cancel batch's guard over Binance's `cancel-algoOrder` requests (see core/conditional-cancel.js).
   * A batch that ended with a click whose request was never seen keeps refusing for BLOCKED_ORDER_RETENTION_MS,
   * so a late request from that click (for example a dialog the user confirms afterwards) cannot bypass it.
   */
  let activeConditionalCancelBatch = null;

  /** Request options of the script's own account calls, which the dialog assistant must not treat as Binance's. */
  const scriptAccountRequests = new WeakSet();
  let transferBatchKey = null;
  /** A login change reloads the page, so one identity read serves every opening; a failed read is retried. */
  function readTransferBatchKey() {
    transferBatchKey ??= readUsdtRebalanceAccountKey().then(getTransferBatchKey).catch((error) => {
      transferBatchKey = null;
      throw error;
    });
    return transferBatchKey;
  }

  function getTransferBatchKey(accountKey) {
    return TRANSFER_BATCH_PREFIX + accountKey.slice(AUTOMATIC_USDT_REBALANCE_EPISODE_PREFIX.length);
  }

  const transferDialogAssistant = createTransferDialogAssistant({
    view: window,
    storage: localStorage,
    splits: TRANSFER_PREFILL_SPLITS,
    minimum: TRANSFER_MIN_SOURCE_USDT,
    readStorageKey: readTransferBatchKey,
    copy: {
      loading: () => ui(TRANSFER_DIALOG_COPY.loading),
      failed: () => ui(TRANSFER_DIALOG_COPY.failed),
    },
    onContractBreak: reportDependencyBreak('transfer-dialog'),
    runTransfer: (operation) => withAccountOperationLock('shared', operation),
    onAutoConfirmed: ignoreOrderbookClicksAfterAutoConfirm,
    onUnknownTransfer: (unknown) => {
      transferResultUnknown = unknown;
      renderTransferWarningRow(document.getElementById(TRANSFER_WARNING_ID));
    },
    onError: (error) => {
      err('划转金额未自动填写:', error);
      // A running trade keeps its own status row; the reason stays in DevTools.
      if (ladderTask || continuousLadderTask || singleOrderTask || cancelCurrentSymbolOpenOrdersTask) return;
      const message = error?.name === 'AbortError' ? 'Binance 请求超时' : (error?.message || String(error));
      setLadderStatus(combineLocalizedText([
        localizedText('划转金额未自动填写', 'Transfer amount not filled'), localizeKnownUiStatus(message),
      ], ' · '), message);
    },
  });

  (function installFetchInterceptor() {
    const originalFetch = window.fetch;
    window.fetch = function (...args) {
      let nativeCsrfToken = null;
      try {
        const extracted = extractHeadersFromFetchArgs(args);
        if (extracted) {
          cacheBncHeaders(extracted.headers);
          nativeCsrfToken = extracted.csrftoken;
        }
      } catch (error) {
        // Never interfere with Binance's own request; syncRequestHeadersContract reports what stays missing.
        bncHeaderExtractError = error;
      }
      const capture = activeLadderSubmitCapture;
      const requestUrl = getFetchRequestUrl(args);
      const orderEndpoint = getFetchRequestMethod(args) === 'POST' ? readBinanceOrderEndpoint(requestUrl) : null;
      const shouldObserveResponse = !!capture && orderEndpoint !== null;
      const requestBody = args[1]?.body;
      if (
        typeof requestBody === 'string'
        && orderEndpoint !== null
        && (blockedOrderBodies.get(requestBody) ?? 0) > Date.now()
      ) {
        // A native retry of a blocked body must not reach the exchange after the capture has ended.
        return Promise.reject(new TypeError('Order request blocked'));
      }
      if (shouldObserveResponse) {
        const check = matchCapturedOrderRequest(orderEndpoint, requestBody, capture.expectation);
        if (!check.ok) {
          // The planned order type and identity are proven before the exchange sees the request.
          capture.blockedReason = check.reason;
          if (typeof requestBody === 'string') {
            blockedOrderBodies.set(requestBody, Date.now() + BLOCKED_ORDER_RETENTION_MS);
          }
          return Promise.reject(new TypeError('Order request blocked'));
        }
        if (capture.expectation?.kind === 'taker' || capture.expectation?.kind === 'marketClick') {
          capture.clientOrderId = check.clientOrderId;
          registerTakerOrderEvidence(check.clientOrderId);
        } else if (capture.clientOrderId === null) {
          capture.clientOrderId = check.clientOrderId;
        }
      }
      // Matched by path only: the same path on another origin must not pass unguarded.
      const conditionalCancelBatch = activeConditionalCancelBatch
        && new URL(requestUrl, window.location.href).pathname === CONDITIONAL_CANCEL_PATH
        ? activeConditionalCancelBatch : null;
      let admittedAlgoId = null;
      if (conditionalCancelBatch) {
        if (conditionalCancelBatch.expiresAt !== null && conditionalCancelBatch.expiresAt <= Date.now()) {
          activeConditionalCancelBatch = null;
        } else {
          // Every method on the path is guarded; only the observed POST can be admitted.
          admittedAlgoId = getFetchRequestMethod(args) === 'POST'
            ? conditionalCancelBatch.guard.admit(requestBody)
            : conditionalCancelBatch.guard.refuse(`method ${getFetchRequestMethod(args)}`);
          if (admittedAlgoId === null) {
            conditionalCancelBatch.onRefused();
            return Promise.reject(new TypeError('Conditional cancel blocked'));
          }
        }
      }
      const send = () => originalFetch.apply(this, args);
      const request = scriptAccountRequests.has(args[1]) ? send() : transferDialogAssistant.request({
        url: requestUrl, method: getFetchRequestMethod(args), body: requestBody, send,
      });
      if (admittedAlgoId !== null) conditionalCancelBatch.onAdmitted(admittedAlgoId, request);
      if (activeCancelReceipts && getFetchRequestMethod(args) === 'POST') {
        const url = new URL(requestUrl, window.location.href);
        if (url.origin === window.location.origin && url.pathname === '/bapi/futures/v1/private/future/order/cancel-order') {
          activeCancelReceipts.observe(args[1]?.body, request);
        }
      }
      if (shouldObserveResponse) {
        trackLadderSubmitResponse(request, capture, requestUrl);
      } else if (orderEndpoint === 'placeOrder') {
        const late = claimAbandonedLadderSubmission(requestBody);
        if (late) trackLadderSubmitResponse(request, late, requestUrl);
      }
      if (nativeCsrfToken !== null) checkNativeCsrfTokenDerivation(requestUrl, nativeCsrfToken, request);
      return request;
    };
  })();

  function getBncHeaders() {
    const base = cachedBncHeaders || {};
    return {
      'content-type': 'application/json',
      ...base,
      csrftoken: readBinanceCsrfToken(document.cookie),
      'x-trace-id': crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      'x-ui-request-trace': crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    };
  }

  async function adjustLeverageApi(symbol, leverage) {
    if (!cachedBncHeaders) {
      throw new Error('币安请求头尚未就绪');
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch(
        'https://www.binance.com/bapi/futures/v1/private/future/user-data/adjustLeverage',
        {
          method: 'POST',
          headers: getBncHeaders(),
          body: JSON.stringify({ symbol, leverage }),
          credentials: 'include',
          signal: controller.signal,
        }
      );
      if (!resp.ok) throw new Error(`杠杆调整接口异常：HTTP ${resp.status}`);
      const data = await resp.json();
      if (!data.success) throw new Error(data.message || `code=${data.code}`);
      return data;
    } finally {
      window.clearTimeout(timer);
    }
  }

  function findOrderbookRow(node) {
    if (!node) return null;
    return node.closest('#futuresOrderbook .row-content');
  }

  function findClickedPriceNode(node) {
    if (!node) return null;
    const priceNode = node.closest('#futuresOrderbook .ask-light.emit-price, #futuresOrderbook .bid-light.emit-price');
    if (!priceNode) return null;
    return findOrderbookRow(priceNode) ? priceNode : null;
  }

  function findPriceNodeFromRow(row) {
    if (!row) return null;
    return row.querySelector('.ask-light.emit-price, .bid-light.emit-price');
  }

  function parsePrice(node) {
    const txt = (node.textContent || '').replace(/,/g, '').trim();
    return /^\d+(\.\d+)?$/.test(txt) ? txt : null;
  }

  function parseNumber(text) {
    if (text == null) return null;
    const n = Number(String(text).replace(/,/g, '').trim());
    return Number.isFinite(n) ? n : null;
  }

  function getOrderbookPrices(side, levels) {
    const isBid = side === 'BID';
    const selector = isBid
      ? '#futuresOrderbook .bid-light.emit-price'
      : '#futuresOrderbook .ask-light.emit-price';
    let prices = Array.from(document.querySelectorAll(selector))
      .filter((node) => isVisibleElement(node) && findOrderbookRow(node))
      .map((node) => parsePrice(node))
      .filter(Boolean);
    if (!isBid) prices = prices.reverse();

    const deduped = [];
    for (const price of prices) {
      if (!deduped.includes(price)) deduped.push(price);
      if (deduped.length >= levels) break;
    }
    return deduped;
  }

  function getBestOrderbookPrice(side) {
    return getOrderbookPrices(side, 1)[0] || null;
  }

  function getLatestTradePrices() {
    return Array.from(document.querySelectorAll('.tradew-tradelist .price.emit-price'))
      .filter((node) => isVisibleElement(node))
      .map((node) => parsePrice(node))
      .filter(Boolean);
  }

  async function waitForOrderbookPrecisionBootstrapReady(symbol, timeoutMs = ORDERBOOK_PRECISION_READY_TIMEOUT_MS) {
    const deadline = Date.now() + Math.max(0, Number(timeoutMs) || 0);
    while (!document.hidden && isFuturesTradingPage() && isCurrentObservedSymbol(symbol)) {
      const trigger = findOrderbookPrecisionTrigger();
      const bid = getOrderbookPrices('BID', 1)[0] || null;
      const ask = getOrderbookPrices('ASK', 1)[0] || null;
      if (trigger?.element && bid && ask) return trigger;
      if (Date.now() >= deadline) return null;
      await delay(ORDERBOOK_PRECISION_READY_POLL_MS);
    }
    return null;
  }

  function orderbookPrecisionSamplesKey(symbol = getCurrentSymbol()) {
    const normalizedSymbol = String(symbol || '').toUpperCase();
    return normalizedSymbol ? `${LOCAL_ORDERBOOK_PRECISION_SAMPLES_PREFIX}:${normalizedSymbol}` : null;
  }

  function readStoredOrderbookPrecisionSamples(symbol = getCurrentSymbol()) {
    const key = orderbookPrecisionSamplesKey(symbol);
    if (!key) return [];
    const parsed = parseJsonSafe(localStorage.getItem(key));
    return Array.isArray(parsed)
      ? parsed.map((sample) => normalizeDecimalString(sample)).filter((sample) => sample && isPositiveDecimalString(sample))
      : [];
  }

  function saveStoredOrderbookPrecisionSamples(symbol, samples) {
    const key = orderbookPrecisionSamplesKey(symbol);
    if (!key) return [];
    if (!Array.isArray(samples)) {
      throw new Error('最新成交价样本状态异常');
    }
    const normalizedSamples = samples
      .map((sample) => normalizeDecimalString(sample))
      .filter((sample) => sample && isPositiveDecimalString(sample));
    localStorage.setItem(key, JSON.stringify(normalizedSamples));
    return normalizedSamples;
  }

  function getOrderbookPrecisionRecommendation(symbol = getCurrentSymbol()) {
    const samples = readStoredOrderbookPrecisionSamples(symbol);
    return recommendOrderbookPrecision({
      samples,
      options: ORDERBOOK_PRECISION_CANDIDATE_OPTIONS,
    });
  }

  function isOrderbookPrecisionNumericText(text) {
    const raw = String(text || '').replace(/,/g, '').trim();
    return /^(?:\d+|\d+\.\d+|0?\.\d+)$/.test(raw) && raw.length <= 16;
  }

  function isInsideOrderbookPriceRow(node) {
    return !!node?.closest?.('#futuresOrderbook .row-content');
  }

  function findOrderbookPrecisionTrigger() {
    const tickSize = document.querySelector('#futuresOrderbook .orderbook-tickSize');
    const tickContent = tickSize?.querySelector('.tick-content') || null;
    const text = (tickContent?.textContent || tickSize?.textContent || '').trim();
    if (!tickSize || !isOrderbookPrecisionNumericText(text)) return null;
    return {
      element: tickContent || tickSize,
      value: normalizeDecimalString(text),
    };
  }

  function readCurrentOrderbookPrecisionValue() {
    return findOrderbookPrecisionTrigger()?.value || null;
  }

  function precisionPreferenceKey(symbol, mode) {
    return `jh_binance_orderbook_precision:${symbol}:${mode}`;
  }

  /** A new visit owns its own pending work, even when switching from OPEN to CLOSE and back. */
  function currentPrecisionPreferenceContext() {
    const symbol = getCurrentSymbol();
    const mode = getActiveTradeMode();
    if (!isCurrentObservedSymbol(symbol) || mode === 'UNKNOWN') {
      precisionPreferenceContext = null;
    } else if (precisionPreferenceContext?.symbol !== symbol || precisionPreferenceContext.mode !== mode) {
      precisionPreferenceContext = {
        symbol, mode, key: precisionPreferenceKey(symbol, mode), restorePending: true,
      };
    }
    return precisionPreferenceContext;
  }

  function precisionRestoreBlocked() {
    return ladderTask || continuousLadderTask || singleOrderTask || cancelCurrentSymbolOpenOrdersTask;
  }

  function restoreModePrecision() {
    const context = currentPrecisionPreferenceContext();
    if (!context?.restorePending || document.hidden || orderbookPrecisionSelectionTask
      || pendingNativePrecisionChoice || precisionRestoreBlocked()) return;
    let value = localStorage.getItem(context.key);
    if (!findOrderbookPrecisionTrigger()) return;
    if (orderbookPrecisionState.symbol !== context.symbol || !orderbookPrecisionState.nativeOptions.length) {
      queueOrderbookPrecisionOptionsLoad(context.symbol);
      return;
    }
    // Use a recommendation that is visible in the shortcut row before the legacy second-option default.
    const shortcutOptions = getOrderbookPrecisionShortcutOptions(
      orderbookPrecisionState.nativeOptions, ORDERBOOK_PRECISION_SHORTCUT_LIMIT,
    );
    const recommendation = getOrderbookPrecisionRecommendation(context.symbol);
    value ??= shortcutOptions.includes(recommendation)
      ? recommendation
      : shortcutOptions[1];
    context.restorePending = false;
    if (value && readCurrentOrderbookPrecisionValue() !== value) {
      void runOrderbookPrecisionSelectionTask(() => runSelectOrderbookPrecision(value, context, true));
    }
  }

  async function rememberNativePrecisionClick(event) {
    const option = event.isTrusted && event.target.closest?.('.bn-select-option[role="option"]');
    if (!option) return;
    const trigger = findOrderbookPrecisionTrigger();
    if (!trigger) return;
    const context = currentPrecisionPreferenceContext();
    if (!context) return;
    try {
      if (!getVisibleOrderbookPrecisionOptionNodes(trigger.element).includes(option)) return;
    } catch (error) {
      if (!(error instanceof OrderbookPrecisionDomError)) throw error;
      recordOrderbookPrecisionDomFailure(context.symbol, error);
      return;
    }
    // An explicit native choice supersedes any pending restore for this visit.
    const choice = { ...context, restorePending: false };
    precisionPreferenceContext = choice;
    const targetPrecision = readOrderbookPrecisionOptionValue(option);
    pendingNativePrecisionChoice = choice;
    try {
      await delay(0);
      const selected = await waitForOrderbookPrecisionValue({
        symbol: choice.symbol, triggerElement: trigger.element, startPrecision: trigger.value, targetPrecision,
      });
      if (selected && currentPrecisionPreferenceContext() === choice) localStorage.setItem(choice.key, targetPrecision);
    } finally {
      if (pendingNativePrecisionChoice === choice) pendingNativePrecisionChoice = null;
      scheduleRenderPanel();
    }
  }

  function handleOrderbookPrecisionChange() {
    const precision = readCurrentOrderbookPrecisionValue();
    const symbol = getCurrentSymbol();
    if (precision !== lastObservedOrderbookPrecision) {
      lastObservedOrderbookPrecision = precision;
      stopMultiplierEdit();
      ladderPanelBodySignature = '';
      scheduleRenderPanel();
    }
    const nativeOptions = readVisibleOrderbookPrecisionOptionValues();
    const previousNativeOptions = orderbookPrecisionState.symbol === symbol
      ? orderbookPrecisionState.nativeOptions
      : [];
    const nativeOptionsChanged = isCurrentObservedSymbol(symbol)
      && nativeOptions.includes(precision)
      && JSON.stringify(nativeOptions) !== JSON.stringify(previousNativeOptions);
    if (nativeOptionsChanged) {
      orderbookPrecisionState = {
        ...orderbookPrecisionState,
        symbol,
        nativeOptions,
        nativeOptionsStatus: null,
      };
      scheduleRenderPanel();
    }
  }

  const reportOrderbookPrecisionBreak = reportDependencyBreak('orderbook-precision');
  let orderbookPrecisionBreakReported = false;

  function recordOrderbookPrecisionDomFailure(symbol, error) {
    if (error.structural && !orderbookPrecisionBreakReported) {
      orderbookPrecisionBreakReported = true;
      reportOrderbookPrecisionBreak({ reason: 'precision-menu', detail: error.message });
    }
    if (!isCurrentObservedSymbol(symbol)) return;
    orderbookPrecisionState = {
      ...orderbookPrecisionState,
      symbol,
      nativeOptions: [],
      nativeOptionsStatus: error.message,
    };
    scheduleRenderPanel();
  }

  function stopOrderbookPrecisionObserver() {
    if (orderbookPrecisionObserver) {
      orderbookPrecisionObserver.disconnect();
      orderbookPrecisionObserver = null;
    }
    orderbookPrecisionObserverRoot = null;
    lastObservedOrderbookPrecision = null;
  }

  function ensureOrderbookPrecisionObserver() {
    if (document.hidden || !isFuturesTradingPage()) return;
    // Native text can be temporarily empty while this same precision root updates.
    const root = document.querySelector('#futuresOrderbook .orderbook-tickSize');
    if (!root) {
      if (orderbookPrecisionObserverRoot) stopOrderbookPrecisionObserver();
      return;
    }
    if (orderbookPrecisionObserver && orderbookPrecisionObserverRoot === root && root.isConnected) return;

    stopOrderbookPrecisionObserver();
    orderbookPrecisionObserverRoot = root;
    lastObservedOrderbookPrecision = readCurrentOrderbookPrecisionValue();
    orderbookPrecisionObserver = new MutationObserver(() => {
      const symbol = getCurrentSymbol();
      try {
        handleOrderbookPrecisionChange();
      } catch (error) {
        if (!(error instanceof OrderbookPrecisionDomError)) throw error;
        recordOrderbookPrecisionDomFailure(symbol, error);
      }
    });
    orderbookPrecisionObserver.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  }

  function readOrderbookPrecisionOptionValue(node) {
    if (!node) return null;
    const item = node.matches?.('.bn-select-option[role="option"]')
      ? node
      : node.closest?.('.bn-select-option[role="option"]');
    const textNode = item?.querySelector('span') || node;
    return normalizeDecimalString(textNode?.textContent || '');
  }

  function getVisibleOrderbookPrecisionOverlay(triggerElement = findOrderbookPrecisionTrigger()?.element) {
    return findNativeOrderbookPrecisionOverlay(triggerElement, isVisibleElement);
  }

  function getVisibleOrderbookPrecisionOptionNodes(triggerElement = findOrderbookPrecisionTrigger()?.element) {
    const overlay = getVisibleOrderbookPrecisionOverlay(triggerElement);
    if (!overlay) return [];
    return Array.from(overlay.querySelectorAll('.bn-select-option[role="option"]'))
      .filter((node) => node.closest('.bn-select-overlay') === overlay)
      .filter((node) => isVisibleElement(node))
      .filter((node) => isOrderbookPrecisionNumericText(readOrderbookPrecisionOptionValue(node)));
  }

  function readVisibleOrderbookPrecisionOptionValues(triggerElement = findOrderbookPrecisionTrigger()?.element) {
    const values = new Set();
    for (const node of getVisibleOrderbookPrecisionOptionNodes(triggerElement)) {
      const value = readOrderbookPrecisionOptionValue(node);
      if (value) values.add(value);
    }
    return Array.from(values);
  }

  function findVisibleOrderbookPrecisionOption(value, triggerElement = findOrderbookPrecisionTrigger()?.element) {
    const normalized = normalizeDecimalString(value);
    if (!normalized) return null;
    return getVisibleOrderbookPrecisionOptionNodes(triggerElement)
      .find((node) => readOrderbookPrecisionOptionValue(node) === normalized) || null;
  }

  async function waitForVisibleOrderbookPrecisionOptions(triggerElement, timeoutMs = ORDERBOOK_PRECISION_OPTION_WAIT_MS) {
    const deadline = Date.now() + Math.max(0, Number(timeoutMs) || 0);
    while (!document.hidden && isFuturesTradingPage()) {
      if (getVisibleOrderbookPrecisionOptionNodes(triggerElement).length) return true;
      if (Date.now() >= deadline) return false;
      await delay(50);
    }
    return false;
  }

  async function openOrderbookPrecisionOptions(triggerElement) {
    if (!triggerElement || !triggerElement.isConnected) return false;
    if (getVisibleOrderbookPrecisionOptionNodes(triggerElement).length) return true;
    const clickTarget = triggerElement.closest?.('.bn-tooltips-ele');
    if (
      !triggerElement.matches?.('.tick-content')
      || !clickTarget
      || !clickTarget.closest('#futuresOrderbook .orderbook-tickSize')
      || isInsideOrderbookPriceRow(clickTarget)
    ) return false;
    await delay(0);
    if (!triggerElement.isConnected || !clickTarget.isConnected) return false;
    if (!clickDomTarget(clickTarget)) return false;
    return waitForVisibleOrderbookPrecisionOptions(triggerElement);
  }

  async function ensureVisibleOrderbookPrecisionOptions(triggerElement) {
    const currentOptions = getVisibleOrderbookPrecisionOptionNodes(triggerElement);
    if (currentOptions.length) return currentOptions;
    if (!await openOrderbookPrecisionOptions(triggerElement)) return [];
    return getVisibleOrderbookPrecisionOptionNodes(triggerElement);
  }

  async function waitForOrderbookPrecisionMenuState(triggerElement, open, timeoutMs = ORDERBOOK_PRECISION_OPTION_WAIT_MS) {
    const deadline = Date.now() + Math.max(0, Number(timeoutMs) || 0);
    while (!document.hidden && isFuturesTradingPage()) {
      if (isNativeOrderbookPrecisionMenuOpen(triggerElement) === open) return true;
      if (Date.now() >= deadline) return false;
      await delay(50);
    }
    return isNativeOrderbookPrecisionMenuOpen(triggerElement) === open;
  }

  async function closeOrderbookPrecisionOptions(triggerElement, waitForLateOpen = false) {
    if (!triggerElement?.isConnected) return true;
    if (waitForLateOpen && !isNativeOrderbookPrecisionMenuOpen(triggerElement)) {
      await waitForOrderbookPrecisionMenuState(triggerElement, true);
    }
    if (!isNativeOrderbookPrecisionMenuOpen(triggerElement)) return true;
    if (findOrderbookPrecisionTrigger()?.element !== triggerElement) return false;
    // Closing the captured trigger must not invoke a native option's onSelect handler.
    const toggleTarget = triggerElement.closest('.bn-select-trigger');
    if (!toggleTarget || !isVisibleElement(toggleTarget) || !clickDomTarget(toggleTarget)) return false;
    return waitForOrderbookPrecisionMenuState(triggerElement, false);
  }

  async function waitForOrderbookPrecisionValue(options, timeoutMs = ORDERBOOK_PRECISION_OPTION_WAIT_MS) {
    const { symbol, triggerElement, startPrecision, targetPrecision } = options;
    const deadline = Date.now() + Math.max(0, Number(timeoutMs) || 0);
    while (!document.hidden && isFuturesTradingPage()) {
      // A dispatched click may commit after a mode switch. Let it settle before the next restore.
      if (!isCurrentObservedSymbol(symbol) || !triggerElement.isConnected) return false;
      const trigger = findOrderbookPrecisionTrigger();
      if (trigger && trigger.element !== triggerElement) return false;
      const current = trigger?.value;
      if (current === targetPrecision) return true;
      if (current && current !== startPrecision) return false;
      if (Date.now() >= deadline) return false;
      await delay(50);
    }
    return false;
  }

  function renderOrderbookPrecisionShortcut(value, current, recommendation, disabled) {
    const selected = value === current;
    const recommended = value === recommendation;
    const disabledAttrs = disabled ? ' disabled aria-disabled="true"' : '';
    const title = disabled
      ? ui(localizedText('价格精度暂不可调整', 'Precision is temporarily unavailable'))
      : selected && recommended
        ? ui(localizedText(`当前且推荐的价格精度 ${value}`, `Current and recommended precision: ${value}`))
        : selected
        ? ui(localizedText(`当前价格精度 ${value}`, `Current precision: ${value}`))
        : recommended
          ? ui(localizedText(`推荐价格精度 ${value}`, `Recommended precision: ${value}`))
          : ui(localizedText(`切换到价格精度 ${value}`, `Switch to precision ${value}`));
    const activeStyle = selected
      ? `border-color:var(--color-PrimaryYellow);background:var(--color-BadgeBg);color:${PRIMARY_EMPHASIS_COLOR};font-weight:${PRIMARY_EMPHASIS_FONT_WEIGHT};`
      : NEUTRAL_CONTROL_STYLE;
    const recommendationMarker = recommended
      ? `<span aria-hidden="true" style="position:absolute;top:3px;right:3px;width:6px;height:6px;border-radius:50%;background:var(--color-PrimaryYellow);box-shadow:0 0 0 1px ${BINANCE_THEME.surface};"></span>`
      : '';
    const ariaLabel = ui(localizedText(
      `切换价格精度到 ${value}${recommended ? '，推荐档位' : ''}`,
      `Switch precision to ${value}${recommended ? ', recommended' : ''}`,
    ));
    return `<button type="button" data-orderbook-precision-value="${value}"${disabledAttrs} aria-pressed="${selected}" aria-label="${ariaLabel}" title="${title}" style="position:relative;box-sizing:border-box;width:100%;min-width:0;height:32px;padding:0;border-radius:6px;border:1px solid ${CONTROL_BORDER_COLOR};font-size:12px;line-height:30px;white-space:nowrap;overflow:hidden;cursor:pointer;${activeStyle}">${recommendationMarker}${formatOrderbookPrecisionShortcutLabel(value)}</button>`;
  }

  function renderOrderbookPrecisionShortcutSlots(options, current, recommendation, disabled, emptyLabel) {
    if (!options.length) {
      return [`<span data-orderbook-precision-status="true" role="status" style="grid-column:span 4;min-width:0;color:${MUTED_TEXT_COLOR};font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${emptyLabel}</span>`];
    }
    const slots = options.map((value) => (
      renderOrderbookPrecisionShortcut(value, current, recommendation, disabled)
    ));
    while (slots.length < ORDERBOOK_PRECISION_SHORTCUT_LIMIT) {
      slots.push('<span aria-hidden="true" style="height:32px;visibility:hidden;"></span>');
    }
    return slots;
  }

  function renderOrderbookPrecisionRefreshButton(symbol, disabled) {
    const feedbackState = orderbookPrecisionRefreshFeedback.symbol === symbol
      ? orderbookPrecisionRefreshFeedback.state
      : 'idle';
    const feedback = feedbackState === 'success'
      ? {
          label: PANEL_COPY.status.precisionUpdated,
          color: 'var(--color-Buy)',
          icon: '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:17px;height:17px;fill:currentColor;"><path d="m9.55 16.6-4.25-4.25 1.4-1.4 2.85 2.85 7.75-7.75 1.4 1.4Z"></path></svg>',
        }
      : feedbackState === 'retry'
        ? {
            label: PANEL_COPY.status.precisionInsufficient,
            color: 'var(--color-PrimaryYellow)',
            icon: '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:17px;height:17px;fill:currentColor;"><path d="M11 6h2v8h-2V6Zm0 10h2v2h-2v-2Z"></path></svg>',
          }
        : {
            label: formatPrecisionRefreshTooltip(ORDERBOOK_PRECISION_INITIAL_TRADE_LIMIT),
            color: CONTROL_TEXT_COLOR,
            icon: '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:16px;height:16px;fill:currentColor;"><path d="M19.5 7.2A8 8 0 1 0 20 15h-2.25a6 6 0 1 1-.1-5.8L15 12h7V5l-2.5 2.2Z"></path></svg>',
          };
    const disabledAttrs = disabled ? ' disabled aria-disabled="true"' : '';
    const feedbackLabel = ui(feedback.label);
    return `<button type="button" data-orderbook-precision-refresh="true" data-orderbook-precision-refresh-state="${feedbackState}"${disabledAttrs} title="${feedbackLabel}" aria-label="${feedbackLabel}" aria-live="polite" style="width:32px;height:32px;padding:0;border-radius:6px;border:1px solid ${CONTROL_BORDER_COLOR};display:flex;align-items:center;justify-content:center;${NEUTRAL_CONTROL_STYLE}color:${feedback.color};">${feedback.icon}</button>`;
  }

  function showOrderbookPrecisionRefreshFeedback(symbol, state) {
    if (!['success', 'retry'].includes(state)) {
      throw new Error(`价格精度刷新反馈状态异常：${state}`);
    }
    if (orderbookPrecisionRefreshFeedbackTimer !== null) {
      window.clearTimeout(orderbookPrecisionRefreshFeedbackTimer);
    }
    orderbookPrecisionRefreshFeedback = { symbol, state };
    refreshOrderbookPrecisionRecommendation();
    orderbookPrecisionRefreshFeedbackTimer = window.setTimeout(() => {
      orderbookPrecisionRefreshFeedbackTimer = null;
      if (
        orderbookPrecisionRefreshFeedback.symbol !== symbol
        || orderbookPrecisionRefreshFeedback.state !== state
      ) return;
      orderbookPrecisionRefreshFeedback = { symbol, state: 'idle' };
      refreshOrderbookPrecisionRecommendation();
    }, ORDERBOOK_PRECISION_REFRESH_FEEDBACK_MS);
  }

  function refreshOrderbookPrecisionRecommendation(panel = document.getElementById(PANEL_ID)) {
    const el = panel?.querySelector?.(`#${ORDERBOOK_PRECISION_RECOMMENDATION_ID}`);
    if (!el) return;

    const symbol = getCurrentSymbol();
    if (!symbol) {
      el.textContent = '';
      return;
    }

    const samples = readStoredOrderbookPrecisionSamples(symbol);
    const recommendation = recommendOrderbookPrecision({
      samples,
      options: ORDERBOOK_PRECISION_CANDIDATE_OPTIONS,
    });
    const current = readCurrentOrderbookPrecisionValue();
    const existingStatus = orderbookPrecisionState.symbol === symbol ? orderbookPrecisionState.status : null;
    const status = recommendation
      ? 'ready'
      : existingStatus && existingStatus !== 'ready'
        ? existingStatus
        : PANEL_COPY.status.precisionInsufficient;
    orderbookPrecisionState = {
      ...orderbookPrecisionState,
      symbol,
      samples,
      recommendation,
      current,
      status,
    };

    const selectionBusy = Boolean(orderbookPrecisionSelectionTask || pendingNativePrecisionChoice);
    const controlsBusy = selectionBusy;
    const nativeOptions = orderbookPrecisionState.symbol === symbol
      ? orderbookPrecisionState.nativeOptions
      : [];
    const shortcutOptions = getOrderbookPrecisionShortcutOptions(
      nativeOptions,
      ORDERBOOK_PRECISION_SHORTCUT_LIMIT
    );
    if (!nativeOptions.length) queueOrderbookPrecisionOptionsLoad(symbol);
    const canRefresh = !controlsBusy;
    const emptyPrecisionLabel = ui(selectionBusy
      ? PANEL_COPY.state.loadingPrecisionOptions
      : orderbookPrecisionState.nativeOptionsStatus
        ? PANEL_COPY.status.precisionOptionsUnavailable
        : PANEL_COPY.state.waitingPrecisionOptions);
    const recommendationHtml = [
      '<div style="margin-top:10px;">',
      `<div style="display:grid;grid-template-columns:${OPTION_LABEL_COLUMN_WIDTH[activeUiLocale]}px repeat(4,minmax(0,1fr)) 32px;align-items:center;gap:4px;height:32px;overflow:hidden;">`,
      `<span title="${ui(PANEL_COPY.tooltip.pricePrecision)}" style="color:${MUTED_TEXT_COLOR};font-size:13px;white-space:nowrap;cursor:help;">${ui(PANEL_COPY.field.pricePrecision)}</span>`,
      ...renderOrderbookPrecisionShortcutSlots(shortcutOptions, current, recommendation, controlsBusy, emptyPrecisionLabel),
      renderOrderbookPrecisionRefreshButton(symbol, !canRefresh),
      '</div>',
      '</div>',
    ].join('');
    if (el.innerHTML !== recommendationHtml) {
      el.innerHTML = recommendationHtml;
    }
  }

  /**
   * Accepts a native precision snapshot only when the current trigger, displayed value, and menu agree.
   * Binance updates those nodes separately during SPA symbol switches, so each bounded attempt re-resolves
   * the trigger instead of committing a transient option list from the previous symbol.
   */
  async function waitForStableOrderbookPrecisionOptions(symbol, timeoutMs = ORDERBOOK_PRECISION_READY_TIMEOUT_MS) {
    const deadline = Date.now() + Math.max(0, Number(timeoutMs) || 0);
    let lastPrecision = null;
    while (!document.hidden && isFuturesTradingPage() && isCurrentObservedSymbol(symbol)) {
      const remainingMs = Math.max(0, deadline - Date.now());
      const trigger = await waitForOrderbookPrecisionBootstrapReady(symbol, remainingMs);
      if (!trigger?.element) return { status: '订单簿尚未就绪' };
      const tickSize = trigger.element.closest('.orderbook-tickSize');
      const startPrecision = trigger.value;
      lastPrecision = startPrecision;
      const optionsInitiallyVisible = getVisibleOrderbookPrecisionOptionNodes(trigger.element).length > 0;
      let snapshot = null;
      let closed = true;
      try {
        const options = await ensureVisibleOrderbookPrecisionOptions(trigger.element);
        if (!isCurrentObservedSymbol(symbol)) return null;
        const currentTrigger = findOrderbookPrecisionTrigger();
        const values = readVisibleOrderbookPrecisionOptionValues(trigger.element);
        if (
          trigger.element.isConnected
          && currentTrigger?.element === trigger.element
          && currentTrigger.value === startPrecision
          && options.length > 0
          && values.includes(startPrecision)
        ) snapshot = { precision: startPrecision, values };
      } finally {
        if (!optionsInitiallyVisible) {
          closed = await closeOrderbookPrecisionOptions(trigger.element, true);
        }
      }
      if (!closed) return { status: '无法关闭价格精度下拉' };
      const settledTrigger = findOrderbookPrecisionTrigger();
      if (
        snapshot
        && isCurrentObservedSymbol(symbol)
        && trigger.element.isConnected
        && tickSize?.isConnected
        && settledTrigger?.element === trigger.element
        && settledTrigger.element.closest('.orderbook-tickSize') === tickSize
        && settledTrigger.value === startPrecision
      ) return snapshot;
      if (Date.now() >= deadline) break;
      await delay(ORDERBOOK_PRECISION_READY_POLL_MS);
    }
    if (!isCurrentObservedSymbol(symbol)) return null;
    return {
      status: lastPrecision
        ? `未找到当前价格精度 ${lastPrecision} 的选项`
        : '订单簿尚未就绪',
    };
  }

  async function runLoadOrderbookPrecisionOptions() {
    const symbol = getCurrentSymbol();
    if (!isCurrentObservedSymbol(symbol)) return false;
    const snapshot = await waitForStableOrderbookPrecisionOptions(symbol);
    if (!snapshot || !isCurrentObservedSymbol(symbol)) return false;
    if (!snapshot.values?.length) {
      orderbookPrecisionState = {
        ...orderbookPrecisionState,
        nativeOptionsStatus: snapshot.status,
      };
      scheduleRenderPanel();
      return false;
    }
    orderbookPrecisionState = {
      ...orderbookPrecisionState,
      symbol,
      current: snapshot.precision,
      nativeOptions: snapshot.values,
      nativeOptionsStatus: null,
    };
    scheduleRenderPanel();
    return true;
  }

  async function runSelectOrderbookPrecision(targetPrecision, context, restoring = false) {
    const trigger = findOrderbookPrecisionTrigger();
    if (!context || !trigger || currentPrecisionPreferenceContext() !== context) return false;
    const startPrecision = trigger.value;
    if (targetPrecision === startPrecision) return true;
    const initiallyOpen = isNativeOrderbookPrecisionMenuOpen(trigger.element);
    let clicked = false;
    try {
      await ensureVisibleOrderbookPrecisionOptions(trigger.element);
      if (currentPrecisionPreferenceContext() !== context) return false;
      const current = findOrderbookPrecisionTrigger();
      if (current?.element !== trigger.element || (restoring && precisionRestoreBlocked())) {
        context.restorePending = restoring;
        return false;
      }
      if (current.value !== startPrecision) return false;
      const values = readVisibleOrderbookPrecisionOptionValues(trigger.element);
      if (!values.includes(startPrecision)) {
        orderbookPrecisionState = { ...orderbookPrecisionState, status: '读取价格精度选项失败' };
        return false;
      }
      orderbookPrecisionState = { ...orderbookPrecisionState, symbol: context.symbol, nativeOptions: values, nativeOptionsStatus: null };
      const option = findVisibleOrderbookPrecisionOption(targetPrecision, trigger.element);
      if (!option) {
        orderbookPrecisionState = { ...orderbookPrecisionState, status: `未找到快捷精度 ${targetPrecision}` };
        return false;
      }
      clicked = clickDomTarget(option);
      const selected = clicked && await waitForOrderbookPrecisionValue({
        symbol: context.symbol, triggerElement: trigger.element, startPrecision, targetPrecision,
      });
      if (currentPrecisionPreferenceContext() !== context) return false;
      if (!selected) {
        orderbookPrecisionState = { ...orderbookPrecisionState, status: `价格精度未切换到 ${targetPrecision}` };
        return false;
      }
      orderbookPrecisionState = { ...orderbookPrecisionState, current: targetPrecision, status: 'ready' };
      return true;
    } finally {
      if (!clicked && !initiallyOpen) await closeOrderbookPrecisionOptions(trigger.element);
    }
  }

  async function runOrderbookPrecisionSelectionTask(operation) {
    if (orderbookPrecisionSelectionTask) return orderbookPrecisionSelectionTask;
    const symbol = getCurrentSymbol();
    const task = operation();
    orderbookPrecisionSelectionTask = task;
    scheduleRenderPanel();
    try {
      return await task;
    } catch (error) {
      if (!(error instanceof OrderbookPrecisionDomError)) throw error;
      recordOrderbookPrecisionDomFailure(symbol, error);
      return false;
    } finally {
      if (orderbookPrecisionSelectionTask === task) orderbookPrecisionSelectionTask = null;
      scheduleRenderPanel();
    }
  }

  function selectOrderbookPrecision(value) {
    const targetPrecision = normalizeDecimalString(value);
    if (!targetPrecision || !isPositiveDecimalString(targetPrecision)) {
      throw new Error(`无效的价格精度快捷值: ${value}`);
    }
    return runOrderbookPrecisionSelectionTask(async () => {
      const context = currentPrecisionPreferenceContext();
      if (!context) return false;
      context.restorePending = false;
      const selected = await runSelectOrderbookPrecision(targetPrecision, context);
      if (selected && currentPrecisionPreferenceContext() === context) localStorage.setItem(context.key, targetPrecision);
      return selected;
    });
  }

  function queueOrderbookPrecisionOptionsLoad(symbol, force = false) {
    if (
      !isCurrentObservedSymbol(symbol)
      || document.hidden
      || (!force && orderbookPrecisionOptionsLoadAttemptedSymbol === symbol)
      || orderbookPrecisionOptionsLoadRequestedSymbol === symbol
      || orderbookPrecisionSelectionTask
      || !findOrderbookPrecisionTrigger()?.element
    ) return;
    orderbookPrecisionOptionsLoadRequestedSymbol = symbol;
    window.setTimeout(async () => {
      try {
        if (!isCurrentObservedSymbol(symbol) || document.hidden || orderbookPrecisionSelectionTask) return;
        orderbookPrecisionOptionsLoadAttemptedSymbol = symbol;
        orderbookPrecisionState = {
          ...orderbookPrecisionState,
          symbol,
          nativeOptionsStatus: '读取档位',
        };
        scheduleRenderPanel();
        await runOrderbookPrecisionSelectionTask(runLoadOrderbookPrecisionOptions);
      } catch (error) {
        err('读取原生订单簿缩放档位失败:', error);
        if (isCurrentObservedSymbol(symbol)) {
          orderbookPrecisionState = {
            ...orderbookPrecisionState,
            nativeOptionsStatus: '读取价格精度选项失败',
          };
          scheduleRenderPanel();
        }
      } finally {
        if (
          document.hidden
          && orderbookPrecisionOptionsLoadAttemptedSymbol === symbol
        ) orderbookPrecisionOptionsLoadAttemptedSymbol = null;
        if (orderbookPrecisionOptionsLoadRequestedSymbol === symbol) {
          orderbookPrecisionOptionsLoadRequestedSymbol = null;
        }
        scheduleRenderPanel();
      }
    }, 0);
  }

  function refreshOrderbookPrecisionSamplesNow() {
    const symbol = getCurrentSymbol();
    if (!symbol || !isCurrentObservedSymbol(symbol)) {
      orderbookPrecisionState = {
        ...orderbookPrecisionState,
        symbol,
        status: '未识别当前交易对',
      };
      scheduleRenderPanel();
      return;
    }
    const {
      samples: latestSamples,
      recommendation,
    } = recommendOrderbookPrecisionWithExpandingWindow({
      prices: getLatestTradePrices(),
      options: ORDERBOOK_PRECISION_CANDIDATE_OPTIONS,
      initialLimit: ORDERBOOK_PRECISION_INITIAL_TRADE_LIMIT,
      expansionStep: ORDERBOOK_PRECISION_TRADE_EXPANSION_STEP,
      minSamples: ORDERBOOK_PRECISION_MIN_EFFECTIVE_MOVES,
    });
    const samples = saveStoredOrderbookPrecisionSamples(symbol, latestSamples);
    orderbookPrecisionState = {
      ...orderbookPrecisionState,
      symbol,
      samples,
      recommendation,
      current: readCurrentOrderbookPrecisionValue(),
      status: recommendation ? 'ready' : PANEL_COPY.status.precisionInsufficient,
    };
    const currentPrecision = orderbookPrecisionState.current;
    if (!orderbookPrecisionState.nativeOptions.length) {
      queueOrderbookPrecisionOptionsLoad(symbol, true);
    }
    refreshOrderbookPrecisionRecommendation();
    showOrderbookPrecisionRefreshFeedback(symbol, recommendation ? 'success' : 'retry');
    scheduleRenderPanel();
    if (recommendation && recommendation !== currentPrecision) {
      void selectOrderbookPrecision(recommendation).catch((error) => {
        err('自动应用推荐价格精度失败:', error);
      });
    }
  }

  function getBufferedMakerPrices(side, levels, ladderStep = DEFAULT_LADDER_STEP, lastMakerPrice = null) {
    const step = Math.max(LADDER_STEP_MIN, Math.min(Number(ladderStep) || DEFAULT_LADDER_STEP, LADDER_STEP_MAX));
    const requiredDepth = LADDER_MAKER_BUFFER_LEVELS + (levels - 1) * step + 1;
    const prices = getOrderbookPrices(side, lastMakerPrice === null ? requiredDepth : Infinity);
    return planBufferedMakerPrices({
      prices,
      side,
      levels,
      ladderStep: step,
      bufferLevels: LADDER_MAKER_BUFFER_LEVELS,
      defaultStep: DEFAULT_LADDER_STEP,
      minStep: LADDER_STEP_MIN,
      maxStep: LADDER_STEP_MAX,
      lastMakerPrice,
    });
  }

  function getLadderActionSpec(actionType) {
    const spec = getLadderActionSpecData(actionType);
    if (!spec) return null;
    const buttonGetters = {
      OPEN_LONG: findOpenLongButton,
      OPEN_SHORT: findOpenShortButton,
      CLOSE_LONG: findCloseLongButton,
      CLOSE_SHORT: findCloseShortButton,
    };
    const statusLabels = {
      OPEN_LONG: PANEL_COPY.action.openLong,
      OPEN_SHORT: PANEL_COPY.action.openShort,
      CLOSE_LONG: PANEL_COPY.action.closeLong,
      CLOSE_SHORT: PANEL_COPY.action.closeShort,
    };
    return {
      ...spec,
      statusLabel: statusLabels[actionType],
      buttonGetter: buttonGetters[actionType],
    };
  }

  function localizedActionStatus(label, zhCN, en) {
    return localizedText(
      `${formatLocalizedText(label, 'zh-CN')}${zhCN}`,
      `${formatLocalizedText(label, 'en')}${en}`,
    );
  }

  function localizedContinuousAction(label) {
    return localizedText(
      `连续${formatLocalizedText(label, 'zh-CN')}`,
      `Continuous ${formatLocalizedText(label, 'en')}`,
    );
  }

  function findTradeModeTabByMode(mode) {
    const tabs = document.querySelectorAll(
      '#position-direction [role="tab"], .bn-tabs__buySell [role="tab"], [role="tab"].bn-tab__buySell'
    );
    return Array.from(tabs).find((tab) => parseTradeModeLabel(tab.textContent) === mode) || null;
  }

  function findPostOnlyOrderTab() {
    return findVisibleTradeScopeElement('[role="tab"]', (tab) => {
      const text = (tab.textContent || '').trim();
      const key = String(tab.getAttribute('data-tab-key') || '').toUpperCase();
      return key === BINANCE_POST_ONLY_ORDER_TYPE
        && includesBinancePageText(text, BINANCE_PAGE_TEXT.postOnly);
    });
  }

  async function activateTradeMode(mode) {
    if (getActiveTradeMode() === mode) return true;
    const tab = findTradeModeTabByMode(mode);
    if (!tab) return false;
    const mutationRoot = getTradeMutationRoot();
    tab.click();
    const activeMode = await waitForTradeFormMutationState(
      mutationRoot,
      () => (getActiveTradeMode() === mode ? mode : null),
      TRADE_UI_STATE_TIMEOUT_MS,
    );
    invalidateTradeButtonCache();
    scheduleRenderPanel();
    return activeMode === mode;
  }

  async function ensurePostOnlyOrderType() {
    if (isPostOnlyOrderTypeActive()) return true;

    const tab = findPostOnlyOrderTab();
    // Picking another type in the menu replaces the Post Only tab with that type.
    if (!tab) return selectOrderTypeMenuOption(ORDER_TYPE_MENU_OPTION.postOnly, BINANCE_POST_ONLY_ORDER_TYPE);
    const mutationRoot = getTradeMutationRoot();
    tab.click();
    const active = await waitForTradeFormMutationState(
      mutationRoot,
      () => (isPostOnlyOrderTypeActive() ? true : null),
      TRADE_UI_STATE_TIMEOUT_MS,
    );
    invalidateTradeButtonCache();
    return active === true;
  }

  function reportOrderTypeMenuBreak(reason, detail = null) {
    if (reportedOrderTypeMenuBreaks.has(reason)) return;
    reportedOrderTypeMenuBreaks.add(reason);
    reportDependencyBreak('order-type-menu')({ reason, detail });
  }

  function findOrderTypeTabList() {
    const marketTab = findMarketOrderTab();
    return marketTab ? findOrderTypeTabListDom(marketTab) : null;
  }

  /**
   * React can render the order form in steps, so only a shape that is still unrecognized after a grace
   * period is a changed dependency; a single unrecognized render is not.
   */
  function noteOrderTypeTabsRecognized(recognized) {
    if (recognized) {
      window.clearTimeout(orderTypeTabsRecheckTimer);
      orderTypeTabsRecheckTimer = 0;
      return;
    }
    if (orderTypeTabsRecheckTimer) return;
    orderTypeTabsRecheckTimer = window.setTimeout(() => {
      orderTypeTabsRecheckTimer = 0;
      ensureOrderTypeTabs({ recheck: true });
    }, ORDER_TYPE_TABS_RECHECK_MS);
  }

  function findOpenOrderTypeMenu(slot) {
    const menu = slot.isConnected ? findOrderTypeMenuDom(slot) : null;
    return menu && isVisibleElement(menu) ? menu : null;
  }

  /**
   * Opens the hover menu and picks one type; Binance closes the menu after the pick. The menu opens on a
   * Binance timer: two to three seconds in a visible tab and up to 14 s in a hidden one (2026-12-18), so a
   * menu that does not open in time is a slow page, not a changed dependency. A menu without the option is.
   * The open menu hides its Conditional option, which the fixed button still picks.
   */
  async function selectOrderTypeMenuOption(testId, expectedKey) {
    const tabList = findOrderTypeTabList();
    const slot = tabList ? findOrderTypeMenuSlotDom(tabList) : null;
    if (!slot) {
      reportOrderTypeMenuBreak('slot-not-found');
      return false;
    }
    if (!hoverOrderTypeMenuSlotDom(slot, true)) {
      reportOrderTypeMenuBreak('slot-not-found', 'trigger');
      return false;
    }
    const deadline = Date.now() + ORDER_TYPE_MENU_TIMEOUT_MS;
    let menu = findOpenOrderTypeMenu(slot);
    while (!menu && Date.now() < deadline) {
      await delay(ORDER_TYPE_MENU_POLL_MS);
      menu = findOpenOrderTypeMenu(slot);
    }
    const option = menu ? findOrderTypeMenuOptionDom(menu, testId) : null;
    if (!option) {
      if (slot.isConnected) hoverOrderTypeMenuSlotDom(slot, false);
      if (menu) reportOrderTypeMenuBreak('option-not-found', testId);
      return false;
    }
    const mutationRoot = getTradeMutationRoot();
    option.click();
    const active = await waitForTradeFormMutationState(
      mutationRoot,
      () => (getCurrentOrderType() === expectedKey ? true : null),
      TRADE_UI_STATE_TIMEOUT_MS,
    );
    if (slot.isConnected) hoverOrderTypeMenuSlotDom(slot, false);
    invalidateTradeButtonCache();
    return active === true;
  }

  function reportOrderTypeSwitch(selected, failureText) {
    if (!selected) setLadderStatus(failureText);
  }

  /** Returns false when the form shows a Market tab whose order type tabs are not recognized. */
  function syncOrderTypeTabLayout() {
    // A Market tab outside a tab list means the form's structure changed.
    if (!orderTypeTabList?.isConnected) return !findMarketOrderTab();
    const button = syncOrderTypeTabsDom(orderTypeTabList, {
      conditionalLabel: ui(ORDER_TYPE_COPY.conditional),
      postOnlyLabel: ui(ORDER_TYPE_COPY.postOnly),
      onConditionalClick: () => {
        // Picking it again could reset a conditional order being filled in.
        if (getCurrentOrderType() === 'CONDITIONAL') return;
        void selectOrderTypeMenuOption(ORDER_TYPE_MENU_OPTION.conditional, 'CONDITIONAL')
          .then((selected) => reportOrderTypeSwitch(selected, ORDER_TYPE_COPY.conditionalFailed));
      },
    });
    return !!button;
  }

  /** A slot holding Conditional reads as Post Only, so a click on it switches to Post Only. */
  function handleOrderTypeSlotClick(event) {
    const slot = event.target.closest?.(`[${ORDER_TYPE_SLOT_ATTR}]`);
    if (!slot || !orderTypeSlotHoldsConditional(slot)) return;
    event.preventDefault();
    event.stopPropagation();
    void ensurePostOnlyOrderType().then((selected) => reportOrderTypeSwitch(selected, ORDER_TYPE_COPY.postOnlyFailed));
  }

  async function markOpenOrderTypeMenu(slot) {
    const deadline = Date.now() + ORDER_TYPE_MENU_TIMEOUT_MS;
    while (slot.isConnected) {
      const menu = findOrderTypeMenuDom(slot);
      if (menu && isVisibleElement(menu)) {
        markOrderTypeMenuDom(menu);
        return;
      }
      if (Date.now() >= deadline) return;
      await delay(ORDER_TYPE_MENU_POLL_MS);
    }
  }

  function handleOrderTypeSlotHover(event) {
    const slot = event.target.closest?.(`[${ORDER_TYPE_SLOT_ATTR}]`);
    if (!slot || orderTypeMenuDecoration) return;
    orderTypeMenuDecoration = markOpenOrderTypeMenu(slot).finally(() => {
      orderTypeMenuDecoration = null;
    });
  }

  function ensureOrderTypeTabs({ recheck = false } = {}) {
    const tabList = findOrderTypeTabList();
    if (tabList !== orderTypeTabList) {
      orderTypeTabsObserver?.disconnect();
      orderTypeTabsObserver = null;
      orderTypeTabList = tabList;
      if (tabList) {
        tabList.addEventListener('click', handleOrderTypeSlotClick, true);
        tabList.addEventListener('mouseover', handleOrderTypeSlotHover);
        orderTypeTabsObserver = new MutationObserver(() => noteOrderTypeTabsRecognized(syncOrderTypeTabLayout()));
        orderTypeTabsObserver.observe(tabList, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: ['aria-selected', 'data-tab-key'],
        });
      }
    }
    const recognized = syncOrderTypeTabLayout();
    if (recheck && !recognized) reportOrderTypeMenuBreak('tabs-not-recognized');
    else noteOrderTypeTabsRecognized(recognized);
  }

  function readOpenableQtyForSide(side) {
    const { longQty, shortQty } = readOpenableQty();
    return { qty: side === 'LONG' ? longQty : shortQty };
  }

  async function readOpenBaseQtyForLadder(spec, referencePrice) {
    const priceInput = findPriceInput();
    if (!priceInput || !referencePrice) return null;
    setInputValueReact(priceInput, referencePrice);
    const readQuantity = () => readOpenableQtyForSide(spec.side);
    const classifyUnavailableQuantity = (quantity) => ({
      ...quantity,
      confirmedZeroOpenBalance: isConfirmedZeroOpenBalance(quantity.qty),
    });
    const mutationRoot = getTradeMutationRoot();
    const ready = await waitForTradeFormMutationState(
      mutationRoot,
      () => {
        const quantity = readQuantity();
        const { qty } = quantity;
        if (qty != null && isPositiveDecimalString(String(qty))) {
          return { ...quantity, confirmedZeroOpenBalance: false };
        }
        const classified = classifyUnavailableQuantity(quantity);
        return classified.confirmedZeroOpenBalance ? classified : null;
      },
      LADDER_OPEN_QTY_READY_TIMEOUT_MS,
    );

    return ready || classifyUnavailableQuantity(readQuantity());
  }

  function readCloseBaseQtyForLadder(spec) {
    const symbol = getCurrentSymbol();
    if (!isCloseSnapshotReady(symbol)) return { qty: null };
    const raw = readCloseContext(symbol);
    const hasConfirmedContext = raw.knowsLong && raw.knowsShort;
    const qty = hasConfirmedContext ? (spec.side === 'LONG' ? raw.longQty : raw.shortQty) : null;
    return { qty: qty != null ? normalizeDecimalString(String(qty)) : null };
  }

  function createClosePositionCompletedError() {
    const error = new Error('当前方向已无持仓');
    error.name = 'ClosePositionCompletedError';
    return error;
  }

  function isClosePositionCompletedError(error) {
    return error?.name === 'ClosePositionCompletedError';
  }

  async function throwIfClosePositionCompleted(context, abortSignal = null) {
    if (context?.spec?.mode !== 'CLOSE') return;
    throwIfAborted(abortSignal);
    if (!isCurrentObservedSymbol(context.symbol)) {
      throw new Error('确认平仓结果时交易对已变化');
    }
    if (getActiveTradeMode() !== 'CLOSE') {
      throw new Error('确认平仓结果时下单模式已变化');
    }
    if (!await waitForPromiseOrAbort(waitForBncHeaders(context.symbol), abortSignal)) {
      const error = createContinuousRecoverableLadderError(
        'position_state_not_ready',
        '确认平仓结果时币安请求头尚未就绪',
      );
      error.skipImmediateCloseRecheck = true;
      throw error;
    }
    let state;
    try {
      state = await waitForPromiseOrAbort(fetchCurrentSymbolPositionSideState(
        context.symbol,
        context.spec.side,
      ), abortSignal);
    } catch (error) {
      throwIfAborted(abortSignal);
      if (
        error?.name === 'PositionPayloadContractError'
        || [401, 403].includes(error?.httpStatus)
        || (
          error?.httpStatus >= 400
          && error.httpStatus < 500
          && ![418, 429].includes(error.httpStatus)
        )
      ) {
        throw error;
      }
      const rateLimited = [418, 429].includes(error?.httpStatus);
      const recoveryError = createContinuousRecoverableLadderError(
        rateLimited ? 'rate_limited' : 'position_state_not_ready',
        rateLimited ? '仓位确认请求频率受限' : '仓位确认暂未完成',
      );
      if (rateLimited) {
        recoveryError.continuousRecoveryCooldownMs = resolveBinanceRateLimitCooldownMs(error.retryAfter);
      }
      recoveryError.skipImmediateCloseRecheck = true;
      throw recoveryError;
    }
    throwIfAborted(abortSignal);
    if (!isCurrentObservedSymbol(context.symbol)) {
      throw new Error('确认平仓结果时交易对已变化');
    }
    if (getActiveTradeMode() !== 'CLOSE') {
      throw new Error('确认平仓结果时下单模式已变化');
    }
    if (state.status === 'flat') throw createClosePositionCompletedError();
    updateLadderDefaultsFromPosition(context.symbol, state.status);
    return state;
  }

  async function buildLadderPlan(actionType, expectedContext = null, abortSignal = null) {
    const spec = getLadderActionSpec(actionType);
    if (!spec) throw new Error('未知阶梯动作');

    const startSymbol = getCurrentSymbol();
    if (!startSymbol) throw new Error('未识别当前交易对');
    const clickedContext = expectedContext?.stage === 'start';
    if (clickedContext && (!expectedContext.symbol || !expectedContext.precision)) {
      throw new Error('Ladder start context requires the clicked symbol and precision');
    }
    if (expectedContext?.symbol && startSymbol !== expectedContext.symbol) {
      throw new Error(clickedContext ? '开始前交易对已变化，已停止' : '重挂前交易对已变化，已停止');
    }
    if (expectedContext?.mode && spec.mode !== expectedContext.mode) {
      throw new Error('重挂前开仓/平仓模式已变化，已停止');
    }

    const modeLabel = spec.mode === 'OPEN' ? '开仓' : '平仓';
    const modeReady = await activateTradeMode(spec.mode);
    if (getCurrentSymbol() !== startSymbol) {
      throw new Error(`切换至${modeLabel}时交易对已变化，已停止`);
    }
    if (!modeReady) {
      throw createContinuousRecoverableLadderError(
        'controls_not_ready',
        `未能切换至${modeLabel}`,
      );
    }
    const startPrecision = readCurrentOrderbookPrecisionValue();
    if (!startPrecision) {
      throw createContinuousRecoverableLadderError(
        'market_data_not_ready',
        '未识别价格精度',
      );
    }
    if (expectedContext?.precision && startPrecision !== expectedContext.precision) {
      throw createContinuousRecoverableLadderError(
        'precision_changed',
        clickedContext ? '开始前价格精度已变化，已停止' : '重挂前价格精度已变化，已停止',
      );
    }

    const postOnlyReady = await ensurePostOnlyOrderType();
    if (!postOnlyReady) {
      throw createContinuousRecoverableLadderError(
        'controls_not_ready',
        '只做 Maker 未生效，请刷新页面后重试',
      );
    }

    const optionContext = readLadderOptionContext(spec, startSymbol, startPrecision);
    if (expectedContext?.optionContext && !areLadderOptionContextsEqual(optionContext, expectedContext.optionContext)) {
      // Like any running round, a settings change continues the session with the new settings next round.
      throw createContinuousRecoverableLadderError('options_changed', '执行中比例、笔数或间距已变化');
    }
    const levels = optionContext.levels;
    const ladderStep = optionContext.ladderStep;
    const prices = getBufferedMakerPrices(spec.priceSide, levels, ladderStep);
    if (prices.length < levels) {
      throw createContinuousRecoverableLadderError(
        'market_data_not_ready',
        `订单簿${spec.priceSide === 'BID' ? '买盘' : '卖盘'}不足 ${levels} 档，档幅 ${ladderStep}`,
      );
    }

    // A pending rules request is shared and finishes in the background; Stop must not wait for it.
    const rules = await waitForPromiseOrAbort(ensureRules(startSymbol), abortSignal);
    if (getCurrentSymbol() !== startSymbol) {
      throw new Error('读取交易规则时交易对已变化，已停止');
    }
    if (readCurrentOrderbookPrecisionValue() !== startPrecision) {
      throw createContinuousRecoverableLadderError(
        'precision_changed',
        '读取交易规则时价格精度已变化，已停止',
      );
    }
    if (!rules) {
      const reason = getRulesUnavailableReason(startSymbol);
      throw createContinuousRecoverableLadderError(
        'market_data_not_ready',
        reason === 'missing' ? '交易规则中无此合约'
          : reason === 'invalid' ? '此合约交易规则无效'
            : '交易规则尚未就绪，请稍后重试',
      );
    }

    const ruleContext = getQtyRuleContext(startSymbol, spec.mode, prices[0]);
    if (ruleContext.status !== 'ready' || !ruleContext.stepSize || !ruleContext.baseMinQty) {
      throw createContinuousRecoverableLadderError(
        'market_data_not_ready',
        '下单数量规则尚未就绪，请稍后重试',
      );
    }
    const minRequiredQtyByLevel = spec.mode === 'OPEN'
      ? prices.map((price) => getQtyRuleContext(startSymbol, spec.mode, price).effectiveMinQty || ruleContext.baseMinQty)
      : prices.map(() => ruleContext.baseMinQty);
    let minRequiredQty = minRequiredQtyByLevel
      .filter(Boolean)
      .reduce((maxQty, qty) => maxDecimalString(maxQty, qty), ruleContext.baseMinQty);

    const base = spec.mode === 'OPEN'
      ? await readOpenBaseQtyForLadder(spec, prices[0])
      : readCloseBaseQtyForLadder(spec);
    const quantityLabel = spec.mode === 'OPEN' ? '可开数量' : '可平数量';
    if (getCurrentSymbol() !== startSymbol) {
      throw new Error(`读取${quantityLabel}时交易对已变化，已停止`);
    }
    if (getActiveTradeMode() !== spec.mode) {
      throw new Error(`读取${quantityLabel}时下单模式已变化，已停止`);
    }
    if (readCurrentOrderbookPrecisionValue() !== startPrecision) {
      throw createContinuousRecoverableLadderError(
        'precision_changed',
        `读取${quantityLabel}时价格精度已变化，已停止`,
      );
    }
    if (!isPostOnlyOrderTypeActive()) {
      throw new Error(`读取${quantityLabel}时只做 Maker 已失效，请刷新页面后重试`);
    }
    if (!areLadderOptionContextsEqual(
      readLadderOptionContext(spec, startSymbol, startPrecision),
      optionContext,
    )) {
      throw createContinuousRecoverableLadderError(
        'options_changed',
        '读取下单数量时比例、笔数或间距已变化',
      );
    }
    const baseQty = expectedContext?.closePositionQty !== undefined
      ? capCloseLadderBaseQty(base.qty, expectedContext.closePositionQty)
      : normalizeDecimalString(base?.qty ?? '');
    let unavailableQuantityMessage = getUnavailableLadderQuantityMessage(
      spec.mode,
      baseQty,
      base?.confirmedZeroOpenBalance === true,
    );
    if (unavailableQuantityMessage) {
      if (!baseQty) {
        throw createContinuousRecoverableLadderError(
          'market_data_not_ready',
          unavailableQuantityMessage,
        );
      }
      if (spec.mode === 'CLOSE') {
        await throwIfClosePositionCompleted({ spec, symbol: startSymbol }, abortSignal);
        const error = createContinuousRecoverableLadderError(
          'position_quantity_not_ready',
          '当前方向暂无可平数量',
        );
        error.skipImmediateCloseRecheck = true;
        throw error;
      }
      throw new Error(unavailableQuantityMessage);
    }

    let percent = optionContext.percent;
    if (percent == null) throw new Error('未知阶梯模式');
    const totalQty = multiplyDecimalByRatio(baseQty, percent, 100);
    let allocation = allocateLadderQuantities(totalQty, levels, ruleContext.stepSize, minRequiredQty);
    let autoFitPercent = null;
    let autoFitLevels = null;
    if (!allocation || allocation.actualLevels < levels) {
      const autoFit = fitLadderPlanForMinimumQty({
        baseQty,
        minRequiredQty,
        minRequiredQtyByLevel,
        percent,
        levels,
        stepSize: ruleContext.stepSize,
      });
      if (autoFit.allocation) {
        allocation = autoFit.allocation;
        percent = autoFit.percent;
        minRequiredQty = autoFit.minRequiredQty || minRequiredQty;
        autoFitPercent = autoFit.percent;
        autoFitLevels = autoFit.levels;
      } else {
        throw createLadderMinimumQtyFailure({
          spec,
          symbol: startSymbol,
          precision: startPrecision,
          mode: spec.mode,
          minRequiredQty,
          baseQty,
          percent,
          levels,
          optionContext,
          minimumPercent: autoFit.minimumPercent,
          maxAutoFitPercent: autoFit.maxPercent,
          replacementTotalQty: spec.mode === 'OPEN' ? multiplyDecimalByInt(minRequiredQty, levels) : null,
        });
      }
    }

    const orderPrices = prices.slice(0, allocation.actualLevels);
    return {
      spec,
      symbol: startSymbol,
      precision: startPrecision,
      optionContext,
      percent,
      ladderStep,
      levels: allocation.actualLevels,
      requestedLevels: allocation.requestedLevels,
      baseQty,
      totalQty: allocation.totalQty,
      minRequiredQty,
      autoFitPercent: autoFitPercent,
      autoFitLevels,
      prices: orderPrices,
      orders: orderPrices.map((price, index) => ({ price, qty: allocation.quantities[index] })),
    };
  }

  function createLadderMinimumQtyFailure(options) {
    const {
      spec,
      symbol,
      precision,
      mode,
      minRequiredQty,
      percent,
      levels,
      optionContext,
      minimumPercent,
      maxAutoFitPercent,
      replacementTotalQty,
    } = options;
    const percentLabel = mode === 'OPEN' ? '开仓比例' : '平仓比例';
    const actionLabel = mode === 'OPEN' ? '开仓' : '平仓';
    const percentHint = minimumPercent ? `，需 >= ${minimumPercent}%` : '';
    const error = new Error(`数量低于最小下单量 ${minRequiredQty}${percentHint}`);
    error.localizedText = localizedText(
      error.message,
      `Quantity is below the minimum order quantity ${minRequiredQty}${minimumPercent ? `; requires at least ${minimumPercent}%` : ''}`,
    );
    const minimumText = minimumPercent
      ? `至少需要${percentLabel} ${minimumPercent}% 才能保持当前档位。`
      : '';
    const maxText = maxAutoFitPercent ? `自动上限 ${maxAutoFitPercent}%。` : '';
    const levelsText = levels ? `当前档位 ${levels} 档。` : '';
    const replacementText = mode === 'OPEN'
      ? '脚本只会尝试替换当前交易对的同向开仓基础单，不会自动全撤。'
      : '脚本不会自动撤单。';
    error.statusTitle = `当前${percentLabel} ${percent}%，目标数量小于最小下单量 ${minRequiredQty}，无法阶梯${actionLabel}；${levelsText}${minimumText}${maxText}已尝试自动提高比例和自动降档；${replacementText}`;
    error.localizedStatusTitle = localizedText(
      error.statusTitle,
      `Current ${mode === 'OPEN' ? 'open' : 'close'} ratio is ${percent}%. The target quantity is below the minimum order quantity ${minRequiredQty}, so the ladder cannot ${mode === 'OPEN' ? 'open' : 'close'}. ${levels ? `Current plan: ${levels} orders. ` : ''}${minimumPercent ? `At least ${minimumPercent}% is required to keep the current order count. ` : ''}${maxAutoFitPercent ? `Automatic limit: ${maxAutoFitPercent}%. ` : ''}The script tried increasing the ratio and reducing the order count. ${mode === 'OPEN' ? 'Only same-symbol, same-direction Basic open orders may be replaced; Cancel All is never automatic.' : 'Orders are not cancelled automatically.'}`,
    );
    if (mode === 'CLOSE') {
      error.safeNoSubmit = true;
      error.continuousRecoveryKind = 'position_quantity_not_ready';
    }
    if (
      mode === 'OPEN' &&
      spec &&
      symbol &&
      precision &&
      replacementTotalQty &&
      isPositiveDecimalString(replacementTotalQty)
    ) {
      error.openOrdersReplacementPlan = {
        spec,
        symbol,
        precision,
        optionContext,
        totalQty: replacementTotalQty,
        belowMinimumQty: true,
      };
    }
    return error;
  }

  function assertLadderMakerPrice(plan, price) {
    const oppositeSide = plan.spec.orderSide === 'BUY' ? 'ASK' : 'BID';
    const oppositePrice = getBestOrderbookPrice(oppositeSide);
    if (!oppositePrice) {
      throw createContinuousRecoverableLadderError(
        'market_data_not_ready',
        '盘口已刷新，未读取到对手盘价格',
      );
    }

    const cmp = compareDecimalStrings(price, oppositePrice);
    if (cmp == null) throw new Error('盘口价格校验失败');

    if (plan.spec.orderSide === 'BUY' && cmp >= 0) {
      throw createLadderMakerPriceConflictError(`盘口已移动，买单 ${price} 可能吃单，对手卖一 ${oppositePrice}`);
    }
    if (plan.spec.orderSide === 'SELL' && cmp <= 0) {
      throw createLadderMakerPriceConflictError(`盘口已移动，卖单 ${price} 可能吃单，对手买一 ${oppositePrice}`);
    }
  }

  function createLadderMakerPriceConflictError(message) {
    const error = new Error(message);
    error.ladderFailureKind = 'maker_price_conflict';
    error.safeNoSubmit = true;
    return error;
  }

  function isRetryableLadderMakerPriceFailure(plan, error) {
    if (plan?.spec?.mode !== 'OPEN' && plan?.spec?.mode !== 'CLOSE') return false;
    if (error?.ladderFailureKind === 'maker_price_conflict') return error.safeNoSubmit === true;
    return isBinancePostOnlyMakerRejectCode(error?.binanceCode) && error.safeNoSubmit === true;
  }

  function isRecoverableMaxOpenOrdersFailure(plan, error, allowRecovery) {
    return (
      allowRecovery === true
      && plan?.spec?.mode === 'CLOSE'
      && error?.ladderFailureKind === 'max_open_orders'
      && isBinanceMaxOpenOrdersErrorCode(error.binanceCode)
      && error.safeNoSubmit === true
    );
  }

  function createLadderSubmitApiError(apiErrorCode) {
    const error = new Error(`Maker 挂单被拒绝（错误码 ${apiErrorCode}）`);
    error.binanceCode = apiErrorCode;
    error.safeNoSubmit = true;
    return error;
  }

  function createLadderMaxOpenOrdersError(apiError) {
    if (apiError.success !== false) throw new Error('最大挂单限制响应缺少 success=false');
    const error = new Error(`${apiError.message || '达到最大下单限制'}（错误码 ${apiError.code}）`);
    error.binanceCode = apiError.code;
    error.ladderFailureKind = 'max_open_orders';
    error.safeNoSubmit = true;
    return error;
  }

  function createLadderExchangeRejectionError(apiError) {
    const parts = [localizedText('交易所拒单', 'Order rejected by the exchange')];
    if (apiError.message) parts.push(apiError.message);
    parts.push(localizedText(`错误码 ${apiError.code}`, `Error code ${apiError.code}`));
    const message = combineLocalizedText(parts, ' · ');
    const error = new Error(formatLocalizedText(message, 'zh-CN'));
    error.localizedText = message;
    return error;
  }

  function createLadderReduceOnlyConflictError(apiError) {
    const parts = [localizedText('只减仓订单被拒绝', 'Reduce-only order rejected')];
    if (typeof apiError.message === 'string' && apiError.message.length > 0) parts.push(apiError.message);
    parts.push(localizedText(`错误码 ${apiError.code}`, `Error code ${apiError.code}`));
    const message = combineLocalizedText(parts, ' · ');
    const error = new Error(formatLocalizedText(message, 'zh-CN'));
    error.localizedText = message;
    error.binanceCode = apiError.code;
    error.ladderFailureKind = 'reduce_only_conflict';
    error.safeNoSubmit = true;
    return error;
  }

  function formatLadderRepriceDiagnostics(repriceAttempts, lastRepriceApiErrorCode) {
    if (repriceAttempts <= 0) return '';
    const zhCode = lastRepriceApiErrorCode == null ? '' : `，错误码 ${lastRepriceApiErrorCode}`;
    const enCode = lastRepriceApiErrorCode == null ? '' : `, error code ${lastRepriceApiErrorCode}`;
    return localizedText(
      `（刷新盘口 ${repriceAttempts} 次${zhCode}）`,
      ` (Order book refreshed ${repriceAttempts} times${enCode})`,
    );
  }

  function refreshRemainingLadderOrders(plan, completedCount, lastMakerPrice) {
    assertLadderExecutionContext(plan);
    const remainingCount = plan.orders.length - completedCount;
    if (remainingCount <= 0) throw new Error('没有待重定价的阶梯订单');
    const prices = getBufferedMakerPrices(plan.spec.priceSide, remainingCount, plan.ladderStep, lastMakerPrice);
    if (prices.length !== remainingCount) {
      throw createContinuousRecoverableLadderError(
        'market_data_not_ready',
        `刷新后订单簿${plan.spec.priceSide === 'BID' ? '买盘' : '卖盘'}不足 ${remainingCount} 档`,
      );
    }
    const repricedOrders = repriceRemainingLadderOrders({
      orders: plan.orders,
      completedCount,
      prices,
    });
    if (plan.spec.mode === 'OPEN') {
      for (let index = completedCount; index < repricedOrders.length; index += 1) {
        const order = repricedOrders[index];
        const ruleContext = getQtyRuleContext(plan.symbol, 'OPEN', order.price);
        if (ruleContext.status !== 'ready' || !ruleContext.effectiveMinQty) {
          throw createContinuousRecoverableLadderError(
            'market_data_not_ready',
            '刷新盘口后最小下单量未就绪',
          );
        }
        const comparison = compareDecimalStrings(order.qty, ruleContext.effectiveMinQty);
        if (comparison == null) throw new Error('刷新盘口后数量校验失败，已停止');
        if (comparison < 0) {
          throw new Error(`刷新盘口后第 ${index + 1} 档数量 ${order.qty} 低于最小下单量 ${ruleContext.effectiveMinQty}，已停止`);
        }
      }
    }
    plan.orders = repricedOrders;
    return remainingCount;
  }

  /** Symbol, mode, precision, and options; the order type is asserted by the maker or taker step. */
  function assertLadderBaseExecutionContext(plan) {
    if (!isCurrentObservedSymbol(plan.symbol)) throw new Error('执行中交易对已变化，已停止');
    if (getActiveTradeMode() !== plan.spec.mode) throw new Error('执行中下单模式已变化，已停止');
    if (readCurrentOrderbookPrecisionValue() !== plan.precision) {
      throw createContinuousRecoverableLadderError(
        'precision_changed',
        '执行中价格精度已变化，已停止',
      );
    }
    if (hasLadderOptionContextChanged(plan)) {
      throw createContinuousRecoverableLadderError(
        'options_changed',
        '执行中比例、笔数或间距已变化',
      );
    }
  }

  function assertLadderExecutionContext(plan) {
    assertLadderBaseExecutionContext(plan);
    if (!isPostOnlyOrderTypeActive()) throw new Error('执行中只做 Maker 已失效，请刷新页面后重试');
  }

  function assertSubmittedPriceMatchesExpectedPrice(expectedPrice, submittedPrice, expectedLabel = '点击价') {
    const expected = normalizeDecimalString(expectedPrice);
    const submitted = normalizeDecimalString(submittedPrice);
    const cmp = compareDecimalStrings(expected, submitted);
    if (cmp !== 0) {
      throw createContinuousRecoverableLadderError(
        'input_unstable',
        `价格框未同步，${expectedLabel} ${expected || expectedPrice}，当前提交价 ${submitted || submittedPrice || '-'}`,
      );
    }
  }

  function assertSubmittedQtyMatchesExpectedQty(expectedQty, submittedQty, expectedLabel = '目标量') {
    const expected = normalizeDecimalString(expectedQty);
    const submitted = normalizeDecimalString(submittedQty);
    const cmp = compareDecimalStrings(expected, submitted);
    if (cmp !== 0) {
      throw createContinuousRecoverableLadderError(
        'input_unstable',
        `数量框未同步，${expectedLabel} ${expected || expectedQty}，当前提交量 ${submitted || submittedQty || '-'}`,
      );
    }
  }

  async function syncTradeInputs(expectedPrice, expectedQty, options = null) {
    // A market form has no price input; it is synchronized only when no price input is visible.
    const includePrice = options?.includePrice !== false;
    // 'trigger' writes the market conditional form's trigger input in place of a limit price.
    const priceField = options?.priceField ?? 'limit';
    const priceLabel = options?.priceLabel || '点击价';
    const qtyLabel = options?.qtyLabel || '目标量';
    const settleControlledForm = options?.settleControlledForm === true;
    const syncTimeoutMs = settleControlledForm
      ? LADDER_INPUT_SETTLE_TIMEOUT_MS
      : TRADE_INPUT_SYNC_TIMEOUT_MS;
    const stableDurationMs = settleControlledForm
      ? LADDER_INPUT_SETTLE_STABLE_MS
      : 0;
    const maxWriteAttempts = settleControlledForm
      ? LADDER_INPUT_SETTLE_MAX_WRITES
      : 2;
    const previousSubmittedInputs = settleControlledForm
      ? options?.previousSubmittedInputs || null
      : null;
    const isRecoveryWriteAllowed = settleControlledForm
      ? ({
        field,
        preWriteValue,
        rollbackValue,
        submittedValue,
      }) => {
        if (field !== 'qty' && field !== 'price') {
          throw new Error('未知交易输入字段');
        }
        return isScriptOwnedTradeInputRecoveryState({
          preWriteValue,
          rollbackValue,
          submittedValue,
          previousSubmittedValue: field === 'qty'
            ? previousSubmittedInputs?.submittedQty
            : previousSubmittedInputs?.submittedPrice,
          compareValues: compareDecimalStrings,
        });
      }
      : ({ rollbackValue, submittedValue }) => rollbackValue === submittedValue;
    const writeTradeInputValue = settleControlledForm
      ? createBoundedInputWriter({
        writeValue: setInputValueReact,
        maxWriteAttempts,
      })
      : setInputValueReact;
    const inputs = findTradeInputs({ requirePrice: includePrice, priceField });
    if (!inputs || (!includePrice && inputs.priceInput)) {
      throw createContinuousRecoverableLadderError(
        'controls_not_ready',
        '未能确定唯一的当前交易表单输入框',
      );
    }

    const observationRoot = inputs.root;
    const resolveTradeInputs = createTradeInputResolver(document, {
      initialRoot: observationRoot,
      panelId: PANEL_ID,
      isVisibleElement,
    });
    const resolveSynchronizedTradeInputs = includePrice
      ? () => resolveTradeInputs({ priceField })
      : () => {
        const marketInputs = resolveTradeInputs({ requirePrice: false });
        return marketInputs && !marketInputs.priceInput ? marketInputs : null;
      };
    const readTradeState = createTradeInputStateReader({
      resolveInputs: resolveSynchronizedTradeInputs,
      expectedPrice,
      expectedQty,
      includePrice,
      normalizeValue: normalizeDecimalString,
      compareValues: compareDecimalStrings,
      writeValue: writeTradeInputValue,
      requiredStableMismatchFrames: TRADE_INPUT_SYNC_STABLE_FRAMES,
      requiredStableMismatchMs: stableDurationMs,
      requiredStableMatchFrames: settleControlledForm
        ? TRADE_INPUT_SYNC_STABLE_FRAMES
        : 1,
      requiredStableMatchMs: stableDurationMs,
      maxWriteAttempts,
      recoverProvisionalMatchRollback: settleControlledForm,
      isRecoveryWriteAllowed,
      readNowMs: () => performance.now(),
    });
    readTradeState();
    const synchronized = await waitForTradeFormFrameState(
      observationRoot,
      readTradeState,
      syncTimeoutMs,
      TRADE_INPUT_SYNC_STABLE_FRAMES,
      options?.abortSignal,
      settleControlledForm ? {
        observationGapMs: LADDER_INPUT_SETTLE_STABLE_MS,
        supplementalTimeoutMs: LADDER_INPUT_SETTLE_TIMEOUT_MS,
      } : null,
    );
    if (synchronized) return synchronized;

    const currentInputs = findTradeInputs({ requirePrice: includePrice, priceField });
    if (includePrice) {
      assertSubmittedPriceMatchesExpectedPrice(
        expectedPrice,
        currentInputs?.priceInput.value || '',
        priceLabel,
      );
    }
    assertSubmittedQtyMatchesExpectedQty(expectedQty, currentInputs?.qtyInput.value || '', qtyLabel);
    throw createContinuousRecoverableLadderError(
      'input_unstable',
      '价格框或数量框未稳定',
    );
  }

  function isSubmitButtonBusy(button) {
    if (!button) return false;
    const text = (button.textContent || '').toLowerCase();
    const cls = String(button.className || '').toLowerCase();
    return (
      button.disabled ||
      button.getAttribute('aria-disabled') === 'true' ||
      button.getAttribute('aria-busy') === 'true' ||
      button.getAttribute('data-loading') === 'true' ||
      includesBinancePageText(text, BINANCE_PAGE_TEXT.submitBusy) ||
      cls.includes('loading') ||
      !!button.querySelector('[class*="loading"], [class*="spinner"], [aria-busy="true"]')
    );
  }

  async function waitForReadyLadderSubmitButton(plan, abortSignal) {
    const resolveReadyButton = () => {
      const candidate = plan.spec.buttonGetter();
      return candidate && !isSubmitButtonBusy(candidate) ? candidate : null;
    };
    const button = await waitForTradeActionButtonFrameState(
      document,
      resolveReadyButton,
      isVisibleElement,
      TRADE_ACTION_BUTTON_READY_TIMEOUT_MS,
      2,
      abortSignal,
    );
    if (button) return button;

    const currentButton = plan.spec.buttonGetter();
    if (!currentButton || !currentButton.isConnected || !isVisibleElement(currentButton)) {
      throw createContinuousRecoverableLadderError(
        'controls_not_ready',
        `下单按钮 ${TRADE_ACTION_BUTTON_READY_TIMEOUT_SECONDS} 秒内未渲染完成`,
      );
    }
    if (isSubmitButtonBusy(currentButton)) {
      throw createContinuousRecoverableLadderError(
        'controls_not_ready',
        `下单按钮 ${TRADE_ACTION_BUTTON_READY_TIMEOUT_SECONDS} 秒内未恢复可点击`,
      );
    }
    throw createContinuousRecoverableLadderError(
      'controls_not_ready',
      `下单按钮 ${TRADE_ACTION_BUTTON_READY_TIMEOUT_SECONDS} 秒内未达到可点击状态`,
    );
  }

  function readVisibleOrderFeedbackEntries() {
    return readVisibleOrderFeedbackEntriesDom(document, { isVisibleElement });
  }

  function takeOrderFeedbackSnapshot() {
    const entries = readVisibleOrderFeedbackEntries();
    return {
      elements: new Set(entries.map(({ el }) => el)),
      textByElement: new Map(entries.map(({ el, text }) => [el, text])),
      htmlByElement: new Map(entries.map(({ el }) => [el, el.innerHTML])),
    };
  }

  function readNewVisibleOrderFeedbackText(previousSnapshot) {
    const snapshot = previousSnapshot || { elements: new Set(), textByElement: new Map(), htmlByElement: new Map() };
    for (const { el, text } of readVisibleOrderFeedbackEntries()) {
      if (!snapshot.elements.has(el)) return text;
      if (snapshot.textByElement.get(el) !== text) return text;
      if (snapshot.htmlByElement.get(el) !== el.innerHTML) return text;
    }
    return '';
  }

  function waitForOrderSubmitStartOrFailureFeedback(
    submitCaptureId,
    previousFeedbackSnapshot,
    timeoutMs,
  ) {
    const capture = activeLadderSubmitCapture?.captureId === submitCaptureId
      ? activeLadderSubmitCapture
      : null;
    if (!capture) throw new Error('下单结果跟踪状态异常，已停止');

    return new Promise((resolve) => {
      let settled = false;
      let failureTimer = 0;
      let seenFailure = null;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        observer.disconnect();
        window.clearTimeout(timer);
        window.clearTimeout(failureTimer);
        resolve(result);
      };
      const readFailure = () => {
        const feedback = readNewVisibleOrderFeedbackText(previousFeedbackSnapshot);
        if (!feedback) return null;
        const acknowledgement = evaluateOrderSubmitAcknowledgement({
          feedback,
          isNewFeedback: true,
        });
        return acknowledgement.status === 'failure'
          ? { status: 'failure', message: acknowledgement.message }
          : null;
      };
      const observeFailure = () => {
        if (seenFailure) return;
        seenFailure = readFailure();
        if (seenFailure) failureTimer = window.setTimeout(() => finish(seenFailure), LADDER_SUBMIT_FAILURE_FEEDBACK_GRACE_MS);
      };
      const observer = new MutationObserver(observeFailure);
      const timer = window.setTimeout(() => finish(seenFailure ?? { status: 'timeout' }), timeoutMs);
      observer.observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
      });
      capture.requestStarted.then(() => finish({ status: 'request_started' }));
      observeFailure();
    });
  }

  function waitForOrderFailureFeedback(previousFeedbackSnapshot, timeoutMs) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        observer.disconnect();
        window.clearTimeout(timer);
        resolve(result);
      };
      const readFailure = () => {
        const feedback = readNewVisibleOrderFeedbackText(previousFeedbackSnapshot);
        if (!feedback) return null;
        const acknowledgement = evaluateOrderSubmitAcknowledgement({
          feedback,
          isNewFeedback: true,
        });
        return acknowledgement.status === 'failure'
          ? { status: 'failure', message: acknowledgement.message }
          : null;
      };
      const observer = new MutationObserver(() => {
        const failure = readFailure();
        if (failure) finish(failure);
      });
      const timer = window.setTimeout(() => finish({ status: 'timeout' }), timeoutMs);
      observer.observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
      });
      const failure = readFailure();
      if (failure) finish(failure);
    });
  }

  async function waitForOrderSubmitAcknowledgement(
    button,
    label,
    previousFeedbackSnapshot,
    submitCaptureId,
    mode,
    abortSignal = null,
  ) {
    const sawBusy = isSubmitButtonBusy(button);
    const activity = await waitForPromiseOrAbort(
      waitForOrderSubmitStartOrFailureFeedback(
        submitCaptureId,
        previousFeedbackSnapshot,
        LADDER_SUBMIT_START_TIMEOUT_MS,
      ),
      abortSignal,
    );
    const responseObservation = activity.status === 'request_started'
      ? await waitForLadderSubmitResponseObservations(
        submitCaptureId,
        LADDER_SUBMIT_RESPONSE_TIMEOUT_MS,
        abortSignal,
      )
      : { settled: false, apiErrors: [], diagnostics: [] };
    const capturedApiErrors = responseObservation.apiErrors;
    const capturedApiSuccesses = readLadderSubmitApiSuccesses(submitCaptureId);

    const reduceOnlyRejection = readConfirmedReduceOnlyRejection(
      mode,
      responseObservation,
      capturedApiSuccesses,
    );
    if (reduceOnlyRejection) throw createLadderReduceOnlyConflictError(reduceOnlyRejection);
    if (mode === 'CLOSE' && capturedApiErrors.some(({ code }) => code === 90802022)) {
      const error = new Error('只减仓拒单响应不完整或存在冲突，订单结果未确认（错误码 90802022）');
      error.localizedText = localizedText(error.message,
        'Incomplete or conflicting reduce-only response; order outcome unconfirmed (90802022)');
      throw error;
    }

    if (
      capturedApiErrors.length === 1
      && isBinancePostOnlyMakerRejectCode(capturedApiErrors[0].code)
    ) {
      throw createLadderSubmitApiError(capturedApiErrors[0].code);
    }
    if (
      capturedApiErrors.length === 1
      && isBinanceMaxOpenOrdersErrorCode(capturedApiErrors[0].code)
    ) {
      throw createLadderMaxOpenOrdersError(capturedApiErrors[0]);
    }
    const responseRecovery = resolveBinanceSubmitResponseRecovery(
      responseObservation.diagnostics,
      capturedApiErrors,
    );
    if (responseRecovery) {
      const responseDiagnostic = responseObservation.diagnostics.length === 0
        ? ''
        : responseObservation.diagnostics
          .map(formatBinancePlaceOrderResponseDiagnostic)
          .join(' | ');
      const reason = responseRecovery.kind === 'rate_limited'
        ? localizedText(
          `下单请求频率受限${responseDiagnostic ? `：${responseDiagnostic}` : ''}`,
          `Order request rate limited${responseDiagnostic ? `: ${responseDiagnostic}` : ''}`,
        )
        : localizedText(
          `Binance 服务异常，订单结果未确认${responseDiagnostic ? `：${responseDiagnostic}` : ''}`,
          `Binance service error; order outcome unconfirmed${responseDiagnostic ? `: ${responseDiagnostic}` : ''}`,
        );
      throw createContinuousRoundRecoveryError(
        responseRecovery.kind,
        reason,
        responseRecovery.cooldownMs,
      );
    }
    let failureActivity = activity.status === 'failure' ? activity : null;
    if (!failureActivity && capturedApiErrors.length > 0) {
      failureActivity = await waitForOrderFailureFeedback(
        previousFeedbackSnapshot,
        LADDER_SUBMIT_START_TIMEOUT_MS,
      );
      if (failureActivity.status !== 'failure') failureActivity = null;
    }
    if (
      failureActivity
      && capturedApiErrors.length === 0
      && mode === 'CLOSE'
      && isPostOnlyMakerRejectionFeedback(failureActivity.message)
    ) {
      throw createLadderMakerPriceConflictError(failureActivity.message);
    }
    if (failureActivity) {
      const capturedCodes = [...new Set(capturedApiErrors.map(({ code }) => code))];
      const diagnostic = capturedCodes.length === 0
        ? '未捕获错误码'
        : `错误码 ${capturedCodes.join(', ')}`;
      throw new Error(`${failureActivity.message}（${diagnostic}）`);
    }
    const rejection = readConfirmedOrderRejection(responseObservation, capturedApiSuccesses);
    if (rejection) throw createLadderExchangeRejectionError(rejection);
    if (capturedApiSuccesses.length === 1) return;

    const responseDiagnostic = responseObservation.diagnostics.length === 0
      ? ''
      : responseObservation.diagnostics
        .map(formatBinancePlaceOrderResponseDiagnostic)
        .join(' | ');
    const settleHint = responseObservation.settled
      ? `下单请求已返回，但结果未识别${responseDiagnostic ? `：${responseDiagnostic}` : ''}`
      : (sawBusy ? '下单按钮已恢复，但下单请求仍未返回' : '下单请求仍未返回');
    const englishSettleHint = responseObservation.settled
      ? `the request returned but its result was not recognized${responseDiagnostic ? `: ${responseDiagnostic}` : ''}`
      : (sawBusy
        ? 'the submit button recovered but the request has not returned'
        : 'the request has not returned');
    throw createContinuousUnconfirmedSubmitError(localizedText(
      `未确认${label}成功（${settleHint}）；请在当前委托和历史成交中核对`,
      `Order submission was not confirmed (${englishSettleHint}); check Open Orders and Trade History`,
    ));
  }

  /** A market order may already exist when its acknowledgement is unknown; the account stream can prove it. */
  const TAKER_OUTCOME_EVIDENCE_TIMEOUT_MS = 5000;
  const TAKER_ORDER_EVIDENCE_LIMIT = 200;
  const MARKET_ORDER_TYPE = 'MARKET';
  const takerOrderEvidence = new Map();

  function registerTakerOrderEvidence(clientOrderId) {
    takerOrderEvidence.set(clientOrderId, { seen: false, waiters: new Set(), frames: [] });
    while (takerOrderEvidence.size > TAKER_ORDER_EVIDENCE_LIMIT) {
      takerOrderEvidence.delete(takerOrderEvidence.keys().next().value);
    }
  }

  function waitForTakerOrderEvidence(clientOrderId, timeoutMs, abortSignal) {
    const evidence = takerOrderEvidence.get(clientOrderId);
    if (!evidence) return Promise.resolve(false);
    if (evidence.seen) return Promise.resolve(true);
    let timer;
    let waiter;
    return waitForPromiseOrAbort(new Promise((resolve) => {
      waiter = () => resolve(true);
      evidence.waiters.add(waiter);
      timer = setTimeout(() => resolve(false), timeoutMs);
    }), abortSignal).finally(() => {
      clearTimeout(timer);
      evidence.waiters.delete(waiter);
    });
  }

  function logTaker(event, detail) {
    // Binance mutes console.log/warn/info; per-order taker detail stays visible in DevTools.
    console.error(PREFIX, `[TAKER] ${event}`, detail);
  }

  function readTakerSamplePrice(entry) {
    if (document.hidden || !isCurrentObservedSymbol(entry.symbol)) return null;
    return normalizeDecimalString(getBestOrderbookPrice(entry.side === 'SELL' ? 'BID' : 'ASK'));
  }

  function scheduleTakerSamples(stats, entry) {
    for (const horizon of TAKER_SAMPLE_HORIZONS_SECONDS) {
      setTimeout(() => {
        const price = readTakerSamplePrice(entry);
        recordTakerSample(stats, entry.clientOrderId, horizon, price);
        logTaker(`after ${horizon}s`, {
          symbol: entry.symbol, side: entry.side, fillPrice: entry.fillPrice, price,
          result: entry.samples[horizon].state,
        });
        scheduleRenderPanel();
      }, horizon * 1000);
    }
  }

  /** A taker's own frames are kept so a fill that precedes its acknowledgement still reaches the statistics. */
  const TAKER_EVIDENCE_FRAME_LIMIT = 10;

  observeTakerOrderUpdate = (order) => {
    const evidence = takerOrderEvidence.get(order?.c);
    if (evidence) {
      if (evidence.frames.length < TAKER_EVIDENCE_FRAME_LIMIT) evidence.frames.push(order);
      if (!evidence.seen) {
        evidence.seen = true;
        for (const waiter of evidence.waiters) waiter();
      }
    }
    observeTakerStatsFrame(order);
  };

  function observeTakerStatsFrame(order) {
    if (!latestTakerStats) return;
    const stats = latestTakerStats;
    const filled = applyTakerOrderUpdate(stats, order);
    if (!filled) return;
    logTaker('filled', { symbol: filled.symbol, side: filled.side, positionSide: filled.positionSide, fillPrice: filled.fillPrice });
    scheduleTakerSamples(stats, filled);
    scheduleRenderPanel();
  }

  function findMarketOrderTab() {
    return findVisibleTradeScopeElement('[role="tab"]', (tab) => (
      String(tab.getAttribute('data-tab-key') || '').toUpperCase() === MARKET_ORDER_TYPE
      && includesBinancePageText((tab.textContent || '').trim(), BINANCE_PAGE_TEXT.marketOrder)
    ));
  }

  /** Positive evidence only: the selected order-type tab is MARKET and the form has no price input. */
  function isMarketOrderTypeActive() {
    const tab = findVisibleTradeScopeElement(
      '[role="tab"][aria-selected="true"][data-tab-key]',
      (candidate) => !isTradeModeTab(candidate)
        && String(candidate.getAttribute('data-tab-key') || '').toUpperCase() === MARKET_ORDER_TYPE,
    );
    if (!tab) return false;
    const inputs = findTradeInputs({ requirePrice: false });
    return !!inputs && !inputs.priceInput;
  }

  async function activateMarketOrderType() {
    if (isMarketOrderTypeActive()) return true;
    const tab = findMarketOrderTab();
    if (!tab) return false;
    const mutationRoot = getTradeMutationRoot();
    tab.click();
    const active = await waitForTradeFormMutationState(
      mutationRoot,
      () => (isMarketOrderTypeActive() ? true : null),
      TRADE_UI_STATE_TIMEOUT_MS,
    );
    invalidateTradeButtonCache();
    return active === true;
  }

  function createTerminalLadderError(zhCN, en, cause = null) {
    const error = new Error(zhCN);
    error.localizedText = localizedText(zhCN, en);
    if (cause) error.cause = cause;
    return error;
  }

  const ORDER_REQUEST_FIELD_COPY = Object.freeze({
    body: ['请求内容无法读取', 'unreadable request body'],
    type: ['订单类型', 'order type'],
    symbol: ['交易对', 'symbol'],
    side: ['买卖方向', 'side'],
    positionSide: ['持仓方向', 'position side'],
    quantity: ['数量', 'quantity'],
    clientOrderId: ['客户端订单号', 'client order ID'],
    endpoint: ['下单接口', 'order endpoint'],
    unexpectedField: ['多余字段', 'unexpected field'],
    algoType: ['条件单类型', 'algo type'],
    triggerPrice: ['触发价格', 'trigger price'],
    workingType: ['触发价类型', 'trigger price type'],
    priceProtect: ['价格保护', 'price protection'],
    timeInForce: ['有效方式', 'time in force'],
    clientAlgoId: ['条件单客户端编号', 'client algo ID'],
  });

  function throwIfOrderRequestBlocked(capture, cause) {
    if (!capture?.blockedReason) return;
    const [zhField, enField] = ORDER_REQUEST_FIELD_COPY[capture.blockedReason];
    throw createTerminalLadderError(
      `下单请求与计划不一致（${zhField}），已拦截并停止`,
      `The order request did not match the plan (${enField}); blocked and stopped`,
      cause,
    );
  }

  const MARKET_QTY_REJECTION_COPY = Object.freeze({
    rules_missing: ['市价单数量规则未就绪', 'market quantity rules are not ready'],
    below_min: ['数量低于市价单最小数量', 'quantity is below the market minimum'],
    off_step: ['数量不符合市价单步长', 'quantity does not match the market step'],
    above_max: ['数量超过市价单最大数量', 'quantity exceeds the market maximum'],
    account_stream: ['未连接到账户订单更新', 'account order updates are not connected'],
    notional_unavailable: ['无法按市价核对最小下单金额', 'the market minimum notional could not be checked'],
    mark_price_unavailable: ['页面标记价格读取失败', 'the page mark price could not be read'],
    min_notional_rejected: ['交易所拒绝：名义价值不足', 'the exchange rejected it below the minimum notional'],
  });
  const BINANCE_MIN_NOTIONAL_ERROR_CODE = 90804164;
  const reportTakerMarkPriceBreak = reportDependencyBreak('taker-mark-price');
  let takerMarkPriceBreakReported = false;

  /** Observed: label and value share a container three levels up (zh-CN and en, 2026-11-11). */
  const MARK_PRICE_CONTAINER_MAX_DEPTH = 5;
  /** Observed mark-to-last gaps were −0.6%…+0.4%; beyond bid −5% … ask +5% the value is a misread. */
  const MARK_PRICE_BOOK_BAND_PERCENT = 5;

  /**
   * Reads the ticker's mark price by its visible label (标记价格 / Mark). A candidate is a visible label
   * whose nearest ancestor holds only the label and one value; table headers and other bare labels are
   * not candidates. Exactly one candidate is required. Returns { price }, or { missing: 'value' } for a
   * placeholder such as "--" while the symbol switches, or { missing: 'structure', labels, candidates }.
   */
  function readPageMarkPrice() {
    const names = BINANCE_PAGE_TEXT.markPrice;
    const values = [];
    let labels = 0;
    for (const element of document.body.querySelectorAll('*')) {
      if (element.children.length !== 0) continue;
      const name = element.textContent.trim();
      if (!names.includes(name) || element.closest(`#${PANEL_ID}`) || !isVisibleElement(element)) continue;
      labels += 1;
      for (let node = element, depth = 0; node && depth <= MARK_PRICE_CONTAINER_MAX_DEPTH; node = node.parentElement, depth += 1) {
        const match = /^(.+?)\s*(\S+)$/.exec((node.innerText || '').trim());
        if (match && match[1].trim() === name) {
          values.push(match[2]);
          break;
        }
      }
    }
    if (values.length !== 1) return { missing: 'structure', labels, candidates: values.length };
    const price = normalizeDecimalString(values[0]);
    return price && compareDecimalStrings(price, '0') === 1 ? { price } : { missing: 'value' };
  }

  function reportTakerMarkPriceOnce(detail) {
    if (takerMarkPriceBreakReported) return;
    takerMarkPriceBreakReported = true;
    reportTakerMarkPriceBreak({ reason: 'ticker-label', detail });
  }

  /**
   * The prices a market order can be valued at for its minimum notional: the best bid, the best ask
   * and the page mark price, which Binance uses for MARKET orders. Returns { prices, markPrice } or a
   * skip reason from MARKET_QTY_REJECTION_COPY.
   */
  function readMarketValuationPrices() {
    const mark = readPageMarkPrice();
    if (mark.missing) {
      if (mark.missing === 'structure') {
        reportTakerMarkPriceOnce(`${mark.labels} visible ${BINANCE_PAGE_TEXT.markPrice.join('/')} labels with ${mark.candidates} value containers; expected exactly 1`);
      }
      return { skipReason: 'mark_price_unavailable' };
    }
    const markPrice = mark.price;
    const bid = normalizeDecimalString(getBestOrderbookPrice('BID'));
    const ask = normalizeDecimalString(getBestOrderbookPrice('ASK'));
    if (bid && ask && !isMarkPriceNearBook(markPrice, bid, ask, MARK_PRICE_BOOK_BAND_PERCENT)) {
      reportTakerMarkPriceOnce(`mark ${markPrice} is outside ${bid} −${MARK_PRICE_BOOK_BAND_PERCENT}% … ${ask} +${MARK_PRICE_BOOK_BAND_PERCENT}%`);
      return { skipReason: 'mark_price_unavailable' };
    }
    if (!bid || !ask) return { skipReason: 'notional_unavailable' };
    return { prices: [bid, ask, markPrice], markPrice };
  }

  /**
   * Opening market orders are checked against the minimum notional at the lowest of the best bid, the
   * best ask and the page mark price: Binance values MARKET orders at the mark price, and the ladder
   * sized them at a maker price. Reduce-only closing orders have no minimum notional and keep their size.
   */
  function resolveTakerQuantity(plan, order) {
    if (plan.spec.mode !== 'OPEN') return { qty: order.qty };
    const valuation = readMarketValuationPrices();
    if (valuation.skipReason) return { skipReason: valuation.skipReason };
    const { markPrice } = valuation;
    const price = valuation.prices
      .reduce((lowest, value) => (compareDecimalStrings(value, lowest) < 0 ? value : lowest));
    const rules = getCachedRules(plan.symbol);
    const qty = raiseQtyToMarketNotional({
      qty: order.qty,
      minNotional: rules?.minNotional,
      price,
      stepSize: rules?.marketStepSize,
    });
    if (!qty) return { skipReason: 'notional_unavailable' };
    if (compareDecimalStrings(qty, order.qty) !== 0) {
      logTaker('raised to the minimum notional', {
        symbol: plan.symbol, plannedQty: order.qty, qty, price, markPrice, minNotional: rules.minNotional,
      });
    }
    return { qty };
  }

  /** Kept on the round's final status so a skipped taker share stays visible after the makers run. */
  function formatTakerSkipNote(reason) {
    if (!reason) return '';
    const [zhReason, enReason] = MARKET_QTY_REJECTION_COPY[reason];
    return localizedText(` · 本轮吃单改为挂单：${zhReason}`, ` · Taker orders placed as Post Only: ${enReason}`);
  }

  /**
   * Sends one ladder slot as a native market order. The budget unit is spent before the click and
   * returned only when the slot never reached a click, the exchange returned one settled rejection, or
   * the request was rate limited. An unknown outcome is first resolved from the account stream; without
   * that proof it fails the slot exactly as a maker's unknown outcome does, and the same slot is never
   * resent within the round. The form is always returned to Post Only before any error propagates.
   */
  async function executeLadderTakerOrder(plan, order, orderIndex, setExecutionStatus, abortSignal, takerBudget) {
    const rules = getCachedRules(plan.symbol);
    if (!rules?.marketMinQty || !rules.marketStepSize || !rules.marketMaxQty) return { status: 'skipped', reason: 'rules_missing' };
    const takerQuantity = resolveTakerQuantity(plan, order);
    if (takerQuantity.skipReason) return { status: 'skipped', reason: takerQuantity.skipReason };
    const takerQty = takerQuantity.qty;
    const qtyCheck = validateMarketOrderQty(takerQty, {
      minQty: rules?.marketMinQty,
      stepSize: rules?.marketStepSize,
      maxQty: rules?.marketMaxQty,
    });
    if (!qtyCheck.ok) return { status: 'skipped', reason: qtyCheck.reason };
    if (!hasCancellationAccountStream?.()) return { status: 'skipped', reason: 'account_stream' };

    takerBudget.remaining -= 1;
    let clicked = false;
    let failure = null;
    try {
      assertLadderBaseExecutionContext(plan);
      if (!(await activateMarketOrderType())) {
        throw createTerminalLadderError('未能切换到市价单，已停止吃单', 'Could not switch to a market order; taker stopped');
      }
      throwIfAborted(abortSignal);
      assertLadderBaseExecutionContext(plan);
      await waitForReadyLadderSubmitButton(plan, abortSignal);
      await syncTradeInputs(null, takerQty, {
        includePrice: false,
        qtyLabel: '吃单量',
        settleControlledForm: true,
        abortSignal,
      });
      throwIfAborted(abortSignal);
      const button = await waitForReadyLadderSubmitButton(plan, abortSignal);
      throwIfAborted(abortSignal);
      assertLadderBaseExecutionContext(plan);
      if (!isMarketOrderTypeActive()) {
        throw createTerminalLadderError('吃单前市价单已失效，已停止', 'The market order form changed before the taker order; stopped');
      }
      assertSubmittedQtyMatchesExpectedQty(takerQty, findTradeInputs({ requirePrice: false })?.qtyInput.value || '', '吃单量');
      if (CFG.SAFE_MODE) return { status: 'placed' };

      const previousFeedback = takeOrderFeedbackSnapshot();
      // Only a dialog that appears after the click can be the order's confirmation.
      const dialogsBeforeClick = new Set(getVisibleDialogs());
      const submitCaptureId = beginLadderSubmitResponseCapture({
        kind: 'taker',
        symbol: plan.symbol,
        side: plan.spec.orderSide,
        positionSide: plan.spec.side,
        quantity: takerQty,
      });
      const submitCapture = activeLadderSubmitCapture;
      let acknowledgementError = null;
      try {
        throwIfAborted(abortSignal);
        clicked = true;
        button.click();
        setExecutionStatus(
          localizedActionStatus(
            plan.spec.statusLabel,
            `吃单 ${orderIndex + 1}/${plan.orders.length} 确认中`,
            ` taker ${orderIndex + 1}/${plan.orders.length} confirming`,
          ),
          localizedText(`第 ${orderIndex + 1} 笔吃单确认中`, `Taker ${orderIndex + 1} confirming`),
        );
        waitForTradeUiMutation({ timeoutMs: 500 });
        try {
          await waitForOrderSubmitAcknowledgement(
            button,
            plan.spec.label,
            previousFeedback,
            submitCaptureId,
            plan.spec.mode,
            abortSignal,
          );
        } catch (error) {
          acknowledgementError = error;
        }
      } finally {
        endLadderSubmitResponseCapture(submitCaptureId, { stopped: abortSignal?.aborted === true });
      }
      throwIfOrderRequestBlocked(submitCapture, acknowledgementError);
      const recordPlacedTaker = () => {
        if (!latestTakerStats) return;
        recordTakerSubmitted(latestTakerStats, {
          clientOrderId: submitCapture.clientOrderId,
          symbol: plan.symbol,
          side: plan.spec.orderSide,
          positionSide: plan.spec.side,
        });
        for (const frame of takerOrderEvidence.get(submitCapture.clientOrderId)?.frames ?? []) observeTakerStatsFrame(frame);
        scheduleRenderPanel();
      };
      // A dialog that appeared while no request left the page is holding the order and is never confirmed.
      // Once the request was sent, a dialog is ignored as it is for makers.
      if (submitCapture.clientOrderId === null && getVisibleDialogs().some(dialog => !dialogsBeforeClick.has(dialog))) {
        throw createTerminalLadderError(
          '吃单后出现确认弹窗，未自动确认，已停止',
          'A confirmation dialog appeared after the taker order; it was not confirmed and the task stopped',
          acknowledgementError,
        );
      }
      if (acknowledgementError) {
        const stopped = isLadderStoppedError(acknowledgementError) || abortSignal?.aborted === true;
        if (submitCapture.clientOrderId === null) {
          // No place-order request left the page, so nothing was placed; Binance's own reason is reported.
          takerBudget.remaining += 1;
          throw acknowledgementError;
        }
        if (stopped) {
          // The request reached the exchange; it counts as sent and the loop then honors Stop.
          logTaker('stopped after the request was sent', { symbol: plan.symbol, clientOrderId: submitCapture.clientOrderId });
          recordPlacedTaker();
          return { status: 'placed' };
        }
        if (isConfirmedTakerRejection(submitCapture)) {
          takerBudget.remaining += 1;
          if (submitCapture.apiErrors[0].code === BINANCE_MIN_NOTIONAL_ERROR_CODE) {
            // Nothing was placed; this round's slots go to Post Only instead of failing the round,
            // and the forfeited share is not carried to the next round.
            logTaker('rejected below the minimum notional', { symbol: plan.symbol, qty: takerQty });
            return { status: 'skipped', reason: 'min_notional_rejected' };
          }
          throw acknowledgementError;
        }
        const placed = await waitForTakerOrderEvidence(
          submitCapture.clientOrderId,
          TAKER_OUTCOME_EVIDENCE_TIMEOUT_MS,
          abortSignal,
        );
        if (!placed) {
          // Without account-stream proof the maker classification applies unchanged: a rate limit or
          // an unconfirmed submission ends the round and continuous close resumes, anything else ends the
          // task. A single rate-limited response means the request was not accepted, so its slot returns to
          // the session carry (still capped at one order).
          if (acknowledgementError.continuousRecoveryKind === 'rate_limited'
            && submitCapture.responseDiagnostics.length === 1 && submitCapture.apiSuccesses.length === 0) {
            takerBudget.remaining += 1;
          }
          throw acknowledgementError;
        }
        logTaker('acknowledgement resolved by account stream', { symbol: plan.symbol, clientOrderId: submitCapture.clientOrderId });
      }
      recordPlacedTaker();
      return { status: 'placed' };
    } catch (error) {
      if (!clicked) takerBudget.remaining += 1;
      failure = error;
      throw error;
    } finally {
      if (!isPostOnlyOrderTypeActive()) {
        let restored = false;
        let restoreError = null;
        try {
          restored = await ensurePostOnlyOrderType();
        } catch (error) {
          restoreError = error;
        }
        if (!restored) {
          // A market form must never carry into the next order, so this replaces any pending error.
          marketFormLeftByLadder = true;
          throw createTerminalLadderError(
            '吃单后未能切回只做 Maker，已停止',
            'Could not return to Post Only after the taker order; stopped',
            failure ?? restoreError,
          );
        }
      }
    }
  }

  async function executeLadderPlan(
    plan,
    progress,
    setExecutionStatus,
    abortSignal = null,
    options = null,
  ) {
    if (!findTradeInputs()) {
      throw createContinuousRecoverableLadderError('controls_not_ready', '未能确定唯一的当前交易表单输入框');
    }

    let done = 0;
    let repriceAttempts = 0;
    let consecutiveRepriceAttempts = 0;
    let lastRepriceApiErrorCode = null;
    let previousAcknowledgedInputs = null;
    let maxOpenOrdersRecoveryAttempts = 0;
    // The round's taker count is allocated once, on its first plan; rebuilt plans spend what remains.
    const takerBudget = options?.takerBudget || null;
    if (takerBudget && !takerBudget.allocated) {
      takerBudget.remaining = allocateLadderTakerOrders({
        levels: plan.orders.length,
        percent: takerBudget.percent,
        carry: takerBudget.carry,
      });
      takerBudget.allocated = true;
    }
    // A rebuilt plan still belongs to this round and follows the makers it still has open.
    let refreshBeforeMaker = getLadderReferenceMakerPrice(progress, plan.spec.priceSide) !== null;
    /**
     * A confirmed max-open-orders rejection, of a maker or a market order, releases capacity once per
     * round; true means the same slot is retried. Any other error returns false for the caller to handle.
     */
    const recoverMaxOpenOrdersCapacity = async error => {
      if (!isRecoverableMaxOpenOrdersFailure(plan, error, options?.allowMaxOpenOrdersRecovery)) return false;
      if (maxOpenOrdersRecoveryAttempts > 0) {
        throw createContinuousRoundRecoveryError(
          'order_capacity_not_ready',
          '已释放挂单名额，但本轮仍达到最大下单限制',
        );
      }
      maxOpenOrdersRecoveryAttempts += 1;
      const recovery = await cancelCurrentSymbolOpenOrdersForPlan(
        plan,
        progress,
        setExecutionStatus,
        abortSignal,
        {
          strategy: 'farthest_for_capacity',
          unresolvedCapacityOrders: options.unresolvedCapacityOrders,
          confirmedCancelledOrders: options.confirmedCancelledOrders,
        },
      );
      throwIfAborted(abortSignal);
      if (!recovery?.ok) {
        const message = recovery?.message || '未能释放挂单名额';
        if (['symbol_changed', 'dialog_not_closed', 'capacity_terminal'].includes(recovery?.status)) {
          throw new Error(message);
        }
        throw createContinuousRoundRecoveryError(
          'order_capacity_not_ready',
          message,
        );
      }
      return true;
    };
    while (done < plan.orders.length) {
      throwIfAborted(abortSignal);
      if (ladderStopRequested) break;
      if (pendingLadderCancel) {
        // The previous order is settled and the next one not started.
        await pauseLadderForPendingCancel(progress, abortSignal);
        previousAcknowledgedInputs = null;
        // The book moved while the ladder was paused.
        refreshBeforeMaker = true;
        continue;
      }
      if (takerBudget?.remaining > 0) {
        let takerResult;
        try {
          takerResult = await executeLadderTakerOrder(
            plan,
            plan.orders[done],
            done,
            setExecutionStatus,
            abortSignal,
            takerBudget,
          );
        } catch (e) {
          // A confirmed rejection already returned its budget unit, so the retry sends the same market order.
          if (await recoverMaxOpenOrdersCapacity(e)) continue;
          throw e;
        }
        if (takerResult.status === 'skipped') {
          // A skip after the market form was used must not treat its inputs as the last submitted maker.
          previousAcknowledgedInputs = null;
          // This round's remaining taker slots are placed as Post Only and the reason stays visible.
          takerBudget.skippedReason = takerResult.reason;
          takerBudget.remaining = 0;
          const [zhReason, enReason] = MARKET_QTY_REJECTION_COPY[takerResult.reason];
          const detail = localizedText(`本轮吃单改为挂单：${zhReason}`, `Taker orders placed as Post Only this round: ${enReason}`);
          setExecutionStatus(combineLocalizedText([plan.spec.statusLabel, detail], '：'), detail);
          continue;
        }
        done++;
        recordLadderSubmittedOrder(progress);
        // The market form replaced the inputs; the next maker write starts from a fresh form.
        previousAcknowledgedInputs = null;
        refreshBeforeMaker = true;
        setExecutionStatus(localizedActionStatus(
          plan.spec.statusLabel,
          `已吃单 ${done}/${plan.orders.length} 笔`,
          ` taker orders sent ${done}/${plan.orders.length}`,
        ), null);
        throwIfAborted(abortSignal);
        continue;
      }
      if (refreshBeforeMaker) {
        // Remaining makers are priced from the book as it stands after the market orders.
        refreshBeforeMaker = false;
        refreshRemainingLadderOrders(plan, done, getLadderReferenceMakerPrice(progress, plan.spec.priceSide));
      }
      const order = plan.orders[done];
      let acknowledgedClientOrderId = null;
      try {
        assertLadderExecutionContext(plan);
        if (!(await ensurePostOnlyOrderType())) throw new Error('执行中只做 Maker 已失效，请刷新页面后重试');
        throwIfAborted(abortSignal);
        assertLadderExecutionContext(plan);
        assertLadderMakerPrice(plan, order.price);

        await waitForReadyLadderSubmitButton(plan, abortSignal);
        throwIfAborted(abortSignal);
        assertLadderExecutionContext(plan);
        assertLadderMakerPrice(plan, order.price);

        if (!findTradeInputs()) {
          throw createContinuousRecoverableLadderError(
            'controls_not_ready',
            '未能确定唯一的当前交易表单输入框',
          );
        }

        const synchronizedInputs = await syncTradeInputs(order.price, order.qty, {
          priceLabel: '计划价',
          qtyLabel: '计划量',
          settleControlledForm: true,
          previousSubmittedInputs: previousAcknowledgedInputs,
          abortSignal,
        });
        throwIfAborted(abortSignal);
        const submittedPrice = synchronizedInputs.submittedPrice;
        assertLadderExecutionContext(plan);
        assertLadderMakerPrice(plan, submittedPrice);

        const button = await waitForReadyLadderSubmitButton(plan, abortSignal);
        throwIfAborted(abortSignal);
        assertLadderExecutionContext(plan);
        // Reacquire after the button wait; share only this synchronous validation read.
        const currentInputs = findTradeInputs();
        assertSubmittedPriceMatchesExpectedPrice(
          order.price,
          currentInputs?.priceInput.value || '',
          '计划价',
        );
        assertSubmittedQtyMatchesExpectedQty(
          order.qty,
          currentInputs?.qtyInput.value || '',
          '计划量',
        );

        if (!CFG.SAFE_MODE) {
          const previousFeedback = takeOrderFeedbackSnapshot();
          const submitCaptureId = beginLadderSubmitResponseCapture({ kind: 'maker', symbol: plan.symbol });
          const submitCapture = activeLadderSubmitCapture;
          let chartSubmitCapture = null;
          try {
            throwIfAborted(abortSignal);
            chartSubmitCapture = options?.chartSaveController?.beginSubmitCapture(
              options.chartSaveRound,
            ) || null;
            button.click();
            setExecutionStatus(
              localizedActionStatus(
                plan.spec.statusLabel,
                `挂单 ${done + 1}/${plan.orders.length} 确认中`,
                ` order ${done + 1}/${plan.orders.length} confirming`,
              ),
              localizedText(
                `第 ${done + 1} 笔确认中`,
                `Order ${done + 1} confirming`,
              ),
            );
            waitForTradeUiMutation({ timeoutMs: 500 });
            try {
              await waitForOrderSubmitAcknowledgement(
                button,
                plan.spec.label,
                previousFeedback,
                submitCaptureId,
                plan.spec.mode,
                abortSignal,
              );
            } catch (error) {
              throwIfOrderRequestBlocked(submitCapture, error);
              throw error;
            }
            throwIfOrderRequestBlocked(submitCapture, null);
            acknowledgedClientOrderId = submitCapture.clientOrderId;
          } finally {
            endLadderSubmitResponseCapture(submitCaptureId, { stopped: abortSignal?.aborted === true });
            if (chartSubmitCapture) {
              try {
                await options.chartSaveController.completeSubmitCapture(chartSubmitCapture);
              } catch (error) {
                err('订单线图表保存捕获清理失败:', error);
                try {
                  options.chartSaveController.flush();
                } catch (flushError) {
                  err('订单线图表保存刷新失败:', flushError);
                }
              }
            }
          }
          previousAcknowledgedInputs = {
            submittedPrice: synchronizedInputs.submittedPrice,
            submittedQty: synchronizedInputs.submittedQty,
          };
        }
      } catch (e) {
        if (await recoverMaxOpenOrdersCapacity(e)) continue;
        if (!isRetryableLadderMakerPriceFailure(plan, e)) throw e;
        if (isBinancePostOnlyMakerRejectCode(e?.binanceCode)) {
          lastRepriceApiErrorCode = e.binanceCode;
        }
        repriceAttempts += 1;
        consecutiveRepriceAttempts += 1;
        const shouldPause = consecutiveRepriceAttempts >= LADDER_REPRICE_PAUSE_EVERY_ATTEMPTS;
        const remainingLevels = plan.orders.length - done;
        const repriceDetail = shouldPause
          ? localizedText(
            `盘口持续移动，3s 后继续 · 剩余 ${remainingLevels} 档 · 已刷新 ${repriceAttempts} 次`,
            `Order book keeps moving; continue in 3s · ${remainingLevels} remaining · Refreshed ${repriceAttempts} times`,
          )
          : localizedText(
            `盘口已移动，刷新剩余 ${remainingLevels} 档 · 已刷新 ${repriceAttempts} 次`,
            `Order book moved; refreshing ${remainingLevels} remaining · Refreshed ${repriceAttempts} times`,
          );
        setExecutionStatus(
          combineLocalizedText([plan.spec.statusLabel, repriceDetail], '：'),
          repriceDetail,
        );
        await waitForPromiseOrAbort(
          delay(shouldPause ? LADDER_REPRICE_PAUSE_MS : LADDER_REPRICE_DELAY_MS),
          abortSignal,
        );
        throwIfAborted(abortSignal);
        if (ladderStopRequested) break;
        refreshRemainingLadderOrders(plan, done, getLadderReferenceMakerPrice(progress, plan.spec.priceSide));
        if (shouldPause) consecutiveRepriceAttempts = 0;
        continue;
      }
      if (!CFG.SAFE_MODE) {
        recordLadderAcknowledgedMaker(progress, { price: order.price, clientOrderId: acknowledgedClientOrderId });
      }
      done++;
      consecutiveRepriceAttempts = 0;
      recordLadderSubmittedOrder(progress);
      setExecutionStatus(localizedActionStatus(
        plan.spec.statusLabel,
        `已挂 ${done}/${plan.orders.length} 笔`,
        ` placed ${done}/${plan.orders.length}`,
      ), null);
      throwIfAborted(abortSignal);
    }
    return { done, repriceAttempts, lastRepriceApiErrorCode };
  }

  /**
   * User actions refuse a busy lock instead of queuing a stale click. Background work that must not be lost
   * waits (`wait`), cancellable through `signal` when the request can go stale.
   * A queued exclusive request also refuses an unqueued one, so this tab's own rebalance, queued or held,
   * blocks its user actions; the refusal names this tab then instead of blaming another one.
   */
  async function withAccountOperationLock(mode, operation, { wait = false, signal, reportUnavailable = true } = {}) {
    if (!navigator.locks) throw new Error('Account operations require Web Locks');
    const exclusive = mode === 'exclusive';
    if (exclusive) ownExclusiveAccountOperationRequests += 1;
    try {
      return await navigator.locks.request('userscripts:usdt-account-operation:v1', {
        mode, ...(wait ? (signal ? { signal } : {}) : { ifAvailable: true }),
      }, async (lock) => {
        if (!lock) {
          const ownRebalance = ownExclusiveAccountOperationRequests > (exclusive ? 1 : 0);
          const message = ownRebalance
            ? PANEL_COPY.automaticRebalance.accountBusyThisTab
            : PANEL_COPY.automaticRebalance.accountBusy;
          if (reportUnavailable) setLadderStatus(message);
          return { status: 'not_started', message };
        }
        return operation();
      });
    } finally {
      if (exclusive) ownExclusiveAccountOperationRequests -= 1;
    }
  }

  async function startLadder(
    actionType,
    continuousProgress = null,
    chartSaveController = null,
    unresolvedCapacityOrders = null,
    confirmedCancelledOrders = null,
    takerCarry = null,
  ) {
    const spec = getLadderActionSpec(actionType);
    if (!spec) {
      setLadderStatus(localizedText("未知阶梯动作", "Unknown ladder action"));
      return { status: 'not_started' };
    }
    const continuousSession = continuousProgress !== null;
    if (continuousSession && (!unresolvedCapacityOrders || !confirmedCancelledOrders)) {
      throw new Error('Continuous rounds require the session cancellation ledgers');
    }
    // A single click keeps its own ledgers: the close preflight and capacity recovery share the
    // confirmed cancellations, so a row either already ended or cancelled is never clicked again.
    const roundUnresolvedCapacityOrders = continuousSession ? unresolvedCapacityOrders : new Set();
    const roundConfirmedCancelledOrders = continuousSession ? confirmedCancelledOrders : new Map();
    const setStartStatus = (singleStatus, continuousDetail) => {
      setLadderStatus(
        continuousSession
          ? combineLocalizedText([localizedContinuousAction(spec.statusLabel), continuousDetail], ' · ')
          : singleStatus,
      );
    };
    const actionSymbol = getCurrentSymbol();
    if (!isCurrentObservedSymbol(actionSymbol)) {
      setStartStatus(
        localizedActionStatus(spec.statusLabel, '尚未开始：交易对正在切换', ' not started: symbol is changing'),
        localizedText('尚未开始 · 交易对正在切换', 'Not started · Symbol is changing'),
      );
      return { status: 'not_started' };
    }
    if (cancelCurrentSymbolOpenOrdersTask) {
      setStartStatus(
        localizedActionStatus(spec.statusLabel, '尚未开始：撤单处理中', ' not started: cancelling orders'),
        localizedText('尚未开始 · 撤单处理中', 'Not started · Cancelling orders'),
      );
      return { status: 'not_started' };
    }
    if (singleOrderTask) {
      return { status: 'not_started' };
    }
    if (ladderTask) {
      setStartStatus(
        localizedActionStatus(spec.statusLabel, '尚未开始：已有阶梯任务正在执行，请先停止', ' not started: another ladder is running; stop it first'),
        localizedText('尚未开始 · 已有阶梯任务正在执行，请先停止', 'Not started · Another ladder is running; stop it first'),
      );
      return { status: 'not_started' };
    }
    if (continuousLadderTask && !continuousSession) {
      setLadderStatus(localizedActionStatus(
        spec.statusLabel,
        '尚未开始：连续交易正在运行，请先停止',
        ' not started: continuous trading is running; stop it first',
      ));
      return { status: 'not_started' };
    }
    if (spec?.mode === 'CLOSE' && !isCloseSnapshotReady(actionSymbol)) {
      setStartStatus(
        localizedActionStatus(spec.statusLabel, '尚未开始：仓位确认中', ' not started: confirming positions'),
        localizedText('尚未开始 · 仓位确认中', 'Not started · Confirming positions'),
      );
      return { status: 'not_started' };
    }
    // The plan must use the precision profile the user clicked under; a stale button can outlive it.
    const actionPrecision = readCurrentOrderbookPrecisionValue();
    if (!actionPrecision) {
      setStartStatus(
        localizedActionStatus(spec.statusLabel, '尚未开始：未识别价格精度', ' not started: price precision not recognized'),
        localizedText('尚未开始 · 未识别价格精度', 'Not started · Price precision not recognized'),
      );
      return { status: 'not_started' };
    }
    ladderStopRequested = false;
    if (!continuousSession) latestTakerStats = createTakerStats({ label: spec.statusLabel, positionSide: spec.side });
    const abortController = new AbortController();
    const progress = createLadderProgress();
    const setExecutionStatus = (singleStatus, continuousDetail) => {
      if (continuousSession) {
        setLadderStatus(formatActiveContinuousLadderProgress(
          spec.statusLabel,
          continuousDetail,
          continuousProgress,
          progress,
        ));
        return;
      }
      setLadderStatus(singleStatus);
    };
    let chartSaveRound = null;
    // A continuous round already runs inside its session lock. A single ladder counts as started only once
    // it holds the account lock, so a click the lock refuses leaves an in-flight rebalance untouched.
    let accountLockAcquired = continuousSession;
    if (continuousSession) invalidateUsdtRebalanceEligibility();
    ladderAbortController = abortController;
    clearKeptLadderFailure();
    activeLadderActionType = actionType;
    if (continuousSession) activeContinuousLadderRoundProgress = progress;
    activeLadderPanelContext = {
      mode: spec.mode,
      symbol: actionSymbol,
      precision: actionPrecision,
    };
    const feedbackStartedAt = performance.now();
    setExecutionStatus(
      localizedActionStatus(spec.statusLabel, '准备中', ' preparing'),
      localizedText('准备中', 'Preparing'),
    );
    const executeRound = async () => {
      throwIfAborted(abortController.signal);
      chartSaveRound = chartSaveController?.beginRound() || null;
      // Read once per round: a change while the round runs applies from the next round.
      const takerBudget = {
        percent: getLadderTakerPercent(spec.mode, actionSymbol, activeLadderPanelContext.precision),
        carry: takerCarry,
        allocated: false,
        remaining: 0,
        skippedReason: null,
      };
      let execution;
      try {
        execution = await runLadderPlanWithOpenOrderReplacement(
          actionType,
          progress,
          setExecutionStatus,
          abortController.signal,
          {
            allowMaxOpenOrdersRecovery: spec.mode === 'CLOSE',
            unresolvedCapacityOrders: roundUnresolvedCapacityOrders,
            confirmedCancelledOrders: roundConfirmedCancelledOrders,
            allowReduceOnlyRecovery: continuousSession && spec.mode === 'CLOSE',
            chartSaveController,
            chartSaveRound,
            takerBudget,
            startContext: { stage: 'start', symbol: actionSymbol, precision: actionPrecision },
          },
        );
      } finally {
        // Slots that never reached a click stay owed to the session; a rule-based skip forfeits them.
        if (takerCarry && takerBudget.remaining > 0 && !takerBudget.skippedReason) {
          returnUnspentTakerOrders(takerCarry, takerBudget.remaining);
        }
      }
      const {
        plan,
        done,
        repriceAttempts,
        lastRepriceApiErrorCode,
      } = execution;
      const takerNote = formatTakerSkipNote(takerBudget.skippedReason);
      return {
        plan,
        done,
        repriceAttempts,
        lastRepriceApiErrorCode,
        wasStopped: ladderStopRequested,
        takerNote,
      };
    };
    const executionTask = (async () => {
      let result;
      try {
        result = await (continuousSession
          ? executeRound()
          : withAccountOperationLock('shared', () => {
            accountLockAcquired = true;
            invalidateUsdtRebalanceEligibility();
            return executeRound();
          }));
      } catch (executionError) {
        if (chartSaveRound) {
          try {
            chartSaveController.endRound(chartSaveRound);
          } catch (chartSaveError) {
            if (chartSaveError !== executionError) {
              err('阶梯轮次失败后的图表保存清理失败:', chartSaveError);
            }
          }
        }
        throw executionError;
      }
      if (chartSaveRound) chartSaveController.endRound(chartSaveRound);
      return result;
    })();
    ladderTask = keepInteractionFeedbackVisible(executionTask, {
      startedAtMs: feedbackStartedAt,
      minimumMs: LADDER_ACTION_FEEDBACK_MIN_MS,
      now: () => performance.now(),
      delay,
    })
      .then((outcome) => {
        if (outcome.status === 'not_started') {
          throwIfAborted(abortController.signal);
          return outcome;
        }
        const { plan, done, repriceAttempts, lastRepriceApiErrorCode, wasStopped, takerNote } = outcome;
        if (!isCurrentObservedSymbol(actionSymbol)) {
          if (!continuousSession) {
            setLadderStatus(formatInterruptedLadderProgress(
              spec.statusLabel,
              localizedText('交易对已切换', 'Symbol changed'),
              progress,
            ));
          }
          return {
            status: 'interrupted',
            reason: '交易对已切换',
            progress: snapshotLadderProgress(progress),
          };
        }
        const diagnostics = formatLadderRepriceDiagnostics(repriceAttempts, lastRepriceApiErrorCode);
        if (!continuousSession) {
          setLadderStatus(
            wasStopped
              ? combineLocalizedText([formatStoppedLadderProgress(spec.statusLabel, progress), diagnostics, takerNote])
              : combineLocalizedText([formatCompletedLadderProgress(
                  spec.statusLabel,
                  done,
                  plan.orders.length,
                  progress,
                ), diagnostics, takerNote]),
          );
        }
        return {
          status: wasStopped ? 'stopped' : 'completed',
          progress: snapshotLadderProgress(progress),
          takerNote,
        };
      })
      .catch(async (e) => {
        if (isLadderStoppedError(e)) {
          if (!continuousSession && isCurrentObservedSymbol(actionSymbol)) {
            setLadderStatus(formatStoppedLadderProgress(spec.statusLabel, progress));
          }
          return {
            status: 'stopped',
            progress: snapshotLadderProgress(progress),
          };
        }
        if (isClosePositionCompletedError(e)) {
          if (!continuousSession && isCurrentObservedSymbol(actionSymbol)) {
            setLadderStatus(formatPositionClosedLadderProgress(spec.statusLabel, progress));
          }
          return {
            status: 'position_closed',
            reason: e.message,
            progress: snapshotLadderProgress(progress),
          };
        }
        if (
          spec.mode === 'CLOSE'
          && e?.safeNoSubmit === true
          && e.skipImmediateCloseRecheck !== true
        ) {
          try {
            await throwIfClosePositionCompleted(
              { spec, symbol: actionSymbol },
              abortController.signal,
            );
          } catch (positionError) {
            if (isClosePositionCompletedError(positionError)) {
              if (!continuousSession && isCurrentObservedSymbol(actionSymbol)) {
                setLadderStatus(formatPositionClosedLadderProgress(spec.statusLabel, progress));
              }
              return {
                status: 'position_closed',
                reason: positionError.message,
                progress: snapshotLadderProgress(progress),
              };
            }
            if (isLadderStoppedError(positionError)) {
              if (!continuousSession && isCurrentObservedSymbol(actionSymbol)) {
                setLadderStatus(formatStoppedLadderProgress(spec.statusLabel, progress));
              }
              return { status: 'stopped', progress: snapshotLadderProgress(progress) };
            }
            err('安全失败后确认当前方向持仓失败:', positionError);
          }
        }
        err('Maker 阶梯执行失败:', e);
        if (!isCurrentObservedSymbol(actionSymbol)) {
          if (!continuousSession) {
            setLadderStatus(formatInterruptedLadderProgress(
              spec.statusLabel,
              localizedText('交易对已切换', 'Symbol changed'),
              progress,
            ));
          }
          return {
            status: 'interrupted',
            reason: '交易对已切换',
            progress: snapshotLadderProgress(progress),
          };
        }
        const failureMessage = localizeKnownUiStatus(
          e?.localizedText || e?.message || localizedText('未知错误', 'Unknown error'),
        );
        const failureText = formatFailedLadderProgress(spec.statusLabel, failureMessage, progress);
        const failureTitle = e?.statusTitle
          ? formatFailedLadderProgress(
            spec.statusLabel,
            localizeKnownUiStatus(e.localizedStatusTitle || e.statusTitle),
            progress,
          )
          : failureText;
        if (!continuousSession) {
          setLadderStatus(failureText, failureTitle);
          keepLadderFailureBesideCancel(actionSymbol, failureText);
        }
        return {
          status: 'failed',
          error: e,
          reason: failureMessage,
          titleReason: e?.localizedStatusTitle || e?.statusTitle || failureMessage,
          progress: snapshotLadderProgress(progress),
        };
      })
      .finally(() => {
        if (ladderAbortController === abortController) ladderAbortController = null;
        if (activeContinuousLadderRoundProgress === progress) {
          activeContinuousLadderRoundProgress = null;
        }
        ladderTask = null;
        activeLadderActionType = null;
        activeLadderPanelContext = null;
        ladderStopRequested = false;
        // A cancellation clicked during the last order, or before a stop or failure, still runs.
        if (pendingLadderCancel) void startPendingLadderCancel();
        if (!continuousSession) restartUsdtRebalanceEligibilityAfterTradingAction(accountLockAcquired);
        scheduleRenderPanel();
      });
    scheduleRenderPanel();
    return await ladderTask;
  }

  async function readContinuousLadderReadiness(
    actionType,
    actionSymbol,
    positionCheckState,
    abortSignal,
  ) {
    const spec = getLadderActionSpec(actionType);
    if (!spec || spec.mode !== 'CLOSE') {
      throw new Error('连续交易仅支持阶梯平仓');
    }
    if (!isCurrentObservedSymbol(actionSymbol)) {
      return { status: 'stopped', reason: 'symbol_changed' };
    }
    if (getActiveTradeMode() !== spec.mode) {
      return { status: 'stopped', reason: 'mode_changed' };
    }
    if (
      ladderTask
      || singleOrderTask
      || cancelCurrentSymbolOpenOrdersTask
      || !readCurrentOrderbookPrecisionValue()
    ) {
      return { status: 'waiting' };
    }
    const button = spec.buttonGetter();
    if (
      !isCloseSnapshotReady(actionSymbol)
      || !button
      || !button.isConnected
      || !isVisibleElement(button)
      || isSubmitButtonBusy(button)
    ) {
      const now = Date.now();
      const retryAt = positionCheckState.retryAt || 0;
      if (
        now >= retryAt
        && now - positionCheckState.checkedAt >= CONTINUOUS_CLOSE_POSITION_CHECK_MS
      ) {
        positionCheckState.checkedAt = now;
        try {
          await throwIfClosePositionCompleted({ spec, symbol: actionSymbol }, abortSignal);
          positionCheckState.retryAt = 0;
        } catch (error) {
          if (isClosePositionCompletedError(error) || isLadderStoppedError(error)) throw error;
          const recovery = resolveContinuousLadderRecovery(error);
          if (!recovery) throw error;
          positionCheckState.retryAt = Date.now() + recovery.cooldownMs;
        }
      }
      return { status: 'waiting' };
    }
    return { status: 'ready' };
  }

  function getContinuousLadderStopReason(reason) {
    const reasonTextByCode = {
      symbol_changed: localizedText('交易对已切换', 'Symbol changed'),
      mode_changed: localizedText('开仓/平仓模式已切换', 'Trade mode changed'),
    };
    const reasonText = reasonTextByCode[reason];
    if (!reasonText) throw new Error(`未知连续交易停止原因：${reason}`);
    return reasonText;
  }

  function setContinuousLadderProgressStatus(
    label,
    phase,
    progress,
    reason = null,
    titleReason = reason,
  ) {
    setLadderStatus(
      formatContinuousLadderProgress(label, phase, progress, reason),
      formatContinuousLadderProgress(label, phase, progress, titleReason),
    );
  }

  async function startContinuousChartSaveCoalescing(signal, actionSymbol) {
    try {
      const target = findBinanceTradingViewTarget(document);
      if (!target) return null;
      return await afterTradingViewMarkerSaves(target.tradingViewApi, () => {
        throwIfAborted(signal);
        if (!isCurrentObservedSymbol(actionSymbol)
          || findBinanceTradingViewTarget(document)?.tradingViewApi !== target.tradingViewApi) {
          throw createLadderStoppedError();
        }
        return createTradingViewContinuousSaveController(target.tradingViewApi, {
          settleQuietMs: CONTINUOUS_CHART_REMOVE_SAVE_QUIET_MS,
          maxWaitMs: CONTINUOUS_CHART_REMOVE_SAVE_MAX_WAIT_MS,
          submitEventDiscoveryMs: CONTINUOUS_CHART_SUBMIT_EVENT_WAIT_MS,
          onToolNameContractBreak: reportCoalescerToolNameBreak,
        });
      }, { signal });
    } catch (error) {
      if (isLadderStoppedError(error) || error.name === 'TradingViewMarkerSaveDrainTimeoutError') throw error;
      warn('未启用连续交易图表保存合并:', error?.message || error);
      return null;
    }
  }

  function stopContinuousChartSaveCoalescing(coalescer) {
    if (!coalescer) return;
    try {
      const result = coalescer.stop();
      log('连续交易图表保存已合并', result);
    } catch (error) {
      err('连续交易图表保存合并清理失败:', error);
    } finally {
      if (continuousChartSaveController === coalescer) {
        continuousChartSaveController = null;
      }
    }
  }

  /**
   * Reads the authoritative Basic open-order count for `symbol` before a continuous round.
   * Only explicit transient transport/rate-limit errors recover; contract, auth, and parse faults fail fast.
   */
  async function readContinuousCleanupBasicOrderCount(symbol, abortSignal) {
    throwIfAborted(abortSignal);
    if (!await waitForPromiseOrAbort(waitForBncHeaders(symbol), abortSignal)) {
      throw createContinuousRecoverableLadderError(
        'open_orders_not_ready',
        '检查挂单堆积时币安请求头尚未就绪',
      );
    }
    let payload;
    try {
      payload = await fetchUsdtRebalanceBapi('/bapi/futures/v1/private/future/order/open-orders', {
        method: 'POST',
        body: {},
        label: '基础委托接口',
        timeoutMs: ACCOUNT_READ_TIMEOUT_MS,
        signal: abortSignal,
      });
    } catch (error) {
      throwIfAborted(abortSignal);
      if ([418, 429].includes(error?.httpStatus)) {
        const rateLimitError = createContinuousRecoverableLadderError(
          'rate_limited',
          '基础委托查询请求频率受限',
        );
        rateLimitError.continuousRecoveryCooldownMs = resolveBinanceRateLimitCooldownMs(error.retryAfter);
        throw rateLimitError;
      }
      const isTransient = error?.name === 'AbortError'
        || error instanceof TypeError
        || error?.httpStatus === 408
        || (error?.httpStatus >= 500 && error.httpStatus < 600);
      if (isTransient) {
        throw createContinuousRecoverableLadderError(
          'open_orders_not_ready',
          '基础委托查询暂未完成',
        );
      }
      throw error;
    }
    throwIfAborted(abortSignal);
    return countCurrentSymbolBasicOrders(payload, symbol);
  }

  async function startContinuousLadder(actionType) {
    const spec = getLadderActionSpec(actionType);
    if (!spec || spec.mode !== 'CLOSE') return startLadder(actionType);
    if (continuousLadderTask) return continuousLadderTask;

    const actionSymbol = getCurrentSymbol();
    if (!isCurrentObservedSymbol(actionSymbol)) {
      setLadderStatus(localizedActionStatus(
        spec.statusLabel,
        '尚未开始：交易对正在切换',
        ' not started: symbol is changing',
      ));
      return { status: 'not_started' };
    }

    const abortController = new AbortController();
    const continuousProgress = createContinuousLadderProgress();
    const unresolvedCapacityOrders = new Set();
    // Native lists can retain terminal orders across rounds. Keep identities, never reusable quantity.
    const confirmedCancelledOrders = new Map();
    const takerCarry = createTakerCarry();
    const positionCheckState = { checkedAt: Date.now(), retryAt: 0 };
    let chartSaveCoalescer = null;
    continuousLadderAbortController = abortController;
    clearKeptLadderFailure();
    continuousChartSaveController = chartSaveCoalescer;
    activeContinuousLadderActionType = actionType;
    activeContinuousLadderProgress = continuousProgress;

    let sessionLockAcquired = false;
    const executionTask = withAccountOperationLock('shared', async () => {
      sessionLockAcquired = true;
      // Stop can arrive while the lock callback is pending, before any page mutation.
      throwIfAborted(abortController.signal);
      latestTakerStats = createTakerStats({ label: localizedContinuousAction(spec.statusLabel), positionSide: spec.side });
      chartSaveCoalescer = await startContinuousChartSaveCoalescing(abortController.signal, actionSymbol);
      continuousChartSaveController = chartSaveCoalescer;
      throwIfAborted(abortController.signal);
      while (true) {
        throwIfAborted(abortController.signal);
        if (!isCurrentObservedSymbol(actionSymbol)) {
          setContinuousLadderProgressStatus(
            spec.statusLabel,
            'stopped',
            continuousProgress,
            getContinuousLadderStopReason('symbol_changed'),
          );
          return { status: 'stopped', reason: 'symbol_changed' };
        }
        if (getActiveTradeMode() !== spec.mode) {
          setContinuousLadderProgressStatus(
            spec.statusLabel,
            'stopped',
            continuousProgress,
            getContinuousLadderStopReason('mode_changed'),
          );
          return { status: 'stopped', reason: 'mode_changed' };
        }
        if (cancelCurrentSymbolOpenOrdersTask) {
          await waitForPromiseOrAbort(
            cancelCurrentSymbolOpenOrdersTask.catch(() => null),
            abortController.signal,
          );
          continue;
        }

        // Fast-path prune: the account-wide tab count includes every symbol and conditional orders,
        // so any valid count below the threshold proves this symbol's Basic count is below it too.
        let cleanupRecovery = null;
        const tabOpenOrdersCount = getOpenOrdersTabCount();
        if (tabOpenOrdersCount === null || tabOpenOrdersCount >= CONTINUOUS_LADDER_AUTO_CLEANUP_THRESHOLD) {
          let basicOrderCount = 0;
          try {
            basicOrderCount = await readContinuousCleanupBasicOrderCount(actionSymbol, abortController.signal);
          } catch (error) {
            const readRecovery = resolveContinuousLadderRecovery(error);
            if (!readRecovery) throw error;
            cleanupRecovery = readRecovery;
          }
          if (!cleanupRecovery) {
            if (cancelCurrentSymbolOpenOrdersTask) {
              await waitForPromiseOrAbort(
                cancelCurrentSymbolOpenOrdersTask.catch(() => null),
                abortController.signal,
              );
              continue;
            }
            if (!isCurrentObservedSymbol(actionSymbol)) {
              setContinuousLadderProgressStatus(
                spec.statusLabel,
                'stopped',
                continuousProgress,
                getContinuousLadderStopReason('symbol_changed'),
              );
              return { status: 'stopped', reason: 'symbol_changed' };
            }
            if (getActiveTradeMode() !== spec.mode) {
              setContinuousLadderProgressStatus(
                spec.statusLabel,
                'stopped',
                continuousProgress,
                getContinuousLadderStopReason('mode_changed'),
              );
              return { status: 'stopped', reason: 'mode_changed' };
            }
            if (basicOrderCount >= CONTINUOUS_LADDER_AUTO_CLEANUP_THRESHOLD) {
              const reportCleanupStatus = (detail) => {
                if (abortController.signal.aborted) return;
                setContinuousLadderProgressStatus(
                  spec.statusLabel,
                  'running',
                  continuousProgress,
                  localizeKnownUiStatus(detail),
                );
              };
              reportCleanupStatus(localizedText(
                `挂单达 ${basicOrderCount} 笔，自动撤单中`,
                `Reached ${basicOrderCount} basic orders; auto-cancelling`,
              ));
              const cleanupResult = await runCancelTask(actionSymbol, {
                autoConfirm: true,
                showNoOrdersFeedback: false,
                abortSignal: abortController.signal,
                onStatus: reportCleanupStatus,
              });
              throwIfAborted(abortController.signal);
              if (
                cleanupResult.status === 'symbol_changed'
                || cleanupResult.status === 'symbol_changing'
                || !isCurrentObservedSymbol(actionSymbol)
              ) {
                setContinuousLadderProgressStatus(
                  spec.statusLabel,
                  'stopped',
                  continuousProgress,
                  getContinuousLadderStopReason('symbol_changed'),
                );
                return { status: 'stopped', reason: 'symbol_changed' };
              }
              if (getActiveTradeMode() !== spec.mode) {
                setContinuousLadderProgressStatus(
                  spec.statusLabel,
                  'stopped',
                  continuousProgress,
                  getContinuousLadderStopReason('mode_changed'),
                );
                return { status: 'stopped', reason: 'mode_changed' };
              }
              if (!cleanupResult.ok) {
                const failureReason = localizeKnownUiStatus(cleanupResult.message || '挂单自动清理失败');
                const phase = cleanupResult.status === 'aborted' ? 'interrupted' : 'failed';
                setContinuousLadderProgressStatus(
                  spec.statusLabel,
                  phase,
                  continuousProgress,
                  failureReason,
                );
                return { status: phase, reason: failureReason };
              }
              if (cleanupResult.status === 'cleared') {
                unresolvedCapacityOrders.clear();
                log('连续阶梯自动清理完成', { symbol: actionSymbol, basicOrderCount });
              }
            }
          }
        }

        let outcome = null;
        let recovery = cleanupRecovery;
        if (!recovery) {
          // No await separates this check from startLadder, which captures the current symbol synchronously.
          if (!isCurrentObservedSymbol(actionSymbol)) {
            setContinuousLadderProgressStatus(
              spec.statusLabel,
              'stopped',
              continuousProgress,
              getContinuousLadderStopReason('symbol_changed'),
            );
            return { status: 'stopped', reason: 'symbol_changed' };
          }
          outcome = await startLadder(
            actionType,
            continuousProgress,
            chartSaveCoalescer,
            unresolvedCapacityOrders,
            confirmedCancelledOrders,
            takerCarry,
          );
          if (!outcome?.progress) {
            if (outcome.status !== 'not_started') return outcome;
            recovery = {
              cooldownMs: 3000,
              reason: localizedText('等待交易页面就绪', 'Waiting for the trading page'),
            };
          } else {
            recordContinuousLadderRound(continuousProgress, outcome);
            if (outcome.status === 'position_closed') {
              setLadderStatus(formatContinuousLadderPositionClosedProgress(
                spec.statusLabel,
                continuousProgress,
              ));
              return outcome;
            }
            recovery = outcome.status === 'completed'
              ? null
              : resolveContinuousLadderRecovery(outcome.error);
            if (outcome.status !== 'completed' && !recovery) {
              setContinuousLadderProgressStatus(
                spec.statusLabel,
                outcome.status,
                continuousProgress,
                outcome.reason || null,
                outcome.titleReason || outcome.reason || null,
              );
              if (outcome.status === 'failed') {
                keepLadderFailureBesideCancel(actionSymbol, formatContinuousLadderProgress(
                  spec.statusLabel, 'failed', continuousProgress, outcome.reason,
                ));
              }
              return outcome;
            }
            if (!recovery) {
              setContinuousLadderProgressStatus(spec.statusLabel, 'running', continuousProgress);
            }
          }
        }

        const readiness = await waitForContinuousLadderNextRound({
          readReadiness: async () => {
            try {
              return await readContinuousLadderReadiness(
                actionType,
                actionSymbol,
                positionCheckState,
                abortController.signal,
              );
            } catch (error) {
              if (isClosePositionCompletedError(error)) {
                return { status: 'stopped', reason: 'position_flat' };
              }
              throw error;
            }
          },
          delay,
          signal: abortController.signal,
          cooldownMs: recovery?.cooldownMs,
          onWaitStateChange: ({ phase, cooldownMs }) => {
            const waitStatus = formatContinuousLadderWaitProgress(
              spec.statusLabel,
              continuousProgress,
              phase,
              cooldownMs,
              recovery?.reason ?? null,
            );
            setLadderStatus(outcome?.takerNote ? combineLocalizedText([waitStatus, outcome.takerNote]) : waitStatus);
          },
        });
        if (readiness.status === 'stopped') {
          if (readiness.reason === 'position_flat') {
            setLadderStatus(formatContinuousLadderPositionClosedProgress(
              spec.statusLabel,
              continuousProgress,
            ));
            return { status: 'position_closed', reason: '当前方向已无持仓' };
          }
          setContinuousLadderProgressStatus(
            spec.statusLabel,
            'stopped',
            continuousProgress,
            getContinuousLadderStopReason(readiness.reason),
          );
          return readiness;
        }
        continue;
      }
    });

    continuousLadderTask = executionTask
      .then((outcome) => {
        if (outcome.status === 'not_started') throwIfAborted(abortController.signal);
        return outcome;
      })
      .catch((e) => {
        if (isLadderStoppedError(e)) {
          setContinuousLadderProgressStatus(spec.statusLabel, 'stopped', continuousProgress);
          return { status: 'stopped' };
        }
        err('连续阶梯交易失败:', e);
        setContinuousLadderProgressStatus(
          spec.statusLabel,
          'failed',
          continuousProgress,
          localizeKnownUiStatus(e?.localizedText || e?.message || localizedText('未知错误', 'Unknown error')),
          localizeKnownUiStatus(e?.localizedStatusTitle || e?.statusTitle || e?.localizedText || e?.message || localizedText('未知错误', 'Unknown error')),
        );
        keepLadderFailureBesideCancel(actionSymbol, formatContinuousLadderProgress(
          spec.statusLabel, 'failed', continuousProgress,
          localizeKnownUiStatus(e?.localizedText || e?.message || localizedText('未知错误', 'Unknown error')),
        ));
        return { status: 'failed', error: e };
      })
      .finally(() => {
        stopContinuousChartSaveCoalescing(chartSaveCoalescer);
        if (continuousLadderAbortController === abortController) {
          continuousLadderAbortController = null;
        }
        continuousLadderTask = null;
        activeContinuousLadderActionType = null;
        activeContinuousLadderProgress = null;
        restartUsdtRebalanceEligibilityAfterTradingAction(sessionLockAcquired);
        scheduleRenderPanel();
      });
    scheduleRenderPanel();
    return await continuousLadderTask;
  }

  function stopLadder() {
    if (!ladderTask && !continuousLadderTask) {
      setLadderStatus(PANEL_COPY.state.idle);
      return;
    }
    const activeActionType = activeLadderActionType || activeContinuousLadderActionType;
    const activeSpec = getLadderActionSpec(activeActionType);
    if (!activeSpec) throw new Error('运行中的阶梯任务缺少动作类型');
    const stoppedError = createLadderStoppedError();
    if (continuousLadderAbortController && !continuousLadderAbortController.signal.aborted) {
      continuousLadderAbortController.abort(stoppedError);
    }
    if (ladderTask) {
      ladderStopRequested = true;
      if (ladderAbortController && !ladderAbortController.signal.aborted) {
        ladderAbortController.abort(stoppedError);
      }
      if (continuousLadderTask) {
        if (!activeContinuousLadderProgress || !activeContinuousLadderRoundProgress) {
          throw new Error('运行中的连续阶梯任务缺少轮次进度');
        }
        setLadderStatus(formatActiveContinuousLadderProgress(
          activeSpec.statusLabel,
          localizedText('停止中', 'Stopping'),
          activeContinuousLadderProgress,
          activeContinuousLadderRoundProgress,
        ));
      } else {
        setLadderStatus(localizedActionStatus(activeSpec.statusLabel, '停止中', ' stopping'));
      }
    } else {
      setContinuousLadderProgressStatus(
        activeSpec.statusLabel,
        'stopping',
        activeContinuousLadderProgress,
      );
    }
    scheduleRenderPanel();
  }

  function getNormalizedText(el) {
    return normalizeText(el?.textContent || '');
  }

  function getAccountOrdersTabGroup(tab) {
    return getAccountOrdersTabGroupDom(tab, { isVisibleElement });
  }

  function findOpenOrdersTab() {
    return findOpenOrdersTabDom(document, { isVisibleElement });
  }

  function getOpenOrdersTabCount() {
    const tab = findOpenOrdersTab();
    if (!tab) return null;
    return parseOpenOrdersTabCount(getNormalizedText(tab));
  }

  function findSelectedAccountOrdersTab() {
    return findSelectedAccountOrdersTabDom(document, { isVisibleElement });
  }

  function getAccountOrdersTabIdentity(tab) {
    return getAccountOrdersTabIdentityDom(tab);
  }

  function findAccountOrdersTabByIdentity(identity) {
    return findAccountOrdersTabByIdentityDom(document, identity, { isVisibleElement });
  }

  function getAccountOrdersObservationRoot() {
    return getAccountOrdersObservationRootsDom(document, { isVisibleElement });
  }

  /**
   * Binance replaces React descendants after tab and checkbox changes. Observe
   * the stable account-orders component and re-read the semantic state instead
   * of sleeping or retaining nodes from the previous render.
   */
  function waitForAccountOrdersState(readState, timeoutMs, abortSignal = null) {
    // The document root is observed only while React has temporarily removed
    // the verified account widget; normal waits remain scoped to that widget.
    const resolveObservationRoots = () => getAccountOrdersObservationRoot() || document.body;
    return waitForAccountOrdersMutationState(
      resolveObservationRoots,
      readState,
      timeoutMs,
      abortSignal,
    );
  }

  async function activateOpenOrdersTab(abortSignal = null) {
    throwIfAborted(abortSignal);
    const tab = findOpenOrdersTab();
    if (!tab) return false;
    if (tab.getAttribute('aria-selected') === 'true') return true;
    throwIfAborted(abortSignal);
    tab.click();
    const activeTab = await waitForAccountOrdersState(() => {
      const freshTab = findOpenOrdersTab();
      return freshTab?.getAttribute('aria-selected') === 'true' ? freshTab : null;
    }, 2200, abortSignal);
    return Boolean(activeTab);
  }

  async function restoreAccountOrdersTab(previousTabIdentity, symbol = null) {
    if (symbol && !isCurrentObservedSymbol(symbol)) return false;
    if (!previousTabIdentity) return true;
    const previousTab = findAccountOrdersTabByIdentity(previousTabIdentity);
    if (!previousTab) return false;
    if (previousTab.getAttribute('aria-selected') === 'true') return true;
    if (symbol && !isCurrentObservedSymbol(symbol)) return false;
    previousTab.click();
    const restoredTab = await waitForAccountOrdersState(() => {
      if (symbol && !isCurrentObservedSymbol(symbol)) return null;
      const freshTab = findAccountOrdersTabByIdentity(previousTabIdentity);
      return freshTab?.getAttribute('aria-selected') === 'true' ? freshTab : null;
    }, 2200);
    return Boolean(restoredTab) && (!symbol || isCurrentObservedSymbol(symbol));
  }

  function getActiveOpenOrdersScope() {
    return getActiveOpenOrdersScopeDom(document, {
      isVisibleElement,
      findHideOtherSymbolCheckbox,
      findCurrentSymbolCancelAllButton,
    });
  }

  function findOpenOrdersBasicSubTab(root) {
    return findOpenOrdersBasicSubTabDom(root, { isVisibleElement });
  }

  function findSelectedOpenOrdersSubTab(root) {
    return findSelectedOpenOrdersSubTabDom(root, { isVisibleElement });
  }

  function getOpenOrdersSubTabIdentity(tab) {
    return getOpenOrdersSubTabIdentityDom(tab);
  }

  function findOpenOrdersSubTabByIdentity(root, identity) {
    return findOpenOrdersSubTabByIdentityDom(root, identity, { isVisibleElement });
  }

  async function waitForActiveOpenOrdersScope(abortSignal = null) {
    return waitForAccountOrdersState(
      () => getActiveOpenOrdersScope(),
      2200,
      abortSignal,
    );
  }

  /**
   * Cancel All acts on the selected sub-tab, and Conditional has a same-named button.
   * Only a visible, selected Basic tab proves the scope; missing tabs (for example during
   * a re-render) are unknown, as in the single-row cancellation scope check.
   */
  function isOpenOrdersBasicSubTabSelected(root) {
    return findOpenOrdersBasicSubTab(root)?.getAttribute('aria-selected') === 'true';
  }

  async function activateOpenOrdersBasicSubTab(root, abortSignal = null) {
    throwIfAborted(abortSignal);
    const previousSubTabIdentity = getOpenOrdersSubTabIdentity(findSelectedOpenOrdersSubTab(root));
    const basicTab = findOpenOrdersBasicSubTab(root);
    if (!basicTab) return { ready: false, previousSubTabIdentity };
    if (basicTab.getAttribute('aria-selected') === 'true') {
      return { ready: true, previousSubTabIdentity };
    }
    throwIfAborted(abortSignal);
    basicTab.click();
    const selectedBasicTab = await waitForAccountOrdersState(() => {
      const scope = getActiveOpenOrdersScope();
      const freshBasicTab = scope ? findOpenOrdersBasicSubTab(scope) : null;
      return freshBasicTab?.getAttribute('aria-selected') === 'true' ? freshBasicTab : null;
    }, 2200, abortSignal);
    return {
      ready: Boolean(selectedBasicTab),
      previousSubTabIdentity,
    };
  }

  async function restoreOpenOrdersSubTab(previousSubTabIdentity, symbol = null) {
    if (symbol && !isCurrentObservedSymbol(symbol)) return false;
    if (!previousSubTabIdentity) return true;
    const scope = getActiveOpenOrdersScope();
    const previousSubTab = scope
      ? findOpenOrdersSubTabByIdentity(scope, previousSubTabIdentity)
      : null;
    if (!previousSubTab) return false;
    if (previousSubTab.getAttribute('aria-selected') === 'true') return true;
    if (symbol && !isCurrentObservedSymbol(symbol)) return false;
    previousSubTab.click();
    const restoredSubTab = await waitForAccountOrdersState(() => {
      if (symbol && !isCurrentObservedSymbol(symbol)) return null;
      const freshScope = getActiveOpenOrdersScope();
      const freshSubTab = freshScope
        ? findOpenOrdersSubTabByIdentity(freshScope, previousSubTabIdentity)
        : null;
      return freshSubTab?.getAttribute('aria-selected') === 'true' ? freshSubTab : null;
    }, 2200);
    return Boolean(restoredSubTab) && (!symbol || isCurrentObservedSymbol(symbol));
  }

  function findCurrentSymbolCancelAllButton(root) {
    if (!root) return null;
    const buttons = Array.from(root.querySelectorAll('button'))
      .filter(isVisibleElement)
      .filter((element) => (
        isBinanceCancelAllText(getNormalizedText(element))
      ));
    if (buttons.length !== 1) return null;
    const [button] = buttons;
    if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true') return null;
    return button;
  }

  function findHideOtherSymbolCheckbox(root) {
    for (const searchRoot of getOpenOrdersFilterSearchRoots(root)) {
      const checkbox = Array.from(searchRoot.querySelectorAll('[role="checkbox"][name="hideOtherSymbol"]'))
        .find(isVisibleElement);
      if (checkbox) return checkbox;
    }
    return null;
  }

  function getCheckboxCheckedState(checkbox) {
    if (!checkbox) return null;
    const ariaChecked = checkbox.getAttribute('aria-checked');
    if (ariaChecked === 'true') return true;
    if (ariaChecked === 'false') return false;
    return null;
  }

  function readOpenOrdersScopeText(root) {
    return readOpenOrdersScopeTextDom(root, {
      isVisibleElement,
      isRowCancelIcon: (icon) => matchesBinancePageText(
        icon.getAttribute('aria-label'),
        BINANCE_PAGE_TEXT.accountOrders.rowCancel,
      ),
    });
  }

  function readVisibleOpenOrderSymbols(root) {
    return readVisibleOpenOrderSymbolsText(readOpenOrdersScopeText(root));
  }

  function isOpenOrdersScopeLimitedToSymbol(root, symbol) {
    return isOpenOrdersScopeLimitedToSymbolText(readOpenOrdersScopeText(root), symbol);
  }

  function hasCurrentSymbolOpenOrders(root, symbol, symbolFilterOk, cancelAllButton) {
    return hasCurrentSymbolOpenOrdersEvidence({
      scopeText: readOpenOrdersScopeText(root),
      symbol,
      symbolFilterOk,
      cancelAllAvailable: Boolean(cancelAllButton),
    });
  }

  async function waitForCurrentSymbolOpenOrders(symbol, abortSignal = null) {
    const readEvidence = ({ final = false } = {}) => {
      if (!isCurrentObservedSymbol(symbol)) {
        return { hasOrders: false, cancelAllButton: null };
      }
      const currentRoot = getActiveOpenOrdersScope();
      const cancelAllButton = findCurrentSymbolCancelAllButton(currentRoot);
      // An empty list proves nothing while an accepted order has yet to reach it.
      if (!final && !cancelAllButton && isSubmittedOrderAwaitingList(symbol)) return null;
      const filterChecked = getCheckboxCheckedState(findHideOtherSymbolCheckbox(currentRoot));
      // The empty text can show while the list still loads; only the native list's committed
      // empty state proves this symbol has no Basic orders.
      if (isFilteredCurrentSymbolOpenOrdersEmpty({
        scopeText: readOpenOrdersScopeText(currentRoot),
        symbol,
        filterChecked,
        cancelAllAvailable: Boolean(cancelAllButton),
      }) && readNativeOpenOrderWindow(currentRoot, symbol)?.data.length === 0) {
        return { hasOrders: false, cancelAllButton: null };
      }
      if (hasCurrentSymbolOpenOrders(currentRoot, symbol, filterChecked === true, cancelAllButton)) {
        return { hasOrders: true, cancelAllButton };
      }
      if (
        filterChecked === true &&
        isOpenOrdersScopeConfirmedForSymbol(currentRoot, symbol) &&
        isCurrentSymbolOpenOrdersDefinitivelyClear({
          scopeText: readOpenOrdersScopeText(currentRoot),
          symbol,
          openOrdersCount: getOpenOrdersTabCount(),
        })
      ) {
        return { hasOrders: false, cancelAllButton: null };
      }
      // Without rows or a confirmed empty list at the deadline, the result stays unknown.
      return final ? { hasOrders: null, cancelAllButton: null } : null;
    };

    const evidence = await waitForAccountOrdersState(
      readEvidence,
      isSubmittedOrderAwaitingList(symbol) ? SUBMITTED_ORDER_LISTING_TIMEOUT_MS : 1600,
      abortSignal,
    );
    return evidence || readEvidence({ final: true });
  }

  function isOpenOrdersScopeConfirmedForSymbol(root, symbol) {
    const checkbox = findHideOtherSymbolCheckbox(root);
    return isOpenOrdersScopeConfirmedForSymbolText(
      readOpenOrdersScopeText(root),
      symbol,
      getCheckboxCheckedState(checkbox),
    );
  }

  async function waitForCurrentSymbolOpenOrdersCleared(root, symbol) {
    const startedAt = Date.now();
    const deadline = startedAt + LADDER_REPLACE_OPEN_ORDERS_CLEAR_TIMEOUT_MS;
    let currentRoot = root;
    let clearCandidateSince = null;
    let scopeFirstLostAfterMs = null;
    let lastStatus = currentRoot ? 'symbol_filter_not_confirmed' : 'scope_not_found';
    const mutationSignal = createAccountOrdersMutationSignal(
      () => getAccountOrdersObservationRoot() || document.body,
    );
    if (!mutationSignal) throw new Error('当前委托状态无法观察，已停止');

    try {
      while (true) {
        const observedVersion = mutationSignal.version;
        if (!isCurrentObservedSymbol(symbol)) {
          return { ok: false, status: 'symbol_changed', root: currentRoot };
        }
        const refreshedRoot = getActiveOpenOrdersScope();
        currentRoot = refreshedRoot;
        let clearCandidate = false;
        if (!currentRoot) {
          clearCandidateSince = null;
          lastStatus = 'scope_not_found';
          scopeFirstLostAfterMs ??= Date.now() - startedAt;
        } else if (!isOpenOrdersScopeConfirmedForSymbol(currentRoot, symbol)) {
          clearCandidateSince = null;
          lastStatus = 'symbol_filter_not_confirmed';
        } else if (!isOpenOrdersBasicSubTabSelected(currentRoot)) {
          // Another sub-tab's empty list is not evidence that Basic orders cleared.
          clearCandidateSince = null;
          lastStatus = 'basic_tab_not_ready';
        } else {
          lastStatus = 'not_cleared';
          const openOrdersCount = getOpenOrdersTabCount();
          const scopeText = readOpenOrdersScopeText(currentRoot);
          const noVisibleOrders = isCurrentSymbolOpenOrdersClearCandidate({
            scopeText,
            symbol,
            openOrdersCount,
          });
          // Other contracts keep the account count above zero, and a reloading list can show no rows.
          // Only the native Basic list's committed empty state proves the current symbol cleared.
          const nativeListEmpty = noVisibleOrders
            && readNativeOpenOrderWindow(currentRoot, symbol)?.data.length === 0;
          clearCandidate = noVisibleOrders && nativeListEmpty;
          if (noVisibleOrders && !nativeListEmpty) lastStatus = 'list_not_confirmed';
          if (isCurrentSymbolOpenOrdersDefinitivelyClear({
            scopeText,
            symbol,
            openOrdersCount,
          })) {
            return {
              ok: true,
              status: 'cleared',
              root: currentRoot,
              definitivelyCleared: true,
            };
          }
          const stability = updateOpenOrdersClearStability({
            clearCandidate,
            clearCandidateSince,
            nowMs: Date.now(),
            settleMs: CANCEL_OPEN_ORDERS_CLEAR_SETTLE_MS,
          });
          clearCandidateSince = stability.clearCandidateSince;
          if (stability.cleared) {
            return {
              ok: true,
              status: 'cleared',
              root: currentRoot,
              definitivelyCleared: false,
            };
          }
        }

        const nowMs = Date.now();
        if (!shouldContinueOpenOrdersClearObservation({
          nowMs,
          deadlineMs: deadline,
          clearCandidate,
        })) break;
        const nextCheckAt = clearCandidate && clearCandidateSince !== null
          ? clearCandidateSince + CANCEL_OPEN_ORDERS_CLEAR_SETTLE_MS
          : deadline;
        await mutationSignal.waitForChange(
          observedVersion,
          Math.max(0, nextCheckAt - nowMs),
        );
      }
    } finally {
      mutationSignal.dispose();
    }
    if (!isCurrentObservedSymbol(symbol)) {
      return { ok: false, status: 'symbol_changed', root: currentRoot };
    }
    if (lastStatus === 'scope_not_found') {
      const missingScope = {
        ...describeMissingOpenOrdersScopeDom(document, { isVisibleElement }),
        lostAfterMs: scopeFirstLostAfterMs,
      };
      emit('ERR', '等待撤单完成时未找到当前委托面板', missingScope);
      return { ok: false, status: lastStatus, root: currentRoot, missingScope };
    }
    if (lastStatus === 'list_not_confirmed') reportOpenOrderListShape(currentRoot, 'cancellation check');
    return { ok: false, status: lastStatus, root: currentRoot };
  }

  /** Says which part of the Open Orders panel was missing and since when, for the failure message. */
  function describeMissingOpenOrdersScope({ reason, selectedTab, lostAfterMs }) {
    const what = reason === 'tab_not_found'
      ? '未找到当前委托标签'
      : reason === 'tab_not_selected'
        ? (selectedTab ? `当前选中：${selectedTab}` : '当前委托标签未选中')
        : '当前委托已选中，但未识别到委托列表';
    return lostAfterMs === null ? what : `${what}，撤单确认后 ${(lostAfterMs / 1000).toFixed(1)} 秒起`;
  }

  function findOpenOrderRowCells(row) {
    return getOpenOrderRowCells(row, { isVisibleElement });
  }

  function findOpenOrderRowCancelButton(row) {
    const icon = Array.from(row.querySelectorAll('svg[aria-label]'))
      .find((candidate) => matchesBinancePageText(
        candidate.getAttribute('aria-label'),
        BINANCE_PAGE_TEXT.accountOrders.rowCancel,
      ));
    if (!icon || !isVisibleElement(icon)) return null;
    // Only a clickable ancestor inside the row is the row's control. FlexLayout's focusable
    // tabpanel ([tabindex]) encloses every row; without an in-row control, the icon itself is clicked.
    const ancestor = icon.closest('button, [role="button"], a, [tabindex]');
    const target = ancestor && row.contains(ancestor) ? ancestor : icon;
    if (!isVisibleElement(target)) return null;
    if (target.disabled || target.getAttribute('aria-disabled') === 'true') return null;
    return target;
  }

  function clickDomTarget(target) {
    if (!target || !target.isConnected || !isVisibleElement(target)) return false;
    if (typeof target.click === 'function') {
      target.click();
      return true;
    }
    return target.dispatchEvent(new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      view: window,
    }));
  }

  function readOpenOrderRowElements(root, key = null) {
    return findOpenOrderRowElements(root, {
      isVisibleElement,
      isRowCancelIcon: (icon) => matchesBinancePageText(
        icon.getAttribute('aria-label'),
        BINANCE_PAGE_TEXT.accountOrders.rowCancel,
      ),
    }, key);
  }

  function readCurrentSymbolOpenOrderRows(root, symbol, plan = null, key = null) {
    if (!root || !symbol) return [];
    return readOpenOrderRowElements(root, key)
      .map((row) => {
        const cells = findOpenOrderRowCells(row);
        const symbolText = (cells[1]?.textContent || '').replace(/\s+/g, ' ').trim();
        const sideText = (cells[3]?.textContent || '').replace(/\s+/g, ' ').trim();
        const price = normalizeDecimalString((cells[4]?.textContent || '').replace(/,/g, '').trim());
        const qty = normalizeDecimalString((cells[5]?.textContent || '').replace(/,/g, '').match(/\d+(?:\.\d+)?/)?.[0] || '');
        const cancelButton = findOpenOrderRowCancelButton(row);
        return {
          root,
          row,
          cells,
          symbolText,
          sideText,
          price,
          qty,
          cancelButton,
          key: getOpenOrderRowKey(cells),
        };
      })
      .filter((row) => (
        isOpenOrderRowCurrentSymbol(row.symbolText, symbol) &&
        isOpenOrderRowForPlan(row.sideText, plan) &&
        row.price &&
        isPositiveDecimalString(row.price) &&
        row.qty &&
        isPositiveDecimalString(row.qty) &&
        row.cancelButton
      ));
  }

  function isOpenOrderRowForPlan(sideText, plan) {
    if (!plan) return true;
    if (plan.spec?.mode === 'OPEN' && plan.spec.side === 'LONG') {
      return includesCompactBinancePageText(sideText, BINANCE_PAGE_TEXT.tradeAction.OPEN_LONG);
    }
    if (plan.spec?.mode === 'OPEN' && plan.spec.side === 'SHORT') {
      return includesCompactBinancePageText(sideText, BINANCE_PAGE_TEXT.tradeAction.OPEN_SHORT);
    }
    if (plan.spec?.mode === 'CLOSE' && plan.spec.side === 'LONG') {
      return includesCompactBinancePageText(sideText, BINANCE_PAGE_TEXT.tradeAction.CLOSE_LONG);
    }
    if (plan.spec?.mode === 'CLOSE' && plan.spec.side === 'SHORT') {
      return includesCompactBinancePageText(sideText, BINANCE_PAGE_TEXT.tradeAction.CLOSE_SHORT);
    }
    return false;
  }

  function readCurrentSymbolOpenOrderRowsState(root, symbol, plan = null) {
    const currentRoot = getActiveOpenOrdersScope() || root;
    if (!currentRoot) return null;
    const rows = readCurrentSymbolOpenOrderRows(currentRoot, symbol, plan);
    if (rows.length) return { root: currentRoot, rows, status: 'matched' };

    const currentSymbolRows = readCurrentSymbolOpenOrderRows(currentRoot, symbol);
    if (currentSymbolRows.length) {
      return { root: currentRoot, rows: [], status: 'other_direction' };
    }

    const checkbox = findHideOtherSymbolCheckbox(currentRoot);
    const cancelAllButton = findCurrentSymbolCancelAllButton(currentRoot);
    if (isFilteredCurrentSymbolOpenOrdersEmpty({
      scopeText: readOpenOrdersScopeText(currentRoot),
      symbol,
      filterChecked: getCheckboxCheckedState(checkbox),
      cancelAllAvailable: Boolean(cancelAllButton),
    })) {
      return { root: currentRoot, rows: [], status: 'empty' };
    }
    return null;
  }

  async function waitForCurrentSymbolOpenOrderRows(
    root,
    symbol,
    plan = null,
    abortSignal = null,
  ) {
    let state = await waitForAccountOrdersState(
      () => readCurrentSymbolOpenOrderRowsState(root, symbol, plan),
      1600,
      abortSignal,
    );
    if (state?.status !== 'other_direction') return state?.rows || [];

    const transitioned = await waitForAccountOrdersState(() => {
      const nextState = readCurrentSymbolOpenOrderRowsState(root, symbol, plan);
      return nextState?.status !== 'other_direction' ? nextState : null;
    }, LADDER_REPLACE_ROW_SETTLE_MS, abortSignal);
    state = transitioned || readCurrentSymbolOpenOrderRowsState(root, symbol, plan);
    return state?.rows || [];
  }

  function findOpenOrderRowsScrollContainer(root) {
    const firstRow = readOpenOrderRowElements(root)[0] || null;
    let candidate = firstRow?.parentElement || null;
    while (candidate && root.contains(candidate)) {
      if (candidate.scrollHeight > candidate.clientHeight + 2) return candidate;
      if (candidate === root) break;
      candidate = candidate.parentElement;
    }
    return null;
  }

  async function loadAllCurrentSymbolOpenOrderRows(symbol, plan, abortSignal, onProgress) {
    let requested;
    const state = await waitForAccountOrdersState(() => {
      if (!isCurrentObservedSymbol(symbol)) throw new Error('加载待撤挂单时交易对已变化');
      const root = getActiveOpenOrdersScope();
      if (!root || !hasNativeCancelScope(symbol)) return null;
      const view = readNativeOpenOrderWindow(root, symbol);
      if (!view) return null;
      if (view.complete) return readCurrentSymbolOpenOrderRowsState(root, symbol, plan);
      if (requested?.host !== view.host || requested.data !== view.data
        || requested.count !== view.count || requested.offset !== view.offset) {
        requested = view;
        onProgress(view.count, view.data.length);
        // A window starting in the middle must grow from the first order to rank all candidates.
        view.host.scrollTop = view.offset ? 0 : view.host.scrollHeight;
        view.host.dispatchEvent(new Event('scroll', { bubbles: true }));
      }
      return null;
    }, OPEN_ORDERS_LAZY_LOAD_TIMEOUT_MS, abortSignal);
    if (!state) {
      reportOpenOrderListShape(getActiveOpenOrdersScope(), 'complete-list load');
      throw new Error('当前委托完整列表 7 秒内未加载完成');
    }
    return state.rows;
  }

  function readOpenOrdersDistanceReferencePrice() {
    const referencePrice = normalizeDecimalString(getLatestTradePrices()[0] || '');
    if (!referencePrice || !isPositiveDecimalString(referencePrice)) {
      throw new Error('未读取到当前成交价，无法选择最远挂单');
    }
    return referencePrice;
  }

  function selectOpenOrderRowsToCancelForPlan(plan, rows) {
    const targets = [];
    const ids = new Set();
    let quantity = '0';
    for (const row of rows) {
      const target = readNativeReplacementOrder(row.row, plan.symbol);
      const id = String(target.orderId);
      if (ids.has(id)) throw new Error('待撤挂单包含重复订单编号，已停止撤单');
      ids.add(id);
      if (!isPositiveDecimalString(target.remainingQty)) continue;
      targets.push(target);
      quantity = addDecimalStrings(quantity, target.remainingQty);
      if (compareDecimalStrings(quantity, plan.totalQty) >= 0) return targets;
    }
    return [];
  }

  function getPlanDirectionLabel(plan) {
    if (plan?.spec?.mode === 'OPEN' && plan.spec.side === 'LONG') return '开多';
    if (plan?.spec?.mode === 'OPEN' && plan.spec.side === 'SHORT') return '开空';
    if (plan?.spec?.mode === 'CLOSE' && plan.spec.side === 'LONG') return '平多';
    if (plan?.spec?.mode === 'CLOSE' && plan.spec.side === 'SHORT') return '平空';
    return '';
  }

  function readOpenableQtyForReplacement(plan) {
    const { qty } = readOpenableQtyForSide(plan.spec.side);
    return qty == null ? null : normalizeDecimalString(String(qty));
  }

  /** Binance can leave the quantity blank while it re-renders the form. Returns null when `accept` never held. */
  async function waitForOpenableQty(plan, accept, checkScope, abortSignal) {
    const deadline = Date.now() + OPENABLE_QTY_RECOVERY_TIMEOUT_MS;
    while (true) {
      checkScope();
      const qty = readOpenableQtyForReplacement(plan);
      if (qty !== null && accept(qty)) return qty;
      if (Date.now() >= deadline) {
        if (qty === null) throw new Error('未读取到可开数量，无法核对撤单效果');
        return null;
      }
      await waitForPromiseOrAbort(delay(OPENABLE_QTY_RECOVERY_POLL_MS), abortSignal);
    }
  }

  const doesOpenableQtyFitPlan = (plan, qty) => compareDecimalStrings(qty, plan.totalQty) >= 0;

  /**
   * Freed margin first covers an account deficit, which the form shows only as a small or zero openable
   * quantity. An order that returns less than half of its own quantity is therefore the last one cancelled;
   * half also separates a real release from the changes every price tick causes.
   * Returns whether the plan now fits.
   */
  async function waitForOpenableQtyRecovery(plan, beforeQty, releasedQty, checkScope, abortSignal) {
    const recoveredQty = addDecimalStrings(beforeQty, multiplyDecimalByRatio(releasedQty, 50, 100));
    const recovered = await waitForOpenableQty(plan, (qty) => (
      doesOpenableQtyFitPlan(plan, qty) || compareDecimalStrings(qty, recoveredQty) >= 0
    ), checkScope, abortSignal);
    if (recovered === null) throw new Error('撤单后可开数量未恢复，可用保证金不足');
    return doesOpenableQtyFitPlan(plan, recovered);
  }

  /**
   * Only the admitted IDs may release quantity. Each click owns its HTTP receipt and terminal account event.
   * During reduce-only conflict recovery a selected order that left the list (usually a fill near the
   * tail of a close) ends the batch without being counted as released: absence alone cannot prove the
   * quantity was freed, so the recovery runner rereads the authoritative position before trying again.
   * A clicked order whose cancellation is unconfirmed takes the same path only when the account stream
   * reports that exact order FILLED for its whole preflight quantity; anything else stays a stop.
   * With that evidence the batch may end while a timed-out request is still in flight: a filled order
   * has nothing left to cancel, and the late response no longer matches a registered ticket.
   */
  async function cancelOpenOrderRowsForPlan(targets, plan, progress, setExecutionStatus, abortSignal, options) {
    if (activeCancelReceipts) throw new Error('已有撤单任务正在执行');
    const receipts = createNativeCancelReceipts(LADDER_SUBMIT_RESPONSE_TIMEOUT_MS, recentTerminalOrders);
    const cancelledIds = new Set();
    const reduceOnlyRecovery = options?.strategy === 'confirmed_reduce_only_conflict';
    // Both runners reread the position and rows when a target left the book; ordinary replacements cannot.
    const rereadsVanishedTargets = reduceOnlyRecovery || options?.strategy === 'close_orders_over_position';
    // A replacement frees the new plan's total; clearing occupying close orders frees all selected rows.
    const targetQty = options?.cancelTargetQty ?? plan.totalQty;
    let targetLeftList = false;
    let openablePlanFits = false;
    let cancelQty = '0';
    let unclickedQty = targets.reduce((total, target) => addDecimalStrings(total, target.remainingQty), '0');
    const checkScope = () => {
      throwIfAborted(abortSignal);
      assertLadderExecutionContext(plan);
      if (!hasNativeCancelScope(plan.symbol) || getVisibleDialogs().length) {
        throw new Error('当前委托范围已变化或存在弹窗，已停止撤单');
      }
    };
    activeCancelReceipts = receipts;
    try {
      for (const target of targets) {
        checkScope();
        // Only a plan the form could not fit is measured by it; after an exchange refusal the shown quantity
        // already exceeds the plan and says nothing about what a cancellation frees.
        const openableQtyBefore = plan.belowMinimumQty
          ? await waitForOpenableQty(plan, () => true, checkScope, abortSignal)
          : null;
        if (openableQtyBefore !== null && doesOpenableQtyFitPlan(plan, openableQtyBefore)) {
          openablePlanFits = true;
          break;
        }
        const rows = readCurrentSymbolOpenOrderRows(getActiveOpenOrdersScope(), plan.symbol, plan);
        const matches = rows.filter(row => sameNativeOrder(target, readNativeOrderIdentity(row.row, plan.symbol)));
        // Only an order absent from Binance's complete committed list has left it; a merely
        // unrendered row stays an unconfirmable target.
        const committed = !matches.length && rereadsVanishedTargets
          ? readNativeOpenOrderWindow(getActiveOpenOrdersScope(), plan.symbol)
          : null;
        if (committed && !committed.data.some(order => sameNativeOrder(target, order))) {
          targetLeftList = true;
          const detail = localizedText(
            '待替换挂单已成交或消失，重新核对持仓',
            'A selected order filled or left the list; rechecking the position',
          );
          setExecutionStatus(combineLocalizedText([plan.spec.statusLabel, detail], '：'), detail);
          break;
        }
        if (matches.length !== 1) throw new Error('无法确认待替换订单，已停止重新挂单');
        const row = matches[0];
        const current = readNativeReplacementOrder(row.row, plan.symbol);
        if (compareDecimalStrings(current.origQty, target.origQty) !== 0
          || compareDecimalStrings(current.executedQty, target.executedQty) < 0
          || !isPositiveDecimalString(current.remainingQty)) throw new Error('原生订单数量不一致，已停止撤单');
        unclickedQty = subtractDecimalStrings(unclickedQty, target.remainingQty);
        const availableQty = addDecimalStrings(addDecimalStrings(unclickedQty, current.remainingQty), cancelQty);
        if (compareDecimalStrings(availableQty, targetQty) < 0) throw new Error('同向可撤挂单数量不足，已停止重新挂单');
        if (!hasCancellationAccountStream?.()) throw new Error('未连接到账户订单更新，已停止撤单');
        const ticket = receipts.expect(target, current);
        const confirmed = ticket.result.then(ok => {
          if (ok) recordLadderCancelledOrder(progress, target.clientOrderId);
          return ok;
        });
        try {
          if (!clickDomTarget(row.cancelButton)) throw new Error('待替换挂单的撤单按钮点击失败，已停止重新挂单');
          await waitForNativeCancelDispatch(ticket, () => {
            const detail = localizedText('单行撤单确认弹窗已打开', 'Single-order cancellation dialog opened');
            setExecutionStatus(combineLocalizedText([plan.spec.statusLabel, detail], '：'), detail);
          }, abortSignal);
          if (!ticket.hasStarted) {
            ticket.noteFailure('request not dispatched');
            ticket.finish(false);
          }
          const identity = { symbol: target.symbol, orderId: target.orderId, clientOrderId: target.clientOrderId };
          if (await confirmed && options?.confirmedCancelledOrders) {
            // Record the confirmed identity before any later scope check can end the batch.
            options.confirmedCancelledOrders.set(String(target.orderId), identity);
          }
          if (!await confirmed) {
            // A cancel answered `90802011` (not in the book) is explained by the order's own terminal frame:
            // a whole fill, or an expiry such as Binance's reduce-only competition, or a cancel elsewhere.
            const endFrame = rereadsVanishedTargets
              ? await waitForCancelledTargetEnd(receipts, target, current, abortSignal)
              : null;
            console.error('[订单簿下单] Cancellation not confirmed', {
              orderId: target.orderId, reason: ticket.failure, ended: summarizeOrderEndFrame(endFrame),
            });
            if (!endFrame) throw new Error('未收到匹配的成功撤单回执，已停止重新挂单');
            // A lingering row of the ended order is excluded like a confirmed cancellation, without
            // releasing quantity; the runner reports this like a vanished target as soon as the batch returns.
            options?.confirmedCancelledOrders?.set(String(target.orderId), identity);
            targetLeftList = true;
            break;
          }
          checkScope();
          const releasedQty = await waitForPromiseOrAbort(ticket.released, abortSignal);
          checkScope();
          if (!isPositiveDecimalString(releasedQty)) throw new Error('无法确认已撤挂单数量，已停止重新挂单');
          cancelQty = addDecimalStrings(cancelQty, releasedQty);
          cancelledIds.add(String(target.orderId));
          if (openableQtyBefore !== null) {
            openablePlanFits = await waitForOpenableQtyRecovery(
              plan, openableQtyBefore, releasedQty, checkScope, abortSignal,
            );
            if (openablePlanFits) break;
          }
          if (compareDecimalStrings(cancelQty, targetQty) >= 0) break;
        } finally {
          // Stop closes the quantity wait but every already observed HTTP request must drain.
          if (!ticket.hasStarted) ticket.finish(false);
          ticket.stopQuantityWait();
          await confirmed;
          await ticket.released;
        }
      }
      if (targetLeftList) return { targetLeftList: true };
      if (!openablePlanFits && compareDecimalStrings(cancelQty, targetQty) < 0) {
        throw new Error('同向可撤挂单数量不足，已停止重新挂单');
      }
      // Matched HTTP and terminal account receipts prove cancellation; the native UI consumes
      // those events separately. Continuous recovery next rereads the authoritative position.
      if (options?.strategy === 'confirmed_reduce_only_conflict') return;
      const listUpdated = await waitForAccountOrdersState(() => {
        checkScope();
        const root = getActiveOpenOrdersScope();
        const view = readNativeOpenOrderWindow(root, plan.symbol);
        if (!view || view.offset === -1) return false;
        const absent = order => {
          if (!sameNativeOrder(order, order)) return false;
          return !cancelledIds.has(String(order.orderId));
        };
        return view.data.every(item => item.symbol === plan.symbol
          ? absent(item)
          : absent(item.strategySubIdTwo) && absent(item.strategySubIdThree));
      }, LADDER_REPLACE_OPEN_ORDERS_CLEAR_TIMEOUT_MS, abortSignal);
      if (!listUpdated) {
        reportOpenOrderListShape(getActiveOpenOrdersScope(), 'replacement list update');
        throw new Error('已撤订单列表尚未更新，已停止重新挂单');
      }
    } finally {
      activeCancelReceipts = null;
    }
  }

  function hasNativeCancelScope(symbol) {
    if (!isCurrentObservedSymbol(symbol)) return false;
    const root = getActiveOpenOrdersScope();
    const basic = root && findOpenOrdersBasicSubTab(root);
    return Boolean(basic && basic === findSelectedOpenOrdersSubTab(root)
      && getCheckboxCheckedState(findHideOtherSymbolCheckbox(root)) === true);
  }

  /**
   * Only one click can be awaiting native dispatch (or manual confirmation).
   * Responses may overlap after Binance starts the exact expected request.
   */
  async function waitForCancelledTargetEnd(receipts, target, quantity, abortSignal) {
    let timer;
    try {
      return await waitForPromiseOrAbort(Promise.race([
        receipts.ended(target, quantity),
        new Promise(resolve => { timer = setTimeout(() => resolve(null), CANCEL_FILL_EVIDENCE_TIMEOUT_MS); }),
      ]), abortSignal);
    } finally {
      clearTimeout(timer);
    }
  }

  /** The live shape of an EXPIRED frame is unobserved; log every field the decision could depend on. */
  function summarizeOrderEndFrame(frame) {
    if (!frame) return null;
    return Object.fromEntries(['x', 'X', 'er', 'q', 'z', 'T']
      .filter((key) => frame[key] !== undefined)
      .map((key) => [key, frame[key]]));
  }

  async function waitForNativeCancelDispatch(ticket, showDialogStatus, abortSignal) {
    if (ticket.hasStarted) return;
    const watcher = new AbortController();
    const signal = abortSignal ? AbortSignal.any([watcher.signal, abortSignal]) : watcher.signal;
    try {
      const dialog = await Promise.race([
        ticket.started.then(() => null),
        waitForDialogMutationState(document, () => getVisibleDialogs()[0],
          LADDER_SUBMIT_START_TIMEOUT_MS, signal),
      ]);
      if (!dialog) return;
      showDialogStatus();
      if (!await waitForDialogToClose(dialog, ROW_CANCEL_DIALOG_CLOSE_TIMEOUT_MS, abortSignal)) {
        const error = new Error('单行撤单确认弹窗仍未关闭，未恢复页面状态');
        error.name = 'DialogNotClosedError';
        throw error;
      }
      // A confirmed native dialog can dispatch its request just after closing.
      if (!ticket.hasStarted) {
        let timer;
        try {
          await waitForPromiseOrAbort(Promise.race([
            ticket.started,
            new Promise(resolve => { timer = setTimeout(resolve, LADDER_SUBMIT_START_TIMEOUT_MS); }),
          ]), abortSignal);
        } finally { clearTimeout(timer); }
      }
    } finally {
      watcher.abort();
    }
  }

  async function cancelFarthestOpenOrderRowsForPlan(
    plan, targets, progress, setExecutionStatus, abortSignal, unresolvedOrders,
  ) {
    const selected = targets.map(row => ({
      key: row.key,
      identity: readNativeOrderIdentity(row.row, plan.symbol),
    }));
    if (new Set(selected.map(t => String(t.identity.orderId))).size !== selected.length) {
      throw new Error('待撤挂单包含重复订单编号，已停止撤单');
    }
    if (selected.some(target => unresolvedOrders.has(String(target.identity.orderId)))) {
      throw new Error('本次连续任务已有未确认的撤单，已停止');
    }
    if (activeCancelReceipts) throw new Error('已有容量撤单任务正在执行');
    const receipts = createNativeCancelReceipts(LADDER_SUBMIT_RESPONSE_TIMEOUT_MS);
    const pending = new Set();
    let releasedCount = 0;
    let cancelledCount = 0;
    let unconfirmedCount = 0;
    /** Why each cancellation stayed unconfirmed, shown with the stop so the cause survives console churn. */
    const unconfirmedReasons = [];
    const report = detail => setExecutionStatus(combineLocalizedText([plan.spec.statusLabel, detail], '：'), detail);
    const reportReleased = () => {
      if (!isCurrentObservedSymbol(plan.symbol)) return;
      if (abortSignal?.aborted) {
        report(localizedText('停止中', 'Stopping'));
        return;
      }
      report(localizedText(
        `释放挂单名额 ${releasedCount}/${selected.length}`,
        `Freeing order slots ${releasedCount}/${selected.length}`,
      ));
    };
    const checkScope = () => {
      throwIfAborted(abortSignal);
      assertLadderExecutionContext(plan);
      if (!hasNativeCancelScope(plan.symbol) || getVisibleDialogs().length) {
        throw new Error('当前委托范围已变化或存在弹窗，已停止撤单');
      }
    };

    activeCancelReceipts = receipts;
    try {
      for (const target of selected) {
        if (pending.size >= 2) await Promise.race(pending);
        checkScope();
        if (receipts.admissionClosed) break;
        const matchesIdentity = row => sameNativeOrder(target.identity, readNativeOrderIdentity(row.row, plan.symbol));
        const currentRoot = getActiveOpenOrdersScope();
        let row = readCurrentSymbolOpenOrderRows(currentRoot, plan.symbol, plan, target.key).find(matchesIdentity);
        if (!row) {
          // A remount may hide the original ID or a partial fill may change its display key.
          const completeRows = await loadAllCurrentSymbolOpenOrderRows(
            plan.symbol, plan, abortSignal,
            (count, total) => report(localizedText(
              `上限恢复：委托 ${count}/${total}`,
              `Releasing capacity: orders ${count}/${total}`,
            )),
          );
          checkScope();
          if (receipts.admissionClosed) break;
          row = completeRows.find(matchesIdentity);
          if (!row) {
            releasedCount += 1;
            reportReleased();
            continue;
          }
        }
        const ticket = receipts.expect(target.identity);
        const settled = ticket.result.then(confirmed => {
          pending.delete(settled);
          if (confirmed) {
            cancelledCount += 1;
            releasedCount += 1;
            recordLadderCancelledOrder(progress, target.identity.clientOrderId);
            reportReleased();
          } else {
            unresolvedOrders.add(String(target.identity.orderId));
            unconfirmedCount += 1;
            unconfirmedReasons.push(ticket.failure);
          }
        });
        pending.add(settled);
        try {
          if (!clickDomTarget(row.cancelButton)) throw new Error('待撤订单按钮已失效');
          await waitForNativeCancelDispatch(ticket, () => report(localizedText(
            '单行撤单确认弹窗已打开', 'Single-order cancellation dialog opened',
          )), abortSignal);
        } finally {
          if (!ticket.hasStarted) {
            ticket.noteFailure('no request observed');
            ticket.finish(false);
          }
        }
        // An unobserved click may still reach Binance. Never dispatch another on that evidence.
        if (!ticket.hasStarted) break;
      }
    } finally {
      try { await Promise.all(pending); } finally { activeCancelReceipts = null; }
    }
    checkScope();
    if (!releasedCount && unconfirmedCount) {
      const counts = new Map();
      for (const reason of unconfirmedReasons) counts.set(reason, (counts.get(reason) ?? 0) + 1);
      const zhReasons = [...counts].map(([reason, count]) => `${count} 笔 ${reason}`).join('；');
      const enReasons = [...counts].map(([reason, count]) => `${count}× ${reason}`).join('; ');
      err('容量撤单均未确认', { symbol: plan.symbol, reasons: unconfirmedReasons });
      throw createTerminalLadderError(
        `未收到匹配的成功撤单回执，已停止本轮（${zhReasons}）`,
        `No matching successful cancellation receipt; this round stopped (${enReasons})`,
      );
    }
    return { ok: true, releasedCount, cancelledCount, unconfirmedCount };
  }

  async function setHideOtherSymbolChecked(
    root,
    desiredChecked,
    symbol = getCurrentSymbol(),
    abortSignal = null,
  ) {
    throwIfAborted(abortSignal);
    if (!isCurrentObservedSymbol(symbol)) return false;
    const checkbox = findHideOtherSymbolCheckbox(root);
    if (!checkbox) return false;
    const currentChecked = getCheckboxCheckedState(checkbox);
    if (currentChecked === desiredChecked) return true;
    if (currentChecked === null) return false;
    if (!isCurrentObservedSymbol(symbol)) return false;
    throwIfAborted(abortSignal);
    checkbox.click();
    const updatedCheckbox = await waitForAccountOrdersState(() => {
      if (!isCurrentObservedSymbol(symbol)) return null;
      const currentRoot = getActiveOpenOrdersScope();
      const currentCheckbox = findHideOtherSymbolCheckbox(currentRoot);
      return getCheckboxCheckedState(currentCheckbox) === desiredChecked ? currentCheckbox : null;
    }, 1000, abortSignal);
    return Boolean(updatedCheckbox) && isCurrentObservedSymbol(symbol);
  }

  async function ensureOpenOrdersLimitedToCurrentSymbol(root, symbol, abortSignal = null) {
    throwIfAborted(abortSignal);
    const checkbox = findHideOtherSymbolCheckbox(root);
    if (!checkbox) {
      return {
        ok: false,
        originalChecked: null,
      };
    }
    const originalChecked = getCheckboxCheckedState(checkbox);
    if (originalChecked === null) {
      return {
        ok: false,
        originalChecked,
      };
    }
    if (!originalChecked && !(await setHideOtherSymbolChecked(
      root,
      true,
      symbol,
      abortSignal,
    ))) {
      return { ok: false, originalChecked };
    }
    const settledRoot = await waitForAccountOrdersState(() => {
      if (!isCurrentObservedSymbol(symbol)) return null;
      const currentRoot = getActiveOpenOrdersScope();
      const currentCheckbox = findHideOtherSymbolCheckbox(currentRoot);
      const cancelAllButton = findCurrentSymbolCancelAllButton(currentRoot);
      return isCurrentSymbolOpenOrdersFilterReady({
        scopeText: readOpenOrdersScopeText(currentRoot),
        symbol,
        filterChecked: getCheckboxCheckedState(currentCheckbox),
        cancelAllAvailable: Boolean(cancelAllButton),
      }) ? currentRoot : null;
    }, 1600, abortSignal);
    return {
      ok: Boolean(settledRoot) && isCurrentObservedSymbol(symbol),
      originalChecked,
    };
  }

  async function restoreOpenOrdersSymbolFilter(root, originalChecked, symbol = getCurrentSymbol()) {
    if (originalChecked !== false) return true;
    return setHideOtherSymbolChecked(root, false, symbol);
  }

  function getVisibleDialogs() {
    return Array.from(document.querySelectorAll(
      '[role="dialog"], [class*="modal"], [class*="Modal"], [class*="popover"], [class*="Popover"], [class*="drawer"], [class*="Drawer"]'
    ))
      .filter(isVisibleElement);
  }

  async function waitForDialogToClose(
    dialog,
    timeoutMs = ROW_CANCEL_DIALOG_CLOSE_TIMEOUT_MS,
    abortSignal = null,
  ) {
    return Boolean(await waitForDialogMutationState(
      document,
      () => (!dialog.isConnected || !isVisibleElement(dialog) ? true : null),
      timeoutMs,
      abortSignal,
    ));
  }

  const reportedCancelDialogBreaks = new Set();
  const reportCancelDialogDependency = reportDependencyBreak('cancel-dialog');
  /** Keep the first observation per reason for this page, independent of transient task status. */
  function reportCancelDialogBreak(reason, diagnostics) {
    if (reportedCancelDialogBreaks.has(reason)) return;
    reportedCancelDialogBreaks.add(reason);
    reportCancelDialogDependency({
      reason,
      detail: JSON.stringify(diagnostics),
    });
  }

  function createBinanceCancelAllDialogDecisionWatcher(symbol, options = null) {
    const { onConfirmed } = options || {};
    if (onConfirmed !== undefined && typeof onConfirmed !== 'function') {
      throw new Error('撤单确认回调无效');
    }
    const lifecycleController = new AbortController();
    const dialogSignal = createDialogMutationSignal(document);
    if (!dialogSignal) throw new Error('撤单确认弹窗状态无法观察，已停止');
    const watcher = {
      action: null,
      error: null,
      seenDialog: false,
      diagnostics: null,
      inspectDialog,
      dialogSignal,
    };

    // A manual click can dismiss an unrecognized modal before the discovery deadline.
    function inspectDialog() {
      const contract = findBinanceCancelAllDialog(document, isVisibleElement, symbol);
      if (!contract) {
        const sample = readCancelDialogDiagnostics(document, isVisibleElement, symbol);
        const previous = watcher.diagnostics;
        if (!previous || sample.actionCounts.some(action => action.buttons > 0)
          || (!previous.actionCounts.some(action => action.buttons > 0) && sample.visibleCandidates > 0)) {
          watcher.diagnostics = sample;
        }
      }
      return contract;
    }
    const recordResolvedAction = (action) => {
      if (!action || watcher.action) return;
      if (action === 'confirmed') onConfirmed?.();
      watcher.action = action;
    };
    const recordAction = (eventTarget) => {
      const contract = inspectDialog();
      if (!contract) return;
      watcher.seenDialog = true;
      recordResolvedAction(classifyBinanceCancelAllDialogAction(contract, eventTarget));
    };
    const rejectInvalidDialogAction = (event, error) => {
      // Do not let Binance execute an action that the script can no longer classify or recover from.
      event.preventDefault();
      event.stopImmediatePropagation();
      watcher.error = error;
    };
    const handleClick = (event) => {
      try {
        recordAction(event.target);
      } catch (error) {
        rejectInvalidDialogAction(event, error);
      } finally {
        dialogSignal.notify();
      }
    };
    const handleKeydown = (event) => {
      if (event.key !== 'Escape' && event.key !== 'Enter' && event.key !== ' ') return;
      try {
        const contract = inspectDialog();
        if (!contract) return;
        watcher.seenDialog = true;
        const action = classifyBinanceCancelAllDialogKeyboardAction(
          contract,
          event.key,
          document.activeElement || event.target,
        );
        recordResolvedAction(action);
      } catch (error) {
        rejectInvalidDialogAction(event, error);
      } finally {
        dialogSignal.notify();
      }
    };
    // A BFCache page is only frozen and can resume the same native dialog later.
    const handlePageHide = (event) => {
      if (!event.persisted) {
        lifecycleController.abort();
        dialogSignal.notify();
      }
    };

    document.addEventListener('click', handleClick, true);
    document.addEventListener('keydown', handleKeydown, true);
    window.addEventListener('pagehide', handlePageHide);
    return {
      watcher,
      lifecycleSignal: lifecycleController.signal,
      dispose() {
        document.removeEventListener('click', handleClick, true);
        document.removeEventListener('keydown', handleKeydown, true);
        window.removeEventListener('pagehide', handlePageHide);
        dialogSignal.dispose();
      },
    };
  }

  /** A habitual click on a dialog that has just closed by itself would otherwise place an order on the price below it. */
  function ignoreOrderbookClicksAfterAutoConfirm() {
    orderbookClicksIgnoredUntil = performance.now() + AUTO_CONFIRM_CLICK_GUARD_MS;
  }

  /**
   * With `autoConfirm`, a question that names `symbol` and its Basic orders is confirmed once for the user.
   * Any other recognized question stays manual, because only the page filter would define its scope.
   * An optional `abortSignal` aborts only before confirmation is clicked so a stopped auto-cleanup
   * neither confirms late nor stalls on a manual dialog.
   */
  async function waitForBinanceCancelAllDialogDecision(
    watcher,
    lifecycleSignal,
    onDialogSeen,
    { symbol, autoConfirm, abortSignal = null },
  ) {
    const discoveryDeadline = Date.now() + CANCEL_DIALOG_DISCOVERY_TIMEOUT_MS;
    let reportedDialog = false;
    let autoConfirmed = false;
    const handleAbort = () => watcher.dialogSignal.notify();
    abortSignal?.addEventListener('abort', handleAbort, { once: true });
    try {
      while (true) {
        const observedVersion = watcher.dialogSignal.version;
        if (lifecycleSignal.aborted || (abortSignal?.aborted && watcher.action !== 'confirmed')) {
          return { status: 'aborted' };
        }
        if (watcher.error) throw watcher.error;
        const contract = watcher.inspectDialog();
        if (contract) {
          watcher.seenDialog = true;
          const confirming = autoConfirm && contract.namesContract && !autoConfirmed && watcher.action === null
            && !abortSignal?.aborted
            && !contract.confirmButton.disabled && contract.confirmButton.getAttribute('aria-disabled') !== 'true'
            && isCurrentObservedSymbol(symbol);
          if (!reportedDialog || confirming) {
            reportedDialog = true;
            onDialogSeen(confirming);
          }
          if (confirming) {
            autoConfirmed = true;
            ignoreOrderbookClicksAfterAutoConfirm();
            contract.confirmButton.click();
            // The capture listener classifies this click; without that its outcome is unknown, not cancelled.
            if (watcher.error === null && watcher.action !== 'confirmed') return { status: 'not_found' };
            continue;
          }
        }

        const status = resolveCancelDialogDecision({
          seenDialog: watcher.seenDialog,
          action: watcher.action,
          dialogVisible: Boolean(contract),
          aborted: lifecycleSignal.aborted || (Boolean(abortSignal?.aborted) && watcher.action !== 'confirmed'),
          nowMs: Date.now(),
          discoveryDeadlineMs: discoveryDeadline,
        });
        if (status !== 'waiting') return { status };
        const remainingDiscoveryMs = watcher.seenDialog
          ? null
          : Math.max(0, discoveryDeadline - Date.now());
        // Binance reveals the inserted dialog through CSS alone, which no mutation announces.
        // Binance can reveal the inserted modal through CSS alone, without a DOM mutation. Poll
        // every path until the first visible contract so a fast manual confirmation cannot race
        // the observer's discovery deadline.
        const waitMs = !watcher.seenDialog
          ? Math.min(remainingDiscoveryMs, CANCEL_DIALOG_VISIBLE_POLL_MS)
          : remainingDiscoveryMs;
        await watcher.dialogSignal.waitForChange(observedVersion, waitMs);
      }
    } finally {
      abortSignal?.removeEventListener('abort', handleAbort);
    }
  }

  function getBinanceChartOrdersTarget() {
    return getBinanceChartOrdersTargetDom(document);
  }

  function clearChartOrdersRecoveryRecord() {
    sessionStorage.removeItem(CHART_ORDERS_RECOVERY_STORAGE_KEY);
  }

  function readChartOrdersRecoveryRecord() {
    return parseChartOrdersRecoveryRecord(
      sessionStorage.getItem(CHART_ORDERS_RECOVERY_STORAGE_KEY),
      Date.now(),
    );
  }

  function dispatchChartOrdersPointerEvents(element, eventTypes, relatedTarget = null) {
    for (const type of eventTypes) {
      element.dispatchEvent(new MouseEvent(type, {
        bubbles: type !== 'mouseenter' && type !== 'mouseleave',
        cancelable: true,
        composed: true,
        relatedTarget,
        view: window,
      }));
    }
  }

  async function waitForBinanceChartOrdersPopover(target, expectedChecked = null) {
    const deadline = Date.now() + CHART_ORDERS_MENU_TIMEOUT_MS;
    while (Date.now() < deadline) {
      const current = findActiveBinanceChartOrdersPopover(
        document,
        target,
        isVisibleElement,
      );
      if (current && (expectedChecked === null || current.checked === expectedChecked)) {
        return current;
      }
      await delay(CHART_ORDERS_MENU_POLL_MS);
    }
    const current = findActiveBinanceChartOrdersPopover(
      document,
      target,
      isVisibleElement,
    );
    if (current && (expectedChecked === null || current.checked === expectedChecked)) {
      return current;
    }
    throw new Error(expectedChecked === null
      ? '图表“显示当前委托”菜单未打开'
      : `图表“显示当前委托”未切换为${expectedChecked ? '显示' : '隐藏'}`);
  }

  async function openBinanceChartOrdersPopover(target) {
    const currentTarget = getBinanceChartOrdersTarget();
    assertSameBinanceChartOrdersTarget(target, currentTarget);
    dispatchChartOrdersPointerEvents(
      currentTarget.trigger,
      ['pointerover', 'mouseover', 'mouseenter'],
    );
    return waitForBinanceChartOrdersPopover(currentTarget);
  }

  async function closeBinanceChartOrdersPopover(target) {
    const currentTarget = getBinanceChartOrdersTarget();
    assertSameBinanceChartOrdersTarget(target, currentTarget);
    const current = findActiveBinanceChartOrdersPopover(
      document,
      currentTarget,
      isVisibleElement,
    );
    if (!current) return;

    dispatchChartOrdersPointerEvents(
      current.popover,
      ['pointerout', 'mouseout', 'mouseleave'],
      currentTarget.chartRoot,
    );
    dispatchChartOrdersPointerEvents(
      currentTarget.trigger,
      ['pointerout', 'mouseout', 'mouseleave'],
      currentTarget.chartRoot,
    );
    dispatchChartOrdersPointerEvents(
      currentTarget.chartRoot,
      ['pointerover', 'mouseover', 'mouseenter'],
      currentTarget.trigger,
    );

    const deadline = Date.now() + CHART_ORDERS_MENU_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (!findActiveBinanceChartOrdersPopover(
        document,
        currentTarget,
        isVisibleElement,
      )) return;
      await delay(CHART_ORDERS_MENU_POLL_MS);
    }
    if (findActiveBinanceChartOrdersPopover(
      document,
      currentTarget,
      isVisibleElement,
    )) {
      throw new Error('图表“显示当前委托”菜单未关闭');
    }
  }

  async function toggleBinanceChartOrdersWithCoalescedSave(
    target,
    expectedChecked,
    expectDrawingEvents,
  ) {
    if (typeof expectDrawingEvents !== 'boolean') {
      throw new Error('图表委托线保存参数异常');
    }
    let popoverCloseOutcomePromise = null;
    const coalescingOutcome = await afterTradingViewMarkerSaves(target.tradingViewApi, () => coalesceChartOrderVisibilitySaves(
      target.tradingViewApi,
      async () => {
        assertSameBinanceChartOrdersTarget(target, getBinanceChartOrdersTarget());
        const current = findActiveBinanceChartOrdersPopover(document, target, isVisibleElement);
        if (!current || current.checked === expectedChecked) {
          throw new Error('Chart orders checkbox changed while waiting for marker saves');
        }
        current.checkbox.click();
        await waitForBinanceChartOrdersPopover(target, expectedChecked);
        // Start hiding native setup UI immediately, but keep its failure outside
        // the action so the coalescer can still replay the final chart snapshot.
        popoverCloseOutcomePromise = closeBinanceChartOrdersPopover(target).then(
          () => null,
          (error) => error,
        );
      },
      expectDrawingEvents ? {} : { eventDiscoveryTimeoutMs: 0 },
    )).then(
      (result) => ({ result, error: null }),
      (error) => ({ result: null, error }),
    );
    const popoverCloseError = popoverCloseOutcomePromise
      ? await popoverCloseOutcomePromise
      : null;
    if (coalescingOutcome.error) throw coalescingOutcome.error;
    if (popoverCloseError) throw popoverCloseError;

    const { result } = coalescingOutcome;
    if (!result) return;
    log('图表当前委托保存已合并', {
      drawingEvents: result.drawingEventCount,
      saveRequests: result.saveRequestCount,
      fullSaves: result.fullSaveCount,
    });
  }

  async function restoreLegacyHiddenBinanceChartOrders(target) {
    assertSameBinanceChartOrdersTarget(target, getBinanceChartOrdersTarget());
    const current = await openBinanceChartOrdersPopover(target);
    if (!current.checked) {
      await toggleBinanceChartOrdersWithCoalescedSave(
        target,
        true,
        true,
      );
    } else {
      await closeBinanceChartOrdersPopover(target);
    }
    clearChartOrdersRecoveryRecord();
  }

  async function recoverChartOrdersStateAfterReload() {
    const recovery = readChartOrdersRecoveryRecord();
    if (recovery.status === 'missing') {
      chartOrdersRecoveryPendingAtStartup = false;
      return { status: 'missing' };
    }
    if (recovery.status === 'invalid') {
      emit('ERR', '图表当前委托恢复记录无效，未修改页面状态');
      clearChartOrdersRecoveryRecord();
      chartOrdersRecoveryPendingAtStartup = false;
      return { status: recovery.status };
    }

    const target = findBinanceChartOrdersTargetDom(document);
    if (!target) return { status: 'target_not_ready' };
    await restoreLegacyHiddenBinanceChartOrders(target);
    chartOrdersRecoveryPendingAtStartup = false;
    chartOrdersRecoveryLastError = null;
    log('已恢复刷新前的图表当前委托显示状态');
    return { status: 'restored' };
  }

  function scheduleChartOrdersRecovery() {
    if (
      !chartOrdersRecoveryPendingAtStartup
      || chartOrdersRecoveryTask
      || cancelCurrentSymbolOpenOrdersTask
      || document.hidden
      || !isFuturesTradingPage()
    ) return;

    const task = recoverChartOrdersStateAfterReload();
    chartOrdersRecoveryTask = task;
    task.catch((error) => {
      const message = String(error?.message || error);
      if (message !== chartOrdersRecoveryLastError) {
        chartOrdersRecoveryLastError = message;
        emit('ERR', '恢复刷新前的图表当前委托显示失败', error);
      }
    }).finally(() => {
      if (chartOrdersRecoveryTask === task) chartOrdersRecoveryTask = null;
    });
  }

  /** `symbol` is the contract the user clicked under; the lock may be granted after the page switched. */
  async function runCancelCurrentSymbolOpenOrders(symbol, options = null) {
    const {
      waitUntilCleared = false,
      abortSignal = null,
      onStatus = null,
    } = options || {};
    const reportStatus = onStatus || setLadderStatus;
    if (abortSignal?.aborted) return { ok: false, status: 'aborted' };
    const currentSymbol = getCurrentSymbol();
    if (currentSymbol !== symbol) {
      const clickedBaseAsset = formatStatusBaseAsset(symbol);
      const currentBaseAsset = currentSymbol ? formatStatusBaseAsset(currentSymbol) : '未知';
      const message = `撤单未执行：交易对已变化，点击时 ${clickedBaseAsset}，当前 ${currentBaseAsset}`;
      reportStatus(message);
      return { ok: false, status: 'symbol_changed', message };
    }
    if (!isCurrentObservedSymbol(symbol)) {
      const message = '交易对正在切换';
      reportStatus(message);
      return { ok: false, status: 'symbol_changing', message };
    }
    const unlistedSubmissions = getSubmissionsAwaitingList(symbol);
    const unknownSubmissions = recentLadderSubmissions.filter((submission) => (
      submission.expectation?.symbol === symbol && isLadderSubmissionOutcomeUnknown(submission)
    ));
    /** "No orders" needs every order sent just before to have been refused or to have ended. */
    const concludeNoOrders = () => {
      if ([...unlistedSubmissions, ...unknownSubmissions].every(hasLadderSubmissionEnded)) {
        reportStatus(localizedText('当前交易对无基础单', 'No basic orders for this symbol'));
        return { ok: true, status: 'no_orders' };
      }
      const message = localizedText(
        '刚提交的订单未出现在当前委托，结果未确认，请核对当前委托和历史成交',
        'A just-submitted order is not listed; outcome unconfirmed; check Open Orders and Trade History',
      );
      reportStatus(message);
      return { ok: false, status: 'list_not_confirmed', message };
    };
    if (getOpenOrdersTabCount() === 0 && unlistedSubmissions.length > 0) {
      try {
        await waitForAccountOrdersState(
          () => getOpenOrdersTabCount() !== 0 || !isSubmittedOrderAwaitingList(symbol),
          SUBMITTED_ORDER_LISTING_TIMEOUT_MS,
          abortSignal,
        );
      } catch (error) {
        if (abortSignal?.aborted) return { ok: false, status: 'aborted' };
        throw error;
      }
      if (!isCurrentObservedSymbol(symbol)) {
        const message = '读取挂单时交易对已变化';
        reportStatus(message);
        return { ok: false, status: 'symbol_changed', message };
      }
    }
    if (abortSignal?.aborted) return { ok: false, status: 'aborted' };
    if (getOpenOrdersTabCount() === 0) return concludeNoOrders();

    const previousAccountOrdersTabIdentity = getAccountOrdersTabIdentity(findSelectedAccountOrdersTab());
    let openOrdersScope = null;
    let previousOpenOrdersSubTabIdentity = null;
    let symbolFilterOriginalChecked = null;
    let restoreTemporaryUiState = true;
    let chartRemovalSaveController = null;
    let successStatusMessage = null;
    const armChartSaveCoalescing = () => {
      try {
        if (chartRemovalSaveController) {
          throw new Error('撤单图表保存合并已启动');
        }
        const target = findBinanceTradingViewTarget(document);
        if (!target) throw new Error('未找到图表保存接口');
        continuousChartSaveController?.releaseSaveChart();
        chartRemovalSaveController = createTradingViewRemovalSaveController(
          target.tradingViewApi,
        );
      } catch (error) {
        error.name = 'ChartSaveCoalescingError';
        throw error;
      }
    };
    const finishChartSaveCoalescing = async () => {
      if (!chartRemovalSaveController) return;
      const controller = chartRemovalSaveController;
      chartRemovalSaveController = null;
      const result = await controller.finish();
      log('撤单图表保存已合并', result);
    };

    try {
      const tabReady = await activateOpenOrdersTab(abortSignal);
      if (abortSignal?.aborted) return { ok: false, status: 'aborted' };
      if (!isCurrentObservedSymbol(symbol)) {
        const message = '打开当前委托时交易对已变化';
        reportStatus(message);
        return { ok: false, status: 'symbol_changed', message };
      }
      if (!tabReady) {
        const message = '未能打开当前委托';
        reportStatus(message);
        return { ok: false, status: 'tab_not_ready', message };
      }
      openOrdersScope = await waitForActiveOpenOrdersScope(abortSignal);
      if (abortSignal?.aborted) return { ok: false, status: 'aborted' };
      if (!openOrdersScope || !isCurrentObservedSymbol(symbol)) {
        const message = '未找到当前委托面板';
        reportStatus(message);
        return { ok: false, status: 'scope_not_found', message };
      }
      const basicSubTabState = await activateOpenOrdersBasicSubTab(openOrdersScope, abortSignal);
      previousOpenOrdersSubTabIdentity = basicSubTabState.previousSubTabIdentity;
      if (abortSignal?.aborted) return { ok: false, status: 'aborted' };
      if (!basicSubTabState.ready || !isCurrentObservedSymbol(symbol)) {
        const message = '未找到当前委托基础单';
        reportStatus(message);
        return { ok: false, status: 'basic_tab_not_ready', message };
      }
      openOrdersScope = await waitForActiveOpenOrdersScope(abortSignal);
      if (abortSignal?.aborted) return { ok: false, status: 'aborted' };
      if (!openOrdersScope || !isCurrentObservedSymbol(symbol)) {
        const message = '未找到当前委托面板';
        reportStatus(message);
        return { ok: false, status: 'scope_not_found', message };
      }
      const symbolFilter = await ensureOpenOrdersLimitedToCurrentSymbol(openOrdersScope, symbol, abortSignal);
      symbolFilterOriginalChecked = symbolFilter.originalChecked;
      if (abortSignal?.aborted) return { ok: false, status: 'aborted' };
      if (!symbolFilter.ok || !isCurrentObservedSymbol(symbol)) {
        const message = '未确认仅显示当前交易对挂单';
        reportStatus(message);
        return { ok: false, status: 'symbol_filter_not_confirmed', message };
      }
      openOrdersScope = await waitForActiveOpenOrdersScope(abortSignal);
      if (abortSignal?.aborted) return { ok: false, status: 'aborted' };
      if (!openOrdersScope || !isCurrentObservedSymbol(symbol)) {
        const message = '未找到当前委托面板';
        reportStatus(message);
        return { ok: false, status: 'scope_not_found', message };
      }
      const openOrdersEvidence = await waitForCurrentSymbolOpenOrders(symbol, abortSignal);
      if (abortSignal?.aborted) return { ok: false, status: 'aborted' };
      if (!isCurrentObservedSymbol(symbol)) {
        const message = '读取挂单时交易对已变化';
        reportStatus(message);
        return { ok: false, status: 'symbol_changed', message };
      }
      // An empty Conditional list must not conclude that Basic has no orders.
      const evidenceScope = getActiveOpenOrdersScope();
      if (!evidenceScope || !isOpenOrdersBasicSubTabSelected(evidenceScope)) {
        const message = '读取挂单时当前委托已离开基础单';
        reportStatus(message);
        return { ok: false, status: 'basic_tab_not_ready', message };
      }
      if (openOrdersEvidence.hasOrders === null) {
        const message = '读取挂单时未确认当前委托列表已加载完成';
        reportStatus(message);
        return { ok: false, status: 'list_not_confirmed', message };
      }
      if (!openOrdersEvidence.hasOrders) return concludeNoOrders();

      let cancelAllButton = openOrdersEvidence.cancelAllButton;
      if (!cancelAllButton) {
        const message = '未找到当前委托的全撤按钮';
        reportStatus(message);
        return { ok: false, status: 'cancel_button_not_found', message };
      }

      if (!isCurrentObservedSymbol(symbol)) {
        const message = '撤单前交易对已变化';
        reportStatus(message);
        return { ok: false, status: 'symbol_changed', message };
      }

      cancelCurrentSymbolOpenOrdersBlocksLadderActions = true;
      scheduleRenderPanel();

      openOrdersScope = await waitForActiveOpenOrdersScope(abortSignal);
      if (abortSignal?.aborted) return { ok: false, status: 'aborted' };
      if (!openOrdersScope || !isCurrentObservedSymbol(symbol)) {
        const message = '准备撤单时未找到当前委托面板';
        reportStatus(message);
        return { ok: false, status: 'scope_not_found', message };
      }
      if (!isOpenOrdersScopeConfirmedForSymbol(openOrdersScope, symbol)) {
        const message = '准备撤单时未确认仅显示当前交易对挂单';
        reportStatus(message);
        return { ok: false, status: 'symbol_filter_not_confirmed', message };
      }
      // The user can select another sub-tab during any earlier wait; its Cancel All has the same name.
      if (!isOpenOrdersBasicSubTabSelected(openOrdersScope)) {
        const message = '准备撤单时当前委托已离开基础单';
        reportStatus(message);
        return { ok: false, status: 'basic_tab_not_ready', message };
      }
      cancelAllButton = findCurrentSymbolCancelAllButton(openOrdersScope);
      if (!cancelAllButton) {
        const message = '准备撤单时未找到全撤按钮';
        reportStatus(message);
        return { ok: false, status: 'cancel_button_not_found', message };
      }

      // Drain before opening the native confirmation; its onConfirmed hook must
      // remain synchronous and must never delay or replay a financial click.
      const saveTarget = findBinanceTradingViewTarget(document);
      if (saveTarget) {
        await afterTradingViewMarkerSaves(
          saveTarget.tradingViewApi,
          () => {},
          abortSignal ? { signal: abortSignal } : undefined,
        );
      }
      if (abortSignal?.aborted) return { ok: false, status: 'aborted' };
      if (!isCurrentObservedSymbol(symbol)) {
        throw new Error('Symbol changed while waiting for chart marker saves');
      }
      // React may replace the control during the bounded drain.
      openOrdersScope = await waitForActiveOpenOrdersScope(abortSignal);
      if (abortSignal?.aborted) return { ok: false, status: 'aborted' };
      if (!isCurrentObservedSymbol(symbol) || !openOrdersScope
        || !isOpenOrdersScopeConfirmedForSymbol(openOrdersScope, symbol)) {
        throw new Error('Current-symbol orders scope changed while waiting for chart marker saves');
      }
      if (!isOpenOrdersBasicSubTabSelected(openOrdersScope)) {
        const message = '准备撤单时当前委托已离开基础单';
        reportStatus(message);
        return { ok: false, status: 'basic_tab_not_ready', message };
      }
      cancelAllButton = findCurrentSymbolCancelAllButton(openOrdersScope);
      if (!cancelAllButton) throw new Error('Cancel control changed while waiting for chart marker saves');
      if (abortSignal?.aborted) return { ok: false, status: 'aborted' };
      const dialogDecisionWatcher = createBinanceCancelAllDialogDecisionWatcher(symbol, {
        onConfirmed: armChartSaveCoalescing,
      });
      let dialogDecision;
      try {
        cancelAllButton.click();
        dialogDecision = await waitForBinanceCancelAllDialogDecision(
          dialogDecisionWatcher.watcher,
          dialogDecisionWatcher.lifecycleSignal,
          (confirming) => reportStatus(confirming
            ? localizedText("正在撤单", "Cancelling orders")
            : localizedText("撤单确认弹窗已打开", "Cancellation confirmation opened")),
          { symbol, autoConfirm: options?.autoConfirm === true, abortSignal },
        );
      } catch (error) {
        restoreTemporaryUiState = false;
        const chartSaveSetupFailed = error?.name === 'ChartSaveCoalescingError';
        if (!chartSaveSetupFailed) reportCancelDialogBreak('dialog-structure', readCancelDialogDiagnostics(document, isVisibleElement, symbol));
        emit('ERR', chartSaveSetupFailed
          ? '撤单图表保存合并启动失败'
          : '币安撤单确认弹窗结构异常', error);
        const message = chartSaveSetupFailed
          ? '未能准备撤单图表保存，未执行撤单'
          : '撤单确认弹窗结构异常，未执行弹窗操作';
        reportStatus(message);
        return {
          ok: false,
          status: chartSaveSetupFailed ? 'chart_save_not_ready' : 'dialog_contract_invalid',
          message,
        };
      } finally {
        dialogDecisionWatcher.dispose();
      }
      if (dialogDecision.status === 'aborted') {
        if (abortSignal?.aborted) {
          // Stop arrived before confirmation; leave any open manual dialog undisturbed.
          restoreTemporaryUiState = getVisibleDialogs().length === 0;
          return { ok: false, status: 'aborted' };
        }
        restoreTemporaryUiState = false;
        const interruptedBaseAsset = formatStatusBaseAsset(symbol);
        const message = `原交易对 ${interruptedBaseAsset} 页面已离开，撤单确认跟踪已停止`;
        reportStatus(message);
        return { ok: false, status: 'aborted', message };
      }
      if (!isCurrentObservedSymbol(symbol)) {
        const message = '确认撤单前交易对已变化';
        reportStatus(message);
        return { ok: false, status: 'symbol_changed', message };
      }
      if (dialogDecision.status === 'not_found') {
        reportCancelDialogBreak('dialog-not-observed', dialogDecisionWatcher.watcher.diagnostics);
        const message = '未识别到撤单确认弹窗，无法确认撤单结果，请核对当前委托';
        reportStatus(message);
        return { ok: false, status: 'dialog_not_found', message };
      }
      if (dialogDecision.status === 'cancelled') {
        const message = '撤单已取消';
        successStatusMessage = message;
        return { ok: false, status: 'cancelled', message };
      }
      waitForTradeUiMutation({ timeoutMs: 800 });
      reportStatus(localizedText("撤单已确认，等待挂单清空", "Cancellation confirmed; waiting for open orders to clear"));

      openOrdersScope = await waitForActiveOpenOrdersScope();
      if (!openOrdersScope || !isCurrentObservedSymbol(symbol)) {
        const message = '未找到当前委托面板';
        reportStatus(message);
        return { ok: false, status: 'scope_not_found', message };
      }
      const clearResult = await waitForCurrentSymbolOpenOrdersCleared(openOrdersScope, symbol);
      openOrdersScope = clearResult.root || openOrdersScope;
      if (!clearResult.ok) {
        if (clearResult.status === 'symbol_changed') {
          const message = '等待撤单完成时交易对已变化';
          reportStatus(message);
          return { ok: false, status: 'symbol_changed', message };
        }
        if (clearResult.status === 'scope_not_found') {
          const message = `等待撤单完成时未找到当前委托面板（${describeMissingOpenOrdersScope(clearResult.missingScope)}）`;
          reportStatus(message);
          return { ok: false, status: 'scope_not_found', message };
        }
        if (clearResult.status === 'symbol_filter_not_confirmed') {
          const message = '等待撤单完成时未确认仅显示当前交易对挂单';
          reportStatus(message);
          return { ok: false, status: 'symbol_filter_not_confirmed', message };
        }
        if (clearResult.status === 'basic_tab_not_ready') {
          const message = '等待撤单完成时当前委托已离开基础单';
          reportStatus(message);
          return { ok: false, status: 'basic_tab_not_ready', message };
        }
        if (clearResult.status === 'list_not_confirmed') {
          const message = '等待撤单完成时未确认当前委托列表已加载完成';
          reportStatus(message);
          return { ok: false, status: 'list_not_confirmed', message };
        }
        const message = waitUntilCleared
          ? '当前交易对挂单仍存在，已停止重新挂单'
          : '当前交易对挂单仍存在，撤单未完成';
        reportStatus(message);
        return { ok: false, status: 'not_cleared', message };
      }
      successStatusMessage = waitUntilCleared
        ? '原挂单已撤，继续阶梯挂单'
        : '撤单已完成';
      return { ok: true, status: 'cleared' };
    } catch (error) {
      if (abortSignal?.aborted) return { ok: false, status: 'aborted' };
      throw error;
    } finally {
      let chartSaveCoalescingSucceeded = true;
      try {
        await finishChartSaveCoalescing();
      } catch (error) {
        chartSaveCoalescingSucceeded = false;
        emit('ERR', '撤单图表保存合并失败', error);
        reportStatus(localizedText("撤单已执行，但图表保存合并失败", "Cancellation executed, but chart-save coalescing failed"));
      }

      let temporaryUiRestoreSucceeded = true;
      if (restoreTemporaryUiState && isCurrentObservedSymbol(symbol)) {
        openOrdersScope = await waitForActiveOpenOrdersScope();
        // Restore only the Basic selection this workflow made, and only while Basic is visibly
        // still selected; anything else (another selected or hidden sub-tab) may be the user's
        // choice. Check before and after the filter restore, which re-renders the scope and
        // during which the user can still switch.
        let basicStillSelected = Boolean(openOrdersScope) && isOpenOrdersBasicSubTabSelected(openOrdersScope);
        if (openOrdersScope && symbolFilterOriginalChecked === false) {
          const restored = await restoreOpenOrdersSymbolFilter(openOrdersScope, symbolFilterOriginalChecked, symbol);
          if (!restored) {
            temporaryUiRestoreSucceeded = false;
            reportStatus(localizedText("未能恢复隐藏其他合约状态", "Could not restore Hide Other Symbols"));
          }
        }
        const scopeAfterFilterRestore = getActiveOpenOrdersScope();
        basicStillSelected = basicStillSelected && Boolean(scopeAfterFilterRestore)
          && isOpenOrdersBasicSubTabSelected(scopeAfterFilterRestore);
        if (previousOpenOrdersSubTabIdentity && basicStillSelected) {
          temporaryUiRestoreSucceeded = (
            await restoreOpenOrdersSubTab(previousOpenOrdersSubTabIdentity, symbol)
          ) && temporaryUiRestoreSucceeded;
        }
        if (isCurrentObservedSymbol(symbol)) {
          temporaryUiRestoreSucceeded = (
            await restoreAccountOrdersTab(previousAccountOrdersTabIdentity, symbol)
          ) && temporaryUiRestoreSucceeded;
        }
      }

      if (
        restoreTemporaryUiState &&
        isCurrentObservedSymbol(symbol) &&
        chartSaveCoalescingSucceeded &&
        temporaryUiRestoreSucceeded &&
        successStatusMessage
      ) {
        reportStatus(successStatusMessage);
      }
    }
  }

  function findOpenOrdersConditionalSubTab(root) {
    return findOpenOrdersConditionalSubTabDom(root, { isVisibleElement });
  }

  function isOpenOrdersConditionalSubTabSelected(root) {
    return findOpenOrdersConditionalSubTab(root)?.getAttribute('aria-selected') === 'true';
  }

  /** The Conditional counterpart of hasNativeCancelScope: this symbol, Conditional selected, filter on, no dialog. */
  function hasConditionalCancelScope(symbol) {
    if (!isCurrentObservedSymbol(symbol) || getVisibleDialogs().length) return false;
    const root = getActiveOpenOrdersScope();
    return Boolean(root && isOpenOrdersConditionalSubTabSelected(root)
      && getCheckboxCheckedState(findHideOtherSymbolCheckbox(root)) === true);
  }

  /** This symbol's Conditional rows that show a quantity; a row that reads as neither kind stops the batch. */
  function readConditionalQuantityRows(symbol) {
    const baseAsset = formatStatusBaseAsset(symbol);
    const rows = [];
    for (const row of readOpenOrderRowElements(getActiveOpenOrdersScope())) {
      const cells = findOpenOrderRowCells(row).map(getNormalizedText);
      if (!isOpenOrderRowCurrentSymbol(cells[1], symbol)) continue;
      const kind = classifyConditionalRow(cells, baseAsset, BINANCE_PAGE_TEXT.accountOrders.closePositionQuantity);
      if (kind === null) {
        throw Object.assign(new Error(`Unreadable Conditional row: ${cells.join(' | ')}`), {
          statusText: localizedText('无法识别条件委托行，已停止撤单', 'A Conditional row could not be read; cancellation stopped'),
        });
      }
      if (kind === 'quantity') rows.push(row);
    }
    return rows;
  }

  async function activateOpenOrdersConditionalSubTab(root) {
    const previousSubTabIdentity = getOpenOrdersSubTabIdentity(findSelectedOpenOrdersSubTab(root));
    const conditionalTab = findOpenOrdersConditionalSubTab(root);
    if (!conditionalTab) return { ready: false, previousSubTabIdentity };
    if (conditionalTab.getAttribute('aria-selected') === 'true') return { ready: true, previousSubTabIdentity };
    conditionalTab.click();
    const selected = await waitForAccountOrdersState(() => {
      const scope = getActiveOpenOrdersScope();
      return scope && isOpenOrdersConditionalSubTabSelected(scope) ? scope : null;
    }, 2200);
    return { ready: Boolean(selected), previousSubTabIdentity };
  }

  /**
   * One batch of native row cancels: each click must produce exactly one admitted request (see the fetch hook),
   * and only one click is outstanding at a time, so a request is attributed to the click that caused it.
   */
  function createConditionalCancelBatch(allowedAlgoIds) {
    let click = null;
    let interference = null;
    const batch = {
      guard: createConditionalCancelGuard(allowedAlgoIds),
      expiresAt: null,
      onRefused() {
        const reason = batch.guard.refusals.at(-1);
        if (click && !click.hasStarted) {
          click.hasStarted = true;
          click.resolve({ admitted: false, reason });
        } else {
          interference ??= reason;
        }
      },
      onAdmitted(algoId, request) {
        // Registered inside the fetch hook, before Binance's own handlers can consume the body.
        const receipt = request.then(
          (response) => response.clone().json().then(
            (payload) => ({ status: response.status, payload }),
            (error) => ({ status: response.status, payload: null, error: `unreadable response ${error?.name}` }),
          ),
          (error) => ({ status: null, payload: null, error: `no response ${error?.name}` }),
        );
        if (click && !click.hasStarted) {
          click.hasStarted = true;
          click.resolve({ admitted: true, algoId, receipt });
        } else {
          // Another cancel of an allowed order (the user's own) cannot be attributed to a click.
          interference ??= `algoId ${algoId} was sent without this batch's click`;
        }
      },
      expectClick() {
        const { promise, resolve } = Promise.withResolvers();
        click = { hasStarted: false, started: promise, resolve };
        return click;
      },
      endClick() {
        click = null;
      },
      get interference() {
        return interference;
      },
    };
    return batch;
  }

  /**
   * Option/Alt + 撤单 after the Basic workflow: cancels this symbol's conditional orders that carry a quantity
   * and keeps closePosition ones (the user's decision, 2026-12-20). Clicks Binance's own row control, observed
   * to cancel without a dialog; any dialog is left to the user. Stops at the first unconfirmed step.
   */
  async function runCancelCurrentSymbolConditionalOrders(symbol) {
    const stop = (statusText, status = 'conditional_failed') => ({ ok: false, status, message: statusText });
    const { cancellable, keptCount } = readCancellableConditionalOrders(
      await fetchUsdtRebalanceBapi('/bapi/futures/v1/private/future/order/open-algo-order', {
        method: 'POST', body: { algoType: 'CONDITIONAL' }, label: 'Conditional orders', timeoutMs: ACCOUNT_READ_TIMEOUT_MS,
      }),
      symbol,
    );
    if (!cancellable.length) return { ok: true, status: 'no_conditional', cancelledCount: 0, keptCount };
    if (!isCurrentObservedSymbol(symbol)) {
      return stop(localizedText('读取条件委托时交易对已变化', 'Symbol changed while reading conditional orders'));
    }

    cancelCurrentSymbolOpenOrdersBlocksLadderActions = true;
    scheduleRenderPanel();
    const previousAccountOrdersTabIdentity = getAccountOrdersTabIdentity(findSelectedAccountOrdersTab());
    let previousSubTabIdentity = null;
    let symbolFilterOriginalChecked = null;
    const batch = createConditionalCancelBatch(cancellable.map(order => order.algoId));
    let unresolvedClick = false;
    const confirmedAlgoIds = [];
    activeConditionalCancelBatch = batch;
    try {
      if (!await activateOpenOrdersTab()) return stop(localizedText('未能打开当前委托', 'Could not open Open Orders'));
      let scope = await waitForActiveOpenOrdersScope();
      if (!scope) return stop(localizedText('未找到当前委托面板', 'Open Orders panel not found'));
      const subTab = await activateOpenOrdersConditionalSubTab(scope);
      previousSubTabIdentity = subTab.previousSubTabIdentity;
      if (!subTab.ready) return stop(localizedText('未找到当前委托条件委托', 'Conditional Open Orders tab not found'));
      scope = await waitForActiveOpenOrdersScope();
      const symbolFilter = scope ? await ensureOpenOrdersLimitedToCurrentSymbol(scope, symbol) : { ok: false, originalChecked: null };
      symbolFilterOriginalChecked = symbolFilter.originalChecked;
      if (!symbolFilter.ok) return stop(localizedText('未确认仅显示当前交易对挂单', 'Could not confirm that only this symbol is shown'));

      const listed = await waitForAccountOrdersState(() => (
        hasConditionalCancelScope(symbol) && readConditionalQuantityRows(symbol).length === cancellable.length
      ), 2200);
      if (!listed) {
        return stop(localizedText(
          '条件委托列表与接口数据不一致，已停止撤单',
          'The Conditional list does not match Binance\'s data; cancellation stopped',
        ));
      }

      for (let index = 0; index < cancellable.length; index += 1) {
        if (!hasConditionalCancelScope(symbol) || batch.interference) {
          return stop(localizedText(
            `条件委托撤单期间页面范围或请求已变化，已停止${batch.interference ? `（${batch.interference}）` : ''}`,
            `Conditional cancellation stopped: the page scope or its requests changed${batch.interference ? ` (${batch.interference})` : ''}`,
          ));
        }
        const rows = readConditionalQuantityRows(symbol);
        const target = rows.length ? findOpenOrderRowCancelButton(rows[0]) : null;
        if (!target) {
          return stop(localizedText('未找到条件委托的撤销按钮，已停止', 'A Conditional row\'s cancel control was not found; stopped'));
        }
        const ticket = batch.expectClick();
        unresolvedClick = true;
        let dialogShown = false;
        if (!clickDomTarget(target)) {
          batch.endClick();
          unresolvedClick = false;
          return stop(localizedText('条件委托撤销按钮点击失败，已停止', 'Clicking a Conditional row\'s cancel control failed; stopped'));
        }
        await waitForNativeCancelDispatch(ticket, () => {
          dialogShown = true;
          setLadderStatus(localizedText('条件委托撤单确认弹窗已打开', 'Conditional cancellation dialog opened'));
        }, null);
        batch.endClick();
        if (!ticket.hasStarted && dialogShown) {
          // The user closed a dialog without confirming; nothing was sent, and nothing changed on Binance's side.
          return stop(localizedText('条件委托撤单弹窗已关闭，未撤单，已停止', 'The conditional cancellation dialog closed without cancelling; stopped'));
        }
        if (!ticket.hasStarted) {
          reportDependencyBreak('conditional-cancel')({
            reason: 'no-request',
            detail: `A Conditional row's ${BINANCE_PAGE_TEXT.accountOrders.rowCancel[0]} click sent no fetch to ${CONDITIONAL_CANCEL_PATH}`,
          });
          return stop(localizedText('条件委托撤销点击后未发出撤单请求，已停止', 'A Conditional cancel click sent no request; stopped'));
        }
        unresolvedClick = false;
        const outcome = await ticket.started;
        if (!outcome.admitted) {
          return stop(localizedText(
            `条件委托撤单请求不在可撤范围内，已停止（${outcome.reason}）`,
            `A Conditional cancel request was outside the allowed orders; stopped (${outcome.reason})`,
          ));
        }
        let timer;
        const response = await Promise.race([
          outcome.receipt,
          new Promise(resolve => { timer = setTimeout(() => resolve(null), LADDER_SUBMIT_RESPONSE_TIMEOUT_MS); }),
        ]).finally(() => clearTimeout(timer));
        if (!response || !isConditionalCancelConfirmed(response.status, response.payload, outcome.algoId)) {
          const detail = response === null ? 'response timeout'
            : response.error ? response.error
              : `HTTP ${response.status} code ${response.payload?.code} ${response.payload?.message ?? response.payload?.data?.msg ?? ''}`.trim();
          return stop(localizedText(`条件委托撤单未确认，已停止（${detail}）`, `A Conditional cancellation was not confirmed; stopped (${detail})`));
        }
        confirmedAlgoIds.push(outcome.algoId);
        const remaining = cancellable.length - confirmedAlgoIds.length;
        setLadderStatus(localizedText(
          `正在撤条件委托 ${confirmedAlgoIds.length}/${cancellable.length}`,
          `Cancelling conditional orders ${confirmedAlgoIds.length}/${cancellable.length}`,
        ));
        const rowLeft = await waitForAccountOrdersState(() => (
          hasConditionalCancelScope(symbol) && readConditionalQuantityRows(symbol).length <= remaining ? true : null
        ), 2200);
        if (!rowLeft) {
          return stop(localizedText('已撤条件委托仍在列表中，已停止', 'A cancelled conditional order is still listed; stopped'));
        }
      }

      // Binance's own list is the authority for what is still open.
      let listedAfter = null;
      const deadline = Date.now() + 3000;
      while (true) {
        const payload = await fetchUsdtRebalanceBapi('/bapi/futures/v1/private/future/order/open-algo-order', {
          method: 'POST', body: { algoType: 'CONDITIONAL' }, label: 'Conditional orders', timeoutMs: ACCOUNT_READ_TIMEOUT_MS,
        });
        const open = new Set(readCancellableConditionalOrders(payload, symbol).cancellable.map(order => order.algoId));
        listedAfter = confirmedAlgoIds.filter(algoId => open.has(algoId));
        if (!listedAfter.length || Date.now() >= deadline) break;
        await delay(500);
      }
      if (listedAfter.length) {
        return stop(localizedText(
          `已撤条件委托仍在接口列表中：${listedAfter.join(', ')}`,
          `Cancelled conditional orders are still listed by Binance: ${listedAfter.join(', ')}`,
        ));
      }
      return { ok: true, status: 'conditional_cleared', cancelledCount: confirmedAlgoIds.length, keptCount };
    } catch (error) {
      // Only the designed stop of an unreadable row becomes a status; anything else is a fault.
      if (error?.statusText) return stop(error.statusText);
      throw error;
    } finally {
      // A refused request may be retried by the page, like a blocked order body; keep refusing for a while.
      if (unresolvedClick || batch.guard.refusals.length) {
        batch.expiresAt = Date.now() + BLOCKED_ORDER_RETENTION_MS;
      } else if (activeConditionalCancelBatch === batch) {
        activeConditionalCancelBatch = null;
      }
      if (isCurrentObservedSymbol(symbol)) {
        let restored = true;
        const scope = await waitForActiveOpenOrdersScope();
        let conditionalStillSelected = Boolean(scope) && isOpenOrdersConditionalSubTabSelected(scope);
        if (scope && symbolFilterOriginalChecked === false) {
          restored = await restoreOpenOrdersSymbolFilter(scope, symbolFilterOriginalChecked, symbol);
        }
        const scopeAfterFilterRestore = getActiveOpenOrdersScope();
        conditionalStillSelected = conditionalStillSelected && Boolean(scopeAfterFilterRestore)
          && isOpenOrdersConditionalSubTabSelected(scopeAfterFilterRestore);
        if (previousSubTabIdentity && conditionalStillSelected) {
          restored = (await restoreOpenOrdersSubTab(previousSubTabIdentity, symbol)) && restored;
        }
        restored = (await restoreAccountOrdersTab(previousAccountOrdersTabIdentity, symbol)) && restored;
        if (!restored) {
          err('Option 撤条件委托后未能恢复当前委托的页面状态');
        }
      }
    }
  }

  async function cancelCurrentSymbolOpenOrders(options = null) {
    // The cancellation stays scoped to the contract clicked under, which the later lock grant re-checks.
    const symbol = getCurrentSymbol();
    if (!isCurrentObservedSymbol(symbol)) {
      const message = '交易对正在切换';
      setLadderStatus(message);
      return { ok: false, status: 'symbol_changing', message };
    }
    setLadderCancelFailure(null);
    let failure = null;
    try {
      const result = await withAccountOperationLock('shared', () => runCancelWithAccountLock(symbol, options));
      if (!result.ok && result.status !== 'cancelled') failure = result.message;
      return result;
    } catch (error) {
      failure = error.message;
      throw error;
    } finally {
      // Without a ladder the status row keeps the reason; ladder progress would replace it at once.
      if (failure !== null && (ladderTask || continuousLadderTask)) {
        setLadderCancelFailure({
          symbol,
          text: combineLocalizedText([PANEL_COPY.cancelBesideLadderFailed, localizeKnownUiStatus(failure)], '：'),
        });
      }
    }
  }

  /**
   * A ladder and a cancellation operate the same native order list and dialogs, so a cancellation clicked
   * while an order is being placed waits for that order; the ladder then pauses until it ends.
   */
  function queueLadderCancel(symbol, options) {
    pendingLadderCancel = { symbol, options, ...Promise.withResolvers() };
    scheduleRenderPanel();
    return pendingLadderCancel.promise;
  }

  function startPendingLadderCancel() {
    const { symbol, options, resolve } = pendingLadderCancel;
    pendingLadderCancel = null;
    const task = runCancelTask(symbol, options);
    resolve(task);
    return task;
  }

  /**
   * The caller has nothing in flight, so the cancellation has the page to itself. Its own click reports a
   * failure; the ladder continues either way. Returns whether the contract's orders are gone.
   */
  async function pauseLadderForPendingCancel(progress, abortSignal) {
    const cancellation = await waitForPromiseOrAbort(
      startPendingLadderCancel().catch(() => null),
      abortSignal,
    );
    const cleared = cancellation?.status === 'cleared';
    if (cleared) releaseLadderMakers(progress);
    return cleared;
  }

  async function runCancelWithAccountLock(symbol, options = null) {
    if (cancelCurrentSymbolOpenOrdersTask) return cancelCurrentSymbolOpenOrdersTask;
    if (singleOrderTask) {
      return { ok: false, status: 'single_order_running', message: '单击下单处理中' };
    }
    if (pendingLadderCancel) return pendingLadderCancel.promise;
    if (ladderTask) return queueLadderCancel(symbol, options);
    // Between two continuous rounds nothing is in flight, and the next round waits for this task.
    return runCancelTask(symbol, options);
  }

  /**
   * Basic first, then, for Option/Alt, the quantity conditional orders. The result keeps the Basic status, which
   * a paused ladder reads to release its makers; a conditional failure makes it not ok with its own message.
   */
  async function runCancelCurrentSymbolOrders(symbol, request) {
    const basic = await runCancelCurrentSymbolOpenOrders(symbol, request);
    if (!request.includeConditional || !['cleared', 'no_orders'].includes(basic.status)) return basic;
    let conditional;
    try {
      conditional = await runCancelCurrentSymbolConditionalOrders(symbol);
    } catch (error) {
      // The Basic result is already final, and a paused ladder needs it, so the conditional fault is reported
      // here instead of replacing it; the details stay in DevTools.
      err('Option 撤条件委托失败:', error);
      const reason = error?.name === 'AbortError' ? 'Binance 请求超时' : (error?.message || String(error));
      conditional = {
        ok: false,
        message: combineLocalizedText([
          localizedText('撤条件委托失败', 'Conditional cancellation failed'), localizeKnownUiStatus(reason),
        ], '：'),
      };
    }
    if (!conditional.ok) {
      setLadderStatus(conditional.message);
      return { ...basic, ok: false, message: conditional.message, conditional };
    }
    setLadderStatus(formatOptionCancelStatus({
      basicCleared: basic.status === 'cleared',
      cancelledCount: conditional.cancelledCount,
      keptCount: conditional.keptCount,
    }));
    return { ...basic, conditional };
  }

  async function runCancelTask(symbol, options) {
    clearCancelNoOrdersFeedback();
    cancelCurrentSymbolOpenOrdersBlocksLadderActions = false;
    invalidateUsdtRebalanceEligibility();
    const request = {
      ...options,
      includeConditional: options?.includeConditional === true,
      showNoOrdersFeedback: options?.showNoOrdersFeedback !== false,
    };
    const submissions = waitForLadderSubmissionsInFlight();
    const task = submissions
      ? submissions.then(() => runCancelCurrentSymbolOrders(symbol, request))
      : runCancelCurrentSymbolOrders(symbol, request);
    cancelCurrentSymbolOpenOrdersTask = task;
    scheduleRenderPanel();
    try {
      const result = await task;
      if (
        request.showNoOrdersFeedback
        && result?.status === 'no_orders'
        && result.ok
        && !result.conditional?.cancelledCount
      ) {
        showCancelNoOrdersFeedback();
      }
      return result;
    } finally {
      if (cancelCurrentSymbolOpenOrdersTask === task) {
        cancelCurrentSymbolOpenOrdersTask = null;
        cancelCurrentSymbolOpenOrdersBlocksLadderActions = false;
        // A paused ladder restarts the window itself when it ends.
        if (!ladderTask && !continuousLadderTask) restartUsdtRebalanceEligibilityFromCurrentAccountState();
      }
      scheduleRenderPanel();
    }
  }

  function clearCancelNoOrdersFeedback() {
    window.clearTimeout(cancelNoOrdersFeedbackTimer);
    cancelNoOrdersFeedbackTimer = 0;
    cancelNoOrdersFeedbackActive = false;
  }

  function showCancelNoOrdersFeedback() {
    clearCancelNoOrdersFeedback();
    cancelNoOrdersFeedbackActive = true;
    cancelNoOrdersFeedbackTimer = window.setTimeout(() => {
      cancelNoOrdersFeedbackTimer = 0;
      cancelNoOrdersFeedbackActive = false;
      scheduleRenderPanel();
    }, CANCEL_NO_ORDERS_FEEDBACK_MS);
    scheduleRenderPanel();
  }

  /**
   * Binance's reduce-only competition lets a more aggressive new close order expire older ones, and rejects
   * a new one that ranks below them, so a close ladder placed over orders that already reserve the position
   * ends up partly placed while older rows vanish under the replacement. When the complete same-direction
   * Basic list plus the new plan exceeds the authoritative position, only the excess is freed first, from
   * the rows farthest from the last trade price, as the exchange's own competition and capacity recovery
   * would choose; the nearest orders, the likeliest to fill, stay. Otherwise nothing is cancelled.
   */
  async function clearCloseOrdersOverPosition(
    plan, rows, progress, setExecutionStatus, abortSignal, onDispatch, confirmedCancelledOrders,
  ) {
    // The sum must cover every same-direction order: a row the rendered-row filter dropped (no readable
    // price, quantity or cancel control) would understate the reserved quantity, so the rendered rows of
    // this symbol must match the complete native list exactly.
    const root = getActiveOpenOrdersScope();
    const view = readNativeOpenOrderWindow(root, plan.symbol);
    if (!view?.complete || view.data.filter(item => item?.symbol === plan.symbol).length
      !== readCurrentSymbolOpenOrderRows(root, plan.symbol).length) {
      reportOpenOrderListShape(root, 'close-order sum');
      throw new Error('当前委托列表与原生数据不一致，已停止撤单');
    }
    // Rendered row keys come from cell text and can repeat for same-price orders; the order ID cannot.
    const seenIds = new Set();
    const candidates = new Map();
    let occupiedQty = '0';
    for (const row of rows) {
      const target = readNativeReplacementOrder(row.row, plan.symbol);
      const id = String(target.orderId);
      if (seenIds.has(id)) throw new Error('待撤挂单包含重复订单编号，已停止撤单');
      seenIds.add(id);
      if (!isPositiveDecimalString(target.remainingQty)) continue;
      // An order whose terminal frame already arrived reserves nothing, even while its row lingers.
      if (recentTerminalOrders.some((frame) => isOrderEndEvidence(frame, target, target))) continue;
      candidates.set(id, { key: id, price: row.price, target });
      occupiedQty = addDecimalStrings(occupiedQty, target.remainingQty);
    }
    if (!candidates.size) return { ok: true, status: 'fits' };
    const { positionQty } = await throwIfClosePositionCompleted(plan, abortSignal);
    throwIfAborted(abortSignal);
    assertLadderExecutionContext(plan);
    const reservedQty = addDecimalStrings(occupiedQty, plan.totalQty);
    if (compareDecimalStrings(reservedQty, positionQty) <= 0) return { ok: true, status: 'fits' };
    const requiredQty = subtractDecimalStrings(reservedQty, positionQty);
    const ranked = selectFarthestOpenOrders(
      [...candidates.values()],
      readOpenOrdersDistanceReferencePrice(),
      candidates.size,
    );
    const targets = [];
    let selectedQty = '0';
    for (const { target } of ranked) {
      targets.push(target);
      selectedQty = addDecimalStrings(selectedQty, target.remainingQty);
      if (compareDecimalStrings(selectedQty, requiredQty) >= 0) break;
    }
    const detail = localizedText(
      `已有同向平仓挂单占用可平数量，先撤销距当前价最远的 ${targets.length} 笔`,
      `Existing close orders reserve the position; cancelling the ${targets.length} farthest first`,
    );
    setExecutionStatus(combineLocalizedText([plan.spec.statusLabel, detail], '：'), detail);
    onDispatch();
    // A fill reduces the position and the reserved quantity alike, so the excess, not the selected rows'
    // total, is what the batch must confirm; a selected row that partly fills meanwhile still suffices.
    const cancellation = await cancelOpenOrderRowsForPlan(targets, plan, progress, setExecutionStatus, abortSignal, {
      strategy: 'close_orders_over_position',
      cancelTargetQty: compareDecimalStrings(selectedQty, requiredQty) >= 0 ? requiredQty : selectedQty,
      confirmedCancelledOrders,
    });
    throwIfAborted(abortSignal);
    return { ok: true, status: cancellation?.targetLeftList ? 'target_left_list' : 'rows_cleared' };
  }

  async function cancelCurrentSymbolOpenOrdersForPlan(
    plan,
    progress,
    setExecutionStatus,
    abortSignal = null,
    options = null,
  ) {
    throwIfAborted(abortSignal);
    const setPlanStepStatus = (message) => {
      const localizedMessage = localizeKnownUiStatus(message);
      setExecutionStatus(
        combineLocalizedText([plan.spec.statusLabel, localizedMessage], '：'),
        localizedMessage,
      );
    };
    const symbol = getCurrentSymbol();
    if (!isCurrentObservedSymbol(symbol) || symbol !== plan?.symbol) {
      const message = '撤销待替换挂单前交易对已变化';
      setPlanStepStatus(message);
      return { ok: false, status: 'symbol_changed', message };
    }

    const capacityRecovery = options?.strategy === 'farthest_for_capacity';
    const occupyingCloseOrders = options?.strategy === 'close_orders_over_position';
    const previousAccountOrdersTabIdentity = getAccountOrdersTabIdentity(findSelectedAccountOrdersTab());
    const previousOpenOrdersScrollTop = findOpenOrderRowsScrollContainer(
      getActiveOpenOrdersScope(),
    )?.scrollTop ?? null;
    let openOrdersScope = null;
    let previousOpenOrdersSubTabIdentity = null;
    let symbolFilterOriginalChecked = null;
    let restoreTemporaryUiState = true;
    let capacityDispatchEntered = false;
    let replacementDispatchEntered = false;
    let checkingConfirmedCancellationIdentities = false;

    try {
      setPlanStepStatus('查找当前委托');
      const tabReady = await activateOpenOrdersTab(abortSignal);
      throwIfAborted(abortSignal);
      if (!isCurrentObservedSymbol(symbol)) {
        const message = '打开当前委托时交易对已变化';
        setPlanStepStatus(message);
        return { ok: false, status: 'symbol_changed', message };
      }
      if (!tabReady) {
        const message = '未能打开当前委托';
        setPlanStepStatus(message);
        return { ok: false, status: 'tab_not_ready', message };
      }

      openOrdersScope = await waitForActiveOpenOrdersScope(abortSignal);
      throwIfAborted(abortSignal);
      if (!openOrdersScope) {
        const message = '未找到当前委托面板';
        setPlanStepStatus(message);
        return { ok: false, status: 'scope_not_found', message };
      }

      previousOpenOrdersSubTabIdentity = getOpenOrdersSubTabIdentity(
        findSelectedOpenOrdersSubTab(openOrdersScope),
      );
      const basicSubTabState = await activateOpenOrdersBasicSubTab(
        openOrdersScope,
        abortSignal,
      );
      throwIfAborted(abortSignal);
      if (!basicSubTabState.ready) {
        const message = '未找到当前委托基础单';
        setPlanStepStatus(message);
        return { ok: false, status: 'basic_tab_not_ready', message };
      }

      openOrdersScope = await waitForActiveOpenOrdersScope(abortSignal);
      throwIfAborted(abortSignal);
      if (!openOrdersScope) {
        const message = '未找到当前委托面板';
        setPlanStepStatus(message);
        return { ok: false, status: 'scope_not_found', message };
      }

      symbolFilterOriginalChecked = getCheckboxCheckedState(
        findHideOtherSymbolCheckbox(openOrdersScope),
      );
      const symbolFilter = await ensureOpenOrdersLimitedToCurrentSymbol(
        openOrdersScope,
        symbol,
        abortSignal,
      );
      throwIfAborted(abortSignal);
      if (!symbolFilter.ok) {
        const message = '未确认仅显示当前交易对挂单';
        setPlanStepStatus(message);
        return { ok: false, status: 'symbol_filter_not_confirmed', message };
      }

      openOrdersScope = await waitForActiveOpenOrdersScope(abortSignal);
      throwIfAborted(abortSignal);
      if (!openOrdersScope) {
        const message = '未找到当前委托面板';
        setPlanStepStatus(message);
        return { ok: false, status: 'scope_not_found', message };
      }

      let rows = capacityRecovery || occupyingCloseOrders
        ? await loadAllCurrentSymbolOpenOrderRows(
          symbol,
          plan,
          abortSignal,
          (count, total) => setPlanStepStatus(capacityRecovery
            ? localizedText(`上限恢复：委托 ${count}/${total}`, `Releasing capacity: orders ${count}/${total}`)
            : localizedText(`核对已有平仓挂单：委托 ${count}/${total}`, `Checking existing close orders: ${count}/${total}`)),
        )
        : await waitForCurrentSymbolOpenOrderRows(
          openOrdersScope,
          symbol,
          plan,
          abortSignal,
        );
      throwIfAborted(abortSignal);
      if (options?.confirmedCancelledOrders) {
        // An invalid native identity cannot enter capacity recovery's retry loop,
        // including a conflicting React alternate rejected before the ledger lookup.
        checkingConfirmedCancellationIdentities = true;
        rows = rows.filter(row => {
          const identity = readNativeOrderIdentity(row.row, plan.symbol);
          const cancelled = options.confirmedCancelledOrders.get(String(identity.orderId));
          if (!cancelled) return true;
          if (!sameNativeOrder(cancelled, identity)) {
            const error = new Error('已撤订单身份发生冲突，已停止重新挂单');
            error.name = 'CancelledOrderIdentityError';
            throw error;
          }
          return false;
        });
        checkingConfirmedCancellationIdentities = false;
      }
      if (occupyingCloseOrders) {
        return await clearCloseOrdersOverPosition(plan, rows, progress, setExecutionStatus, abortSignal, () => {
          replacementDispatchEntered = true;
        }, options.confirmedCancelledOrders);
      }
      if (!rows.length) {
        const directionLabel = getPlanDirectionLabel(plan);
        const message = `未找到${directionLabel || ''}方向的可撤基础单`;
        setPlanStepStatus(message);
        return { ok: false, status: 'rows_not_found', message };
      }

      if (capacityRecovery) {
        const referencePrice = readOpenOrdersDistanceReferencePrice();
        const targets = selectFarthestOpenOrders(
          rows,
          referencePrice,
          MAX_OPEN_ORDERS_RECOVERY_CANCEL_COUNT,
        );
        const preparingDetail = localizedText(
          `达到挂单上限，准备撤销距当前价最远的 ${targets.length} 笔同向挂单`,
          `Order limit reached; cancelling the ${targets.length} farthest same-direction orders`,
        );
        setExecutionStatus(
          combineLocalizedText([plan.spec.statusLabel, preparingDetail], '：'),
          preparingDetail,
        );
        capacityDispatchEntered = true;
        const result = await cancelFarthestOpenOrderRowsForPlan(
          plan,
          targets,
          progress,
          setExecutionStatus,
          abortSignal,
          options.unresolvedCapacityOrders,
        );
        throwIfAborted(abortSignal);
        const completedDetail = result.unconfirmedCount > 0
          ? localizedText(
            `已释放 ${result.releasedCount} 个挂单名额 · ${result.unconfirmedCount} 笔未确认，继续本轮`,
            `Freed ${result.releasedCount} order slots · ${result.unconfirmedCount} unconfirmed; continuing this round`,
          )
          : localizedText(
            `已释放 ${result.releasedCount} 个挂单名额，继续本轮`,
            `Freed ${result.releasedCount} order slots; continuing this round`,
          );
        setExecutionStatus(
          combineLocalizedText([plan.spec.statusLabel, completedDetail], '：'),
          completedDetail,
        );
        return { ok: true, status: 'capacity_released', ...result };
      }

      const rowsToCancel = selectOpenOrderRowsToCancelForPlan(plan, rows);
      if (!rowsToCancel.length) {
        const message = '同向可撤挂单总量不足本轮目标，未撤销已有挂单';
        setPlanStepStatus(message);
        return { ok: false, status: 'rows_not_selected', message };
      }

      setPlanStepStatus(`撤销 ${rowsToCancel.length} 笔同向挂单`);
      replacementDispatchEntered = true;
      const cancellation = await cancelOpenOrderRowsForPlan(
        rowsToCancel,
        plan,
        progress,
        setExecutionStatus,
        abortSignal,
        options,
      );
      throwIfAborted(abortSignal);
      if (cancellation?.targetLeftList) {
        setPlanStepStatus('待替换挂单已成交或消失，重新核对持仓');
        return { ok: true, status: 'target_left_list' };
      }
      setPlanStepStatus(progress.cancelledOrders > 0 ? '原挂单已撤，继续阶梯挂单' : '可开数量已足够，未撤单，继续阶梯挂单');
      return { ok: true, status: 'rows_cleared' };
    } catch (e) {
      if (isLadderStoppedError(e) || isClosePositionCompletedError(e)) throw e;
      if (e?.name === 'DialogNotClosedError') restoreTemporaryUiState = false;
      const message = e?.message || '待替换挂单撤销失败，已停止重新挂单';
      setPlanStepStatus(message);
      let status = capacityDispatchEntered || (capacityRecovery && checkingConfirmedCancellationIdentities)
        ? 'capacity_terminal' : 'row_cancel_failed';
      if (e?.name === 'DialogNotClosedError') status = 'dialog_not_closed';
      // Scope checks raise these only before a click or after the previous click was confirmed,
      // so no cancellation outcome is unknown; the session can continue with the new settings.
      if (['precision_changed', 'options_changed'].includes(e?.continuousRecoveryKind)) {
        return { ok: false, status: 'settings_changed', message, settingsChange: e };
      }
      return { ok: false, status, message };
    } finally {
      if ((capacityDispatchEntered || replacementDispatchEntered) && (getActiveTradeMode() !== plan.spec.mode
        || !hasNativeCancelScope(symbol) || getVisibleDialogs().length)) {
        restoreTemporaryUiState = false;
      }
      if (restoreTemporaryUiState && isCurrentObservedSymbol(symbol)) {
        openOrdersScope = await waitForActiveOpenOrdersScope();
        if (symbolFilterOriginalChecked === false) {
          const restored = openOrdersScope
            ? await restoreOpenOrdersSymbolFilter(openOrdersScope, symbolFilterOriginalChecked, symbol)
            : false;
          if (!restored) setPlanStepStatus('未能恢复隐藏其他合约状态');
        }
        if (previousOpenOrdersSubTabIdentity) {
          await restoreOpenOrdersSubTab(previousOpenOrdersSubTabIdentity, symbol);
        }
        if (previousOpenOrdersScrollTop !== null) {
          // Restored filters and tabs commit before rows mount. The restored list
          // can include other symbols or Conditional orders, so it has no current-symbol filter requirement.
          const restoredRows = await waitForAccountOrdersState(() => {
            if (!isCurrentObservedSymbol(symbol)) return null;
            const root = getActiveOpenOrdersScope();
            if (!root) return null;
            if (previousOpenOrdersSubTabIdentity && getOpenOrdersSubTabIdentity(
              findSelectedOpenOrdersSubTab(root),
            ) !== previousOpenOrdersSubTabIdentity) return null;
            if (symbolFilterOriginalChecked !== null && getCheckboxCheckedState(
              findHideOtherSymbolCheckbox(root),
            ) !== symbolFilterOriginalChecked) return null;
            const hasRows = readOpenOrderRowElements(root).length > 0;
            const empty = !hasRows
              && !findCurrentSymbolCancelAllButton(root)
              && hasBinanceCurrentSymbolOpenOrdersEmptyText(readOpenOrdersScopeText(root));
            if (!hasRows && !empty) return null;
            return { root, scrollContainer: findOpenOrderRowsScrollContainer(root) };
          }, 2200);
          const scrollContainer = restoredRows?.scrollContainer;
          if (isCurrentObservedSymbol(symbol)
            && restoredRows?.root === getActiveOpenOrdersScope()
            && scrollContainer?.isConnected
            && restoredRows.root.contains(scrollContainer)) {
            scrollContainer.scrollTop = Math.min(
              previousOpenOrdersScrollTop,
              scrollContainer.scrollHeight,
            );
          }
        }
        if (isCurrentObservedSymbol(symbol)) {
          await restoreAccountOrdersTab(previousAccountOrdersTabIdentity, symbol);
        }
      }
    }
  }

  function formatLadderPlanDetail(plan) {
    const zhLevelText = plan.levels === plan.requestedLevels
      ? `${plan.levels}档`
      : `${plan.levels}/${plan.requestedLevels}档`;
    const enLevelText = plan.levels === plan.requestedLevels
      ? `${plan.levels} orders`
      : `${plan.levels}/${plan.requestedLevels} orders`;
    return localizedText(
      `${plan.percent}% / ${zhLevelText} / 幅${plan.ladderStep}`,
      `${plan.percent}% / ${enLevelText} / gap ${plan.ladderStep}`,
    );
  }

  function formatLadderPlanStatus(plan) {
    return combineLocalizedText([
      localizedActionStatus(plan.spec.statusLabel, '计划', ' plan'),
      formatLadderPlanDetail(plan),
    ], '：');
  }

  function isReplaceableCloseLadderOpenOrdersFailure(plan, error) {
    if (plan?.spec?.mode !== 'CLOSE') return false;
    if (error?.ladderFailureKind === 'reduce_only_conflict' && error.safeNoSubmit === true) return true;
    return isReduceOnlyOpenOrdersConflictFeedback(error?.message || '');
  }

  function isReplaceableOpenLadderOpenOrdersFailure(plan, error) {
    if (plan?.spec?.mode !== 'OPEN') return false;
    return isOpenLadderOpenOrdersCapacityFeedback(error?.message || '');
  }

  function getOpenLadderMinimumQtyReplacementPlan(error) {
    const plan = error?.openOrdersReplacementPlan;
    if (
      plan?.spec?.mode === 'OPEN' &&
      plan.symbol &&
      plan.precision &&
      plan.optionContext &&
      plan.optionContext.percent != null &&
      Number.isInteger(plan.optionContext.levels) &&
      Number.isInteger(plan.optionContext.ladderStep) &&
      plan.totalQty &&
      isPositiveDecimalString(plan.totalQty)
    ) {
      return plan;
    }
    return null;
  }

  function getReplaceableLadderOpenOrdersPlan(plan, error) {
    if (isReplaceableCloseLadderOpenOrdersFailure(plan, error)) return plan;
    if (isReplaceableOpenLadderOpenOrdersFailure(plan, error)) return plan;
    return getOpenLadderMinimumQtyReplacementPlan(error);
  }

  function formatOpenOrdersReplacementDetail(plan) {
    if (plan?.spec?.mode === 'OPEN') {
      return localizedText(
        '同向开仓挂单可能占用可开数量，准备撤销后重新挂单',
        'Same-direction open orders may consume available quantity; cancelling before replacement',
      );
    }
    return localizedText(
      '同向平仓挂单占用可平数量，准备撤销后重新挂单',
      'Same-direction close orders consume available quantity; cancelling before replacement',
    );
  }

  function formatOpenOrdersReplacementStatus(plan) {
    return combineLocalizedText([
      plan.spec.statusLabel,
      formatOpenOrdersReplacementDetail(plan),
    ], '：');
  }

  function createLadderExpectedContext(plan) {
    return {
      symbol: plan.symbol,
      mode: plan.spec.mode,
      precision: plan.precision,
    };
  }

  async function runContinuousCloseLadderPlan(actionType, progress, setExecutionStatus, abortSignal, options) {
    let expectedContext = null;
    const result = await runCloseLadderWithPositionRecovery({
      signal: abortSignal,
      assertContext: assertLadderExecutionContext,
      buildPlan: async (positionQty) => {
        const context = expectedContext === null
          ? null
          : { ...expectedContext, closePositionQty: positionQty };
        const plan = await buildLadderPlan(actionType, context, abortSignal);
        if (expectedContext === null) {
          expectedContext = { ...createLadderExpectedContext(plan), optionContext: plan.optionContext };
        }
        return plan;
      },
      executePlan: (plan, { recovering }) => {
        // Cancellation preflight must preserve partial progress until a new plan actually executes.
        setLadderPlannedOrders(progress, plan.orders.length);
        setExecutionStatus(formatLadderPlanStatus(plan), formatLadderPlanDetail(plan));
        return executeLadderPlan(plan, progress, setExecutionStatus, abortSignal, {
          ...options,
          allowMaxOpenOrdersRecovery: options.allowMaxOpenOrdersRecovery && !recovering,
        });
      },
      readPositionQty: async (plan) => (await throwIfClosePositionCompleted(plan, abortSignal)).positionQty,
      replaceOrders: (plan) => cancelCurrentSymbolOpenOrdersForPlan(
        plan, progress, setExecutionStatus, abortSignal, {
          strategy: 'confirmed_reduce_only_conflict',
          confirmedCancelledOrders: options.confirmedCancelledOrders,
        },
      ),
      waitForRecovery: async (plan) => {
        let ordersCleared = false;
        const runPendingCancel = async () => {
          if (!pendingLadderCancel) return;
          if (await pauseLadderForPendingCancel(progress, abortSignal)) ordersCleared = true;
        };
        await runPendingCancel();
        let nextPositionCheckAt = Date.now() + CONTINUOUS_LADDER_RECOVERY_COOLDOWN_MS;
        await waitForContinuousLadderNextRound({
          signal: abortSignal,
          delay,
          cooldownMs: CONTINUOUS_LADDER_RECOVERY_COOLDOWN_MS,
          readReadiness: async () => {
            await runPendingCancel();
            assertLadderExecutionContext(plan);
            const button = plan.spec.buttonGetter();
            const ready = isCloseSnapshotReady(plan.symbol)
              && button && button.isConnected && isVisibleElement(button) && !isSubmitButtonBusy(button);
            // A completed close can disable the button permanently; recheck the
            // position while waiting rather than waiting for an impossible ready state.
            if (!ready && Date.now() >= nextPositionCheckAt) {
              await throwIfClosePositionCompleted(plan, abortSignal);
              nextPositionCheckAt = Date.now() + CONTINUOUS_LADDER_RECOVERY_COOLDOWN_MS;
              assertLadderExecutionContext(plan);
            }
            return { status: ready ? 'ready' : 'waiting' };
          },
          onWaitStateChange: ({ phase }) => {
            const detail = phase === 'waiting_ready'
              ? localizedText('只减仓冲突，等待按钮恢复后复核', 'Reduce-only conflict; waiting for the button before rechecking')
              : localizedText('只减仓冲突，3s 后复核仓位', 'Reduce-only conflict; rechecking position in 3s');
            setExecutionStatus(combineLocalizedText([plan.spec.statusLabel, detail], ' · '), detail);
          },
        });
        return { ordersCleared };
      },
      onPositionIncreased: (from, to) => {
        err(`${actionType} 只减仓恢复期间持仓增加 ${from} → ${to}，按新数量继续`);
      },
    });
    if (result.status === 'position_closed') throw createClosePositionCompletedError();
    return result;
  }

  async function runLadderPlanWithOpenOrderReplacement(
    actionType,
    progress,
    setExecutionStatus,
    abortSignal = null,
    options = null,
  ) {
    // Continuous rounds capture their context and build the first plan in one synchronous run, so only
    // a single ladder, whose plan waits for the account-lock grant, needs the clicked context here.
    if (options?.allowReduceOnlyRecovery === true && getLadderActionSpec(actionType)?.mode === 'CLOSE') {
      return runContinuousCloseLadderPlan(actionType, progress, setExecutionStatus, abortSignal, options);
    }
    if (options?.startContext?.stage !== 'start') throw new Error('Single ladder requires its clicked context');
    let expectedContext = options.startContext;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      throwIfAborted(abortSignal);
      let plan = null;
      try {
        plan = await buildLadderPlan(actionType, expectedContext, abortSignal);
        if (attempt === 0) {
          plan = await clearCloseOrdersBeforeLadder(
            actionType, plan, expectedContext, progress, setExecutionStatus, abortSignal,
            options.confirmedCancelledOrders,
          );
        }
        setLadderPlannedOrders(progress, plan.orders.length);
        throwIfAborted(abortSignal);
        setExecutionStatus(formatLadderPlanStatus(plan), formatLadderPlanDetail(plan));
        // One click frees order capacity at most once, as one continuous round does: the reduce-only
        // replacement attempt that follows a rejected first attempt cannot recover capacity again.
        const execution = await executeLadderPlan(
          plan,
          progress,
          setExecutionStatus,
          abortSignal,
          { ...options, allowMaxOpenOrdersRecovery: options.allowMaxOpenOrdersRecovery && attempt === 0 },
        );
        return { plan, ...execution };
      } catch (e) {
        const replacementPlan = getReplaceableLadderOpenOrdersPlan(plan, e);
        if (attempt > 0 || !replacementPlan) throw e;
        assertLadderExecutionContext(replacementPlan);
        setExecutionStatus(
          formatOpenOrdersReplacementStatus(replacementPlan),
          formatOpenOrdersReplacementDetail(replacementPlan),
        );
        expectedContext = createLadderExpectedContext(replacementPlan);
        const result = await cancelCurrentSymbolOpenOrdersForPlan(
          replacementPlan,
          progress,
          setExecutionStatus,
          abortSignal,
        );
        throwIfAborted(abortSignal);
        if (!result?.ok) await throwOpenOrdersReplacementFailure(replacementPlan, result, abortSignal);
      }
    }
    throw new Error('阶梯重挂流程异常');
  }

  async function throwOpenOrdersReplacementFailure(plan, result, abortSignal) {
    if (
      plan.spec.mode === 'CLOSE'
      && !['symbol_changed', 'dialog_not_closed'].includes(result.status)
    ) {
      try {
        await throwIfClosePositionCompleted(plan, abortSignal);
      } catch (positionError) {
        if (isClosePositionCompletedError(positionError) || isLadderStoppedError(positionError)) throw positionError;
        err('替换挂单失败后确认当前方向持仓失败:', positionError);
      }
    }
    const message = result.message || '原挂单未完成替换';
    if (['symbol_changed', 'dialog_not_closed'].includes(result.status)) {
      throw new Error(message);
    }
    throw createContinuousRoundRecoveryError(
      'open_orders_not_ready',
      message,
    );
  }

  /**
   * A single close ladder first clears same-direction close orders that, with the new plan, would exceed
   * the position. The rebuilt plan keeps the clicked settings and is capped by the position read after
   * the cancellations, which a fill in between may have reduced. An unreadable order count still checks.
   */
  async function clearCloseOrdersBeforeLadder(
    actionType, plan, startContext, progress, setExecutionStatus, abortSignal, confirmedCancelledOrders,
  ) {
    if (plan.spec.mode !== 'CLOSE' || getOpenOrdersTabCount() === 0) return plan;
    // Rows this check cancelled, or whose orders ended under it, can linger in the native list; the click's
    // ledger excludes them from every later pass and from capacity recovery instead of counting or clicking them again.
    let changed = false;
    for (let pass = 0; ; pass += 1) {
      if (pass === CLOSE_ORDERS_PREFLIGHT_MAX_PASSES) throw new Error('已有同向平仓挂单持续变化，已停止');
      const result = await cancelCurrentSymbolOpenOrdersForPlan(
        plan,
        progress,
        setExecutionStatus,
        abortSignal,
        { strategy: 'close_orders_over_position', confirmedCancelledOrders },
      );
      throwIfAborted(abortSignal);
      if (!result?.ok) await throwOpenOrdersReplacementFailure(plan, result, abortSignal);
      if (result.status === 'target_left_list') {
        changed = true;
        continue;
      }
      if (result.status === 'fits' && !changed) return plan;
      break;
    }
    const { positionQty } = await throwIfClosePositionCompleted(plan, abortSignal);
    throwIfAborted(abortSignal);
    return buildLadderPlan(actionType, {
      ...startContext,
      optionContext: plan.optionContext,
      closePositionQty: positionQty,
    }, abortSignal);
  }

  function readQtyByDataTestId(testId) {
    const el = document.querySelector(`[data-testid="${testId}"]`);
    if (!el) return null;
    const txt = (el.textContent || '').replace(/,/g, '');
    const m = txt.match(/(\d+(?:\.\d+)?)/);
    if (!m) return null;
    return parseNumber(m[1]);
  }

  /**
   * Binance's own test ids are the only quantity source: a missing one leaves that side unknown, which
   * every consumer treats as pending. Both missing for long is reported by syncTradeQuantityContract.
   * max-sell-amount: closeable long / openable short; max-buy-amount: closeable short / openable long.
   */
  function readCloseableQty() {
    return {
      longQty: readQtyByDataTestId('max-sell-amount'),
      shortQty: readQtyByDataTestId('max-buy-amount'),
    };
  }

  function readOpenableQty() {
    return {
      longQty: readQtyByDataTestId('max-buy-amount'),
      shortQty: readQtyByDataTestId('max-sell-amount'),
    };
  }

  function isConfirmedZeroOpenBalance(qty) {
    const available = readTradeAvailableBalance(getTradeMutationRoot(), { panelId: PANEL_ID, isVisibleElement });
    const normalizedQty = normalizeDecimalString(String(qty ?? ''));
    const normalizedBalance = normalizeDecimalString(available?.amount ?? '');
    return (
      normalizedQty !== null
      && normalizedBalance !== null
      && compareDecimalStrings(normalizedQty, '0') === 0
      && compareDecimalStrings(normalizedBalance, '0') === 0
    );
  }

  function loadCloseSide(symbol = getCurrentSymbol()) {
    return loadSymbolSide(localStorage, LOCAL_CLOSE_SIDE_KEY, symbol, DEFAULT_CLOSE_SIDE);
  }

  function saveCloseSide(value, symbol = getCurrentSymbol()) {
    saveSymbolSide(localStorage, LOCAL_CLOSE_SIDE_KEY, symbol, value);
  }

  function updateCloseSide(value) {
    saveCloseSide(value);
    scheduleRenderPanel();
  }

  function loadOpenSide(symbol = getCurrentSymbol()) {
    return loadSymbolSide(localStorage, LOCAL_OPEN_SIDE_KEY, symbol, DEFAULT_OPEN_SIDE);
  }

  function saveOpenSide(value, symbol = getCurrentSymbol()) {
    saveSymbolSide(localStorage, LOCAL_OPEN_SIDE_KEY, symbol, value);
  }

  function updateOpenSide(value) {
    saveOpenSide(value);
    scheduleRenderPanel();
  }

  // ── 平仓状态三层架构 ──
  // 第一层 rawCloseContext：readCloseContext() 直接从 DOM 读取的原始值
  // 第二层 displayCloseState：resolveDisplayCloseState() 只接受已就绪的平仓快照
  // 第三层 lastConfirmedCloseState：仅在 CLOSE 模式下提交的稳定缓存
  // UI 渲染消费第二层；执行路径只接受第一层两侧都已确认的实时值。

  function readCloseContext(expectedSymbol = getCurrentSymbol()) {
    const pending = {
      symbol: expectedSymbol,
      closeLongBtn: null,
      closeShortBtn: null,
      longQty: null,
      shortQty: null,
      knowsLong: false,
      knowsShort: false,
      hasLong: false,
      hasShort: false,
    };
    if (!isCurrentObservedSymbol(expectedSymbol)) return pending;
    const closeLongBtn = findCloseLongButton();
    const closeShortBtn = findCloseShortButton();
    const { longQty, shortQty } = readCloseableQty();
    if (!isCurrentObservedSymbol(expectedSymbol)) return pending;
    const knowsLong = longQty != null;
    const knowsShort = shortQty != null;
    const hasLong = longQty > 0;
    const hasShort = shortQty > 0;
    return {
      symbol: expectedSymbol,
      closeLongBtn,
      closeShortBtn,
      longQty,
      shortQty,
      knowsLong,
      knowsShort,
      hasLong,
      hasShort,
    };
  }

  function getActiveCloseGuard(symbol = getCurrentSymbol()) {
    return closeGuard
      && closeGuard.symbol === symbol
      && Date.now() < closeGuard.expiresAt
      ? closeGuard
      : null;
  }

  function isCloseSnapshotReady(symbol = getCurrentSymbol()) {
    const guard = getActiveCloseGuard(symbol);
    return !guard || guard.snapshotReady;
  }

  function resolveDisplayCloseState(rawCloseContext, symbol) {
    const cache = symbol && lastConfirmedCloseState?.symbol === symbol ? lastConfirmedCloseState : null;
    const guard = getActiveCloseGuard(symbol);
    const transitionPending = Boolean(guard && !guard.snapshotReady);
    const {
      longQty,
      shortQty,
      isUsingCache,
      shouldCommit,
    } = resolveCloseDisplayQuantities({
      rawLongQty: rawCloseContext.longQty,
      rawShortQty: rawCloseContext.shortQty,
      cachedLongQty: cache?.longQty ?? null,
      cachedShortQty: cache?.shortQty ?? null,
      transitionPending,
    });
    const isPending = transitionPending
      || (!rawCloseContext.knowsLong && !rawCloseContext.knowsShort);

    const knowsLong = longQty != null;
    const knowsShort = shortQty != null;
    const hasLong = longQty > 0;
    const hasShort = shortQty > 0;

    // 第三层：提交稳定缓存——仅在 CLOSE 模式下写入，避免 OPEN 模式瞬态 0/0 污染
    if (symbol && rawCloseContext.symbol === symbol && isCurrentObservedSymbol(symbol)
      && getActiveTradeMode() === 'CLOSE'
      && shouldCommit) {
      const closeMode = hasLong && hasShort ? 'dual'
        : hasLong ? 'single_long' : hasShort ? 'single_short' : 'unknown';
      lastConfirmedCloseState = {
        symbol,
        longQty,
        shortQty,
        closeMode,
        longDisabled: !hasLong,
        shortDisabled: !hasShort,
      };
    }

    const result = {
      ...rawCloseContext,
      symbol,
      longQty,
      shortQty,
      knowsLong,
      knowsShort,
      hasLong,
      hasShort,
      isUsingCache,
      isPending,
    };
    lastDisplayCloseState = result;
    return result;
  }

  function getCachedCloseState(symbol) {
    return symbol && lastConfirmedCloseState?.symbol === symbol ? lastConfirmedCloseState : null;
  }

  function findAccountPositionTab() {
    return findAccountPositionTabDom(document, { isVisibleElement });
  }

  function readAccountPositionCount() {
    const tab = findAccountPositionTab();
    return tab ? parseAccountPositionTabCount(tab.textContent) : null;
  }

  function readCurrentLeverageFromDom() {
    const leverageButton = findCurrentLeverageButtonFromScopes(getTradeSearchScopes(), {
      panelId: PANEL_ID,
      isVisibleElement,
    });
    return parseLeverageButtonText(leverageButton?.textContent);
  }

  async function waitForBncHeaders(symbol) {
    if (cachedBncHeaders) return true;
    await Promise.race([
      bncHeadersReady,
      delay(BNC_HEADERS_READY_TIMEOUT_MS),
    ]);
    return Boolean(cachedBncHeaders && isCurrentObservedSymbol(symbol));
  }

  async function fetchCurrentPositionsPayload({ timeoutMs }) {
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new Error('Position read needs a timeout');
    if (!cachedBncHeaders) throw new Error('币安请求头尚未就绪');
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(`${window.location.origin}${BINANCE_USER_POSITION_BAPI_PATH}`, {
        method: 'POST',
        headers: getBncHeaders(),
        body: JSON.stringify({}),
        credentials: 'include',
        signal: controller.signal,
      });
      if (!resp.ok) {
        const error = new Error(`持仓接口异常：HTTP ${resp.status}`);
        error.httpStatus = resp.status;
        error.retryAfter = resp.headers.get('retry-after');
        throw error;
      }
      return await resp.json();
    } finally {
      window.clearTimeout(timer);
    }
  }

  async function fetchUsdtRebalanceBapi(path, options) {
    if (!Number.isFinite(options.timeoutMs) || options.timeoutMs <= 0) throw new Error(`${path} needs a timeout`);
    if (!cachedBncHeaders) throw new Error('币安请求头尚未就绪');
    const externalSignal = options.signal || null;
    throwIfAborted(externalSignal);
    const method = options.method || 'GET';
    const controller = new AbortController();
    const handleExternalAbort = () => controller.abort(externalSignal.reason);
    externalSignal?.addEventListener('abort', handleExternalAbort, { once: true });
    const timer = window.setTimeout(() => controller.abort(), options.timeoutMs);
    try {
      const request = {
        method,
        headers: getBncHeaders(),
        credentials: 'include',
        signal: controller.signal,
      };
      if (Object.hasOwn(options, 'body')) request.body = JSON.stringify(options.body);
      scriptAccountRequests.add(request);
      const response = await fetch(`${window.location.origin}${path}`, request);
      if (response.status === 401) {
        const error = new Error('Binance 登录态已失效');
        error.httpStatus = 401;
        error.retryAfter = response.headers.get('retry-after');
        throw error;
      }
      if (!response.ok) {
        const error = new Error(`${options.label || 'Binance 接口'}异常：HTTP ${response.status}`);
        error.httpStatus = response.status;
        error.retryAfter = response.headers.get('retry-after');
        throw error;
      }
      return await response.json();
    } finally {
      window.clearTimeout(timer);
      externalSignal?.removeEventListener('abort', handleExternalAbort);
    }
  }

  async function readCurrentUsdtRebalanceBalances() {
    // Without Binance's own `lang` header the wallet API silently omits Futures and other derivative accounts.
    if (!cachedBncHeaders?.lang) throw new Error('币安请求头缺少 lang，钱包余额不会返回 U本位合约账户');
    const [walletPayload, futuresPayload] = await Promise.all([
      fetchUsdtRebalanceBapi(BINANCE_WALLET_BALANCE_BAPI_PATH, {
        label: '钱包余额接口', timeoutMs: USDT_REBALANCE_REQUEST_TIMEOUT_MS,
      }),
      fetchUsdtRebalanceBapi(BINANCE_FUTURES_MAX_WITHDRAW_BAPI_PATH, {
        method: 'POST',
        body: { assetName: 'USDT' },
        label: 'U本位可划转余额接口',
        timeoutMs: USDT_REBALANCE_REQUEST_TIMEOUT_MS,
      }),
    ]);
    return withFuturesTransferableBalance(
      parseUsdtWalletBalances(walletPayload),
      futuresPayload,
    );
  }

  function assertUsdtRebalanceLocalState({ allowHidden = false, epoch = null, automatic = false } = {}) {
    if (!isFuturesTradingPage() || (!allowHidden && document.hidden)) {
      throw new Error('Current futures page is not eligible for account transfers');
    }
    const route = new URL(window.location.href);
    if (automatic && route.search !== '') {
      throw new Error('Automatic transfers require an ordinary USD-M Futures account');
    }
    if (epoch !== null && epoch !== usdtRebalanceEligibilityEpoch) {
      throw new Error('Account eligibility changed before transfer');
    }
    if (readAccountPositionCount() !== 0 || getOpenOrdersTabCount() !== 0) {
      throw new Error('全账户持仓和当前委托必须为零');
    }
  }

  /**
   * Checked only before a rebalance takes the exclusive lock. While it holds that lock no script trade can
   * hold the shared one, so a task flag then is a refused click still showing its feedback.
   */
  function assertNoScriptTradingTask() {
    if (ladderTask || continuousLadderTask || singleOrderTask || cancelCurrentSymbolOpenOrdersTask) {
      throw new Error('A trading task is still running');
    }
  }

  async function readUsdtRebalanceAccountKey() {
    const payload = await fetchUsdtRebalanceBapi('/bapi/accounts/v1/private/account/user/base-detail', {
      method: 'POST', body: {}, label: 'Account identity', timeoutMs: USDT_REBALANCE_REQUEST_TIMEOUT_MS,
    });
    if (payload?.code !== '000000' || typeof payload.data?.userId !== 'string'
      || payload.data.userId.length === 0
      || payload.data.isPortfolioMarginRetailUser !== false
      || payload.data.isExistFutureAccount !== true) {
      throw new Error('Unsupported or unverified account identity');
    }
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload.data.userId));
    return AUTOMATIC_USDT_REBALANCE_EPISODE_PREFIX
      + Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  function readUsdtRebalanceEpisode(key) {
    return readAutomaticRebalanceEpisode(localStorage.getItem(key));
  }

  function writeUsdtRebalanceEpisode(key, status, outcome) {
    const serialized = JSON.stringify({ version: 1, status, outcome });
    localStorage.setItem(key, serialized);
    if (localStorage.getItem(key) !== serialized) throw new Error('Automatic transfer state could not be persisted');
    return serialized;
  }

  async function readAuthoritativeUsdtRebalanceFlatState() {
    const [positions, basic, conditional] = await Promise.all([
      fetchCurrentPositionsPayload({ timeoutMs: USDT_REBALANCE_REQUEST_TIMEOUT_MS }),
      fetchUsdtRebalanceBapi('/bapi/futures/v1/private/future/order/open-orders', {
        method: 'POST', body: {}, label: 'All basic orders', timeoutMs: USDT_REBALANCE_REQUEST_TIMEOUT_MS,
      }),
      fetchUsdtRebalanceBapi('/bapi/futures/v1/private/future/order/open-algo-order', {
        method: 'POST', body: { algoType: 'CONDITIONAL' }, label: 'All conditional orders',
        timeoutMs: USDT_REBALANCE_REQUEST_TIMEOUT_MS,
      }),
    ]);
    const basicCount = assertCompleteOpenOrders(basic);
    const conditionalCount = assertCompleteOpenOrders(conditional);
    return resolveAllFuturesPositionStatus(positions).status === 'flat'
      && basicCount === 0 && conditionalCount === 0;
  }

  async function assertUsdtRebalanceTradingState(options = {}) {
    assertUsdtRebalanceLocalState(options);
    if (!await readAuthoritativeUsdtRebalanceFlatState()) {
      throw new Error('全账户仍有持仓或当前委托');
    }
    assertUsdtRebalanceLocalState(options);
  }

  async function observeAutomaticUsdtRebalanceActivity() {
    return withAccountOperationLock('shared', async () => {
      const key = await readUsdtRebalanceAccountKey();
      const previous = readUsdtRebalanceEpisode(key);
      if (previous.status !== 'consumed') return;
      // The snapshot follows the consumed read inside this lock, so nonflat means activity after the
      // episode ended. It stays valid when the account flattens meanwhile: a pending qualification reads
      // the record under the exclusive lock after this write and performs exactly one allocation.
      const flat = await readAuthoritativeUsdtRebalanceFlatState();
      if (await readUsdtRebalanceAccountKey() !== key) throw new Error('Account identity changed');
      if (!isFuturesTradingPage()) return;
      const next = observeAutomaticRebalanceActivity(previous, flat);
      if (next.status !== previous.status) writeUsdtRebalanceEpisode(key, next.status);
    }, { wait: true });
  }

  /**
   * Activity observation only turns a consumed episode active. When every stored
   * record is active, observing would request account identity on each counter
   * change during trading and return unchanged. Consumed, completed and
   * unrecognized records keep the validated observation path.
   */
  function hasRearmableAutomaticUsdtRebalanceEpisode() {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key.startsWith(AUTOMATIC_USDT_REBALANCE_EPISODE_PREFIX)) continue;
      if (localStorage.getItem(key) !== UNREARMABLE_AUTOMATIC_USDT_REBALANCE_EPISODE) return true;
    }
    return false;
  }

  function queueAutomaticUsdtRebalanceActivityObservation() {
    if (!cachedBncHeaders || !hasRearmableAutomaticUsdtRebalanceEpisode()) return;
    if (automaticUsdtRebalanceObservationTask) {
      // The running observation may have taken its snapshot before this activity began.
      automaticUsdtRebalanceObservationRequested = true;
      return;
    }
    automaticUsdtRebalanceObservationTask = observeAutomaticUsdtRebalanceActivity()
      .catch((error) => {
        // Background rearming must not replace the outcome of the user's trading task.
        log('Automatic USDT activity observation failed', error.name, error.message.slice(0, 240));
      })
      .finally(() => {
        automaticUsdtRebalanceObservationTask = null;
        if (automaticUsdtRebalanceObservationRequested) {
          automaticUsdtRebalanceObservationRequested = false;
          observeRestingUsdtRebalanceActivity();
          // The follow-up observation's own completion performs the window check below.
          if (automaticUsdtRebalanceObservationTask) return;
        }
        // A pending or running qualification reads the episode under the exclusive lock, after this
        // shared observation released it; restarting would only cancel that check and re-arm the window.
        if (usdtRebalanceEligibilityTimer === 0 && !usdtRebalanceEligibilityTask
          && !usdtRebalanceTask && !ladderTask && !continuousLadderTask
          && !singleOrderTask && !cancelCurrentSymbolOpenOrdersTask
          && readAccountPositionCount() === 0 && getOpenOrdersTabCount() === 0) {
          restartUsdtRebalanceEligibilityFromCurrentAccountState();
        }
      });
  }

  /**
   * Account-counter transitions are the only observation triggers, so a resting order whose trigger arrived
   * while the episode could not be rearmed (a transfer marker, a running observation) would otherwise stay
   * unobserved until the account flattens. Called wherever such a window closes.
   */
  function observeRestingUsdtRebalanceActivity() {
    if (readAccountPositionCount() > 0 || getOpenOrdersTabCount() > 0) {
      queueAutomaticUsdtRebalanceActivityObservation();
    }
  }

  async function executeUsdtRebalancePlan(plan, accountKey, options) {
    let expectedBalances = plan.before;
    let completed = 0;
    try {
      for (const transfer of plan.transfers) {
        if (await readUsdtRebalanceAccountKey() !== accountKey) throw new Error('Account identity changed');
        await assertUsdtRebalanceTradingState(options);
        const currentBalances = await readCurrentUsdtRebalanceBalances();
        if (!areUsdtBalancesEqual(currentBalances, expectedBalances)) {
          throw new Error('账户余额已变化，已停止账户再平衡');
        }
        if (await readUsdtRebalanceAccountKey() !== accountKey) throw new Error('Account identity changed');
        assertUsdtRebalanceLocalState(options);
        // The first transfer consumes the episode: the automatic path never repeats a plan whose
        // outcome is unknown, while every later rebalance replans from the balances it then reads.
        if (completed === 0) writeUsdtRebalanceEpisode(accountKey, 'consumed');
        if (options.automatic) {
          setAutomaticUsdtRebalanceStatus(localizedText(
            `自动再平衡中 · ${completed + 1}/${plan.transfers.length} 笔`,
            `Automatic USDT transfer ${completed + 1}/${plan.transfers.length}`,
          ));
        } else {
          setLadderStatus(localizedText(
            `账户再平衡中 · ${completed + 1}/${plan.transfers.length} 笔`,
            `Account rebalance · ${completed + 1}/${plan.transfers.length} transfers`,
          ));
        }
        // Reset before the request too: a transfer whose response is lost may still have moved the funds.
        transferDialogAssistant.resetAfterRebalance(getTransferBatchKey(accountKey));
        await submitUsdtRebalanceTransfer(transfer);
        transferDialogAssistant.resetAfterRebalance(getTransferBatchKey(accountKey));
        completed += 1;
        expectedBalances = applyUsdtTransferToBalances(expectedBalances, transfer);
        await waitForUsdtRebalanceBalances(expectedBalances);
      }
    } catch (error) {
      error.rebalanceCompleted = completed;
      throw error;
    }
    // Success copy requires the complete plan and its final balance confirmation.
    writeUsdtRebalanceEpisode(accountKey, 'consumed', options.automatic ? 'automatic_completed' : undefined);
    usdtRebalanceEligible = false;
    if (options.automatic) {
      setAutomaticUsdtRebalanceStatus(PANEL_COPY.automaticRebalance.completed);
    } else {
      setLadderStatus(localizedText(
        `账户再平衡已完成 · ${completed}/${plan.transfers.length} 笔`,
        `Account rebalance completed · ${completed}/${plan.transfers.length} transfers`,
      ));
    }
    return { status: 'completed', plan, completed };
  }

  async function runAutomaticUsdtRebalance(epoch, signal) {
    return withAccountOperationLock('exclusive', async () => {
      const options = { epoch, automatic: true };
      setAutomaticUsdtRebalanceStatus(PANEL_COPY.automaticRebalance.checkingAccount, undefined, true);
      assertUsdtRebalanceLocalState(options);
      const accountKey = await readUsdtRebalanceAccountKey();
      if (signal.aborted || usdtRebalanceEligibilityEpoch !== epoch) return { status: 'invalidated' };
      const record = readUsdtRebalanceEpisode(accountKey);
      if (record.status !== 'active') {
        if (record.outcome === 'automatic_completed') {
          setAutomaticUsdtRebalanceStatus(PANEL_COPY.automaticRebalance.completed);
        } else {
          setAutomaticUsdtRebalanceStatus(PANEL_COPY.automaticRebalance.notRepeated);
        }
        return { status: record.status };
      }
      await assertUsdtRebalanceTradingState(options);
      const balances = await readCurrentUsdtRebalanceBalances();
      assertUsdtRebalanceLocalState(options);
      const plan = planUsdtRebalance(balances);
      writeUsdtRebalanceEpisode(accountKey, 'consumed');
      if (plan.transfers.length === 0) {
        setAutomaticUsdtRebalanceStatus(PANEL_COPY.automaticRebalance.noTransfer);
        return { status: 'no_transfer', plan };
      }
      return executeUsdtRebalancePlan(plan, accountKey, options);
    }, { wait: true, signal });
  }

  function startAutomaticUsdtRebalance(epoch) {
    if (usdtRebalanceTask) return usdtRebalanceTask;
    const controller = new AbortController();
    automaticUsdtRebalanceLockController = controller;
    setAutomaticUsdtRebalanceStatus(PANEL_COPY.automaticRebalance.waitingForAccess, undefined, true);
    const task = runAutomaticUsdtRebalance(epoch, controller.signal)
      .catch((error) => {
        if (controller.signal.aborted && error.name === 'AbortError') return { status: 'invalidated' };
        // A request timeout is not retried here (a transfer may be in flight); it reads as the manual path does.
        const message = error?.name === 'AbortError' ? 'Binance 请求超时' : error.message;
        setAutomaticUsdtRebalanceStatus(combineLocalizedText([
          PANEL_COPY.automaticRebalance.stopped, localizeKnownUiStatus(message),
        ]), message);
        return { status: 'failed' };
      })
      .finally(() => {
        if (usdtRebalanceTask === task) usdtRebalanceTask = null;
        if (automaticUsdtRebalanceLockController === controller) automaticUsdtRebalanceLockController = null;
        observeRestingUsdtRebalanceActivity();
        scheduleRenderPanel();
      });
    usdtRebalanceTask = task;
    scheduleRenderPanel();
    return task;
  }

  /** Automatic and manual rebalancing plan with the same configured allocation. */
  function planUsdtRebalance(balances) {
    return buildUsdtRebalancePlan(balances, USDT_REBALANCE_TARGET_PERCENTS);
  }

  async function submitUsdtRebalanceTransfer(transfer) {
    const payload = await fetchUsdtRebalanceBapi(BINANCE_WALLET_TRANSFER_BAPI_PATH, {
      method: 'POST',
      body: {
        asset: 'USDT',
        amount: transfer.amount,
        kindType: transfer.kindType,
      },
      label: 'USDT 划转接口',
      timeoutMs: USDT_REBALANCE_REQUEST_TIMEOUT_MS,
    });
    if (payload?.success !== true) throw new Error(payload?.message || 'USDT 划转失败');
    return payload;
  }

  async function waitForUsdtRebalanceBalances(expectedBalances) {
    const deadline = Date.now() + USDT_REBALANCE_BALANCE_CONFIRM_MS;
    while (true) {
      const actualBalances = await readCurrentUsdtRebalanceBalances();
      if (areUsdtBalancesEqual(actualBalances, expectedBalances)) return actualBalances;
      if (Date.now() >= deadline) throw new Error('划转后账户余额未及时更新');
      await delay(USDT_REBALANCE_BALANCE_POLL_MS);
    }
  }

  /** Runs on the click itself: the plan is read and executed under one exclusive lock, as on the automatic path. */
  async function runUsdtRebalance() {
    setLadderStatus(localizedText("正在读取账户再平衡计划", "Loading account rebalance plan"));
    let plan = null;
    try {
      assertNoScriptTradingTask();
      return await withAccountOperationLock('exclusive', async () => {
        const accountKey = await readUsdtRebalanceAccountKey();
        // A damaged stored episode is reported instead of being overwritten by the transfer.
        readUsdtRebalanceEpisode(accountKey);
        await assertUsdtRebalanceTradingState({ allowHidden: true });
        plan = planUsdtRebalance(await readCurrentUsdtRebalanceBalances());
        if (plan.transfers.length === 0) {
          usdtRebalanceEligible = false;
          setLadderStatus(USDT_REBALANCE_COPY.allocated);
          return { status: 'already_balanced', plan };
        }
        return executeUsdtRebalancePlan(plan, accountKey, { allowHidden: true });
      });
    } catch (error) {
      const message = error?.name === 'AbortError'
        ? 'Binance 请求超时'
        : (error?.message || String(error));
      const completed = error.rebalanceCompleted || 0;
      const prefix = completed > 0 && plan
        ? `账户再平衡部分完成 · ${completed}/${plan.transfers.length} 笔`
        : '账户再平衡失败';
      setLadderStatus(`${prefix} · ${message}`, message);
      throw error;
    }
  }

  function startUsdtRebalance() {
    if (usdtRebalanceTask || !usdtRebalanceEligible) return usdtRebalanceTask;
    let task = null;
    task = runUsdtRebalance()
      .catch((error) => {
        err('USDT 再平衡失败:', error);
        return { status: 'failed', error };
      })
      .finally(() => {
        if (usdtRebalanceTask !== task) return;
        usdtRebalanceTask = null;
        observeRestingUsdtRebalanceActivity();
        scheduleRenderPanel();
      });
    usdtRebalanceTask = task;
    scheduleRenderPanel();
    return task;
  }

  async function fetchCurrentSymbolPositionState(symbol) {
    const payload = await fetchCurrentPositionsPayload({ timeoutMs: ACCOUNT_READ_TIMEOUT_MS });
    return {
      ...resolveSymbolPositionStatus(payload, symbol),
      source: 'user_position_api',
    };
  }

  async function fetchCurrentSymbolPositionSideState(symbol, side) {
    const payload = await fetchCurrentPositionsPayload({ timeoutMs: ACCOUNT_READ_TIMEOUT_MS });
    return {
      ...resolveSymbolPositionSideStatus(payload, symbol, side),
      source: 'user_position_api',
    };
  }

  function isStableOpenContext(symbol) {
    return getActiveTradeMode() === 'OPEN' && isCurrentObservedSymbol(symbol);
  }

  async function autoResetOpenLeverageToDefault(symbol, triggerSource) {
    if (!isStableOpenContext(symbol)) return false;

    if (!await waitForBncHeaders(symbol)) {
      log('bapi header 尚未缓存，跳过杠杆重置', symbol);
      return false;
    }
    if (!isStableOpenContext(symbol)) return false;

    // 已经是目标杠杆则短路
    const currentLeverage = readCurrentLeverageFromDom();
    if (currentLeverage === DEFAULT_OPEN_LEVERAGE) {
      log('开仓杠杆已是默认值', symbol, `${DEFAULT_OPEN_LEVERAGE}x`, triggerSource);
      return true;
    }

    if (!isStableOpenContext(symbol)) return false;
    const finalPositionState = await fetchCurrentSymbolPositionState(symbol);
    if (!isStableOpenContext(symbol)) return false;
    if (finalPositionState.status !== 'flat') {
      log('当前币种仍有持仓，跳过杠杆重置', symbol, finalPositionState.source);
      return false;
    }

    try {
      await adjustLeverageApi(symbol, DEFAULT_OPEN_LEVERAGE);
    } catch (e) {
      err('自动重置杠杆失败', symbol, `${DEFAULT_OPEN_LEVERAGE}x`, e.message || e);
      return false;
    }

    log(
      '无仓切回开仓，已自动重置杠杆',
      symbol,
      `${DEFAULT_OPEN_LEVERAGE}x`,
      triggerSource,
      finalPositionState.source
    );
    return true;
  }

  function queueAutoOpenLeverageReset(triggerSource) {
    const symbol = getCurrentSymbol();
    if (!isCurrentObservedSymbol(symbol)) return;
    if (autoOpenLeverageTask) {
      pendingAutoOpenLeverageReset = { symbol, triggerSource };
      return;
    }

    if (!isStableOpenContext(symbol)) return;

    const now = Date.now();
    if (
      lastAutoOpenLeverage.symbol === symbol
      && now - lastAutoOpenLeverage.at < AUTO_OPEN_LEVERAGE_DEDUPE_MS
    ) {
      return;
    }

    lastAutoOpenLeverage = { symbol, at: now };
    let task = null;
    task = autoResetOpenLeverageToDefault(symbol, triggerSource)
      .catch((e) => {
        err('自动重置开仓杠杆失败:', e);
        return false;
      })
      .finally(() => {
        if (autoOpenLeverageTask !== task) return;
        autoOpenLeverageTask = null;
        const pending = pendingAutoOpenLeverageReset;
        pendingAutoOpenLeverageReset = null;
        if (pending && isCurrentObservedSymbol(pending.symbol)) {
          queueAutoOpenLeverageReset(pending.triggerSource);
        }
      });
    autoOpenLeverageTask = task;
  }

  /**
   * Restores the open and close ladder defaults once when a contract that had a position is flat. The mark is
   * stored, so a position closed during a reload, on another contract's page or elsewhere is still recognized.
   */
  function updateLadderDefaultsFromPosition(symbol, status) {
    const seenKey = `${LOCAL_POSITION_SEEN_PREFIX}:${symbol}`;
    if (status === 'has_position') {
      localStorage.setItem(seenKey, '1');
      ladderDefaultsPending.delete(symbol);
      return;
    }
    if (localStorage.getItem(seenKey) === null) return;
    // A running ladder stops when its options change, and an open ladder may already be building a position.
    if (precisionRestoreBlocked()) {
      rememberPendingLadderDefaults(symbol).rechecking = false;
      return;
    }
    const pending = ladderDefaultsPending.get(symbol);
    ladderDefaultsPending.delete(symbol);
    localStorage.removeItem(seenKey);
    const context = currentPrecisionPreferenceContext();
    for (const mode of ['OPEN', 'CLOSE']) {
      // A tab changed since the position closed already holds the user's choices for the next trade.
      if (pending && pending.saved[mode] !== readSavedLadderOptions(symbol, mode)) continue;
      removeSymbolOptions(localStorage, LADDER_MODE_OPTION_STORAGE_KEYS[mode], symbol);
      localStorage.removeItem(precisionPreferenceKey(symbol, mode));
      if (context?.symbol === symbol && context.mode === mode) context.restorePending = true;
    }
    scheduleRenderPanel();
  }

  function rememberPendingLadderDefaults(symbol) {
    if (!ladderDefaultsPending.has(symbol)) {
      ladderDefaultsPending.set(symbol, {
        // Set while a position read is already on its way, so that rendering does not start another.
        rechecking: true,
        saved: { OPEN: readSavedLadderOptions(symbol, 'OPEN'), CLOSE: readSavedLadderOptions(symbol, 'CLOSE') },
      });
    }
    return ladderDefaultsPending.get(symbol);
  }

  function readSavedLadderOptions(symbol, mode) {
    return JSON.stringify([
      localStorage.getItem(precisionPreferenceKey(symbol, mode)),
      ...readSymbolOptions(localStorage, LADDER_MODE_OPTION_STORAGE_KEYS[mode], symbol),
    ]);
  }

  /** The position is read again after the task, because the task itself may have opened one. */
  function resumePendingLadderDefaults() {
    const pending = ladderDefaultsPending.get(getCurrentSymbol());
    if (!pending || pending.rechecking || precisionRestoreBlocked()) return;
    // Kept until a read succeeds, because it also tells which tabs the user changed meanwhile.
    pending.rechecking = true;
    queueAutoOpenLeveragePositionCheck('trading_task_finished');
  }

  /** Resolves to whether the read is settled; `false` asks for one later read. */
  async function runAutoOpenLeveragePositionCheck(symbol, triggerSource, resetIfFlat, retried) {
    if (!await waitForBncHeaders(symbol)) {
      // Their arrival starts a new check.
      log('bapi header 尚未缓存，跳过持仓检查', symbol, triggerSource);
      return true;
    }
    if (!isCurrentObservedSymbol(symbol)) return true;

    const positionState = await fetchCurrentSymbolPositionState(symbol);
    if (!isCurrentObservedSymbol(symbol)) return true;
    updateLadderDefaultsFromPosition(symbol, positionState.status);
    // The user may have set the leverage since the first read, so a repeated one only restores the defaults.
    if (retried) return true;
    const observation = observeAutoOpenLeveragePositionState(
      lastObservedAccountPositionState,
      { symbol, status: positionState.status }
    );
    lastObservedAccountPositionState = observation.state;
    if (
      positionState.status === 'flat'
      && isStableOpenContext(symbol)
      && (observation.shouldReset || resetIfFlat)
    ) {
      queueAutoOpenLeverageReset(triggerSource);
    }
    // The native counter can reach zero before the position API does.
    return positionState.status === 'flat' || readAccountPositionCount() !== 0;
  }

  /** Without a usable read, the native zero counter still dates the options that belonged to the position. */
  function rememberClosedPositionOptions(symbol) {
    if (!isCurrentObservedSymbol(symbol) || readAccountPositionCount() !== 0) return;
    if (localStorage.getItem(`${LOCAL_POSITION_SEEN_PREFIX}:${symbol}`) !== null) rememberPendingLadderDefaults(symbol);
  }

  /** One later read covers a timeout, a network failure or an API that lags behind the native counter. */
  function retryPositionCheckOnce(symbol) {
    window.setTimeout(() => {
      // A newer check already reads the current state.
      if (autoOpenLeveragePositionCheckTask || !isFuturesTradingPage() || !isCurrentObservedSymbol(symbol)) return;
      queueAutoOpenLeveragePositionCheck('position_check_retry', { retried: true });
    }, POSITION_CHECK_RETRY_MS);
  }

  function queueAutoOpenLeveragePositionCheck(triggerSource, options = {}) {
    const symbol = getCurrentSymbol();
    if (!isCurrentObservedSymbol(symbol)) return;
    const resetIfFlat = options.resetIfFlat === true;
    const retried = options.retried === true;
    const retryOnce = () => { if (!retried) retryPositionCheckOnce(symbol); };
    if (autoOpenLeveragePositionCheckTask) {
      const pending = pendingAutoOpenLeveragePositionCheck;
      pendingAutoOpenLeveragePositionCheck = {
        symbol,
        triggerSource,
        resetIfFlat: resetIfFlat || (pending?.symbol === symbol && pending.resetIfFlat),
      };
      return;
    }

    let task = null;
    task = runAutoOpenLeveragePositionCheck(symbol, triggerSource, resetIfFlat, retried)
      .then((settled) => {
        if (settled) return;
        rememberClosedPositionOptions(symbol);
        retryOnce();
      })
      .catch((e) => {
        err('自动检查当前币种持仓失败:', e);
        rememberClosedPositionOptions(symbol);
        // An HTTP status is Binance's answer, such as a rate limit, and is not asked again.
        if (e?.httpStatus === undefined && e?.name !== 'PositionPayloadContractError') retryOnce();
      })
      .finally(() => {
        if (autoOpenLeveragePositionCheckTask !== task) return;
        autoOpenLeveragePositionCheckTask = null;
        const pending = pendingAutoOpenLeveragePositionCheck;
        pendingAutoOpenLeveragePositionCheck = null;
        if (pending && isCurrentObservedSymbol(pending.symbol)) {
          queueAutoOpenLeveragePositionCheck(pending.triggerSource, {
            resetIfFlat: pending.resetIfFlat,
          });
        }
      });
    autoOpenLeveragePositionCheckTask = task;
  }

  function invalidateUsdtRebalanceEligibility() {
    if (automaticUsdtRebalanceStatusPending) {
      setAutomaticUsdtRebalanceStatus(PANEL_COPY.automaticRebalance.paused);
    }
    const hadPendingTimer = usdtRebalanceEligibilityTimer !== 0;
    const wasEligible = usdtRebalanceEligible;
    window.clearTimeout(usdtRebalanceEligibilityTimer);
    usdtRebalanceEligibilityTimer = 0;
    usdtRebalanceEligibilityEpoch += 1;
    automaticUsdtRebalanceLockController?.abort();
    if (!usdtRebalanceTask) usdtRebalanceEligible = false;
    const resetFlatStatus = !usdtRebalanceTask && ladderStatusText === PANEL_COPY.state.allPositionsClosed;
    if (resetFlatStatus) {
      setLadderStatus(PANEL_COPY.state.idle);
    }
    if (hadPendingTimer || wasEligible || resetFlatStatus) scheduleRenderPanel();
  }

  /** Marks a check that may pass a few seconds later although the account counters will not change again. */
  function createUsdtRebalanceNotSettledError(message) {
    const error = new Error(message);
    error.name = 'UsdtRebalanceNotSettledError';
    return error;
  }

  async function confirmUsdtRebalanceEligibility(epoch) {
    if (epoch !== usdtRebalanceEligibilityEpoch || document.hidden || !isFuturesTradingPage()) return false;
    if (readAccountPositionCount() !== 0 || getOpenOrdersTabCount() !== 0) return false;
    if (ladderTask || continuousLadderTask || singleOrderTask || cancelCurrentSymbolOpenOrdersTask) {
      return false;
    }
    const symbol = getCurrentSymbol();
    if (!symbol) return false;
    const headersReady = await waitForBncHeaders(symbol);
    if (epoch !== usdtRebalanceEligibilityEpoch) return false;
    if (!headersReady) throw createUsdtRebalanceNotSettledError('币安请求头尚未就绪');
    const positionState = resolveAllFuturesPositionStatus(await fetchCurrentPositionsPayload({
      timeoutMs: USDT_REBALANCE_REQUEST_TIMEOUT_MS,
    }));
    if (epoch !== usdtRebalanceEligibilityEpoch) return false;
    // The native counter can reach zero before the position API does, and no later counter change would recheck it.
    if (positionState.status !== 'flat') throw createUsdtRebalanceNotSettledError('仓位接口仍返回持仓');
    assertUsdtRebalanceLocalState({ epoch });
    assertNoScriptTradingTask();
    usdtRebalanceEligible = true;
    if (ladderStatusText === PANEL_COPY.state.idle) setLadderStatus(PANEL_COPY.state.allPositionsClosed);
    scheduleRenderPanel();
    await startAutomaticUsdtRebalance(epoch);
    return true;
  }

  function scheduleUsdtRebalanceEligibility() {
    invalidateUsdtRebalanceEligibility();
    setAutomaticUsdtRebalanceStatus(PANEL_COPY.automaticRebalance.waitingForFlat, undefined, true);
    const epoch = usdtRebalanceEligibilityEpoch;
    usdtRebalanceEligibilityTimer = window.setTimeout(
      () => runUsdtRebalanceEligibilityCheck(epoch, { retried: false }),
      USDT_REBALANCE_FLAT_STABLE_MS,
    );
  }

  /**
   * The only abort inside the qualification check is the position request's own 5-second timeout. A
   * single slow response, missing request headers or a position API that lags behind the account counters
   * retries once after USDT_REBALANCE_TIMEOUT_RETRY_MS on the same timer, so any account change in between
   * cancels it; a second such result is reported as a failed check.
   */
  function runUsdtRebalanceEligibilityCheck(epoch, { retried }) {
    usdtRebalanceEligibilityTimer = 0;
    // The retry runs the same check, so it shows the same waiting status as the first attempt.
    if (retried) setAutomaticUsdtRebalanceStatus(PANEL_COPY.automaticRebalance.waitingForFlat, undefined, true);
    let task = null;
    task = confirmUsdtRebalanceEligibility(epoch)
      .catch((error) => {
        // A newer qualification window owns the status; a late failure of this one is not shown.
        if (epoch !== usdtRebalanceEligibilityEpoch) return false;
        const timedOut = error?.name === 'AbortError';
        if ((timedOut || error?.name === 'UsdtRebalanceNotSettledError') && !retried) {
          if (timedOut) setAutomaticUsdtRebalanceStatus(PANEL_COPY.automaticRebalance.retryingAfterTimeout, undefined, true);
          usdtRebalanceEligibilityTimer = window.setTimeout(
            () => runUsdtRebalanceEligibilityCheck(epoch, { retried: true }),
            USDT_REBALANCE_TIMEOUT_RETRY_MS,
          );
          return false;
        }
        const message = timedOut ? 'Binance 请求超时' : error.message;
        setAutomaticUsdtRebalanceStatus(combineLocalizedText([
          PANEL_COPY.automaticRebalance.eligibilityFailed, localizeKnownUiStatus(message),
        ]), message);
        return false;
      })
      .finally(() => {
        if (usdtRebalanceEligibilityTask === task) usdtRebalanceEligibilityTask = null;
      });
    usdtRebalanceEligibilityTask = task;
  }

  function updateUsdtRebalanceEligibilityFromAccountCounts(positionCount, openOrdersCount) {
    if (positionCount === 0 && openOrdersCount === 0) {
      scheduleUsdtRebalanceEligibility();
      return;
    }
    invalidateUsdtRebalanceEligibility();
    if (positionCount > 0 || openOrdersCount > 0) clearFinishedAutomaticUsdtRebalanceStatus();
    if (positionCount > 0 || openOrdersCount > 0) queueAutomaticUsdtRebalanceActivityObservation();
  }

  /**
   * Account counters can settle at zero while a task still blocks qualification.
   * Task completion must restart the window because unchanged counters emit no transition.
   */
  /**
   * A trading action that held the account lock invalidated eligibility, so it restarts the window. A refused
   * one changed nothing, and restarting would invalidate this tab's in-flight rebalance, so it restarts only
   * when no rebalance runs here: its task flag may have blocked a qualification check meanwhile.
   */
  function restartUsdtRebalanceEligibilityAfterTradingAction(accountLockAcquired) {
    if (accountLockAcquired || !usdtRebalanceTask) restartUsdtRebalanceEligibilityFromCurrentAccountState();
  }

  function restartUsdtRebalanceEligibilityFromCurrentAccountState() {
    if (document.hidden || !isFuturesTradingPage()) return;
    const positionCount = readAccountPositionCount();
    const openOrdersCount = getOpenOrdersTabCount();
    if (positionCount == null || openOrdersCount == null) return;
    updateUsdtRebalanceEligibilityFromAccountCounts(positionCount, openOrdersCount);
  }

  function handleAccountPositionObservation(triggerSource) {
    const positionCount = readAccountPositionCount();
    const openOrdersCount = getOpenOrdersTabCount();
    const positionChanged = positionCount !== lastObservedAccountPositionCount;
    const openOrdersChanged = openOrdersCount !== lastObservedAccountOpenOrdersCount;
    if (!positionChanged && !openOrdersChanged) return;
    lastObservedAccountPositionCount = positionCount;
    lastObservedAccountOpenOrdersCount = openOrdersCount;
    if (openOrdersChanged) scheduleConditionalTriggerRefresh();
    if (positionChanged && positionCount != null) {
      queueAutoOpenLeveragePositionCheck(triggerSource);
    }
    updateUsdtRebalanceEligibilityFromAccountCounts(positionCount, openOrdersCount);
  }

  function getAccountPositionObserverRoot() {
    const positionTab = findAccountPositionTab();
    return positionTab ? getAccountOrdersTabGroup(positionTab) : null;
  }

  function stopAccountPositionObserver() {
    if (accountPositionObserver) {
      accountPositionObserver.disconnect();
      accountPositionObserver = null;
    }
    accountPositionObserverRoot = null;
    lastObservedAccountPositionCount = null;
    lastObservedAccountOpenOrdersCount = null;
    invalidateUsdtRebalanceEligibility();
  }

  function ensureAccountPositionObserver() {
    if (document.hidden || !isFuturesTradingPage()) return;
    const root = getAccountPositionObserverRoot();
    if (!root) {
      stopAccountPositionObserver();
      return;
    }
    if (accountPositionObserver && accountPositionObserverRoot === root && root.isConnected) return;

    stopAccountPositionObserver();
    accountPositionObserverRoot = root;
    accountPositionObserver = new MutationObserver(() => {
      handleAccountPositionObservation('account_position_mutation');
    });
    accountPositionObserver.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
    });
    handleAccountPositionObservation('account_position_ready');
  }

  function applyCachedCloseUiState() {
    if (getActiveTradeMode() !== 'CLOSE') return false;
    const cache = getCachedCloseState(getCurrentSymbol());
    if (!cache) return false;
    renderPanel();
    return true;
  }

  function resolveCloseAction() {
    const currentSymbol = getCurrentSymbol();
    if (!isCloseSnapshotReady(currentSymbol)) return null;
    const rawCloseContext = readCloseContext(currentSymbol);
    if (!isCurrentObservedSymbol(currentSymbol) || rawCloseContext.symbol !== currentSymbol) return null;
    const direction = resolveConfirmedCloseDirection(rawCloseContext, loadCloseSide());
    if (!direction) return null;
    const { longQty, shortQty, hasLong, hasShort, closeLongBtn, closeShortBtn } = rawCloseContext;
    const dual = hasLong && hasShort;
    return direction === 'SHORT'
      ? { side: '平空', button: closeShortBtn, by: dual ? 'dual_panel' : 'single_short', longQty, shortQty }
      : { side: '平多', button: closeLongBtn, by: dual ? 'dual_panel' : 'single_long', longQty, shortQty };
  }

  function resolveOpenAction() {
    const openLongBtn = findOpenLongButton();
    const openShortBtn = findOpenShortButton();
    const sideCfg = loadOpenSide();
    if (sideCfg === 'SHORT') {
      return { side: '开空', button: openShortBtn, by: 'open_panel', mode: 'OPEN' };
    }
    return { side: '开多', button: openLongBtn, by: 'open_panel', mode: 'OPEN' };
  }

  function resolveTradeAction() {
    const mode = getActiveTradeMode();
    if (mode === 'OPEN') {
      return resolveOpenAction();
    }
    const closeAction = resolveCloseAction();
    return closeAction ? { ...closeAction, mode: 'CLOSE' } : null;
  }

  function getCurrentSymbol() {
    return parseFuturesTradingSymbolFromPathname(location.pathname);
  }

  function isCurrentObservedSymbol(symbol) {
    return !!symbol && getCurrentSymbol() === symbol && lastObservedSymbol === symbol;
  }

  /**
   * One USD-M exchangeInfo table per page. Binance ignores the symbol parameter and returns every
   * contract, so one request serves contract switches in this tab. Each row is validated on its own;
   * a successful refresh replaces the whole index, so a contract absent from it has no rules.
   * symbol -> { rules: { limitMinQty, limitStepSize, marketMinQty, marketStepSize, marketMaxQty, minNotional }, fetchedAt }
   */
  let rulesTable = null; // { index: Map, invalid: Set of symbols, fetchedAt }
  let rulesTableRequest = null;
  let rulesTableFailedUntil = 0;
  const RULES_RETRY_COOLDOWN_MS = 5000;
  /**
   * Binance can change LOT_SIZE, MARKET_LOT_SIZE or MIN_NOTIONAL while a tab stays open.
   * The table is refreshed without blocking a click once it is ten minutes old. A contract's rules
   * older than the usable age are treated as missing, so a failing refresh cannot keep old rules
   * in use indefinitely. Refresh timing follows the table; usability follows each contract's rules.
   */
  const RULES_REFRESH_AGE_MS = 10 * 60 * 1000;
  const RULES_MAX_USABLE_AGE_MS = 60 * 60 * 1000;

  function getCachedRules(symbol) {
    const entry = symbol ? rulesTable?.index.get(symbol) : null;
    return entry && Date.now() - entry.fetchedAt < RULES_MAX_USABLE_AGE_MS ? entry.rules : null;
  }

  function needsRulesRefresh() {
    return !rulesTable || Date.now() - rulesTable.fetchedAt >= RULES_REFRESH_AGE_MS;
  }

  /**
   * Why a contract has no usable rules. Only a loaded table can say that a contract is absent or that
   * its row is malformed; before that, and while expired rules await a refresh, the rules are loading.
   */
  function getRulesUnavailableReason(symbol) {
    if (rulesTable?.invalid.has(symbol)) return 'invalid';
    if (rulesTable && !rulesTable.index.has(symbol)) return 'missing';
    return 'loading';
  }

  /** Usable rules return at once while a due refresh runs; otherwise wait for the refresh. */
  async function ensureRules(symbol) {
    if (!symbol) return null;
    const usable = getCachedRules(symbol);
    if (!needsRulesRefresh()) return usable;
    const refresh = refreshRules();
    return usable || refresh.then(() => getCachedRules(symbol));
  }

  /** Every caller during one request shares it; a failed request keeps the previous table as it was. */
  function refreshRules() {
    if (rulesTableRequest) return rulesTableRequest;
    if (rulesTableFailedUntil > Date.now()) return Promise.resolve(null);
    const promise = (async () => {
      try {
        const resp = await fetch('https://fapi.binance.com/fapi/v1/exchangeInfo');
        if (!resp.ok) {
          rulesTableFailedUntil = Date.now() + RULES_RETRY_COOLDOWN_MS;
          err('exchangeInfo HTTP failure:', resp.status);
          return null;
        }
        const data = await resp.json();
        const { index, invalid } = buildExchangeRulesIndex(data?.symbols, rulesTable?.index, Date.now());
        rulesTable = { index, invalid: new Set(invalid.map((row) => row.symbol)), fetchedAt: Date.now() };
        if (invalid.length) err('exchangeInfo has invalid rules for', invalid);
        log('exchangeInfo:', index.size, 'contracts');
        return rulesTable;
      } catch (error) {
        rulesTableFailedUntil = Date.now() + RULES_RETRY_COOLDOWN_MS;
        err('exchangeInfo request failed:', error);
        return null;
      } finally {
        rulesTableRequest = null;
      }
    })();
    rulesTableRequest = promise;
    return promise;
  }

  function getReferencePrice(priceOverride) {
    const fromOverride = normalizeDecimalString(priceOverride);
    if (fromOverride) return fromOverride;

    const priceInput = findPriceInput();
    const fromInput = normalizeDecimalString(priceInput?.value || '');
    if (fromInput) return fromInput;

    // An empty price field falls back to the mark price the page shows, which the market click also reads.
    return readPageMarkPrice().price || null;
  }

  function getQtyRuleContext(symbol, tradeMode, priceOverride) {
    const rules = getCachedRules(symbol);
    if (!rules) return { status: 'pending' };

    const orderType = getCurrentOrderType();
    const isMarketOrder = orderType === 'MARKET';
    const baseMinQty = normalizeDecimalString(
      (isMarketOrder ? rules.marketMinQty : rules.limitMinQty) || rules.limitMinQty
    );
    const stepSize = normalizeDecimalString(
      (isMarketOrder ? rules.marketStepSize : rules.limitStepSize) || rules.limitStepSize
    );
    if (!baseMinQty || !stepSize) return { status: 'pending' };

    const referencePrice = getReferencePrice(priceOverride);
    const minNotionalQty =
      tradeMode === 'OPEN' && rules.minNotional && referencePrice && stepSize
        ? ceilQtyByNotional(rules.minNotional, referencePrice, stepSize)
        : null;
    const effectiveMinQty = maxDecimalString(baseMinQty, minNotionalQty);

    return {
      status: 'ready',
      orderType,
      baseMinQty,
      stepSize,
      minNotional: normalizeDecimalString(rules.minNotional),
      referencePrice,
      minNotionalQty,
      effectiveMinQty,
    };
  }

  /**
   * What the panel shows: the quantity a click on the current order type sends. Market and Conditional
   * clicks size like resolveMarketClickPlan: the market lot rules, raised to 102% of the minimum notional
   * at the lowest of the best bid, best ask and page mark price. A Conditional click also values the order
   * at its trigger, which the panel cannot know, so a trigger below those prices sends more than shown.
   */
  function getPanelQtyRuleContext(symbol, tradeMode) {
    const orderType = getCurrentOrderType();
    if (orderType !== MARKET_ORDER_TYPE && orderType !== BINANCE_CONDITIONAL_ORDER_TYPE) {
      return getQtyRuleContext(symbol, tradeMode);
    }
    const rules = getCachedRules(symbol);
    if (!rules) return { status: 'pending' };
    const baseMinQty = normalizeDecimalString(rules.marketMinQty);
    const stepSize = normalizeDecimalString(rules.marketStepSize);
    const minNotional = normalizeDecimalString(rules.minNotional);
    // The click refuses without these rules (rules_missing / notional_unavailable).
    if (!baseMinQty || !stepSize || (tradeMode === 'OPEN' && !minNotional)) return { status: 'pending', reason: 'missing' };
    const context = {
      status: 'ready',
      orderType,
      baseMinQty,
      stepSize,
      minNotional,
      referencePrice: null,
      minNotionalQty: null,
      effectiveMinQty: baseMinQty,
      triggerValued: orderType === BINANCE_CONDITIONAL_ORDER_TYPE && tradeMode === 'OPEN',
    };
    if (tradeMode !== 'OPEN') return context;
    const valuation = readMarketValuationPrices();
    if (valuation.skipReason) return { status: 'pending' };
    const lowest = valuation.prices.reduce((low, price) => (compareDecimalStrings(price, low) < 0 ? price : low));
    const effectiveMinQty = raiseQtyToMarketNotional({ qty: baseMinQty, minNotional, price: lowest, stepSize });
    if (!effectiveMinQty) return { status: 'pending' };
    return { ...context, referencePrice: lowest, minNotionalQty: effectiveMinQty, effectiveMinQty };
  }

  function multiplierKey(mode, symbol, precision) {
    return modeSymbolPrecisionOptionStorageKey(
      MULTIPLIER_STORAGE_KEYS,
      mode,
      symbol || getCurrentSymbol(),
      precision,
    );
  }

  function loadMultiplier(mode, symbol, precision = readCurrentOrderbookPrecisionValue()) {
    const key = multiplierKey(mode || getActiveTradeMode(), symbol, precision);
    if (!key) return null;
    const value = localStorage.getItem(key);
    return isValidMultiplier(value) ? String(value) : DEFAULT_MULTIPLIER;
  }

  function saveMultiplier(value, mode, symbol, precision) {
    const key = multiplierKey(mode || getActiveTradeMode(), symbol, precision);
    if (!key) return false;
    localStorage.setItem(key, value);
    return true;
  }

  function sanitizeMultiplier(value) {
    return isValidMultiplier(value) ? String(value).trim() : DEFAULT_MULTIPLIER;
  }

  function getPanelOptionContext() {
    const context = {
      symbol: getCurrentSymbol(),
      mode: getActiveTradeMode(),
      precision: readCurrentOrderbookPrecisionValue(),
    };
    return context.symbol && context.precision && ['OPEN', 'CLOSE'].includes(context.mode)
      ? context
      : null;
  }

  function beginMultiplierEdit() {
    multiplierEditContext = getPanelOptionContext();
    if (!multiplierEditContext) return false;
    isEditingMultiplier = true;
    return true;
  }

  function isMultiplierEditContextCurrent(context = multiplierEditContext) {
    return !!context
      && isCurrentObservedSymbol(context.symbol)
      && getActiveTradeMode() === context.mode
      && context.precision === readCurrentOrderbookPrecisionValue();
  }

  function stopMultiplierEdit() {
    multiplierEditContext = null;
    isEditingMultiplier = false;
  }

  function updateMultiplier(nextValue, context) {
    if (!context) return false;
    if (
      !isCurrentObservedSymbol(context.symbol) ||
      getActiveTradeMode() !== context.mode ||
      context.precision !== readCurrentOrderbookPrecisionValue()
    ) return false;
    const input = document.getElementById(INPUT_ID);
    const normalized = sanitizeMultiplier(nextValue);
    stopMultiplierEdit();
    saveMultiplier(normalized, context.mode, context.symbol, context.precision);
    if (input) input.value = normalized;
    renderPanel();
    return true;
  }

  function showMultiplierPressFeedback(button) {
    const existingTimer = multiplierPressFeedbackTimers.get(button);
    if (existingTimer) window.clearTimeout(existingTimer);
    button.setAttribute(MULTIPLIER_PRESS_FEEDBACK_ATTR, 'true');
    const timer = window.setTimeout(() => {
      button.removeAttribute(MULTIPLIER_PRESS_FEEDBACK_ATTR);
      multiplierPressFeedbackTimers.delete(button);
    }, MULTIPLIER_PRESS_FEEDBACK_MS);
    multiplierPressFeedbackTimers.set(button, timer);
  }

  function setNativeActionButtonDisabled(button, disabled) {
    if (!button) return;
    // 状态没变则不操作 DOM，避免产生多余的 mutation 触发 observer 死循环
    const alreadyDisabled = button.getAttribute(NATIVE_ACTION_DISABLED_ATTR) === 'true';
    if (disabled === alreadyDisabled) {
      if (disabled) controlledNativeButtons.add(button);
      else controlledNativeButtons.delete(button);
      return;
    }

    if (disabled) {
      button.setAttribute(NATIVE_ACTION_DISABLED_ATTR, 'true');
      button.disabled = true;
      button.setAttribute('aria-disabled', 'true');
      controlledNativeButtons.add(button);
      return;
    }

    button.removeAttribute(NATIVE_ACTION_DISABLED_ATTR);
    button.disabled = false;
    button.setAttribute('aria-disabled', 'false');
    controlledNativeButtons.delete(button);
  }

  function syncNativeCloseButtons(tradeMode, closeContext) {
    const { closeLongBtn, closeShortBtn, knowsLong, knowsShort, hasLong, hasShort } = closeContext;
    const desiredStates = new Map();
    if (tradeMode === 'CLOSE') {
      if (knowsLong) desiredStates.set(closeLongBtn, !hasLong);
      if (knowsShort) desiredStates.set(closeShortBtn, !hasShort);
    }

    for (const button of Array.from(controlledNativeButtons)) {
      if (!button.isConnected) {
        controlledNativeButtons.delete(button);
        continue;
      }
      if (desiredStates.get(button) !== true) {
        setNativeActionButtonDisabled(button, false);
      }
    }

    for (const [button, shouldDisable] of desiredStates.entries()) {
      if (!button) continue;
      const isDisabledByUs = button.getAttribute(NATIVE_ACTION_DISABLED_ATTR) === 'true';
      if (shouldDisable === isDisabledByUs) continue;
      setNativeActionButtonDisabled(button, shouldDisable);
    }
  }

  function ladderOptionButton(label, value, selected, group) {
    const activeStyle = selected
      ? `border-color:var(--color-PrimaryYellow);background:var(--color-BadgeBg);color:${PRIMARY_EMPHASIS_COLOR};font-weight:${PRIMARY_EMPHASIS_FONT_WEIGHT};`
      : NEUTRAL_CONTROL_STYLE;
    return `<button type="button" data-ladder-group="${group}" data-ladder-value="${value}" style="box-sizing:border-box;width:100%;min-width:0;height:28px;padding:0;border-radius:6px;border:1px solid ${CONTROL_BORDER_COLOR};font-size:13px;line-height:26px;cursor:pointer;${activeStyle}">${label}</button>`;
  }

  function ladderTakerOptionButton(value, selected) {
    const activeStyle = selected
      ? `border-color:var(--color-PrimaryYellow);background:var(--color-BadgeBg);color:${PRIMARY_EMPHASIS_COLOR};font-weight:${PRIMARY_EMPHASIS_FONT_WEIGHT};`
      : NEUTRAL_CONTROL_STYLE;
    const label = value === 0 ? ui(PANEL_COPY.field.takerOff) : `${value}%`;
    return `<button type="button" data-ladder-group="taker" data-ladder-value="${value}" aria-pressed="${selected}" style="box-sizing:border-box;min-width:34px;height:20px;padding:0 5px;border-radius:4px;border:1px solid ${CONTROL_BORDER_COLOR};font-size:12px;line-height:18px;cursor:pointer;white-space:nowrap;${activeStyle}">${label}</button>`;
  }

  /** The selected taker share is read once per round, so changing it never interrupts the running round. */
  function renderLadderTakerHeader(mode, symbol, precision) {
    const options = document.getElementById(LADDER_TAKER_OPTIONS_ID);
    const title = document.getElementById(LADDER_TITLE_ID);
    if (!options || !title) return;
    const selected = ['OPEN', 'CLOSE'].includes(mode) && precision
      ? getLadderTakerPercent(mode, symbol, precision)
      : null;
    const signature = `${selected}|${activeUiLocale}`;
    if (options.dataset.renderedSelection !== signature) {
      options.innerHTML = selected === null
        ? ''
        : LADDER_TAKER_PERCENTS.map(value => ladderTakerOptionButton(value, value === selected)).join('');
      options.dataset.renderedSelection = signature;
    }
    const tooltip = latestTakerStats && latestTakerStats.entries.length > 0
      ? formatTakerStatsLines(latestTakerStats, activeUiLocale).join('\n')
      : ui(PANEL_COPY.tooltip.ladder);
    if (title.title !== tooltip) title.title = tooltip;
  }

  function ladderOptionRow(title, tooltip, options, selected, group, suffix = '') {
    return [
      `<div style="display:grid;grid-template-columns:${OPTION_LABEL_COLUMN_WIDTH[activeUiLocale]}px repeat(5,minmax(0,1fr));align-items:center;gap:4px;height:34px;margin-top:6px;overflow:hidden;">`,
      `<span title="${ui(tooltip)}" style="color:${MUTED_TEXT_COLOR};font-size:13px;white-space:nowrap;cursor:help;">${ui(title)}</span>`,
      ...options.map((value) => ladderOptionButton(`${value}${suffix}`, value, Number(value) === Number(selected), group)),
      '</div>',
    ].join('');
  }

  function ladderActionButton(actionType, label, tone, disabled = false) {
    const isBuyTone = tone === 'BUY';
    const borderColor = isBuyTone ? 'var(--color-Buy)' : 'var(--color-Sell)';
    const background = isBuyTone ? 'var(--color-GreenAlpha01)' : 'var(--color-RedAlpha01)';
    const disabledAttrs = disabled ? ' disabled aria-disabled="true"' : '';
    const continuousHint = actionType.startsWith('CLOSE_')
      ? ` title="${ui(PANEL_COPY.tooltip.continuousClose)}"`
      : '';
    const cursor = disabled ? 'not-allowed' : 'pointer';
    return `<button type="button" data-ladder-action="${actionType}"${disabledAttrs}${continuousHint} style="min-width:0;height:${LADDER_CONTROL_BUTTON_HEIGHT}px;border:1px solid ${borderColor};border-radius:6px;background:${background};color:${borderColor};font-size:${LADDER_CONTROL_BUTTON_FONT_SIZE}px;font-weight:${CONTROL_FONT_WEIGHT};line-height:${LADDER_CONTROL_BUTTON_HEIGHT - 2}px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:${cursor};opacity:1;">${ui(label)}</button>`;
  }

  function ladderExecutionButton(actionType, label, tone, disabled = false) {
    const activeActionType = activeLadderActionType || activeContinuousLadderActionType;
    if (activeActionType !== actionType) {
      return ladderActionButton(actionType, label, tone, disabled);
    }
    const stopLabel = PANEL_COPY.action.stopLadderByAction[actionType];
    return `<button type="button" data-ladder-stop="true" data-ladder-action-origin="${actionType}" data-jh-action-running="true" aria-busy="true" style="box-sizing:border-box;min-width:0;height:${LADDER_CONTROL_BUTTON_HEIGHT}px;border:1px solid var(--color-PrimaryYellow);border-radius:6px;background:var(--color-BadgeBg);color:${BINANCE_THEME.warningText};font-size:${LADDER_CONTROL_BUTTON_FONT_SIZE}px;font-weight:${CONTROL_FONT_WEIGHT};line-height:${LADDER_CONTROL_BUTTON_HEIGHT - 2}px;white-space:nowrap;overflow:hidden;cursor:pointer;">${ui(stopLabel)}</button>`;
  }

  function getLadderControlSections(tradeMode, closeContext, symbol, precision) {
    const ladderRunning = !!ladderTask || !!continuousLadderTask;
    const actionDisabled = ladderRunning
      || !!singleOrderTask
      || cancelCurrentSymbolOpenOrdersBlocksLadderActions;
    const activeActionType = activeLadderActionType || activeContinuousLadderActionType;
    // Stop belongs to the running task even when fresh numeric inputs are unavailable.
    const activeStopButtons = activeActionType
      ? [ladderExecutionButton(activeActionType)]
      : [];
    if (!['OPEN', 'CLOSE'].includes(tradeMode)) {
      return {
        optionRows: [`<div style="margin-top:6px;color:${MUTED_TEXT_COLOR};font-size:12px;">${ui(PANEL_COPY.state.waitingTradeMode)}</div>`],
        actionButtons: activeStopButtons,
      };
    }
    if (!precision) {
      return {
        optionRows: [`<div style="margin-top:6px;color:${MUTED_TEXT_COLOR};font-size:12px;">${ui(PANEL_COPY.state.waitingPricePrecision)}</div>`],
        actionButtons: activeStopButtons,
      };
    }
    // Between continuous rounds the page can already show the other mode; its Stop must stay reachable.
    const otherModeRunning = !!activeActionType && !activeActionType.startsWith(`${tradeMode}_`);
    if (tradeMode === 'OPEN') {
      return {
        optionRows: [
          ladderOptionRow(PANEL_COPY.field.ratio, PANEL_COPY.tooltip.ratio, LADDER_OPEN_PERCENTS, getLadderOpenPercent(symbol, precision), 'percent', '%'),
          ladderOptionRow(PANEL_COPY.field.orderCount, PANEL_COPY.tooltip.orderCount, LADDER_LEVEL_OPTIONS, getLadderLevels(tradeMode, symbol, precision), 'levels', ''),
          ladderOptionRow(PANEL_COPY.field.interval, PANEL_COPY.tooltip.interval, LADDER_STEP_OPTIONS, getLadderStep(tradeMode, symbol, precision), 'step', ''),
        ],
        actionButtons: otherModeRunning ? activeStopButtons : [
          ladderExecutionButton('OPEN_LONG', PANEL_COPY.action.openLong, 'BUY', actionDisabled),
          ladderExecutionButton('OPEN_SHORT', PANEL_COPY.action.openShort, 'SELL', actionDisabled),
        ],
      };
    }

    const closeLongDisabled = shouldDisableCloseControl({
      actionDisabled,
      knowsPosition: closeContext?.knowsLong,
      hasPosition: closeContext?.hasLong,
    });
    const closeShortDisabled = shouldDisableCloseControl({
      actionDisabled,
      knowsPosition: closeContext?.knowsShort,
      hasPosition: closeContext?.hasShort,
    });
    return {
      optionRows: [
        ladderOptionRow(PANEL_COPY.field.ratio, PANEL_COPY.tooltip.ratio, LADDER_CLOSE_PERCENTS, getLadderClosePercent(symbol, precision), 'percent', '%'),
        ladderOptionRow(PANEL_COPY.field.orderCount, PANEL_COPY.tooltip.orderCount, LADDER_LEVEL_OPTIONS, getLadderLevels(tradeMode, symbol, precision), 'levels', ''),
        ladderOptionRow(PANEL_COPY.field.interval, PANEL_COPY.tooltip.interval, LADDER_STEP_OPTIONS, getLadderStep(tradeMode, symbol, precision), 'step', ''),
      ],
      actionButtons: otherModeRunning ? activeStopButtons : [
        ladderExecutionButton(
          'CLOSE_LONG',
          PANEL_COPY.action.closeLong,
          'SELL',
          closeLongDisabled,
        ),
        ladderExecutionButton(
          'CLOSE_SHORT',
          PANEL_COPY.action.closeShort,
          'BUY',
          closeShortDisabled,
        ),
      ],
    };
  }

  function refreshLadderPanel(panel, tradeMode, closeContext) {
    const body = panel.querySelector(`#${LADDER_BODY_ID}`);
    const status = panel.querySelector(`#${LADDER_STATUS_ID}`);
    const statusRow = panel.querySelector(`#${LADDER_STATUS_ROW_ID}`);
    const rebalanceButton = panel.querySelector(`#${USDT_REBALANCE_ACTION_ID}`);
    const mode = activeLadderPanelContext?.mode
      || (['OPEN', 'CLOSE'].includes(tradeMode) ? tradeMode : null);
    const symbol = activeLadderPanelContext?.symbol || getCurrentSymbol();
    const precision = activeLadderPanelContext?.precision || readCurrentOrderbookPrecisionValue();
    if (body) {
      const singleOrderRunning = !!singleOrderTask;
      const cancelRunning = !!cancelCurrentSymbolOpenOrdersTask || !!pendingLadderCancel;
      const cancelPresentation = resolveCancelSymbolButtonPresentation({
        singleOrderRunning,
        cancelRunning,
        noOrdersFeedback: cancelNoOrdersFeedbackActive,
      });
      renderLadderTakerHeader(mode, symbol, precision);
      const controlSections = getLadderControlSections(mode, closeContext, symbol, precision);
      const bodyHtml = [
        ...controlSections.optionRows,
        `<div id="${ORDERBOOK_PRECISION_RECOMMENDATION_ID}" data-panel-group="precision"></div>`,
        '<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;margin-top:12px;">',
        ...controlSections.actionButtons,
        `<button type="button" data-ladder-cancel-symbol="true" title="${ui(PANEL_COPY.tooltip.cancelConditional)}" style="min-width:0;height:${LADDER_CONTROL_BUTTON_HEIGHT}px;border:1px solid ${CONTROL_BORDER_COLOR};border-radius:6px;font-size:${LADDER_CONTROL_BUTTON_FONT_SIZE}px;line-height:${LADDER_CONTROL_BUTTON_HEIGHT - 2}px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;${NEUTRAL_CONTROL_STYLE}">${ui(PANEL_COPY.action.cancel)}</button>`,
        '</div>',
      ].join('');
      if (ladderPanelBodySignature !== bodyHtml) {
        body.innerHTML = bodyHtml;
        ladderPanelBodySignature = bodyHtml;
      }
      const cancelButton = body.querySelector('[data-ladder-cancel-symbol="true"]');
      if (cancelButton) {
        const cancelLabel = ui(cancelPresentation.label);
        setElementText(cancelButton, cancelLabel);
        if (cancelButton.disabled !== cancelPresentation.disabled) {
          cancelButton.disabled = cancelPresentation.disabled;
        }
        if (cancelPresentation.disabled) {
          if (cancelButton.getAttribute('aria-disabled') !== 'true') {
            cancelButton.setAttribute('aria-disabled', 'true');
          }
        } else if (cancelButton.hasAttribute('aria-disabled')) {
          cancelButton.removeAttribute('aria-disabled');
        }
      }
    }
    if (statusRow) {
      if (statusRow.style.visibility !== 'visible') statusRow.style.visibility = 'visible';
      // Continuous progress alternates between one and two lines; a fixed height keeps the page from moving.
      const minHeight = continuousLadderTask ? '36px' : '18px';
      if (statusRow.style.minHeight !== minHeight) statusRow.style.minHeight = minHeight;
    }
    if (status) {
      const renderedText = ui(ladderStatusText);
      const renderedTitle = ui(ladderStatusTitle);
      setElementText(status, renderedText);
      if (status.title !== renderedTitle) status.title = renderedTitle;
    }
    renderAutomaticUsdtRebalanceStatus(panel.querySelector(`#${AUTOMATIC_USDT_REBALANCE_STATUS_ID}`));
    renderTransferWarningRow(panel.querySelector(`#${TRANSFER_WARNING_ID}`));
    renderCancelFailureRow(panel.querySelector(`#${CANCEL_FAILURE_ID}`));
    renderDependencyAlertRow(panel.querySelector(`#${DEPENDENCY_ALERT_ID}`));
    if (rebalanceButton) {
      const shouldShow = usdtRebalanceEligible || Boolean(usdtRebalanceTask);
      const hidden = !shouldShow;
      if (rebalanceButton.hidden !== hidden) rebalanceButton.hidden = hidden;
      const disabled = Boolean(usdtRebalanceTask);
      if (rebalanceButton.disabled !== disabled) rebalanceButton.disabled = disabled;
      if (disabled) rebalanceButton.setAttribute('aria-disabled', 'true');
      else rebalanceButton.removeAttribute('aria-disabled');
    }
  }

  function refreshComputedInfo(panel, multiplier, qtyRuleContext) {
    const input = panel.querySelector(`#${INPUT_ID}`);
    const minEl = panel.querySelector('#jh-binance-close-qty-min');
    const finalEl = panel.querySelector('#jh-binance-close-qty-final');
    const formulaPrefixEl = panel.querySelector('[data-multiplier-formula-prefix]');
    const constraintDividerEl = panel.querySelector('[data-multiplier-constraint-divider]');
    const calculationEl = panel.querySelector('[data-multiplier-calculation]');
    const hintEl = panel.querySelector(`#${MODE_HINT_ID}`);
    const multiplierHintEl = panel.querySelector(`#${MULTIPLIER_HINT_ID}`);
    const decBtn = panel.querySelector(`#${DEC_ID}`);
    const incBtn = panel.querySelector(`#${INC_ID}`);
    const resetBtn = panel.querySelector(`#${RESET_ID}`);
    const sideLongBtn = panel.querySelector(`#${SIDE_LONG_ID}`);
    const sideShortBtn = panel.querySelector(`#${SIDE_SHORT_ID}`);
    const tradeMode = getActiveTradeMode();
    const modeReady = ['OPEN', 'CLOSE'].includes(tradeMode);
    const precisionReady = Boolean(readCurrentOrderbookPrecisionValue());
    const numericContextReady = modeReady && precisionReady;
    const rulesPending = qtyRuleContext?.status !== 'ready';
    const effectiveMinQty = rulesPending ? null : (qtyRuleContext?.effectiveMinQty || null);
    const finalQty = effectiveMinQty ? multiplyDecimalByInt(effectiveMinQty, multiplier) : null;
    const closeSide = loadCloseSide();
    const openSide = loadOpenSide();
    const rawCloseContext = readCloseContext();
    const closeContext = resolveDisplayCloseState(rawCloseContext, getCurrentSymbol());
    const { knowsLong, knowsShort, hasLong, hasShort, isUsingCache } = closeContext;
    const rawCloseReady = !closeContext.isPending
      && rawCloseContext.knowsLong
      && rawCloseContext.knowsShort;
    const closeMode = hasLong && hasShort ? 'dual' : hasLong ? 'single_long' : hasShort ? 'single_short' : 'unknown';

    let formulaPrefixText = '';
    let finalText = '';
    let constraintText = '';
    if (!precisionReady) {
      finalText = ui(PANEL_COPY.state.waitingPricePrecision);
    } else if (!modeReady) {
      finalText = ui(PANEL_COPY.state.waitingTradeMode);
    } else if (rulesPending || !effectiveMinQty) {
      const reason = qtyRuleContext?.reason
        || (getCachedRules(getCurrentSymbol()) ? 'loading' : getRulesUnavailableReason(getCurrentSymbol()));
      finalText = ui(reason === 'missing' ? PANEL_COPY.state.minimumQuantityMissing
        : reason === 'invalid' ? PANEL_COPY.state.minimumQuantityInvalid
          : PANEL_COPY.state.minimumQuantityLoading);
    } else if (isValidMultiplier(multiplier) && finalQty) {
      formulaPrefixText = `${effectiveMinQty} × ${multiplier} =`;
      finalText = finalQty;
      if (tradeMode === 'OPEN' && qtyRuleContext?.minNotionalQty && qtyRuleContext?.referencePrice) {
        constraintText = `≥${qtyRuleContext.minNotional}U @ ${qtyRuleContext.referencePrice}`;
      }
    } else {
      finalText = ui(PANEL_COPY.state.positiveIntegerMultiplier);
    }
    if (formulaPrefixEl) {
      setElementText(formulaPrefixEl, formulaPrefixText);
      formulaPrefixEl.style.display = formulaPrefixText ? 'inline' : 'none';
    }
    if (finalEl) {
      setElementText(finalEl, finalText);
      finalEl.style.color = formulaPrefixText ? PRIMARY_EMPHASIS_COLOR : MUTED_TEXT_COLOR;
    }
    if (constraintDividerEl) {
      constraintDividerEl.style.display = constraintText ? 'block' : 'none';
    }
    if (minEl) {
      setElementText(minEl, constraintText);
      minEl.style.display = constraintText ? 'block' : 'none';
    }
    if (calculationEl) {
      const triggerNote = constraintText && qtyRuleContext?.triggerValued ? ui(PANEL_COPY.state.conditionalTriggerValuation) : '';
      const calculationTitle = [formulaPrefixText, finalText, constraintText, triggerNote].filter(Boolean).join(' ');
      if (calculationEl.title !== calculationTitle) calculationEl.title = calculationTitle;
    }
    let multiplierHintText = PANEL_COPY.field.minimumOrderQuantity;
    if (multiplierHintEl) {
      if (tradeMode === 'OPEN') {
        multiplierHintText = PANEL_COPY.field.minimumOpenQuantity;
      } else if (tradeMode === 'CLOSE') {
        multiplierHintText = PANEL_COPY.field.minimumCloseQuantity;
      }
      const renderedMultiplierHint = ui(multiplierHintText);
      setElementText(multiplierHintEl, renderedMultiplierHint);
    }
    let hintText = ui(PANEL_COPY.field.clickOrderbook);
    let hintTitle = '';
    if (hintEl) {
      if (tradeMode === 'OPEN') {
        const action = openSide === 'LONG' ? PANEL_COPY.side.openLong : PANEL_COPY.side.openShort;
        hintTitle = ui(localizedText(
          `开仓模式：单击订单簿价格后将${CFG.SAFE_MODE ? '填数量' : formatLocalizedText(action, 'zh-CN')}`,
          `Open mode: clicking an order-book price will ${CFG.SAFE_MODE ? 'fill the quantity' : formatLocalizedText(action, 'en')}`,
        ));
      } else if (!rawCloseReady) {
        hintTitle = ui(isUsingCache
          ? localizedText(
            '平仓模式：正在确认可平仓位，暂沿用上次识别结果',
            'Close mode: confirming positions; showing the last known result',
          )
          : localizedText('平仓模式：正在确认可平仓位', 'Close mode: confirming positions'));
      } else if (closeMode === 'single_long') {
        hintTitle = ui(localizedText(
          `平仓模式：当前仅有多仓，单击订单簿价格后将${CFG.SAFE_MODE ? '填数量' : '平多'}`,
          `Close mode: long position only; clicking an order-book price will ${CFG.SAFE_MODE ? 'fill the quantity' : 'close long'}`,
        ));
      } else if (closeMode === 'single_short') {
        hintTitle = ui(localizedText(
          `平仓模式：当前仅有空仓，单击订单簿价格后将${CFG.SAFE_MODE ? '填数量' : '平空'}`,
          `Close mode: short position only; clicking an order-book price will ${CFG.SAFE_MODE ? 'fill the quantity' : 'close short'}`,
        ));
      } else if (closeMode === 'dual') {
        const action = closeSide === 'LONG' ? '平多' : '平空';
        const englishAction = closeSide === 'LONG' ? 'close long' : 'close short';
        hintTitle = ui(localizedText(
          `平仓模式：双向持仓时单击订单簿价格后将${CFG.SAFE_MODE ? '填数量' : action}`,
          `Close mode: hedged positions; clicking an order-book price will ${CFG.SAFE_MODE ? 'fill the quantity' : englishAction}`,
        ));
      } else {
        hintText = ui(PANEL_COPY.state.noClosablePosition);
        hintTitle = ui(localizedText(
          '平仓模式：当前交易对暂无可平仓位',
          'Close mode: no position to close for this symbol',
        ));
      }
      setElementText(hintEl, hintText);
      if (hintEl.title !== hintTitle) hintEl.title = hintTitle;
    }
    if (decBtn) {
      const decrementDisabled = !numericContextReady || Number(multiplier) <= 1;
      if (decBtn.disabled !== decrementDisabled) decBtn.disabled = decrementDisabled;
    }
    if (incBtn) {
      const incrementDisabled = !numericContextReady;
      if (incBtn.disabled !== incrementDisabled) incBtn.disabled = incrementDisabled;
    }
    if (resetBtn) {
      const resetDisabled = !numericContextReady || Number(multiplier) === 1;
      if (resetBtn.disabled !== resetDisabled) resetBtn.disabled = resetDisabled;
    }
    if (input) {
      const inputDisabled = !numericContextReady;
      if (input.disabled !== inputDisabled) input.disabled = inputDisabled;
      input.style.opacity = input.disabled ? '0.65' : '1';
      input.style.cursor = input.disabled ? 'not-allowed' : 'text';
    }
    if (sideLongBtn) {
      const isOpenMode = tradeMode === 'OPEN';
      const isDisabled = isOpenMode ? false : shouldDisableCloseControl({
        knowsPosition: knowsLong,
        hasPosition: hasLong,
      });
      const isActive = isOpenMode
        ? openSide === 'LONG'
        : closeMode === 'single_long' || (closeMode !== 'single_short' && closeSide === 'LONG');
      const sideLongText = ui(localizedText(isOpenMode ? '开多' : '平多', 'Long'));
      const sideLongTitle = ui(isOpenMode ? PANEL_COPY.side.openLong : PANEL_COPY.side.closeLong);
      setElementText(sideLongBtn, sideLongText);
      if (sideLongBtn.title !== sideLongTitle) sideLongBtn.title = sideLongTitle;
      sideLongBtn.style.order = '0';
      if (sideLongBtn.disabled !== isDisabled) sideLongBtn.disabled = isDisabled;
      if (sideLongBtn.getAttribute('aria-checked') !== String(isActive)) {
        sideLongBtn.setAttribute('aria-checked', String(isActive));
      }
      const desiredTabIndex = isActive ? 0 : -1;
      if (sideLongBtn.tabIndex !== desiredTabIndex) sideLongBtn.tabIndex = desiredTabIndex;
      sideLongBtn.style.boxShadow = isActive && !isDisabled
        ? `inset 0 0 0 1px ${isOpenMode ? 'var(--color-Buy)' : 'var(--color-Sell)'}`
        : 'none';
      sideLongBtn.style.background = isActive
        ? isOpenMode ? 'var(--color-GreenAlpha01)' : 'var(--color-RedAlpha01)'
        : CONTROL_BACKGROUND_COLOR;
      sideLongBtn.style.color = isActive
        ? isOpenMode ? 'var(--color-Buy)' : 'var(--color-Sell)'
        : CONTROL_TEXT_COLOR;
    }
    if (sideShortBtn) {
      const isOpenMode = tradeMode === 'OPEN';
      const isDisabled = isOpenMode ? false : shouldDisableCloseControl({
        knowsPosition: knowsShort,
        hasPosition: hasShort,
      });
      const isActive = isOpenMode
        ? openSide === 'SHORT'
        : closeMode === 'single_short' || (closeMode !== 'single_long' && closeSide === 'SHORT');
      const sideShortText = ui(localizedText(isOpenMode ? '开空' : '平空', 'Short'));
      const sideShortTitle = ui(isOpenMode ? PANEL_COPY.side.openShort : PANEL_COPY.side.closeShort);
      setElementText(sideShortBtn, sideShortText);
      if (sideShortBtn.title !== sideShortTitle) sideShortBtn.title = sideShortTitle;
      sideShortBtn.style.order = '1';
      if (sideShortBtn.disabled !== isDisabled) sideShortBtn.disabled = isDisabled;
      if (sideShortBtn.getAttribute('aria-checked') !== String(isActive)) {
        sideShortBtn.setAttribute('aria-checked', String(isActive));
      }
      const desiredTabIndex = isActive ? 0 : -1;
      if (sideShortBtn.tabIndex !== desiredTabIndex) sideShortBtn.tabIndex = desiredTabIndex;
      sideShortBtn.style.boxShadow = isActive && !isDisabled
        ? `inset 0 0 0 1px ${isOpenMode ? 'var(--color-Sell)' : 'var(--color-Buy)'}`
        : 'none';
      sideShortBtn.style.background = isActive
        ? isOpenMode ? 'var(--color-RedAlpha01)' : 'var(--color-GreenAlpha01)'
        : CONTROL_BACKGROUND_COLOR;
      sideShortBtn.style.color = isActive
        ? isOpenMode ? 'var(--color-Sell)' : 'var(--color-Buy)'
        : CONTROL_TEXT_COLOR;
    }

    // Direction preferences can change during a request; only the captured action owns its indicator.
    for (const [button, side] of [
      [sideLongBtn, tradeMode === 'OPEN' ? '开多' : '平多'],
      [sideShortBtn, tradeMode === 'OPEN' ? '开空' : '平空'],
    ]) {
      if (!button) continue;
      const running = !!singleOrderTask
        && singleOrderPresentation.symbol === getCurrentSymbol()
        && singleOrderPresentation.mode === tradeMode
        && singleOrderPresentation.side === side;
      if (running) {
        if (button.getAttribute('data-jh-action-running') !== 'true') button.setAttribute('data-jh-action-running', 'true');
        if (button.getAttribute('aria-busy') !== 'true') button.setAttribute('aria-busy', 'true');
      } else {
        if (button.hasAttribute('data-jh-action-running')) button.removeAttribute('data-jh-action-running');
        if (button.hasAttribute('aria-busy')) button.removeAttribute('aria-busy');
      }
    }

    syncNativeCloseButtons(tradeMode, rawCloseContext);
    refreshLadderPanel(panel, tradeMode, closeContext);
    refreshOrderbookPrecisionRecommendation(panel);
  }

  /**
   * The panel sits in Binance's trade header in normal flow, so it scrolls with the order form and needs no
   * layout reads. A page without the header (one-way mode, signed out) keeps it parked, hidden, on <body>.
   */
  function positionPanel(panel) {
    syncOrderFormFit();
    const insertionPoint = findTradePanelInsertionPoint(document);
    if (insertionPoint && placeTradePanel(panel, insertionPoint)) {
      panel.style.display = '';
      panelPlacementObserver.watch(panel);
      return true;
    }
    if (panel.parentElement !== document.body) document.body.appendChild(panel);
    panel.style.display = 'none';
    if (!document.hidden && isFuturesTradingPage()) panelPlacementObserver.wait();
    return false;
  }

  function isPanelPositionCurrent(panel) {
    const insertionPoint = findTradePanelInsertionPoint(document);
    return Boolean(
      insertionPoint
      && panel.parentElement === insertionPoint.parent
      && panel.nextElementSibling === insertionPoint.before
    );
  }

  /**
   * React may take the panel out of the page together with a replaced header; the same element, with its
   * listeners and input state, goes back in rather than a second panel being built.
   */
  function ensurePanel() {
    if (panelElement) return panelElement;

    const panel = document.createElement('div');
    panelElement = panel;
    panel.id = PANEL_ID;
    // Set in full because the panel inherits from Binance's form, not from <body>.
    panel.style.boxSizing = 'border-box';
    panel.style.flex = 'none';
    panel.style.margin = '8px 0 0';
    panel.style.fontWeight = '400';
    panel.style.letterSpacing = 'normal';
    panel.style.textAlign = 'left';
    panel.style.whiteSpace = 'normal';
    panel.style.display = 'none';
    panel.style.padding = '8px 10px';
    panel.style.borderRadius = '10px';
    panel.style.background = BINANCE_THEME.surface;
    panel.style.border = `1px solid ${BINANCE_THEME.line}`;
    panel.style.color = BINANCE_THEME.text;
    panel.style.fontSize = '13px';
    panel.style.lineHeight = '18px';
    panel.style.fontFamily = 'BinancePlex, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
    panel.style.boxShadow = 'none';
    const initialStatus = ui(PANEL_COPY.state.idle);
    panel.innerHTML = [
      '<div data-panel-zone="single-order">',
      `<div title="${ui(PANEL_COPY.tooltip.singleOrder)}" style="height:20px;color:${PRIMARY_EMPHASIS_COLOR};font-size:14px;font-weight:${PRIMARY_EMPHASIS_FONT_WEIGHT};line-height:20px;cursor:help;">${ui(PANEL_COPY.section.singleOrder)}</div>`,
      '<div data-panel-group="direction" style="display:flex;align-items:center;justify-content:flex-start;gap:6px;height:32px;overflow:hidden;">',
      `<span id="${MODE_HINT_ID}" style="width:78px;flex:0 0 78px;color:${MUTED_TEXT_COLOR};font-size:13px;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${ui(PANEL_COPY.field.clickOrderbook)}</span>`,
      `<div data-side-selector role="radiogroup" aria-labelledby="${MODE_HINT_ID}" style="box-sizing:border-box;display:grid;grid-template-columns:54px 54px;height:32px;border:1px solid var(--color-InputLine);border-radius:6px;overflow:hidden;background:${CONTROL_BACKGROUND_COLOR};">`,
      `<button id="${SIDE_LONG_ID}" type="button" role="radio" aria-checked="false" style="width:54px;height:30px;padding:0;border:0;border-radius:5px 0 0 5px;background:${CONTROL_BACKGROUND_COLOR};color:${CONTROL_TEXT_COLOR};font-size:14px;font-weight:${CONTROL_FONT_WEIGHT};line-height:30px;cursor:pointer;">${ui(PANEL_COPY.side.long)}</button>`,
      `<button id="${SIDE_SHORT_ID}" type="button" role="radio" aria-checked="false" style="width:54px;height:30px;padding:0;border:0;border-left:1px solid var(--color-InputLine);border-radius:0 5px 5px 0;background:${CONTROL_BACKGROUND_COLOR};color:${CONTROL_TEXT_COLOR};font-size:14px;font-weight:${CONTROL_FONT_WEIGHT};line-height:30px;cursor:pointer;">${ui(PANEL_COPY.side.short)}</button>`,
      '</div>',
      '</div>',
      '<div data-panel-group="multiplier" style="margin-top:8px;">',
      // Sized so the reset button fits the 280px minimum panel width with the zh-CN label.
      '<div data-multiplier-controls style="display:flex;align-items:center;justify-content:flex-start;gap:4px;height:32px;overflow:hidden;">',
      `<label id="${MULTIPLIER_HINT_ID}" for="${INPUT_ID}" style="color:${MUTED_TEXT_COLOR};font-size:13px;line-height:18px;white-space:nowrap;">${ui(PANEL_COPY.field.minimumOrderQuantity)}</label>`,
      `<input id="${INPUT_ID}" type="text" inputmode="numeric" autocomplete="off" spellcheck="false" style="width:52px;height:32px;padding:0 6px;border-radius:8px;border:1px solid ${INPUT_BORDER_COLOR};background:${INPUT_DEFAULT_BG};color:${PRIMARY_EMPHASIS_COLOR};caret-color:${INPUT_FOCUS_COLOR};outline:none;font-size:15px;font-weight:${PRIMARY_EMPHASIS_FONT_WEIGHT};line-height:32px;transition:border-color .16s ease,background-color .16s ease,box-shadow .16s ease;">`,
      `<span style="font-size:13px;font-weight:${CONTROL_FONT_WEIGHT};color:${CONTROL_TEXT_COLOR};">${ui(PANEL_COPY.field.multiplierUnit)}</span>`,
      `<button id="${DEC_ID}" type="button" aria-label="${ui(PANEL_COPY.aria.decrementMultiplier)}" style="width:30px;height:32px;padding:0;border-radius:6px;border:1px solid ${CONTROL_BORDER_COLOR};font-size:18px;line-height:30px;${NEUTRAL_CONTROL_STYLE}">-</button>`,
      `<button id="${INC_ID}" type="button" aria-label="${ui(PANEL_COPY.aria.incrementMultiplier)}" style="width:30px;height:32px;padding:0;border-radius:6px;border:1px solid ${CONTROL_BORDER_COLOR};font-size:18px;line-height:30px;${NEUTRAL_CONTROL_STYLE}">+</button>`,
      `<button id="${RESET_ID}" type="button" aria-label="${ui(PANEL_COPY.aria.resetMultiplier)}" title="${ui(PANEL_COPY.aria.resetMultiplier)}" style="display:flex;align-items:center;justify-content:center;width:30px;height:32px;padding:0;border-radius:6px;border:1px solid ${CONTROL_BORDER_COLOR};${NEUTRAL_CONTROL_STYLE}"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 8a5.5 5.5 0 1 0 1.7-4"/><path d="M2.5 2.5v3h3"/></svg></button>`,
      '</div>',
      '<div data-multiplier-calculation style="display:flex;align-items:center;gap:7px;height:18px;margin-top:4px;overflow:hidden;white-space:nowrap;">',
      `<span data-multiplier-formula-prefix style="flex:0 1 auto;min-width:0;color:${MUTED_TEXT_COLOR};overflow:hidden;text-overflow:ellipsis;"></span>`,
      `<span id="jh-binance-close-qty-final" style="flex:0 0 auto;font-weight:${PRIMARY_EMPHASIS_FONT_WEIGHT};color:${PRIMARY_EMPHASIS_COLOR};"></span>`,
      `<span data-multiplier-constraint-divider aria-hidden="true" style="display:none;flex:0 0 1px;width:1px;height:12px;background:${CONTROL_BORDER_COLOR};"></span>`,
      `<span id="jh-binance-close-qty-min" style="display:none;flex:1 1 auto;min-width:0;color:${MUTED_TEXT_COLOR};overflow:hidden;text-overflow:ellipsis;"></span>`,
      '</div>',
      '</div>',
      '</div>',
      `<div data-panel-group="ladder" style="margin:12px -10px 0;padding:11px 10px 0;border-top:2px solid ${PANEL_DIVIDER_COLOR};">`,
      `<div ${LADDER_HEADER_ATTR} style="display:flex;align-items:center;gap:6px;height:20px;">`,
      `<span id="${LADDER_TITLE_ID}" title="${ui(PANEL_COPY.tooltip.ladder)}" style="flex:0 0 auto;color:${PRIMARY_EMPHASIS_COLOR};font-size:14px;font-weight:${PRIMARY_EMPHASIS_FONT_WEIGHT};line-height:20px;white-space:nowrap;cursor:help;">${ui(PANEL_COPY.section.ladder)}</span>`,
      `<span id="${LADDER_TAKER_OPTIONS_ID}" role="group" aria-label="${ui(PANEL_COPY.section.ladder)}" style="display:flex;gap:4px;flex:1 1 auto;min-width:0;justify-content:flex-end;"></span>`,
      '</div>',
      `<div id="${LADDER_BODY_ID}"></div>`,
      '</div>',
      `<div id="${LADDER_STATUS_ROW_ID}" style="display:flex;align-items:flex-start;min-height:18px;margin-top:6px;visibility:visible;color:${MUTED_TEXT_COLOR};font-size:13px;line-height:18px;overflow:hidden;">`,
      `<span id="${LADDER_STATUS_ID}" title="${initialStatus}" style="flex:1 1 auto;min-width:0;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere;">${initialStatus}</span>`,
      `<button id="${USDT_REBALANCE_ACTION_ID}" type="button" data-usdt-rebalance="true" hidden title="${ui(USDT_REBALANCE_COPY.tooltip)}" style="flex:0 0 auto;height:18px;margin-left:8px;padding:0;border:0;background:transparent;color:var(--color-PrimaryYellow);font-size:13px;font-weight:500;line-height:18px;cursor:pointer;">${ui(PANEL_COPY.action.accountRebalance)}</button>`,
      '</div>',
      `<div id="${AUTOMATIC_USDT_REBALANCE_STATUS_ID}" hidden style="height:18px;margin-top:6px;color:${MUTED_TEXT_COLOR};font-size:13px;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></div>`,
      `<div id="${TRANSFER_WARNING_ID}" role="alert" hidden style="height:18px;margin-top:6px;color:${INPUT_ERROR_COLOR};font-size:13px;font-weight:500;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></div>`,
      `<div id="${CANCEL_FAILURE_ID}" role="alert" hidden style="height:18px;margin-top:6px;color:${INPUT_ERROR_COLOR};font-size:13px;font-weight:500;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></div>`,
      `<div id="${DEPENDENCY_ALERT_ID}" role="alert" hidden style="height:18px;margin-top:6px;color:${INPUT_ERROR_COLOR};font-size:13px;font-weight:500;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:help;"></div>`,
    ].join('');
    panelPositionInvalidated = true;
    document.body.appendChild(panel);

    const input = panel.querySelector(`#${INPUT_ID}`);
    const decBtn = panel.querySelector(`#${DEC_ID}`);
    const incBtn = panel.querySelector(`#${INC_ID}`);
    const resetBtn = panel.querySelector(`#${RESET_ID}`);
    const sideLongBtn = panel.querySelector(`#${SIDE_LONG_ID}`);
    const sideShortBtn = panel.querySelector(`#${SIDE_SHORT_ID}`);
    if (input) {
      const initialContext = getPanelOptionContext();
      input.value = initialContext
        ? loadMultiplier(initialContext.mode, initialContext.symbol, initialContext.precision) || ''
        : '';
      input.addEventListener('focus', () => {
        beginMultiplierEdit();
        applyInputVisualState(input, input.value);
        input.select();
      });
      input.addEventListener('input', () => {
        if (!isMultiplierEditContextCurrent()) {
          stopMultiplierEdit();
          renderPanel();
          return;
        }
        const value = String(input.value || '').replace(/[^\d]/g, '');
        if (input.value !== value) input.value = value;
        if (isValidMultiplier(value)) {
          saveMultiplier(
            value,
            multiplierEditContext.mode,
            multiplierEditContext.symbol,
            multiplierEditContext.precision,
          );
        }
        const symbol = multiplierEditContext.symbol || '-';
        const qtyRuleContext = getPanelQtyRuleContext(symbol !== '-' ? symbol : null, multiplierEditContext.mode);
        refreshComputedInfo(panel, value, qtyRuleContext);
        applyInputVisualState(input, value);
      });
      input.addEventListener('blur', () => {
        const editContext = multiplierEditContext;
        if (!isMultiplierEditContextCurrent(editContext)) {
          stopMultiplierEdit();
          renderPanel();
          return;
        }
        const value = String(input.value || '').trim();
        const normalized = sanitizeMultiplier(value);
        stopMultiplierEdit();
        saveMultiplier(normalized, editContext.mode, editContext.symbol, editContext.precision);
        input.value = normalized;
        applyInputVisualState(input, normalized);
        renderPanel();
      });
      applyInputVisualState(input, input.value);
    }
    if (decBtn) {
      decBtn.addEventListener('click', () => {
        const context = getPanelOptionContext();
        if (!context || !isCurrentObservedSymbol(context.symbol)) return;
        const current = Number(loadMultiplier(context.mode, context.symbol, context.precision));
        if (updateMultiplier(String(Math.max(1, current - 1)), context)) {
          showMultiplierPressFeedback(decBtn);
        }
      });
    }
    if (incBtn) {
      incBtn.addEventListener('click', () => {
        const context = getPanelOptionContext();
        if (!context || !isCurrentObservedSymbol(context.symbol)) return;
        const current = Number(loadMultiplier(context.mode, context.symbol, context.precision));
        if (updateMultiplier(String(current + 1), context)) {
          showMultiplierPressFeedback(incBtn);
        }
      });
    }
    if (resetBtn) {
      // One is the usual multiplier, so a large one can be dropped without retyping the field.
      resetBtn.addEventListener('click', () => {
        const context = getPanelOptionContext();
        if (!context || !isCurrentObservedSymbol(context.symbol)) return;
        if (updateMultiplier('1', context)) showMultiplierPressFeedback(resetBtn);
      });
    }
    if (sideLongBtn) {
      sideLongBtn.addEventListener('click', () => {
        if (getActiveTradeMode() === 'OPEN') {
          updateOpenSide('LONG');
          return;
        }
        updateCloseSide('LONG');
      });
    }
    if (sideShortBtn) {
      sideShortBtn.addEventListener('click', () => {
        if (getActiveTradeMode() === 'OPEN') {
          updateOpenSide('SHORT');
          return;
        }
        updateCloseSide('SHORT');
      });
    }
    const handleSideSelectorKeydown = (event) => {
      const direction = ['ArrowRight', 'ArrowDown'].includes(event.key)
        ? 1
        : ['ArrowLeft', 'ArrowUp'].includes(event.key)
          ? -1
          : 0;
      if (!direction) return;
      const enabledButtons = [sideLongBtn, sideShortBtn].filter((button) => button && !button.disabled);
      if (enabledButtons.length < 2) return;
      const currentIndex = enabledButtons.indexOf(event.currentTarget);
      if (currentIndex < 0) return;
      event.preventDefault();
      const nextButton = enabledButtons[(currentIndex + direction + enabledButtons.length) % enabledButtons.length];
      nextButton.focus();
      nextButton.click();
    };
    sideLongBtn?.addEventListener('keydown', handleSideSelectorKeydown);
    sideShortBtn?.addEventListener('keydown', handleSideSelectorKeydown);
    panel.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const optionBtn = target.closest('[data-ladder-group][data-ladder-value]');
      if (optionBtn) {
        const optionContext = getPanelOptionContext();
        if (!optionContext) return;
        const group = optionBtn.getAttribute('data-ladder-group');
        const value = Number(optionBtn.getAttribute('data-ladder-value'));
        if (group === 'percent' && optionContext.mode === 'OPEN') {
          setLadderOpenPercent(value, optionContext.symbol, optionContext.precision);
        }
        if (group === 'percent' && optionContext.mode === 'CLOSE') {
          setLadderClosePercent(value, optionContext.symbol, optionContext.precision);
        }
        if (group === 'levels') {
          setLadderLevels(value, optionContext.mode, optionContext.symbol, optionContext.precision);
        }
        if (group === 'taker') {
          setLadderTakerPercent(value, optionContext.mode, optionContext.symbol, optionContext.precision);
        }
        if (group === 'step') {
          setLadderStep(value, optionContext.mode, optionContext.symbol, optionContext.precision);
        }
        return;
      }
      const precisionShortcutBtn = target.closest('[data-orderbook-precision-value]');
      if (precisionShortcutBtn) {
        if (precisionShortcutBtn.disabled || precisionShortcutBtn.getAttribute('aria-disabled') === 'true') return;
        selectOrderbookPrecision(precisionShortcutBtn.getAttribute('data-orderbook-precision-value'));
        return;
      }
      const precisionRefreshBtn = target.closest('[data-orderbook-precision-refresh]');
      if (precisionRefreshBtn) {
        if (precisionRefreshBtn.disabled || precisionRefreshBtn.getAttribute('aria-disabled') === 'true') return;
        refreshOrderbookPrecisionSamplesNow();
        return;
      }
      const actionBtn = target.closest('[data-ladder-action]');
      if (actionBtn) {
        if (actionBtn.disabled || actionBtn.getAttribute('aria-disabled') === 'true') return;
        const actionType = actionBtn.getAttribute('data-ladder-action');
        if (event.altKey && getLadderActionSpec(actionType)?.mode === 'CLOSE') {
          startContinuousLadder(actionType);
        } else {
          startLadder(actionType);
        }
        return;
      }
      const stopBtn = target.closest('[data-ladder-stop]');
      if (stopBtn) {
        if (stopBtn.disabled || stopBtn.getAttribute('aria-disabled') === 'true') return;
        stopLadder();
        return;
      }
      const cancelSymbolBtn = target.closest('[data-ladder-cancel-symbol]');
      if (cancelSymbolBtn) {
        if (cancelSymbolBtn.disabled || cancelSymbolBtn.getAttribute('aria-disabled') === 'true') return;
        // A conditional cancel has no dialog, so only a real Option/Alt click may ask for it.
        cancelCurrentSymbolOpenOrders({ autoConfirm: event.isTrusted, includeConditional: event.altKey && event.isTrusted });
        return;
      }
      const rebalanceBtn = target.closest('[data-usdt-rebalance]');
      if (rebalanceBtn) {
        if (rebalanceBtn.disabled || rebalanceBtn.getAttribute('aria-disabled') === 'true') return;
        startUsdtRebalance();
      }
    });

    return panel;
  }

  function depthProfileStatusPresentation() {
    const copyByStatus = {
      connecting: localizedText('连接深度数据', 'Connecting depth'),
      synchronizing: localizedText('同步深度数据', 'Syncing depth'),
      resyncing: localizedText('重新同步深度', 'Resyncing depth'),
      reconnecting: localizedText('重新连接深度', 'Reconnecting depth'),
      failed: localizedText('深度数据不可用', 'Depth unavailable'),
      ready: null,
    };
    const copy = copyByStatus[depthProfileStatus.status];
    if (copy === undefined) throw new Error(`Unknown depth profile status: ${depthProfileStatus.status}`);
    const text = depthProfileStatus.status === 'ready' ? '' : ui(copy);
    const title = depthProfileStatus.detail
      ? `${text}: ${depthProfileStatus.detail}`
      : text;
    return { text, title };
  }

  function getCurrentDepthProfilePrice() {
    const node = Array.from(document.querySelectorAll('.tradew-tradelist .price.emit-price'))
      .find((candidate) => isVisibleElement(candidate));
    const price = parsePrice(node);
    return price == null ? null : Number(price);
  }

  function renderDepthProfileUi() {
    if (!depthProfileView?.isConnected) return;
    const geometry = getTradingViewDepthProfileGeometry(depthProfileFrame);
    if (!geometry) {
      clearDepthProfile(depthProfileView);
      scheduleDepthProfileSync();
      return;
    }
    paintDepthProfileUi(geometry);
  }

  /** Reuse geometry only within this synchronous paint; the next frame samples the native scale again. */
  function paintDepthProfileUi(geometry) {
    setDepthProfileGeometry(depthProfileView, geometry);
    const status = depthProfileStatusPresentation();
    setDepthProfileViewState(depthProfileView, {
      expanded: depthProfileEnabled,
      expandedLabel: ui(localizedText('隐藏深度剖面', 'Hide depth profile')),
      collapsedLabel: ui(localizedText('深', 'D')),
      status: status.text,
      statusTitle: status.title,
    });
    if (depthProfileEnabled && depthProfileData) {
      renderDepthProfile(
        depthProfileView,
        depthProfileData,
        geometry,
        getCurrentDepthProfilePrice(),
      );
    } else {
      clearDepthProfile(depthProfileView);
    }
  }

  function scheduleDepthProfileRender() {
    if (depthProfileRenderQueued) return;
    depthProfileRenderQueued = true;
    window.requestAnimationFrame(() => {
      depthProfileRenderQueued = false;
      renderDepthProfileUi();
    });
  }

  function stopDepthProfileSession() {
    depthProfileSession?.stop();
    depthProfileSession = null;
  }

  function stopDepthProfileObserver() {
    depthProfileObserver?.disconnect();
    depthProfileObserver = null;
    depthProfileObserverRoot = null;
  }

  function removeDepthProfileRuntimeView() {
    removeDepthProfileView(document);
    depthProfileView = null;
    depthProfileFrame = null;
  }

  function scheduleDepthProfileSync() {
    if (depthProfileSyncQueued) return;
    depthProfileSyncQueued = true;
    window.requestAnimationFrame(() => {
      depthProfileSyncQueued = false;
      syncDepthProfile();
    });
  }

  function ensureDepthProfileObserver() {
    const visibleRoots = Array.from(document.querySelectorAll('.chart-widget-root'))
      .filter((root) => root.getClientRects().length > 0);
    const root = visibleRoots.length === 1 ? visibleRoots[0] : null;
    if (!root) {
      stopDepthProfileObserver();
      return;
    }
    if (depthProfileObserver && depthProfileObserverRoot === root && root.isConnected) return;
    stopDepthProfileObserver();
    depthProfileObserverRoot = root;
    depthProfileObserver = new MutationObserver(scheduleDepthProfileSync);
    depthProfileObserver.observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'style'],
    });
  }

  function startDepthProfileSession(symbol) {
    let session = null;
    session = createDepthProfileSession({
      symbol,
      source: nativeDepthSource,
      onProfile(profile) {
        if (depthProfileSession !== session || getCurrentSymbol() !== symbol) return;
        depthProfileData = profile;
        depthProfileStatus = { status: 'ready', detail: '' };
        scheduleDepthProfileRender();
      },
      onStatus(status) {
        if (depthProfileSession !== session || getCurrentSymbol() !== symbol) return;
        depthProfileStatus = status;
        if (status.status !== 'ready') depthProfileData = null;
        if (status.status === 'failed') depthProfileFailedSymbol = symbol;
        scheduleDepthProfileRender();
      },
    });
    depthProfileSession = session;
    session.start();
  }

  function syncDepthProfile() {
    if (document.hidden || !isFuturesTradingPage()) {
      stopDepthProfileSession();
      removeDepthProfileRuntimeView();
      return;
    }
    ensureDepthProfileObserver();
    let target;
    let geometry;
    try {
      target = findDepthProfileHost(document);
      geometry = target ? getTradingViewDepthProfileGeometry(target.frame) : null;
    } catch (error) {
      stopDepthProfileSession();
      removeDepthProfileRuntimeView();
      err('depth profile host discovery failed:', error);
      return;
    }
    if (!target || !geometry) {
      stopDepthProfileSession();
      removeDepthProfileRuntimeView();
      return;
    }

    depthProfileFrame = target.frame;
    depthProfileView = ensureDepthProfileView(document, target.host, {
      onToggle() {
        depthProfileEnabled = !depthProfileEnabled;
        localStorage.setItem(DEPTH_PROFILE_ENABLED_KEY, depthProfileEnabled ? '1' : '0');
        if (depthProfileEnabled) depthProfileFailedSymbol = null;
        else {
          stopDepthProfileSession();
          depthProfileData = null;
          depthProfileStatus = { status: 'connecting', detail: '' };
        }
        syncDepthProfile();
      },
    });
    paintDepthProfileUi(geometry);
    if (!depthProfileEnabled) return;

    const symbol = getCurrentSymbol();
    if (!symbol) return;
    if (depthProfileSession?.symbol !== symbol) stopDepthProfileSession();
    if (depthProfileFailedSymbol === symbol) return;
    if (!depthProfileSession || !depthProfileSession.isActive()) {
      depthProfileData = null;
      depthProfileStatus = { status: 'connecting', detail: '' };
      startDepthProfileSession(symbol);
    }
  }

  function removePanel() {
    panelPlacementObserver.stop();
    panelElement?.remove();
    panelElement = null;
    ladderPanelBodySignature = '';
    panelPositionInvalidated = true;
  }

  function pauseForNonTradingPage() {
    stopOrderbookDots();
    signedOutRenderSince = null;
    accountOrdersTabMissingSince = null;
    tradeQuantityTestIdsMissingSince = null;
    depthProfileGeometryMissingSince = null;
    requestHeadersMissingSince = null;
    transferIconMissingSince = null;
    clearCancelNoOrdersFeedback();
    removeLegendLink(document);
    cancelCurrentSymbolOpenOrdersBlocksLadderActions = false;
    removePanel();
    removeDepthProfileRuntimeView();
    stopTradingTimers();
    invalidateTradeButtonCache();
    lastDisplayCloseState = null;
  }

  function renderPanel() {
    if (!isFuturesTradingPage()) {
      pauseForNonTradingPage();
      return;
    }
    ensureTradeModeTabObserver();
    ensureAccountPositionObserver();
    ensureOrderbookPrecisionObserver();
    ensureOrderTypeTabs();
    resumePendingLadderDefaults();
    restoreModePrecision();
    const panel = ensurePanel();
    const input = panel.querySelector(`#${INPUT_ID}`);
    const symbol = getCurrentSymbol() || '-';
    if (symbol !== '-' && needsRulesRefresh()) {
      refreshRules().then((table) => { if (table) scheduleRenderPanel(); });
    }
    const optionContext = getPanelOptionContext();
    const storedMultiplier = optionContext
      ? loadMultiplier(optionContext.mode, optionContext.symbol, optionContext.precision)
      : null;
    if (input && !isEditingMultiplier && input.value !== storedMultiplier) {
      input.value = storedMultiplier || '';
    }
    const multiplier = input
      ? String((isEditingMultiplier ? input.value : storedMultiplier) || '').trim()
      : storedMultiplier || '';
    const qtyRuleContext = getPanelQtyRuleContext(symbol !== '-' ? symbol : null, getActiveTradeMode());
    refreshComputedInfo(panel, multiplier, qtyRuleContext);
    if (input) {
      applyInputVisualState(input, multiplier);
    }
    if (panelPositionInvalidated || !isPanelPositionCurrent(panel)) {
      if (positionPanel(panel)) panelPositionInvalidated = false;
    }
  }

  function scheduleRenderPanel(options = {}) {
    const followUpMs = Number(options.followUpMs) > 0 ? Number(options.followUpMs) : 0;
    if (!renderPanelQueued) {
      renderPanelQueued = true;
      window.requestAnimationFrame(() => {
        renderPanelQueued = false;
        renderPanel();
      });
    }
    if (followUpMs > 0) {
      window.clearTimeout(renderPanelFollowUpTimer);
      renderPanelFollowUpTimer = window.setTimeout(() => {
        renderPanel();
      }, followUpMs);
    }
  }

  function clearTradeUiMutationWait() {
    if (tradeUiMutationObserver) {
      tradeUiMutationObserver.disconnect();
      tradeUiMutationObserver = null;
    }
    if (tradeUiMutationTimeout) {
      window.clearTimeout(tradeUiMutationTimeout);
      tradeUiMutationTimeout = 0;
    }
    if (tradeUiMutationDebounceTimer) {
      window.clearTimeout(tradeUiMutationDebounceTimer);
      tradeUiMutationDebounceTimer = 0;
    }
  }

  function waitForTradeUiMutation(options = {}) {
    const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 500;
    clearTradeUiMutationWait();
    if (!document.body) {
      scheduleRenderPanel({ followUpMs: timeoutMs });
      return;
    }

    tradeUiMutationObserver = new MutationObserver((allMutations) => {
      // The panel's buttons would otherwise match the added-node `button` check in mutationTouchesTradeUi.
      const mutations = allMutations.filter(mutation => !isPanelMutation(mutation, PANEL_ID));
      const closeQuantityChanged = mutations.some(mutationTouchesCloseQuantity);
      let matched = false;
      for (const mutation of mutations) {
        if (mutationTouchesTradeUi(mutation)) { matched = true; break; }
      }
      if (!matched) return;
      invalidateTradeButtonCache();
      let confirmedCloseSnapshot = false;
      if (
        closeQuantityChanged
        && closeGuard
        && closeGuard.symbol === getCurrentSymbol()
        && !closeGuard.snapshotReady
        && getActiveTradeMode() === 'CLOSE'
        && findCloseLongButton()
        && findCloseShortButton()
      ) {
        closeGuard.snapshotReady = true;
        confirmedCloseSnapshot = true;
      }
      panelPositionInvalidated = true;

      if (confirmedCloseSnapshot) {
        window.clearTimeout(tradeUiMutationDebounceTimer);
        tradeUiMutationDebounceTimer = 0;
        scheduleRenderPanel();
        return;
      }

      // 防抖：React 可能短时间内触发多批 mutation，
      // 合并为一次 scheduleRenderPanel 调用。
      window.clearTimeout(tradeUiMutationDebounceTimer);
      tradeUiMutationDebounceTimer = window.setTimeout(() => {
        tradeUiMutationDebounceTimer = 0;
        scheduleRenderPanel();
      }, 50);
    });

    const mutationRoot = getTradeMutationRoot();
    if (!mutationRoot) {
      scheduleRenderPanel({ followUpMs: timeoutMs });
      return;
    }

    tradeUiMutationObserver.observe(mutationRoot, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['aria-selected', 'disabled', 'aria-disabled', 'class', 'value'],
    });

    // 窗口期结束后断开 observer。
    tradeUiMutationTimeout = window.setTimeout(() => {
      clearTradeUiMutationWait();
      scheduleRenderPanel();
    }, timeoutMs);
  }

  function handleTradeModeTabTransition(tab, isEnteringClose, isEnteringOpen, source) {
    if (!isEnteringClose && !isEnteringOpen) return false;
    if (source === 'mutation') currentPrecisionPreferenceContext();
    stopMultiplierEdit();
    if (isEnteringClose) {
      invalidateTradeButtonCache();
      closeGuard = {
        symbol: getCurrentSymbol(),
        expiresAt: Date.now() + 500,
        snapshotReady: false,
      };
    }
    if (isEnteringOpen) {
      invalidateTradeButtonCache();
      const reset = () => queueAutoOpenLeveragePositionCheck(source, { resetIfFlat: true });
      if (source === 'click') window.requestAnimationFrame(reset);
      else reset();
    }
    const apply = () => applyCachedCloseUiState();
    if (source === 'click') window.requestAnimationFrame(apply);
    else apply();
    scheduleRenderPanel();
    waitForTradeUiMutation();
    return true;
  }

  function getTradeModeObserverRoot() {
    const activeTab = getActiveTradeTab();
    return (
      activeTab?.closest('#position-direction, .bn-tabs__buySell') ||
      activeTab?.parentElement ||
      document.querySelector('#position-direction') ||
      document.querySelector('.bn-tabs__buySell') ||
      document.querySelector('[role="tab"].bn-tab__buySell')?.parentElement ||
      null
    );
  }

  function stopTradeModeTabObserver() {
    if (tradeModeTabObserver) {
      tradeModeTabObserver.disconnect();
      tradeModeTabObserver = null;
    }
    tradeModeTabObserverRoot = null;
  }

  function ensureTradeModeTabObserver() {
    if (document.hidden) return;
    const root = getTradeModeObserverRoot();
    if (!root) {
      stopTradeModeTabObserver();
      return;
    }
    if (tradeModeTabObserver && tradeModeTabObserverRoot === root && root.isConnected) return;

    stopTradeModeTabObserver();
    tradeModeTabObserverRoot = root;
    tradeModeTabObserver = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type !== 'attributes' || mutation.attributeName !== 'aria-selected') continue;
        if (!isTradeModeTab(mutation.target)) continue;
        const isSelected = mutation.target.getAttribute('aria-selected') === 'true';
        const mode = parseTradeModeLabel(mutation.target.textContent);
        const isEnteringClose = isSelected && mode === 'CLOSE';
        const isEnteringOpen = isSelected && mode === 'OPEN';
        if (handleTradeModeTabTransition(mutation.target, isEnteringClose, isEnteringOpen, 'mutation')) return;
      }
    });
    tradeModeTabObserver.observe(root, {
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-selected'],
    });
  }

  function installUiSyncObservers() {
    document.addEventListener('click', rememberNativePrecisionClick, true);
    document.addEventListener('click', (event) => {
      const tab = event.target instanceof Element ? event.target.closest('[role="tab"]') : null;
      if (!isTradeModeTab(tab)) return;
      // 仅在从非 CLOSE 状态切入平仓 tab 时开启 guard（重复点击已选中的平仓 tab 不触发）
      const mode = parseTradeModeLabel(tab.textContent);
      const isEnteringClose = mode === 'CLOSE' && tab.getAttribute('aria-selected') !== 'true';
      const isEnteringOpen = mode === 'OPEN' && tab.getAttribute('aria-selected') !== 'true';
      handleTradeModeTabTransition(tab, isEnteringClose, isEnteringOpen, 'click');
      ensureTradeModeTabObserver();
    }, true);

    const startObserve = () => {
      ensureTradeModeTabObserver();
      window.setTimeout(ensureTradeModeTabObserver, 1000);
    };

    if (document.body) {
      startObserve();
    } else {
      window.addEventListener('DOMContentLoaded', startObserve, { once: true });
    }
  }

  function resolveTargetQty(tradeMode, priceOverride) {
    const symbol = getCurrentSymbol();
    const precision = readCurrentOrderbookPrecisionValue();
    if (!precision) throw new Error('未识别价格精度');
    const qtyRuleContext = getQtyRuleContext(symbol, tradeMode, priceOverride);
    if (qtyRuleContext.status !== 'ready' || !qtyRuleContext.effectiveMinQty) {
      // 规则未就绪时触发加载，下次点击即可命中缓存
      if (symbol && needsRulesRefresh()) refreshRules();
      return null;
    }
    const multiplier = loadMultiplier(tradeMode, symbol, precision);
    const qty = multiplyDecimalByInt(qtyRuleContext.effectiveMinQty, multiplier);
    if (!qty) return null;
    return {
      qty,
      source: `MULTIPLIER(${multiplier}x @ ${qtyRuleContext.effectiveMinQty})`,
      symbol,
      precision,
      rule: qtyRuleContext,
    };
  }

  /**
   * The click quantity of an order that executes at market (see resolveMarketClickQty): a market click,
   * or a market conditional order, whose trigger is one more price it can be valued at. Returns null
   * while the rules load, { reason } when it cannot be placed, or the quantity plan.
   */
  function resolveMarketClickPlan(mode, extraPrices) {
    const symbol = getCurrentSymbol();
    const precision = readCurrentOrderbookPrecisionValue();
    if (!precision) throw new Error('未识别价格精度');
    const rules = getCachedRules(symbol);
    if (!rules) {
      if (symbol && needsRulesRefresh()) refreshRules();
      return null;
    }
    let prices = [];
    if (mode === 'OPEN') {
      const valuation = readMarketValuationPrices();
      if (valuation.skipReason) return { reason: valuation.skipReason };
      prices = [...extraPrices, ...valuation.prices];
    }
    const multiplier = loadMultiplier(mode, symbol, precision);
    const result = resolveMarketClickQty({ mode, multiplier, rules, prices });
    if (result.reason) return { reason: result.reason };
    return { qty: result.qty, source: `MULTIPLIER(${multiplier}x @ ${result.unitQty})`, symbol, precision, rule: null };
  }

  /** A market order fills at once, so an unknown outcome holds further market clicks while it can still be proven. */
  const MARKET_CLICK_UNRESOLVED_HOLD_MS = 15000;
  const reportMarketFormBreak = reportDependencyBreak('market-form');
  const MARKET_FORM_OPTION_COPY = Object.freeze({
    slippageTolerance: ['滑点容差', 'slippage tolerance'],
    takeProfitStopLoss: ['止盈/止损', 'TP/SL'],
  });

  /** Why a market click is refused before it starts, or null. */
  function readMarketClickRefusal(symbol) {
    if (marketFormLeftByLadder) {
      return localizedText(
        '单击下单未执行：阶梯吃单后表单停在市价，请先手动选择下单类型',
        'Single order not placed: a ladder left the form on Market; choose the order type yourself first',
      );
    }
    const unresolved = unresolvedMarketClick;
    if (!unresolved) return null;
    const proven = unresolved.clientOrderId !== null && takerOrderEvidence.get(unresolved.clientOrderId)?.seen === true;
    if (proven || performance.now() >= unresolved.until || unresolved.symbol !== symbol) {
      unresolvedMarketClick = null;
      return null;
    }
    return localizedText(
      '单击下单未执行：上一笔市价单结果未确认，请先核对当前委托和历史成交',
      'Single order not placed: the previous market order is unconfirmed; check Open Orders and Trade History first',
    );
  }

  /** The Market form's option checkboxes by mode (NVDAUSDT, 2026-12-18): closing has no 止盈/止损. */
  const MARKET_FORM_REQUIRED_OPTIONS = Object.freeze({
    OPEN: Object.freeze(['slippageTolerance', 'takeProfitStopLoss']),
    CLOSE: Object.freeze(['slippageTolerance']),
  });

  /**
   * The market form's 滑点容差 and 止盈/止损 checkboxes add fields the click did not plan (and TP/SL may
   * use another endpoint), so the mode's checkboxes must be found, and none may be checked.
   */
  function assertMarketFormOptionsUnchecked(mode) {
    const root = findTradeInputs({ requirePrice: false })?.root;
    const states = root ? readTradeFormOptionStates(root, { panelId: PANEL_ID, isVisibleElement }) : null;
    const missing = states ? MARKET_FORM_REQUIRED_OPTIONS[mode].filter(key => states[key] === null) : ['form'];
    if (missing.length) {
      reportMarketFormBreak({ reason: 'form-options', detail: `not found exactly once: ${missing.join(', ')}` });
      throw createTerminalLadderError('未识别市价单表单选项，已停止', 'Market form options not recognized; stopped');
    }
    const checked = Object.keys(MARKET_FORM_OPTION_COPY).filter(key => states[key] === true);
    if (checked.length) {
      throw createTerminalLadderError(
        `请先取消勾选${checked.map(key => MARKET_FORM_OPTION_COPY[key][0]).join('、')}`,
        `Clear ${checked.map(key => MARKET_FORM_OPTION_COPY[key][1]).join(' and ')} first`,
      );
    }
  }

  /**
   * Settles a market click whose acknowledgement failed. A dialog that appeared while no request left the
   * page is holding the order and is never confirmed. Otherwise, unless Binance clearly rejected it, the
   * order may exist: the account stream can prove it within five seconds; without that proof the original
   * unconfirmed error stands and further market clicks are held. Returns true when the order is proven.
   */
  async function settleFailedMarketClick(capture, acknowledgementError, dialogsBeforeClick, symbol) {
    if (isConfirmedTakerRejection(capture)) throw acknowledgementError;
    unresolvedMarketClick = { symbol, clientOrderId: capture.clientOrderId, until: performance.now() + MARKET_CLICK_UNRESOLVED_HOLD_MS };
    if (capture.clientOrderId === null && getVisibleDialogs().some(dialog => !dialogsBeforeClick.has(dialog))) {
      throw createTerminalLadderError(
        '下单后出现确认弹窗，未自动确认，已停止',
        'A confirmation dialog appeared after the order; it was not confirmed and the click stopped',
        acknowledgementError,
      );
    }
    if (capture.clientOrderId !== null
      && await waitForTakerOrderEvidence(capture.clientOrderId, TAKER_OUTCOME_EVIDENCE_TIMEOUT_MS, null)) {
      unresolvedMarketClick = null;
      logTaker('market click acknowledgement resolved by account stream', { symbol, clientOrderId: capture.clientOrderId });
      return true;
    }
    throw acknowledgementError;
  }

  const reportConditionalFormBreak = reportDependencyBreak('conditional-form');
  const CONDITIONAL_FORM_POLL_MS = 50;

  async function pollConditionalForm(read, timeoutMs) {
    const deadline = performance.now() + timeoutMs;
    for (;;) {
      const value = read();
      if (value) return value;
      if (performance.now() >= deadline) return null;
      await delay(CONDITIONAL_FORM_POLL_MS);
    }
  }

  function readConditionalFormRoot() {
    const root = findTradeInputs({ priceField: 'none' })?.root;
    if (!root) throw new Error('未能确定唯一的当前交易表单输入框');
    return root;
  }

  function readConditionalSelects() {
    const selects = findConditionalFormSelects(readConditionalFormRoot(), { panelId: PANEL_ID, isVisibleElement });
    return selects.ok ? selects : null;
  }

  function requireConditionalSelects() {
    const selects = findConditionalFormSelects(readConditionalFormRoot(), { panelId: PANEL_ID, isVisibleElement });
    if (selects.ok) return selects;
    reportConditionalFormBreak({ reason: 'form-selects', detail: selects.detail });
    throw createTerminalLadderError('未识别条件委托表单，已停止', 'Conditional form not recognized; stopped');
  }

  function assertConditionalTakeProfitStopLossUnchecked() {
    if (isConditionalTakeProfitStopLossChecked(readConditionalFormRoot(), { panelId: PANEL_ID, isVisibleElement })) {
      throw createTerminalLadderError('请先取消勾选止盈/止损', 'Clear the TP/SL option first');
    }
  }

  /**
   * Chooses one value of a conditional form select through Binance's own select: open it, pick the
   * option by its text, and wait until the select shows it. A list that never opens or a pick that
   * never shows fails this click only; an open list without the option is a structure change.
   */
  async function chooseConditionalSelectValue(selectKey, labels) {
    const combobox = requireConditionalSelects()[selectKey];
    if (matchesBinancePageText(readConditionalSelectValue(combobox), labels)) return;
    const trigger = findConditionalSelectTrigger(combobox);
    if (!trigger) {
      reportConditionalFormBreak({ reason: 'select-trigger', detail: `${selectKey} select has no .bn-select-trigger` });
      throw createTerminalLadderError('未识别条件委托表单，已停止', 'Conditional form not recognized; stopped');
    }
    trigger.click();
    const listed = await pollConditionalForm(() => {
      const current = readConditionalSelects()?.[selectKey];
      return current ? findConditionalSelectOption(current, labels, { isVisibleElement }) : null;
    }, TRADE_UI_STATE_TIMEOUT_MS);
    if (!listed) {
      throw createTerminalLadderError('条件委托下拉框未打开，已停止', 'The conditional form select did not open; stopped');
    }
    if (!listed.option) {
      reportConditionalFormBreak({
        reason: 'select-option',
        detail: `${selectKey} list has ${listed.matches} options labelled ${labels.join('/')}; expected 1`,
      });
      trigger.click();
      throw createTerminalLadderError('未识别条件委托表单，已停止', 'Conditional form not recognized; stopped');
    }
    listed.option.click();
    const chosen = await pollConditionalForm(() => {
      const current = readConditionalSelects()?.[selectKey];
      return current && matchesBinancePageText(readConditionalSelectValue(current), labels);
    }, TRADE_UI_STATE_TIMEOUT_MS);
    invalidateTradeButtonCache();
    if (!chosen) {
      throw createTerminalLadderError('条件委托选项未生效，已停止', 'The conditional form option did not apply; stopped');
    }
  }

  /** A click on Conditional places a market order at its trigger, triggered by the last price. */
  async function prepareConditionalMarketForm() {
    assertConditionalTakeProfitStopLossUnchecked();
    await chooseConditionalSelectValue('priceType', BINANCE_PAGE_TEXT.conditionalForm.priceType.MARKET);
    await chooseConditionalSelectValue('triggerType', BINANCE_PAGE_TEXT.conditionalForm.triggerType.LAST);
  }

  function assertConditionalMarketFormReady(triggerPrice, qty) {
    assertConditionalTakeProfitStopLossUnchecked();
    const selects = requireConditionalSelects();
    if (!matchesBinancePageText(readConditionalSelectValue(selects.priceType), BINANCE_PAGE_TEXT.conditionalForm.priceType.MARKET)
      || !matchesBinancePageText(readConditionalSelectValue(selects.triggerType), BINANCE_PAGE_TEXT.conditionalForm.triggerType.LAST)) {
      throw createTerminalLadderError('提交前条件委托已不是最新价触发的市价单，已停止', 'The conditional form is no longer a last-price market order; stopped');
    }
    const inputs = findTradeInputs({ priceField: 'trigger' });
    assertSubmittedPriceMatchesExpectedPrice(triggerPrice, inputs?.priceInput.value || '', '触发价');
    assertSubmittedQtyMatchesExpectedQty(qty, inputs?.qtyInput.value || '', '目标量');
  }

  // The user's own order-type choice ends the hold a ladder set by leaving the form on Market.
  document.addEventListener('click', (event) => {
    if (!marketFormLeftByLadder || !event.isTrusted) return;
    const target = event.target;
    const orderTypeTab = target.closest?.('[role="tab"][data-tab-key]');
    if ((orderTypeTab && !isTradeModeTab(orderTypeTab))
      || target.closest?.(`[${ORDER_TYPE_SLOT_ATTR}],[${ORDER_TYPE_CONDITIONAL_BUTTON_ATTR}],[role="option"]`)) {
      marketFormLeftByLadder = false;
    }
  }, true);

  // 使用捕获阶段监听，避免页面内部在冒泡阶段 stopPropagation 导致价格点击事件丢失
  document.addEventListener('click', async (e) => {
    try {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const priceNode = findClickedPriceNode(e.target);
      if (!priceNode) return;
      // 忽略脚本触发的程序化 click，避免日志噪音
      if (!e.isTrusted) return;
      if (performance.now() < orderbookClicksIgnoredUntil) {
        setLadderStatus(localizedText("单击下单未执行：确认弹窗刚自动关闭", "Single order not placed: a dialog was just confirmed automatically"));
        return;
      }
      const clickedSymbol = getCurrentSymbol();
      if (!isCurrentObservedSymbol(clickedSymbol)) {
        warn('交易对正在切换，已忽略本次点击');
        setLadderStatus(localizedText("单击下单未执行：交易对正在切换", "Single order not placed: symbol is changing"));
        return;
      }
      if (getActiveTradeMode() === 'CLOSE' && !isCloseSnapshotReady(clickedSymbol)) {
        warn('仓位确认中');
        setLadderStatus(localizedText("单击下单未执行：仓位确认中", "Single order not placed: confirming positions"));
        return;
      }

      if (CFG.DEBUG) {
        log('命中订单簿价格 click', {
          targetClass: e.target?.className || '',
          targetText: (e.target?.textContent || '').trim().slice(0, 24),
        });
      }

      const now = Date.now();
      const clickedAt = performance.now();
      if (CFG.COOLDOWN_MS > 0 && now - lastTs < CFG.COOLDOWN_MS) {
        if (CFG.DEBUG) warn('跳过：cooldown');
        return;
      }
      const clickedPrice = parsePrice(priceNode);
      if (!clickedPrice) {
        if (CFG.DEBUG) warn('跳过：价格解析失败');
        return;
      }

      // Conditional places a market order triggered at the clicked price, and Market a market order that
      // ignores it; other types have no click order.
      const orderType = getCurrentOrderType();
      const isConditionalClick = orderType === BINANCE_CONDITIONAL_ORDER_TYPE;
      const isMarketClick = orderType === MARKET_ORDER_TYPE;
      if (orderType !== 'LIMIT' && orderType !== BINANCE_POST_ONLY_ORDER_TYPE && !isConditionalClick && !isMarketClick) {
        setLadderStatus(localizedText(
          '单击下单未执行：请先切到只做 Maker、限价、市价或条件委托',
          'Single order not placed: switch to Post Only, Limit, Market or Conditional first',
        ));
        return;
      }
      const marketClickRefusal = isMarketClick ? readMarketClickRefusal(clickedSymbol) : null;
      if (marketClickRefusal) {
        setLadderStatus(marketClickRefusal);
        return;
      }

      // The Conditional form's price inputs are not the limit form's, so only its quantity input is required here.
      const qtyInput = isConditionalClick ? findTradeInputs({ priceField: 'none' })?.qtyInput : findQtyInput();
      if (!qtyInput) {
        warn('未找到数量输入框');
        setLadderStatus(localizedText("单击下单未执行：未找到数量输入框", "Single order not placed: quantity input not found"));
        return;
      }
      // The conditional form shows its trigger input only after the click has chosen 市价; Market has none.
      if (!isConditionalClick && !isMarketClick && !findPriceInput()) {
        warn('未找到价格输入框');
        setLadderStatus(localizedText("单击下单未执行：未找到价格输入框", "Single order not placed: price input not found"));
        return;
      }

      const action = resolveTradeAction();
      if (!action || !action.button) {
        const message = `未找到可用${getActiveTradeMode() === 'OPEN' ? '开仓' : '平仓'}动作`;
        warn(message);
        setLadderStatus(localizedText(
          `单击下单未执行：${message}`,
          `Single order not placed: no available ${getActiveTradeMode() === 'OPEN' ? 'open' : 'close'} action`,
        ));
        return;
      }

      const qtyPlan = isConditionalClick || isMarketClick
        ? resolveMarketClickPlan(action.mode, isConditionalClick ? [clickedPrice] : [])
        : resolveTargetQty(action.mode, clickedPrice);
      if (qtyPlan?.reason) {
        const [zhReason, enReason] = MARKET_QTY_REJECTION_COPY[qtyPlan.reason];
        setLadderStatus(localizedText(`单击下单未执行：${zhReason}`, `Single order not placed: ${enReason}`));
        return;
      }
      if (!qtyPlan || !qtyPlan.qty) {
        warn('未找到可用数量来源（数量倍率/有效最小量）');
        const clickSymbol = getCurrentSymbol();
        const reason = getCachedRules(clickSymbol) ? 'loading' : getRulesUnavailableReason(clickSymbol);
        setLadderStatus(reason === 'missing'
          ? localizedText("单击下单未执行：交易规则中无此合约", "Single order not placed: no exchange rules for this contract")
          : reason === 'invalid'
            ? localizedText("单击下单未执行：此合约交易规则无效", "Single order not placed: exchange rules for this contract are invalid")
            : localizedText("单击下单未执行：数量规则读取中", "Single order not placed: loading quantity rules"));
        return;
      }
      if (ladderTask || continuousLadderTask || cancelCurrentSymbolOpenOrdersTask || singleOrderTask) {
        return;
      }
      lastTs = now;
      let singleOrderLockAcquired = false;
      const actionLabel = {
        开多: PANEL_COPY.side.openLong,
        开空: PANEL_COPY.side.openShort,
        平多: PANEL_COPY.side.closeLong,
        平空: PANEL_COPY.side.closeShort,
      }[action.side];
      const zhAction = isConditionalClick ? `条件${action.side}` : isMarketClick ? `市价${action.side}` : action.side;
      const enAction = isConditionalClick
        ? `Conditional ${formatLocalizedText(actionLabel, 'en')}`
        : isMarketClick ? `Market ${formatLocalizedText(actionLabel, 'en')}` : formatLocalizedText(actionLabel, 'en');
      const zhOrder = isConditionalClick ? `触发 ${clickedPrice} × ${qtyPlan.qty}`
        : isMarketClick ? `数量 ${qtyPlan.qty}` : `${clickedPrice} × ${qtyPlan.qty}`;
      const enOrder = isConditionalClick ? `trigger ${clickedPrice} × ${qtyPlan.qty}`
        : isMarketClick ? `qty ${qtyPlan.qty}` : `${clickedPrice} × ${qtyPlan.qty}`;
      setLadderStatus(localizedText(
        `单击${zhAction}准备中`,
        `${enAction} single order preparing`,
      ));
      singleOrderPresentation = Object.freeze({ symbol: qtyPlan.symbol, mode: action.mode, side: action.side });
      singleOrderTask = withAccountOperationLock('shared', async () => {
        singleOrderLockAcquired = true;
        invalidateUsdtRebalanceEligibility();
        const assertClickedContext = () => {
          const currentSymbol = getCurrentSymbol();
          if (!isCurrentObservedSymbol(qtyPlan.symbol)) {
            const clickedBaseAsset = formatStatusBaseAsset(qtyPlan.symbol);
            const currentBaseAsset = currentSymbol ? formatStatusBaseAsset(currentSymbol) : '未知';
            throw new Error(`交易对已变化，点击时 ${clickedBaseAsset}，当前 ${currentBaseAsset}`);
          }
          if (getActiveTradeMode() !== action.mode) {
            throw new Error('开仓/平仓模式已变化，已停止提交');
          }
          if (readCurrentOrderbookPrecisionValue() !== qtyPlan.precision) {
            throw new Error('价格精度已变化，已停止提交');
          }
          if (getCurrentOrderType() !== orderType) {
            throw new Error('下单类型已变化，已停止提交');
          }
        };
        // The lock is granted in a later task; never write the clicked values into another contract's form.
        assertClickedContext();
        if (isConditionalClick) {
          await prepareConditionalMarketForm();
          assertClickedContext();
        }
        if (isMarketClick) assertMarketFormOptionsUnchecked(action.mode);
        if (isMarketClick) {
          // A market form has no price input; syncTradeInputs refuses one that shows a price input.
          await syncTradeInputs(null, qtyPlan.qty, { includePrice: false, qtyLabel: '目标量' });
        } else {
          await syncTradeInputs(clickedPrice, qtyPlan.qty, isConditionalClick
            ? { priceField: 'trigger', priceLabel: '触发价', qtyLabel: '目标量' }
            : { priceLabel: '点击价', qtyLabel: '目标量' });
        }
        assertClickedContext();
        if (isConditionalClick) assertConditionalMarketFormReady(clickedPrice, qtyPlan.qty);
        if (isMarketClick) {
          assertMarketFormOptionsUnchecked(action.mode);
          assertSubmittedQtyMatchesExpectedQty(qtyPlan.qty, findTradeInputs({ requirePrice: false })?.qtyInput.value || '', '目标量');
        }
        const currentAction = resolveTradeAction();
        if (
          !currentAction ||
          currentAction.mode !== action.mode ||
          currentAction.side !== action.side ||
          !currentAction.button ||
          currentAction.button.disabled ||
          currentAction.button.getAttribute('aria-disabled') === 'true'
        ) {
          throw new Error(`提交前${action.side}按钮状态已变化，已停止`);
        }
        log(
          '已填价格/数量',
          clickedPrice,
          qtyPlan.qty,
          '来源',
          qtyPlan.source,
          'symbol',
          qtyPlan.symbol,
          'effectiveMinQty',
          qtyPlan.rule?.effectiveMinQty,
          'referencePrice',
          qtyPlan.rule?.referencePrice,
          '触发价格',
          clickedPrice,
          'mode',
          action.mode,
          'action',
          action.side,
          'by',
          action.by,
          'longQty',
          action.longQty,
          'shortQty',
          action.shortQty
        );

        if (CFG.SAFE_MODE) {
          warn(`SAFE_MODE=true，仅填价格/数量，不点击${action.side}`);
          return;
        }

        if (!isCurrentObservedSymbol(qtyPlan.symbol)) {
          throw new Error('提交前交易对已变化，已停止');
        }
        if (Math.max(Date.now() - now, performance.now() - clickedAt) > SINGLE_ORDER_DRAFT_MAX_AGE_MS) {
          throw new Error('点击后等待过久，已停止提交');
        }
        const previousFeedback = takeOrderFeedbackSnapshot();
        // Only a dialog that appears after the click can be the market order's confirmation.
        const dialogsBeforeClick = new Set(getVisibleDialogs());
        const submitCaptureId = beginLadderSubmitResponseCapture(isConditionalClick ? {
          kind: 'conditional',
          mode: action.mode,
          symbol: qtyPlan.symbol,
          ...ORDER_ACTION_SIDES[action.side],
          quantity: qtyPlan.qty,
          triggerPrice: clickedPrice,
        } : isMarketClick ? {
          kind: 'marketClick',
          symbol: qtyPlan.symbol,
          ...ORDER_ACTION_SIDES[action.side],
          quantity: qtyPlan.qty,
        } : null);
        const submitCapture = activeLadderSubmitCapture;
        let acknowledgementError = null;
        try {
          currentAction.button.click();
          setLadderStatus(localizedText(
            `单击${zhAction}确认中 · ${zhOrder}`,
            `${enAction} single order confirming · ${enOrder}`,
          ));
          waitForTradeUiMutation({ timeoutMs: 400 });
          try {
            await waitForOrderSubmitAcknowledgement(
              currentAction.button,
              `单击${zhAction}`,
              previousFeedback,
              submitCaptureId,
              action.mode,
            );
          } catch (error) {
            acknowledgementError = error;
          }
        } finally {
          endLadderSubmitResponseCapture(submitCaptureId);
        }
        throwIfOrderRequestBlocked(submitCapture, acknowledgementError);
        if (acknowledgementError && isMarketClick) {
          await settleFailedMarketClick(submitCapture, acknowledgementError, dialogsBeforeClick, qtyPlan.symbol);
        } else if (acknowledgementError) {
          throw acknowledgementError;
        }
        setLadderStatus(localizedText(
          `单击${zhAction}已提交 · ${zhOrder}`,
          `${enAction} single order submitted · ${enOrder}`,
        ));
        log(`单击${zhAction}已确认提交`);
      });
      scheduleRenderPanel();
      try {
        await singleOrderTask;
      } catch (singleOrderError) {
        const message = singleOrderError?.message || '订单簿点击提交失败';
        const localizedMessage = singleOrderError?.localizedText ?? localizeKnownUiStatus(message);
        setLadderStatus(localizedText(
          `单击${zhAction}失败：${formatLocalizedText(localizedMessage, 'zh-CN')}`,
          `${enAction} single order failed: ${formatLocalizedText(localizedMessage, 'en')}`,
        ), message);
        err('single order submit failed:', singleOrderError);
        warn(message);
      } finally {
        singleOrderTask = null;
        singleOrderPresentation = null;
        restartUsdtRebalanceEligibilityAfterTradingAction(singleOrderLockAcquired);
        scheduleRenderPanel();
      }
    } catch (e2) {
      err('click handler 异常:', e2);
      const message = e2?.message || '订单簿点击提交失败';
      warn(message);
      if (!ladderTask && !continuousLadderTask && !cancelCurrentSymbolOpenOrdersTask && !singleOrderTask) {
        setLadderStatus(localizedText(
          `单击下单失败：${message}`,
          `Single order failed: ${formatLocalizedText(localizeKnownUiStatus(message), 'en')}`,
        ), message);
      }
    }
  }, true);

  window.addEventListener('storage', (event) => {
    if (event.key === DEPTH_PROFILE_ENABLED_KEY) {
      depthProfileEnabled = event.newValue !== '0';
      if (depthProfileEnabled) depthProfileFailedSymbol = null;
      else stopDepthProfileSession();
      scheduleDepthProfileSync();
    }
    if (
      event.key?.startsWith(`${LOCAL_QTY_MULTIPLIER_PREFIX}:`) ||
      isSymbolScopedSideStorageKey(event.key, [LOCAL_CLOSE_SIDE_KEY, LOCAL_OPEN_SIDE_KEY]) ||
      event.key?.startsWith(`${LOCAL_ORDERBOOK_PRECISION_SAMPLES_PREFIX}:`) ||
      isModeSymbolOptionStorageKey(event.key, LADDER_OPTION_STORAGE_KEYS)
    ) scheduleRenderPanel();
  });

  installUiSyncObservers();

  // ── 切换币种 / 首次进入时触发杠杆重置 ──
  function clearSymbolOwnedRuntimeState(symbol) {
    precisionPreferenceContext = null;
    conditionalTriggers = { symbol: null, prices: [] };
    markConditionalTriggerRows(document, [], null);
    scheduleConditionalTriggerRefresh();
    stopDepthProfileSession();
    depthProfileData = null;
    depthProfileFailedSymbol = null;
    depthProfileStatus = { status: 'connecting', detail: '' };
    clearCancelNoOrdersFeedback();
    cancelCurrentSymbolOpenOrdersBlocksLadderActions = false;
    stopMultiplierEdit();
    lastConfirmedCloseState = null;
    lastDisplayCloseState = null;
    lastObservedAccountPositionState = null;
    closeGuard = null;
    invalidateTradeButtonCache();
    orderbookPrecisionOptionsLoadRequestedSymbol = null;
    orderbookPrecisionOptionsLoadAttemptedSymbol = null;
    const recommendation = getOrderbookPrecisionRecommendation(symbol);
    orderbookPrecisionState = {
      symbol,
      samples: readStoredOrderbookPrecisionSamples(symbol),
      recommendation,
      current: readCurrentOrderbookPrecisionValue(),
      nativeOptions: [],
      nativeOptionsStatus: null,
      status: recommendation ? 'ready' : PANEL_COPY.status.precisionInsufficient,
    };
  }

  function checkSymbolChangeForLeverage() {
    const symbol = getCurrentSymbol();
    if (!symbol || symbol === lastObservedSymbol) return;
    lastObservedSymbol = symbol;
    clearSymbolOwnedRuntimeState(symbol);
    // The last result belongs to the contract the user left; a running task still reports its own end.
    if (!ladderTask && !continuousLadderTask && !singleOrderTask && !cancelCurrentSymbolOpenOrdersTask && !usdtRebalanceTask) {
      setLadderStatus(usdtRebalanceEligible ? PANEL_COPY.state.allPositionsClosed : PANEL_COPY.state.idle);
    }
    scheduleRenderPanel();
    queueAutoOpenLeveragePositionCheck('symbol_change');
  }

  /**
   * FlexLayout caps the order form's sidebar box at 730px and scrolls the form inside it, which with the
   * panel in the form hid its lower part (NVDAUSDT, 2026-12-18). The box is fitted to its content: the
   * account box below it is flex-sized and gives up the space, so FlexLayout, the sidebar and the page keep
   * their size (measured the same day). A form that renders without that box for this long means Binance
   * changed the sidebar.
   */
  const ORDER_FORM_FIT_ATTR = 'data-jh-order-form-fit';
  const ORDER_FORM_BOX_GRACE_MS = 60_000;
  const reportOrderFormHeightBreak = reportDependencyBreak('order-form-height');
  let orderFormFitBox = null;
  /** `performance.now()` when the visible FlexLayout form first lacked its box; cleared on hide. */
  let orderFormBoxMissingSince = null;
  let orderFormHeightBreakReported = false;

  (function injectOrderFormFitStyle() {
    const style = document.createElement('style');
    style.id = 'jh-order-form-fit-style';
    style.textContent = `[${ORDER_FORM_FIT_ATTR}] { height: auto !important; max-height: none !important; }`;
    (document.head || document.documentElement).appendChild(style);
  })();

  /** Runs on panel placement and route syncs, not on every render; a fitted box that stays connected is kept. */
  function syncOrderFormFit() {
    if (orderFormFitBox?.isConnected) return;
    orderFormFitBox = null;
    const found = findFlexLayoutOrderFormBox(document);
    if (found.layout === 'grid' || !findTradePanelInsertionPoint(document)) {
      orderFormBoxMissingSince = null;
      return;
    }
    if (found.box) {
      found.box.setAttribute(ORDER_FORM_FIT_ATTR, '');
      orderFormFitBox = found.box;
      orderFormBoxMissingSince = null;
      return;
    }
    const now = performance.now();
    orderFormBoxMissingSince ??= now;
    if (now - orderFormBoxMissingSince >= ORDER_FORM_BOX_GRACE_MS && !orderFormHeightBreakReported) {
      orderFormHeightBreakReported = true;
      reportOrderFormHeightBreak({
        reason: 'form-box',
        detail: `no single sidebar box around the grid-area orderform element for ${ORDER_FORM_BOX_GRACE_MS / 1000} s`,
      });
    }
  }

  /**
   * The header normally renders with the page, but a hidden tab may defer it. Only a header that
   * stays unrendered this long on a visible trading page means Binance changed it.
   */
  const LEGEND_LINK_HEADER_GRACE_MS = 60_000;
  const reportLegendLinkBreak = reportDependencyBreak('legend-link');
  /** `performance.now()` when the visible trading page first lacked its header; cleared on hide. */
  let legendLinkHeaderMissingSince = null;
  let legendLinkBreakReported = false;

  /**
   * Runs on route syncs (SPA changes and the 5 s watchdog) rather than on every panel render,
   * because fitting the header toolbar reads layout. A header still missing after the grace
   * period, or one that breaks the toolbar contract, is reported once.
   */
  function syncLegendLinkView() {
    const content = {
      href: buildLegendChartUrl(getCurrentSymbol(), activeUiLocale),
      label: ui(PANEL_COPY.legendLink.label),
      title: ui(PANEL_COPY.legendLink.title),
    };
    let status;
    try {
      status = syncLegendLink(document, content);
    } catch (error) {
      // The header contract rejected the page; the link stays out of the page.
      removeLegendLink(document);
      if (!legendLinkBreakReported) {
        legendLinkBreakReported = true;
        reportLegendLinkBreak({ reason: 'page-header', detail: String(error?.message || error) });
      }
      return;
    }
    if (status !== 'header-not-ready') {
      legendLinkHeaderMissingSince = null;
      return;
    }
    const now = performance.now();
    legendLinkHeaderMissingSince ??= now;
    if (now - legendLinkHeaderMissingSince >= LEGEND_LINK_HEADER_GRACE_MS && !legendLinkBreakReported) {
      legendLinkBreakReported = true;
      reportLegendLinkBreak({
        reason: 'page-header',
        detail: `no page header menu matched for ${LEGEND_LINK_HEADER_GRACE_MS / 1000} s`,
      });
    }
  }

  /**
   * Ladders, cancellations, open-order counts and the account-position observer all start from the
   * bottom account tabs. A visible trading page whose Open Orders tab stays unresolved this long
   * means Binance changed that panel, or the user removed it from the layout; report it once.
   */
  const ACCOUNT_ORDERS_TAB_GRACE_MS = 60_000;
  const reportAccountOrdersBreak = reportDependencyBreak('account-orders');
  /** `performance.now()` when the visible trading page first lacked its Open Orders tab; cleared on hide. */
  let accountOrdersTabMissingSince = null;
  let accountOrdersBreakReported = false;

  /**
   * Openable and closeable quantities come only from Binance's max-buy/max-sell test ids. Once the
   * trade form and its buttons are up, both ids staying absent this long means Binance renamed them;
   * every quantity then stays pending, so report it once.
   */
  const TRADE_QUANTITY_TESTID_GRACE_MS = 60_000;
  /** `performance.now()` when the rendered trade form first lacked both quantity test ids; cleared when either returns or the form goes. */
  let tradeQuantityTestIdsMissingSince = null;
  let tradeQuantityBreakReported = false;

  function syncTradeQuantityContract() {
    const formUp = findQtyInput() && (findOpenLongButton() || findCloseLongButton());
    if (!formUp || document.querySelector('[data-testid="max-buy-amount"], [data-testid="max-sell-amount"]')) {
      tradeQuantityTestIdsMissingSince = null;
      return;
    }
    const now = performance.now();
    tradeQuantityTestIdsMissingSince ??= now;
    if (now - tradeQuantityTestIdsMissingSince < TRADE_QUANTITY_TESTID_GRACE_MS || tradeQuantityBreakReported) return;
    tradeQuantityBreakReported = true;
    reportDependencyBreak('trade-quantity')({
      reason: 'testid',
      detail: `no max-buy-amount or max-sell-amount for ${TRADE_QUANTITY_TESTID_GRACE_MS / 1000} s on a rendered trade form`,
    });
  }

  /**
   * A chart root or frame that stays invalid, or a chart whose TradingView model is up but whose pane,
   * price scale or price axis still cannot be read, this long means Binance or TradingView changed
   * them; the depth profile is then silently absent. Chart replacement passes through both briefly.
   */
  const DEPTH_PROFILE_GEOMETRY_GRACE_MS = 60_000;
  /** `performance.now()` when the depth profile first could not mount on a loaded chart; cleared on hide. */
  let depthProfileGeometryMissingSince = null;
  const depthProfileBreaksReported = new Set();

  function reportDepthProfileBreak(reason, detail) {
    if (depthProfileBreaksReported.has(reason)) return;
    depthProfileBreaksReported.add(reason);
    reportDependencyBreak('depth-profile')({ reason, detail });
  }

  function syncDepthProfileContract() {
    if (!depthProfileEnabled || depthProfileView?.isConnected) {
      depthProfileGeometryMissingSince = null;
      return;
    }
    let target;
    let failure;
    try {
      target = findDepthProfileHost(document);
      const chart = target?.frame.contentWindow?.tradingViewApi?.activeChart?.();
      if (chart?.hasModel?.() && !getTradingViewDepthProfileGeometry(target.frame)) {
        failure = { reason: 'chart-geometry', detail: 'no pane height, price scale or unique price axis on a loaded chart' };
      }
    } catch (error) {
      failure = { reason: 'chart-host', detail: error.message };
    }
    if (!failure) {
      depthProfileGeometryMissingSince = null;
      return;
    }
    const now = performance.now();
    depthProfileGeometryMissingSince ??= now;
    if (now - depthProfileGeometryMissingSince < DEPTH_PROFILE_GEOMETRY_GRACE_MS) return;
    reportDepthProfileBreak(failure.reason, `${failure.detail} for ${DEPTH_PROFILE_GEOMETRY_GRACE_MS / 1000} s`);
  }

  /**
   * Direct Binance API calls reuse headers copied from Binance's own /bapi/ requests. On a signed-in
   * trading page (its trade buttons render) none carrying csrftoken this long means that request
   * shape changed, and leverage reset, position checks and rebalance silently skip; report it once.
   */
  const REQUEST_HEADERS_GRACE_MS = 60_000;
  /** `performance.now()` when a signed-in trading page was first seen without cached headers; cleared on hide. */
  let requestHeadersMissingSince = null;
  let requestHeadersBreakReported = false;

  function syncRequestHeadersContract() {
    if (cachedBncHeaders || !(findOpenLongButton() || findCloseLongButton())) {
      requestHeadersMissingSince = null;
      return;
    }
    const now = performance.now();
    requestHeadersMissingSince ??= now;
    if (now - requestHeadersMissingSince < REQUEST_HEADERS_GRACE_MS || requestHeadersBreakReported) return;
    requestHeadersBreakReported = true;
    reportDependencyBreak('request-headers')({
      reason: 'bapi-fetch',
      detail: `no csrftoken in ${bapiFetchSeenCount} /bapi/ requests for ${REQUEST_HEADERS_GRACE_MS / 1000} s`
        + (bncHeaderExtractError ? `; last read error: ${bncHeaderExtractError.message}` : ''),
    });
  }

  /**
   * The transfer icon beside the available balance confirms like the order form's transfer button, but Binance
   * marks it only with a localized `aria-label`. A page that shows the button without that icon this long means
   * the label changed, and the icon silently stops confirming; report it once.
   */
  const TRANSFER_ICON_GRACE_MS = 60_000;
  /** `performance.now()` when the transfer button was first seen without the icon; cleared on hide. */
  let transferIconMissingSince = null;
  let transferIconBreakReported = false;

  function syncTransferIconContract() {
    const button = document.querySelector(TRANSFER_BUTTON_SELECTOR);
    const icons = findTransferIcons(document).filter((icon) => isVisibleElement(icon));
    if (!button || !isVisibleElement(button) || icons.length === 1) {
      transferIconMissingSince = null;
      return;
    }
    const now = performance.now();
    transferIconMissingSince ??= now;
    if (now - transferIconMissingSince < TRANSFER_ICON_GRACE_MS || transferIconBreakReported) return;
    transferIconBreakReported = true;
    reportDependencyBreak('transfer-icon')({
      reason: 'label',
      detail: `${icons.length} visible svgs labelled as transfer beside the order form's transfer button for ${TRANSFER_ICON_GRACE_MS / 1000} s`,
    });
  }

  /**
   * Order book dots: Binance's own Basic-order dot is enlarged by CSS, and the rows holding the current
   * symbol's conditional trigger prices get a second dot. The triggers come from Binance's open-algo-order
   * list, read again when the Open Orders count changes, on a symbol change, and after a read that got no answer
   * (`CONDITIONAL_TRIGGER_RETRY_DELAYS_MS`). A successful read is not polled, so a trigger price edited in place
   * shows at its old level until the count next changes.
   */
  let conditionalTriggers = { symbol: null, prices: [] };
  let conditionalTriggerTimer = null;
  let conditionalTriggerFetch = null;
  let conditionalTriggerRefetch = false;
  let conditionalTriggerBreakReported = false;
  /** Consecutive reads that got no answer; a pending retry runs only while the page is visible. */
  let conditionalTriggerReadFailures = 0;
  let conditionalTriggerRetryTimer = null;
  let orderbookDotObserver = null;
  let orderbookDotObserverRoot = null;
  let orderbookDotFrame = null;

  function scheduleConditionalTriggerRefresh() {
    if (conditionalTriggerTimer !== null) return;
    conditionalTriggerTimer = window.setTimeout(() => {
      conditionalTriggerTimer = null;
      void refreshConditionalTriggers();
    }, CONDITIONAL_TRIGGER_DEBOUNCE_MS);
  }

  async function refreshConditionalTriggers() {
    if (conditionalTriggerFetch) {
      conditionalTriggerRefetch = true;
      return;
    }
    if (document.hidden || !isFuturesTradingPage() || !cachedBncHeaders) return;
    const symbol = getCurrentSymbol();
    window.clearTimeout(conditionalTriggerRetryTimer);
    conditionalTriggerRetryTimer = null;
    conditionalTriggerFetch = readConditionalTriggers(symbol);
    let prices;
    try {
      prices = await conditionalTriggerFetch;
    } finally {
      conditionalTriggerFetch = null;
    }
    conditionalTriggerReadFailures = prices === null ? conditionalTriggerReadFailures + 1 : 0;
    setConditionalTriggers(symbol, prices ?? []);
    if (conditionalTriggerRefetch) {
      conditionalTriggerRefetch = false;
      scheduleConditionalTriggerRefresh();
    }
  }

  /** Arms the retry of a failed read; `syncOrderbookDots` re-arms one that page hiding cancelled. */
  function scheduleConditionalTriggerRetry() {
    if (conditionalTriggerReadFailures === 0 || conditionalTriggerRetryTimer !== null || conditionalTriggerFetch) return;
    const delays = CONDITIONAL_TRIGGER_RETRY_DELAYS_MS;
    const delay = delays[Math.min(conditionalTriggerReadFailures, delays.length) - 1];
    conditionalTriggerRetryTimer = window.setTimeout(() => {
      conditionalTriggerRetryTimer = null;
      void refreshConditionalTriggers();
    }, delay);
  }

  /**
   * A read that got no answer shows no conditional dots rather than old ones and returns null, so it is
   * retried; a payload in an unknown shape is a dependency break, reported once and not retried.
   */
  async function readConditionalTriggers(symbol) {
    let payload;
    try {
      payload = await fetchUsdtRebalanceBapi('/bapi/futures/v1/private/future/order/open-algo-order', {
        method: 'POST', body: { algoType: 'CONDITIONAL' }, label: 'Conditional orders', timeoutMs: ACCOUNT_READ_TIMEOUT_MS,
      });
    } catch (error) {
      err('条件委托触发价读取失败:', error);
      return null;
    }
    try {
      return readConditionalTriggerPrices(payload, symbol);
    } catch (error) {
      if (!conditionalTriggerBreakReported) {
        conditionalTriggerBreakReported = true;
        reportDependencyBreak('orderbook-dots')({ reason: 'conditional-orders', detail: error.message });
      }
      return [];
    }
  }

  function setConditionalTriggers(symbol, prices) {
    conditionalTriggers = { symbol, prices };
    syncOrderbookDots();
  }

  function currentConditionalTriggerPrices() {
    return conditionalTriggers.symbol === getCurrentSymbol() ? conditionalTriggers.prices : [];
  }

  /** A price cell without its text span is reported once; the other levels keep their dots. */
  function markOrderbookDots() {
    try {
      markConditionalTriggerRows(document, currentConditionalTriggerPrices(), readCurrentOrderbookPrecisionValue());
    } catch (error) {
      if (!(error instanceof OrderbookPriceCellError)) throw error;
      if (conditionalTriggerBreakReported) return;
      conditionalTriggerBreakReported = true;
      reportDependencyBreak('orderbook-dots')({ reason: 'price-cell', detail: error.message });
    }
  }

  /** The row observer runs only while the current symbol has a trigger to mark. */
  function syncOrderbookDots() {
    if (document.hidden || !isFuturesTradingPage()) {
      stopOrderbookDots();
      return;
    }
    ensureOrderbookOrderDotStyle(document);
    scheduleConditionalTriggerRetry();
    markOrderbookDots();
    const root = document.getElementById('futuresOrderbook');
    if (currentConditionalTriggerPrices().length === 0 || !root) {
      stopOrderbookDotObserver();
      return;
    }
    if (orderbookDotObserver && orderbookDotObserverRoot === root) return;
    stopOrderbookDotObserver();
    orderbookDotObserverRoot = root;
    orderbookDotObserver = new MutationObserver(() => {
      if (orderbookDotFrame !== null) return;
      orderbookDotFrame = window.requestAnimationFrame(() => {
        orderbookDotFrame = null;
        markOrderbookDots();
      });
    });
    orderbookDotObserver.observe(root, { subtree: true, childList: true, characterData: true });
  }

  function stopOrderbookDotObserver() {
    orderbookDotObserver?.disconnect();
    orderbookDotObserver = null;
    orderbookDotObserverRoot = null;
    if (orderbookDotFrame !== null) window.cancelAnimationFrame(orderbookDotFrame);
    orderbookDotFrame = null;
  }

  function stopOrderbookDots() {
    stopOrderbookDotObserver();
    window.clearTimeout(conditionalTriggerTimer);
    conditionalTriggerTimer = null;
    window.clearTimeout(conditionalTriggerRetryTimer);
    conditionalTriggerRetryTimer = null;
  }

  let accountOrdersListShapeReported = false;
  let accountOrderRowShapeReported = false;

  /**
   * A failed open-order read passes with a later render unless Binance changed its list component;
   * only then (no list owner recognizable in the panel) is it reported, once.
   */
  function reportOpenOrderListShape(root, where) {
    if (accountOrdersListShapeReported || !root) return;
    const detail = describeMissingOpenOrderListOwner(root);
    if (detail === null) return;
    accountOrdersListShapeReported = true;
    reportAccountOrdersBreak({ reason: 'native-list', detail: `${where}: ${detail}` });
  }

  /** Reports a changed row component once; the error still stops the operation that read the row. */
  function readNativeOrderRow(read, row, symbol) {
    try {
      return read(row, symbol);
    } catch (error) {
      if (error instanceof NativeOrderRowShapeError && !accountOrderRowShapeReported) {
        accountOrderRowShapeReported = true;
        reportAccountOrdersBreak({ reason: 'native-order-row', detail: `${symbol}: no order props above a mounted row` });
      }
      throw error;
    }
  }

  function readNativeOrderIdentity(row, symbol) {
    return readNativeOrderRow(readNativeOrderIdentityDom, row, symbol);
  }

  function readNativeReplacementOrder(row, symbol) {
    return readNativeOrderRow(readNativeReplacementOrderDom, row, symbol);
  }

  function syncAccountOrdersContract() {
    if (findOpenOrdersTab()) {
      accountOrdersTabMissingSince = null;
      return;
    }
    const now = performance.now();
    accountOrdersTabMissingSince ??= now;
    if (now - accountOrdersTabMissingSince < ACCOUNT_ORDERS_TAB_GRACE_MS || accountOrdersBreakReported) return;
    accountOrdersBreakReported = true;
    const labelledTabs = Array.from(document.querySelectorAll('[role="tab"]'))
      .filter((tab) => isVisibleElement(tab) && isOpenOrdersTabText(getNormalizedText(tab))).length;
    reportAccountOrdersBreak({
      reason: 'open-orders-tab',
      detail: `no unique bottom Open Orders tab for ${ACCOUNT_ORDERS_TAB_GRACE_MS / 1000} s (${labelledTabs} labelled tabs)`,
    });
  }

  let routeWatcherTimer = null;
  let removeSpaRouteChangeListener = null;
  let routeWasTrading = isFuturesTradingPage();

  function startTradingTimers() {
    if (document.hidden || !isFuturesTradingPage()) return;
    ensureTradeModeTabObserver();
    ensureAccountPositionObserver();
    ensureOrderbookPrecisionObserver();
    ensureDepthProfileObserver();
    scheduleDepthProfileSync();
  }

  function stopTradingTimers({ preserveTradeUiMutationWait = false } = {}) {
    panelPlacementObserver.stop();
    stopTradeModeTabObserver();
    stopAccountPositionObserver();
    stopOrderbookPrecisionObserver();
    stopDepthProfileObserver();
    stopDepthProfileSession();
    if (!preserveTradeUiMutationWait) clearTradeUiMutationWait();
  }

  /**
   * A visible trading page rendered signed out this long while its session cookie is present reloads once
   * (see core/signed-out-recovery.js). Binance's own load shows no sign-in links for longer than about 2 s.
   */
  const SIGNED_OUT_RENDER_GRACE_MS = 20_000;
  /** `performance.now()` when the signed-out render was first seen; cleared on hide and off the trading route. */
  let signedOutRenderSince = null;
  let signedOutRecoveryExhaustedLogged = false;

  const signedOutReloadAtStartup = parseSignedOutReloadRecord(sessionStorage.getItem(SIGNED_OUT_RELOAD_STORAGE_KEY));
  if (signedOutReloadAtStartup !== null) {
    err('上次加载显示未登录，已于', new Date(signedOutReloadAtStartup).toISOString(), '自动刷新一次');
  }

  /**
   * Only the script's own trading actions block the reload. The others it can interrupt are harmless: chart
   * order recovery resumes from sessionStorage, the leverage and rebalance checks run again on the next load,
   * and a signed-out page has no transfer dialog or account rows for them to act on.
   */
  function hasRunningTradingTask() {
    return Boolean(ladderTask || continuousLadderTask || singleOrderTask
      || cancelCurrentSymbolOpenOrdersTask || usdtRebalanceTask);
  }

  function syncSignedOutRecovery() {
    if (isSignedInRender(document)) {
      signedOutRenderSince = null;
      signedOutRecoveryExhaustedLogged = false;
      sessionStorage.removeItem(SIGNED_OUT_RELOAD_STORAGE_KEY);
      return;
    }
    const signedOut = isSignedOutRender(document, {
      signInLabels: BINANCE_PAGE_TEXT.signIn,
      isVisible: isVisibleElement,
      exclude: document.getElementById(PANEL_ID),
    });
    // The cookie is read only on a signed-out render; an ambiguous cr00 throws there, visibly.
    if (!signedOut || !readBinanceSessionCookie(document.cookie) || hasRunningTradingTask()) {
      signedOutRenderSince = null;
      return;
    }
    const now = performance.now();
    signedOutRenderSince ??= now;
    const decision = decideSignedOutRecovery({
      now,
      signedOutSince: signedOutRenderSince,
      graceMs: SIGNED_OUT_RENDER_GRACE_MS,
      reloadedAt: parseSignedOutReloadRecord(sessionStorage.getItem(SIGNED_OUT_RELOAD_STORAGE_KEY)),
    });
    if (decision === 'wait') return;
    if (decision === 'exhausted') {
      if (!signedOutRecoveryExhaustedLogged) {
        signedOutRecoveryExhaustedLogged = true;
        err('自动刷新一次后页面仍显示未登录，不再自动刷新');
      }
      return;
    }
    const record = String(Date.now());
    sessionStorage.setItem(SIGNED_OUT_RELOAD_STORAGE_KEY, record);
    if (sessionStorage.getItem(SIGNED_OUT_RELOAD_STORAGE_KEY) !== record) {
      throw new Error('未登录自动刷新记录写入失败，不自动刷新');
    }
    err(`页面显示未登录但会话 cookie 仍在，已持续 ${SIGNED_OUT_RENDER_GRACE_MS / 1000} s，自动刷新一次`);
    location.reload();
  }

  function syncRouteState() {
    if (document.hidden) return;
    const nextUiLocale = resolveUiLocaleFromPathname(location.pathname);
    const uiLocaleChanged = nextUiLocale !== activeUiLocale;
    if (uiLocaleChanged) {
      activeUiLocale = nextUiLocale;
      removePanel();
      removeDepthProfileRuntimeView();
    }
    const isTradingRoute = isFuturesTradingPage();
    if (!isTradingRoute) {
      if (routeWasTrading) {
        routeWasTrading = false;
        pauseForNonTradingPage();
      }
      return;
    }

    const wasTrading = routeWasTrading;
    routeWasTrading = true;
    syncSignedOutRecovery();
    if (!wasTrading) {
      lastObservedSymbol = getCurrentSymbol();
      clearSymbolOwnedRuntimeState(lastObservedSymbol);
    } else {
      checkSymbolChangeForLeverage();
    }

    const needsRender = panelPositionInvalidated || uiLocaleChanged || !wasTrading || !document.getElementById(PANEL_ID);
    startTradingTimers();
    scheduleChartOrdersRecovery();
    if (needsRender) scheduleRenderPanel();
    if (!wasTrading && getActiveTradeMode() === 'OPEN') {
      queueAutoOpenLeveragePositionCheck('route_return');
    }
    syncLegendLinkView();
    syncAccountOrdersContract();
    syncTradeQuantityContract();
    syncDepthProfileContract();
    syncRequestHeadersContract();
    syncTransferIconContract();
    syncOrderbookDots();
    syncOrderFormFit();
  }

  function startRouteWatcher() {
    if (document.hidden) return;
    if (!removeSpaRouteChangeListener) {
      removeSpaRouteChangeListener = installSpaRouteChangeListener(window, syncRouteState);
    }
    if (!routeWatcherTimer) {
      routeWatcherTimer = setInterval(() => {
        ensureSpaRouteChangePatched(window);
        syncRouteState();
        if (isFuturesTradingPage()) renderPanel();
      }, ROUTE_WATCHDOG_MS);
    }
  }

  function stopRouteWatcher() {
    if (routeWatcherTimer) clearInterval(routeWatcherTimer);
    routeWatcherTimer = null;
    removeSpaRouteChangeListener?.();
    removeSpaRouteChangeListener = null;
  }

  startRouteWatcher();
  startTradingTimers();
  scheduleChartOrdersRecovery();

  window.addEventListener('resize', scheduleDepthProfileSync);
  window.addEventListener('pagehide', () => {
    panelPlacementObserver.stop();
    stopDepthProfileObserver();
    stopDepthProfileSession();
    removeDepthProfileRuntimeView();
  }, { once: true });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      try {
        continuousChartSaveController?.flush();
      } catch (error) {
        err('页面隐藏前图表保存刷新失败:', error);
      }
      stopTradingTimers({
        preserveTradeUiMutationWait: Boolean(
          ladderTask || continuousLadderTask || singleOrderTask || cancelCurrentSymbolOpenOrdersTask
        ),
      });
      stopRouteWatcher();
      legendLinkHeaderMissingSince = null;
      accountOrdersTabMissingSince = null;
      tradeQuantityTestIdsMissingSince = null;
      depthProfileGeometryMissingSince = null;
      requestHeadersMissingSince = null;
      transferIconMissingSince = null;
      signedOutRenderSince = null;
      stopOrderbookDots();
      orderFormBoxMissingSince = null;
      return;
    }
    panelPositionInvalidated = true;
    startRouteWatcher();
    syncRouteState();
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderPanel, { once: true });
  } else {
    renderPanel();
  }

  window.__TM_CLOSE_LONG_DEBUG__ = {
    cfg: CFG,
    get continuousChartSaveStats() {
      return continuousChartSaveController?.getStats() || null;
    },
    get nativeDepthState() {
      const symbol = getCurrentSymbol();
      return symbol ? nativeDepthSource.getState(symbol) : null;
    },
    get cachedCloseState() { return getCachedCloseState(getCurrentSymbol()); },
    get displayCloseState() { return lastDisplayCloseState; },
    get closeGuard() { return closeGuard; },
    findQtyInput,
    findPriceInput,
    findCloseLongButton,
    findCloseShortButton,
    findOpenLongButton,
    findOpenShortButton,
    findOrderbookRow,
    findClickedPriceNode,
    findPriceNodeFromRow,
    fetchCurrentSymbolPositionState,
    resolveCloseAction,
    resolveTradeAction,
    resolveTargetQty,
    getOrderbookPrices,
    readPersistedBinanceOrderForm,
    isPersistedPostOnlyOrderType,
    ensurePostOnlyPreferencePersisted,
    ensurePostOnlyOrderType,
    buildLadderPlan,
    startLadder,
    stopLadder,
    cancelCurrentSymbolOpenOrders,
    queueAutoOpenLeverageReset,
    queueAutoOpenLeveragePositionCheck,
    renderPanel,
  };

  log('脚本加载完成', location.href);
})();
