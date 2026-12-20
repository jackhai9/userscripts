const freezeLabels = (labels) => Object.freeze(labels);

export const BINANCE_PAGE_TEXT = Object.freeze({
  tradeMode: Object.freeze({
    OPEN: freezeLabels(['开仓', 'Open']),
    CLOSE: freezeLabels(['平仓', 'Close']),
  }),
  tradeAction: Object.freeze({
    OPEN_LONG: freezeLabels(['开多', 'Open Long']),
    OPEN_SHORT: freezeLabels(['开空', 'Open Short']),
    CLOSE_LONG: freezeLabels(['平多', 'Close Long']),
    CLOSE_SHORT: freezeLabels(['平空', 'Close Short']),
  }),
  availableBalance: freezeLabels(['可用', 'Avbl']),
  postOnly: freezeLabels(['只做Maker', 'Post Only']),
  marketOrder: freezeLabels(['市价', 'Market']),
  // Ticker labels observed on zh-CN and en futures pages on 2026-11-11.
  markPrice: freezeLabels(['标记价格', 'Mark']),
  submitBusy: freezeLabels(['提交中', 'Placing', 'Loading']),
  /**
   * Exact text of the sign-in links and buttons on a futures page rendered signed out (zh-CN observed on
   * 2026-12-19 and 2026-12-20; the English label is assumed from Binance's header).
   */
  signIn: freezeLabels(['登录', 'Log In']),
  /**
   * The transfer icon beside the order form's available balance has only this `aria-label` (zh-CN observed on
   * 2026-12-19; the English label is assumed from the order form's own "Transfer" button).
   */
  transferAction: freezeLabels(['划转', 'Transfer']),
  /** Account names from Binance's public `asset-transfer` copy (zh-CN and en), keyed by account code. */
  transferAccount: Object.freeze({
    MAIN: freezeLabels(['现货', 'Spot']),
    CARD: freezeLabels(['资金账户', 'Funding']),
    TOPTION: freezeLabels(['期权账户', 'Options']),
    FUTURE: freezeLabels(['U本位合约账户', 'USDⓈ-M Futures']),
  }),
  /**
   * Conditional form selects and its TP/SL switch, observed on zh-CN pages on 2026-12-18. Their English
   * labels have not been observed, so an English form is reported as a dependency break, not guessed.
   */
  conditionalForm: Object.freeze({
    priceType: Object.freeze({
      LIMIT: freezeLabels(['限价']),
      MARKET: freezeLabels(['市价']),
      BEST_PRICE: freezeLabels(['最优价']),
    }),
    triggerType: Object.freeze({
      LAST: freezeLabels(['最新']),
      MARK: freezeLabels(['标记']),
    }),
    takeProfitStopLoss: freezeLabels(['止盈/止损']),
  }),
  /** The Market form's option checkboxes (zh-CN, NVDAUSDT, 2026-12-18); the English labels are unobserved. */
  tradeFormOptions: Object.freeze({
    slippageTolerance: freezeLabels(['滑点容差']),
    takeProfitStopLoss: freezeLabels(['止盈/止损']),
  }),
  /** Current actionAllMsg/actionAllBasicMsg branches; do not accept conditional-order prompts. */
  cancelAllDialog: freezeLabels([
    '确定取消全部订单？',
    'Cancel all orders?',
    'Are you sure you want to cancel all?',
    '确定取消所有基础委托？',
    'Are you sure you want to cancel all basic orders?',
  ]),
  accountOrders: Object.freeze({
    positionTab: freezeLabels(['仓位', 'Positions']),
    openOrdersTab: freezeLabels(['当前委托', 'Open Orders']),
    historyTab: freezeLabels([
      '历史委托',
      'Order History',
      '历史成交',
      'Trade History',
      '资金流水',
      'Transaction History',
    ]),
    basicSubTab: freezeLabels(['基础单', 'Basic']),
    conditionalSubTab: freezeLabels(['条件委托', 'Conditional']),
    allSubTab: freezeLabels(['全部', 'All']),
    panelEvidence: freezeLabels([
      '基础单',
      'Basic',
      '条件委托',
      'Conditional',
      'Open Orders',
      '成交数量',
      '只减仓',
      '只做Maker',
      'Post Only',
      '生效时间',
      '追单',
      'Chase',
    ]),
    currentSymbolEmpty: freezeLabels([
      '暂无当前委托。',
      'You have no open orders.',
    ]),
    cancelAll: freezeLabels([
      '全撤',
      '全部撤单',
      '撤销全部',
      'Cancel All',
    ]),
    hideOtherSymbols: freezeLabels(['隐藏其他合约', 'Hide Other Symbols']),
    rowCancel: freezeLabels(['撤销挂单', 'Cancel Order']),
    /** A Conditional row's quantity cell for a closePosition order; zh observed 2026-12-20, en assumed. */
    closePositionQuantity: freezeLabels(['全部平仓', 'Close Position']),
    perpetual: freezeLabels(['永续', 'Perp']),
  }),
});

