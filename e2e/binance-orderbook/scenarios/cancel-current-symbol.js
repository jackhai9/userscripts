export const CURRENT_SYMBOL = 'HYPEUSDT';
export const OTHER_SYMBOL = 'BTCUSDT';

function position(symbol, side, quantity) {
  return { symbol, side, quantity: String(quantity) };
}

function order(id, symbol, side = 'SELL') {
  return {
    id,
    symbol,
    kind: 'basic',
    side,
    price: symbol === CURRENT_SYMBOL ? '90.0' : '120000.0',
    quantity: '0.01',
  };
}

export const POSITION_SETS = Object.freeze({
  none: [],
  current: [position(CURRENT_SYMBOL, 'LONG', '0.1')],
  other: [position(OTHER_SYMBOL, 'LONG', '0.001')],
  both: [
    position(CURRENT_SYMBOL, 'LONG', '0.1'),
    position(OTHER_SYMBOL, 'SHORT', '0.001'),
  ],
});

export const ORDER_SETS = Object.freeze({
  none: [],
  current: [order('current-1', CURRENT_SYMBOL)],
  other: [order('other-1', OTHER_SYMBOL)],
  both: [order('current-1', CURRENT_SYMBOL), order('other-1', OTHER_SYMBOL, 'BUY')],
});