export function normalizeBinancePageText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function normalizeForComparison(value) {
  return normalizeBinancePageText(value).toLocaleLowerCase();
}

export function matchesBinancePageText(value, labels) {
  const normalized = normalizeForComparison(value);
  return labels.some((label) => normalizeForComparison(label) === normalized);
}

/** Binance interpolates the visible Basic-order count and the filtered contract into one question. */
export function matchesCancelAllQuestion(value, symbol) {
  return matchesBinancePageText(value, BINANCE_PAGE_TEXT.cancelAllDialog) || namesCancelAllContract(value, symbol);
}

/** Only this question proves by itself which orders its confirm button cancels. */
export function namesCancelAllContract(value, symbol) {
  const text = normalizeBinancePageText(value);
  const match = /^您确定要取消 (\S+) 的全部 [1-9]\d* 个未成交基础订单吗？$/u.exec(text)
    || /^Are you sure you want to cancel all [1-9]\d* Basic open orders for (\S+)\?$/.exec(text);
  return match !== null && match[1] === symbol;
}

export function includesBinancePageText(value, labels) {
  const normalized = normalizeForComparison(value);
  return labels.some((label) => normalized.includes(normalizeForComparison(label)));
}

export function includesCompactBinancePageText(value, labels) {
  const normalized = normalizeForComparison(value).replace(/\s+/g, '');
  return labels.some((label) => (
    normalized.includes(normalizeForComparison(label).replace(/\s+/g, ''))
  ));
}

export function startsWithBinancePageText(value, labels) {
  const normalized = normalizeForComparison(value);
  return labels.some((label) => {
    const normalizedLabel = normalizeForComparison(label);
    return normalized === normalizedLabel
      || normalized.startsWith(`${normalizedLabel}(`)
      || normalized.startsWith(`${normalizedLabel} (`);
  });
}

export function parseBinanceTabCount(value, labels) {
  const normalized = normalizeForComparison(value);
  for (const label of labels) {
    const normalizedLabel = normalizeForComparison(label);
    if (!normalized.startsWith(normalizedLabel)) continue;
    const suffix = normalized.slice(normalizedLabel.length);
    const match = /^\s*\(\s*(\d+)\s*\)$/.exec(suffix);
    return match ? Number(match[1]) : null;
  }
  return null;
}

export function buildBinanceTextAlternation(labels) {
  return labels
    .map((label) => String(label).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
}

export function hasBinanceCurrentSymbolOpenOrdersEmptyText(value) {
  return includesBinancePageText(value, BINANCE_PAGE_TEXT.accountOrders.currentSymbolEmpty);
}

export function isBinanceCancelAllText(value) {
  return matchesBinancePageText(value, BINANCE_PAGE_TEXT.accountOrders.cancelAll);
}