export function createCancelScenario(overrides = {}) {
  const scenario = {
    name: 'cancel-current-symbol',
    currentSymbol: CURRENT_SYMBOL,
    positions: POSITION_SETS.none,
    orders: ORDER_SETS.none,
    ...overrides,
    ui: {
      accountTab: 'positions',
      openOrdersSubTab: 'basic',
      hideOtherSymbols: false,
      showOrders: true,
      tradeMode: 'OPEN',
      orderbookPrecision: '0.1',
      leverage: 2,
      openableQuantity: '10',
      // true renders the page signed out: sign-in links instead of the mode and order-type rows.
      signedOut: false,
      ...overrides.ui,
    },
    host: {
      mutationDelayMs: 0,
      clearDelayMs: 0,
      dialogMode: 'normal',
      dialogReplacementDelayMs: null,
      clearMode: 'capturedScope',
      chartOrdersPopoverCloseMode: 'normal',
      orderDrawingEvents: false,
      // 'counted' names the contract and its Basic orders; 'static' is the older question without a contract.
      cancelQuestion: 'static',
      dialogRevealDelayMs: 0,
      confirmEnableDelayMs: 0,
      submitFeedbackDelayMs: 0,
      // null shows the generic failure toast.
      submitFailureFeedback: null,
      submitButtonBusyMs: 0,
      submitButtonBusyAttribute: 'data-loading',
      submitButtonClearsInputsWhenReady: false,
      rowCancelMode: 'clear',
      rowCancelModesById: {},
      rowCancelDelayMs: 0,
      orderRowsPageSize: null,
      orderRowsMountDelayMs: 0,
      // 'flex' renders Binance's FlexLayout bottom panel instead of the grid layout's #OPEN_ORDERS widget.
      accountLayout: 'grid',
      // true models a loading Basic list that shows the empty text and no Cancel All until rows mount.
      loadingRendersEmptyState: false,
      // One value for every row cancellation, or a list consumed in cancellation order.
      openableQuantityAfterRowCancel: null,
      // The form shows the new quantity this long after the order left the list.
      openableQuantityUpdateDelayMs: 0,
      // true updates it with the accepted cancellation, while the row can still be listed.
      openableQuantityUpdatesOnReceipt: false,
      submitApiResponses: Array.from({ length: 5 }, () => ({
        outcome: 'success', delivery: 'immediate',
      })),
      precisionOptions: ['0.001', '0.01', '0.1', '1'],
      precisionSamples: ['81.0', '81.01', '81.02', '81.03', '81.04', '81.05'],
      // Saved Post Only options at the displayed precision in both modes; false leaves the ladder defaults.
      savedLadderOptions: true,
      // true delays Binance's first authenticated request until the test calls sendBootstrap().
      holdBootstrap: false,
      orderTypeTabs: ['LIMIT', 'MARKET', 'POST_ONLY'],
      // false renders the tabs without host commits, like a native selection that never settles.
      orderTypeTabsInteractive: true,
      // true renders Binance's tab list: Limit, Market and one slot whose hover menu picks the other types.
      // false renders only the listed tabs, without the list, for forms missing some of them.
      orderTypeMenu: true,
      // The type the menu slot starts with, and the selected type, when orderTypeMenu is true.
      menuOrderType: 'POST_ONLY',
      placeOrderBodyOverrides: null,
      // The Conditional form's price type and trigger type selects, its price-type options and TP/SL switch.
      conditionalPriceType: '限价',
      conditionalTriggerType: '最新',
      conditionalPriceTypeOptions: ['限价', '市价', '最优价'],
      conditionalTakeProfitStopLoss: false,
      // Fields merged into the native algo-order body, like placeOrderBodyOverrides for Basic orders.
      algoOrderBodyOverrides: null,
      // The Market form's option checkboxes as observed live; null leaves that checkbox out.
      marketFormOptions: { slippageTolerance: false, takeProfitStopLoss: false },
      marketLotSize: { minQty: '0.01', stepSize: '0.01', maxQty: '1000000' },
      minNotional: '5',
      // The ticker's mark price as the page shows it; null removes the label.
      markPrice: '81.0',
      markLabel: '标记价格',
      duplicateMarkTicker: false,
      hiddenMarkTicker: false,
      // The first this many conditional order reads answer HTTP 503, like reads that time out on a slow load.
      conditionalOrderReadFailures: 0,
      heldConditionalOrderReads: 0,
      conditionalCancelFailures: 0,
      basicOrderReadFailures: 0,
      heldBasicOrderReads: 0,
      basicOrderReadResponse: null,
      ...overrides.host,
    },
  };

  if (!['static', 'counted'].includes(scenario.host.cancelQuestion)) {
    throw new Error(`Unsupported cancellation question: ${scenario.host.cancelQuestion}`);
  }
  if (!['positions', 'openOrders', 'history'].includes(scenario.ui.accountTab)) {
    throw new Error(`Unsupported account tab: ${scenario.ui.accountTab}`);
  }
  if (!['grid', 'flex'].includes(scenario.host.accountLayout)) {
    throw new Error(`Unsupported account layout: ${scenario.host.accountLayout}`);
  }
  const subTabs = scenario.host.accountLayout === 'flex' ? ['all', 'basic', 'conditional'] : ['basic', 'conditional'];
  if (!subTabs.includes(scenario.ui.openOrdersSubTab)) {
    throw new Error(`Unsupported open-orders sub-tab: ${scenario.ui.openOrdersSubTab}`);
  }
  if (!['OPEN', 'CLOSE'].includes(scenario.ui.tradeMode)) {
    throw new Error(`Unsupported trade mode: ${scenario.ui.tradeMode}`);
  }
  if (!Number.isInteger(scenario.ui.leverage) || scenario.ui.leverage <= 0) {
    throw new Error('Leverage must be a positive integer');
  }
  const quantities = [scenario.ui.openableQuantity];
  if (scenario.host.openableQuantityAfterRowCancel !== null) quantities.push(...[scenario.host.openableQuantityAfterRowCancel].flat());
  for (const quantity of quantities) {
    if (typeof quantity !== 'string' || !/^\d+(?:\.\d+)?$/.test(quantity)) {
      throw new Error('Openable quantity must be an explicit non-negative decimal string');
    }
  }
  if (!['clear', 'unchanged', 'dialog'].includes(scenario.host.rowCancelMode)) {
    throw new Error('Row cancellation must declare clear, unchanged, or dialog');
  }
  if (!Number.isInteger(scenario.host.rowCancelDelayMs) || scenario.host.rowCancelDelayMs < 0) {
    throw new Error('Row cancellation delay must be a non-negative integer');
  }
  if (!Number.isInteger(scenario.host.orderRowsMountDelayMs) || scenario.host.orderRowsMountDelayMs < 0) {
    throw new Error('Native row mount delay must be a non-negative integer');
  }
  if (typeof scenario.host.loadingRendersEmptyState !== 'boolean') {
    throw new Error('Native loading empty state must be explicitly enabled or disabled');
  }
  if (scenario.host.orderRowsPageSize !== null
    && (!Number.isInteger(scenario.host.orderRowsPageSize) || scenario.host.orderRowsPageSize <= 0)) {
    throw new Error('Native row page size must be a positive integer or null');
  }
  if (!scenario.host.rowCancelModesById || Array.isArray(scenario.host.rowCancelModesById)
    || typeof scenario.host.rowCancelModesById !== 'object') {
    throw new Error('Native row outcomes require an explicit order-ID map');
  }
  for (const [orderId, mode] of Object.entries(scenario.host.rowCancelModesById)) {
    if (!scenario.orders.some(order => order.id === orderId) || !['clear', 'unchanged', 'dialog'].includes(mode)) {
      throw new Error('Native row outcomes require existing order IDs and declared modes');
    }
  }
  if (!scenario.host.precisionOptions.includes(scenario.ui.orderbookPrecision)) {
    throw new Error('Current orderbook precision must be one of the native options');
  }
  if (!Array.isArray(scenario.positions) || !Array.isArray(scenario.orders)) {
    throw new Error('Scenario positions and orders must be arrays');
  }
  if (scenario.orders.some((order) => !['basic', 'conditional'].includes(order.kind))) {
    throw new Error('Every scenario order must declare its basic or conditional kind');
  }
  if (!['normal', 'missing', 'extraAction', 'missingPrimary'].includes(scenario.host.dialogMode)) {
    throw new Error(`Unsupported dialog mode: ${scenario.host.dialogMode}`);
  }
  if (!['capturedScope', 'none'].includes(scenario.host.clearMode)) {
    throw new Error(`Unsupported clear mode: ${scenario.host.clearMode}`);
  }
  if (!['normal', 'stuck'].includes(scenario.host.chartOrdersPopoverCloseMode)) {
    throw new Error(
      `Unsupported chart-orders popover close mode: ${scenario.host.chartOrdersPopoverCloseMode}`,
    );
  }
  if (typeof scenario.host.orderDrawingEvents !== 'boolean') {
    throw new Error('Native order drawing events must be explicitly enabled or disabled');
  }
  for (const key of ['submitFeedbackDelayMs', 'submitButtonBusyMs']) {
    if (!Number.isInteger(scenario.host[key]) || scenario.host[key] < 0) {
      throw new Error(`${key} must be a non-negative integer`);
    }
  }
  if (!scenario.host.orderTypeTabs.includes('POST_ONLY')
    || scenario.host.orderTypeTabs.some(key => !['LIMIT', 'MARKET', 'POST_ONLY'].includes(key))) {
    throw new Error(`Unsupported order type tabs: ${scenario.host.orderTypeTabs}`);
  }
  if (typeof scenario.host.orderTypeMenu !== 'boolean'
    || !['POST_ONLY', 'CONDITIONAL', 'TRAILING'].includes(scenario.host.menuOrderType)
    || (scenario.host.orderTypeMenu && scenario.host.orderTypeTabs.join() !== 'LIMIT,MARKET,POST_ONLY')) {
    throw new Error(`Unsupported order type menu: ${scenario.host.orderTypeMenu} ${scenario.host.menuOrderType}`);
  }
  const priceTypes = ['限价', '市价', '最优价'];
  if (!priceTypes.includes(scenario.host.conditionalPriceType)
    || !['最新', '标记'].includes(scenario.host.conditionalTriggerType)
    || !Array.isArray(scenario.host.conditionalPriceTypeOptions)
    || scenario.host.conditionalPriceTypeOptions.some(option => !priceTypes.includes(option))
    || !scenario.host.conditionalPriceTypeOptions.includes(scenario.host.conditionalPriceType)
    || typeof scenario.host.conditionalTakeProfitStopLoss !== 'boolean') {
    throw new Error('Unsupported conditional form declaration');
  }
  const marketFormOptions = scenario.host.marketFormOptions;
  if (!marketFormOptions || Object.keys(marketFormOptions).sort().join() !== 'slippageTolerance,takeProfitStopLoss'
    || Object.values(marketFormOptions).some(value => value !== null && typeof value !== 'boolean')) {
    throw new Error('Unsupported market form options declaration');
  }
  if (typeof scenario.host.orderTypeTabsInteractive !== 'boolean') {
    throw new Error('Order type tab interactivity must be a boolean');
  }
  if (!['data-loading', 'aria-busy'].includes(scenario.host.submitButtonBusyAttribute)) {
    throw new Error(`Unsupported submit button busy attribute: ${scenario.host.submitButtonBusyAttribute}`);
  }
  if (typeof scenario.host.submitButtonClearsInputsWhenReady !== 'boolean') {
    throw new Error('submitButtonClearsInputsWhenReady must be a boolean');
  }
  if (
    !Array.isArray(scenario.host.submitApiResponses)
    || scenario.host.submitApiResponses.length === 0
  ) {
    throw new Error('submitApiResponses must declare at least one response');
  }
  for (const response of scenario.host.submitApiResponses) {
    if (!['success', 'rejected', 'unknown'].includes(response.outcome)) {
      throw new Error('Submit response outcome must be success, rejected, or unknown');
    }
    if (!['immediate', 'manual'].includes(response.delivery)) {
      throw new Error('Submit response delivery must be immediate or manual');
    }
    if (response.outcome === 'unknown' && response.delivery !== 'manual') {
      throw new Error('An unknown submit response must remain pending until explicitly released');
    }
    if (response.outcome === 'rejected' && (
      typeof response.code !== 'string' || !response.code
      || typeof response.message !== 'string' || !response.message
    )) {
      throw new Error('A rejected submit response must declare its code and message');
    }
  }
  if (
    scenario.host.dialogReplacementDelayMs !== null
    && (!Number.isInteger(scenario.host.dialogReplacementDelayMs)
      || scenario.host.dialogReplacementDelayMs < 0)
  ) {
    throw new Error('Dialog replacement delay must be a non-negative integer or null');
  }
  return scenario;
}
