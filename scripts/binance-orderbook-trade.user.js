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
(() => {
  // src/binance-orderbook-trade/contracts/binance-page-text.js
  var freezeLabels = (labels) => Object.freeze(labels);
  var BINANCE_PAGE_TEXT = Object.freeze({
    tradeMode: Object.freeze({
      OPEN: freezeLabels(["开仓", "Open"]),
      CLOSE: freezeLabels(["平仓", "Close"])
    }),
    tradeAction: Object.freeze({
      OPEN_LONG: freezeLabels(["开多", "Open Long"]),
      OPEN_SHORT: freezeLabels(["开空", "Open Short"]),
      CLOSE_LONG: freezeLabels(["平多", "Close Long"]),
      CLOSE_SHORT: freezeLabels(["平空", "Close Short"])
    }),
    availableBalance: freezeLabels(["可用", "Avbl"]),
    postOnly: freezeLabels(["只做Maker", "Post Only"]),
    marketOrder: freezeLabels(["市价", "Market"]),
    // Ticker labels observed on zh-CN and en futures pages on 2026-11-11.
    markPrice: freezeLabels(["标记价格", "Mark"]),
    submitBusy: freezeLabels(["提交中", "Placing", "Loading"]),
    /**
     * Exact text of the sign-in links and buttons on a futures page rendered signed out (zh-CN observed on
     * 2026-12-19 and 2026-12-20; the English label is assumed from Binance's header).
     */
    signIn: freezeLabels(["登录", "Log In"]),
    /**
     * The transfer icon beside the order form's available balance has only this `aria-label` (zh-CN observed on
     * 2026-12-19; the English label is assumed from the order form's own "Transfer" button).
     */
    transferAction: freezeLabels(["划转", "Transfer"]),
    /** Account names from Binance's public `asset-transfer` copy (zh-CN and en), keyed by account code. */
    transferAccount: Object.freeze({
      MAIN: freezeLabels(["现货", "Spot"]),
      CARD: freezeLabels(["资金账户", "Funding"]),
      TOPTION: freezeLabels(["期权账户", "Options"]),
      FUTURE: freezeLabels(["U本位合约账户", "USDⓈ-M Futures"])
    }),
    /**
     * Conditional form selects and its TP/SL switch, observed on zh-CN pages on 2026-12-18. Their English
     * labels have not been observed, so an English form is reported as a dependency break, not guessed.
     */
    conditionalForm: Object.freeze({
      priceType: Object.freeze({
        LIMIT: freezeLabels(["限价"]),
        MARKET: freezeLabels(["市价"]),
        BEST_PRICE: freezeLabels(["最优价"])
      }),
      triggerType: Object.freeze({
        LAST: freezeLabels(["最新"]),
        MARK: freezeLabels(["标记"])
      }),
      takeProfitStopLoss: freezeLabels(["止盈/止损"])
    }),
    /** The Market form's option checkboxes (zh-CN, NVDAUSDT, 2026-12-18); the English labels are unobserved. */
    tradeFormOptions: Object.freeze({
      slippageTolerance: freezeLabels(["滑点容差"]),
      takeProfitStopLoss: freezeLabels(["止盈/止损"])
    }),
    /** Current actionAllMsg/actionAllBasicMsg branches; do not accept conditional-order prompts. */
    cancelAllDialog: freezeLabels([
      "确定取消全部订单？",
      "Cancel all orders?",
      "Are you sure you want to cancel all?",
      "确定取消所有基础委托？",
      "Are you sure you want to cancel all basic orders?"
    ]),
    accountOrders: Object.freeze({
      positionTab: freezeLabels(["仓位", "Positions"]),
      openOrdersTab: freezeLabels(["当前委托", "Open Orders"]),
      historyTab: freezeLabels([
        "历史委托",
        "Order History",
        "历史成交",
        "Trade History",
        "资金流水",
        "Transaction History"
      ]),
      basicSubTab: freezeLabels(["基础单", "Basic"]),
      conditionalSubTab: freezeLabels(["条件委托", "Conditional"]),
      allSubTab: freezeLabels(["全部", "All"]),
      panelEvidence: freezeLabels([
        "基础单",
        "Basic",
        "条件委托",
        "Conditional",
        "Open Orders",
        "成交数量",
        "只减仓",
        "只做Maker",
        "Post Only",
        "生效时间",
        "追单",
        "Chase"
      ]),
      currentSymbolEmpty: freezeLabels([
        "暂无当前委托。",
        "You have no open orders."
      ]),
      cancelAll: freezeLabels([
        "全撤",
        "全部撤单",
        "撤销全部",
        "Cancel All"
      ]),
      hideOtherSymbols: freezeLabels(["隐藏其他合约", "Hide Other Symbols"]),
      rowCancel: freezeLabels(["撤销挂单", "Cancel Order"]),
      /** A Conditional row's quantity cell for a closePosition order; zh observed 2026-12-20, en assumed. */
      closePositionQuantity: freezeLabels(["全部平仓", "Close Position"]),
      perpetual: freezeLabels(["永续", "Perp"])
    })
  });
  function normalizeBinancePageText(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }
  function normalizeForComparison(value) {
    return normalizeBinancePageText(value).toLocaleLowerCase();
  }
  function matchesBinancePageText(value, labels) {
    const normalized = normalizeForComparison(value);
    return labels.some((label) => normalizeForComparison(label) === normalized);
  }
  function matchesCancelAllQuestion(value, symbol) {
    return matchesBinancePageText(value, BINANCE_PAGE_TEXT.cancelAllDialog) || namesCancelAllContract(value, symbol);
  }
  function namesCancelAllContract(value, symbol) {
    const text = normalizeBinancePageText(value);
    const match = /^您确定要取消 (\S+) 的全部 [1-9]\d* 个未成交基础订单吗？$/u.exec(text) || /^Are you sure you want to cancel all [1-9]\d* Basic open orders for (\S+)\?$/.exec(text);
    return match !== null && match[1] === symbol;
  }
  function includesBinancePageText(value, labels) {
    const normalized = normalizeForComparison(value);
    return labels.some((label) => normalized.includes(normalizeForComparison(label)));
  }
  function includesCompactBinancePageText(value, labels) {
    const normalized = normalizeForComparison(value).replace(/\s+/g, "");
    return labels.some((label) => normalized.includes(normalizeForComparison(label).replace(/\s+/g, "")));
  }
  function startsWithBinancePageText(value, labels) {
    const normalized = normalizeForComparison(value);
    return labels.some((label) => {
      const normalizedLabel = normalizeForComparison(label);
      return normalized === normalizedLabel || normalized.startsWith(`${normalizedLabel}(`) || normalized.startsWith(`${normalizedLabel} (`);
    });
  }
  function parseBinanceTabCount(value, labels) {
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
  function buildBinanceTextAlternation(labels) {
    return labels.map((label) => String(label).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  }
  function hasBinanceCurrentSymbolOpenOrdersEmptyText(value) {
    return includesBinancePageText(value, BINANCE_PAGE_TEXT.accountOrders.currentSymbolEmpty);
  }
  function isBinanceCancelAllText(value) {
    return matchesBinancePageText(value, BINANCE_PAGE_TEXT.accountOrders.cancelAll);
  }

  // src/shared/ui-locale.js
  var UI_LOCALE_ZH_CN = "zh-CN";
  var UI_LOCALE_EN = "en";
  var SUPPORTED_UI_LOCALES = Object.freeze([
    UI_LOCALE_ZH_CN,
    UI_LOCALE_EN
  ]);
  function localizedText(zhCN, en) {
    if (typeof zhCN !== "string" || zhCN === "" || typeof en !== "string" || en === "") {
      throw new Error("Localized UI text requires non-empty Chinese and English values");
    }
    return Object.freeze({ zhCN, en });
  }
  function isLocalizedText(value) {
    return Boolean(
      value && typeof value === "object" && typeof value.zhCN === "string" && typeof value.en === "string"
    );
  }
  function formatLocalizedText(value, locale) {
    if (typeof value === "string") return value;
    if (!isLocalizedText(value)) throw new Error("Invalid localized UI text");
    if (locale === UI_LOCALE_ZH_CN) return value.zhCN;
    if (locale === UI_LOCALE_EN) return value.en;
    throw new Error(`Unsupported UI locale: ${locale}`);
  }
  function combineLocalizedText(parts2, separator = "") {
    if (!Array.isArray(parts2) || typeof separator !== "string") {
      throw new Error("Invalid localized UI text composition");
    }
    return localizedText(
      parts2.map((part) => formatLocalizedText(part, UI_LOCALE_ZH_CN)).join(separator),
      parts2.map((part) => formatLocalizedText(part, UI_LOCALE_EN)).join(separator)
    );
  }
  function resolveUiLocaleFromPathname(pathname) {
    const firstSegment = String(pathname || "").split(/[?#]/, 1)[0].split("/").filter(Boolean)[0];
    return firstSegment?.toLowerCase() === "zh-cn" ? UI_LOCALE_ZH_CN : UI_LOCALE_EN;
  }

  // src/binance-orderbook-trade/contracts/panel-copy.js
  var freezeCopy = (copy) => Object.freeze(copy);
  var PANEL_COPY = Object.freeze({
    section: freezeCopy({
      singleOrder: localizedText("单击下单", "Single Order"),
      ladder: localizedText("阶梯下单 · 吃单", "Ladder Orders · Taker")
    }),
    field: freezeCopy({
      clickOrderbook: localizedText("单击订单簿时", "On click"),
      minimumOrderQuantity: localizedText("最小下单量的", "Minimum order qty"),
      minimumOpenQuantity: localizedText("最小开仓量的", "Minimum open qty"),
      minimumCloseQuantity: localizedText("最小平仓量的", "Minimum close qty"),
      ratio: localizedText("比例", "Ratio"),
      orderCount: localizedText("笔数", "Orders"),
      interval: localizedText("间距", "Gap"),
      takerOff: localizedText("关", "Off"),
      pricePrecision: localizedText("精度", "Precision"),
      multiplierUnit: localizedText("倍", "×")
    }),
    action: freezeCopy({
      openLong: localizedText("阶梯开多", "Open Long"),
      openShort: localizedText("阶梯开空", "Open Short"),
      closeLong: localizedText("阶梯平多", "Close Long"),
      closeShort: localizedText("阶梯平空", "Close Short"),
      cancel: localizedText("撤单", "Cancel"),
      cancelRunning: localizedText("撤单处理中", "Cancelling"),
      noOrders: localizedText("无可撤单", "Nothing"),
      accountRebalance: localizedText("账户再平衡", "Account Rebalance"),
      stopLadderByAction: freezeCopy({
        OPEN_LONG: localizedText("停止开多", "Stop Open Long"),
        OPEN_SHORT: localizedText("停止开空", "Stop Open Short"),
        CLOSE_LONG: localizedText("停止平多", "Stop Close Long"),
        CLOSE_SHORT: localizedText("停止平空", "Stop Close Short")
      })
    }),
    side: freezeCopy({
      long: localizedText("多", "Long"),
      short: localizedText("空", "Short"),
      openLong: localizedText("开多", "Open Long"),
      openShort: localizedText("开空", "Open Short"),
      closeLong: localizedText("平多", "Close Long"),
      closeShort: localizedText("平空", "Close Short")
    }),
    state: freezeCopy({
      idle: localizedText("空闲", "Idle"),
      allPositionsClosed: localizedText("已全部平仓", "All positions closed"),
      waitingTradeMode: localizedText("等待开仓/平仓状态", "Waiting for trade mode"),
      waitingPricePrecision: localizedText("等待价格精度", "Waiting for precision"),
      waitingPrecisionOptions: localizedText("等待精度档位", "Waiting for options"),
      loadingPrecisionOptions: localizedText("读取精度档位", "Loading options"),
      minimumQuantityLoading: localizedText("最小量读取中", "Loading minimum qty"),
      minimumQuantityMissing: localizedText("无此合约规则", "No contract rules"),
      minimumQuantityInvalid: localizedText("合约规则无效", "Invalid contract rules"),
      conditionalTriggerValuation: localizedText(
        "条件委托还按触发价核算最小金额：触发价低于盘口和标记价格时，实际数量会更大",
        "A conditional order is also checked at its trigger price: a trigger below the book and mark price sends more"
      ),
      positiveIntegerMultiplier: localizedText("请输入正整数倍数", "Enter a positive integer"),
      noClosablePosition: localizedText("暂无可平仓位", "No position to close")
    }),
    status: freezeCopy({
      precisionUpdated: localizedText("精度推荐已更新", "Precision recommendation updated"),
      precisionOptionsUnavailable: localizedText("档位读取失败，请刷新", "Options unavailable. Refresh."),
      precisionInsufficient: localizedText(
        "近期价格变化不足，请稍后重试",
        "Recent price movement is insufficient. Try again later."
      )
    }),
    aria: freezeCopy({
      decrementMultiplier: localizedText("减少倍数", "Decrease multiplier"),
      incrementMultiplier: localizedText("增加倍数", "Increase multiplier"),
      resetMultiplier: localizedText("重置为 1 倍", "Reset to 1×")
    }),
    cancelBesideLadderFailed: localizedText("撤单未完成", "Cancellation not completed"),
    transferResultUnknown: localizedText(
      "划转结果未知，请核对余额；下次打开划转不会自动确认",
      "Transfer result unknown; check the balances. The next transfer will not be confirmed automatically"
    ),
    automaticRebalance: freezeCopy({
      waitingForFlat: localizedText("自动再平衡：等待账户持续无持仓、无挂单", "Automatic USDT transfer: waiting for stable flat account"),
      waitingForAccess: localizedText("自动再平衡：等待账户操作完成", "Automatic USDT transfer: waiting for account access"),
      checkingAccount: localizedText("自动再平衡：正在检查账户", "Automatic USDT transfer: checking account"),
      completed: localizedText("已自动进行账户再平衡", "Account automatically rebalanced"),
      notRepeated: localizedText("本轮不再自动执行账户再平衡", "No further automatic rebalance in this round"),
      noTransfer: localizedText("自动再平衡：无需划转", "Automatic account rebalance: no transfer needed"),
      paused: localizedText("自动再平衡已暂停：执行条件已变化", "Automatic USDT transfer paused: eligibility changed"),
      stopped: localizedText("自动再平衡已停止：", "Automatic USDT transfer stopped: "),
      eligibilityFailed: localizedText("自动再平衡资格检查失败：", "Automatic USDT eligibility check failed: "),
      retryingAfterTimeout: localizedText(
        "自动再平衡：Binance 请求超时，3 秒后重试",
        "Automatic USDT transfer: Binance request timed out; retrying in 3s"
      ),
      accountBusy: localizedText("账户操作已阻止：其他标签页正在划转资金", "Account operation blocked: another tab is transferring funds"),
      accountBusyThisTab: localizedText("账户操作已阻止：本页正在进行账户再平衡", "Account operation blocked: this tab is rebalancing the account")
    }),
    rebalanceErrors: freezeCopy({
      pageIneligible: localizedText("当前合约页面不符合账户划转条件", "Current futures page is not eligible for account transfers"),
      ordinaryAccountRequired: localizedText("自动划转仅支持普通 U 本位合约账户", "Automatic transfers require an ordinary USD-M Futures account"),
      eligibilityChanged: localizedText("划转前账户执行条件已变化", "Account eligibility changed before transfer"),
      tradingTaskRunning: localizedText("当前仍有交易任务运行", "A trading task is still running"),
      identityUnverified: localizedText("账户身份或模式不受支持或尚未核实", "Unsupported or unverified account identity"),
      identityChanged: localizedText("账户身份已变化", "Account identity changed"),
      flatRequired: localizedText("全账户持仓和当前委托必须为零", "Account-wide positions and open orders must be zero"),
      accountNotFlat: localizedText("全账户仍有持仓或当前委托", "Positions or open orders still exist in the account"),
      invalidRecord: localizedText("自动再平衡记录无效", "Invalid automatic rebalance episode"),
      invalidOutcome: localizedText("自动再平衡结果记录无效", "Invalid automatic rebalance episode outcome")
    }),
    legendLink: freezeCopy({
      label: localizedText("Legend ↗", "Legend ↗"),
      title: localizedText(
        "在新标签页打开 CoinGlass Legend 中的同名币安永续合约",
        "Open the same Binance perpetual in CoinGlass Legend in a new tab"
      )
    }),
    tooltip: freezeCopy({
      singleOrder: localizedText(
        "单击订单簿中的某个价格，按当前方向和数量设置提交一笔订单。",
        "Click a price in the order book to submit one order using the current side and quantity settings."
      ),
      ladder: localizedText(
        "根据当前比例、笔数、间距和价格精度设置，依次提交阶梯订单。右侧选择每轮以市价吃单的比例：关 = 全部只做 Maker；选中比例时，每轮先按比例提交市价单，再把其余笔数挂只做 Maker 单。连续平仓按比例累计到后续轮次，单轮下单至少吃单 1 笔。",
        "Submit ladder orders sequentially using the current ratio, order count, gap, and precision. The options on the right set the share of each round sent as market orders: Off keeps every order Post Only; otherwise each round first sends that share as market orders, then places the rest as Post Only. Continuous close carries fractions to later rounds; a one-round ladder takes at least one."
      ),
      ratio: localizedText(
        "本次阶梯下单使用可开/可平数量的百分比。",
        "Percentage of the available open or close quantity used by this ladder."
      ),
      orderCount: localizedText(
        "计划拆分成多少笔阶梯订单。",
        "Number of orders in the ladder."
      ),
      interval: localizedText(
        "相邻订单跨越多少个订单簿价格级别。",
        "Number of order-book price levels between adjacent orders."
      ),
      pricePrecision: localizedText(
        "与订单簿中的价格精度联动。黄点表示推荐值。比例、笔数、间距会随所选精度恢复对应设置。",
        "Linked to the order-book price precision. The yellow dot marks the recommendation. Ratio, orders, and gap restore their saved values for the selected precision."
      ),
      continuousClose: localizedText(
        "Option/Alt + 单击：连续交易",
        "Option/Alt + click: continuous trading"
      ),
      cancelConditional: localizedText(
        "Option/Alt + 单击：同时撤带数量的条件委托（保留全部平仓）",
        "Option/Alt + click: also cancel conditional orders with a quantity (close-position orders stay)"
      )
    })
  });
  function formatUsdtRebalanceTooltip(ratio) {
    return localizedText(
      `将资金、现货和 U 本位账户的 USDT 按 ${ratio} 分配`,
      `Allocate USDT across Funding, Spot, and USDⓈ-M Futures accounts at a ${ratio} ratio`
    );
  }
  function formatUsdtRebalanceAllocatedStatus(ratio) {
    return localizedText(`USDT 已按 ${ratio} 分配`, `USDT is already allocated at ${ratio}`);
  }
  function formatPrecisionRefreshTooltip(tradeCount) {
    const count = Number(tradeCount);
    if (!Number.isInteger(count) || count <= 1) {
      throw new Error(`价格精度成交样本数无效：${tradeCount}`);
    }
    return localizedText(
      `优先根据最新 ${count} 条成交价；价格变化不足时自动扩大范围，重新计算推荐精度。`,
      `Use the latest ${count} trades first; expand the range when price movement is insufficient and recalculate the recommended precision.`
    );
  }
  var DEPENDENCY_AREAS = Object.freeze({
    "account-orders": Object.freeze({
      label: localizedText("当前委托面板", "Open Orders panel"),
      consequence: localizedText(
        "阶梯下单前的挂单读取、撤单、挂单数量和自动账户再平衡都无法使用；请确认底部「当前委托」标签仍在页面布局中",
        'reading orders before ladders, cancellation, open-order counts and automatic account rebalance cannot work; check that the bottom "Open Orders" tab is still in the page layout'
      ),
      reasons: Object.freeze({
        "open-orders-tab": localizedText("底部当前委托标签结构", "bottom Open Orders tab structure"),
        "native-list": localizedText("当前委托列表组件结构", "Open Orders list component structure"),
        "native-order-row": localizedText("当前委托订单行组件结构", "Open Orders row component structure")
      })
    }),
    "cancel-dialog": Object.freeze({
      label: localizedText("撤单弹窗跟踪", "Cancellation dialog tracking"),
      consequence: localizedText(
        "无法确认本次撤单结果，请核对币安当前委托；可能是币安文案或结构调整，也可能是弹窗未及时出现，请保留此提示供排查",
        "the cancellation result cannot be confirmed; check Binance open orders. The copy or structure may have changed, or the dialog may not have appeared in time; retain this warning for diagnosis"
      ),
      reasons: Object.freeze({
        "dialog-not-observed": localizedText("未观察到符合约定的弹窗", "expected dialog not observed"),
        "dialog-structure": localizedText("弹窗操作结构不符", "dialog action structure mismatch")
      })
    }),
    "conditional-cancel": Object.freeze({
      label: localizedText("条件委托撤单", "Conditional order cancellation"),
      consequence: localizedText(
        "Option/Alt + 撤单无法撤条件委托；点击条件委托行的撤销按钮后未观察到撤单请求，请核对币安当前委托的条件委托",
        "Option/Alt + Cancel cannot cancel conditional orders: a Conditional row's cancel click sent no observed request; check Binance's Conditional open orders"
      ),
      reasons: Object.freeze({
        "no-request": localizedText("撤销按钮未发出撤单请求", "cancel click sent no request")
      })
    }),
    "chart-save": Object.freeze({
      label: localizedText("挂单线保存过滤", "Order-line save filter"),
      consequence: localizedText(
        "已回退币安原生保存，挂单线每次变化都会保存整张图，连续挂单可能再次造成 IndexedDB 积压",
        "Binance's native save is back in effect; every order-line change saves the whole chart, so continuous orders may stall IndexedDB again"
      ),
      reasons: Object.freeze({
        bootstrap: localizedText("图表启动钩子", "chart bootstrap hook"),
        "api-shape": localizedText("图表接口结构", "chart API shape"),
        "subscription-batch": localizedText("保存监听注册顺序", "save listener registration order"),
        "listener-shape": localizedText("保存监听函数结构", "save listener body"),
        "removal-hook": localizedText("挂单线移除钩子", "order-line removal hook"),
        "removal-capture": localizedText("挂单线移除路径", "order-line removal path"),
        "chart-model": localizedText("图表模型接口", "chart model API"),
        "lookup-error": localizedText("图表查询接口", "chart lookup API"),
        "order-tool-name": localizedText("挂单线类型名", "order-line tool name"),
        "coalescer-tool-name": localizedText("连续挂单保存合并的画线类型读取", "drawing type read of continuous-order save coalescing"),
        "event-type": localizedText("画线事件类型", "drawing event type")
      })
    }),
    "chart-write": Object.freeze({
      label: localizedText("图表重复写入过滤", "Unchanged chart write filter"),
      consequence: localizedText(
        "每次图表保存都会重写全部币种的画线记录，磁盘写入和 IndexedDB 压力回升",
        "every chart save rewrites the drawings of every symbol again, raising disk writes and IndexedDB load"
      ),
      reasons: Object.freeze({
        "write-layout": localizedText("图表存储布局", "chart storage layout")
      })
    }),
    "conditional-form": Object.freeze({
      label: localizedText("条件委托单击下单", "Conditional single order"),
      consequence: localizedText(
        "下单框在条件委托时单击订单簿不会下单；请在币安表单中手动下条件单，或切到只做 Maker 或限价后单击",
        "clicking the orderbook while the form is on Conditional places no order; place the conditional order in the Binance form by hand, or switch to Post Only or Limit and click"
      ),
      reasons: Object.freeze({
        "form-selects": localizedText("委托价格和触发价类型选择框", "price type and trigger type selects"),
        "select-trigger": localizedText("选择框展开入口", "select opener"),
        "select-option": localizedText("选择框选项", "select option")
      })
    }),
    "market-form": Object.freeze({
      label: localizedText("市价单击下单", "Market single order"),
      consequence: localizedText(
        "下单框在市价时单击订单簿不会下单；请在币安表单中手动下市价单，或切到只做 Maker 或限价后单击",
        "clicking the orderbook while the form is on Market places no order; place the market order in the Binance form by hand, or switch to Post Only or Limit and click"
      ),
      reasons: Object.freeze({
        "form-options": localizedText("滑点容差和止盈/止损选项", "slippage tolerance and TP/SL options")
      })
    }),
    "i18n-usage": Object.freeze({
      label: localizedText("翻译统计拦截", "Translation usage block"),
      consequence: localizedText(
        "币安的翻译使用统计又会写入 IndexedDB，长时间交易后刷新页面可能一次排队上万个事务",
        "Binance's translation usage telemetry writes to IndexedDB again; after long trading sessions a reload may queue thousands of transactions at once"
      ),
      reasons: Object.freeze({
        "usage-db-name": localizedText("统计数据库名称", "usage database name"),
        "usage-db-missing": localizedText("统计数据库未出现", "usage database not opened")
      })
    }),
    "legend-link": Object.freeze({
      label: localizedText("Legend 跳转按钮", "Legend link"),
      consequence: localizedText(
        "顶部导航栏按钮区的「Legend ↗」按钮不会出现",
        'the "Legend ↗" link in the page header button group does not appear'
      ),
      reasons: Object.freeze({
        "page-header": localizedText("顶部导航栏结构", "page header structure")
      })
    }),
    "trade-quantity": Object.freeze({
      label: localizedText("可开/可平数量", "Openable/closeable quantity"),
      consequence: localizedText(
        "读不到可开和可平数量，阶梯下单和平仓方向判断都停在等待状态",
        "openable and closeable quantities cannot be read; ladders and close-direction checks stay pending"
      ),
      reasons: Object.freeze({
        testid: localizedText("数量字段标识", "quantity field ids")
      })
    }),
    "depth-profile": Object.freeze({
      label: localizedText("深度剖面", "Depth profile"),
      consequence: localizedText(
        "图表上不显示深度剖面",
        "the depth profile is not drawn on the chart"
      ),
      reasons: Object.freeze({
        "chart-geometry": localizedText("图表价格轴结构", "chart price axis structure"),
        "chart-host": localizedText("图表宿主结构", "chart host structure")
      })
    }),
    "orderbook-precision": Object.freeze({
      label: localizedText("盘口精度档位", "Order book precision options"),
      consequence: localizedText(
        "读不到盘口精度档位，精度推荐和切换精度不可用",
        "the order book precision options cannot be read; precision recommendation and switching are unavailable"
      ),
      reasons: Object.freeze({
        "precision-menu": localizedText("精度下拉菜单结构", "precision menu structure")
      })
    }),
    "request-headers": Object.freeze({
      label: localizedText("币安请求头", "Binance request headers"),
      consequence: localizedText(
        "自动杠杆重置、持仓检查和自动账户再平衡等直接调用币安接口的功能不可用",
        "automatic leverage reset, position checks, automatic account rebalance and other direct Binance API calls are unavailable"
      ),
      reasons: Object.freeze({
        "bapi-fetch": localizedText("币安自身接口请求", "Binance's own API requests"),
        "csrf-derivation": localizedText("csrftoken 与 cr00 会话 cookie 的对应关系", "how csrftoken derives from the cr00 session cookie")
      })
    }),
    "order-form-height": Object.freeze({
      label: localizedText("下单区高度", "Order form height"),
      consequence: localizedText(
        "下单区仍限高 730px，下半部分需要在下单区内滚动才能看到",
        "the order form stays capped at 730px; scroll inside it to reach its lower part"
      ),
      reasons: Object.freeze({
        "form-box": localizedText("下单区外框结构", "order form box structure")
      })
    }),
    "order-type-menu": Object.freeze({
      label: localizedText("下单类型切换", "Order type switching"),
      consequence: localizedText(
        "下单框停在条件委托等类型时，阶梯无法切回只做 Maker 而不会启动，「条件委托」按钮也可能失效；请手动选择下单类型",
        'while the form is on Conditional or another menu type, ladders cannot return to Post Only and do not start, and the "Conditional" button may not work; choose the order type by hand'
      ),
      reasons: Object.freeze({
        "tabs-not-recognized": localizedText("下单类型标签结构", "order type tab structure"),
        "slot-not-found": localizedText("下单类型菜单入口", "order type menu entry"),
        "option-not-found": localizedText("下单类型菜单选项", "order type menu option")
      })
    }),
    "taker-mark-price": Object.freeze({
      label: localizedText("吃单标记价格", "Taker mark price"),
      consequence: localizedText(
        "开仓吃单无法按标记价格核对最小下单金额，这些吃单会改为只做 Maker 挂单；市价和条件委托的开仓单击也不会下单",
        "opening taker orders cannot be checked against the minimum notional at the mark price, so they are placed Post Only; opening market and conditional clicks place no order"
      ),
      reasons: Object.freeze({
        "ticker-label": localizedText("行情栏标记价格", "ticker mark price")
      })
    }),
    "trade-sound": Object.freeze({
      label: localizedText("成交提示音分币种", "Per-symbol trade sound"),
      consequence: localizedText(
        "其他币种成交时，所有标签页都会响提示音",
        "every tab plays the trade sound when any symbol fills"
      ),
      reasons: Object.freeze({
        "sound-stream": localizedText("账户订单推送", "account order stream"),
        "sound-asset": localizedText("提示音文件", "trade sound file")
      })
    }),
    "orderbook-dots": Object.freeze({
      label: localizedText("订单簿条件委托标记", "Order book conditional-order dots"),
      consequence: localizedText(
        "订单簿上不显示条件委托触发价的圆点；基础委托的黄点不受影响",
        "the order book shows no dots at conditional trigger prices; Basic-order yellow dots are unaffected"
      ),
      reasons: Object.freeze({
        "conditional-orders": localizedText("条件委托列表接口", "conditional order list API"),
        "price-cell": localizedText("订单簿价格单元格", "order book price cell")
      })
    }),
    "transfer-icon": Object.freeze({
      label: localizedText("划转图标", "Transfer icon"),
      consequence: localizedText(
        "点「可用」旁的划转图标只会填好金额、不会自动确认；下单区的「划转」按钮不受影响",
        "the transfer icon beside the available balance only fills in the amount and does not confirm; the order form's Transfer button still confirms"
      ),
      reasons: Object.freeze({
        label: localizedText("图标的划转标签", "icon transfer label")
      })
    }),
    "transfer-dialog": Object.freeze({
      label: localizedText("划转弹窗辅助", "Transfer dialog assistant"),
      consequence: localizedText(
        "不会自动选择账户、填写金额或确认，币安原生划转仍可手动使用；划转前请核对账户和金额",
        "the source account and amount are not filled in or confirmed; Binance's own transfer dialog still works by hand. Check the account and amount before transferring"
      ),
      reasons: Object.freeze({
        "dialog-request": localizedText("弹窗余额请求", "dialog balance request"),
        "dialog-structure": localizedText("弹窗结构", "dialog structure"),
        "wallet-response": localizedText("账户余额格式", "wallet balance format"),
        "available-balance": localizedText("可用资产显示", "available balance display"),
        "source-select": localizedText("转出账户选择", "source account selection"),
        "amount-input": localizedText("金额输入框", "amount input"),
        "confirm-button": localizedText("确认按钮", "confirm button"),
        "confirm-request": localizedText("自动确认的划转请求", "automatically confirmed transfer request")
      })
    })
  });
  var TRANSFER_DIALOG_COPY = Object.freeze({
    loading: localizedText("加载中…", "Loading…"),
    failed: localizedText("余额读取失败，请重新打开", "Balance unavailable; reopen this dialog")
  });
  var DEPENDENCY_ALERT = localizedText(
    "⚠ 币安依赖检查异常，可能需更新脚本",
    "⚠ Binance dependency check failed; script update may be needed"
  );
  function formatDependencyAlertTooltip(entries) {
    if (!Array.isArray(entries) || !entries.length) throw new Error("Dependency alert requires at least one break");
    const groups = /* @__PURE__ */ new Map();
    for (const { area, reason, detail } of entries) {
      const definition = DEPENDENCY_AREAS[area];
      if (!definition) throw new Error(`Unknown dependency area: ${area}`);
      const label = definition.reasons[reason];
      if (!label) throw new Error(`Unknown ${area} dependency break: ${reason}`);
      if (!groups.has(area)) groups.set(area, { definition, labels: [], details: [] });
      const group = groups.get(area);
      group.labels.push(label);
      group.details.push(detail);
    }
    const lines = (locale) => [...groups.values()].map(({ definition, labels, details }) => locale === "zhCN" ? `${definition.label.zhCN}失效（${labels.map((label) => label.zhCN).join("、")}）：${definition.consequence.zhCN}。细节：${details.join("; ")}` : `${definition.label.en} broken (${labels.map((label) => label.en).join(", ")}): ${definition.consequence.en}. Details: ${details.join("; ")}`);
    return localizedText(lines("zhCN").join("\n"), lines("en").join("\n"));
  }

  // src/shared/binance-symbol.js
  var BINANCE_SYMBOL_CHARACTERS = "\\p{L}\\p{N}_";
  var SYMBOL_PATTERN = new RegExp(`^[${BINANCE_SYMBOL_CHARACTERS}]+$`, "u");
  function isBinanceSymbol(value) {
    if (typeof value !== "string" || value !== value.toUpperCase()) return false;
    const match = value.match(SYMBOL_PATTERN);
    return Boolean(match && match[0] === value);
  }

  // src/binance-orderbook-trade/core/cancel-orders.js
  var PERPETUAL_LABEL_PATTERN = buildBinanceTextAlternation(
    BINANCE_PAGE_TEXT.accountOrders.perpetual
  );
  var ORDER_CONTRACT_PATTERN = `[${BINANCE_SYMBOL_CHARACTERS}]+(?:USDT|USDC)`;
  var ORDER_SYMBOL_CELL_PATTERN = new RegExp(
    `^(${ORDER_CONTRACT_PATTERN})(?:\\s*(?:${PERPETUAL_LABEL_PATTERN}))?$`,
    "iu"
  );
  function normalizeText(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }
  function isOpenOrdersTabText(text) {
    return startsWithBinancePageText(text, BINANCE_PAGE_TEXT.accountOrders.openOrdersTab);
  }
  function parseOpenOrdersTabCount(text) {
    return parseBinanceTabCount(text, BINANCE_PAGE_TEXT.accountOrders.openOrdersTab);
  }
  function parseOpenOrderContractSymbol(text) {
    const normalized = normalizeText(text);
    const match = normalized.match(ORDER_SYMBOL_CELL_PATTERN);
    return match && match[0] === normalized ? match[1].toUpperCase() : null;
  }
  function isOpenOrderRowCurrentSymbol(symbolText, symbol) {
    return parseOpenOrderContractSymbol(symbolText) === String(symbol || "").toUpperCase();
  }
  function readVisibleOpenOrderSymbolsText(text) {
    const normalized = String(text || "").toUpperCase();
    const symbols = /* @__PURE__ */ new Set();
    const pattern = new RegExp(
      `(?:^|[^${BINANCE_SYMBOL_CHARACTERS}])(?:\\d{1,2}:\\d{2}(?::\\d{2})?)?(${ORDER_CONTRACT_PATTERN})\\s*(?:${PERPETUAL_LABEL_PATTERN})(?=\\s|$)|^[\\t ]*(${ORDER_CONTRACT_PATTERN})[\\t ]*$`,
      "gimu"
    );
    let match = pattern.exec(normalized);
    while (match) {
      symbols.add(match[1] ?? match[2]);
      match = pattern.exec(normalized);
    }
    return Array.from(symbols);
  }
  function isOpenOrdersScopeLimitedToSymbolText(text, symbol) {
    const normalizedSymbol = String(symbol || "").toUpperCase();
    if (!normalizedSymbol) return false;
    const visibleSymbols = readVisibleOpenOrderSymbolsText(text);
    return visibleSymbols.length > 0 && visibleSymbols.every((visibleSymbol) => visibleSymbol === normalizedSymbol);
  }
  function isOpenOrdersScopeConfirmedForSymbolText(text, symbol, filterChecked) {
    if (filterChecked !== true) return false;
    const visibleSymbols = readVisibleOpenOrderSymbolsText(text);
    if (visibleSymbols.length > 0) return isOpenOrdersScopeLimitedToSymbolText(text, symbol);
    return true;
  }
  function isCurrentSymbolOpenOrdersFilterReady({
    scopeText,
    symbol,
    filterChecked,
    cancelAllAvailable
  }) {
    if (filterChecked !== true) return false;
    const visibleSymbols = readVisibleOpenOrderSymbolsText(scopeText);
    if (visibleSymbols.length > 0) {
      return isOpenOrdersScopeLimitedToSymbolText(scopeText, symbol);
    }
    return !cancelAllAvailable && hasBinanceCurrentSymbolOpenOrdersEmptyText(scopeText);
  }
  function isFilteredCurrentSymbolOpenOrdersEmpty({
    scopeText,
    symbol,
    filterChecked,
    cancelAllAvailable
  }) {
    if (!String(symbol || "").trim()) return false;
    if (filterChecked !== true || cancelAllAvailable) return false;
    if (!hasBinanceCurrentSymbolOpenOrdersEmptyText(scopeText)) return false;
    return readVisibleOpenOrderSymbolsText(scopeText).length === 0;
  }
  function isCurrentSymbolOpenOrdersClearCandidate({ scopeText, symbol, openOrdersCount }) {
    const visibleSymbols = readVisibleOpenOrderSymbolsText(scopeText);
    if (visibleSymbols.length > 0 && !isOpenOrdersScopeLimitedToSymbolText(scopeText, symbol)) {
      return false;
    }
    if (openOrdersCount === 0) return true;
    return visibleSymbols.length === 0;
  }
  function isCurrentSymbolOpenOrdersDefinitivelyClear({ scopeText, symbol, openOrdersCount }) {
    return openOrdersCount === 0 && isCurrentSymbolOpenOrdersClearCandidate({
      scopeText,
      symbol,
      openOrdersCount
    });
  }
  function updateOpenOrdersClearStability({
    clearCandidate,
    clearCandidateSince,
    nowMs,
    settleMs
  }) {
    if (!clearCandidate) return { clearCandidateSince: null, cleared: false };
    const nextCandidateSince = clearCandidateSince ?? nowMs;
    return {
      clearCandidateSince: nextCandidateSince,
      cleared: nowMs - nextCandidateSince >= settleMs
    };
  }
  function shouldContinueOpenOrdersClearObservation({
    nowMs,
    deadlineMs,
    clearCandidate
  }) {
    return nowMs < deadlineMs || clearCandidate;
  }
  function resolveCancelSymbolButtonPresentation({
    singleOrderRunning,
    cancelRunning,
    noOrdersFeedback
  }) {
    return {
      disabled: Boolean(singleOrderRunning || cancelRunning),
      label: cancelRunning ? PANEL_COPY.action.cancelRunning : noOrdersFeedback && !singleOrderRunning ? PANEL_COPY.action.noOrders : PANEL_COPY.action.cancel
    };
  }
  function hasCurrentSymbolOpenOrdersEvidence({
    scopeText,
    symbol,
    symbolFilterOk,
    cancelAllAvailable
  }) {
    const normalizedSymbol = String(symbol || "").toUpperCase();
    if (!normalizedSymbol) return false;
    const visibleSymbols = readVisibleOpenOrderSymbolsText(scopeText);
    if (visibleSymbols.includes(normalizedSymbol)) return true;
    if (visibleSymbols.length > 0) return false;
    return Boolean(symbolFilterOk && cancelAllAvailable);
  }

  // src/binance-orderbook-trade/core/close-action.js
  function resolveConfirmedCloseDirection(closeContext, selectedSide) {
    if (!closeContext?.knowsLong || !closeContext?.knowsShort) return null;
    if (closeContext.hasLong && closeContext.hasShort) {
      return selectedSide === "SHORT" ? "SHORT" : "LONG";
    }
    if (closeContext.hasLong) return "LONG";
    if (closeContext.hasShort) return "SHORT";
    return null;
  }
  function resolveCloseDisplayQuantities({
    rawLongQty,
    rawShortQty,
    cachedLongQty = null,
    cachedShortQty = null,
    transitionPending = false
  }) {
    if (transitionPending) {
      return {
        longQty: cachedLongQty,
        shortQty: cachedShortQty,
        isUsingCache: cachedLongQty != null || cachedShortQty != null,
        shouldCommit: false
      };
    }
    return {
      longQty: rawLongQty ?? cachedLongQty,
      shortQty: rawShortQty ?? cachedShortQty,
      isUsingCache: rawLongQty == null && cachedLongQty != null || rawShortQty == null && cachedShortQty != null,
      shouldCommit: rawLongQty != null || rawShortQty != null
    };
  }
  function shouldDisableCloseControl({
    actionDisabled = false,
    knowsPosition,
    hasPosition
  }) {
    return Boolean(actionDisabled || knowsPosition && !hasPosition);
  }

  // src/binance-orderbook-trade/core/decimal.js
  function pow10(exp) {
    let result = 1n;
    for (let i = 0; i < exp; i += 1) result *= 10n;
    return result;
  }
  function parseDecimalString(value) {
    const raw = String(value ?? "").replace(/,/g, "").trim();
    if (!/^\d+(\.\d+)?$/.test(raw)) return null;
    const [intPart, fracPart = ""] = raw.split(".");
    return {
      digits: BigInt(intPart + fracPart),
      scale: fracPart.length
    };
  }
  function formatDecimalParts(digits, scale) {
    const negative = digits < 0n;
    const absDigits = negative ? -digits : digits;
    const raw = absDigits.toString();
    if (scale === 0) return `${negative ? "-" : ""}${raw}`;
    const padded = raw.padStart(scale + 1, "0");
    const head = padded.slice(0, -scale) || "0";
    const tail = padded.slice(-scale).replace(/0+$/, "");
    return `${negative ? "-" : ""}${tail ? `${head}.${tail}` : head}`;
  }
  function normalizeDecimalString(value) {
    const parsed = parseDecimalString(value);
    return parsed ? formatDecimalParts(parsed.digits, parsed.scale) : null;
  }
  function compareDecimalStrings(a, b) {
    const left = parseDecimalString(a);
    const right = parseDecimalString(b);
    if (!left || !right) return null;
    const scale = Math.max(left.scale, right.scale);
    const leftDigits = left.digits * pow10(scale - left.scale);
    const rightDigits = right.digits * pow10(scale - right.scale);
    if (leftDigits === rightDigits) return 0;
    return leftDigits > rightDigits ? 1 : -1;
  }
  function addDecimalStrings(a, b) {
    const left = parseDecimalString(a);
    const right = parseDecimalString(b);
    if (!left || !right) return null;
    const scale = Math.max(left.scale, right.scale);
    const leftDigits = left.digits * pow10(scale - left.scale);
    const rightDigits = right.digits * pow10(scale - right.scale);
    return formatDecimalParts(leftDigits + rightDigits, scale);
  }
  function subtractDecimalStrings(a, b) {
    const left = parseDecimalString(a);
    const right = parseDecimalString(b);
    if (!left || !right) return null;
    const scale = Math.max(left.scale, right.scale);
    const leftDigits = left.digits * pow10(scale - left.scale);
    const rightDigits = right.digits * pow10(scale - right.scale);
    if (leftDigits < rightDigits) return null;
    return formatDecimalParts(leftDigits - rightDigits, scale);
  }
  function maxDecimalString(a, b) {
    if (!a) return normalizeDecimalString(b);
    if (!b) return normalizeDecimalString(a);
    const cmp = compareDecimalStrings(a, b);
    if (cmp == null) return normalizeDecimalString(a) || normalizeDecimalString(b);
    return cmp >= 0 ? normalizeDecimalString(a) : normalizeDecimalString(b);
  }
  function ceilQtyByNotional(notional, price, stepSize) {
    const n = parseDecimalString(notional);
    const p = parseDecimalString(price);
    const s = parseDecimalString(stepSize);
    if (!n || !p || !s || p.digits <= 0n || s.digits <= 0n) return null;
    let numerator = n.digits;
    let denominator = p.digits * s.digits;
    const exp = p.scale + s.scale - n.scale;
    if (exp >= 0) {
      numerator *= pow10(exp);
    } else {
      denominator *= pow10(-exp);
    }
    const steps = (numerator + denominator - 1n) / denominator;
    return formatDecimalParts(steps * s.digits, s.scale);
  }
  function multiplyDecimalByInt(decimalValue, intValue) {
    const raw = String(decimalValue || "").trim();
    const multiplier = String(intValue || "").trim();
    if (!/^\d+(\.\d+)?$/.test(raw)) return null;
    if (!/^\d+$/.test(multiplier) || Number(multiplier) <= 0) return null;
    const parts2 = raw.split(".");
    const intPart = parts2[0];
    const fracPart = parts2[1] || "";
    const scale = fracPart.length;
    const base = BigInt(intPart + fracPart);
    const multi = BigInt(multiplier);
    const product = (base * multi).toString();
    if (scale === 0) return product;
    const padded = product.padStart(scale + 1, "0");
    const head = padded.slice(0, -scale) || "0";
    const tail = padded.slice(-scale).replace(/0+$/, "");
    return tail ? `${head}.${tail}` : head;
  }
  function multiplyDecimalByRatio(decimalValue, numerator, denominator) {
    const parsed = parseDecimalString(decimalValue);
    const num = parseDecimalString(numerator);
    const den = parseDecimalString(denominator);
    if (!parsed || !num || !den || num.digits <= 0n || den.digits <= 0n) return null;
    const denominatorIntegerDigits = Math.max(0, den.digits.toString().length - den.scale);
    const resultScale = parsed.scale + num.scale + Math.max(0, denominatorIntegerDigits - 1);
    let scaledNumerator = parsed.digits * num.digits;
    let scaledDenominator = den.digits;
    const scaleExp = den.scale + resultScale - parsed.scale - num.scale;
    if (scaleExp >= 0) {
      scaledNumerator *= pow10(scaleExp);
    } else {
      scaledDenominator *= pow10(-scaleExp);
    }
    const digits = scaledNumerator / scaledDenominator;
    return formatDecimalParts(digits, resultScale);
  }
  function floorDecimalToStep(decimalValue, stepSize) {
    const value = parseDecimalString(decimalValue);
    const step = parseDecimalString(stepSize);
    if (!value || !step || step.digits <= 0n) return null;
    const scale = Math.max(value.scale, step.scale);
    const valueDigits = value.digits * pow10(scale - value.scale);
    const stepDigits = step.digits * pow10(scale - step.scale);
    const steps = valueDigits / stepDigits;
    return formatDecimalParts(steps * step.digits, step.scale);
  }
  function isPositiveDecimalString(value) {
    const parsed = parseDecimalString(value);
    return !!parsed && parsed.digits > 0n;
  }
  function isDecimalAtLeast(value, minimum) {
    const cmp = compareDecimalStrings(value, minimum);
    return cmp != null && cmp >= 0;
  }

  // src/binance-orderbook-trade/core/auto-open-leverage.js
  var POSITION_STATUSES = /* @__PURE__ */ new Set(["unknown", "has_position", "flat"]);
  function createPositionPayloadContractError(message) {
    const error = new Error(message);
    error.name = "PositionPayloadContractError";
    return error;
  }
  function parsePositionAmount(value) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && /^-?(?:\d+\.?\d*|\.\d+)$/.test(value.trim())) {
      return Number(value);
    }
    throw createPositionPayloadContractError(`持仓数量无效：${String(value)}`);
  }
  function parsePositionQuantity(value) {
    parsePositionAmount(value);
    const raw = String(value).trim();
    const negative = raw.startsWith("-");
    const magnitude = negative ? raw.slice(1) : raw;
    let quantity;
    if (typeof value === "number" && /e/i.test(magnitude)) {
      const [coefficient, exponent] = magnitude.toLowerCase().split("e");
      const [integer, fraction = ""] = coefficient.split(".");
      const scale = fraction.length - Number(exponent);
      const digits = BigInt(integer + fraction);
      quantity = scale >= 0 ? formatDecimalParts(digits, scale) : formatDecimalParts(digits * 10n ** BigInt(-scale), 0);
    } else {
      quantity = normalizeDecimalString(magnitude.replace(/^\./, "0.").replace(/\.$/, ".0"));
    }
    if (quantity === null) throw createPositionPayloadContractError("Invalid position quantity");
    return { negative, quantity };
  }
  function resolveSymbolPositionStatus(payload, symbol) {
    if (payload?.success !== true) throw createPositionPayloadContractError("持仓接口返回失败");
    if (!Array.isArray(payload.data)) throw createPositionPayloadContractError("持仓接口数据格式异常");
    if (!symbol) throw createPositionPayloadContractError("持仓接口缺少交易对");
    const positions = payload.data.filter((position) => position?.symbol === symbol);
    const hasPosition = positions.some((position) => parsePositionAmount(position.positionAmount) !== 0);
    return {
      status: hasPosition ? "has_position" : "flat",
      matchingPositionCount: positions.length
    };
  }
  function resolveSymbolPositionSideStatus(payload, symbol, side) {
    if (payload?.success !== true) throw createPositionPayloadContractError("持仓接口返回失败");
    if (!Array.isArray(payload.data)) throw createPositionPayloadContractError("持仓接口数据格式异常");
    if (!symbol) throw createPositionPayloadContractError("持仓接口缺少交易对");
    if (side !== "LONG" && side !== "SHORT") {
      throw createPositionPayloadContractError(`目标持仓方向无效：${String(side)}`);
    }
    const positions = payload.data.filter((position) => position?.symbol === symbol);
    let matchingPositionCount = 0;
    let positionQty = "0";
    for (const position of positions) {
      const positionSide = position.positionSide;
      if (!["BOTH", "LONG", "SHORT"].includes(positionSide)) {
        throw createPositionPayloadContractError(`持仓方向无效：${String(positionSide)}`);
      }
      const { negative, quantity } = parsePositionQuantity(position.positionAmount);
      if (positionSide === side) {
        matchingPositionCount += 1;
        positionQty = addDecimalStrings(positionQty, quantity);
        continue;
      }
      if (positionSide === "BOTH") {
        matchingPositionCount += 1;
        if (side === "LONG" && !negative || side === "SHORT" && negative) {
          positionQty = addDecimalStrings(positionQty, quantity);
        }
      }
    }
    return {
      status: positionQty !== "0" ? "has_position" : "flat",
      matchingPositionCount,
      positionQty
    };
  }
  function observeAutoOpenLeveragePositionState(previousState, observation) {
    const { symbol, status } = observation;
    if (!symbol) throw new Error("自动杠杆检查缺少交易对");
    if (!POSITION_STATUSES.has(status)) {
      throw new Error(`自动杠杆持仓状态无效：${status}`);
    }
    const isSameSymbol = previousState?.symbol === symbol;
    const previousKnownStatus = isSameSymbol ? previousState.lastKnownStatus : null;
    const lastKnownStatus = status === "unknown" ? previousKnownStatus : status;
    return {
      state: { symbol, lastKnownStatus },
      shouldReset: status === "flat" && previousKnownStatus !== "flat"
    };
  }

  // src/binance-orderbook-trade/core/automatic-usdt-rebalance.js
  function readAutomaticRebalanceEpisode(serialized) {
    if (serialized === null) return { version: 1, status: "active" };
    const record = JSON.parse(serialized);
    if (record?.version !== 1 || !["active", "consumed"].includes(record.status)) {
      throw new Error("Invalid automatic rebalance episode");
    }
    if (Object.hasOwn(record, "outcome") && (record.status !== "consumed" || record.outcome !== "automatic_completed")) {
      throw new Error("Invalid automatic rebalance episode outcome");
    }
    return record;
  }
  function observeAutomaticRebalanceActivity(record, flat) {
    if (!flat && record.status === "consumed") return { version: 1, status: "active" };
    return record;
  }
  function assertCompleteOpenOrders(payload) {
    if (payload?.success !== true || !Array.isArray(payload.data)) {
      throw new Error("Invalid complete open-order response");
    }
    return payload.data.length;
  }

  // src/binance-orderbook-trade/core/usdt-rebalance.js
  var USDT_SCALE = 8;
  var ACCOUNT_ORDER = ["FUNDING", "MAIN", "UMFUTURE"];
  var USDT_REBALANCE_ACCOUNTS = Object.freeze({
    FUNDING: Object.freeze({
      accountType: "CARD",
      bapiCode: "CARD",
      label: "资金"
    }),
    MAIN: Object.freeze({
      accountType: "MAIN",
      bapiCode: "MAIN",
      label: "现货"
    }),
    UMFUTURE: Object.freeze({
      accountType: "FUTURE",
      bapiCode: "FUTURE",
      label: "U本位合约"
    })
  });
  function assertUsdtRebalanceAllocation(percents) {
    const accounts = Object.keys(percents ?? {});
    if (accounts.length !== ACCOUNT_ORDER.length || !ACCOUNT_ORDER.every((code) => accounts.includes(code))) {
      throw new Error("USDT 再平衡比例必须且只能包含资金、现货和 U本位合约");
    }
    if (!ACCOUNT_ORDER.every((code) => Number.isSafeInteger(percents[code]) && percents[code] >= 1)) {
      throw new Error("USDT 再平衡比例必须是不小于 1 的整数百分比");
    }
    if (ACCOUNT_ORDER.reduce((sum, code) => sum + percents[code], 0) !== 100) {
      throw new Error("USDT 再平衡比例合计必须为 100");
    }
  }
  function formatUsdtRebalanceRatio(percents) {
    assertUsdtRebalanceAllocation(percents);
    const gcd = (left, right) => right === 0 ? left : gcd(right, left % right);
    const divisor = ACCOUNT_ORDER.reduce((value, code) => gcd(value, percents[code]), 0);
    return ACCOUNT_ORDER.map((code) => percents[code] / divisor).join(":");
  }
  function parsePositionAmount2(value) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && /^-?(?:\d+\.?\d*|\.\d+)$/.test(value.trim())) {
      return Number(value);
    }
    throw new Error(`持仓数量无效：${String(value)}`);
  }
  function requireDecimal(value, message) {
    const normalized = normalizeDecimalString(value);
    if (normalized == null) throw new Error(message);
    return normalized;
  }
  function decimalToUnits(value) {
    const normalized = requireDecimal(value, `USDT 余额无效：${String(value)}`);
    const parsed = parseDecimalString(normalized);
    if (parsed.scale > USDT_SCALE) throw new Error("USDT 余额精度超过 8 位");
    return parsed.digits * 10n ** BigInt(USDT_SCALE - parsed.scale);
  }
  function unitsToDecimal(units) {
    return formatDecimalParts(units, USDT_SCALE);
  }
  function isZeroDecimal(value) {
    return decimalToUnits(value) === 0n;
  }
  function resolveAllFuturesPositionStatus(payload) {
    if (payload?.success !== true) throw new Error(payload?.message || "持仓接口返回失败");
    if (!Array.isArray(payload.data)) throw new Error("持仓接口数据格式异常");
    let positionCount = 0;
    for (const position of payload.data) {
      if (!position || typeof position.symbol !== "string" || !position.symbol) {
        throw new Error("持仓接口缺少交易对");
      }
      if (parsePositionAmount2(position.positionAmount) !== 0) positionCount += 1;
    }
    return {
      status: positionCount === 0 ? "flat" : "has_position",
      positionCount
    };
  }
  function readWalletUsdtBalance(wallet, account) {
    if (wallet.activate !== true) throw new Error(`${account.label}账户未启用`);
    if (!Array.isArray(wallet.assetBalances)) {
      throw new Error(`${account.label}账户余额格式异常`);
    }
    const matches = wallet.assetBalances.filter((asset) => asset?.asset === "USDT");
    if (matches.length > 1) throw new Error(`${account.label}账户存在重复的 USDT 余额`);
    if (matches.length === 0) return "0";
    const balance = matches[0];
    const free = requireDecimal(balance.free, `${account.label}账户 USDT 可用余额无效`);
    const locked = requireDecimal(balance.locked, `${account.label}账户 USDT 锁定余额无效`);
    const freeze = requireDecimal(balance.freeze, `${account.label}账户 USDT 冻结余额无效`);
    const withdrawing = requireDecimal(
      balance.withdrawing,
      `${account.label}账户 USDT 划出中余额无效`
    );
    if (![locked, freeze, withdrawing].every(isZeroDecimal)) {
      throw new Error(`${account.label}账户仍有不可划转 USDT`);
    }
    return free;
  }
  function parseUsdtWalletBalances(payload) {
    if (payload?.success !== true) throw new Error(payload?.message || "钱包余额接口返回失败");
    if (!Array.isArray(payload.data)) throw new Error("钱包余额接口数据格式异常");
    const balances = {};
    for (const accountCode of ACCOUNT_ORDER) {
      const account = USDT_REBALANCE_ACCOUNTS[accountCode];
      const matches = payload.data.filter((wallet) => wallet?.accountType === account.accountType);
      if (matches.length === 0) throw new Error(`钱包余额缺少 ${account.label}账户`);
      if (matches.length > 1) throw new Error(`钱包余额存在重复的${account.label}账户`);
      const free = readWalletUsdtBalance(matches[0], account);
      balances[accountCode] = accountCode === "UMFUTURE" ? null : free;
    }
    return balances;
  }
  function withFuturesTransferableBalance(balances, payload) {
    if (payload?.success !== true) {
      throw new Error(`U本位可划转余额读取失败：${payload?.message || "未知错误"}`);
    }
    const transferable = requireDecimal(payload.data, "U本位可划转余额无效");
    return {
      FUNDING: balances.FUNDING,
      MAIN: balances.MAIN,
      UMFUTURE: transferable
    };
  }
  function buildUsdtRebalancePlan(rawBalances, percents) {
    assertUsdtRebalanceAllocation(percents);
    const beforeUnits = Object.fromEntries(
      ACCOUNT_ORDER.map((accountCode) => [accountCode, decimalToUnits(rawBalances[accountCode])])
    );
    const totalUnits = ACCOUNT_ORDER.reduce((sum, accountCode) => sum + beforeUnits[accountCode], 0n);
    const targetUnits = {
      FUNDING: totalUnits * BigInt(percents.FUNDING) / 100n,
      MAIN: totalUnits * BigInt(percents.MAIN) / 100n,
      UMFUTURE: 0n
    };
    targetUnits.UMFUTURE = totalUnits - targetUnits.FUNDING - targetUnits.MAIN;
    const donors = ACCOUNT_ORDER.filter((accountCode) => beforeUnits[accountCode] > targetUnits[accountCode]).map((accountCode) => ({
      accountCode,
      remaining: beforeUnits[accountCode] - targetUnits[accountCode]
    }));
    const recipients = ACCOUNT_ORDER.filter((accountCode) => beforeUnits[accountCode] < targetUnits[accountCode]).map((accountCode) => ({
      accountCode,
      remaining: targetUnits[accountCode] - beforeUnits[accountCode]
    }));
    const transfers = [];
    let donorIndex = 0;
    let recipientIndex = 0;
    while (donorIndex < donors.length && recipientIndex < recipients.length) {
      const donor = donors[donorIndex];
      const recipient = recipients[recipientIndex];
      const amount = donor.remaining < recipient.remaining ? donor.remaining : recipient.remaining;
      if (amount <= 0n) throw new Error("USDT 再平衡计划出现非正划转金额");
      transfers.push({
        from: donor.accountCode,
        to: recipient.accountCode,
        kindType: [
          USDT_REBALANCE_ACCOUNTS[donor.accountCode].bapiCode,
          USDT_REBALANCE_ACCOUNTS[recipient.accountCode].bapiCode
        ].join("_"),
        amount: unitsToDecimal(amount)
      });
      donor.remaining -= amount;
      recipient.remaining -= amount;
      if (donor.remaining === 0n) donorIndex += 1;
      if (recipient.remaining === 0n) recipientIndex += 1;
    }
    if (donors.some((donor) => donor.remaining !== 0n) || recipients.some((recipient) => recipient.remaining !== 0n)) {
      throw new Error("USDT 再平衡计划未闭合");
    }
    if (transfers.length > 2) throw new Error("USDT 再平衡计划超过两笔划转");
    return {
      total: unitsToDecimal(totalUnits),
      before: Object.fromEntries(
        ACCOUNT_ORDER.map((accountCode) => [accountCode, unitsToDecimal(beforeUnits[accountCode])])
      ),
      targets: Object.fromEntries(
        ACCOUNT_ORDER.map((accountCode) => [accountCode, unitsToDecimal(targetUnits[accountCode])])
      ),
      transfers
    };
  }
  function applyUsdtTransferToBalances(rawBalances, transfer) {
    if (!ACCOUNT_ORDER.includes(transfer?.from) || !ACCOUNT_ORDER.includes(transfer?.to)) {
      throw new Error("USDT 划转账户无效");
    }
    if (transfer.from === transfer.to) throw new Error("USDT 划转账户不能相同");
    const balances = Object.fromEntries(
      ACCOUNT_ORDER.map((accountCode) => [accountCode, decimalToUnits(rawBalances[accountCode])])
    );
    const amount = decimalToUnits(transfer.amount);
    if (amount <= 0n) throw new Error("USDT 划转金额必须大于 0");
    if (balances[transfer.from] < amount) throw new Error("USDT 划出账户余额不足");
    balances[transfer.from] -= amount;
    balances[transfer.to] += amount;
    return Object.fromEntries(
      ACCOUNT_ORDER.map((accountCode) => [accountCode, unitsToDecimal(balances[accountCode])])
    );
  }
  function areUsdtBalancesEqual(left, right) {
    return ACCOUNT_ORDER.every(
      (accountCode) => decimalToUnits(left?.[accountCode]) === decimalToUnits(right?.[accountCode])
    );
  }

  // src/binance-orderbook-trade/config.js
  var USDT_REBALANCE_TARGET_PERCENTS = Object.freeze({
    FUNDING: 70,
    MAIN: 20,
    UMFUTURE: 10
  });
  var TRANSFER_PREFILL_SPLITS = Object.freeze({
    MAIN: 5,
    CARD: 10,
    TOPTION: 3
  });
  var TRANSFER_MIN_SOURCE_USDT = "0.01";

  // src/binance-orderbook-trade/core/precision.js
  function getOrderbookPrecisionShortcutOptions(options, limit = 4) {
    const normalizedLimit = Number(limit);
    if (!Number.isInteger(normalizedLimit) || normalizedLimit < 1) {
      throw new Error(`价格精度快捷项数量无效：${limit}`);
    }
    return Array.from(new Set(sortedPositiveDecimals(options))).slice(0, normalizedLimit);
  }
  function formatOrderbookPrecisionShortcutLabel(value) {
    const normalized = normalizeDecimalString(value);
    if (!normalized || !isPositiveDecimalString(normalized)) {
      throw new Error(`价格精度快捷值无效：${value}`);
    }
    if (normalized.length <= 5) return normalized;
    const numeric = Number(normalized);
    if (!Number.isFinite(numeric)) {
      throw new Error(`价格精度快捷值不是有限数值：${value}`);
    }
    return numeric.toExponential().replace("e+", "e");
  }
  function collectNonZeroPriceMoves(prices) {
    const moves = [];
    let previous = null;
    for (const price of prices) {
      const current = normalizeDecimalString(price);
      if (!current) continue;
      if (previous) {
        const diff = subtractDecimalStrings(current, previous) || subtractDecimalStrings(previous, current);
        const normalizedDiff = normalizeDecimalString(diff);
        if (normalizedDiff && isPositiveDecimalString(normalizedDiff)) moves.push(normalizedDiff);
      }
      previous = current;
    }
    return moves;
  }
  function sortedPositiveDecimals(values) {
    return (values || []).map((value) => normalizeDecimalString(value)).filter((value) => value && isPositiveDecimalString(value)).sort((a, b) => compareDecimalStrings(a, b));
  }
  function logDistance(a, b) {
    const left = Number(a);
    const right = Number(b);
    if (!Number.isFinite(left) || !Number.isFinite(right) || left <= 0 || right <= 0) return Number.POSITIVE_INFINITY;
    return Math.abs(Math.log10(left) - Math.log10(right));
  }
  function closestPrecisionOption(sample, options) {
    let bestOption = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const option of options) {
      const distance = logDistance(sample, option);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestOption = option;
      }
    }
    return bestOption;
  }
  function recommendOrderbookPrecision({
    samples,
    options,
    minSamples = 5,
    minBucketShare = 0.25
  }) {
    const usableSamples = sortedPositiveDecimals(samples);
    const usableOptions = sortedPositiveDecimals(options);
    if (!usableOptions.length) return null;
    if (usableSamples.length < minSamples) return null;
    const bucketCounts = new Map(usableOptions.map((option) => [option, 0]));
    for (const sample of usableSamples) {
      const option = closestPrecisionOption(sample, usableOptions);
      if (option) bucketCounts.set(option, (bucketCounts.get(option) || 0) + 1);
    }
    const minimumBucketCount = Math.max(minSamples, Math.ceil(usableSamples.length * minBucketShare));
    let selectedOption = null;
    let selectedCount = 0;
    for (const option of usableOptions) {
      const count = bucketCounts.get(option) || 0;
      if (count < minimumBucketCount) continue;
      if (count > selectedCount || count === selectedCount && selectedOption && compareDecimalStrings(option, selectedOption) < 0) {
        selectedOption = option;
        selectedCount = count;
      }
    }
    return selectedOption;
  }
  function recommendOrderbookPrecisionWithExpandingWindow({
    prices,
    options,
    initialLimit = 10,
    expansionStep = 10,
    minSamples = 5,
    minBucketShare = 0.25
  }) {
    if (!Array.isArray(prices)) {
      throw new Error("价格精度成交价样本必须为数组");
    }
    if (!Number.isInteger(initialLimit) || initialLimit < 2) {
      throw new Error(`价格精度初始样本数无效：${initialLimit}`);
    }
    if (!Number.isInteger(expansionStep) || expansionStep < 1) {
      throw new Error(`价格精度样本扩展步长无效：${expansionStep}`);
    }
    if (!Number.isInteger(minSamples) || minSamples < 1) {
      throw new Error(`价格精度最小样本数无效：${minSamples}`);
    }
    let usedCount = Math.min(initialLimit, prices.length);
    let samples = [];
    let recommendation = null;
    while (true) {
      samples = collectNonZeroPriceMoves(prices.slice(0, usedCount));
      recommendation = recommendOrderbookPrecision({
        samples,
        options,
        minSamples,
        minBucketShare
      });
      if (recommendation || usedCount >= prices.length) break;
      usedCount = Math.min(usedCount + expansionStep, prices.length);
    }
    return { samples, usedCount, recommendation };
  }

  // src/binance-orderbook-trade/core/quantity.js
  function pow102(exp) {
    let result = 1n;
    for (let i = 0; i < exp; i += 1) result *= 10n;
    return result;
  }
  function decimalToStepCount(decimalValue, stepSize, rounding = "floor") {
    const value = parseDecimalString(decimalValue);
    const step = parseDecimalString(stepSize);
    if (!value || !step || step.digits <= 0n) return null;
    const scale = Math.max(value.scale, step.scale);
    const valueDigits = value.digits * pow102(scale - value.scale);
    const stepDigits = step.digits * pow102(scale - step.scale);
    if (rounding === "ceil") return (valueDigits + stepDigits - 1n) / stepDigits;
    return valueDigits / stepDigits;
  }
  function formatStepCount(stepCount, stepSize) {
    const step = parseDecimalString(stepSize);
    if (!step || step.digits <= 0n || stepCount == null || stepCount < 0n) return null;
    return formatDecimalParts(stepCount * step.digits, step.scale);
  }
  function allocateLadderQuantities(totalQty, desiredLevels, stepSize, minRequiredQty) {
    const totalSteps = decimalToStepCount(totalQty, stepSize, "floor");
    const minSteps = decimalToStepCount(minRequiredQty, stepSize, "ceil");
    const requestedLevels = Number(desiredLevels);
    if (!totalSteps || !minSteps || totalSteps <= 0n || minSteps <= 0n || requestedLevels <= 0) {
      return null;
    }
    const maxExecutableLevels = totalSteps / minSteps;
    const actualLevels = Math.min(requestedLevels, Number(maxExecutableLevels));
    if (actualLevels < 1) return null;
    const levelCount = BigInt(actualLevels);
    const baseSteps = totalSteps / levelCount;
    if (baseSteps < minSteps) return null;
    const quantities = [];
    let remainingSteps = totalSteps;
    for (let i = 0; i < actualLevels; i += 1) {
      const isLast = i === actualLevels - 1;
      const steps = isLast ? remainingSteps : baseSteps;
      quantities.push(formatStepCount(steps, stepSize));
      remainingSteps -= steps;
    }
    return {
      requestedLevels,
      actualLevels: quantities.length,
      totalQty: formatStepCount(totalSteps, stepSize),
      quantities
    };
  }

  // src/binance-orderbook-trade/core/ladder-plan.js
  var MAX_AUTO_FIT_LADDER_PERCENT = "100";
  var LADDER_ACTION_SPECS = {
    OPEN_LONG: {
      mode: "OPEN",
      label: "阶梯开多",
      priceSide: "BID",
      orderSide: "BUY",
      side: "LONG"
    },
    OPEN_SHORT: {
      mode: "OPEN",
      label: "阶梯开空",
      priceSide: "ASK",
      orderSide: "SELL",
      side: "SHORT"
    },
    CLOSE_LONG: {
      mode: "CLOSE",
      label: "阶梯平多",
      priceSide: "ASK",
      orderSide: "SELL",
      side: "LONG"
    },
    CLOSE_SHORT: {
      mode: "CLOSE",
      label: "阶梯平空",
      priceSide: "BID",
      orderSide: "BUY",
      side: "SHORT"
    }
  };
  function getLadderActionSpec(actionType) {
    const spec = LADDER_ACTION_SPECS[actionType];
    return spec ? { ...spec } : null;
  }
  function getUnavailableLadderQuantityMessage(mode, quantity, confirmedZeroOpenBalance = false) {
    if (mode !== "OPEN" && mode !== "CLOSE") {
      throw new Error(`未知阶梯数量模式：${mode}`);
    }
    const parsed = parseDecimalString(quantity);
    if (parsed?.digits > 0n) return null;
    if (mode === "OPEN") {
      if (!parsed) return "未读取到可开数量";
      return confirmedZeroOpenBalance ? "可用余额不足" : "当前可开数量为 0";
    }
    if (!parsed) return "未读取到可平数量";
    return "当前方向没有可平仓位";
  }
  function pow103(exp) {
    let result = 1n;
    for (let i = 0; i < exp; i += 1) result *= 10n;
    return result;
  }
  function computeMinimumLadderPercent(baseQty, minRequiredQty, levels, stepSize) {
    const base = parseDecimalString(baseQty);
    const requestedLevels = Number(levels);
    const minSteps = decimalToStepCount(minRequiredQty, stepSize, "ceil");
    if (!base || base.digits <= 0n || !minSteps || minSteps <= 0n || requestedLevels <= 0) return null;
    const requiredQty = formatStepCount(minSteps * BigInt(requestedLevels), stepSize);
    const required = parseDecimalString(requiredQty);
    if (!required || required.digits <= 0n) return null;
    const numerator = required.digits * 100n * pow103(base.scale + 2);
    const denominator = base.digits * pow103(required.scale);
    const scaledPercent = (numerator + denominator - 1n) / denominator;
    return formatDecimalParts(scaledPercent, 2);
  }
  function getMinRequiredQtyForLevels(minRequiredQty, minRequiredQtyByLevel, levels) {
    if (!Array.isArray(minRequiredQtyByLevel) || minRequiredQtyByLevel.length === 0) return minRequiredQty;
    const candidateMinRequiredQty = minRequiredQtyByLevel.slice(0, levels).filter(Boolean).reduce((maxQty, qty) => maxDecimalString(maxQty, qty), null);
    return candidateMinRequiredQty || minRequiredQty;
  }
  function fitLadderPlanForMinimumQty(options) {
    const { baseQty, minRequiredQty, minRequiredQtyByLevel, percent, levels, stepSize } = options;
    const maxPercent = MAX_AUTO_FIT_LADDER_PERCENT;
    const requestedLevels = Number(levels);
    let minimumPercent = null;
    if (!Number.isInteger(requestedLevels) || requestedLevels <= 0) {
      return { allocation: null, minimumPercent, maxPercent };
    }
    for (let candidateLevels = requestedLevels; candidateLevels >= 1; candidateLevels -= 1) {
      const candidateMinRequiredQty = getMinRequiredQtyForLevels(minRequiredQty, minRequiredQtyByLevel, candidateLevels);
      const candidatePercent = computeMinimumLadderPercent(baseQty, candidateMinRequiredQty, candidateLevels, stepSize);
      if (candidateLevels === requestedLevels) minimumPercent = candidatePercent;
      if (!candidatePercent || compareDecimalStrings(candidatePercent, maxPercent) > 0) continue;
      const fitPercent = compareDecimalStrings(candidatePercent, percent) > 0 ? candidatePercent : String(percent);
      const fitTotalQty = multiplyDecimalByRatio(baseQty, fitPercent, 100);
      const allocation = allocateLadderQuantities(fitTotalQty, candidateLevels, stepSize, candidateMinRequiredQty);
      if (allocation && allocation.actualLevels >= candidateLevels) {
        return {
          allocation,
          levels: candidateLevels,
          minRequiredQty: candidateMinRequiredQty,
          minimumPercent,
          maxPercent,
          percent: fitPercent
        };
      }
    }
    return { allocation: null, minimumPercent, maxPercent };
  }

  // src/binance-orderbook-trade/core/interaction-feedback.js
  function remainingInteractionFeedbackMs({
    startedAtMs,
    nowMs,
    minimumMs
  }) {
    return Math.max(0, minimumMs - Math.max(0, nowMs - startedAtMs));
  }
  async function waitForRemainingFeedback({
    startedAtMs,
    minimumMs,
    now,
    delay
  }) {
    const remainingMs = remainingInteractionFeedbackMs({
      startedAtMs,
      nowMs: now(),
      minimumMs
    });
    if (remainingMs > 0) await delay(remainingMs);
  }
  function keepInteractionFeedbackVisible(task, options) {
    return Promise.resolve(task).then(
      async (value) => {
        await waitForRemainingFeedback(options);
        return value;
      },
      async (error) => {
        await waitForRemainingFeedback(options);
        throw error;
      }
    );
  }

  // src/shared/abort.js
  function getAbortReason(signal) {
    if (signal?.reason instanceof Error) return signal.reason;
    const error = new Error("Operation aborted");
    error.name = "AbortError";
    return error;
  }
  function throwIfAborted(signal) {
    if (signal?.aborted) throw getAbortReason(signal);
  }
  function waitForPromiseOrAbort(task, signal) {
    if (!signal) return Promise.resolve(task);
    throwIfAborted(signal);
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (callback, value) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener("abort", onAbort);
        callback(value);
      };
      const onAbort = () => finish(reject, getAbortReason(signal));
      signal.addEventListener("abort", onAbort, { once: true });
      Promise.resolve(task).then(
        (value) => finish(resolve, value),
        (error) => finish(reject, error)
      );
    });
  }

  // src/binance-orderbook-trade/core/close-ladder-recovery.js
  function capCloseLadderBaseQty(domQty, positionQty) {
    const comparison = compareDecimalStrings(domQty, positionQty);
    if (comparison === null) throw new Error("Invalid close recovery quantity");
    return normalizeDecimalString(comparison <= 0 ? domQty : positionQty);
  }
  function isConfirmedReduceOnlyConflict(error) {
    return error?.ladderFailureKind === "reduce_only_conflict" && error.binanceCode === 90802022 && error.safeNoSubmit === true;
  }
  var PANEL_SETTING_CHANGE_KINDS = /* @__PURE__ */ new Set(["precision_changed", "options_changed"]);
  function recoveryFailure(reason, rejection) {
    const text = combineLocalizedText([reason, rejection.message], " · ");
    const error = new Error(formatLocalizedText(text, "zh-CN"), { cause: rejection });
    error.name = "CloseLadderRecoveryError";
    error.localizedText = text;
    return error;
  }
  async function runCloseLadderWithPositionRecovery({
    buildPlan,
    executePlan,
    readPositionQty,
    replaceOrders,
    waitForRecovery,
    assertContext,
    onPositionIncreased,
    signal = null
  }) {
    if (typeof onPositionIncreased !== "function") throw new Error("Close recovery needs onPositionIncreased");
    let plan = await buildPlan(null);
    let previousQty = null;
    let replacementQty = null;
    let highestQty = null;
    let lastRejection = null;
    const check = () => {
      throwIfAborted(signal);
      assertContext(plan);
    };
    const read = async () => {
      check();
      const qty = normalizeDecimalString(await readPositionQty(plan));
      check();
      if (qty === null) throw new Error("Invalid confirmed position quantity");
      return qty;
    };
    const wait = async () => {
      check();
      const { ordersCleared } = await waitForRecovery(plan, lastRejection);
      check();
      return ordersCleared;
    };
    const recordHighest = (qty) => {
      if (highestQty === null) {
        highestQty = qty;
        return false;
      }
      if (compareDecimalStrings(qty, highestQty) <= 0) return false;
      onPositionIncreased(highestQty, qty);
      highestQty = qty;
      replacementQty = null;
      return true;
    };
    try {
      while (true) {
        check();
        try {
          const execution = await executePlan(plan, { recovering: lastRejection !== null });
          return { plan, ...execution };
        } catch (error) {
          if (!isConfirmedReduceOnlyConflict(error)) throw error;
          lastRejection = error;
        }
        const beforeWaitQty = await read();
        if (beforeWaitQty === "0") return { status: "position_closed" };
        const grewBeforeWait = recordHighest(beforeWaitQty);
        const ordersCleared = await wait();
        let qty = await read();
        if (qty === "0") return { status: "position_closed" };
        const grew = recordHighest(qty) || grewBeforeWait;
        const progressed = grew || compareDecimalStrings(qty, previousQty ?? beforeWaitQty) < 0;
        if (!progressed && ordersCleared) {
          replacementQty = qty;
        } else if (!progressed) {
          if (replacementQty !== null && compareDecimalStrings(qty, replacementQty) >= 0) {
            throw recoveryFailure(localizedText(
              "替换后仍有只减仓冲突，复核持仓未减少，已停止",
              "Reduce-only conflict persists after replacement; position has not decreased; stopped"
            ), lastRejection);
          }
          check();
          plan = await buildPlan(qty);
          check();
          const result = await replaceOrders(plan);
          if (result.ok !== true) {
            if (PANEL_SETTING_CHANGE_KINDS.has(result.settingsChange?.continuousRecoveryKind)) throw result.settingsChange;
            throw recoveryFailure(result.message, lastRejection);
          }
          check();
          replacementQty = qty;
          await wait();
          const afterReplacementQty = await read();
          if (afterReplacementQty === "0") return { status: "position_closed" };
          recordHighest(afterReplacementQty);
          qty = afterReplacementQty;
        }
        previousQty = qty;
        check();
        plan = await buildPlan(qty);
        check();
      }
    } catch (error) {
      if (!lastRejection || ["LadderStoppedError", "ClosePositionCompletedError", "CloseLadderRecoveryError"].includes(error.name) || PANEL_SETTING_CHANGE_KINDS.has(error.continuousRecoveryKind)) {
        throw error;
      }
      throw recoveryFailure(error.localizedText || error.message, lastRejection);
    }
  }

  // src/binance-orderbook-trade/core/ladder-progress.js
  function assertLadderProgress(progress) {
    if (!progress || !Number.isInteger(progress.submittedOrders) || progress.submittedOrders < 0 || !Number.isInteger(progress.cancelledOrders) || progress.cancelledOrders < 0 || !Number.isInteger(progress.currentPlanSubmittedOrders) || progress.currentPlanSubmittedOrders < 0 || (progress.plannedOrders === null ? progress.currentPlanSubmittedOrders !== 0 : !(Number.isInteger(progress.plannedOrders) && progress.plannedOrders > 0 && progress.currentPlanSubmittedOrders <= progress.plannedOrders))) {
      throw new Error("阶梯进度状态无效");
    }
  }
  function assertLadderMakers(progress) {
    assertLadderProgress(progress);
    if (!Array.isArray(progress.makers)) throw new Error("阶梯进度状态无效");
  }
  function assertLadderLabel(label) {
    if (!(isLocalizedText(label) || typeof label === "string" && label.trim() !== "")) {
      throw new Error("阶梯动作名称无效");
    }
  }
  function assertLadderMessage(message) {
    if (!(isLocalizedText(message) || typeof message === "string" && message.trim() !== "")) {
      throw new Error("阶梯进度信息无效");
    }
  }
  function formatLadderProgressCounts(progress) {
    assertLadderProgress(progress);
    const zhCN = [];
    const en = [];
    if (progress.plannedOrders !== null) {
      zhCN.push(`已挂 ${progress.currentPlanSubmittedOrders}/${progress.plannedOrders} 笔`);
      en.push(`Placed ${progress.currentPlanSubmittedOrders}/${progress.plannedOrders}`);
    } else if (progress.submittedOrders > 0) {
      zhCN.push(`已挂 ${progress.submittedOrders} 笔`);
      en.push(`Placed ${progress.submittedOrders}`);
    }
    if (progress.cancelledOrders > 0) {
      zhCN.push(`已撤 ${progress.cancelledOrders} 笔`);
      en.push(`Cancelled ${progress.cancelledOrders}`);
    }
    return zhCN.map((text, index) => localizedText(text, en[index]));
  }
  function appendLadderProgressCounts(status, progress) {
    const counts = formatLadderProgressCounts(progress);
    return counts.length > 0 ? combineLocalizedText([status, ...counts], " · ") : status;
  }
  function createLadderProgress() {
    return {
      makers: [],
      submittedOrders: 0,
      cancelledOrders: 0,
      plannedOrders: null,
      currentPlanSubmittedOrders: 0
    };
  }
  function snapshotLadderProgress(progress) {
    assertLadderProgress(progress);
    return {
      submittedOrders: progress.submittedOrders,
      cancelledOrders: progress.cancelledOrders,
      plannedOrders: progress.plannedOrders,
      currentPlanSubmittedOrders: progress.currentPlanSubmittedOrders
    };
  }
  function setLadderPlannedOrders(progress, plannedOrders) {
    assertLadderProgress(progress);
    if (!Number.isInteger(plannedOrders) || plannedOrders <= 0) {
      throw new Error("阶梯计划笔数无效");
    }
    progress.plannedOrders = plannedOrders;
    progress.currentPlanSubmittedOrders = 0;
  }
  function recordLadderSubmittedOrder(progress) {
    assertLadderProgress(progress);
    if (progress.plannedOrders !== null && progress.currentPlanSubmittedOrders >= progress.plannedOrders) {
      throw new Error("阶梯已挂笔数超过计划");
    }
    progress.submittedOrders += 1;
    if (progress.plannedOrders !== null) progress.currentPlanSubmittedOrders += 1;
  }
  function recordLadderAcknowledgedMaker(progress, { price, clientOrderId }) {
    assertLadderMakers(progress);
    if (!isPositiveDecimalString(price)) throw new Error("阶梯挂单价格无效");
    if (typeof clientOrderId !== "string" || clientOrderId === "") throw new Error("阶梯挂单缺少客户端订单编号");
    if (progress.makers.some((maker) => maker.clientOrderId === clientOrderId)) {
      throw new Error("阶梯挂单客户端订单编号重复");
    }
    progress.makers.push({ price, clientOrderId });
  }
  function recordLadderCancelledOrder(progress, clientOrderId) {
    assertLadderMakers(progress);
    if (clientOrderId !== null && (typeof clientOrderId !== "string" || clientOrderId === "")) {
      throw new Error("已撤订单客户端编号无效");
    }
    progress.cancelledOrders += 1;
    progress.makers = progress.makers.filter((maker) => maker.clientOrderId !== clientOrderId);
  }
  function releaseLadderMakers(progress) {
    assertLadderMakers(progress);
    progress.makers = [];
  }
  function getLadderReferenceMakerPrice(progress, side) {
    assertLadderMakers(progress);
    if (side !== "BID" && side !== "ASK") throw new Error(`Unknown ladder price side: ${side}`);
    const outward = side === "ASK" ? 1 : -1;
    let reference = null;
    for (const { price } of progress.makers) {
      if (reference === null || compareDecimalStrings(price, reference) === outward) reference = price;
    }
    return reference;
  }
  function formatStoppedLadderProgress(label, progress) {
    assertLadderLabel(label);
    return appendLadderProgressCounts(localizedText(
      `${formatLocalizedText(label, UI_LOCALE_ZH_CN)}已停止`,
      `${formatLocalizedText(label, UI_LOCALE_EN)} stopped`
    ), progress);
  }
  function formatInterruptedLadderProgress(label, reason, progress) {
    assertLadderLabel(label);
    assertLadderMessage(reason);
    return appendLadderProgressCounts(localizedText(
      `${formatLocalizedText(label, UI_LOCALE_ZH_CN)}已中止：${formatLocalizedText(reason, UI_LOCALE_ZH_CN)}`,
      `${formatLocalizedText(label, UI_LOCALE_EN)} interrupted: ${formatLocalizedText(reason, UI_LOCALE_EN)}`
    ), progress);
  }
  function formatFailedLadderProgress(label, message, progress) {
    assertLadderLabel(label);
    assertLadderMessage(message);
    const counts = formatLadderProgressCounts(progress);
    const details = counts.length > 0 ? combineLocalizedText([...counts, message], " · ") : message;
    return localizedText(
      `${formatLocalizedText(label, UI_LOCALE_ZH_CN)}失败：${formatLocalizedText(details, UI_LOCALE_ZH_CN)}`,
      `${formatLocalizedText(label, UI_LOCALE_EN)} failed: ${formatLocalizedText(details, UI_LOCALE_EN)}`
    );
  }
  function formatCompletedLadderProgress(label, completedOrders, totalOrders, progress) {
    assertLadderLabel(label);
    assertLadderProgress(progress);
    if (!Number.isInteger(completedOrders) || completedOrders < 0 || !Number.isInteger(totalOrders) || totalOrders < 0) {
      throw new Error("阶梯完成笔数无效");
    }
    if (completedOrders !== totalOrders) {
      throw new Error("阶梯完成进度与计划不一致");
    }
    if (progress.plannedOrders !== totalOrders || progress.currentPlanSubmittedOrders !== completedOrders) {
      throw new Error("阶梯完成进度与计划不一致");
    }
    const parts2 = [localizedText(
      `${formatLocalizedText(label, UI_LOCALE_ZH_CN)}已完成`,
      `${formatLocalizedText(label, UI_LOCALE_EN)} completed`
    ), localizedText(
      `已挂 ${completedOrders}/${totalOrders} 笔`,
      `Placed ${completedOrders}/${totalOrders}`
    )];
    if (progress.cancelledOrders > 0) {
      parts2.push(localizedText(
        `已撤 ${progress.cancelledOrders} 笔`,
        `Cancelled ${progress.cancelledOrders}`
      ));
    }
    return combineLocalizedText(parts2, " · ");
  }
  function formatPositionClosedLadderProgress(label, progress) {
    assertLadderLabel(label);
    return appendLadderProgressCounts(localizedText(
      `${formatLocalizedText(label, UI_LOCALE_ZH_CN)}已结束 · 当前方向已无持仓`,
      `${formatLocalizedText(label, UI_LOCALE_EN)} ended · No position in this direction`
    ), progress);
  }

  // src/binance-orderbook-trade/core/continuous-ladder.js
  var CONTINUOUS_LADDER_COOLDOWN_MS = 1e3;
  var CONTINUOUS_LADDER_READY_CHECK_MS = 50;
  var CONTINUOUS_LADDER_RECOVERY_COOLDOWN_MS = 3e3;
  var CONTINUOUS_LADDER_LONG_RECOVERY_COOLDOWN_MS = 1e4;
  var CONTINUOUS_LADDER_AUTO_CLEANUP_THRESHOLD = 40;
  var OpenOrdersPayloadContractError = class extends Error {
    constructor(message) {
      super(message);
      this.name = "OpenOrdersPayloadContractError";
    }
  };
  function countCurrentSymbolBasicOrders(payload, symbol) {
    if (payload?.success !== true || !Array.isArray(payload.data)) {
      throw new OpenOrdersPayloadContractError("基础委托接口返回缺少列表数据");
    }
    if (typeof symbol !== "string" || !symbol) {
      throw new OpenOrdersPayloadContractError("统计当前交易对基础委托时缺少交易对");
    }
    let count = 0;
    for (const order of payload.data) {
      if (typeof order?.symbol !== "string" || !order.symbol) {
        throw new OpenOrdersPayloadContractError("基础委托接口返回项缺少交易对");
      }
      if (order.symbol === symbol) count += 1;
    }
    return count;
  }
  var CONTINUOUS_LADDER_RECOVERY = Object.freeze({
    submit_unconfirmed: {
      cooldownMs: CONTINUOUS_LADDER_RECOVERY_COOLDOWN_MS,
      requiresSafeNoSubmit: false
    },
    rate_limited: {
      cooldownMs: CONTINUOUS_LADDER_LONG_RECOVERY_COOLDOWN_MS,
      requiresSafeNoSubmit: false
    },
    order_capacity_not_ready: {
      cooldownMs: CONTINUOUS_LADDER_RECOVERY_COOLDOWN_MS,
      requiresSafeNoSubmit: false
    },
    open_orders_not_ready: {
      cooldownMs: CONTINUOUS_LADDER_RECOVERY_COOLDOWN_MS,
      requiresSafeNoSubmit: false
    },
    input_unstable: {
      cooldownMs: CONTINUOUS_LADDER_RECOVERY_COOLDOWN_MS
    },
    controls_not_ready: {
      cooldownMs: CONTINUOUS_LADDER_RECOVERY_COOLDOWN_MS
    },
    market_data_not_ready: {
      cooldownMs: CONTINUOUS_LADDER_RECOVERY_COOLDOWN_MS
    },
    position_state_not_ready: {
      cooldownMs: CONTINUOUS_LADDER_RECOVERY_COOLDOWN_MS
    },
    position_quantity_not_ready: {
      cooldownMs: CONTINUOUS_LADDER_LONG_RECOVERY_COOLDOWN_MS
    },
    precision_changed: {
      cooldownMs: CONTINUOUS_LADDER_COOLDOWN_MS,
      reason: localizedText(
        "价格精度已变化，下一轮按新精度继续",
        "Precision changed; the next round will use the new precision"
      )
    },
    options_changed: {
      cooldownMs: CONTINUOUS_LADDER_COOLDOWN_MS,
      reason: localizedText(
        "比例、笔数或间距已变化，下一轮按新设置继续",
        "Ratio, orders, or gap changed; the next round will use the new settings"
      )
    }
  });
  var recordedRoundOutcomes = /* @__PURE__ */ new WeakSet();
  var CONTINUOUS_LADDER_PHASE_TEXT = Object.freeze({
    running: null,
    stopping: localizedText("停止中", "Stopping"),
    stopped: localizedText("已停止", "Stopped"),
    failed: localizedText("失败", "Failed"),
    interrupted: localizedText("已中止", "Interrupted")
  });
  function isValidLocalizedValue(value) {
    return isLocalizedText(value) || typeof value === "string" && value.trim() !== "";
  }
  function assertContinuousLadderProgress(progress) {
    if (!progress || !Number.isInteger(progress.startedRounds) || progress.startedRounds < 0 || !Number.isInteger(progress.completedRounds) || progress.completedRounds < 0 || progress.completedRounds > progress.startedRounds || !Number.isInteger(progress.submittedOrders) || progress.submittedOrders < 0 || !Number.isInteger(progress.cancelledOrders) || progress.cancelledOrders < 0 || progress.startedRounds === 0 !== (progress.lastRound === null)) {
      throw new Error("连续阶梯进度状态无效");
    }
    if (progress.lastRound !== null) snapshotLadderProgress(progress.lastRound);
  }
  function createContinuousLadderProgress() {
    return {
      startedRounds: 0,
      completedRounds: 0,
      submittedOrders: 0,
      cancelledOrders: 0,
      lastRound: null
    };
  }
  function resolveContinuousLadderRecovery(error) {
    const recovery = CONTINUOUS_LADDER_RECOVERY[error?.continuousRecoveryKind];
    if (!recovery) return null;
    if (recovery.requiresSafeNoSubmit !== false && error.safeNoSubmit !== true) return null;
    const cooldownMs = error.continuousRecoveryCooldownMs ?? recovery.cooldownMs;
    if (!Number.isFinite(cooldownMs) || cooldownMs < 0) {
      throw new Error("连续阶梯恢复等待时间无效");
    }
    return {
      cooldownMs,
      reason: recovery.reason || error.localizedText || error.message
    };
  }
  function recordContinuousLadderRound(progress, outcome) {
    assertContinuousLadderProgress(progress);
    if (!outcome || typeof outcome !== "object") {
      throw new Error("连续阶梯本轮结果无效");
    }
    if (recordedRoundOutcomes.has(outcome)) {
      throw new Error("连续阶梯本轮结果已记录");
    }
    if (!["completed", "position_closed", "stopped", "failed", "interrupted"].includes(outcome.status)) {
      throw new Error("连续阶梯本轮结果无效");
    }
    const roundProgress = snapshotLadderProgress(outcome.progress);
    progress.startedRounds += 1;
    if (outcome.status === "completed") progress.completedRounds += 1;
    progress.submittedOrders += roundProgress.submittedOrders;
    progress.cancelledOrders += roundProgress.cancelledOrders;
    progress.lastRound = {
      status: outcome.status,
      ...roundProgress
    };
    recordedRoundOutcomes.add(outcome);
    assertContinuousLadderProgress(progress);
  }
  function buildContinuousLadderProgressParts(label, phase, progress) {
    if (!isValidLocalizedValue(label)) {
      throw new Error("连续阶梯动作名称无效");
    }
    const phaseText = CONTINUOUS_LADDER_PHASE_TEXT[phase];
    if (!Object.hasOwn(CONTINUOUS_LADDER_PHASE_TEXT, phase)) {
      throw new Error("连续阶梯阶段无效");
    }
    assertContinuousLadderProgress(progress);
    const parts2 = [localizedText(
      `连续${formatLocalizedText(label, UI_LOCALE_ZH_CN)}`,
      `Continuous ${formatLocalizedText(label, UI_LOCALE_EN)}`
    )];
    if (phaseText !== null) parts2.push(phaseText);
    parts2.push(progress.startedRounds === 0 ? localizedText("0 轮", "0 rounds") : localizedText(
      `${progress.completedRounds}/${progress.startedRounds} 轮`,
      `${progress.completedRounds}/${progress.startedRounds} rounds`
    ));
    if (progress.lastRound !== null && progress.lastRound.plannedOrders !== null) {
      parts2.push(localizedText(
        `本轮 ${progress.lastRound.currentPlanSubmittedOrders}/${progress.lastRound.plannedOrders} 笔`,
        `This round ${progress.lastRound.currentPlanSubmittedOrders}/${progress.lastRound.plannedOrders}`
      ));
    } else if (progress.lastRound?.submittedOrders > 0) {
      parts2.push(localizedText(
        `本轮 ${progress.lastRound.submittedOrders} 笔`,
        `This round ${progress.lastRound.submittedOrders}`
      ));
    }
    parts2.push(localizedText(
      `累计 ${progress.submittedOrders} 笔`,
      `Total ${progress.submittedOrders}`
    ));
    if (progress.cancelledOrders > 0) {
      parts2.push(localizedText(
        `撤 ${progress.cancelledOrders} 笔`,
        `Cancelled ${progress.cancelledOrders}`
      ));
    }
    return parts2;
  }
  function formatActiveContinuousLadderProgress(label, detail, progress, roundProgress) {
    if (!isValidLocalizedValue(label)) {
      throw new Error("连续阶梯动作名称无效");
    }
    if (detail !== null && !isValidLocalizedValue(detail)) {
      throw new Error("连续阶梯当前进度信息无效");
    }
    assertContinuousLadderProgress(progress);
    const round = snapshotLadderProgress(roundProgress);
    const parts2 = [localizedText(
      `连续${formatLocalizedText(label, UI_LOCALE_ZH_CN)}`,
      `Continuous ${formatLocalizedText(label, UI_LOCALE_EN)}`
    )];
    if (detail !== null) parts2.push(detail);
    parts2.push(localizedText(
      `${progress.completedRounds}/${progress.startedRounds + 1} 轮`,
      `${progress.completedRounds}/${progress.startedRounds + 1} rounds`
    ));
    if (round.plannedOrders !== null) {
      parts2.push(localizedText(
        `本轮 ${round.currentPlanSubmittedOrders}/${round.plannedOrders} 笔`,
        `This round ${round.currentPlanSubmittedOrders}/${round.plannedOrders}`
      ));
    } else if (round.submittedOrders > 0) {
      parts2.push(localizedText(
        `本轮 ${round.submittedOrders} 笔`,
        `This round ${round.submittedOrders}`
      ));
    }
    parts2.push(localizedText(
      `累计 ${progress.submittedOrders + round.submittedOrders} 笔`,
      `Total ${progress.submittedOrders + round.submittedOrders}`
    ));
    const cancelledOrders = progress.cancelledOrders + round.cancelledOrders;
    if (cancelledOrders > 0) {
      parts2.push(localizedText(`撤 ${cancelledOrders} 笔`, `Cancelled ${cancelledOrders}`));
    }
    return combineLocalizedText(parts2, " · ");
  }
  function formatContinuousLadderProgress(label, phase, progress, reason = null) {
    if (reason !== null && !isValidLocalizedValue(reason)) {
      throw new Error("连续阶梯停止原因无效");
    }
    const parts2 = buildContinuousLadderProgressParts(label, phase, progress);
    if (reason !== null) parts2.push(reason);
    return combineLocalizedText(parts2, " · ");
  }
  function formatContinuousLadderPositionClosedProgress(label, progress) {
    if (!isValidLocalizedValue(label)) {
      throw new Error("连续阶梯动作名称无效");
    }
    assertContinuousLadderProgress(progress);
    const parts2 = [
      localizedText(
        `连续${formatLocalizedText(label, UI_LOCALE_ZH_CN)}`,
        `Continuous ${formatLocalizedText(label, UI_LOCALE_EN)}`
      ),
      localizedText("已结束", "Ended"),
      localizedText("当前方向已无持仓", "No position in this direction"),
      progress.startedRounds === 0 ? localizedText("0 轮", "0 rounds") : localizedText(
        `${progress.completedRounds}/${progress.startedRounds} 轮`,
        `${progress.completedRounds}/${progress.startedRounds} rounds`
      ),
      localizedText(`累计 ${progress.submittedOrders} 笔`, `Total ${progress.submittedOrders}`)
    ];
    if (progress.cancelledOrders > 0) {
      parts2.push(localizedText(
        `撤 ${progress.cancelledOrders} 笔`,
        `Cancelled ${progress.cancelledOrders}`
      ));
    }
    return combineLocalizedText(parts2, " · ");
  }
  function formatContinuousLadderWaitReason(phase, cooldownMs) {
    if (!Number.isFinite(cooldownMs) || cooldownMs < 0) {
      throw new Error("连续阶梯轮间等待时间无效");
    }
    if (phase === "waiting_ready") return localizedText("等待按钮恢复", "Waiting for button");
    if (phase !== "cooldown") throw new Error("连续阶梯等待阶段无效");
    const duration = cooldownMs % 1e3 === 0 ? `${cooldownMs / 1e3}s` : `${cooldownMs}ms`;
    return localizedText(`${duration} 后继续`, `Continue in ${duration}`);
  }
  function formatContinuousLadderWaitProgress(label, progress, phase, cooldownMs, reason = null) {
    if (reason !== null && !isValidLocalizedValue(reason)) {
      throw new Error("Invalid continuous ladder recovery reason");
    }
    const parts2 = buildContinuousLadderProgressParts(label, "running", progress);
    parts2.splice(1, 0, formatContinuousLadderWaitReason(phase, cooldownMs));
    if (reason !== null) parts2.splice(1, 0, reason);
    return combineLocalizedText(parts2, " · ");
  }
  function assertReadinessState(state) {
    if (!["ready", "waiting", "stopped"].includes(state?.status)) {
      throw new Error("连续阶梯按钮就绪状态无效");
    }
    return state;
  }
  async function waitUntilReadyOrStopped({
    readReadiness,
    delay,
    signal,
    readyCheckMs,
    cooldownMs,
    onWaitStateChange,
    waitingAlreadyReported
  }) {
    let reported = waitingAlreadyReported;
    while (true) {
      throwIfAborted(signal);
      const state = assertReadinessState(await readReadiness());
      if (state.status !== "waiting") return state;
      if (!reported) {
        onWaitStateChange({ phase: "waiting_ready", cooldownMs });
        reported = true;
      }
      await waitForPromiseOrAbort(delay(readyCheckMs), signal);
    }
  }
  async function waitForContinuousLadderNextRound({
    readReadiness,
    delay,
    signal = null,
    cooldownMs = CONTINUOUS_LADDER_COOLDOWN_MS,
    readyCheckMs = CONTINUOUS_LADDER_READY_CHECK_MS,
    onWaitStateChange = () => {
    }
  }) {
    if (!(cooldownMs >= 0)) throw new Error("连续阶梯轮间等待时间无效");
    if (!(readyCheckMs > 0)) throw new Error("连续阶梯按钮检查间隔无效");
    if (typeof onWaitStateChange !== "function") {
      throw new Error("连续阶梯等待状态回调无效");
    }
    let waitingAlreadyReported = false;
    while (true) {
      const readyState = await waitUntilReadyOrStopped({
        readReadiness,
        delay,
        signal,
        readyCheckMs,
        cooldownMs,
        onWaitStateChange,
        waitingAlreadyReported
      });
      if (readyState.status === "stopped") return readyState;
      waitingAlreadyReported = false;
      onWaitStateChange({ phase: "cooldown", cooldownMs });
      await waitForPromiseOrAbort(delay(cooldownMs), signal);
      throwIfAborted(signal);
      const afterCooldown = assertReadinessState(await readReadiness());
      if (afterCooldown.status !== "waiting") return afterCooldown;
      onWaitStateChange({ phase: "waiting_ready", cooldownMs });
      waitingAlreadyReported = true;
    }
  }

  // src/binance-orderbook-trade/core/status-symbol.js
  var STATUS_QUOTE_ASSETS = Object.freeze(["USDT", "USDC"]);
  function formatStatusBaseAsset(symbol) {
    if (typeof symbol !== "string") {
      throw new Error(`不支持的合约状态交易对：${symbol}`);
    }
    const normalized = symbol.trim().toUpperCase();
    const quoteAsset = STATUS_QUOTE_ASSETS.find((candidate) => normalized.endsWith(candidate));
    const baseAsset = quoteAsset ? normalized.slice(0, -quoteAsset.length) : "";
    if (!baseAsset) {
      throw new Error(`不支持的合约状态交易对：${symbol}`);
    }
    return baseAsset;
  }

  // src/binance-orderbook-trade/core/capacity-cancel-receipts.js
  function exactOrderId(id) {
    if (Number.isSafeInteger(id) && id > 0) return String(id);
    return typeof id === "string" && /^[1-9]\d*$/.test(id) ? id : null;
  }
  function sameNativeOrder(target, order) {
    const id = exactOrderId(target.orderId);
    return typeof target.symbol === "string" && target.symbol.length > 0 && id !== null && id === exactOrderId(order?.orderId) && typeof target.clientOrderId === "string" && target.clientOrderId.length > 0 && target.clientOrderId === order.clientOrderId && target.symbol === order.symbol;
  }
  function isDecimalString(value) {
    return typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value);
  }
  var ENDED_UNFILLED_STATUSES = /* @__PURE__ */ new Set(["EXPIRED", "EXPIRED_IN_MATCH", "CANCELED"]);
  function isTerminalOrderFrame(order) {
    return order?.x === "TRADE" && order.X === "FILLED" || ENDED_UNFILLED_STATUSES.has(order?.X);
  }
  function isOrderEndEvidence(order, target, quantity) {
    if (!sameNativeOrder(target, { symbol: order?.s, orderId: order?.i, clientOrderId: order?.c })) return false;
    if (ENDED_UNFILLED_STATUSES.has(order.X)) return true;
    return order.x === "TRADE" && order.X === "FILLED" && isDecimalString(order.q) && isDecimalString(order.z) && compareDecimalStrings(order.q, quantity.origQty) === 0 && compareDecimalStrings(order.z, order.q) === 0;
  }
  function createNativeCancelReceipts(timeoutMs, priorTerminalFrames = []) {
    const tickets = /* @__PURE__ */ new Map();
    const terminalFrames = [...priorTerminalFrames];
    const endWaiters = /* @__PURE__ */ new Set();
    let admissionClosed = false;
    function expect(target, quantity = null) {
      const key = exactOrderId(target.orderId);
      if (!sameNativeOrder(target, target) || tickets.has(key)) throw new Error("Invalid or duplicate cancellation identity");
      const started = Promise.withResolvers();
      const result = Promise.withResolvers();
      const released = quantity && Promise.withResolvers();
      let terminalQty;
      let httpConfirmed = false;
      let timer;
      let outstanding = 0;
      let ambiguous = false;
      const ticket = {
        target,
        started: started.promise,
        result: result.promise,
        released: released?.promise,
        hasStarted: false,
        /** Why the result is unconfirmed, for diagnostics only; the first observed reason wins. */
        failure: null,
        noteFailure(reason) {
          ticket.failure ?? (ticket.failure = reason);
        },
        recordTerminal(order) {
          if (!quantity || !ticket.hasStarted || order.x !== "CANCELED" || order.X !== "CANCELED") return;
          if (!sameNativeOrder(target, { symbol: order.s, orderId: order.i, clientOrderId: order.c })) return;
          const valid = [order.q, order.z].every((value) => typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value)) && compareDecimalStrings(order.q, quantity.origQty) === 0 && [0, 1].includes(compareDecimalStrings(order.z, quantity.executedQty));
          const amount = valid ? subtractDecimalStrings(order.q, order.z) : null;
          terminalQty = terminalQty === void 0 || terminalQty === amount ? amount : null;
          if (httpConfirmed && !outstanding) ticket.finish(!ambiguous);
        },
        stopQuantityWait() {
          terminalQty = null;
          if (httpConfirmed && !outstanding) ticket.finish(!ambiguous);
        },
        finish(confirmed) {
          if (tickets.get(key) !== ticket) return;
          if (confirmed) httpConfirmed = true;
          result.resolve(confirmed);
          if (confirmed && released && terminalQty === void 0) return;
          if (!confirmed) admissionClosed = true;
          tickets.delete(key);
          clearTimeout(timer);
          released?.resolve(confirmed ? terminalQty : null);
        },
        start() {
          outstanding += 1;
          if (ticket.hasStarted) {
            ticket.noteFailure("multiple requests");
            ambiguous = true;
            admissionClosed = true;
            return;
          }
          ticket.hasStarted = true;
          timer = setTimeout(() => {
            ticket.noteFailure(httpConfirmed ? "account event timeout" : "response timeout");
            ticket.finish(false);
          }, timeoutMs);
          started.resolve();
        },
        receive(confirmed) {
          outstanding -= 1;
          if (!outstanding) ticket.finish(confirmed && !ambiguous);
        }
      };
      tickets.set(key, ticket);
      return ticket;
    }
    function observe(body, promise) {
      if (typeof body !== "string") return;
      let request;
      try {
        request = JSON.parse(body);
      } catch (error) {
        if (error instanceof SyntaxError) return;
        throw error;
      }
      const ticket = tickets.get(exactOrderId(request?.orderId));
      if (!ticket || !sameNativeOrder(ticket.target, request)) return;
      ticket.start();
      promise.then(async (response) => {
        if (response.status !== 200) {
          const body2 = (await response.clone().text()).replace(/\s+/g, " ").trim().slice(0, 160);
          ticket.noteFailure(body2 ? `HTTP ${response.status} ${body2}` : `HTTP ${response.status}`);
          return false;
        }
        const payload = await response.clone().json();
        const data = payload?.data;
        const cancelled = payload?.success === true && payload.code === "000000" && data?.status === "CANCELED";
        if (!cancelled) {
          const message = typeof payload?.message === "string" && payload.message ? ` (${payload.message.slice(0, 120)})` : "";
          ticket.noteFailure(`response code ${payload?.code} status ${data?.status}${message}`);
          return false;
        }
        const sameIdentity = (data.symbol === void 0 || data.symbol === request.symbol) && exactOrderId(data.orderId) === exactOrderId(request.orderId) && data.clientOrderId === request.clientOrderId;
        if (!sameIdentity) ticket.noteFailure("response for another order");
        return sameIdentity;
      }, (error) => {
        ticket.noteFailure(`no response ${error?.name}`);
        return false;
      }).then(ticket.receive, (error) => {
        ticket.noteFailure(`unreadable response ${error?.name}`);
        ticket.receive(false);
      });
    }
    function observeOrderUpdate(order) {
      const ticket = tickets.get(exactOrderId(order?.i));
      ticket?.recordTerminal(order);
      if (!isTerminalOrderFrame(order)) return;
      terminalFrames.push(order);
      for (const waiter of endWaiters) waiter(order);
    }
    function ended(target, quantity) {
      const matches = (order) => isOrderEndEvidence(order, target, quantity);
      const prior = terminalFrames.find(matches);
      if (prior) return Promise.resolve(prior);
      return new Promise((resolve) => {
        const waiter = (order) => {
          if (!matches(order)) return;
          endWaiters.delete(waiter);
          resolve(order);
        };
        endWaiters.add(waiter);
      });
    }
    return { expect, observe, observeOrderUpdate, ended, get admissionClosed() {
      return admissionClosed;
    } };
  }

  // src/binance-orderbook-trade/core/order-feedback.js
  function isPotentialOrderFeedbackText(text) {
    if (!text) return false;
    return /订单|委托|下单|已提交|已下单|不足|拒绝|过期|order|placed|submitted|failed|rejected|error|insufficient|失败/i.test(text);
  }
  function classifyOrderFeedback(text) {
    if (!text) return "none";
    if (/失败|拒绝|错误|不足|过期|取消|failed|rejected|error|insufficient/i.test(text)) return "failure";
    if (/已提交|已下单|委托已|order placed|submitted|placed/i.test(text) || /(订单|委托|下单|order)/i.test(text) && /成功|success/i.test(text)) {
      return "success";
    }
    return "unknown";
  }
  function evaluateOrderSubmitAcknowledgement({ feedback, isNewFeedback }) {
    if (!feedback || !isNewFeedback) return { status: "pending" };
    const feedbackType = classifyOrderFeedback(feedback);
    if (feedbackType === "failure") return { status: "failure", message: feedback };
    if (feedbackType === "success") return { status: "success" };
    return { status: "pending" };
  }
  function isReduceOnlyOpenOrdersConflictFeedback(text) {
    if (!text) return false;
    const normalized = String(text).replace(/\s+/g, "");
    return normalized.includes("只减仓订单失败") && (normalized.includes("当前挂单") || normalized.includes("挂单后重试") || normalized.includes("未平仓头寸和挂单"));
  }
  function isOpenLadderOpenOrdersCapacityFeedback(text) {
    if (!text) return false;
    const normalized = String(text).replace(/\s+/g, "").toLowerCase();
    const hasCapacityFailure = normalized.includes("余额不足") || normalized.includes("可用余额不足") || normalized.includes("可用数量不足") || normalized.includes("可开数量不足") || normalized.includes("可用保证金不足") || normalized.includes("insufficientmargin") || normalized.includes("insufficientbalance") || normalized.includes("insufficientavailablebalance") || normalized.includes("notenoughmargin") || normalized.includes("notenoughbalance") || normalized.includes("notenoughavailablebalance");
    const hasOpenOrdersHint = normalized.includes("当前挂单") || normalized.includes("取消挂单") || normalized.includes("挂单后重试") || normalized.includes("openorders") || normalized.includes("existingopenorders");
    return hasCapacityFailure && hasOpenOrdersHint;
  }
  function isPostOnlyMakerRejectionFeedback(text) {
    if (!text) return false;
    const normalized = String(text).replace(/[\s-]+/g, "").toLowerCase();
    const hasPostOnlyOrder = normalized.includes("postonly") || normalized.includes("只做maker") || normalized.includes("仅做maker");
    const hasMakerExecutionConflict = /(未|无法|不能|未能).{0,8}作为maker.{0,8}(执行|成交)/.test(normalized) || /(couldnot|cannot|wasnot|isnot).{0,12}(executed|execute|filled|fill).{0,8}as(?:a)?maker/.test(normalized);
    const hasRejection = /拒绝|驳回|reject/.test(normalized);
    return hasPostOnlyOrder && hasMakerExecutionConflict && hasRejection;
  }
  var BINANCE_POST_ONLY_MAKER_REJECT_CODES = /* @__PURE__ */ new Set([-5022, 90805022]);
  var BINANCE_MAX_OPEN_ORDERS_ERROR_CODE = 90802025;
  function isBinancePostOnlyMakerRejectCode(code) {
    return BINANCE_POST_ONLY_MAKER_REJECT_CODES.has(code);
  }
  function isBinanceMaxOpenOrdersErrorCode(code) {
    return code === BINANCE_MAX_OPEN_ORDERS_ERROR_CODE;
  }
  function readConfirmedReduceOnlyRejection(mode, observation, successes) {
    if (mode !== "CLOSE" || observation.settled !== true || successes.length !== 0) return null;
    if (observation.diagnostics.length !== 1 || observation.apiErrors.length !== 1) return null;
    const diagnostic = observation.diagnostics[0];
    const apiError = observation.apiErrors[0];
    if (!Number.isInteger(diagnostic.httpStatus) || diagnostic.httpStatus < 200 || diagnostic.httpStatus >= 300 || diagnostic.bodyKind !== "json") return null;
    if (diagnostic.payloadSummary?.success !== false || getBinanceApiErrorCode(diagnostic.payloadSummary) !== 90802022) return null;
    if (apiError.success !== false || apiError.code !== 90802022) return null;
    return apiError;
  }
  var UNKNOWN_EXECUTION_CODES = /* @__PURE__ */ new Set([-1e3, -1006, -1007, -1008, 90801e3, 90801006, 90801007, 90801008]);
  var RATE_LIMIT_CODES = /* @__PURE__ */ new Set([-1003, -1015, 90801003, 90801015]);
  function isUnknownExecutionCode(code) {
    return UNKNOWN_EXECUTION_CODES.has(code);
  }
  function readConfirmedOrderRejection(observation, successes) {
    if (observation.settled !== true || successes.length !== 0) return null;
    if (observation.diagnostics.length !== 1 || observation.apiErrors.length !== 1) return null;
    const [diagnostic] = observation.diagnostics;
    const [apiError] = observation.apiErrors;
    if (!(diagnostic.httpStatus >= 200 && diagnostic.httpStatus < 300) && !(diagnostic.httpStatus >= 400 && diagnostic.httpStatus < 500 && diagnostic.httpStatus !== 408)) return null;
    if (diagnostic.bodyKind !== "json" || apiError.success !== false || isUnknownExecutionCode(apiError.code) || RATE_LIMIT_CODES.has(apiError.code)) return null;
    return apiError;
  }
  function resolveBinanceRateLimitCooldownMs(value) {
    if (value == null || value === "") return 1e4;
    const seconds = Number(value);
    return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1e3 : 1e4;
  }
  function resolveBinanceSubmitResponseRecovery(diagnostics, apiErrors) {
    if (!Array.isArray(diagnostics) || !Array.isArray(apiErrors)) {
      throw new Error("下单响应恢复证据无效");
    }
    const rateLimitDiagnostic = diagnostics.find(({ httpStatus }) => httpStatus === 418 || httpStatus === 429);
    const hasRateLimitCode = apiErrors.some(({ code }) => RATE_LIMIT_CODES.has(code));
    if (rateLimitDiagnostic || hasRateLimitCode) {
      return {
        kind: "rate_limited",
        cooldownMs: resolveBinanceRateLimitCooldownMs(rateLimitDiagnostic?.retryAfter)
      };
    }
    if (diagnostics.some(({ httpStatus }) => httpStatus >= 500 && httpStatus <= 599)) {
      return {
        kind: "submit_unconfirmed",
        cooldownMs: 3e3
      };
    }
    return null;
  }
  function getBinanceApiErrorCode(payload) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
    if (Number.isSafeInteger(payload.code)) return payload.code === 0 ? null : payload.code;
    if (typeof payload.code !== "string" || !/^-?\d+$/.test(payload.code)) return null;
    const code = Number(payload.code);
    return Number.isSafeInteger(code) && code !== 0 ? code : null;
  }
  function isBinancePlaceOrderSuccessPayload(payload) {
    return payload != null && typeof payload === "object" && !Array.isArray(payload) && payload.success === true && getBinanceApiErrorCode(payload) == null;
  }
  function readDiagnosticScalar(value) {
    return ["string", "number", "boolean"].includes(typeof value) ? value : null;
  }
  function readDiagnosticMessage(value) {
    if (typeof value !== "string") return null;
    const normalized = value.replace(/\s+/g, " ").trim();
    return normalized ? normalized.slice(0, 160) : null;
  }
  function summarizeBinancePlaceOrderPayload(payload) {
    const payloadType = Array.isArray(payload) ? "array" : payload === null ? "null" : typeof payload;
    if (payloadType !== "object") {
      return {
        payloadType,
        payloadKeys: [],
        dataKeys: [],
        success: null,
        code: null,
        message: null
      };
    }
    const data = payload.data;
    return {
      payloadType,
      payloadKeys: Object.keys(payload).sort(),
      dataKeys: data && typeof data === "object" && !Array.isArray(data) ? Object.keys(data).sort() : [],
      success: readDiagnosticScalar(payload.success),
      code: readDiagnosticScalar(payload.code),
      message: readDiagnosticMessage(payload.message ?? payload.msg)
    };
  }
  function formatRetryAfter(value) {
    if (value == null || value === "") return null;
    return /^\d+(?:\.\d+)?$/.test(String(value)) ? `Retry-After ${value}s` : `Retry-After ${value}`;
  }
  function formatBinancePlaceOrderResponseDiagnostic(diagnostic) {
    const parts2 = [];
    if (diagnostic.httpStatus != null) parts2.push(`HTTP ${diagnostic.httpStatus}`);
    if (diagnostic.contentType) parts2.push(diagnostic.contentType);
    const retryAfter = formatRetryAfter(diagnostic.retryAfter);
    if (retryAfter) parts2.push(retryAfter);
    const orderCounts = [];
    if (diagnostic.orderCount10s != null) {
      orderCounts.push(`X-MBX-ORDER-COUNT-10S=${diagnostic.orderCount10s}`);
    }
    if (diagnostic.orderCount1m != null) {
      orderCounts.push(`X-MBX-ORDER-COUNT-1M=${diagnostic.orderCount1m}`);
    }
    if (orderCounts.length > 0) parts2.push(orderCounts.join(" · "));
    if (diagnostic.usedWeight1m != null) {
      parts2.push(`X-MBX-USED-WEIGHT-1M=${diagnostic.usedWeight1m}`);
    }
    if (diagnostic.bodyKind === "non_json") {
      parts2.push("non-JSON");
    } else if (diagnostic.bodyKind === "invalid_json") {
      parts2.push(`JSON parse error${diagnostic.errorName ? ` ${diagnostic.errorName}` : ""}`);
    } else if (diagnostic.bodyKind === "network_error") {
      parts2.push(`network error${diagnostic.errorName ? ` ${diagnostic.errorName}` : ""}`);
    } else if (diagnostic.bodyKind === "observation_error") {
      parts2.push(`response observer error${diagnostic.errorName ? ` ${diagnostic.errorName}` : ""}`);
    } else if (diagnostic.bodyKind === "json") {
      const summary = diagnostic.payloadSummary;
      if (!summary) throw new Error("下单 JSON 响应摘要缺失");
      if (summary.success != null) parts2.push(`success=${summary.success}`);
      if (summary.code != null) parts2.push(`code=${summary.code}`);
      if (summary.message) parts2.push(`message=${summary.message}`);
      if (summary.payloadKeys.length > 0) parts2.push(`keys=${summary.payloadKeys.join(",")}`);
      else parts2.push(`JSON type=${summary.payloadType}`);
      if (summary.dataKeys.length > 0) parts2.push(`data.keys=${summary.dataKeys.join(",")}`);
    } else {
      throw new Error(`未知下单响应类型：${diagnostic.bodyKind}`);
    }
    return parts2.join(" · ");
  }

  // src/binance-orderbook-trade/core/ladder-taker.js
  var LADDER_TAKER_PERCENTS = Object.freeze([0, 20, 50, 80]);
  var DEFAULT_LADDER_TAKER_PERCENTS = Object.freeze({ OPEN: 20, CLOSE: 50 });
  var TAKER_SAMPLE_HORIZONS_SECONDS = Object.freeze([5, 30]);
  function assertTakerPercent(percent) {
    if (!LADDER_TAKER_PERCENTS.includes(percent)) throw new Error(`Invalid taker percent: ${percent}`);
  }
  function createTakerCarry() {
    return { percent: null, units: 0 };
  }
  function allocateLadderTakerOrders({ levels, percent, carry = null }) {
    if (!Number.isSafeInteger(levels) || levels < 1) throw new Error(`Invalid ladder level count: ${levels}`);
    assertTakerPercent(percent);
    if (!carry) {
      if (percent === 0) return 0;
      return Math.min(levels, Math.max(1, Math.floor(levels * percent / 100)));
    }
    if (carry.percent !== percent) {
      carry.percent = percent;
      carry.units = 0;
    }
    if (percent === 0) return 0;
    carry.units += levels * percent;
    const count = Math.min(levels, Math.ceil(levels * percent / 100), Math.floor(carry.units / 100));
    carry.units -= count * 100;
    return count;
  }
  function returnUnspentTakerOrders(carry, count) {
    if (!Number.isSafeInteger(count) || count < 0) throw new Error(`Invalid unspent taker count: ${count}`);
    carry.units = Math.min(carry.units + count * 100, 100);
  }
  function isConfirmedTakerRejection({ responseDiagnostics, apiErrors, apiSuccesses }) {
    if (responseDiagnostics.length !== 1 || apiErrors.length !== 1 || apiSuccesses.length !== 0) return false;
    const [diagnostic] = responseDiagnostics;
    const [apiError] = apiErrors;
    return Number.isInteger(diagnostic.httpStatus) && diagnostic.httpStatus >= 200 && diagnostic.httpStatus < 300 && diagnostic.bodyKind === "json" && diagnostic.payloadSummary?.success === false && apiError.success === false && Number.isInteger(apiError.code) && !isUnknownExecutionCode(apiError.code);
  }
  function validateMarketOrderQty(qty, { minQty, stepSize, maxQty }) {
    if (!normalizeDecimalString(minQty) || !normalizeDecimalString(stepSize) || !normalizeDecimalString(maxQty)) {
      return { ok: false, reason: "rules_missing" };
    }
    if (compareDecimalStrings(qty, minQty) < 0) return { ok: false, reason: "below_min" };
    if (compareDecimalStrings(floorDecimalToStep(qty, stepSize), qty) !== 0) return { ok: false, reason: "off_step" };
    if (compareDecimalStrings(qty, maxQty) > 0) return { ok: false, reason: "above_max" };
    return { ok: true };
  }
  function raiseQtyToMarketNotional({ qty, minNotional, price, stepSize }) {
    if (!normalizeDecimalString(minNotional) || compareDecimalStrings(price, "0") !== 1 || !normalizeDecimalString(stepSize)) {
      return null;
    }
    const target = multiplyDecimalByRatio(minNotional, 102, 100);
    const required = ceilQtyByNotional(target, price, stepSize);
    return required ? maxDecimalString(qty, required) : null;
  }
  function isMarkPriceNearBook(mark, bid, ask, percent) {
    const low = multiplyDecimalByRatio(bid, 100 - percent, 100);
    const high = multiplyDecimalByRatio(ask, 100 + percent, 100);
    return !!low && !!high && compareDecimalStrings(mark, low) >= 0 && compareDecimalStrings(mark, high) <= 0;
  }
  function requestQuantityText(value) {
    if (typeof value === "number") {
      if (!Number.isFinite(value) || value < 0) return null;
      return normalizeDecimalString(value.toLocaleString("en-US", { useGrouping: false, maximumSignificantDigits: 21 }));
    }
    return typeof value === "string" ? normalizeDecimalString(value) : null;
  }
  function matchPlaceOrderRequest(bodyText, expected) {
    let body;
    try {
      body = typeof bodyText === "string" ? JSON.parse(bodyText) : null;
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      body = null;
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, reason: "body" };
    if (expected.kind === "maker") {
      if (body.type === "MARKET") return { ok: false, reason: "type" };
      if (typeof body.newClientOrderId !== "string" || body.newClientOrderId.length === 0) return { ok: false, reason: "clientOrderId" };
      return { ok: true, clientOrderId: body.newClientOrderId };
    }
    if (expected.kind !== "taker") throw new Error(`Unknown place-order expectation: ${expected.kind}`);
    if (body.type !== "MARKET") return { ok: false, reason: "type" };
    if (body.symbol !== expected.symbol) return { ok: false, reason: "symbol" };
    if (body.side !== expected.side) return { ok: false, reason: "side" };
    if (body.positionSide !== expected.positionSide) return { ok: false, reason: "positionSide" };
    if (compareDecimalStrings(requestQuantityText(body.quantity), expected.quantity) !== 0) return { ok: false, reason: "quantity" };
    if (typeof body.newClientOrderId !== "string" || body.newClientOrderId.length === 0) return { ok: false, reason: "clientOrderId" };
    return { ok: true, clientOrderId: body.newClientOrderId };
  }
  function createTakerStats({ label, positionSide }) {
    if (!["LONG", "SHORT"].includes(positionSide)) throw new Error(`Invalid taker stats position side: ${positionSide}`);
    return { label, positionSide, entries: [] };
  }
  function recordTakerSubmitted(stats, { clientOrderId, symbol, side, positionSide }) {
    const entry = {
      clientOrderId,
      symbol,
      side,
      positionSide,
      status: "pending",
      fillPrice: null,
      samples: Object.fromEntries(TAKER_SAMPLE_HORIZONS_SECONDS.map((horizon) => [horizon, { state: "pending", price: null }]))
    };
    stats.entries.push(entry);
    return entry;
  }
  function applyTakerOrderUpdate(stats, order) {
    const entry = stats.entries.find((item) => item.clientOrderId === order?.c && item.symbol === order.s && item.side === order.S && item.positionSide === order.ps);
    if (!entry || entry.status !== "pending") return null;
    if (order.X === "FILLED") {
      const price = normalizeDecimalString(order.ap);
      if (!price) return null;
      entry.status = "filled";
      entry.fillPrice = price;
      return entry;
    }
    if (order.X === "EXPIRED" || order.X === "CANCELED") {
      const partialPrice = compareDecimalStrings(order.z, "0") === 1 ? normalizeDecimalString(order.ap) : null;
      if (partialPrice && compareDecimalStrings(partialPrice, "0") === 1) {
        entry.status = "filled";
        entry.fillPrice = partialPrice;
        return entry;
      }
      entry.status = "unfilled";
      for (const sample of Object.values(entry.samples)) sample.state = "unavailable";
    }
    return null;
  }
  function recordTakerSample(stats, clientOrderId, horizon, price) {
    const entry = stats.entries.find((item) => item.clientOrderId === clientOrderId);
    if (!entry || entry.status !== "filled") return;
    const sample = entry.samples[horizon];
    if (!sample || sample.state !== "pending") return;
    const normalized = normalizeDecimalString(price);
    if (!normalized) {
      sample.state = "unavailable";
      return;
    }
    const comparison = compareDecimalStrings(normalized, entry.fillPrice);
    const favorableSign = stats.positionSide === "LONG" ? 1 : -1;
    sample.price = normalized;
    sample.state = comparison === 0 ? "flat" : comparison === favorableSign ? "favorable" : "unfavorable";
  }
  function countSamples(entries, horizon) {
    const counts = { favorable: 0, unfavorable: 0, flat: 0, unavailable: 0, pending: 0 };
    for (const entry of entries) {
      if (entry.status === "unfilled") continue;
      counts[entry.samples[horizon].state] += 1;
    }
    return counts;
  }
  var SAMPLE_LABELS = Object.freeze({
    favorable: ["有利", "favorable"],
    unfavorable: ["不利", "unfavorable"],
    flat: ["持平", "flat"],
    unavailable: ["无数据", "no data"],
    pending: ["统计中", "pending"]
  });
  function formatTakerStatsLines(stats, locale) {
    const zh = locale === "zh-CN";
    const filled = stats.entries.filter((entry) => entry.status === "filled");
    const favorableSign = stats.positionSide === "LONG" ? 1 : -1;
    let advancing = 0;
    for (let index = 1; index < filled.length; index += 1) {
      if (compareDecimalStrings(filled[index].fillPrice, filled[index - 1].fillPrice) === favorableSign) advancing += 1;
    }
    const unfilled = stats.entries.filter((entry) => entry.status === "unfilled").length;
    const higher = stats.positionSide === "LONG";
    const totalLine = zh ? `共 ${stats.entries.length} 笔，成交价逐笔走${higher ? "高" : "低"} ${advancing} 次${unfilled ? ` · 未成交 ${unfilled}` : ""}` : `${stats.entries.length} orders · ${advancing} fill ${higher ? "above" : "below"} the previous${unfilled ? ` · ${unfilled} unfilled` : ""}`;
    const sampleLine = (horizon) => {
      const counts = countSamples(stats.entries, horizon);
      const parts2 = Object.entries(counts).filter(([, count]) => count > 0).map(([state, count]) => `${SAMPLE_LABELS[state][zh ? 0 : 1]} ${count}`);
      return zh ? `${horizon} 秒后：${parts2.join(" · ") || "无"}` : `After ${horizon}s: ${parts2.join(" · ") || "none"}`;
    };
    return [
      zh ? `吃单统计 · ${formatLocalizedText(stats.label, locale)}` : `Taker stats · ${formatLocalizedText(stats.label, locale)}`,
      totalLine,
      ...TAKER_SAMPLE_HORIZONS_SECONDS.map(sampleLine)
    ];
  }

  // src/binance-orderbook-trade/core/conditional-order.js
  var BINANCE_ALGO_ORDER_BAPI_PATH = "/bapi/futures/v1/private/future/order/algo-order";
  var MARKET_CONDITIONAL_ORDER_TYPES = /* @__PURE__ */ new Set(["STOP_MARKET", "TAKE_PROFIT_MARKET"]);
  var OPEN_BODY_KEYS = Object.freeze([
    "symbol",
    "side",
    "positionSide",
    "quantity",
    "newClientOrderId",
    "workingType",
    "priceProtect",
    "algoType",
    "orderType",
    "clientAlgoId",
    "triggerPrice"
  ]);
  var CLOSE_BODY_KEYS = Object.freeze([...OPEN_BODY_KEYS, "timeInForce"]);
  function parseBody(bodyText) {
    if (typeof bodyText !== "string") return null;
    try {
      const body = JSON.parse(bodyText);
      return body && typeof body === "object" && !Array.isArray(body) ? body : null;
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      return null;
    }
  }
  function isNonEmptyString(value) {
    return typeof value === "string" && value.length > 0;
  }
  function matchConditionalOrderRequest(bodyText, expected) {
    if (expected?.kind !== "conditional") throw new Error(`Not a conditional expectation: ${expected?.kind}`);
    const body = parseBody(bodyText);
    if (!body) return { ok: false, reason: "body" };
    const allowedKeys = expected.mode === "CLOSE" ? CLOSE_BODY_KEYS : OPEN_BODY_KEYS;
    if (Object.keys(body).some((key) => !allowedKeys.includes(key))) return { ok: false, reason: "unexpectedField" };
    if (body.algoType !== "CONDITIONAL") return { ok: false, reason: "algoType" };
    if (!MARKET_CONDITIONAL_ORDER_TYPES.has(body.orderType)) return { ok: false, reason: "type" };
    if (body.symbol !== expected.symbol) return { ok: false, reason: "symbol" };
    if (body.side !== expected.side) return { ok: false, reason: "side" };
    if (body.positionSide !== expected.positionSide) return { ok: false, reason: "positionSide" };
    if (compareDecimalStrings(requestQuantityText(body.quantity), expected.quantity) !== 0) return { ok: false, reason: "quantity" };
    if (typeof body.triggerPrice !== "string" || compareDecimalStrings(normalizeDecimalString(body.triggerPrice), expected.triggerPrice) !== 0) {
      return { ok: false, reason: "triggerPrice" };
    }
    if (body.workingType !== "CONTRACT_PRICE") return { ok: false, reason: "workingType" };
    if (typeof body.priceProtect !== "boolean") return { ok: false, reason: "priceProtect" };
    if (expected.mode === "CLOSE" && body.timeInForce !== "GTE_GTC") return { ok: false, reason: "timeInForce" };
    if (!isNonEmptyString(body.newClientOrderId)) return { ok: false, reason: "clientOrderId" };
    if (!isNonEmptyString(body.clientAlgoId)) return { ok: false, reason: "clientAlgoId" };
    return { ok: true, clientOrderId: body.clientAlgoId };
  }
  function isConditionalOrderAccepted(payload, clientAlgoId) {
    const data = payload?.data;
    return isNonEmptyString(clientAlgoId) && data != null && typeof data === "object" && !Array.isArray(data) && data.algoStatus === "NEW" && data.clientAlgoId === clientAlgoId;
  }

  // src/binance-orderbook-trade/core/market-click.js
  var ORDER_ACTION_SIDES = Object.freeze({
    开多: Object.freeze({ side: "BUY", positionSide: "LONG" }),
    开空: Object.freeze({ side: "SELL", positionSide: "SHORT" }),
    平多: Object.freeze({ side: "SELL", positionSide: "LONG" }),
    平空: Object.freeze({ side: "BUY", positionSide: "SHORT" })
  });
  var MARKET_CLICK_BODY_KEYS = Object.freeze([
    "symbol",
    "type",
    "side",
    "positionSide",
    "quantity",
    "newClientOrderId",
    "placeType"
  ]);
  function matchMarketClickRequest(bodyText, expected) {
    if (expected?.kind !== "marketClick") throw new Error(`Not a market click expectation: ${expected?.kind}`);
    let body;
    try {
      body = typeof bodyText === "string" ? JSON.parse(bodyText) : null;
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      body = null;
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, reason: "body" };
    if (Object.keys(body).some((key) => !MARKET_CLICK_BODY_KEYS.includes(key))) return { ok: false, reason: "unexpectedField" };
    return matchPlaceOrderRequest(bodyText, { ...expected, kind: "taker" });
  }
  function resolveMarketClickQty({ mode, multiplier, rules, prices }) {
    if (!["OPEN", "CLOSE"].includes(mode)) throw new Error(`Invalid trade mode: ${mode}`);
    if (!/^[1-9]\d*$/.test(String(multiplier))) throw new Error(`Invalid quantity multiplier: ${multiplier}`);
    const minQty = normalizeDecimalString(rules?.marketMinQty);
    const stepSize = normalizeDecimalString(rules?.marketStepSize);
    const maxQty = normalizeDecimalString(rules?.marketMaxQty);
    if (!minQty || !stepSize || !maxQty) return { reason: "rules_missing" };
    let unitQty = minQty;
    if (mode === "OPEN") {
      const normalizedPrices = prices.map(normalizeDecimalString);
      if (normalizedPrices.length === 0 || normalizedPrices.some((price) => !price || compareDecimalStrings(price, "0") !== 1)) {
        return { reason: "notional_unavailable" };
      }
      const lowest = normalizedPrices.reduce((low, price) => compareDecimalStrings(price, low) < 0 ? price : low);
      unitQty = raiseQtyToMarketNotional({ qty: minQty, minNotional: rules.minNotional, price: lowest, stepSize });
      if (!unitQty) return { reason: "notional_unavailable" };
    }
    const qty = multiplyDecimalByInt(unitQty, String(multiplier));
    const check = validateMarketOrderQty(qty, { minQty, stepSize, maxQty });
    return check.ok ? { qty, unitQty } : { reason: check.reason };
  }

  // src/binance-orderbook-trade/core/open-order-capacity.js
  function getDecimalDistance(left, right) {
    const comparison = compareDecimalStrings(left, right);
    if (comparison == null) throw new Error("Open-order distance input is invalid");
    return comparison >= 0 ? subtractDecimalStrings(left, right) : subtractDecimalStrings(right, left);
  }
  function selectFarthestOpenOrders(rows, referencePrice, limit) {
    const normalizedReference = normalizeDecimalString(referencePrice);
    if (!isPositiveDecimalString(normalizedReference)) {
      throw new Error("Open-order reference price is invalid");
    }
    if (!Number.isInteger(limit) || limit <= 0) {
      throw new Error("Open-order cancellation limit is invalid");
    }
    if (!Array.isArray(rows)) throw new Error("Open-order rows are invalid");
    const ranked = rows.map((row, index) => {
      if (!row || typeof row.key !== "string" || row.key === "") {
        throw new Error("Open-order row key is invalid");
      }
      const price = normalizeDecimalString(row.price);
      if (!isPositiveDecimalString(price)) throw new Error("Open-order row price is invalid");
      return {
        row,
        index,
        distance: getDecimalDistance(price, normalizedReference)
      };
    });
    ranked.sort((left, right) => {
      const distanceComparison = compareDecimalStrings(left.distance, right.distance);
      if (distanceComparison == null) throw new Error("Open-order distance comparison failed");
      return distanceComparison === 0 ? left.index - right.index : -distanceComparison;
    });
    return ranked.slice(0, limit).map(({ row }) => row);
  }

  // src/shared/binance-futures-route.js
  var FUTURES_TRADING_PATH_RE = /^\/(?:[a-z]{2}(?:-[A-Za-z]{2})?\/)?futures\/([^/]+)\/?$/;
  var TRADING_SYMBOL_RE = new RegExp(`^[${BINANCE_SYMBOL_CHARACTERS}]+(?:USDT|USDC)$`, "iu");
  function parseFuturesTradingSymbolFromPathname(pathname) {
    const normalized = String(pathname || "").split(/[?#]/, 1)[0];
    const match = normalized.match(FUTURES_TRADING_PATH_RE);
    if (!match || match[0] !== normalized) return null;
    let symbol;
    try {
      symbol = decodeURIComponent(match[1]);
    } catch (error) {
      if (error instanceof URIError) return null;
      throw error;
    }
    const symbolMatch = symbol.match(TRADING_SYMBOL_RE);
    return symbolMatch && symbolMatch[0] === symbol ? symbol.toUpperCase() : null;
  }
  function isFuturesTradingPathname(pathname) {
    return Boolean(parseFuturesTradingSymbolFromPathname(pathname));
  }

  // src/shared/spa-route-change.js
  var ROUTE_CHANGE_EVENT = "jh-userscripts:spa-route-change";
  var ROUTE_PATCH_MARKER = Symbol.for("jh-userscripts.spa-route-change-patched");
  var ROUTE_DISPATCH_STATE = Symbol.for("jh-userscripts.spa-route-change-dispatch");
  function dispatchRouteChange(view) {
    const href = view.location.href;
    if (view[ROUTE_DISPATCH_STATE]?.href === href) return;
    const state = { href };
    view[ROUTE_DISPATCH_STATE] = state;
    view.dispatchEvent(new view.Event(ROUTE_CHANGE_EVENT));
    view.queueMicrotask(() => {
      if (view[ROUTE_DISPATCH_STATE] === state) delete view[ROUTE_DISPATCH_STATE];
    });
  }
  function patchHistoryMethod(view, methodName) {
    const current = view.history[methodName];
    if (current[ROUTE_PATCH_MARKER]) return;
    function routeAwareHistoryMethod(...args) {
      const previousHref = view.location.href;
      const result = Reflect.apply(current, this, args);
      if (view.location.href !== previousHref) dispatchRouteChange(view);
      return result;
    }
    Object.defineProperty(routeAwareHistoryMethod, ROUTE_PATCH_MARKER, { value: true });
    view.history[methodName] = routeAwareHistoryMethod;
  }
  function ensureSpaRouteChangePatched(view) {
    if (!view?.history) throw new Error("SPA route patch requires a window");
    patchHistoryMethod(view, "pushState");
    patchHistoryMethod(view, "replaceState");
  }
  function installSpaRouteChangeListener(view, listener) {
    if (!view?.history || typeof listener !== "function") {
      throw new Error("SPA route listener requires a window and callback");
    }
    ensureSpaRouteChangePatched(view);
    view.addEventListener(ROUTE_CHANGE_EVENT, listener);
    view.addEventListener("popstate", listener);
    view.addEventListener("hashchange", listener);
    return () => {
      view.removeEventListener(ROUTE_CHANGE_EVENT, listener);
      view.removeEventListener("popstate", listener);
      view.removeEventListener("hashchange", listener);
    };
  }

  // src/binance-orderbook-trade/dom/account-orders.js
  function getNormalizedText(el) {
    return normalizeText(el?.textContent || "");
  }
  function getTabIdentity(el) {
    return getNormalizedText(el).replace(/\s*\(\d+\)$/, "").toLocaleLowerCase();
  }
  var FLEX_LAYOUT_TAB_STAMPS_SELECTOR = ".flexlayout__layout_tab_stamps";
  var FLEX_LAYOUT_TAB_BUTTON_SELECTOR = ".flexlayout__tab_button";
  var FLEX_LAYOUT_TAB_BAR_SELECTOR = ".flexlayout__tabset_tabbar_outer";
  function isAccountTabCandidate(tab, isVisibleElement) {
    return isVisibleElement(tab) && !tab.closest(FLEX_LAYOUT_TAB_STAMPS_SELECTOR) && !tab.parentElement?.closest('[role="tab"]');
  }
  function findAccountTabCandidates(root, isVisibleElement, selector = '[role="tab"]') {
    return Array.from(root.querySelectorAll(selector)).filter((tab) => isAccountTabCandidate(tab, isVisibleElement));
  }
  function findElementsById(document2, id) {
    return Array.from(document2.querySelectorAll(`[id="${id.replace(/["\\]/g, "\\$&")}"]`));
  }
  function findLinkedTabPanel(tab, isVisibleElement) {
    const panelId = tab?.getAttribute("aria-controls");
    if (!panelId || !tab.id) return null;
    const panels = findElementsById(tab.ownerDocument, panelId);
    if (panels.length !== 1) return null;
    const [panel] = panels;
    if (panel.getAttribute("role") !== "tabpanel" || panel.getAttribute("aria-labelledby") !== tab.id) return null;
    return isVisibleElement(panel) ? panel : null;
  }
  function findFlexLayoutOpenOrdersPanel(tab, isVisibleElement) {
    if (!tab.matches(FLEX_LAYOUT_TAB_BUTTON_SELECTOR)) return null;
    const panel = findLinkedTabPanel(tab, isVisibleElement);
    if (!panel) return null;
    if (!findOpenOrdersBasicSubTab(panel, { isVisibleElement }) || !findOpenOrdersConditionalSubTab(panel, { isVisibleElement })) return null;
    return panel;
  }
  function findFlexLayoutTabButtonForPanel(panel) {
    const tabId = panel?.getAttribute("role") === "tabpanel" ? panel.getAttribute("aria-labelledby") : null;
    if (!tabId) return null;
    const tabs = findElementsById(panel.ownerDocument, tabId);
    if (tabs.length !== 1) return null;
    const [tab] = tabs;
    return tab.matches(FLEX_LAYOUT_TAB_BUTTON_SELECTOR) && tab.getAttribute("aria-controls") === panel.id ? tab : null;
  }
  function getOpenOrdersFilterSearchRoots(scope) {
    if (!scope) return [];
    const tab = findFlexLayoutTabButtonForPanel(scope);
    const tabBar = tab?.closest(FLEX_LAYOUT_TAB_BAR_SELECTOR);
    return tabBar ? [scope, tabBar] : [scope];
  }
  function createAccountOrdersMutationSignal(observationRoots) {
    const resolve = typeof observationRoots === "function" ? observationRoots : () => observationRoots;
    const normalize = (value) => (Array.isArray(value) ? value : [value]).filter(Boolean);
    let roots = normalize(resolve());
    const MutationObserverClass = roots[0]?.ownerDocument?.defaultView?.MutationObserver;
    if (!roots.length || !MutationObserverClass) return null;
    let version = 0;
    let pendingFinish = null;
    const notify = () => {
      version += 1;
      pendingFinish?.("changed");
    };
    const observer = new MutationObserverClass(notify);
    const observeRoots = () => {
      for (const root of roots) {
        observer.observe(root, {
          subtree: true,
          childList: true,
          characterData: true,
          attributes: true,
          attributeFilter: ["aria-selected", "aria-checked", "class", "style"]
        });
      }
      for (const root of roots) {
        const parent = root.parentElement;
        if (parent && !roots.includes(parent)) observer.observe(parent, { childList: true });
      }
    };
    observeRoots();
    const refreshRoots = () => {
      const fresh = normalize(resolve());
      if (!fresh.length || fresh.length === roots.length && fresh.every((root, index) => root === roots[index])) return;
      observer.disconnect();
      roots = fresh;
      observeRoots();
      version += 1;
    };
    return {
      get version() {
        return version;
      },
      waitForChange(afterVersion, timeoutMs) {
        refreshRoots();
        if (version !== afterVersion) return Promise.resolve("changed");
        return new Promise((resolve2) => {
          let timer = null;
          const finish = (result) => {
            if (pendingFinish !== finish) return;
            pendingFinish = null;
            if (timer) clearTimeout(timer);
            resolve2(result);
          };
          pendingFinish = finish;
          timer = setTimeout(() => finish("timeout"), timeoutMs);
        });
      },
      dispose() {
        observer.disconnect();
        pendingFinish?.("disposed");
      }
    };
  }
  async function waitForAccountOrdersMutationState(observationRoot, readState, timeoutMs, abortSignal = null) {
    throwIfAborted(abortSignal);
    const currentState = readState();
    if (currentState) return currentState;
    const signal = createAccountOrdersMutationSignal(observationRoot);
    if (!signal) return null;
    const deadline = Date.now() + timeoutMs;
    try {
      while (true) {
        throwIfAborted(abortSignal);
        const version = signal.version;
        const state = readState();
        if (state) return state;
        const remainingMs = deadline - Date.now();
        if (remainingMs <= 0) return readState();
        await waitForPromiseOrAbort(
          signal.waitForChange(version, remainingMs),
          abortSignal
        );
      }
    } finally {
      signal.dispose();
    }
  }
  function hasAccountOrdersTabs(node, isVisibleElement) {
    const tabTexts = findAccountTabCandidates(node, isVisibleElement).map(getNormalizedText).join(" ");
    return includesBinancePageText(tabTexts, BINANCE_PAGE_TEXT.accountOrders.positionTab) && includesBinancePageText(tabTexts, BINANCE_PAGE_TEXT.accountOrders.openOrdersTab) && includesBinancePageText(tabTexts, BINANCE_PAGE_TEXT.accountOrders.historyTab);
  }
  function containsNestedAccountOrdersGroupOutsideTab(node, tab, isVisibleElement) {
    return Array.from(node.children).some((child) => !child.contains(tab) && hasAccountOrdersTabs(child, isVisibleElement));
  }
  function hasOpenOrdersPanelText(node) {
    return includesBinancePageText(
      getNormalizedText(node),
      BINANCE_PAGE_TEXT.accountOrders.panelEvidence
    );
  }
  function hasOpenOrdersPanelEvidence(node, {
    findHideOtherSymbolCheckbox,
    findCurrentSymbolCancelAllButton
  }) {
    if (findCurrentSymbolCancelAllButton(node)) return true;
    return Boolean(findHideOtherSymbolCheckbox(node) && hasOpenOrdersPanelText(node));
  }
  function isOpenOrdersBasicSubTabText(text) {
    return startsWithBinancePageText(text, BINANCE_PAGE_TEXT.accountOrders.basicSubTab);
  }
  function isOpenOrdersConditionalSubTabText(text) {
    return startsWithBinancePageText(text, BINANCE_PAGE_TEXT.accountOrders.conditionalSubTab);
  }
  function isOpenOrdersAllSubTabText(text) {
    return startsWithBinancePageText(text, BINANCE_PAGE_TEXT.accountOrders.allSubTab);
  }
  function isKnownOpenOrdersSubTabText(text) {
    return isOpenOrdersBasicSubTabText(text) || isOpenOrdersConditionalSubTabText(text) || isOpenOrdersAllSubTabText(text);
  }
  function isAccountPositionTabText(text) {
    return matchesBinancePageText(text, BINANCE_PAGE_TEXT.accountOrders.positionTab) || parseBinanceTabCount(text, BINANCE_PAGE_TEXT.accountOrders.positionTab) !== null;
  }
  function parseAccountPositionTabCount(text) {
    return parseBinanceTabCount(text, BINANCE_PAGE_TEXT.accountOrders.positionTab);
  }
  function findOpenOrdersBasicSubTab(root, { isVisibleElement }) {
    return Array.from(root.querySelectorAll('[role="tab"]')).find((tab) => isVisibleElement(tab) && isOpenOrdersBasicSubTabText(getNormalizedText(tab))) || null;
  }
  function findOpenOrdersConditionalSubTab(root, { isVisibleElement }) {
    return Array.from(root.querySelectorAll('[role="tab"]')).find((tab) => isVisibleElement(tab) && isOpenOrdersConditionalSubTabText(getNormalizedText(tab))) || null;
  }
  function findSelectedOpenOrdersSubTab(root, { isVisibleElement }) {
    return Array.from(root.querySelectorAll('[role="tab"][aria-selected="true"]')).find((tab) => isVisibleElement(tab) && isKnownOpenOrdersSubTabText(getNormalizedText(tab))) || null;
  }
  function getOpenOrdersSubTabIdentity(tab) {
    if (!isKnownOpenOrdersSubTabText(getNormalizedText(tab))) return null;
    return getTabIdentity(tab);
  }
  function findOpenOrdersSubTabByIdentity(root, identity, { isVisibleElement }) {
    if (!root || !identity) return null;
    const tabs = Array.from(root.querySelectorAll('[role="tab"]')).filter((tab) => isVisibleElement(tab) && getOpenOrdersSubTabIdentity(tab) === identity);
    return tabs.length === 1 ? tabs[0] : null;
  }
  function isAccountOrdersTab(tab, { isVisibleElement }) {
    let node = tab.parentElement;
    let depth = 0;
    while (node && node !== tab.ownerDocument.body && depth < 5) {
      if (hasAccountOrdersTabs(node, isVisibleElement) && !containsNestedAccountOrdersGroupOutsideTab(node, tab, isVisibleElement)) {
        return true;
      }
      node = node.parentElement;
      depth += 1;
    }
    return false;
  }
  function getAccountOrdersTabGroup(tab, { isVisibleElement }) {
    let node = tab?.parentElement;
    let depth = 0;
    while (node && node !== tab.ownerDocument.body && depth < 5) {
      if (hasAccountOrdersTabs(node, isVisibleElement) && !containsNestedAccountOrdersGroupOutsideTab(node, tab, isVisibleElement)) {
        return node;
      }
      node = node.parentElement;
      depth += 1;
    }
    return null;
  }
  function findOpenOrdersTab(root, { isVisibleElement }) {
    const tabs = findAccountTabCandidates(root, isVisibleElement).filter((tab) => isOpenOrdersTabText(getNormalizedText(tab)));
    const accountTabs = tabs.filter((tab) => isAccountOrdersTab(tab, { isVisibleElement }));
    return accountTabs.length === 1 ? accountTabs[0] : null;
  }
  function getAccountOrdersObservationRoots(root, { isVisibleElement }) {
    const tab = findOpenOrdersTab(root, { isVisibleElement });
    const tabGroup = getAccountOrdersTabGroup(tab, { isVisibleElement });
    if (!tabGroup) return null;
    if (tab.matches(FLEX_LAYOUT_TAB_BUTTON_SELECTOR)) {
      const tabBar = tab.closest(FLEX_LAYOUT_TAB_BAR_SELECTOR);
      if (!tabBar) return null;
      const panel = findLinkedTabPanel(tab, isVisibleElement);
      return panel ? [tabBar, panel] : [tabBar];
    }
    return [tabGroup.closest(".react-grid-item") || tabGroup.parentElement];
  }
  function getAccountOrdersTabIdentity(tab) {
    return tab ? getTabIdentity(tab) : null;
  }
  function findAccountOrdersTabByIdentity(root, identity, { isVisibleElement }) {
    if (!identity) return null;
    const openOrdersTab = findOpenOrdersTab(root, { isVisibleElement });
    if (!openOrdersTab) return null;
    const tabGroup = getAccountOrdersTabGroup(openOrdersTab, { isVisibleElement });
    if (!tabGroup) return null;
    const tabs = findAccountTabCandidates(tabGroup, isVisibleElement).filter((tab) => getAccountOrdersTabIdentity(tab) === identity);
    return tabs.length === 1 ? tabs[0] : null;
  }
  function findAccountPositionTab(root, { isVisibleElement }) {
    const accountGroups = /* @__PURE__ */ new Set();
    for (const tab of findAccountTabCandidates(root, isVisibleElement)) {
      if (!isOpenOrdersTabText(getNormalizedText(tab))) continue;
      const group2 = getAccountOrdersTabGroup(tab, { isVisibleElement });
      if (group2) accountGroups.add(group2);
    }
    if (accountGroups.size !== 1) return null;
    const [group] = accountGroups;
    const positionTabs = findAccountTabCandidates(group, isVisibleElement).filter((tab) => isAccountPositionTabText(getNormalizedText(tab)));
    return positionTabs.length === 1 ? positionTabs[0] : null;
  }
  function findSelectedAccountOrdersTab(root, { isVisibleElement }) {
    const openOrdersTab = findOpenOrdersTab(root, { isVisibleElement });
    if (!openOrdersTab) return null;
    const tabGroup = getAccountOrdersTabGroup(openOrdersTab, { isVisibleElement });
    if (!tabGroup) return null;
    return findAccountTabCandidates(tabGroup, isVisibleElement, '[role="tab"][aria-selected="true"]')[0] || null;
  }
  function describeMissingOpenOrdersScope(root, { isVisibleElement }) {
    const tab = findOpenOrdersTab(root, { isVisibleElement });
    if (!tab) return { reason: "tab_not_found", selectedTab: null };
    if (tab.getAttribute("aria-selected") === "true") return { reason: "panel_not_found", selectedTab: null };
    const group = getAccountOrdersTabGroup(tab, { isVisibleElement });
    const selected = group ? findAccountTabCandidates(group, isVisibleElement).filter((candidate) => candidate.getAttribute("aria-selected") === "true") : [];
    return { reason: "tab_not_selected", selectedTab: selected.length === 1 ? getNormalizedText(selected[0]) : null };
  }
  function getActiveOpenOrdersScope(root, {
    isVisibleElement,
    findHideOtherSymbolCheckbox,
    findCurrentSymbolCancelAllButton
  }) {
    const tab = findOpenOrdersTab(root, { isVisibleElement });
    if (!tab || tab.getAttribute("aria-selected") !== "true") return null;
    const gridScopes = Array.from(root.querySelectorAll('[id="OPEN_ORDERS"]')).filter((scope) => isVisibleElement(scope) && hasOpenOrdersPanelEvidence(scope, {
      findHideOtherSymbolCheckbox,
      findCurrentSymbolCancelAllButton
    }));
    const flexPanel = findFlexLayoutOpenOrdersPanel(tab, isVisibleElement);
    if (gridScopes.length === 1 && !flexPanel) return gridScopes[0];
    if (gridScopes.length === 0 && flexPanel) return flexPanel;
    return null;
  }

  // src/binance-orderbook-trade/dom/orderbook-precision.js
  var OrderbookPrecisionDomError = class extends Error {
    constructor(message, { structural = true } = {}) {
      super(message);
      this.name = "OrderbookPrecisionDomError";
      this.structural = structural;
    }
  };
  function findPrecisionSelect(triggerElement) {
    if (!triggerElement?.isConnected) return null;
    const root = triggerElement.closest(".orderbook-tickSize");
    if (!root?.closest("#futuresOrderbook")) return null;
    const select = triggerElement.closest(".bn-select");
    if (!select || select.closest(".orderbook-tickSize") !== root || select.querySelector(".bn-select-trigger .tick-content") !== triggerElement) {
      throw new OrderbookPrecisionDomError("Native precision trigger structure has changed");
    }
    return { root, select };
  }
  function readDropdownListboxId(fiber, root) {
    const ids = [];
    let owner = fiber;
    while (owner && owner.stateNode !== root) {
      const overlay = owner.memoizedProps?.overlay;
      if (overlay !== void 0) {
        const id = overlay?.props?.id;
        if (typeof id !== "string" || !id.startsWith("bn-select-")) {
          throw new OrderbookPrecisionDomError("Native precision listbox identity is invalid");
        }
        ids.push(id);
      }
      owner = owner.return;
    }
    if (!owner || ids.length !== 1) {
      throw new OrderbookPrecisionDomError("Native precision listbox ownership is missing or ambiguous");
    }
    return ids[0];
  }
  function getPrecisionListboxId(select, root) {
    const keys = Object.getOwnPropertyNames(select).filter((key) => key.startsWith("__reactFiber$"));
    if (keys.length !== 1) {
      throw new OrderbookPrecisionDomError("Native precision React ownership is unavailable");
    }
    const fiber = select[keys[0]];
    const id = readDropdownListboxId(fiber, root);
    if (fiber.alternate && readDropdownListboxId(fiber.alternate, root) !== id) {
      throw new OrderbookPrecisionDomError("Native precision listbox identity changed between renders", { structural: false });
    }
    return id;
  }
  function isNativeOrderbookPrecisionMenuOpen(triggerElement) {
    const target = findPrecisionSelect(triggerElement);
    return target !== null && target.select.classList.contains("active");
  }
  function findNativeOrderbookPrecisionOverlay(triggerElement, isVisibleElement) {
    const target = findPrecisionSelect(triggerElement);
    if (!target || !target.select.classList.contains("active")) return null;
    const { root, select } = target;
    const listbox = root.ownerDocument.getElementById(getPrecisionListboxId(select, root));
    if (!listbox) return null;
    const overlay = listbox.parentElement;
    const bubble = overlay?.closest(".bn-select-bubble");
    if (!listbox.matches('.bn-select-overlay-options[role="listbox"]') || !overlay?.matches(".bn-select-overlay") || !bubble) {
      throw new OrderbookPrecisionDomError("Native precision listbox structure has changed");
    }
    if (!bubble.classList.contains("active") || !isVisibleElement(bubble) || !isVisibleElement(overlay) || !isVisibleElement(listbox)) return null;
    return overlay;
  }

  // src/binance-orderbook-trade/dom/trade-form.js
  var AVAILABLE_BALANCE_PATTERN = new RegExp(`^([\\d,]+(?:\\.\\d+)?)\\s+([${BINANCE_SYMBOL_CHARACTERS}]+)$`, "u");
  function buttonTextMatches(button, labels) {
    return includesBinancePageText(button?.textContent, labels);
  }
  function isOwnPanelButton(button, panelId) {
    return !!button?.closest?.(`#${panelId}`);
  }
  var CLOSE_QUANTITY_SELECTOR = '[data-testid="max-sell-amount"], [data-testid="max-buy-amount"]';
  var TRADE_MODE_TAB_SELECTOR = [
    '#position-direction [role="tab"][aria-selected="true"]',
    '.bn-tabs__buySell [role="tab"][aria-selected="true"]',
    '[role="tab"].bn-tab__buySell[aria-selected="true"]'
  ].join(",");
  var TRADE_QTY_INPUT_SELECTOR = [
    'input[id^="unitAmount-"]',
    'input[aria-label="数量"]',
    'input[placeholder="数量"]'
  ].join(",");
  var TRADE_PRICE_INPUT_SELECTOR = [
    'input[id^="limitPrice-"]',
    'input[aria-label="委托价格"]',
    'input[placeholder="委托价格"]'
  ].join(",");
  var TRADE_TRIGGER_PRICE_INPUT_SELECTOR = 'input[id^="triggerPrice-"]';
  var TRADE_MARKET_PRICE_INPUT_SELECTOR = 'input[id^="marketPrice-"]';
  var TRADE_LIMIT_PRICE_ID_SELECTOR = 'input[id^="limitPrice-"]';
  function parseTradeModeLabel(value) {
    if (matchesBinancePageText(value, BINANCE_PAGE_TEXT.tradeMode.OPEN)) return "OPEN";
    if (matchesBinancePageText(value, BINANCE_PAGE_TEXT.tradeMode.CLOSE)) return "CLOSE";
    return null;
  }
  function readTradeAvailableBalance(root, { panelId, isVisibleElement }) {
    if (!root?.querySelectorAll || typeof isVisibleElement !== "function") return null;
    const candidates = Array.from(root.querySelectorAll("span")).filter((label) => !label.closest(`#${panelId}`) && isVisibleElement(label) && matchesBinancePageText(label.textContent, BINANCE_PAGE_TEXT.availableBalance)).map((label) => {
      const valueNodes = Array.from(label.parentElement?.children || []).filter((node) => node !== label && isVisibleElement(node));
      if (valueNodes.length !== 1) return null;
      const match = AVAILABLE_BALANCE_PATTERN.exec(
        String(valueNodes[0].textContent || "").replace(/\s+/g, " ").trim()
      );
      return match ? { amount: match[1].replace(/,/g, ""), asset: match[2] } : null;
    }).filter(Boolean);
    return candidates.length === 1 ? candidates[0] : null;
  }
  function isCloseQuantityNode(node) {
    const element = node?.nodeType === 1 ? node : node?.parentElement;
    if (!element) return false;
    return element.matches?.(CLOSE_QUANTITY_SELECTOR) || !!element.closest?.(CLOSE_QUANTITY_SELECTOR) || !!element.querySelector?.(CLOSE_QUANTITY_SELECTOR);
  }
  function isPanelMutation(mutation, panelId) {
    const { target } = mutation;
    const element = target.nodeType === 1 ? target : target.parentElement;
    if (element?.closest(`#${panelId}`)) return true;
    if (mutation.type !== "childList") return false;
    const nodes = [...mutation.addedNodes, ...mutation.removedNodes];
    return nodes.length > 0 && nodes.every((node) => node.nodeType === 1 && node.id === panelId);
  }
  function mutationTouchesCloseQuantity(mutation) {
    if (!mutation) return false;
    if (mutation.type === "characterData") return isCloseQuantityNode(mutation.target);
    if (mutation.type !== "childList") return false;
    if (isCloseQuantityNode(mutation.target)) return true;
    return Array.from(mutation.addedNodes || []).some(isCloseQuantityNode);
  }
  function findTradeFormRoot(activeTab, qtyInput) {
    if (!activeTab?.isConnected || !qtyInput?.isConnected) return null;
    if (activeTab.ownerDocument !== qtyInput.ownerDocument) return null;
    const ownerDocument = activeTab.ownerDocument;
    let candidate = qtyInput.parentElement;
    while (candidate && candidate !== ownerDocument.body && candidate !== ownerDocument.documentElement) {
      if (candidate.contains(activeTab)) return candidate;
      candidate = candidate.parentElement;
    }
    return null;
  }
  function findActiveTradeInputs(ownerDocument, {
    panelId,
    isVisibleElement,
    requirePrice = true,
    priceField = "limit"
  }) {
    if (!ownerDocument?.querySelectorAll || typeof isVisibleElement !== "function") return null;
    if (!["limit", "trigger", "none"].includes(priceField)) throw new Error(`Unknown trade price field: ${priceField}`);
    const visibleInputs = (root, selector) => Array.from(root.querySelectorAll(selector)).filter((input) => !input.closest(`#${panelId}`) && isVisibleElement(input));
    const activeTabs = Array.from(ownerDocument.querySelectorAll(TRADE_MODE_TAB_SELECTOR)).filter((tab) => !tab.closest(`#${panelId}`) && isVisibleElement(tab));
    const qtyInputs = Array.from(ownerDocument.querySelectorAll(TRADE_QTY_INPUT_SELECTOR)).filter((input) => !input.closest(`#${panelId}`) && isVisibleElement(input));
    const matches = [];
    for (const activeTab of activeTabs) {
      for (const qtyInput of qtyInputs) {
        const root = findTradeFormRoot(activeTab, qtyInput);
        if (!root) continue;
        if (priceField === "none") {
          matches.push({ root, activeTab, priceInput: null, qtyInput });
          continue;
        }
        if (priceField === "trigger") {
          const triggerInputs = visibleInputs(root, TRADE_TRIGGER_PRICE_INPUT_SELECTOR);
          const marketPriceInputs = visibleInputs(root, TRADE_MARKET_PRICE_INPUT_SELECTOR);
          if (triggerInputs.length !== 1 || visibleInputs(root, TRADE_LIMIT_PRICE_ID_SELECTOR).length !== 0 || marketPriceInputs.length !== 1 || !marketPriceInputs[0].disabled) continue;
          matches.push({ root, activeTab, priceInput: triggerInputs[0], qtyInput });
          continue;
        }
        const priceInputs = visibleInputs(root, TRADE_PRICE_INPUT_SELECTOR);
        if (priceInputs.length > 1 || requirePrice && priceInputs.length !== 1) continue;
        matches.push({ root, activeTab, priceInput: priceInputs[0] || null, qtyInput });
      }
    }
    return matches.length === 1 ? matches[0] : null;
  }
  function createTradeInputResolver(ownerDocument, {
    initialRoot = null,
    panelId,
    isVisibleElement
  }) {
    if (!ownerDocument?.querySelectorAll || typeof isVisibleElement !== "function") {
      throw new Error("交易表单解析依赖异常");
    }
    let cachedRoot = initialRoot;
    const resolveInputs = (options = null) => {
      const requirePrice = options?.requirePrice !== false;
      const priceField = options?.priceField ?? "limit";
      if (cachedRoot?.isConnected) {
        const cachedInputs = findActiveTradeInputs(cachedRoot, {
          panelId,
          isVisibleElement,
          requirePrice,
          priceField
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
        priceField
      });
      if (discoveredInputs) cachedRoot = discoveredInputs.root;
      return discoveredInputs;
    };
    return resolveInputs;
  }
  function createBoundedInputWriter({ writeValue, maxWriteAttempts }) {
    if (typeof writeValue !== "function") {
      throw new Error("输入框写入依赖异常");
    }
    if (!Number.isInteger(maxWriteAttempts) || maxWriteAttempts < 1) {
      throw new Error("输入框写入次数必须为正整数");
    }
    const attemptsByInput = /* @__PURE__ */ new WeakMap();
    return (input, value) => {
      const attempts = attemptsByInput.get(input) || 0;
      if (attempts >= maxWriteAttempts) return false;
      attemptsByInput.set(input, attempts + 1);
      writeValue(input, value);
      return true;
    };
  }
  function isScriptOwnedTradeInputRecoveryState({
    preWriteValue,
    rollbackValue,
    submittedValue,
    previousSubmittedValue,
    compareValues
  }) {
    if (typeof compareValues !== "function") {
      throw new Error("输入框恢复校验依赖异常");
    }
    const isScriptOwnedOrEmpty = (value) => value === null || previousSubmittedValue != null && compareValues(previousSubmittedValue, value) === 0;
    return isScriptOwnedOrEmpty(preWriteValue) && isScriptOwnedOrEmpty(rollbackValue) && isScriptOwnedOrEmpty(submittedValue);
  }
  function createTradeInputStateReader({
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
    isRecoveryWriteAllowed = ({ rollbackValue, submittedValue }) => rollbackValue === submittedValue,
    readNowMs = Date.now
  }) {
    if (typeof resolveInputs !== "function" || typeof normalizeValue !== "function" || typeof compareValues !== "function" || typeof writeValue !== "function" || typeof isRecoveryWriteAllowed !== "function" || typeof readNowMs !== "function") {
      throw new Error("交易输入框同步依赖异常");
    }
    if (!Number.isInteger(requiredStableMismatchFrames) || requiredStableMismatchFrames < 1) {
      throw new Error("输入框回退稳定帧数必须为正整数");
    }
    if (!Number.isInteger(requiredStableMatchFrames) || requiredStableMatchFrames < 1) {
      throw new Error("输入框写入稳定帧数必须为正整数");
    }
    if (!Number.isFinite(requiredStableMismatchMs) || requiredStableMismatchMs < 0) {
      throw new Error("输入框回退稳定时间不能为负数");
    }
    if (!Number.isFinite(requiredStableMatchMs) || requiredStableMatchMs < 0) {
      throw new Error("输入框写入稳定时间不能为负数");
    }
    if (!Number.isInteger(maxWriteAttempts) || maxWriteAttempts < 1) {
      throw new Error("输入框写入次数必须为正整数");
    }
    if (typeof recoverProvisionalMatchRollback !== "boolean") {
      throw new Error("输入框临时恢复标记必须为布尔值");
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
      const hasStableDuration = (startedAt, requiredMs, nowMs) => requiredMs === 0 || startedAt != null && nowMs - startedAt >= requiredMs;
      const observeRollbackStability = (submittedValue) => {
        const nowMs = readNowMs();
        if (stableRollbackFrames === 0 || stableRollbackValue !== submittedValue) {
          stableRollbackFrames = 1;
          stableRollbackStartedAt = nowMs;
          stableRollbackValue = submittedValue;
        } else {
          stableRollbackFrames += 1;
        }
        return stableRollbackFrames >= requiredStableMismatchFrames && hasStableDuration(stableRollbackStartedAt, requiredStableMismatchMs, nowMs);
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
        recoveryEligible = writeCount < maxWriteAttempts && (rejected || recoverProvisionalMatchRollback);
        rollbackValue = rejected ? postWriteValue : submittedValue;
        stableRollbackFrames = 0;
        stableMatchFrames = 0;
      };
      return ({
        currentRoot,
        currentInput,
        expectedValue,
        submittedValue,
        matchesExpected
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
          return stableMatchFrames >= requiredStableMatchFrames && hasStableDuration(stableMatchStartedAt, requiredStableMatchMs, nowMs);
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
          writeCount
        })) {
          clearRecovery();
          return false;
        }
        if (!observeRollbackStability(submittedValue)) return false;
        writeExpectedValue(currentInput, expectedValue, submittedValue);
        return false;
      };
    };
    const syncQty = createSyncSlot("qty");
    const syncPrice = createSyncSlot("price");
    return () => {
      const inputs = resolveInputs();
      if (!inputs?.qtyInput || includePrice && !inputs.priceInput) return null;
      const submittedQty = normalizeValue(inputs.qtyInput.value);
      const qtyMatches = compareValues(expectedQty, submittedQty) === 0;
      const qtyStable = syncQty({
        currentRoot: inputs.root,
        currentInput: inputs.qtyInput,
        expectedValue: expectedQty,
        submittedValue: submittedQty,
        matchesExpected: qtyMatches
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
        matchesExpected: priceMatches
      });
      if (!priceMatches || !priceStable) return null;
      return { ...inputs, submittedPrice, submittedQty };
    };
  }
  function findTradePanelInsertionPoint(root) {
    const modeTabs = root?.querySelector?.("#position-direction");
    if (!modeTabs) return null;
    const modeAndOrderTypeColumn = modeTabs.parentElement;
    const modeAndOrderTypeRow = modeAndOrderTypeColumn?.parentElement;
    const tradeHeader = modeAndOrderTypeRow?.parentElement;
    const ownerDocument = modeTabs.ownerDocument;
    const tradeModes = new Set(
      Array.from(modeTabs.querySelectorAll('[role="tab"]')).map((tab) => parseTradeModeLabel(tab.textContent)).filter(Boolean)
    );
    if (!modeAndOrderTypeColumn || !modeAndOrderTypeRow || !tradeHeader || modeAndOrderTypeRow === ownerDocument?.body || tradeHeader === ownerDocument?.documentElement || modeAndOrderTypeRow.firstElementChild !== modeAndOrderTypeColumn || modeAndOrderTypeRow.children.length !== 1 || tradeHeader.firstElementChild === modeAndOrderTypeRow || !tradeModes.has("OPEN") || !tradeModes.has("CLOSE")) {
      return null;
    }
    return {
      parent: tradeHeader,
      before: modeAndOrderTypeRow
    };
  }
  var TRADE_HEADER_ATTR = "data-jh-trade-header";
  function placeTradePanel(panel, insertionPoint) {
    const { parent, before } = insertionPoint || {};
    if (!panel || !parent || !before || before.parentElement !== parent) return false;
    if (panel.parentElement !== parent || panel.nextElementSibling !== before) {
      parent.insertBefore(panel, before);
    }
    if (!parent.hasAttribute(TRADE_HEADER_ATTR)) parent.setAttribute(TRADE_HEADER_ATTR, "");
    return true;
  }
  var FLEX_LAYOUT_SELECTOR = ".flexlayout__layout";
  var ORDER_FORM_AREA_SELECTOR = '[style*="grid-area: orderform"]';
  function findFlexLayoutOrderFormBox(document2) {
    if (!document2.querySelector(FLEX_LAYOUT_SELECTOR)) return { layout: "grid" };
    const areas = document2.querySelectorAll(ORDER_FORM_AREA_SELECTOR);
    const box = areas.length === 1 ? areas[0].parentElement : null;
    if (!box || box === document2.body || document2.defaultView.getComputedStyle(box).display === "grid") {
      return { layout: "flex", box: null };
    }
    return { layout: "flex", box };
  }
  function waitForTradeFormMutationState(observationRoot, readState, timeoutMs) {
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
        attributeFilter: ["aria-selected", "class"]
      });
      check();
    });
  }
  function waitForStableTradeControl(observationRoot, readCandidate, isSameCandidate, timeoutMs, requiredStableFrames, abortSignal, missingSchedulerMessage, foregroundObservation = null) {
    const document2 = observationRoot?.ownerDocument || observationRoot;
    const view = document2?.defaultView;
    if (!view || typeof view.requestAnimationFrame !== "function" || typeof view.cancelAnimationFrame !== "function") {
      throw new Error(missingSchedulerMessage);
    }
    if (!Number.isInteger(requiredStableFrames) || requiredStableFrames < 1) {
      throw new Error("稳定帧数必须为正整数");
    }
    if (foregroundObservation && (!Number.isFinite(foregroundObservation.observationGapMs) || foregroundObservation.observationGapMs <= 0 || !Number.isFinite(foregroundObservation.supplementalTimeoutMs) || foregroundObservation.supplementalTimeoutMs <= 0)) {
      throw new Error("Invalid foreground observation window");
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
        document2.removeEventListener("visibilitychange", onVisibilityChange);
        abortSignal?.removeEventListener("abort", onAbort);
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
        if (supplementalDeadlineAt !== null || document2.hidden) {
          observationTimer = view.setTimeout(check, 100);
        } else {
          frameHandle = view.requestAnimationFrame(check);
        }
      };
      const check = () => {
        frameHandle = 0;
        observationTimer = 0;
        if (cannotObserve()) return;
        if (foregroundObservation && supplementalDeadlineAt === null && !document2.hidden) {
          observeForegroundGap();
          if (view.performance.now() >= foregroundDeadlineAt) {
            onForegroundDeadline();
            return;
          }
        }
        const candidate = readCandidate();
        if (cannotObserve()) return;
        if (foregroundObservation && supplementalDeadlineAt === null && !document2.hidden && view.performance.now() >= foregroundDeadlineAt) {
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
        if (document2.hidden && supplementalDeadlineAt === null) {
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
        supplementalDeadlineAt = foregroundDeadlineAt + foregroundObservation.supplementalTimeoutMs;
        if (cannotObserve()) return;
        if (frameHandle) view.cancelAnimationFrame(frameHandle);
        frameHandle = 0;
        view.clearTimeout(deadlineTimer);
        deadlineTimer = view.setTimeout(() => finish(null), supplementalDeadlineAt - view.performance.now());
        scheduleObservation();
      };
      const onVisibilityChange = () => {
        if (supplementalDeadlineAt !== null || cannotObserve()) return;
        if (frameHandle) view.cancelAnimationFrame(frameHandle);
        view.clearTimeout(observationTimer);
        view.clearTimeout(deadlineTimer);
        frameHandle = 0;
        observationTimer = 0;
        if (!document2.hidden) {
          lastForegroundObservationAt = view.performance.now();
          foregroundDeadlineAt = lastForegroundObservationAt + timeoutMs;
          observationStarved = false;
          deadlineTimer = view.setTimeout(onForegroundDeadline, timeoutMs);
        }
        scheduleObservation();
      };
      document2.addEventListener("visibilitychange", onVisibilityChange);
      abortSignal?.addEventListener("abort", onAbort, { once: true });
      if (abortSignal?.aborted) {
        onAbort();
        return;
      }
      if (!document2.hidden) deadlineTimer = view.setTimeout(onForegroundDeadline, timeoutMs);
      scheduleObservation();
    });
  }
  function waitForTradeFormFrameState(observationRoot, readState, timeoutMs, requiredStableFrames = 2, abortSignal = null, foregroundObservation = null) {
    return waitForStableTradeControl(
      observationRoot,
      readState,
      () => true,
      timeoutMs,
      requiredStableFrames,
      abortSignal,
      "交易表单帧调度器不可用",
      foregroundObservation
    );
  }
  function waitForTradeActionButtonFrameState(observationRoot, findButton, isVisibleElement, timeoutMs, requiredStableFrames = 2, abortSignal = null) {
    if (typeof findButton !== "function" || typeof isVisibleElement !== "function") {
      throw new Error("下单按钮定位器不可用");
    }
    return waitForStableTradeControl(
      observationRoot,
      () => {
        const button = findButton();
        const actionable = Boolean(
          button && button.isConnected && isVisibleElement(button) && !button.disabled && button.getAttribute("aria-disabled") !== "true"
        );
        return actionable ? button : null;
      },
      (button, previousButton) => button === previousButton,
      timeoutMs,
      requiredStableFrames,
      abortSignal,
      "下单按钮帧调度器不可用"
    );
  }
  function isTradeModeTab(node, { panelId }) {
    if (!node?.matches?.('[role="tab"]')) return false;
    if (node.closest(`#${panelId}`)) return false;
    if (!node.matches('#position-direction [role="tab"], .bn-tabs__buySell [role="tab"], [role="tab"].bn-tab__buySell')) {
      return false;
    }
    return parseTradeModeLabel(node.textContent) !== null;
  }
  function isTradeActionButton(node, { panelId }) {
    if (!node?.matches) return false;
    const button = node.matches("button") ? node : node.closest("button");
    if (!button || isOwnPanelButton(button, panelId)) return false;
    return Object.values(BINANCE_PAGE_TEXT.tradeAction).some((labels) => buttonTextMatches(button, labels));
  }
  function collectTradeButtonsFromScopes(scopes, mode, {
    panelId,
    isVisibleElement
  }) {
    const modeLabels = mode === "OPEN" ? [BINANCE_PAGE_TEXT.tradeAction.OPEN_LONG, BINANCE_PAGE_TEXT.tradeAction.OPEN_SHORT] : [BINANCE_PAGE_TEXT.tradeAction.CLOSE_LONG, BINANCE_PAGE_TEXT.tradeAction.CLOSE_SHORT];
    const buttons = [];
    const seen = /* @__PURE__ */ new Set();
    const collectFrom = (scope) => {
      if (!scope) return;
      for (const candidate of scope.querySelectorAll("button")) {
        if (seen.has(candidate) || isOwnPanelButton(candidate, panelId) || !isVisibleElement(candidate)) continue;
        seen.add(candidate);
        if (modeLabels.some((labels) => buttonTextMatches(candidate, labels))) buttons.push(candidate);
      }
    };
    for (const scope of scopes) collectFrom(scope);
    return buttons;
  }
  function parseLeverageButtonText(text) {
    const match = String(text || "").trim().match(/^(\d{1,3})\s*[xX]$/);
    if (!match) return null;
    const leverage = Number(match[1]);
    return leverage >= 1 && leverage <= 125 ? leverage : null;
  }
  function findCurrentLeverageButtonFromScopes(scopes, {
    panelId,
    isVisibleElement
  }) {
    const buttons = [];
    const seen = /* @__PURE__ */ new Set();
    for (const scope of scopes) {
      if (!scope) continue;
      for (const button of scope.querySelectorAll("button")) {
        if (seen.has(button) || isOwnPanelButton(button, panelId) || !isVisibleElement(button)) {
          continue;
        }
        seen.add(button);
        if (parseLeverageButtonText(button.textContent) != null) buttons.push(button);
      }
    }
    return buttons.length === 1 ? buttons[0] : null;
  }

  // src/shared/binance-theme.js
  var BINANCE_THEME = Object.freeze({
    surface: "var(--color-BasicBg)",
    raised: "var(--color-Vessel)",
    text: "var(--color-PrimaryText)",
    textMuted: "var(--color-SecondaryText)",
    textSubtle: "var(--color-TertiaryText)",
    line: "var(--color-Line)",
    controlLine: "var(--color-InputLine)",
    control: "var(--color-SecondaryBtn)",
    rowHighlight: "var(--color-WidgetSecondaryBg)",
    disabledSurface: "var(--color-Input)",
    disabledText: "var(--color-DisableText)",
    buy: "var(--color-Buy)",
    sell: "var(--color-Sell)",
    yellow: "var(--color-PrimaryYellow)",
    link: "var(--color-TextLink)",
    /** Primary yellow is too light for text on white; mixing toward the theme text keeps it readable in both themes. */
    warningText: "color-mix(in srgb, var(--color-PrimaryYellow) 70%, var(--color-PrimaryText))",
    warningSurface: "color-mix(in srgb, var(--color-PrimaryYellow) 15%, var(--color-BasicBg))",
    /** Binance's modal mask, also the base for panel shadows. */
    mask: "var(--color-Mask)",
    shadow: "color-mix(in srgb, var(--color-Mask) 25%, transparent)",
    /** Panels floating over the chart keep a slight translucency against either theme's chart. */
    overlaySurface: "color-mix(in srgb, var(--color-BasicBg) 95%, transparent)"
  });
  function readBinanceThemeColor(element, token) {
    const value = element.ownerDocument.defaultView.getComputedStyle(element).getPropertyValue(token).trim();
    if (value === "") throw new Error(`Binance theme token ${token} is not defined`);
    return value;
  }

  // src/binance-orderbook-trade/dom/order-type-tabs.js
  var ORDER_TYPE_MENU_OPTION = Object.freeze({
    postOnly: "postOnly",
    conditional: "conditional"
  });
  var ORDER_TYPE_TABS_ATTR = "data-jh-order-type-tabs";
  var ORDER_TYPE_SLOT_ATTR = "data-jh-order-type-slot";
  var ORDER_TYPE_SLOT_LABEL_ATTR = "data-jh-order-type-label";
  var ORDER_TYPE_MENU_ATTR = "data-jh-order-type-menu";
  var ORDER_TYPE_CONDITIONAL_BUTTON_ATTR = "data-jh-order-type-conditional";
  var LIMIT_TAB_KEY = "LIMIT";
  var CONDITIONAL_TAB_KEY = "CONDITIONAL";
  var POST_ONLY_TAB_KEY = "POST_ONLY";
  var NATIVE_TAB_CLASSES = ["bn-tab", "bn-tab__default", "data-font-3"];
  function buildOrderTypeTabsCss() {
    const conditionalSlot = `[${ORDER_TYPE_SLOT_ATTR}="${CONDITIONAL_TAB_KEY}"]`;
    const shortLabelSlots = [CONDITIONAL_TAB_KEY, POST_ONLY_TAB_KEY].map((key) => `[${ORDER_TYPE_SLOT_ATTR}="${key}"]`);
    return `
    [${ORDER_TYPE_TABS_ATTR}] > .bn-tab__default::after {
      width: 24px;
      background-image: none;
      background-color: ${BINANCE_THEME.yellow};
    }
    ${conditionalSlot} .bn-select-field {
      color: var(--color-SecondaryText) !important;
    }
    ${conditionalSlot}::after {
      opacity: 0 !important;
    }
    ${shortLabelSlots.map((slot) => `${slot} .bn-select-field-input > [data-testid]`).join(",\n    ")} {
      display: none !important;
    }
    ${shortLabelSlots.map((slot) => `${slot} .bn-select-field-input::before`).join(",\n    ")} {
      content: attr(${ORDER_TYPE_SLOT_LABEL_ATTR});
      padding-right: 4px;
      white-space: nowrap;
    }
    [${ORDER_TYPE_MENU_ATTR}] > [role="option"][data-testid="${ORDER_TYPE_MENU_OPTION.conditional}"] {
      display: none !important;
    }
  `;
  }
  function tabKey(tab) {
    return String(tab?.getAttribute("data-tab-key") || "").toUpperCase();
  }
  function findOrderTypeTabList(marketTab) {
    const list = marketTab?.parentElement;
    return list?.getAttribute("role") === "tablist" ? list : null;
  }
  function nativeTabs(tabList) {
    return Array.from(tabList.children).filter((tab) => tab.getAttribute("role") === "tab" && tab.hasAttribute("data-tab-key"));
  }
  function findOrderTypeTab(tabList, key) {
    const tabs = nativeTabs(tabList).filter((tab) => tabKey(tab) === key);
    return tabs.length === 1 ? tabs[0] : null;
  }
  function orderTypeSlotHoldsConditional(slot) {
    return tabKey(slot) === CONDITIONAL_TAB_KEY;
  }
  function findOrderTypeMenuSlot(tabList) {
    const slots = nativeTabs(tabList).filter((tab) => tab.querySelector('[role="combobox"][aria-haspopup="listbox"]'));
    return slots.length === 1 ? slots[0] : null;
  }
  function readSelectedOrderTypeKey(tabList) {
    const selected = nativeTabs(tabList).filter((tab) => tab.getAttribute("aria-selected") === "true");
    return selected.length === 1 ? tabKey(selected[0]) : null;
  }
  function findOrderTypeMenu(slot) {
    const id = slot.querySelector('[role="combobox"]')?.getAttribute("aria-controls");
    if (!id) return null;
    const menu = slot.ownerDocument.getElementById(id);
    return menu?.getAttribute("role") === "listbox" ? menu : null;
  }
  function findOrderTypeMenuOption(menu, testId) {
    return Array.from(menu.children).find((option) => option.getAttribute("role") === "option" && option.getAttribute("data-testid") === testId) || null;
  }
  function hoverOrderTypeMenuSlot(slot, entering) {
    const trigger = slot.querySelector(".bn-select-trigger");
    if (!trigger) return false;
    const doc = slot.ownerDocument;
    const view = doc.defaultView;
    const PointerCtor = view.PointerEvent || view.MouseEvent;
    const events = entering ? [["pointerover", PointerCtor], ["mouseover", view.MouseEvent]] : [["pointerout", PointerCtor], ["mouseout", view.MouseEvent]];
    for (const [type, EventCtor] of events) {
      trigger.dispatchEvent(new EventCtor(type, {
        bubbles: true,
        cancelable: true,
        view,
        relatedTarget: entering ? null : doc.body
      }));
    }
    return true;
  }
  function syncOrderTypeTabs(tabList, { conditionalLabel, postOnlyLabel, onConditionalClick }) {
    const marketTab = findOrderTypeTab(tabList, "MARKET");
    const slot = findOrderTypeMenuSlot(tabList);
    const fieldInput = slot?.querySelector(".bn-select-field-input");
    if (!marketTab || !slot || !fieldInput || !findOrderTypeTab(tabList, LIMIT_TAB_KEY)) return null;
    setAttributeIfChanged(tabList, ORDER_TYPE_TABS_ATTR, "");
    const selectedKey = readSelectedOrderTypeKey(tabList) || "";
    for (const tab of nativeTabs(tabList)) {
      if (tab === slot) setAttributeIfChanged(tab, ORDER_TYPE_SLOT_ATTR, tabKey(slot));
      else if (tab.hasAttribute(ORDER_TYPE_SLOT_ATTR)) tab.removeAttribute(ORDER_TYPE_SLOT_ATTR);
    }
    setAttributeIfChanged(fieldInput, ORDER_TYPE_SLOT_LABEL_ATTR, postOnlyLabel);
    let button = tabList.querySelector(`:scope > [${ORDER_TYPE_CONDITIONAL_BUTTON_ATTR}]`);
    if (!button) {
      button = tabList.ownerDocument.createElement("div");
      button.setAttribute(ORDER_TYPE_CONDITIONAL_BUTTON_ATTR, "");
      button.setAttribute("role", "button");
      button.tabIndex = 0;
      button.classList.add(...NATIVE_TAB_CLASSES);
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        onConditionalClick();
      });
    }
    if (button.nextElementSibling !== marketTab) tabList.insertBefore(button, marketTab);
    if (button.textContent !== conditionalLabel) button.textContent = conditionalLabel;
    const active = selectedKey === CONDITIONAL_TAB_KEY;
    if (button.classList.contains("active") !== active) button.classList.toggle("active", active);
    setAttributeIfChanged(button, "aria-pressed", String(active));
    return button;
  }
  function markOrderTypeMenu(menu) {
    setAttributeIfChanged(menu, ORDER_TYPE_MENU_ATTR, "");
  }
  function setAttributeIfChanged(element, name, value) {
    if (element.getAttribute(name) !== value) element.setAttribute(name, value);
  }

  // src/binance-orderbook-trade/dom/compact-order-form.js
  var LADDER_HEADER_ATTR = "data-ladder-header";
  var COMPACT_BELOW_PX = 275;
  var CONTAINER_NAME = "jh-trade-header";
  function buildCompactOrderFormCss({ panelId, takerOptionsId }) {
    const panel = `#${panelId}`;
    return `
    [${TRADE_HEADER_ATTR}] {
      container: ${CONTAINER_NAME} / inline-size;
    }
    @container ${CONTAINER_NAME} (width < ${COMPACT_BELOW_PX}px) {
      [${ORDER_TYPE_TABS_ATTR}] {
        gap: 6px !important;
      }
      ${panel} {
        padding-left: 6px !important;
        padding-right: 6px !important;
      }
      ${panel} [data-panel-group="ladder"] {
        margin-left: -6px !important;
        margin-right: -6px !important;
        padding-left: 6px !important;
        padding-right: 6px !important;
      }
      ${panel} [${LADDER_HEADER_ATTR}] {
        gap: 4px !important;
      }
      #${takerOptionsId} {
        gap: 2px !important;
      }
      #${takerOptionsId} > button {
        min-width: 28px !important;
        padding: 0 3px !important;
      }
    }
  `;
  }

  // src/binance-orderbook-trade/dom/conditional-form.js
  var FORM_TEXT = BINANCE_PAGE_TEXT.conditionalForm;
  var PRICE_TYPE_LABELS = Object.values(FORM_TEXT.priceType).flat();
  var TRIGGER_TYPE_LABELS = Object.values(FORM_TEXT.triggerType).flat();
  function visibleElements(root, selector, { panelId, isVisibleElement }) {
    return Array.from(root.querySelectorAll(selector)).filter((element) => !element.closest(`#${panelId}`) && isVisibleElement(element));
  }
  function readConditionalSelectValue(combobox) {
    return String(combobox?.textContent || "").replace(/\s+/g, " ").trim();
  }
  function findConditionalFormSelects(root, options) {
    const comboboxes = visibleElements(root, '[role="combobox"]', options).filter((combobox) => !combobox.closest('[role="tablist"]'));
    const priceTypes = comboboxes.filter((combobox) => matchesBinancePageText(readConditionalSelectValue(combobox), PRICE_TYPE_LABELS));
    const triggerTypes = comboboxes.filter((combobox) => matchesBinancePageText(readConditionalSelectValue(combobox), TRIGGER_TYPE_LABELS));
    if (priceTypes.length !== 1 || triggerTypes.length !== 1) {
      return {
        ok: false,
        detail: `${priceTypes.length} price-type and ${triggerTypes.length} trigger-type selects among ${comboboxes.length} form comboboxes; expected 1 and 1`
      };
    }
    return { ok: true, priceType: priceTypes[0], triggerType: triggerTypes[0] };
  }
  function findConditionalSelectTrigger(combobox) {
    return combobox.closest(".bn-select-trigger");
  }
  function findConditionalSelectOption(combobox, labels, { isVisibleElement }) {
    const listId = combobox.getAttribute("aria-controls");
    const list = listId ? combobox.ownerDocument.getElementById(listId) : null;
    if (!list || !isVisibleElement(list)) return null;
    const options = Array.from(list.querySelectorAll('[role="option"]')).filter((option) => isVisibleElement(option) && matchesBinancePageText(option.textContent, labels));
    return { option: options.length === 1 ? options[0] : null, matches: options.length };
  }
  function isConditionalTakeProfitStopLossChecked(root, options) {
    return visibleElements(root, '[role="checkbox"]', options).some((checkbox) => matchesBinancePageText(checkbox.textContent, FORM_TEXT.takeProfitStopLoss) && checkbox.getAttribute("aria-checked") === "true");
  }
  function readTradeFormOptionStates(root, options) {
    const checkboxes = visibleElements(root, '[role="checkbox"]', options);
    return Object.fromEntries(Object.entries(BINANCE_PAGE_TEXT.tradeFormOptions).map(([key, labels]) => {
      const matches = checkboxes.filter((checkbox) => matchesBinancePageText(checkbox.textContent, labels));
      return [key, matches.length === 1 ? matches[0].getAttribute("aria-checked") === "true" : null];
    }));
  }

  // src/binance-orderbook-trade/core/orderbook.js
  function inferOrderbookDisplayStep(prices) {
    let displayStep = null;
    for (let i = 1; i < prices.length; i += 1) {
      const prev = prices[i - 1];
      const current = prices[i];
      let diff = subtractDecimalStrings(current, prev) || subtractDecimalStrings(prev, current);
      diff = normalizeDecimalString(diff);
      if (!diff || !isPositiveDecimalString(diff)) continue;
      if (!displayStep || compareDecimalStrings(diff, displayStep) < 0) displayStep = diff;
    }
    return displayStep;
  }
  function calculateDisplayStepPrice(bestPrice, displayStep, side, offsetRows) {
    let price = bestPrice;
    for (let i = 0; i < offsetRows; i += 1) {
      price = side === "ASK" ? addDecimalStrings(price, displayStep) : subtractDecimalStrings(price, displayStep);
      if (!price || !isPositiveDecimalString(price)) return null;
    }
    return price;
  }
  function planBufferedMakerPrices({
    prices,
    side,
    levels,
    ladderStep,
    bufferLevels = 1,
    defaultStep = 1,
    minStep = 1,
    maxStep = 7,
    lastMakerPrice = null
  }) {
    const step = Math.max(minStep, Math.min(Number(ladderStep) || defaultStep, maxStep));
    const direction = side === "ASK" ? 1 : -1;
    if (!prices.length || prices.some((price, i) => !isPositiveDecimalString(price) || i > 0 && compareDecimalStrings(price, prices[i - 1]) !== direction)) return [];
    const displayStep = inferOrderbookDisplayStep(prices);
    const priceAt = (rows2, offset) => rows2[offset] ?? (displayStep && calculateDisplayStepPrice(
      rows2.at(-1),
      displayStep,
      side,
      offset - (rows2.length - 1)
    ));
    let rows = prices;
    let firstOffset = bufferLevels;
    const firstPrice = priceAt(prices, bufferLevels);
    if (!firstPrice) return [];
    if (lastMakerPrice !== null && compareDecimalStrings(firstPrice, lastMakerPrice) !== direction) {
      rows = [lastMakerPrice, ...prices.filter((price) => compareDecimalStrings(price, lastMakerPrice) === direction)];
      firstOffset = step;
    }
    const result = [];
    for (let i = 0; i < levels; i += 1) {
      const offset = firstOffset + i * step;
      const price = priceAt(rows, offset);
      if (!price) break;
      result.push(price);
    }
    return result;
  }
  function repriceRemainingLadderOrders({ orders, completedCount, prices }) {
    if (!Array.isArray(orders) || !Number.isInteger(completedCount) || completedCount < 0 || completedCount > orders.length) {
      throw new Error("已完成阶梯订单数无效");
    }
    const remainingCount = orders.length - completedCount;
    if (!Array.isArray(prices) || prices.length !== remainingCount) {
      throw new Error(`重定价数量不一致：预期 ${remainingCount} 个价格`);
    }
    if (prices.some((price) => !isPositiveDecimalString(normalizeDecimalString(price)))) {
      throw new Error("阶梯重定价价格无效");
    }
    return orders.map((order, index) => index < completedCount ? { ...order } : { ...order, price: normalizeDecimalString(prices[index - completedCount]) });
  }

  // src/binance-orderbook-trade/core/panel-options.js
  function normalizeSymbolSide(value) {
    return String(value || "LONG").toUpperCase() === "SHORT" ? "SHORT" : "LONG";
  }
  function symbolSideStorageKey(baseKey, symbol) {
    const normalizedSymbol = String(symbol || "").toUpperCase();
    return normalizedSymbol ? `${baseKey}:${normalizedSymbol}` : null;
  }
  function loadSymbolSide(storage, baseKey, symbol, fallback) {
    const storageKey = symbolSideStorageKey(baseKey, symbol);
    if (!storageKey) return normalizeSymbolSide(fallback);
    const stored = storage.getItem(storageKey);
    return normalizeSymbolSide(stored === null ? fallback : stored);
  }
  function saveSymbolSide(storage, baseKey, symbol, value) {
    const storageKey = symbolSideStorageKey(baseKey, symbol);
    if (!storageKey) return false;
    storage.setItem(storageKey, normalizeSymbolSide(value));
    return true;
  }
  function isSymbolScopedSideStorageKey(key, baseKeys) {
    return !!key && baseKeys.some((baseKey) => key.startsWith(`${baseKey}:`));
  }
  function normalizePrecisionScopeValue(precision) {
    const normalized = String(precision || "").trim();
    return /^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(normalized) && Number(normalized) > 0 ? normalized : null;
  }
  function modeSymbolPrecisionOptionStorageKey(modeKeys, mode, symbol, precision) {
    if (mode !== "OPEN" && mode !== "CLOSE") {
      throw new Error(`未知交易模式：${mode}`);
    }
    const baseKey = modeKeys[mode];
    if (!baseKey) throw new Error(`交易模式缺少存储键：${mode}`);
    const normalizedSymbol = String(symbol || "").toUpperCase();
    const normalizedPrecision = normalizePrecisionScopeValue(precision);
    return normalizedSymbol && normalizedPrecision ? `${baseKey}:${normalizedSymbol}:${normalizedPrecision}` : null;
  }
  function loadModeSymbolPrecisionNumberOption(storage, modeKeys, mode, symbol, precision, options, fallback) {
    const storageKey = modeSymbolPrecisionOptionStorageKey(modeKeys, mode, symbol, precision);
    if (!storageKey) return null;
    const storedValue = storage.getItem(storageKey);
    if (storedValue === null) return fallback;
    const stored = Number(storedValue);
    return options.includes(stored) ? stored : fallback;
  }
  function migrateModeSymbolPrecisionNumberOption(storage, modeKeys, mode, symbol, precision, retiredValue, replacementValue, options) {
    const numericReplacement = Number(replacementValue);
    if (!options.includes(numericReplacement)) {
      throw new Error(`替换选项无效：${replacementValue}`);
    }
    const storageKey = modeSymbolPrecisionOptionStorageKey(modeKeys, mode, symbol, precision);
    if (!storageKey) return false;
    const storedValue = storage.getItem(storageKey);
    if (storedValue === null || Number(storedValue) !== Number(retiredValue)) return false;
    storage.setItem(storageKey, String(numericReplacement));
    return true;
  }
  function saveModeSymbolPrecisionNumberOption(storage, modeKeys, mode, symbol, precision, value, options) {
    const numericValue = Number(value);
    if (!options.includes(numericValue)) return false;
    const storageKey = modeSymbolPrecisionOptionStorageKey(modeKeys, mode, symbol, precision);
    if (!storageKey) return false;
    storage.setItem(storageKey, String(numericValue));
    return true;
  }
  function listSymbolOptionKeys(storage, baseKeys, symbol) {
    const normalizedSymbol = String(symbol || "").toUpperCase();
    if (!normalizedSymbol) throw new Error("缺少交易对，无法恢复默认选项");
    const prefixes = baseKeys.map((baseKey) => `${baseKey}:${normalizedSymbol}:`);
    return Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter((key) => prefixes.some((prefix) => key.startsWith(prefix)));
  }
  function readSymbolOptions(storage, baseKeys, symbol) {
    return listSymbolOptionKeys(storage, baseKeys, symbol).map((key) => `${key}=${storage.getItem(key)}`).sort();
  }
  function removeSymbolOptions(storage, baseKeys, symbol) {
    for (const key of listSymbolOptionKeys(storage, baseKeys, symbol)) storage.removeItem(key);
  }
  function isModeSymbolOptionStorageKey(key, baseKeys) {
    if (!key) return false;
    return baseKeys.some((baseKey) => {
      const prefix = `${baseKey}:`;
      if (!key.startsWith(prefix)) return false;
      const [symbol, precision, extra] = key.slice(prefix.length).split(":");
      return Boolean(symbol && normalizePrecisionScopeValue(precision) && extra === void 0);
    });
  }

  // src/binance-orderbook-trade/core/chart-orders-recovery.js
  var CHART_ORDERS_RECOVERY_STORAGE_KEY = "binance-orderbook-trade:chart-orders-recovery:v2";
  function parseChartOrdersRecoveryRecord(rawValue, nowMs) {
    if (rawValue === null) return { status: "missing", record: null };
    if (!Number.isFinite(nowMs)) throw new Error("图表委托线恢复当前时间无效");
    let record;
    try {
      record = JSON.parse(rawValue);
    } catch {
      return { status: "invalid", record: null };
    }
    const keys = record && typeof record === "object" ? Object.keys(record).sort() : [];
    if (keys.join(",") !== "createdAtMs,originalChecked,version" || record.version !== 2 || record.originalChecked !== true || !Number.isFinite(record.createdAtMs) || record.createdAtMs > nowMs) {
      return { status: "invalid", record: null };
    }
    return { status: "valid", record };
  }

  // src/binance-orderbook-trade/chart-storage/order-line-saves.js
  var HOST_TOPICS = [
    "onAutoSaveNeeded",
    "study_event",
    "study_properties_changed",
    "layout_about_to_be_changed",
    "layout_changed",
    "drawing_event"
  ];
  var STUDY_SAVE = /^\(\)=>\{(?<ready>[$\w]+)\.current&&(?<save>[$\w]+)\(\)\}$/;
  var DRAWING_SAVE = /^\((?<id>[$\w]+),(?<type>[$\w]+)\)=>\{if\((?<ready>[$\w]+)\.current\)switch\(\k<type>\)\{case"click":case"move":return;default:(?<save>[$\w]+)\(\)\}\}$/;
  var SOURCE_EXCERPT_LENGTH = 240;
  var MISSED_REMOVAL_LIMIT = 3;
  var MISSED_REMOVAL_BURST_MS = 1e3;
  var ORDER_TOOL = "LineToolOrder";
  var LOOKUP_ERROR_LIMIT = 3;
  var LOOKUP_ERROR_BURST_MS = 5e3;
  var DRAWING_EVENT_TYPES = /* @__PURE__ */ new Set([
    "click",
    "move",
    "remove",
    "hide",
    "show",
    "create",
    "properties_changed",
    "points_changed"
  ]);
  var ORDER_LINE_CONTRACT_CHECK_MS = 3e4;
  var ORDER_LINE_CONTRACT_CHECKS = 20;
  var filteredApis = /* @__PURE__ */ new WeakSet();
  function hasOrderLineSaveListener(api) {
    return filteredApis.has(api);
  }
  function sourceExcerpt(callback) {
    if (typeof callback !== "function") return String(callback);
    return Function.prototype.toString.call(callback).slice(0, SOURCE_EXCERPT_LENGTH);
  }
  function identifyHostSubscription(report) {
    let next = 0;
    let study;
    let studyCallback;
    let inspected = false;
    const identify = (event, callback) => {
      if (inspected) return false;
      if (event === HOST_TOPICS[0]) {
        next = 1;
        queueMicrotask(() => {
          next = 0;
        });
        return false;
      }
      if (!next || event !== HOST_TOPICS[next]) {
        next = 0;
        return false;
      }
      next++;
      if (event === "study_properties_changed") {
        studyCallback = callback;
        study = typeof callback === "function" && STUDY_SAVE.exec(Function.prototype.toString.call(callback))?.groups;
      }
      if (event !== "drawing_event") return false;
      inspected = true;
      const drawing = typeof callback === "function" && DRAWING_SAVE.exec(Function.prototype.toString.call(callback))?.groups;
      const matched = !!(study && drawing && study.ready === drawing.ready && study.save === drawing.save && new Set(Object.values(drawing)).size === 4);
      if (!matched) {
        report("listener-shape", `study: ${sourceExcerpt(studyCallback)} | drawing: ${sourceExcerpt(callback)}`);
      }
      return matched;
    };
    identify.inspected = () => inspected;
    return identify;
  }
  function chartModels(collection) {
    const models = [];
    const widgets = collection.getAll();
    if (!Array.isArray(widgets)) return null;
    for (const widget of widgets) {
      if (typeof widget?.hasModel !== "function") return null;
      if (!widget.hasModel()) continue;
      const undoModel = typeof widget.model === "function" && widget.model();
      const model = typeof undoModel?.model === "function" && undoModel.model();
      if (typeof model?.getLineToolById !== "function") return null;
      models.push(model);
    }
    return models;
  }
  var CHART_MODEL_SHAPE = "Chart widgets no longer expose getAll() → hasModel/model().model().getLineToolById";
  function isLiveOrderLine(collection, id, report, noteLookupError, noteLookupSuccess) {
    try {
      const models = chartModels(collection);
      if (!models) {
        report("chart-model", CHART_MODEL_SHAPE);
        return false;
      }
      let found = false;
      for (const model of models) {
        const source = model.getLineToolById(id);
        if (!source) continue;
        if (source.toolname !== ORDER_TOOL) {
          if (/order/i.test(source.toolname)) report("order-tool-name", `Order line tool is now named ${source.toolname}`);
          return false;
        }
        found = true;
      }
      noteLookupSuccess();
      return found;
    } catch (error) {
      noteLookupError(error);
      return false;
    }
  }
  function removingOrderId(source, noteLookupError) {
    try {
      return source?.toolname === ORDER_TOOL && typeof source.id === "function" ? source.id() : null;
    } catch (error) {
      noteLookupError(error);
      return null;
    }
  }
  function trackRemovals(collection, report, noteLookupError) {
    const models = chartModels(collection);
    if (!models) {
      report("chart-model", CHART_MODEL_SHAPE);
      return null;
    }
    if (!models.length) return null;
    let owner = Object.getPrototypeOf(models[0]);
    while (owner && !Object.hasOwn(owner, "removeSource")) owner = Object.getPrototypeOf(owner);
    const descriptor = owner && Object.getOwnPropertyDescriptor(owner, "removeSource");
    if (!descriptor?.writable || typeof descriptor.value !== "function") {
      report("removal-hook", "Chart model prototype no longer has a writable removeSource method");
      return null;
    }
    const removeSource = descriptor.value;
    let removing = null;
    Object.defineProperty(owner, "removeSource", {
      ...descriptor,
      value: function(source) {
        const previous = removing;
        removing = removingOrderId(source, noteLookupError);
        try {
          return Reflect.apply(removeSource, this, arguments);
        } finally {
          removing = previous;
        }
      }
    });
    return (id) => removing != null && removing === id;
  }
  function observeSubscriptions(api, stats, report, now, lookups, onNativeSave) {
    const { noteLookupError, noteLookupSuccess } = lookups;
    const collection = api?._chartWidgetCollection;
    if (typeof collection?.getAll !== "function" || typeof api.subscribe !== "function" || typeof api.unsubscribe !== "function") {
      report("api-shape", "tradingViewApi no longer exposes _chartWidgetCollection.getAll, subscribe and unsubscribe");
      return null;
    }
    const { subscribe, unsubscribe } = api;
    const identify = identifyHostSubscription(report);
    let hostCallback;
    let listener;
    let registrations = 0;
    let isRemoving;
    const liveOrders = /* @__PURE__ */ new Set();
    let capturedRemovals = 0;
    let missedRemovals = 0;
    let lastMissedRemovalAt = -Infinity;
    api.subscribe = function(event, callback) {
      if (!hostCallback && (this !== api || event !== "drawing_event")) {
        let accepted = false;
        try {
          const result2 = Reflect.apply(subscribe, this, arguments);
          accepted = this === api;
          return result2;
        } finally {
          identify(accepted ? event : null, callback);
        }
      }
      if (!hostCallback && identify(event, callback)) {
        hostCallback = callback;
        try {
          isRemoving = trackRemovals(collection, report, noteLookupError);
        } catch {
          return Reflect.apply(subscribe, this, arguments);
        }
      }
      if (this !== api || event !== "drawing_event" || callback !== hostCallback || !isRemoving) {
        return Reflect.apply(subscribe, this, arguments);
      }
      if (!listener) {
        listener = function(id, type) {
          if (!DRAWING_EVENT_TYPES.has(type)) report("event-type", `Unknown drawing_event type: ${String(type)}`);
          if (type === "properties_changed" && isLiveOrderLine(collection, id, report, noteLookupError, noteLookupSuccess)) {
            liveOrders.add(id);
            stats.skipped++;
            return;
          }
          if (type === "remove") {
            if (isRemoving(id)) {
              capturedRemovals++;
              liveOrders.delete(id);
              stats.skipped++;
              return;
            }
            if (liveOrders.delete(id) && capturedRemovals === 0) {
              const at = now();
              if (at - lastMissedRemovalAt >= MISSED_REMOVAL_BURST_MS && ++missedRemovals === MISSED_REMOVAL_LIMIT) {
                report("removal-capture", `${missedRemovals} separate order-line removal bursts were emitted outside removeSource`);
              }
              lastMissedRemovalAt = at;
            }
          }
          if (type !== "click" && type !== "move") onNativeSave();
          return Reflect.apply(callback, this, arguments);
        };
      }
      const result = subscribe.call(this, event, listener);
      if (registrations++ === 0) {
        filteredApis.add(api);
        stats.matched++;
      }
      return result;
    };
    api.unsubscribe = function(event, callback) {
      if (this === api && event === "drawing_event" && callback === hostCallback && registrations > 0) {
        const result = unsubscribe.call(this, event, listener);
        if (--registrations === 0) filteredApis.delete(api);
        return result;
      }
      return Reflect.apply(unsubscribe, this, arguments);
    };
    return () => {
      if (registrations > 0) return null;
      if (hostCallback && isRemoving) return null;
      if (hostCallback) return "removal-hook";
      if (identify.inspected()) return null;
      return "subscription-batch";
    };
  }
  var UNFILTERED_DETAIL = {
    "removal-hook": "Save listener recognized, but order removals could not be tracked on this chart",
    "subscription-batch": `Host subscription batch ${HOST_TOPICS.join(" → ")} was not observed`
  };
  function observeOrderLineSaves(document2, { onContractBreak, setTimeout: setTimeout2, now, onNativeSave }) {
    if ([onContractBreak, setTimeout2, now, onNativeSave].some((value) => typeof value !== "function")) {
      throw new Error("Order-line saves require a contract break handler, setTimeout, now and onNativeSave");
    }
    const stats = { matched: 0, skipped: 0 };
    const breaks = [];
    const reported = /* @__PURE__ */ new Set();
    let lookupErrorBursts = 0;
    let lastLookupErrorAt = -Infinity;
    const unfilteredReaders = /* @__PURE__ */ new WeakMap();
    const frameStates = /* @__PURE__ */ new WeakMap();
    const pendingReady = /* @__PURE__ */ new WeakSet();
    function report(reason, detail) {
      if (reported.has(reason)) return;
      reported.add(reason);
      const entry = Object.freeze({ reason, detail });
      breaks.push(entry);
      queueMicrotask(() => onContractBreak(entry));
    }
    function noteLookupSuccess() {
      lookupErrorBursts = 0;
    }
    function noteLookupError(error) {
      const at = now();
      if (at - lastLookupErrorAt >= LOOKUP_ERROR_BURST_MS && ++lookupErrorBursts === LOOKUP_ERROR_LIMIT) {
        report("lookup-error", `${LOOKUP_ERROR_LIMIT} separate bursts of chart lookup failures, last: ${error?.name}: ${String(error?.message).slice(0, 160)}`);
      }
      lastLookupErrorAt = at;
    }
    function checkFrame(frame, state) {
      let previousApi = null;
      let readyApi = null;
      let remaining = ORDER_LINE_CONTRACT_CHECKS;
      const tick = () => {
        if (!frame.isConnected || frameStates.get(frame) !== state) return;
        const api = frame.contentWindow?.tradingViewApi ?? null;
        if (api && api === previousApi) {
          if (!state.bootstrapFrame) {
            report("bootstrap", `Chart API frame no longer matches iframe#tradingview_* inside .chart-widget-root (id: ${frame.id || "none"})`);
            return;
          }
          const readUnfiltered = unfilteredReaders.get(api);
          if (readUnfiltered !== void 0 && api === readyApi) {
            const reason = readUnfiltered?.();
            if (reason) report(reason, UNFILTERED_DETAIL[reason]);
            return;
          }
          if (readUnfiltered !== void 0) readyApi = api;
          else if (!pendingReady.has(frame.contentWindow)) {
            report("bootstrap", "tradingViewApi exists but the innerWindowLoad → widgetReady hook never ran");
            return;
          }
        }
        previousApi = api;
        if (--remaining > 0) setTimeout2(tick, ORDER_LINE_CONTRACT_CHECK_MS);
      };
      setTimeout2(tick, ORDER_LINE_CONTRACT_CHECK_MS);
    }
    const isChartFrame = (frame) => frame.id.startsWith("tradingview_") && Boolean(frame.closest(".chart-widget-root"));
    const crossOrigin = (frame) => report("bootstrap", `TradingView frame ${frame.id} is not same-origin (moved to another origin, or a network error page)`);
    document2.addEventListener("load", ({ target: frame }) => {
      if (frame.tagName !== "IFRAME") return;
      if (!frame.contentDocument) {
        if (isChartFrame(frame)) crossOrigin(frame);
        return;
      }
      const state = { bootstrapFrame: isChartFrame(frame) };
      frameStates.set(frame, state);
      checkFrame(frame, state);
      if (!state.bootstrapFrame) return;
      frame.addEventListener("load", () => queueMicrotask(() => {
        if (!frame.isConnected) return;
        if (!frame.contentDocument) {
          crossOrigin(frame);
          return;
        }
        const win = frame.contentWindow;
        win.addEventListener("innerWindowLoad", () => {
          if (typeof win.widgetReady !== "function") {
            report("bootstrap", "TradingView bootstrap no longer defines widgetReady at innerWindowLoad");
            return;
          }
          pendingReady.add(win);
          win.widgetReady(() => {
            pendingReady.delete(win);
            const api = win.tradingViewApi;
            if (!api) {
              report("bootstrap", "tradingViewApi is missing when widgetReady runs");
              return;
            }
            if (unfilteredReaders.has(api)) return;
            unfilteredReaders.set(api, observeSubscriptions(api, stats, report, now, { noteLookupError, noteLookupSuccess }, onNativeSave));
          });
        }, { capture: true, once: true });
      }), { once: true });
    }, true);
    return () => ({ ...stats, breaks: [...breaks] });
  }

  // src/binance-orderbook-trade/core/chart-save-coalescer.js
  var IGNORED_DRAWING_EVENT_TYPES = /* @__PURE__ */ new Set(["click", "move"]);
  function isDefaultSaveCall(api, receiver, args) {
    return receiver === api && args.length >= 1 && args.length <= 2 && typeof args[0] === "function" && args[1] === void 0;
  }
  function deliverSaveCallbacks(api, saveChart, callbacks, onCallbackError, setTimeoutFn) {
    if (callbacks.length === 0) return;
    saveChart.call(api, (snapshot) => {
      const json = JSON.stringify(snapshot);
      const errors = [];
      for (const callback of callbacks) {
        try {
          callback(JSON.parse(json));
        } catch (error) {
          errors.push(error);
        }
      }
      if (errors.length) {
        setTimeoutFn(() => onCallbackError(new AggregateError(errors, "TradingView chart save callbacks failed")), 0);
      }
    });
  }
  function validateTradingViewApi(api) {
    if (!api || typeof api !== "object") {
      throw new Error("图表接口不可用");
    }
    if (typeof api.saveChart !== "function") {
      throw new Error("图表保存接口不可用");
    }
    if (typeof api.subscribe !== "function" || typeof api.unsubscribe !== "function") {
      throw new Error("图表事件接口不可用");
    }
  }
  function restoreSaveChartMethod(api, wrapper, originalSaveChart, originalDescriptor) {
    if (api.saveChart !== wrapper) {
      throw new Error("图表保存接口在操作期间发生变化");
    }
    if (originalDescriptor) {
      Object.defineProperty(api, "saveChart", originalDescriptor);
    } else {
      delete api.saveChart;
    }
    if (api.saveChart !== originalSaveChart) {
      throw new Error("图表保存接口未能恢复");
    }
  }
  var DrawingToolNameContractError = class extends Error {
    constructor(message) {
      super(message);
      this.name = "DrawingToolNameContractError";
    }
  };
  function readTradingViewDrawingToolName(api, drawingId) {
    const chart = typeof api.activeChart === "function" ? api.activeChart() : null;
    if (typeof chart?.getShapeById !== "function") throw new DrawingToolNameContractError("chart has no getShapeById()");
    const shape = chart.getShapeById(String(drawingId));
    if (typeof shape?.lineDataSource !== "function") {
      throw new DrawingToolNameContractError("drawing has no lineDataSource()");
    }
    const toolName = shape.lineDataSource()?.toolname;
    if (typeof toolName !== "string") throw new DrawingToolNameContractError("lineDataSource() has no toolname");
    return toolName;
  }
  function createTradingViewContinuousSaveController(api, {
    settleQuietMs = 120,
    maxWaitMs = 400,
    submitEventDiscoveryMs = 250,
    getDrawingToolName = readTradingViewDrawingToolName,
    setTimeoutFn = setTimeout,
    clearTimeoutFn = clearTimeout,
    onCallbackError = (error) => {
      throw error;
    },
    onToolNameContractBreak = (error) => {
      throw error;
    }
  } = {}) {
    validateTradingViewApi(api);
    if (!Number.isFinite(settleQuietMs) || settleQuietMs <= 0) {
      throw new Error("图表保存合并静默时间无效");
    }
    if (!Number.isFinite(maxWaitMs) || maxWaitMs < settleQuietMs) {
      throw new Error("图表保存合并最长等待时间无效");
    }
    if (!Number.isFinite(submitEventDiscoveryMs) || submitEventDiscoveryMs < 0) {
      throw new Error("订单线事件等待时间无效");
    }
    if (typeof getDrawingToolName !== "function") {
      throw new Error("订单线类型解析依赖异常");
    }
    const sessionSaveChart = api.saveChart;
    let activeBurst = null;
    let activeRound = null;
    let activeSubmitCapture = null;
    let removeEventCount = 0;
    let orderEventCount = 0;
    let saveRequestCount = 0;
    let fullSaveCount = 0;
    let deferredSubmitSaveCount = 0;
    let sequence = 0;
    let stopped = false;
    const getStats = () => ({
      deferredSubmitSaveCount,
      fullSaveCount,
      orderEventCount,
      removeEventCount,
      saveRequestCount
    });
    const finishSubmitCapture = (capture, status) => {
      if (!capture || capture.settled) return;
      if (capture.discoveryTimer !== null) clearTimeoutFn(capture.discoveryTimer);
      capture.discoveryTimer = null;
      capture.settled = true;
      capture.status = status;
      if (activeSubmitCapture === capture) activeSubmitCapture = null;
      capture.resolve({ matched: capture.matched, status });
    };
    const clearBurstTimers = (burst) => {
      if (burst.settleTimer !== null) clearTimeoutFn(burst.settleTimer);
      if (burst.maxWaitTimer !== null) clearTimeoutFn(burst.maxWaitTimer);
      burst.settleTimer = null;
      burst.maxWaitTimer = null;
    };
    const flushActiveBurst = () => {
      const burst = activeBurst;
      if (!burst) return void 0;
      clearBurstTimers(burst);
      activeBurst = null;
      const saveChartWasReplaced = api.saveChart !== burst.wrapper;
      if (!saveChartWasReplaced) {
        restoreSaveChartMethod(
          api,
          burst.wrapper,
          burst.originalSaveChart,
          burst.originalDescriptor
        );
      }
      try {
        const callbacks = burst.callbacks;
        burst.callbacks = [];
        if (callbacks.length === 0) return void 0;
        if (!saveChartWasReplaced && burst.deferToRound && activeRound) {
          activeRound.callbacks.push(...callbacks);
          deferredSubmitSaveCount += 1;
          return void 0;
        }
        const pending = activeRound ? activeRound.callbacks.splice(0) : [];
        pending.push(...callbacks);
        fullSaveCount += 1;
        return deliverSaveCallbacks(api, burst.originalSaveChart, pending, onCallbackError, setTimeoutFn);
      } finally {
        if (burst.submitCapture) {
          finishSubmitCapture(
            burst.submitCapture,
            saveChartWasReplaced ? "save-chart-replaced" : "captured"
          );
        }
      }
    };
    const scheduleBurstSettle = (burst) => {
      if (burst.settleTimer !== null) clearTimeoutFn(burst.settleTimer);
      burst.settleTimer = setTimeoutFn(flushActiveBurst, settleQuietMs);
    };
    const startBurst = () => {
      if (activeBurst || api.saveChart !== sessionSaveChart) return activeBurst;
      const originalSaveChart = api.saveChart;
      const originalDescriptor = Object.getOwnPropertyDescriptor(api, "saveChart");
      const burst = {
        maxWaitTimer: null,
        deferToRound: false,
        originalDescriptor,
        originalSaveChart,
        callbacks: [],
        settleTimer: null,
        submitCapture: null,
        wrapper: null
      };
      burst.wrapper = function continuousSaveBurstWrapper(...args) {
        if (activeBurst !== burst) return originalSaveChart.apply(this, args);
        saveRequestCount += 1;
        if (!isDefaultSaveCall(api, this, args)) {
          flushActiveBurst();
          flushRoundPendingSave();
          return originalSaveChart.apply(this, args);
        }
        burst.callbacks.push(args[0]);
        return void 0;
      };
      api.saveChart = burst.wrapper;
      if (api.saveChart !== burst.wrapper) {
        throw new Error("图表保存接口无法启用删除事件合并");
      }
      activeBurst = burst;
      burst.maxWaitTimer = setTimeoutFn(flushActiveBurst, maxWaitMs);
      return burst;
    };
    const flushRoundPendingSave = () => {
      if (!activeRound || activeRound.callbacks.length === 0) return void 0;
      const callbacks = activeRound.callbacks.splice(0);
      fullSaveCount += 1;
      return deliverSaveCallbacks(api, sessionSaveChart, callbacks, onCallbackError, setTimeoutFn);
    };
    const handleDrawingEvent = (drawingId, eventType) => {
      if (stopped || IGNORED_DRAWING_EVENT_TYPES.has(eventType)) return;
      if (eventType === "remove") {
        removeEventCount += 1;
        if (activeBurst?.deferToRound) flushActiveBurst();
        const burst2 = startBurst();
        if (burst2) scheduleBurstSettle(burst2);
        return;
      }
      const capture = activeSubmitCapture;
      if (!capture || capture.settled) return;
      let toolName = null;
      try {
        toolName = getDrawingToolName(api, drawingId);
      } catch (error) {
        if (error instanceof DrawingToolNameContractError) onToolNameContractBreak(error);
        return;
      }
      if (toolName !== "LineToolOrder") return;
      orderEventCount += 1;
      capture.matched = true;
      if (capture.discoveryTimer !== null) clearTimeoutFn(capture.discoveryTimer);
      capture.discoveryTimer = null;
      if (activeBurst && !activeBurst.deferToRound) flushActiveBurst();
      const burst = startBurst();
      if (!burst) {
        finishSubmitCapture(capture, "save-chart-busy");
        return;
      }
      burst.deferToRound = true;
      burst.submitCapture = capture;
      scheduleBurstSettle(burst);
    };
    api.subscribe("drawing_event", handleDrawingEvent);
    return {
      getStats,
      beginRound() {
        if (stopped) throw new Error("连续图表保存控制器已停止");
        if (activeRound) throw new Error("已有图表保存轮次正在执行");
        if (activeSubmitCapture) throw new Error("上一笔订单线捕获尚未结束");
        flushActiveBurst();
        sequence += 1;
        activeRound = { id: sequence, callbacks: [] };
        return activeRound;
      },
      beginSubmitCapture(round) {
        if (stopped) throw new Error("连续图表保存控制器已停止");
        if (!activeRound || round !== activeRound) {
          throw new Error("图表保存轮次不匹配");
        }
        if (activeSubmitCapture) throw new Error("已有订单线保存捕获正在执行");
        let resolve;
        const promise = new Promise((settle) => {
          resolve = settle;
        });
        sequence += 1;
        const capture = {
          discoveryTimer: null,
          id: sequence,
          matched: false,
          promise,
          resolve,
          settled: false,
          status: null
        };
        activeSubmitCapture = capture;
        capture.discoveryTimer = setTimeoutFn(
          () => finishSubmitCapture(capture, "no-order-event"),
          submitEventDiscoveryMs
        );
        return capture;
      },
      async completeSubmitCapture(capture) {
        if (!capture || capture !== activeSubmitCapture) {
          if (capture?.settled) return { matched: capture.matched, status: capture.status };
          throw new Error("订单线保存捕获不匹配");
        }
        return await capture.promise;
      },
      endRound(round) {
        if (!activeRound || round !== activeRound) {
          throw new Error("结束的图表保存轮次不匹配");
        }
        if (activeSubmitCapture) {
          throw new Error("结束图表保存轮次时仍有订单线捕获");
        }
        flushActiveBurst();
        const callbacks = activeRound.callbacks;
        activeRound = null;
        if (callbacks.length) {
          fullSaveCount += 1;
          deliverSaveCallbacks(api, sessionSaveChart, callbacks, onCallbackError, setTimeoutFn);
        }
        return getStats();
      },
      /** Hands `saveChart` back before another controller wraps it; deferred round saves stay deferred. */
      releaseSaveChart() {
        flushActiveBurst();
      },
      flush() {
        flushActiveBurst();
        if (activeSubmitCapture) finishSubmitCapture(activeSubmitCapture, "flushed");
        return flushRoundPendingSave();
      },
      stop() {
        if (stopped) throw new Error("连续图表保存控制器已停止");
        stopped = true;
        api.unsubscribe("drawing_event", handleDrawingEvent);
        let cleanupError = null;
        try {
          flushActiveBurst();
        } catch (error) {
          cleanupError = error;
        }
        if (activeSubmitCapture) finishSubmitCapture(activeSubmitCapture, "stopped");
        try {
          flushRoundPendingSave();
        } catch (error) {
          cleanupError || (cleanupError = error);
        }
        activeRound = null;
        if (cleanupError) throw cleanupError;
        return getStats();
      }
    };
  }
  function createTradingViewRemovalSaveController(api, {
    settleQuietMs = 140,
    maxWaitMs = 600,
    eventDiscoveryMs = 250,
    setTimeoutFn = setTimeout,
    clearTimeoutFn = clearTimeout,
    onCallbackError = (error) => {
      throw error;
    }
  } = {}) {
    validateTradingViewApi(api);
    if (!Number.isFinite(settleQuietMs) || settleQuietMs <= 0) {
      throw new Error("删除事件保存合并静默时间无效");
    }
    if (!Number.isFinite(maxWaitMs) || maxWaitMs < settleQuietMs) {
      throw new Error("删除事件保存合并最长等待时间无效");
    }
    if (!Number.isFinite(eventDiscoveryMs) || eventDiscoveryMs < 0) {
      throw new Error("删除事件发现时间无效");
    }
    const sessionSaveChart = api.saveChart;
    const sessionDescriptor = Object.getOwnPropertyDescriptor(api, "saveChart");
    let activeBurst = null;
    let controllerError = null;
    let discoveryTimer = null;
    let finished = false;
    let fullSaveCount = 0;
    let pendingFinalCallbacks = [];
    let removeEventCount = 0;
    let saveRequestCount = 0;
    let synchronousSaveCount = 0;
    let firstRemoveResolve;
    const firstRemove = new Promise((resolve) => {
      firstRemoveResolve = resolve;
    });
    const getStats = () => ({
      fullSaveCount,
      removeEventCount,
      saveRequestCount,
      synchronousSaveCount
    });
    const flushFinalCallbacks = () => {
      if (pendingFinalCallbacks.length === 0) return;
      const callbacks = pendingFinalCallbacks;
      pendingFinalCallbacks = [];
      fullSaveCount += 1;
      deliverSaveCallbacks(api, sessionSaveChart, callbacks, onCallbackError, setTimeoutFn);
    };
    const monitoredSaveChart = function monitoredRemovalSessionSaveChart(...args) {
      synchronousSaveCount += 1;
      flushFinalCallbacks();
      return sessionSaveChart.apply(this, args);
    };
    const clearBurstTimers = (burst) => {
      if (burst.settleTimer !== null) clearTimeoutFn(burst.settleTimer);
      if (burst.maxWaitTimer !== null) clearTimeoutFn(burst.maxWaitTimer);
      burst.settleTimer = null;
      burst.maxWaitTimer = null;
    };
    const finishBurst = () => {
      const burst = activeBurst;
      if (!burst) return;
      clearBurstTimers(burst);
      activeBurst = null;
      if (api.saveChart !== burst.wrapper) {
        controllerError || (controllerError = new Error("图表保存接口在删除事件合并期间发生变化"));
        pendingFinalCallbacks.push(...burst.callbacks);
        burst.callbacks = [];
        burst.resolve();
        return;
      }
      restoreSaveChartMethod(
        api,
        burst.wrapper,
        burst.originalSaveChart,
        burst.originalDescriptor
      );
      pendingFinalCallbacks.push(...burst.callbacks);
      burst.callbacks = [];
      burst.resolve();
    };
    const scheduleBurstSettle = (burst) => {
      if (burst.settleTimer !== null) clearTimeoutFn(burst.settleTimer);
      burst.settleTimer = setTimeoutFn(finishBurst, settleQuietMs);
    };
    const startBurst = () => {
      if (activeBurst) return activeBurst;
      if (api.saveChart !== monitoredSaveChart) {
        controllerError || (controllerError = new Error("图表保存接口正被其他操作占用"));
        return null;
      }
      let resolve;
      const settled = new Promise((settle) => {
        resolve = settle;
      });
      const burst = {
        maxWaitTimer: null,
        originalDescriptor: Object.getOwnPropertyDescriptor(api, "saveChart"),
        originalSaveChart: api.saveChart,
        callbacks: [],
        resolve,
        settleTimer: null,
        settled,
        wrapper: null
      };
      burst.wrapper = function removalSaveBurstWrapper(...args) {
        if (activeBurst !== burst) return sessionSaveChart.apply(this, args);
        saveRequestCount += 1;
        if (!isDefaultSaveCall(api, this, args)) {
          finishBurst();
          flushFinalCallbacks();
          return monitoredSaveChart.apply(this, args);
        }
        burst.callbacks.push(args[0]);
      };
      api.saveChart = burst.wrapper;
      if (api.saveChart !== burst.wrapper) {
        throw new Error("图表保存接口无法启用删除事件合并");
      }
      activeBurst = burst;
      burst.maxWaitTimer = setTimeoutFn(finishBurst, maxWaitMs);
      return burst;
    };
    const handleDrawingEvent = (_drawingId, eventType) => {
      if (finished || eventType !== "remove") return;
      removeEventCount += 1;
      if (removeEventCount === 1) firstRemoveResolve();
      try {
        const burst = startBurst();
        if (burst) scheduleBurstSettle(burst);
      } catch (error) {
        controllerError || (controllerError = error);
      }
    };
    api.subscribe("drawing_event", handleDrawingEvent);
    try {
      api.saveChart = monitoredSaveChart;
      if (api.saveChart !== monitoredSaveChart) {
        throw new Error("图表保存接口无法启用删除事件监视");
      }
    } catch (error) {
      api.unsubscribe("drawing_event", handleDrawingEvent);
      throw error;
    }
    return {
      getStats,
      async finish() {
        if (finished) throw new Error("删除事件保存合并已结束");
        if (removeEventCount === 0 && eventDiscoveryMs > 0) {
          await Promise.race([
            firstRemove,
            new Promise((resolve) => {
              discoveryTimer = setTimeoutFn(resolve, eventDiscoveryMs);
            })
          ]);
        }
        if (discoveryTimer !== null) clearTimeoutFn(discoveryTimer);
        discoveryTimer = null;
        if (activeBurst) await activeBurst.settled;
        finished = true;
        api.unsubscribe("drawing_event", handleDrawingEvent);
        if (api.saveChart === monitoredSaveChart) {
          restoreSaveChartMethod(
            api,
            monitoredSaveChart,
            sessionSaveChart,
            sessionDescriptor
          );
        } else {
          controllerError || (controllerError = new Error("图表保存接口在删除事件监视期间发生变化"));
        }
        flushFinalCallbacks();
        if (controllerError) throw controllerError;
        return getStats();
      }
    };
  }
  async function coalesceChartOrderVisibilitySaves(api, action, options) {
    if (hasOrderLineSaveListener(api)) return action();
    return coalesceTradingViewDrawingSaves(api, action, options);
  }
  async function coalesceTradingViewDrawingSaves(api, action, {
    eventDiscoveryTimeoutMs = 800,
    settleQuietMs = 50,
    timeoutMs = 1800,
    setTimeoutFn = setTimeout,
    clearTimeoutFn = clearTimeout,
    onCallbackError = (error) => {
      throw error;
    }
  } = {}) {
    validateTradingViewApi(api);
    if (typeof action !== "function") throw new Error("图表操作不可用");
    if (!Number.isFinite(eventDiscoveryTimeoutMs) || eventDiscoveryTimeoutMs < 0) {
      throw new Error("图表事件等待时间无效");
    }
    if (!Number.isFinite(settleQuietMs) || settleQuietMs <= 0) {
      throw new Error("图表保存稳定等待时间无效");
    }
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      throw new Error("图表保存超时时间无效");
    }
    const originalSaveChart = api.saveChart;
    const originalDescriptor = Object.getOwnPropertyDescriptor(api, "saveChart");
    let drawingEventCount = 0;
    let saveRequestCount = 0;
    let pendingCallbacks = [];
    let fullSaveCount = 0;
    let actionFinished = false;
    let interceptionFinished = false;
    const failures = [];
    let eventStartResolve;
    let settleResolve;
    let settleReject;
    let eventDiscoveryTimeout = null;
    let settleQuietTimeout = null;
    let waitTimeout = null;
    let subscribed = false;
    const drawingEventsStarted = new Promise((resolve) => {
      eventStartResolve = resolve;
    });
    const burstSettled = new Promise((resolve, reject) => {
      settleResolve = resolve;
      settleReject = reject;
    });
    const scheduleSettleIfReady = () => {
      if (settleQuietTimeout !== null) {
        clearTimeoutFn(settleQuietTimeout);
        settleQuietTimeout = null;
      }
      if (!actionFinished || drawingEventCount === 0 || saveRequestCount < drawingEventCount) {
        return;
      }
      settleQuietTimeout = setTimeoutFn(() => {
        settleQuietTimeout = null;
        settleResolve();
      }, settleQuietMs);
    };
    const handleDrawingEvent = (_drawingId, eventType) => {
      if (IGNORED_DRAWING_EVENT_TYPES.has(eventType)) return;
      drawingEventCount += 1;
      if (drawingEventCount === 1) eventStartResolve();
      scheduleSettleIfReady();
    };
    const flushPendingCallbacks = () => {
      if (pendingCallbacks.length === 0) return;
      const callbacks = pendingCallbacks;
      pendingCallbacks = [];
      fullSaveCount += 1;
      deliverSaveCallbacks(api, originalSaveChart, callbacks, onCallbackError, setTimeoutFn);
    };
    const saveChartWrapper = function coalescedSaveChart(...args) {
      if (interceptionFinished) return originalSaveChart.apply(this, args);
      saveRequestCount += 1;
      if (!isDefaultSaveCall(api, this, args)) {
        const ownsWrapper = api.saveChart === saveChartWrapper;
        if (ownsWrapper) restoreSaveChartMethod(api, saveChartWrapper, originalSaveChart, originalDescriptor);
        try {
          flushPendingCallbacks();
          return originalSaveChart.apply(this, args);
        } finally {
          if (ownsWrapper && api.saveChart === originalSaveChart) api.saveChart = saveChartWrapper;
          scheduleSettleIfReady();
        }
      }
      pendingCallbacks.push(args[0]);
      scheduleSettleIfReady();
    };
    api.subscribe("drawing_event", handleDrawingEvent);
    subscribed = true;
    try {
      api.saveChart = saveChartWrapper;
      if (api.saveChart !== saveChartWrapper) {
        throw new Error("图表保存接口无法临时接管");
      }
    } catch (error) {
      api.unsubscribe("drawing_event", handleDrawingEvent);
      throw error;
    }
    try {
      const actionResult = await action();
      actionFinished = true;
      scheduleSettleIfReady();
      if (drawingEventCount === 0 && eventDiscoveryTimeoutMs > 0) {
        await Promise.race([
          drawingEventsStarted,
          new Promise((resolve) => {
            eventDiscoveryTimeout = setTimeoutFn(resolve, eventDiscoveryTimeoutMs);
          })
        ]);
      }
      if (drawingEventCount > 0) {
        scheduleSettleIfReady();
        waitTimeout = setTimeoutFn(() => {
          if (saveRequestCount < drawingEventCount) {
            settleReject(new Error(
              `图表保存请求数量不一致：预期 ${drawingEventCount}，实际 ${saveRequestCount}`
            ));
            return;
          }
          settleReject(new Error(
            `图表保存未在 ${timeoutMs} 毫秒内完成`
          ));
        }, timeoutMs);
        await burstSettled;
      }
      api.unsubscribe("drawing_event", handleDrawingEvent);
      subscribed = false;
      return {
        actionResult,
        drawingEventCount,
        saveRequestCount,
        fullSaveCount: fullSaveCount + (pendingCallbacks.length > 0 ? 1 : 0)
      };
    } catch (error) {
      failures.push(error);
    } finally {
      if (eventDiscoveryTimeout !== null) clearTimeoutFn(eventDiscoveryTimeout);
      if (settleQuietTimeout !== null) clearTimeoutFn(settleQuietTimeout);
      if (waitTimeout !== null) clearTimeoutFn(waitTimeout);
      if (subscribed) api.unsubscribe("drawing_event", handleDrawingEvent);
      interceptionFinished = true;
      const ownershipChanged = api.saveChart !== saveChartWrapper;
      if (!ownershipChanged) {
        try {
          restoreSaveChartMethod(api, saveChartWrapper, originalSaveChart, originalDescriptor);
        } catch (error) {
          failures.push(error);
        }
      }
      try {
        flushPendingCallbacks();
      } catch (error) {
        failures.push(error);
      }
      if (ownershipChanged) failures.push(new Error("图表保存接口在操作期间发生变化"));
      if (failures.length > 1) throw new AggregateError(failures, "TradingView drawing action and save cleanup failed");
      if (failures.length === 1) throw failures[0];
    }
  }

  // src/shared/tradingview-target.js
  var CHART_ROOT_SELECTOR = ".chart-widget-root";
  function hasVisibleBox(element) {
    if (!element?.getClientRects().length) return false;
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }
  function findBinanceTradingViewTarget(document2) {
    const chartRoots = Array.from(document2.querySelectorAll(CHART_ROOT_SELECTOR)).filter(hasVisibleBox);
    if (!chartRoots.length) return null;
    if (chartRoots.length > 1) {
      throw new Error(`可见图表区域数量异常：${chartRoots.length}`);
    }
    const chartRoot = chartRoots[0];
    const tradingViewApis = Array.from(chartRoot.querySelectorAll("iframe")).map((frame) => frame.contentWindow?.tradingViewApi).filter(Boolean);
    if (!tradingViewApis.length) return null;
    if (tradingViewApis.length > 1) {
      throw new Error(`图表接口数量异常：${tradingViewApis.length}`);
    }
    return { chartRoot, tradingViewApi: tradingViewApis[0] };
  }

  // src/shared/dom-text.js
  function setElementText(element, text) {
    const node = element.firstChild;
    if (node !== null && node === element.lastChild && node.nodeType === node.TEXT_NODE) {
      if (node.data !== text) node.data = text;
      return;
    }
    if (element.textContent !== text) element.textContent = text;
  }

  // src/shared/chart-mutation-owners.js
  var OWNER_SLOT = Symbol.for("jh-userscripts.chart-mutation-owners");
  var VERSION = 1;
  function owners(view) {
    if (view[OWNER_SLOT] === void 0) {
      Object.defineProperty(view, OWNER_SLOT, {
        value: Object.freeze({ version: VERSION, predicates: /* @__PURE__ */ new Map() })
      });
    }
    const record = view[OWNER_SLOT];
    if (record.version !== VERSION || !(record.predicates instanceof Map)) {
      throw new Error("Incompatible chart mutation protocol; update both scripts and reload");
    }
    return record.predicates;
  }
  function registerChartMutationOwner(view, name, predicate) {
    const registry = owners(view);
    if (registry.has(name)) throw new Error("Duplicate chart mutation owner");
    if (typeof predicate !== "function") throw new Error("Chart mutation owner requires a predicate");
    registry.set(name, predicate);
    return () => {
      if (registry.get(name) === predicate) registry.delete(name);
    };
  }

  // src/shared/chart-marker-save-controller.js
  var CONTROLLER_SLOT = Symbol.for("jh-userscripts.chart-marker-save-controller");
  var PROTOCOL_VERSION = 1;
  function readController(api) {
    const record = api[CONTROLLER_SLOT];
    if (record === void 0) return null;
    if (record.version !== PROTOCOL_VERSION || typeof record.controller?.runAfterIdle !== "function") {
      throw new Error("Incompatible TradingView marker save protocol; update both scripts and reload");
    }
    return record.controller;
  }
  function afterTradingViewMarkerSaves(api, action, options) {
    throwIfAborted(options?.signal);
    const controller = readController(api);
    return controller ? controller.runAfterIdle(action, options) : action();
  }

  // src/binance-orderbook-trade/core/depth-profile-book.js
  var DepthProfileSequenceError = class extends Error {
    constructor(message) {
      super(message);
      this.name = "DepthProfileSequenceError";
    }
  };
  var MAX_BUFFERED_UPDATES = 500;
  function assertSymbol(value) {
    if (!isBinanceSymbol(value)) {
      throw new Error("Invalid depth profile symbol");
    }
    return value;
  }
  function assertUpdateId(value, field) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error(`Invalid depth profile ${field}`);
    }
    return value;
  }
  function parseLevels(value, field) {
    if (!Array.isArray(value)) throw new Error(`Invalid depth profile ${field}`);
    return value.map((level) => {
      if (!Array.isArray(level) || level.length < 2) {
        throw new Error(`Invalid depth profile ${field} level`);
      }
      const price = String(level[0]);
      const quantity = String(level[1]);
      const numericPrice = Number(price);
      const numericQuantity = Number(quantity);
      if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
        throw new Error(`Invalid depth profile ${field} price`);
      }
      if (!Number.isFinite(numericQuantity) || numericQuantity < 0) {
        throw new Error(`Invalid depth profile ${field} quantity`);
      }
      return [price, quantity];
    });
  }
  function parseSnapshot(payload, symbol) {
    if (!payload || typeof payload !== "object") {
      throw new Error("Invalid depth profile snapshot");
    }
    return {
      lastUpdateId: assertUpdateId(payload.lastUpdateId, "snapshot update id"),
      bids: parseLevels(payload.bids, "snapshot bids"),
      asks: parseLevels(payload.asks, "snapshot asks"),
      symbol: assertSymbol(symbol)
    };
  }
  function parseUpdate(payload, symbol) {
    if (!payload || typeof payload !== "object" || payload.e !== "depthUpdate") {
      throw new Error("Invalid depth profile update");
    }
    if (payload.s !== symbol) {
      throw new Error(`Depth profile symbol mismatch: expected ${symbol}, received ${payload.s}`);
    }
    if (payload.st !== void 0 && payload.st !== 1) {
      throw new Error(`Depth profile received non-USD-M data: ${payload.st}`);
    }
    const firstUpdateId = assertUpdateId(payload.U, "first update id");
    const finalUpdateId = assertUpdateId(payload.u, "final update id");
    if (firstUpdateId > finalUpdateId) {
      throw new Error("Invalid depth profile update id range");
    }
    return {
      firstUpdateId,
      finalUpdateId,
      previousFinalUpdateId: assertUpdateId(payload.pu, "previous final update id"),
      bids: parseLevels(payload.b, "bid updates"),
      asks: parseLevels(payload.a, "ask updates")
    };
  }
  function replaceLevels(target, levels) {
    target.clear();
    for (const [price, quantity] of levels) {
      if (Number(quantity) > 0) target.set(price, quantity);
    }
  }
  function applyLevels(target, levels) {
    for (const [price, quantity] of levels) {
      if (Number(quantity) === 0) target.delete(price);
      else target.set(price, quantity);
    }
  }
  function applyUpdate(book, update, { first = false } = {}) {
    if (!first && update.finalUpdateId <= book.previousFinalUpdateId) return;
    if (!first && update.previousFinalUpdateId !== book.previousFinalUpdateId) {
      throw new DepthProfileSequenceError(
        `Depth update sequence gap: expected pu ${book.previousFinalUpdateId}, received ${update.previousFinalUpdateId}`
      );
    }
    applyLevels(book.bids, update.bids);
    applyLevels(book.asks, update.asks);
    book.previousFinalUpdateId = update.finalUpdateId;
    book.ready = true;
  }
  function createDepthProfileBook(symbol) {
    return {
      symbol: assertSymbol(symbol),
      bids: /* @__PURE__ */ new Map(),
      asks: /* @__PURE__ */ new Map(),
      bufferedUpdates: [],
      snapshotUpdateId: null,
      previousFinalUpdateId: null,
      ready: false
    };
  }
  function pushDepthProfileUpdate(book, payload) {
    const update = parseUpdate(payload, book.symbol);
    if (book.snapshotUpdateId === null || !book.ready) {
      book.bufferedUpdates.push(update);
      if (book.bufferedUpdates.length > MAX_BUFFERED_UPDATES) {
        throw new DepthProfileSequenceError("Depth update buffer exceeded its limit");
      }
      if (book.snapshotUpdateId !== null) applyBufferedUpdates(book);
      return book.ready;
    }
    applyUpdate(book, update);
    return true;
  }
  function applyBufferedUpdates(book) {
    const eligibleUpdates = book.bufferedUpdates.filter(
      (update) => update.finalUpdateId >= book.snapshotUpdateId
    );
    if (!eligibleUpdates.length) {
      book.bufferedUpdates = [];
      return false;
    }
    const firstIndex = eligibleUpdates.findIndex(
      (update) => update.firstUpdateId <= book.snapshotUpdateId && update.finalUpdateId >= book.snapshotUpdateId || update.previousFinalUpdateId === book.snapshotUpdateId
    );
    if (firstIndex < 0) {
      const first = eligibleUpdates[0];
      if (first.firstUpdateId > book.snapshotUpdateId) {
        throw new DepthProfileSequenceError(
          `Depth snapshot gap: snapshot ${book.snapshotUpdateId}, first update ${first.firstUpdateId}`
        );
      }
      book.bufferedUpdates = eligibleUpdates;
      return false;
    }
    const updates = eligibleUpdates.slice(firstIndex);
    applyUpdate(book, updates[0], { first: true });
    for (const update of updates.slice(1)) applyUpdate(book, update);
    book.bufferedUpdates = [];
    return true;
  }
  function applyDepthProfileSnapshot(book, payload) {
    const snapshot = parseSnapshot(payload, book.symbol);
    replaceLevels(book.bids, snapshot.bids);
    replaceLevels(book.asks, snapshot.asks);
    book.snapshotUpdateId = snapshot.lastUpdateId;
    book.previousFinalUpdateId = null;
    book.ready = false;
    return applyBufferedUpdates(book);
  }
  function toSortedLevels(levels, direction) {
    const sorted = [];
    for (const [price, quantity] of levels) {
      const numericPrice = Number(price);
      const numericQuantity = Number(quantity);
      if (Number.isFinite(numericPrice) && Number.isFinite(numericQuantity)) {
        sorted.push({ price: numericPrice, quantity: numericQuantity });
      }
    }
    return sorted.sort((left, right) => direction * (left.price - right.price));
  }
  function addCumulativeQuantity(levels) {
    let cumulative = 0;
    for (const level of levels) {
      cumulative += level.quantity;
      level.cumulative = cumulative;
    }
    return levels;
  }
  function buildDepthProfile(book) {
    if (!book.ready) throw new Error("Depth profile book is not ready");
    const bids = addCumulativeQuantity(toSortedLevels(book.bids, -1));
    const asks = addCumulativeQuantity(toSortedLevels(book.asks, 1));
    if (!bids.length || !asks.length) throw new Error("Depth profile requires bids and asks");
    const midPrice = (bids[0].price + asks[0].price) / 2;
    const furthestDistance = Math.max(
      midPrice - bids[bids.length - 1].price,
      asks[asks.length - 1].price - midPrice
    );
    if (!(furthestDistance > 0)) throw new Error("Depth profile price range is empty");
    const maxCumulative = Math.max(
      bids[bids.length - 1].cumulative,
      asks[asks.length - 1].cumulative
    );
    if (!(maxCumulative > 0)) throw new Error("Depth profile quantity range is empty");
    return {
      symbol: book.symbol,
      midPrice,
      minPrice: midPrice - furthestDistance,
      maxPrice: midPrice + furthestDistance,
      maxCumulative,
      bids,
      asks
    };
  }

  // src/binance-orderbook-trade/core/binance-native-depth-source.js
  var NATIVE_RPI_DEPTH_PATH = "/fapi/v1/rpiDepth";
  var NATIVE_RPI_DEPTH_LIMIT = "1000";
  var NATIVE_RPI_STREAM_PATTERN = new RegExp(`^([${BINANCE_SYMBOL_CHARACTERS}]+)@rpiDepth@500ms$`, "u");
  function assertFunction(value, field) {
    if (typeof value !== "function") throw new Error(`Invalid native depth ${field}`);
    return value;
  }
  function assertSymbol2(value) {
    if (!isBinanceSymbol(value)) {
      throw new Error("Invalid native depth symbol");
    }
    return value;
  }
  function resolveRequestUrl(input, baseUrl) {
    if (typeof input === "string") return new URL(input, baseUrl);
    if (input && typeof input === "object" && typeof input.url === "string") {
      return new URL(input.url, baseUrl);
    }
    return null;
  }
  function resolveNativeSnapshotSymbol(input, baseUrl) {
    const url = resolveRequestUrl(input, baseUrl);
    if (!url || url.pathname !== NATIVE_RPI_DEPTH_PATH) return null;
    const symbol = assertSymbol2(url.searchParams.get("symbol"));
    if (url.searchParams.get("limit") !== NATIVE_RPI_DEPTH_LIMIT) {
      return {
        symbol,
        error: new Error("Invalid Binance native RPI depth snapshot limit")
      };
    }
    return { symbol, error: null };
  }
  function createRecord(symbol) {
    return {
      symbol,
      book: createDepthProfileBook(symbol),
      snapshotRequest: null,
      awaitingSupportedSnapshot: false,
      profile: null,
      profileUpdateId: null,
      profileBuildCount: 0,
      pendingFrame: null,
      status: { symbol, status: "connecting", detail: "" },
      subscribers: /* @__PURE__ */ new Set()
    };
  }
  function installBinanceNativeDepthSource(globalObject) {
    if (!globalObject || typeof globalObject !== "object") {
      throw new Error("Invalid native depth global object");
    }
    const nativeFetch = assertFunction(globalObject.fetch, "fetch function");
    const NativeWebSocket = assertFunction(globalObject.WebSocket, "WebSocket constructor");
    const nativeSocketAddEventListener = assertFunction(
      NativeWebSocket.prototype?.addEventListener,
      "WebSocket event listener"
    );
    const baseUrl = globalObject.location?.href;
    if (typeof baseUrl !== "string") throw new Error("Invalid native depth page URL");
    const requestFrame = assertFunction(globalObject.requestAnimationFrame, "animation frame request");
    const cancelFrame = assertFunction(globalObject.cancelAnimationFrame, "animation frame cancellation");
    const records = /* @__PURE__ */ new Map();
    const socketSymbols = /* @__PURE__ */ new WeakMap();
    let restored = false;
    function ensureRecord(symbol) {
      const normalizedSymbol = assertSymbol2(symbol);
      let record = records.get(normalizedSymbol);
      if (!record) {
        record = createRecord(normalizedSymbol);
        records.set(normalizedSymbol, record);
      }
      return record;
    }
    function notifyStatus(record, status, detail = "") {
      record.status = { symbol: record.symbol, status, detail };
      for (const subscriber of record.subscribers) subscriber.onStatus(record.status);
    }
    function notifyProfile(record, profile) {
      record.profile = profile;
      for (const subscriber of record.subscribers) {
        if (subscriber.profile === profile) continue;
        subscriber.profile = profile;
        subscriber.onProfile(profile);
      }
      notifyStatus(record, "ready");
    }
    function cancelPendingProfile(record) {
      if (record.pendingFrame === null) return;
      Reflect.apply(cancelFrame, globalObject, [record.pendingFrame]);
      record.pendingFrame = null;
    }
    function clearProfile(record) {
      record.profile = null;
      record.profileUpdateId = null;
    }
    function materializeProfile(record) {
      record.profileBuildCount += 1;
      record.profile = buildDepthProfile(record.book);
      record.profileUpdateId = record.book.previousFinalUpdateId;
      return record.profile;
    }
    function publishCurrentBook(record) {
      clearProfile(record);
      if (record.subscribers.size === 0) {
        notifyStatus(record, "ready");
        return;
      }
      if (record.pendingFrame !== null) return;
      record.pendingFrame = Reflect.apply(requestFrame, globalObject, [() => {
        record.pendingFrame = null;
        try {
          notifyProfile(record, record.profile || materializeProfile(record));
        } catch (error) {
          failRecord(record, error);
        }
      }]);
    }
    function failRecord(record, error) {
      cancelPendingProfile(record);
      clearProfile(record);
      notifyStatus(record, "failed", error?.message || String(error));
    }
    function failRecordSequence(record, error) {
      if (!(error instanceof DepthProfileSequenceError)) {
        failRecord(record, error);
        return;
      }
      cancelPendingProfile(record);
      clearProfile(record);
      record.book = createDepthProfileBook(record.symbol);
      notifyStatus(record, "resyncing", error.message);
    }
    function beginSnapshot(symbol) {
      const record = ensureRecord(symbol);
      cancelPendingProfile(record);
      record.book = createDepthProfileBook(symbol);
      record.snapshotRequest = {};
      record.awaitingSupportedSnapshot = false;
      clearProfile(record);
      notifyStatus(record, "synchronizing");
      for (const [otherSymbol, otherRecord] of records) {
        if (otherSymbol !== symbol && otherRecord.subscribers.size === 0) records.delete(otherSymbol);
      }
      return { record, request: record.snapshotRequest };
    }
    function isLatestSnapshot({ record, request }) {
      return !restored && records.get(record.symbol) === record && record.snapshotRequest === request;
    }
    function acceptSnapshot(snapshot, payload) {
      if (!isLatestSnapshot(snapshot)) return;
      const { record } = snapshot;
      try {
        const ready = applyDepthProfileSnapshot(record.book, payload);
        if (ready) publishCurrentBook(record);
        else notifyStatus(record, "synchronizing");
      } catch (error) {
        failRecordSequence(record, error);
      }
    }
    function acceptUpdate(symbol, payload) {
      if (restored) return;
      const record = ensureRecord(symbol);
      if (record.awaitingSupportedSnapshot) return;
      try {
        const previousUpdateId = record.book.previousFinalUpdateId;
        const ready = pushDepthProfileUpdate(record.book, payload);
        if (ready && record.status.status === "ready" && record.book.previousFinalUpdateId === previousUpdateId) return;
        if (ready) publishCurrentBook(record);
        else notifyStatus(record, "synchronizing");
      } catch (error) {
        failRecordSequence(record, error);
      }
    }
    function failAll(error) {
      for (const record of records.values()) failRecord(record, error);
    }
    function observeSocket(socket) {
      const symbols = /* @__PURE__ */ new Set();
      socketSymbols.set(socket, symbols);
      Reflect.apply(nativeSocketAddEventListener, socket, ["message", (event) => {
        if (restored || typeof event?.data !== "string" || !event.data.includes("@rpiDepth@500ms")) {
          return;
        }
        let envelope;
        try {
          envelope = JSON.parse(event.data);
          const match = NATIVE_RPI_STREAM_PATTERN.exec(envelope?.stream);
          if (!match || match[0] !== envelope.stream || match[1] !== match[1].toLowerCase() || !envelope.data || typeof envelope.data !== "object") {
            throw new Error("Invalid Binance native RPI depth message");
          }
          const symbol = assertSymbol2(match[1].toUpperCase());
          symbols.add(symbol);
          acceptUpdate(symbol, envelope.data);
        } catch (error) {
          failAll(error);
        }
      }]);
      Reflect.apply(nativeSocketAddEventListener, socket, ["close", () => {
        if (restored) return;
        for (const symbol of socketSymbols.get(socket) || []) {
          const record = records.get(symbol);
          if (record && !record.awaitingSupportedSnapshot) {
            cancelPendingProfile(record);
            clearProfile(record);
            notifyStatus(record, "reconnecting", "Binance native depth socket closed");
          }
        }
      }]);
    }
    const observedFetch = new Proxy(nativeFetch, {
      apply(target, receiver, args) {
        if (restored) return Reflect.apply(target, receiver, args);
        let observation = null;
        try {
          observation = resolveNativeSnapshotSymbol(args[0], baseUrl);
        } catch (error) {
          failAll(error);
        }
        const symbol = observation?.symbol || null;
        let snapshot = null;
        if (observation?.error) {
          const record = ensureRecord(symbol);
          record.snapshotRequest = {};
          record.book = createDepthProfileBook(symbol);
          record.awaitingSupportedSnapshot = true;
          failRecord(record, observation.error);
        } else if (symbol) snapshot = beginSnapshot(symbol);
        let result;
        try {
          result = Reflect.apply(target, receiver, args);
        } catch (error) {
          if (symbol) failRecord(ensureRecord(symbol), error);
          throw error;
        }
        if (snapshot) {
          Promise.resolve(result).then((response) => {
            if (!response?.ok) {
              throw new Error(`Binance native RPI depth snapshot HTTP ${response?.status}`);
            }
            return response.clone().json();
          }).then(
            (payload) => acceptSnapshot(snapshot, payload),
            (error) => {
              if (isLatestSnapshot(snapshot)) failRecord(snapshot.record, error);
            }
          );
        }
        return result;
      }
    });
    const ObservedWebSocket = new Proxy(NativeWebSocket, {
      construct(target, args, newTarget) {
        const socket = Reflect.construct(target, args, newTarget);
        if (!restored) observeSocket(socket);
        return socket;
      }
    });
    globalObject.fetch = observedFetch;
    globalObject.WebSocket = ObservedWebSocket;
    return {
      subscribe(options) {
        if (restored) throw new Error("Binance native depth source has been restored");
        const {
          symbol,
          onProfile,
          onStatus
        } = options || {};
        const record = ensureRecord(symbol);
        const subscriber = {
          onProfile: assertFunction(onProfile, "profile listener"),
          onStatus: assertFunction(onStatus, "status listener"),
          profile: null
        };
        if ((record.status.status === "ready" || record.pendingFrame !== null) && record.profile === null) {
          try {
            materializeProfile(record);
            record.status = { symbol: record.symbol, status: "ready", detail: "" };
          } catch (error) {
            failRecord(record, error);
          }
        }
        record.subscribers.add(subscriber);
        subscriber.onStatus(record.status);
        if (record.profile) {
          subscriber.profile = record.profile;
          subscriber.onProfile(record.profile);
        }
        return () => {
          const removed = record.subscribers.delete(subscriber);
          if (record.subscribers.size === 0) {
            if (record.pendingFrame !== null) notifyStatus(record, "ready");
            cancelPendingProfile(record);
            clearProfile(record);
          }
          return removed;
        };
      },
      getState(symbol) {
        const record = records.get(assertSymbol2(symbol));
        if (!record) return null;
        return {
          status: record.status,
          bidCount: record.profile?.bids.length || 0,
          askCount: record.profile?.asks.length || 0,
          minPrice: record.profile?.minPrice ?? null,
          maxPrice: record.profile?.maxPrice ?? null,
          bookBidCount: record.book.bids.size,
          bookAskCount: record.book.asks.size,
          subscriberCount: record.subscribers.size,
          profileUpdateId: record.profileUpdateId,
          profileBuildCount: record.profileBuildCount
        };
      },
      restore() {
        if (restored) return;
        restored = true;
        for (const record of records.values()) cancelPendingProfile(record);
        if (globalObject.fetch === observedFetch) globalObject.fetch = nativeFetch;
        if (globalObject.WebSocket === ObservedWebSocket) globalObject.WebSocket = NativeWebSocket;
        records.clear();
      }
    };
  }

  // src/binance-orderbook-trade/core/depth-profile-session.js
  function assertFunction2(value, field) {
    if (typeof value !== "function") throw new Error(`Invalid depth profile ${field}`);
    return value;
  }
  function assertSymbol3(value) {
    if (!isBinanceSymbol(value)) {
      throw new Error("Invalid depth profile session symbol");
    }
    return value;
  }
  function createDepthProfileSession(options) {
    const {
      symbol,
      source,
      onProfile,
      onStatus
    } = options || {};
    const normalizedSymbol = assertSymbol3(symbol);
    if (!source || typeof source !== "object") throw new Error("Invalid depth profile source");
    const subscribe = assertFunction2(source.subscribe, "source subscriber");
    const profileListener = assertFunction2(onProfile, "profile listener");
    const statusListener = assertFunction2(onStatus, "status listener");
    let active = false;
    let unsubscribe = null;
    function assertMatchingSymbol(value, field) {
      if (value?.symbol !== normalizedSymbol) {
        throw new Error(
          `Depth profile ${field} symbol mismatch: expected ${normalizedSymbol}, received ${value?.symbol}`
        );
      }
    }
    return {
      symbol: normalizedSymbol,
      start() {
        if (active) throw new Error("Depth profile session already started");
        active = true;
        statusListener({ symbol: normalizedSymbol, status: "connecting", detail: "" });
        unsubscribe = Reflect.apply(subscribe, source, [{
          symbol: normalizedSymbol,
          onProfile(profile) {
            if (!active) return;
            assertMatchingSymbol(profile, "profile");
            profileListener(profile);
          },
          onStatus(status) {
            if (!active) return;
            assertMatchingSymbol(status, "status");
            statusListener(status);
          }
        }]);
        assertFunction2(unsubscribe, "unsubscribe function");
      },
      stop() {
        if (!active) return;
        active = false;
        const stopSubscription = unsubscribe;
        unsubscribe = null;
        stopSubscription?.();
      },
      isActive() {
        return active;
      }
    };
  }

  // src/binance-orderbook-trade/dom/depth-profile.js
  var DEPTH_PROFILE_ID = "jh-binance-depth-profile";
  var STYLE_ID = "jh-binance-depth-profile-style";
  var CHART_ROOT_SELECTOR2 = ".chart-widget-root";
  var PRICE_AXIS_SELECTOR = ".chart-markup-table.price-axis-container";
  var PRICE_COORDINATE_SEARCH_STEPS = 13;
  var GEOMETRY_TOLERANCE_PX = 1;
  var DEPTH_LABEL_MAX_WIDTH = 88;
  var DEPTH_LABEL_HEIGHT = 16;
  var DEPTH_LABEL_PADDING = 3;
  var DEPTH_LABEL_GAP = 2;
  var DEPTH_LABEL_MIN_STEP = 8;
  var DEPTH_LABELS_PER_SIDE = 2;
  var DEPTH_QUANTITY_FORMAT = new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumSignificantDigits: 3,
    useGrouping: false
  });
  function hasVisibleBox2(element) {
    if (!element?.getClientRects().length) return false;
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }
  function findDepthProfileHost(document2) {
    const chartRoots = Array.from(document2.querySelectorAll(CHART_ROOT_SELECTOR2)).filter(hasVisibleBox2);
    if (!chartRoots.length) return null;
    if (chartRoots.length > 1) {
      throw new Error(`Visible chart root count is invalid: ${chartRoots.length}`);
    }
    const chartRoot = chartRoots[0];
    const frames = Array.from(chartRoot.querySelectorAll("iframe")).filter(hasVisibleBox2);
    if (frames.length > 1) {
      throw new Error(`Visible chart frame count is invalid: ${frames.length}`);
    }
    if (!frames.length) return null;
    const frame = frames[0];
    const host = frame.parentElement?.parentElement;
    if (!host || !chartRoot.contains(host)) {
      throw new Error("Visible chart frame host is invalid");
    }
    return { chartRoot, frame, host };
  }
  function getTradingViewDepthProfileGeometry(frame) {
    const chart = frame?.contentWindow?.tradingViewApi?.activeChart?.();
    if (!chart) return null;
    if (typeof chart.hasModel !== "function" || !chart.hasModel()) return null;
    const panes = chart.getPanes?.();
    if (!Array.isArray(panes) || !panes.length) return null;
    const height = Number(panes[0]?.getHeight?.());
    const scale = panes[0]?.getMainSourcePriceScale?.();
    if (!(height > 0) || !scale) return null;
    if (typeof scale.coordinateToPrice !== "function" || typeof scale.getVisiblePriceRange !== "function" || typeof scale.getMode !== "function" || typeof scale.isInverted !== "function") return null;
    const viewportWidth = Number(frame.contentWindow.innerWidth);
    if (!Number.isFinite(viewportWidth) || !(viewportWidth > 0)) return null;
    const priceAxisRects = Array.from(
      frame.contentDocument.querySelectorAll(PRICE_AXIS_SELECTOR),
      (element) => element.getBoundingClientRect()
    ).filter((rect) => rect.width > 0 && rect.height > 0 && Math.abs(rect.top) <= GEOMETRY_TOLERANCE_PX && Math.abs(rect.height - height) <= GEOMETRY_TOLERANCE_PX && Math.abs(rect.right - viewportWidth) <= GEOMETRY_TOLERANCE_PX);
    if (priceAxisRects.length !== 1) return null;
    const rightInset = Number(priceAxisRects[0].width);
    if (!Number.isFinite(rightInset) || !(rightInset > 0)) return null;
    const visibleRange = scale.getVisiblePriceRange();
    const mode = scale.getMode();
    const inverted = scale.isInverted();
    const coordinatePriceCache = /* @__PURE__ */ new Map();
    function readCoordinatePrice(coordinate) {
      if (!coordinatePriceCache.has(coordinate)) {
        coordinatePriceCache.set(coordinate, Number(scale.coordinateToPrice(coordinate)));
      }
      return coordinatePriceCache.get(coordinate);
    }
    const sampledPrices = [0, height / 4, height / 2, height * 3 / 4, height].map(readCoordinatePrice);
    const [topPrice, , , , bottomPrice] = sampledPrices;
    if (!visibleRange || !Number.isFinite(Number(visibleRange.from)) || !Number.isFinite(Number(visibleRange.to)) || !Number.isInteger(mode) || typeof inverted !== "boolean" || !Number.isFinite(topPrice) || !Number.isFinite(bottomPrice) || topPrice === bottomPrice) return null;
    const minPrice = Math.min(topPrice, bottomPrice);
    const maxPrice = Math.max(topPrice, bottomPrice);
    const descendsWithY = topPrice > bottomPrice;
    if (sampledPrices.some((price, index) => !Number.isFinite(price) || index > 0 && (descendsWithY ? price >= sampledPrices[index - 1] : price <= sampledPrices[index - 1]))) return null;
    return {
      top: 0,
      height,
      rightInset,
      minPrice,
      maxPrice,
      mode,
      inverted,
      priceToCoordinate(price) {
        if (!Number.isFinite(price) || price < minPrice || price > maxPrice) return null;
        if (price === topPrice) return 0;
        if (price === bottomPrice) return height;
        let low = 0;
        let high = height;
        for (let index = 0; index < PRICE_COORDINATE_SEARCH_STEPS; index += 1) {
          const middle = (low + high) / 2;
          const middlePrice = readCoordinatePrice(middle);
          if (!Number.isFinite(middlePrice)) {
            throw new Error("TradingView price coordinate is invalid");
          }
          if (descendsWithY ? middlePrice > price : middlePrice < price) low = middle;
          else high = middle;
        }
        return (low + high) / 2;
      }
    };
  }
  function installStyle(document2) {
    if (document2.getElementById(STYLE_ID)) return;
    const style = document2.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
    #${DEPTH_PROFILE_ID} {
      --jh-depth-label-background: var(--color-BasicBg);
      --jh-depth-label-color: var(--color-SecondaryText);
      position: absolute;
      z-index: 3;
      top: 0;
      right: 0;
      bottom: auto;
      height: 0;
      width: 132px;
      overflow: visible;
      pointer-events: none;
      font-family: BinancePlex, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
    }
    #${DEPTH_PROFILE_ID} .jh-depth-profile-canvas {
      display: block;
      width: 100%;
      height: 100%;
      background: transparent;
      pointer-events: none;
    }
    #${DEPTH_PROFILE_ID}[data-expanded="false"] .jh-depth-profile-canvas {
      display: none;
    }
    #${DEPTH_PROFILE_ID} .jh-depth-profile-toggle {
      position: absolute;
      z-index: 2;
      top: 8px;
      right: 4px;
      box-sizing: border-box;
      width: 24px;
      height: 24px;
      padding: 0;
      border: 1px solid var(--color-InputLine);
      border-radius: 6px;
      background: color-mix(in srgb, var(--color-BasicBg) 88%, transparent);
      color: var(--color-SecondaryText);
      font-size: 12px;
      line-height: 22px;
      text-align: center;
      cursor: pointer;
      pointer-events: auto;
    }
    #${DEPTH_PROFILE_ID}[data-expanded="false"] {
      width: 28px;
    }
    #${DEPTH_PROFILE_ID} .jh-depth-profile-status {
      position: absolute;
      right: 4px;
      bottom: 8px;
      max-width: 124px;
      padding: 3px 6px;
      overflow: hidden;
      border-radius: 4px;
      background: color-mix(in srgb, var(--color-BasicBg) 90%, transparent);
      color: var(--color-TertiaryText);
      font-size: 10px;
      line-height: 14px;
      text-overflow: ellipsis;
      white-space: nowrap;
      pointer-events: none;
    }
    #${DEPTH_PROFILE_ID} .jh-depth-profile-status:empty,
    #${DEPTH_PROFILE_ID}[data-expanded="false"] .jh-depth-profile-status {
      display: none;
    }
  `;
    (document2.head || document2.documentElement).appendChild(style);
  }
  function ensureDepthProfileView(document2, host, { onToggle }) {
    if (!(host instanceof document2.defaultView.Element)) {
      throw new Error("Invalid depth profile host");
    }
    if (typeof onToggle !== "function") throw new Error("Invalid depth profile toggle listener");
    const existing = document2.getElementById(DEPTH_PROFILE_ID);
    if (existing && existing.parentElement === host) return existing;
    existing?.remove();
    installStyle(document2);
    const root = document2.createElement("div");
    root.id = DEPTH_PROFILE_ID;
    root.dataset.expanded = "true";
    const canvas = document2.createElement("canvas");
    canvas.className = "jh-depth-profile-canvas";
    canvas.setAttribute("aria-hidden", "true");
    root.appendChild(canvas);
    const toggle = document2.createElement("button");
    toggle.type = "button";
    toggle.className = "jh-depth-profile-toggle";
    toggle.dataset.depthProfileToggle = "true";
    toggle.addEventListener("click", onToggle);
    root.appendChild(toggle);
    const status = document2.createElement("div");
    status.className = "jh-depth-profile-status";
    status.setAttribute("aria-live", "polite");
    root.appendChild(status);
    host.appendChild(root);
    return root;
  }
  function setDepthProfileViewState(root, {
    expanded,
    expandedLabel,
    collapsedLabel,
    status = "",
    statusTitle = status
  }) {
    const toggle = root.querySelector("[data-depth-profile-toggle]");
    const statusElement = root.querySelector(".jh-depth-profile-status");
    const expandedValue = String(expanded);
    const toggleText = expanded ? "−" : collapsedLabel;
    const toggleTitle = expanded ? expandedLabel : collapsedLabel;
    if (root.dataset.expanded !== expandedValue) root.dataset.expanded = expandedValue;
    setElementText(toggle, toggleText);
    if (toggle.title !== toggleTitle) toggle.title = toggleTitle;
    if (toggle.getAttribute("aria-label") !== toggleTitle) {
      toggle.setAttribute("aria-label", toggleTitle);
    }
    if (toggle.getAttribute("aria-pressed") !== expandedValue) {
      toggle.setAttribute("aria-pressed", expandedValue);
    }
    setElementText(statusElement, status);
    if (statusElement.title !== statusTitle) statusElement.title = statusTitle;
  }
  function setDepthProfileGeometry(root, geometry) {
    const top2 = `${geometry.top}px`;
    const height = `${geometry.height}px`;
    const right = `${geometry.rightInset}px`;
    if (root.style.top !== top2) root.style.top = top2;
    if (root.style.height !== height) root.style.height = height;
    if (root.style.right !== right) root.style.right = right;
  }
  function bucketVisibleLevels(levels, geometry) {
    const lastRow = Math.max(0, Math.ceil(geometry.height) - 1);
    const buckets = /* @__PURE__ */ new Map();
    for (const level of levels) {
      const coordinate = geometry.priceToCoordinate(level.price);
      if (!Number.isFinite(coordinate)) continue;
      const y = Math.max(0, Math.min(lastRow, Math.round(coordinate)));
      const current = buckets.get(y);
      if (!current) {
        buckets.set(y, { ...level, y, minPrice: level.price, maxPrice: level.price });
        continue;
      }
      current.quantity += level.quantity;
      current.minPrice = Math.min(current.minPrice, level.price);
      current.maxPrice = Math.max(current.maxPrice, level.price);
      if (level.cumulative > current.cumulative) {
        current.price = level.price;
        current.cumulative = level.cumulative;
      }
    }
    return [...buckets.values()].sort((left, right) => left.y - right.y);
  }
  function drawSide(context, levels, maxVisibleCumulative, width, color) {
    if (!levels.length) return;
    context.fillStyle = color;
    for (const level of levels) {
      const barWidth = level.cumulative / maxVisibleCumulative * width;
      context.fillRect(width - barWidth, level.y, barWidth, 1);
    }
  }
  function getMaxVisibleCumulative(...levelGroups) {
    let maximum = 0;
    for (const levels of levelGroups) {
      for (const level of levels) maximum = Math.max(maximum, level.cumulative);
    }
    return maximum;
  }
  function depthLabelBoxesOverlap(left, right) {
    return left.x < right.x + right.width + DEPTH_LABEL_GAP && left.x + left.width + DEPTH_LABEL_GAP > right.x && left.y < right.y + right.height + DEPTH_LABEL_GAP && left.y + left.height + DEPTH_LABEL_GAP > right.y;
  }
  function depthLabelObstacles(root, canvasRect) {
    const controls = [root.querySelector("[data-depth-profile-toggle]")];
    const status = root.querySelector(".jh-depth-profile-status");
    if (status.textContent) controls.push(status);
    return controls.map((element) => element.getBoundingClientRect()).filter((rect) => rect.width > 0 && rect.height > 0).map((rect) => ({
      x: rect.left - canvasRect.left,
      y: rect.top - canvasRect.top,
      width: rect.width,
      height: rect.height
    }));
  }
  function drawDepthLabels(root, context, {
    asks,
    bids,
    maxVisibleCumulative,
    rect,
    inverted,
    currentPriceY
  }) {
    const candidates = [
      ...asks.map((level) => ({ ...level, side: "ask" })),
      ...bids.map((level) => ({ ...level, side: "bid" }))
    ].filter((level) => level.quantity / maxVisibleCumulative * rect.width >= DEPTH_LABEL_MIN_STEP).sort((left, right) => right.quantity - left.quantity || left.minPrice - right.minPrice);
    if (!candidates.length) return;
    const style = root.ownerDocument.defaultView.getComputedStyle(root);
    const background = style.getPropertyValue("--jh-depth-label-background").trim();
    const color = style.getPropertyValue("--jh-depth-label-color").trim();
    const occupied = depthLabelObstacles(root, rect);
    const counts = { ask: 0, bid: 0 };
    const maxWidth = Math.min(DEPTH_LABEL_MAX_WIDTH, rect.width - 2);
    context.save();
    context.font = `11px ${style.fontFamily}`;
    context.textAlign = "left";
    context.textBaseline = "middle";
    for (const level of candidates) {
      if (counts[level.side] === DEPTH_LABELS_PER_SIDE) continue;
      const quantity = DEPTH_QUANTITY_FORMAT.format(level.quantity);
      const price = level.minPrice === level.maxPrice ? String(level.minPrice) : `${level.minPrice}–${level.maxPrice}`;
      let text = `${price} · ${quantity}`;
      let width = Math.ceil(context.measureText(text).width) + DEPTH_LABEL_PADDING * 2;
      if (width > maxWidth) {
        text = quantity;
        width = Math.ceil(context.measureText(text).width) + DEPTH_LABEL_PADDING * 2;
      }
      if (width > maxWidth) continue;
      const above = level.side === "ask" ? !inverted : inverted;
      const y = above ? level.y - DEPTH_LABEL_HEIGHT - DEPTH_LABEL_GAP : level.y + DEPTH_LABEL_GAP;
      if (y < 0 || y + DEPTH_LABEL_HEIGHT > rect.height) continue;
      if (Number.isFinite(currentPriceY) && currentPriceY >= y - DEPTH_LABEL_GAP && currentPriceY <= y + DEPTH_LABEL_HEIGHT + DEPTH_LABEL_GAP) continue;
      const edge = rect.width * (1 - level.cumulative / maxVisibleCumulative);
      const x = Math.max(1, Math.min(edge + DEPTH_LABEL_GAP, rect.width - width - 1));
      const box = { x, y, width, height: DEPTH_LABEL_HEIGHT };
      if (occupied.some((other) => depthLabelBoxesOverlap(box, other))) continue;
      context.fillStyle = background;
      context.fillRect(x, y, width, DEPTH_LABEL_HEIGHT);
      context.fillStyle = color;
      context.fillText(text, x + DEPTH_LABEL_PADDING, y + DEPTH_LABEL_HEIGHT / 2);
      occupied.push(box);
      counts[level.side] += 1;
    }
    context.restore();
  }
  function renderDepthProfile(root, profile, geometry, currentPrice) {
    setDepthProfileGeometry(root, geometry);
    const canvas = root.querySelector(".jh-depth-profile-canvas");
    const rect = canvas.getBoundingClientRect();
    if (!(rect.width > 0) || !(rect.height > 0)) return false;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Depth profile canvas context is unavailable");
    const devicePixelRatio = root.ownerDocument.defaultView.devicePixelRatio || 1;
    const pixelWidth = Math.max(1, Math.round(rect.width * devicePixelRatio));
    const pixelHeight = Math.max(1, Math.round(rect.height * devicePixelRatio));
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    context.clearRect(0, 0, rect.width, rect.height);
    const asks = bucketVisibleLevels(profile.asks, geometry);
    const bids = bucketVisibleLevels(profile.bids, geometry);
    const maxVisibleCumulative = getMaxVisibleCumulative(asks, bids);
    if (maxVisibleCumulative > 0) {
      drawSide(context, asks, maxVisibleCumulative, rect.width, readBinanceThemeColor(root, "--color-Sell"));
      drawSide(context, bids, maxVisibleCumulative, rect.width, readBinanceThemeColor(root, "--color-Buy"));
    }
    const currentPriceY = geometry.priceToCoordinate(currentPrice);
    if (Number.isFinite(currentPriceY)) {
      context.save();
      context.strokeStyle = readBinanceThemeColor(root, "--color-PrimaryYellow");
      context.globalAlpha = 0.85;
      context.lineWidth = 1;
      context.setLineDash([3, 3]);
      context.beginPath();
      context.moveTo(0, currentPriceY + 0.5);
      context.lineTo(rect.width, currentPriceY + 0.5);
      context.stroke();
      context.restore();
    }
    if (maxVisibleCumulative > 0) {
      drawDepthLabels(root, context, {
        asks,
        bids,
        maxVisibleCumulative,
        rect,
        inverted: geometry.inverted,
        currentPriceY
      });
    }
    return true;
  }
  function clearDepthProfile(root) {
    const canvas = root.querySelector(".jh-depth-profile-canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Depth profile canvas context is unavailable");
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.restore();
  }
  function removeDepthProfileView(document2) {
    document2.getElementById(DEPTH_PROFILE_ID)?.remove();
  }

  // src/binance-orderbook-trade/core/cancel-dialog-decision.js
  function resolveCancelDialogDecision({
    seenDialog,
    action,
    dialogVisible,
    aborted,
    nowMs,
    discoveryDeadlineMs
  }) {
    if (aborted) return "aborted";
    if (dialogVisible) return "waiting";
    if (seenDialog) return action === "confirmed" ? "confirmed" : "cancelled";
    if (nowMs >= discoveryDeadlineMs) return "not_found";
    return "waiting";
  }

  // src/binance-orderbook-trade/dom/cancel-all-dialog.js
  var CANCEL_ALL_DIALOG_CANDIDATE_SELECTOR = '[role="dialog"], [class*="modal"], [class*="Modal"]';
  var DIALOG_MUTATION_CANDIDATE_SELECTOR = [
    CANCEL_ALL_DIALOG_CANDIDATE_SELECTOR,
    '[class*="popover"]',
    '[class*="Popover"]',
    '[class*="drawer"]',
    '[class*="Drawer"]'
  ].join(", ");
  var PRIMARY_BUTTON_SELECTOR = "button.bn-button.bn-button__primary";
  function readCancelDialogDiagnostics(document2, isVisibleElement, symbol) {
    const candidates = Array.from(document2.querySelectorAll(CANCEL_ALL_DIALOG_CANDIDATE_SELECTOR)).filter(isVisibleElement);
    const matched = candidates.filter((dialog) => hasCancellationQuestion(dialog, isVisibleElement, symbol));
    return {
      visibleCandidates: candidates.length,
      matchedCandidates: matched.length,
      actionCounts: candidates.slice(0, 4).map((dialog) => {
        const buttons = Array.from(dialog.querySelectorAll("button")).filter(isVisibleElement);
        return { buttons: buttons.length, primary: buttons.filter((button) => button.matches(PRIMARY_BUTTON_SELECTOR)).length };
      })
    };
  }
  function hasCancellationQuestion(dialog, isVisibleElement, symbol, matches = matchesCancelAllQuestion) {
    const walker = dialog.ownerDocument.createTreeWalker(dialog, dialog.ownerDocument.defaultView.NodeFilter.SHOW_TEXT);
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      if (matches(text.nodeValue, symbol) && !text.parentElement.closest("button") && isVisibleElement(text.parentElement)) return true;
    }
    return false;
  }
  function getDialogContract(dialog, isVisibleElement, symbol) {
    if (!isVisibleElement(dialog) || !hasCancellationQuestion(dialog, isVisibleElement, symbol)) return null;
    const buttons = Array.from(dialog.querySelectorAll("button")).filter(isVisibleElement);
    if (!buttons.length) return null;
    if (buttons.length !== 2) {
      throw new Error(`撤单确认弹窗按钮数量异常：${buttons.length}`);
    }
    const primaryButtons = buttons.filter((button) => button.matches(PRIMARY_BUTTON_SELECTOR));
    if (primaryButtons.length !== 1) {
      throw new Error(`撤单确认按钮数量异常：${primaryButtons.length}`);
    }
    const confirmButton = primaryButtons[0];
    const cancelButton = buttons.find((button) => button !== confirmButton);
    return {
      dialog,
      confirmButton,
      cancelButton,
      namesContract: hasCancellationQuestion(dialog, isVisibleElement, symbol, namesCancelAllContract)
    };
  }
  function findBinanceCancelAllDialog(document2, isVisibleElement, symbol) {
    const contracts = Array.from(document2.querySelectorAll(CANCEL_ALL_DIALOG_CANDIDATE_SELECTOR)).map((dialog) => getDialogContract(dialog, isVisibleElement, symbol)).filter(Boolean);
    if (!contracts.length) return null;
    const actionPairs = [];
    for (const contract of contracts) {
      const existing = actionPairs.find((candidate) => candidate.confirmButton === contract.confirmButton && candidate.cancelButton === contract.cancelButton);
      if (!existing) actionPairs.push(contract);
    }
    if (actionPairs.length !== 1) {
      throw new Error(`撤单确认弹窗操作区域数量异常：${actionPairs.length}`);
    }
    return contracts.reduce((innermost, contract) => innermost.dialog.contains(contract.dialog) ? contract : innermost);
  }
  function elementTouchesDialogCandidate(node) {
    const element = node?.nodeType === 1 ? node : node?.parentElement;
    if (!element) return false;
    return element.matches?.(DIALOG_MUTATION_CANDIDATE_SELECTOR) || !!element.closest?.(DIALOG_MUTATION_CANDIDATE_SELECTOR) || !!element.querySelector?.(DIALOG_MUTATION_CANDIDATE_SELECTOR);
  }
  function mutationTouchesDialogCandidate(mutation) {
    if (!mutation) return false;
    if (mutation.type === "attributes") return elementTouchesDialogCandidate(mutation.target);
    if (mutation.type !== "childList") return false;
    if (elementTouchesDialogCandidate(mutation.target)) return true;
    return [...mutation.addedNodes, ...mutation.removedNodes].some(elementTouchesDialogCandidate);
  }
  function createDialogMutationSignal(document2) {
    const MutationObserverClass = document2?.defaultView?.MutationObserver;
    if (!document2?.body || !MutationObserverClass) return null;
    let version = 0;
    let pendingFinish = null;
    const notify = () => {
      version += 1;
      pendingFinish?.("changed");
    };
    const observer = new MutationObserverClass((mutations) => {
      if (mutations.some(mutationTouchesDialogCandidate)) notify();
    });
    observer.observe(document2.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["class", "style", "role", "aria-hidden", "hidden", "disabled", "aria-disabled"]
    });
    return {
      get version() {
        return version;
      },
      notify,
      waitForChange(afterVersion, timeoutMs = null) {
        if (version !== afterVersion) return Promise.resolve("changed");
        return new Promise((resolve) => {
          let timer = null;
          const finish = (result) => {
            if (pendingFinish !== finish) return;
            pendingFinish = null;
            if (timer) clearTimeout(timer);
            resolve(result);
          };
          pendingFinish = finish;
          if (timeoutMs !== null) timer = setTimeout(() => finish("timeout"), timeoutMs);
        });
      },
      dispose() {
        observer.disconnect();
        pendingFinish?.("disposed");
      }
    };
  }
  async function waitForDialogMutationState(document2, readState, timeoutMs, abortSignal = null) {
    throwIfAborted(abortSignal);
    const currentState = readState();
    if (currentState) return currentState;
    const signal = createDialogMutationSignal(document2);
    if (!signal) return null;
    const deadline = Date.now() + timeoutMs;
    try {
      while (true) {
        throwIfAborted(abortSignal);
        const version = signal.version;
        const state = readState();
        if (state) return state;
        const remainingMs = deadline - Date.now();
        if (remainingMs <= 0) return readState();
        await waitForPromiseOrAbort(
          signal.waitForChange(version, remainingMs),
          abortSignal
        );
      }
    } finally {
      signal.dispose();
    }
  }
  function classifyBinanceCancelAllDialogAction(contract, eventTarget) {
    const button = eventTarget?.closest?.("button");
    if (!button || !contract.dialog.contains(button)) return null;
    if (button === contract.confirmButton) return "confirmed";
    if (button === contract.cancelButton) return "cancelled";
    return null;
  }
  function classifyBinanceCancelAllDialogKeyboardAction(contract, key, activeElement) {
    if (key === "Escape") return "cancelled";
    if (key === "Enter") {
      return classifyBinanceCancelAllDialogAction(contract, activeElement) || "confirmed";
    }
    if (key === " ") return classifyBinanceCancelAllDialogAction(contract, activeElement);
    return null;
  }

  // src/binance-orderbook-trade/dom/react-current-fiber.js
  var HOST_ROOT = 3;
  var PLACEMENT_OR_HYDRATING = 2 | 4096;
  function nearestMounted(fiber) {
    let node = fiber;
    let nearest = fiber;
    while (node) {
      if (!fiber.alternate && node.flags & PLACEMENT_OR_HYDRATING) nearest = node.return;
      if (!node.return) return node.tag === HOST_ROOT ? nearest : null;
      node = node.return;
    }
    return null;
  }
  function findCurrentReactFiber(fiber) {
    if (!fiber) return null;
    const alternate = fiber.alternate;
    if (!alternate) return nearestMounted(fiber) === fiber ? fiber : null;
    let a = fiber;
    let b = alternate;
    while (a.return) {
      const parentA = a.return;
      const parentB = parentA.alternate;
      if (!parentB) {
        if (!parentA.return) break;
        a = b = parentA.return;
        continue;
      }
      if (parentA.child === parentB.child) {
        for (let child = parentA.child; child; child = child.sibling) {
          if (child === a || child === b) {
            if (nearestMounted(parentA) !== parentA) return null;
            return child === a ? fiber : alternate;
          }
        }
        return null;
      }
      if (a.return !== b.return) {
        a = parentA;
        b = parentB;
      } else {
        let found = false;
        for (const parent of [parentA, parentB]) {
          for (let child = parent.child; child; child = child.sibling) {
            if (child !== a && child !== b) continue;
            const other = parent === parentA ? parentB : parentA;
            [a, b] = child === a ? [parent, other] : [other, parent];
            found = true;
            break;
          }
          if (found) break;
        }
        if (!found) return null;
      }
      if (a.alternate !== b) return null;
    }
    if (a.tag !== HOST_ROOT) return null;
    if (a.stateNode.current === a) return fiber;
    return a.stateNode.current === b ? alternate : null;
  }
  function readCurrentHostFiber(host) {
    if (!host.isConnected) return null;
    const keys = Object.keys(host).filter((key) => key.startsWith("__reactFiber$"));
    if (keys.length !== 1) return null;
    const current = findCurrentReactFiber(host[keys[0]]);
    return current?.tag === 5 && current.stateNode === host ? current : null;
  }

  // src/binance-orderbook-trade/dom/open-order-rows.js
  var MIN_OPEN_ORDER_COLUMNS = 10;
  function getVisibleDirectChildren(element, isVisibleElement) {
    return Array.from(element?.children || []).filter(isVisibleElement);
  }
  function findOpenOrderRowElement(actionIcon, root, { isVisibleElement }) {
    let candidate = actionIcon?.parentElement || null;
    while (candidate && candidate !== root) {
      if (candidate.childElementCount >= MIN_OPEN_ORDER_COLUMNS && getVisibleDirectChildren(candidate, isVisibleElement).length >= MIN_OPEN_ORDER_COLUMNS) {
        return candidate;
      }
      candidate = candidate.parentElement;
    }
    return null;
  }
  function cellKeyText(cell) {
    return cell.textContent.replace(/\s+/g, " ").trim();
  }
  function getOpenOrderRowKey(cells) {
    return cells.slice(0, MIN_OPEN_ORDER_COLUMNS).map(cellKeyText).join("|");
  }
  function couldHaveVisibleKey(row, keyParts) {
    let next = 0;
    for (const cell of row.children) {
      for (const part of cellKeyText(cell).split("|")) {
        if (part !== keyParts[next]) continue;
        next += 1;
        if (next === keyParts.length) return true;
      }
    }
    return false;
  }
  function findCandidateOrderIcons(root, key) {
    const icons = /* @__PURE__ */ new Set();
    const keyParts = key.split("|");
    for (const marker of root.querySelectorAll(`:nth-child(${MIN_OPEN_ORDER_COLUMNS})`)) {
      const row = marker.parentElement;
      if (row === root || !couldHaveVisibleKey(row, keyParts)) continue;
      for (const icon of row.querySelectorAll("svg[aria-label]")) icons.add(icon);
    }
    return icons;
  }
  function findOpenOrderRowElements(root, options, key = null) {
    if (!root) return [];
    const { isVisibleElement, isRowCancelIcon } = options;
    const keyedIcons = key === null ? null : findCandidateOrderIcons(root, key);
    if (keyedIcons?.size === 0) return [];
    const rows = /* @__PURE__ */ new Set();
    for (const icon of root.querySelectorAll("svg[aria-label]")) {
      if (keyedIcons && !keyedIcons.has(icon)) continue;
      if (!isRowCancelIcon(icon) || !isVisibleElement(icon)) continue;
      const row = findOpenOrderRowElement(icon, root, options);
      if (!row || rows.has(row)) continue;
      if (key !== null && getOpenOrderRowKey(getOpenOrderRowCells(row, options)) !== key) continue;
      rows.add(row);
    }
    return Array.from(rows);
  }
  function getOpenOrderRowCells(row, { isVisibleElement }) {
    const cells = getVisibleDirectChildren(row, isVisibleElement);
    return cells.length >= MIN_OPEN_ORDER_COLUMNS ? cells : [];
  }
  function readOpenOrdersScopeText(root, options) {
    if (!root) return "";
    const symbolCells = new Set(findOpenOrderRowElements(root, options).map((row) => {
      const cell = getOpenOrderRowCells(row, options)[1];
      if (!cell || !parseOpenOrderContractSymbol(cell.textContent)) {
        throw new Error("Invalid visible open-order symbol");
      }
      return cell;
    }));
    const parts2 = [];
    function appendText(node) {
      if (symbolCells.has(node)) {
        parts2.push("\n", normalizeText(node.textContent), "\n");
      } else if (node.nodeType === 3) {
        parts2.push(node.textContent);
      } else {
        for (const child of node.childNodes) appendText(child);
      }
    }
    appendText(root);
    return parts2.join("");
  }
  var NativeOrderRowShapeError = class extends Error {
    constructor(message) {
      super(message);
      this.name = "NativeOrderRowShapeError";
    }
  };
  function readNativeOrderProps(row, symbol) {
    const host = readCurrentHostFiber(row);
    if (!host) throw new Error("无法确认原生订单编号，已停止撤单");
    for (let ancestor = host.return; ancestor && !ancestor.stateNode?.nodeType; ancestor = ancestor.return) {
      const owner = findCurrentReactFiber(ancestor);
      if (!owner) throw new Error("无法确认原生订单编号，已停止撤单");
      const props = owner.memoizedProps;
      if (props?.orderId == null || props.symbol !== symbol) continue;
      const previous = owner.alternate?.memoizedProps;
      if (previous && !sameNativeOrder(props, previous)) throw new Error("订单行身份发生变化，已停止撤单");
      if (!sameNativeOrder(props, props)) break;
      return props;
    }
    throw new NativeOrderRowShapeError("无法确认原生订单编号，已停止撤单");
  }
  function readNativeOrderIdentity(row, symbol) {
    const { orderId, clientOrderId } = readNativeOrderProps(row, symbol);
    return { symbol, orderId, clientOrderId };
  }
  function readNativeReplacementOrder(row, symbol) {
    const { orderId, clientOrderId, origQty, executedQty } = readNativeOrderProps(row, symbol);
    const decimalFilledQty = typeof executedQty === "string" && /^\d+(?:\.\d+)?$/.test(executedQty);
    const numericFilledQty = typeof executedQty === "number" && Number.isFinite(executedQty) && executedQty >= 0;
    if (typeof origQty !== "string" || !/^\d+(?:\.\d+)?$/.test(origQty) || !decimalFilledQty && !numericFilledQty) {
      throw new Error("无法确认原生订单数量，已停止撤单");
    }
    const filledQty = decimalFilledQty ? executedQty : executedQty.toLocaleString("en-US", { useGrouping: false, maximumSignificantDigits: 21 });
    const remainingQty = subtractDecimalStrings(origQty, filledQty);
    if (remainingQty === null) throw new Error("原生订单数量不一致，已停止撤单");
    return { symbol, orderId, clientOrderId, origQty, executedQty: filledQty, remainingQty };
  }

  // src/binance-orderbook-trade/dom/open-orders-pagination.js
  function represents(item, element) {
    const props = element?.props;
    if (!item || !props) return false;
    const fields = Object.keys(item);
    return fields.length > 0 && fields.every((field) => Object.hasOwn(props, field) && Object.is(item[field], props[field]));
  }
  function readCommittedList(root, symbol) {
    let found = null;
    for (const host of root.querySelectorAll("div[style]")) {
      if (host.style.overflowY !== "auto") continue;
      const hostFiber = readCurrentHostFiber(host);
      if (!hostFiber) continue;
      for (let ancestor = hostFiber.return; ancestor; ancestor = ancestor.return) {
        const current = findCurrentReactFiber(ancestor);
        if (!current) return null;
        const list = current.memoizedProps;
        if (list?.conRef?.current !== host) continue;
        if (found || list.loading !== false || list.hasMore !== void 0 || list.loadMore !== void 0 || !Array.isArray(list.data) || typeof list.renderItem !== "function") return null;
        const data = list.data;
        if (!data.every((item) => item?.symbol === symbol || item?.strategySubIdTwo?.symbol === symbol && item?.strategySubIdThree?.symbol === symbol)) return null;
        const identities = /* @__PURE__ */ new Set();
        for (const item of data) {
          if (item.symbol !== symbol) continue;
          if (!sameNativeOrder(item, item)) return null;
          const key = String(item.orderId);
          if (identities.has(key)) return null;
          identities.add(key);
        }
        if (!data.length && !list.emptyState) return null;
        found = { host, hostFiber, list };
      }
    }
    return found;
  }
  function describeMissingOpenOrderListOwner(root) {
    let scrollHosts = 0;
    let fiberHosts = 0;
    for (const host of root.querySelectorAll("div[style]")) {
      if (host.style.overflowY !== "auto") continue;
      scrollHosts += 1;
      const hostFiber = readCurrentHostFiber(host);
      if (!hostFiber) continue;
      fiberHosts += 1;
      for (let ancestor = hostFiber.return; ancestor; ancestor = ancestor.return) {
        const list = findCurrentReactFiber(ancestor)?.memoizedProps;
        if (list?.conRef?.current === host && typeof list.renderItem === "function") return null;
      }
    }
    return `${scrollHosts} scroll hosts, ${fiberHosts} with a React fiber, none owned by a list with conRef and renderItem`;
  }
  function windowMatchesDom(host, hostFiber, elements) {
    const types = /* @__PURE__ */ new Map();
    for (let index = 0; index < elements.length; index += 1) {
      const element = elements[index];
      if (!element.type || !element.props) return false;
      if (!types.has(element.type)) types.set(element.type, /* @__PURE__ */ new Map());
      const keys = types.get(element.type);
      if (keys.has(element.key)) return false;
      keys.set(element.key, index);
    }
    const nodes = new Array(elements.length);
    function collectHosts(fiber, result) {
      if (fiber.tag === 5) {
        result.push(fiber.stateNode);
        return;
      }
      for (let child = fiber.child; child; child = child.sibling) {
        collectHosts(child, result);
      }
    }
    function visit(fiber) {
      for (let child = fiber; child; child = child.sibling) {
        const index = types.get(child.elementType)?.get(child.key);
        if (index !== void 0) {
          if (child.tag === 14) return false;
          const props = elements[index].props;
          const committed = child.memoizedProps;
          if (!committed || Object.keys(committed).length !== Object.keys(props).length || !Object.keys(props).every((key) => Object.hasOwn(committed, key) && Object.is(props[key], committed[key]))) return false;
          if (nodes[index] || findCurrentReactFiber(child) !== child) return false;
          const rowNodes = [];
          collectHosts(child, rowNodes);
          if (!rowNodes.length || rowNodes.some((node) => !node.isConnected || !host.contains(node))) return false;
          nodes[index] = rowNodes;
        } else if (!visit(child.child)) return false;
      }
      return true;
    }
    if (!visit(hostFiber.child)) return false;
    let previous = null;
    for (let index = 0; index < nodes.length; index += 1) {
      if (!nodes[index]) return false;
      for (const node of nodes[index]) {
        if (previous && !(previous.compareDocumentPosition(node) & 4)) return false;
        previous = node;
      }
    }
    return true;
  }
  function readNativeOpenOrderWindow(root, symbol) {
    const owner = readCommittedList(root, symbol);
    if (!owner) return null;
    const { host, hostFiber, list } = owner;
    const { data } = list;
    const body = hostFiber.memoizedProps?.children?.[1];
    if (!data.length) return body?.props && body === list.emptyState && windowMatchesDom(host, hostFiber, [body]) ? { host, data, complete: true } : null;
    const rows = body?.props?.children?.[1];
    if (!Array.isArray(rows) || !rows.every((row) => row?.props) || !windowMatchesDom(host, hostFiber, rows)) return null;
    const offsets = data.flatMap((item, index) => represents(item, rows[0]) ? [index] : []);
    const offset = offsets.length === 1 ? offsets[0] : -1;
    const aligned = offset >= 0 && rows.every((row, i) => represents(data[offset + i], row));
    return {
      host,
      data,
      count: rows.length,
      offset: aligned ? offset : -1,
      complete: aligned && offset === 0 && rows.length === data.length
    };
  }

  // src/binance-orderbook-trade/core/exchange-rules-table.js
  function isRuleNumber(value) {
    return typeof value === "string" && /^\d+(\.\d+)?$/.test(value) && isPositiveDecimalString(value);
  }
  function readExchangeRuleRow(row) {
    const filters = Array.isArray(row?.filters) ? row.filters : [];
    const lot = filters.find((f) => f?.filterType === "LOT_SIZE");
    const marketLot = filters.find((f) => f?.filterType === "MARKET_LOT_SIZE");
    const minNotional = filters.find((f) => f?.filterType === "MIN_NOTIONAL");
    const optionalFields = [
      ...["minQty", "stepSize", "maxQty"].map((field) => [`MARKET_LOT_SIZE.${field}`, marketLot?.[field]]),
      ["MIN_NOTIONAL.notional", minNotional?.notional]
    ];
    const invalidFields = [
      ...["minQty", "stepSize"].filter((field) => !isRuleNumber(lot?.[field])).map((field) => `LOT_SIZE.${field}`),
      ...optionalFields.filter(([, value]) => value != null && !isRuleNumber(value)).map(([name]) => name)
    ];
    if (invalidFields.length) return { invalidFields };
    return {
      rules: {
        limitMinQty: lot.minQty,
        limitStepSize: lot.stepSize,
        marketMinQty: marketLot?.minQty ?? null,
        marketStepSize: marketLot?.stepSize ?? null,
        marketMaxQty: marketLot?.maxQty ?? null,
        minNotional: minNotional?.notional ?? null
      }
    };
  }
  function buildExchangeRulesIndex(symbols, previousIndex, fetchedAt) {
    if (!Array.isArray(symbols)) throw new Error("exchangeInfo has no symbols array");
    const index = /* @__PURE__ */ new Map();
    const invalid = [];
    for (const row of symbols) {
      const symbol = row?.symbol;
      if (typeof symbol !== "string" || !symbol) continue;
      const read = readExchangeRuleRow(row);
      if (read.rules) {
        index.set(symbol, { rules: read.rules, fetchedAt });
        continue;
      }
      invalid.push({ symbol, invalidFields: read.invalidFields });
      const previous = previousIndex?.get(symbol);
      if (previous) index.set(symbol, previous);
    }
    return { index, invalid };
  }

  // src/binance-orderbook-trade/dom/order-feedback-scan.js
  var ORDER_FEEDBACK_SELECTOR = [
    '[role="alert"]',
    "[aria-live]",
    '[class*="toast"]',
    '[class*="Toast"]',
    '[class*="message"]',
    '[class*="Message"]',
    '[class*="notification"]',
    '[class*="Notification"]'
  ].join(",");
  var MAX_ORDER_FEEDBACK_TEXT_LENGTH = 300;
  function readVisibleOrderFeedbackEntries(document2, { isVisibleElement }) {
    const entries = [];
    for (const el of document2.querySelectorAll(ORDER_FEEDBACK_SELECTOR)) {
      const text = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (!text || text.length > MAX_ORDER_FEEDBACK_TEXT_LENGTH || !isPotentialOrderFeedbackText(text)) continue;
      if (isVisibleElement(el)) entries.push({ el, text });
    }
    return entries;
  }

  // src/binance-orderbook-trade/dom/chart-orders.js
  var ACTIVE_POPOVER_SELECTOR = ".bn-bubble.active";
  var OPEN_ORDERS_LABEL_PATTERN = /^(?:当前委托|Open Orders)$/i;
  var LATEST_PRICE_CONTROL_SELECTOR = ".bn-tooltips-wrap.bn-tooltips-web.w-full.cursor-pointer";
  function normalizeLabel(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }
  function hasVisibleBox3(element) {
    if (!element?.getClientRects().length) return false;
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }
  function findBinanceChartIntervalToolbar(chartRoot) {
    const toolbars = Array.from(chartRoot.querySelectorAll(".flex.items-center")).filter((toolbar) => {
      if (toolbar.children.length < 2) return false;
      const trigger = toolbar.children[toolbar.children.length - 2];
      const latestPriceSlot = toolbar.children[toolbar.children.length - 1];
      const latestPriceControl = latestPriceSlot.matches(LATEST_PRICE_CONTROL_SELECTOR) ? latestPriceSlot : Array.from(latestPriceSlot.children).find((child) => child.matches(LATEST_PRICE_CONTROL_SELECTOR));
      return hasVisibleBox3(toolbar) && hasVisibleBox3(trigger) && trigger.matches(".bn-tooltips-wrap.bn-tooltips-web") && hasVisibleBox3(latestPriceControl);
    });
    if (!toolbars.length) return null;
    if (toolbars.length > 1) {
      throw new Error(`图表工具栏数量异常：${toolbars.length}`);
    }
    return toolbars[0];
  }
  function findBinanceChartOrdersTarget(document2) {
    const tradingViewTarget = findBinanceTradingViewTarget(document2);
    if (!tradingViewTarget) return null;
    const { chartRoot, tradingViewApi } = tradingViewTarget;
    const toolbar = findBinanceChartIntervalToolbar(chartRoot);
    if (!toolbar) return null;
    const trigger = toolbar.children[toolbar.children.length - 2];
    const popoverReferences = Array.from(
      trigger.querySelectorAll(".bn-tooltips-ele[aria-describedby]")
    );
    if (popoverReferences.length !== 1) {
      throw new Error(`图表“显示当前委托”菜单入口数量异常：${popoverReferences.length}`);
    }
    const popoverId = popoverReferences[0].getAttribute("aria-describedby");
    if (!popoverId) throw new Error("图表“显示当前委托”菜单标识缺失");
    return {
      chartRoot,
      tradingViewApi,
      toolbar,
      trigger,
      popoverId
    };
  }
  function getBinanceChartOrdersTarget(document2) {
    const target = findBinanceChartOrdersTarget(document2);
    if (!target) throw new Error("未找到图表“显示当前委托”控件");
    return target;
  }
  function assertSameBinanceChartOrdersTarget(capturedTarget, currentTarget) {
    if (!capturedTarget || !currentTarget) {
      throw new Error("未找到图表“显示当前委托”控件");
    }
    if (capturedTarget.chartRoot !== currentTarget.chartRoot || capturedTarget.tradingViewApi !== currentTarget.tradingViewApi || capturedTarget.toolbar !== currentTarget.toolbar || capturedTarget.trigger !== currentTarget.trigger || capturedTarget.popoverId !== currentTarget.popoverId) {
      throw new Error("图表“显示当前委托”控件已变化");
    }
  }
  function findActiveBinanceChartOrdersPopover(document2, target, isVisibleElement) {
    if (!target?.popoverId) throw new Error("未找到图表“显示当前委托”控件");
    const popover = document2.getElementById(target.popoverId);
    if (!popover || !popover.matches(ACTIVE_POPOVER_SELECTOR) || !isVisibleElement(popover)) {
      return null;
    }
    const checkboxes = Array.from(popover.querySelectorAll('[role="checkbox"]')).filter(isVisibleElement).filter((checkbox2) => OPEN_ORDERS_LABEL_PATTERN.test(normalizeLabel(checkbox2.textContent)));
    if (!checkboxes.length) return null;
    if (checkboxes.length > 1) {
      throw new Error(`图表“显示当前委托”选项数量异常：${checkboxes.length}`);
    }
    const checkbox = checkboxes[0];
    const checkedValue = checkbox.getAttribute("aria-checked");
    if (checkedValue !== "true" && checkedValue !== "false") {
      throw new Error(`图表“显示当前委托”状态异常：${checkedValue}`);
    }
    return { popover, checkbox, checked: checkedValue === "true" };
  }

  // src/shared/binance-layers.js
  var BINANCE_SCRIPT_LAYERS = Object.freeze({
    orderbookPanel: 900,
    status: 901,
    strategy29Summary: 902,
    strategy27Panel: 903,
    cmcPanel: 904,
    tradingPanel: 905,
    headerToolbarMenu: 906
  });

  // src/shared/binance-header-toolbar.js
  var HEADER_TOOLBAR_ATTRIBUTE = "data-jh-header-toolbar";
  var HEADER_TOOLBAR_ITEM_ATTRIBUTE = "data-jh-header-toolbar-item";
  var ITEMS_ATTRIBUTE = "data-jh-header-toolbar-items";
  var MORE_ATTRIBUTE = "data-jh-header-toolbar-more";
  var ORDER_ATTRIBUTE = "data-jh-header-toolbar-order";
  var NATIVE_MENU_SELECTOR = "header > .header-menu-list";
  var NATIVE_SPACER_CLASS = "header-children";
  var TOOLBAR_STYLE = [
    "position:relative",
    "display:flex",
    "align-items:center",
    "align-self:center",
    // Shrinks about a thousand times faster than the native menu, which keeps flex-shrink 1.
    "flex:0 1000 auto",
    "min-width:0",
    "height:28px",
    "margin-left:16px",
    "padding-left:16px",
    `border-left:1px solid ${BINANCE_THEME.line}`
  ].join(";");
  var EXPANDED_ITEMS_STYLE = [
    "display:flex",
    "align-items:center",
    "gap:12px",
    "min-width:0",
    "height:100%",
    "padding:0 10px",
    "overflow:hidden",
    "border-radius:6px",
    `background:${BINANCE_THEME.rowHighlight}`
  ].join(";");
  var DROPDOWN_ITEMS_STYLE = [
    "position:absolute",
    "top:calc(100% + 8px)",
    "left:0",
    `z-index:${BINANCE_SCRIPT_LAYERS.headerToolbarMenu}`,
    "flex-direction:column",
    "align-items:flex-start",
    "gap:10px",
    "padding:10px 12px",
    "border-radius:6px",
    `border:1px solid ${BINANCE_THEME.line}`,
    `background:${BINANCE_THEME.raised}`,
    `box-shadow:0 4px 12px ${BINANCE_THEME.shadow}`
  ].join(";");
  var MORE_STYLE = [
    "display:none",
    // Keeps its size so a header too narrow for it overflows the group and is detected.
    "flex:0 0 auto",
    "align-items:center",
    "justify-content:center",
    "width:28px",
    "height:28px",
    "padding:0",
    "border:0",
    "border-radius:6px",
    "font-size:16px",
    "line-height:1",
    "cursor:pointer",
    `color:${BINANCE_THEME.text}`,
    `background:${BINANCE_THEME.rowHighlight}`
  ].join(";");
  var outsideClickHandlers = /* @__PURE__ */ new WeakMap();
  function findHeaderAnchors(document2) {
    const menus = document2.querySelectorAll(NATIVE_MENU_SELECTOR);
    if (menus.length === 0) return null;
    if (menus.length > 1) throw new Error(`expected one native header menu list, found ${menus.length}`);
    const [menu] = menus;
    const header = menu.parentElement;
    const spacers = Array.from(header.children).filter((child) => child.classList.contains(NATIVE_SPACER_CLASS));
    if (spacers.length !== 1) throw new Error(`expected one native header spacer, found ${spacers.length}`);
    const [spacer] = spacers;
    if (!(menu.compareDocumentPosition(spacer) & menu.DOCUMENT_POSITION_FOLLOWING)) {
      throw new Error("native header spacer precedes the menu list");
    }
    if (spacer.textContent.trim() !== "" || spacer.querySelector("a, button, input, img, svg")) {
      throw new Error("native header spacer now holds content");
    }
    return { header, spacer };
  }
  function createToolbar(document2) {
    const toolbar = document2.createElement("div");
    toolbar.setAttribute(HEADER_TOOLBAR_ATTRIBUTE, "");
    toolbar.style.cssText = TOOLBAR_STYLE;
    const items = document2.createElement("div");
    items.setAttribute(ITEMS_ATTRIBUTE, "");
    const more = document2.createElement("button");
    more.type = "button";
    more.setAttribute(MORE_ATTRIBUTE, "");
    more.setAttribute("aria-haspopup", "true");
    more.textContent = "⋯";
    more.style.cssText = MORE_STYLE;
    more.addEventListener("click", () => setDropdownOpen(toolbar, toolbar.dataset.open !== "true"));
    items.addEventListener("click", (event) => {
      if (toolbar.dataset.mode === "collapsed" && event.target.closest(`[${HEADER_TOOLBAR_ITEM_ATTRIBUTE}]`)) {
        setDropdownOpen(toolbar, false);
      }
    });
    toolbar.append(items, more);
    setMode(toolbar, "expanded");
    return toolbar;
  }
  function parts(toolbar) {
    return {
      items: toolbar.querySelector(`:scope > [${ITEMS_ATTRIBUTE}]`),
      more: toolbar.querySelector(`:scope > [${MORE_ATTRIBUTE}]`)
    };
  }
  function setDropdownOpen(toolbar, open) {
    const { items, more } = parts(toolbar);
    toolbar.dataset.open = String(open);
    more.setAttribute("aria-expanded", String(open));
    if (toolbar.dataset.mode === "collapsed") items.style.display = open ? "flex" : "none";
    const document2 = toolbar.ownerDocument;
    const previous = outsideClickHandlers.get(toolbar);
    if (previous) {
      document2.removeEventListener("click", previous, true);
      outsideClickHandlers.delete(toolbar);
    }
    if (!open) return;
    const handler = (event) => {
      if (!toolbar.contains(event.target)) setDropdownOpen(toolbar, false);
    };
    outsideClickHandlers.set(toolbar, handler);
    document2.addEventListener("click", handler, true);
  }
  function setMode(toolbar, mode) {
    const { items, more } = parts(toolbar);
    toolbar.dataset.mode = mode;
    toolbar.style.visibility = mode === "hidden" ? "hidden" : "";
    if (mode === "hidden") toolbar.setAttribute("aria-hidden", "true");
    else toolbar.removeAttribute("aria-hidden");
    if (mode === "expanded") {
      items.style.cssText = EXPANDED_ITEMS_STYLE;
      more.style.display = "none";
      setDropdownOpen(toolbar, false);
    } else {
      items.style.cssText = DROPDOWN_ITEMS_STYLE;
      more.style.display = "flex";
      items.style.display = toolbar.dataset.open === "true" ? "flex" : "none";
    }
  }
  function fitToolbar(toolbar) {
    if (toolbar.dataset.mode === "collapsed" && toolbar.dataset.open === "true") return;
    setMode(toolbar, "expanded");
    const { items } = parts(toolbar);
    if (items.scrollWidth <= items.clientWidth + 1) return;
    setMode(toolbar, "collapsed");
    if (toolbar.scrollWidth > toolbar.clientWidth + 1) setMode(toolbar, "hidden");
  }
  function insertInOrder(items, element, order) {
    element.setAttribute(ORDER_ATTRIBUTE, String(order));
    const next = Array.from(items.children).find(
      (child) => child !== element && Number(child.getAttribute(ORDER_ATTRIBUTE)) > order
    );
    if (next) {
      if (element.nextElementSibling !== next) items.insertBefore(element, next);
    } else if (items.lastElementChild !== element) {
      items.append(element);
    }
  }
  function syncHeaderToolbarItem(document2, { id, order, create, update }) {
    if (typeof id !== "string" || id === "") throw new Error("header toolbar item requires an id");
    if (!Number.isFinite(order)) throw new Error(`header toolbar item ${id} requires a numeric order`);
    const selector = `[${HEADER_TOOLBAR_ITEM_ATTRIBUTE}="${id}"]`;
    let anchors;
    try {
      anchors = findHeaderAnchors(document2);
    } catch (error) {
      removeHeaderToolbarItem(document2, id);
      throw error;
    }
    if (!anchors) {
      removeHeaderToolbarItem(document2, id);
      return "header-not-ready";
    }
    const { header, spacer } = anchors;
    const toolbars = Array.from(document2.querySelectorAll(`[${HEADER_TOOLBAR_ATTRIBUTE}]`));
    let toolbar = toolbars.find((candidate) => candidate.parentElement === header) || null;
    for (const stale of toolbars) {
      if (stale !== toolbar) {
        setDropdownOpen(stale, false);
        stale.remove();
      }
    }
    if (!toolbar) toolbar = createToolbar(document2);
    if (toolbar.nextElementSibling !== spacer) spacer.before(toolbar);
    const { items } = parts(toolbar);
    const matches = Array.from(document2.querySelectorAll(selector));
    let element = matches.find((candidate) => candidate.parentElement === items) || null;
    for (const stale of matches) {
      if (stale !== element) stale.remove();
    }
    if (!element) {
      element = create(document2);
      element.setAttribute(HEADER_TOOLBAR_ITEM_ATTRIBUTE, id);
    }
    insertInOrder(items, element, order);
    update(element);
    fitToolbar(toolbar);
    return "mounted";
  }
  function removeHeaderToolbarItem(document2, id) {
    for (const element of document2.querySelectorAll(`[${HEADER_TOOLBAR_ITEM_ATTRIBUTE}="${id}"]`)) {
      element.remove();
    }
    for (const toolbar of document2.querySelectorAll(`[${HEADER_TOOLBAR_ATTRIBUTE}]`)) {
      if (parts(toolbar).items?.children.length) continue;
      setDropdownOpen(toolbar, false);
      toolbar.remove();
    }
  }

  // src/binance-orderbook-trade/dom/legend-link.js
  var LEGEND_LINK_ATTRIBUTE = "data-orderbook-legend-link";
  var LEGEND_LOCALE_PATHS = Object.freeze({
    [UI_LOCALE_ZH_CN]: "zh",
    [UI_LOCALE_EN]: "en"
  });
  var LEGEND_TOOLBAR_ITEM = Object.freeze({ id: "legend-link", order: 100 });
  var LEGEND_LINK_STYLE = [
    "display:flex",
    "align-items:center",
    "height:20px",
    "flex:0 0 auto",
    "font-size:13px",
    "font-weight:500",
    "line-height:20px",
    "white-space:nowrap",
    "text-decoration:none",
    `color:${BINANCE_THEME.link}`,
    "cursor:pointer"
  ].join(";");
  function buildLegendChartUrl(symbol, locale) {
    const localePath = LEGEND_LOCALE_PATHS[locale];
    if (!localePath) throw new Error(`Unsupported Legend locale: ${locale}`);
    if (typeof symbol !== "string" || symbol === "") {
      throw new Error("Legend link requires the current symbol");
    }
    const url = new URL(`https://legend.coinglass.com/${localePath}/chart`);
    url.searchParams.set("exchange", "Binance");
    url.searchParams.set("symbol", symbol);
    return url.href;
  }
  function updateLink(link, { href, label, title }) {
    if (link.getAttribute("href") !== href) link.setAttribute("href", href);
    if (link.textContent !== label) link.textContent = label;
    if (link.title !== title) link.title = title;
  }
  function createLink(document2) {
    const link = document2.createElement("a");
    link.setAttribute(LEGEND_LINK_ATTRIBUTE, "");
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.style.cssText = LEGEND_LINK_STYLE;
    return link;
  }
  function syncLegendLink(document2, content) {
    return syncHeaderToolbarItem(document2, {
      ...LEGEND_TOOLBAR_ITEM,
      create: createLink,
      update: (link) => updateLink(link, content)
    });
  }
  function removeLegendLink(document2) {
    removeHeaderToolbarItem(document2, LEGEND_TOOLBAR_ITEM.id);
  }

  // src/binance-orderbook-trade/dom/panel-placement-observer.js
  function createPanelPlacementObserver(document2, {
    panelId,
    onReady,
    waitLimitMs,
    setTimeout: setTimeout2,
    clearTimeout: clearTimeout2
  }) {
    if (!(waitLimitMs > 0) || typeof setTimeout2 !== "function" || typeof clearTimeout2 !== "function") {
      throw new Error("Panel placement observer requires a positive wait limit and timer functions");
    }
    const view = document2.defaultView;
    const ownedSelector = `#${panelId}`;
    let mutationObserver = null;
    let expiryTimer = null;
    let expired = false;
    let placementObserver = null;
    function isOwned(node) {
      const element = node.nodeType === view.Node.ELEMENT_NODE ? node : node.parentElement;
      return Boolean(element?.closest(ownedSelector));
    }
    function containsModeTabs(node) {
      return node.nodeType === view.Node.ELEMENT_NODE && (node.id === "position-direction" || Boolean(node.querySelector("#position-direction")));
    }
    function isNativeModeTabsChange(nodes) {
      for (const node of nodes) {
        if (!isOwned(node) && containsModeTabs(node)) return true;
      }
      return false;
    }
    function hasNativeNode(nodes) {
      for (const node of nodes) {
        if (!isOwned(node)) return true;
      }
      return false;
    }
    function touchesNativePlacement(mutation) {
      const tabs = document2.getElementById("position-direction");
      if (mutation.type === "characterData") return Boolean(tabs?.contains(mutation.target));
      if (isOwned(mutation.target)) return false;
      if (isNativeModeTabsChange(mutation.addedNodes) || isNativeModeTabsChange(mutation.removedNodes)) return true;
      if (!tabs || !hasNativeNode(mutation.addedNodes) && !hasNativeNode(mutation.removedNodes)) return false;
      if (tabs.contains(mutation.target)) return true;
      let owner = tabs;
      for (let level = 0; owner && level < 4; level += 1, owner = owner.parentElement) {
        if (owner === mutation.target) return true;
      }
      return false;
    }
    function release() {
      mutationObserver?.disconnect();
      mutationObserver = null;
      placementObserver?.disconnect();
      placementObserver = null;
      if (expiryTimer !== null) clearTimeout2(expiryTimer);
      expiryTimer = null;
    }
    function stop() {
      release();
      expired = false;
    }
    function wait() {
      if (expired || mutationObserver) return;
      placementObserver?.disconnect();
      placementObserver = null;
      expiryTimer = setTimeout2(() => {
        expiryTimer = null;
        release();
        expired = true;
      }, waitLimitMs);
      mutationObserver = new view.MutationObserver((mutations) => {
        if (!mutations.some(touchesNativePlacement)) return;
        if (findTradePanelInsertionPoint(document2)) onReady();
      });
      mutationObserver.observe(document2.documentElement, {
        childList: true,
        subtree: true,
        characterData: true
      });
    }
    function watch(panel) {
      stop();
      const parent = panel.parentElement;
      const before = panel.nextElementSibling;
      placementObserver = new view.MutationObserver(() => {
        if (panel.isConnected && panel.parentElement === parent && panel.nextElementSibling === before) return;
        placementObserver.disconnect();
        placementObserver = null;
        onReady();
      });
      for (let ancestor = parent; ancestor && ancestor !== document2.documentElement; ancestor = ancestor.parentElement) {
        placementObserver.observe(ancestor, { childList: true });
      }
    }
    return { wait, watch, stop };
  }

  // src/binance-orderbook-trade/chart-storage/json.js
  var nativeObjectSource = Function.prototype.toString.call(Object);
  var nativeObjectConstructors = /* @__PURE__ */ new WeakSet();
  function isNativeObjectConstructor(candidate) {
    if (nativeObjectConstructors.has(candidate)) return true;
    if (Function.prototype.toString.call(candidate) !== nativeObjectSource) return false;
    nativeObjectConstructors.add(candidate);
    return true;
  }
  function isPlainJsonObject(value) {
    const prototype = Object.getPrototypeOf(value);
    if (prototype === null || Object.getPrototypeOf(prototype) !== null) return false;
    const constructor = Object.getOwnPropertyDescriptor(prototype, "constructor");
    if (!constructor || !Object.hasOwn(constructor, "value") || typeof constructor.value !== "function") return false;
    if (!isNativeObjectConstructor(constructor.value)) return false;
    const descriptor = Object.getOwnPropertyDescriptor(constructor.value, "prototype");
    return !!descriptor && Object.hasOwn(descriptor, "value") && descriptor.value === prototype;
  }
  function equalJsonClones(first, second) {
    if (first === null || second === null || typeof first !== "object" || typeof second !== "object") {
      return Object.is(first, second);
    }
    const array = Array.isArray(first);
    if (Array.isArray(second) !== array) return false;
    if (!array && (!isPlainJsonObject(first) || !isPlainJsonObject(second))) return false;
    const firstKeys = Object.keys(first);
    const secondKeys = Object.keys(second);
    if (firstKeys.length !== secondKeys.length || array && firstKeys.length !== first.length) return false;
    for (let index = 0; index < firstKeys.length; index += 1) {
      const key = firstKeys[index];
      if (secondKeys[index] !== key || !equalJsonClones(first[key], second[key])) return false;
    }
    return true;
  }

  // src/binance-orderbook-trade/chart-storage/unchanged-write-filter.js
  var CHART_DATABASE = /^chart_/;
  var CHART_STORE = "keyvaluepairs";
  var CHART_KEY = /^(?:#TV_SYMBOL-|myTradingView)/;
  var CHART_LIKE = /chart|tradingview|tv_symbol|drawing/i;
  var NATIVE_SAVE_WINDOW_MS = 3e4;
  var LAYOUT_MISS_LIMIT = 3;
  var LAYOUT_SAMPLE_LIMIT = 5;
  function installUnchangedChartWriteFilter(view, { onContractBreak }) {
    if (typeof onContractBreak !== "function") throw new Error("Chart write filter requires a contract break handler");
    const prototype = view.IDBObjectStore.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, "put");
    const nativePut = descriptor.value;
    const nativeGet = prototype.get;
    const nativeGetKey = prototype.getKey;
    const clone = view.structuredClone;
    if ([nativePut, nativeGet, nativeGetKey, clone].some((method) => typeof method !== "function")) {
      throw new Error("Chart write filter requires native IndexedDB store methods and structuredClone");
    }
    const stats = { compared: 0, skipped: 0, written: 0, unreadable: 0 };
    const breaks = [];
    let saveWindow = null;
    let layoutMisses = 0;
    function noteNativeSave() {
      if (saveWindow) return;
      saveWindow = { matched: 0, samples: /* @__PURE__ */ new Set() };
      view.setTimeout(() => {
        const { matched, samples } = saveWindow;
        saveWindow = null;
        if (matched > 0) {
          layoutMisses = 0;
          return;
        }
        if (!samples.size || ++layoutMisses !== LAYOUT_MISS_LIMIT) return;
        const entry = Object.freeze({
          reason: "write-layout",
          detail: `Chart saves wrote only unrecognized targets: ${[...samples].join(", ")}`
        });
        breaks.push(entry);
        onContractBreak(entry);
      }, NATIVE_SAVE_WINDOW_MS);
    }
    function noteUnmatchedWrite(store, key) {
      if (!saveWindow || saveWindow.samples.size >= LAYOUT_SAMPLE_LIMIT) return;
      const database = store.transaction.db.name;
      const keyText = typeof key === "string" ? key.slice(0, 24) : typeof key;
      if (CHART_LIKE.test(database) || CHART_LIKE.test(store.name) || typeof key === "string" && CHART_LIKE.test(key)) {
        saveWindow.samples.add(`${database}/${store.name}/${keyText}`);
      }
    }
    function isChartRecordWrite(store, key, argumentCount) {
      return argumentCount === 2 && typeof key === "string" && CHART_KEY.test(key) && store.keyPath === null && store.name === CHART_STORE && store.transaction.mode === "readwrite" && CHART_DATABASE.test(store.transaction.db.name);
    }
    function put(value, key) {
      if (!isChartRecordWrite(this, key, arguments.length)) {
        if (saveWindow && this instanceof view.IDBObjectStore) noteUnmatchedWrite(this, arguments.length >= 2 ? key : void 0);
        return Reflect.apply(nativePut, this, arguments);
      }
      if (saveWindow) saveWindow.matched += 1;
      const copy = Reflect.apply(clone, view, [value]);
      stats.compared += 1;
      const store = this;
      function write() {
        stats.written += 1;
        const request = Reflect.apply(nativePut, store, [copy, key]);
        request.addEventListener("error", (event) => event.stopPropagation());
      }
      const read = Reflect.apply(nativeGet, store, [key]);
      read.addEventListener("error", (event) => {
        event.preventDefault();
        event.stopPropagation();
        stats.unreadable += 1;
        write();
      });
      read.addEventListener("success", () => {
        if (read.result !== void 0 || copy !== void 0) {
          if (read.result !== void 0 && equalJsonClones(read.result, copy)) stats.skipped += 1;
          else write();
          return;
        }
        const existing = Reflect.apply(nativeGetKey, store, [key]);
        existing.addEventListener("success", () => {
          if (existing.result === void 0) write();
          else stats.skipped += 1;
        });
      });
      return read;
    }
    Object.defineProperty(prototype, "put", { ...descriptor, value: put });
    return Object.freeze({ snapshot: () => ({ ...stats }), breaks: () => [...breaks], noteNativeSave });
  }

  // src/binance-orderbook-trade/top-trading-page.js
  function isTopLevelTradingPage() {
    return self === top && location.origin === "https://www.binance.com" && isFuturesTradingPathname(location.pathname);
  }

  // src/binance-orderbook-trade/chart-storage/install.js
  function installChartWriteFilter({ onOrderLineContractBreak, onWriteFilterContractBreak }) {
    if (!isTopLevelTradingPage() || Object.hasOwn(self, "__BINANCE_CHART_STORAGE__")) return;
    const { snapshot, breaks: writeFilterBreaks, noteNativeSave } = installUnchangedChartWriteFilter(self, { onContractBreak: onWriteFilterContractBreak });
    const orderLineSaves = observeOrderLineSaves(self.document, {
      onContractBreak: onOrderLineContractBreak,
      setTimeout: self.setTimeout.bind(self),
      now: () => self.performance.now(),
      onNativeSave: noteNativeSave
    });
    Object.defineProperty(self, "__BINANCE_CHART_STORAGE__", {
      value: Object.freeze({ snapshot, writeFilterBreaks, orderLineSaves }),
      configurable: true
    });
  }

  // src/binance-orderbook-trade/order-sound/fill-sound-scope.js
  var SOUND_STATUSES = /* @__PURE__ */ new Set(["FILLED", "PARTIALLY_FILLED", "EXPIRED"]);
  var ORDINARY_TYPES = /* @__PURE__ */ new Set([
    "LIMIT",
    "MARKET",
    "STOP",
    "STOP_MARKET",
    "TAKE_PROFIT",
    "TAKE_PROFIT_MARKET",
    "TRAILING_STOP_MARKET"
  ]);
  var ORDINARY_EXECUTIONS = /* @__PURE__ */ new Set(["NEW", "CANCELED", "EXPIRED", "TRADE", "AMENDMENT"]);
  var SYSTEM_CLIENT_ID_PREFIXES = ["autoclose-", "adl_autoclose", "settlement_autoclose-"];
  var OWN_SOUND_WINDOW_MS = 1e4;
  var FOREIGN_SOUND_WINDOW_MS = 12e4;
  function readOrdinaryOrderSymbol(order) {
    if (!isBinanceSymbol(order.s) || !ORDINARY_TYPES.has(order.o) || !ORDINARY_TYPES.has(order.ot) || !ORDINARY_EXECUTIONS.has(order.x) || typeof order.c !== "string" || order.c.length === 0 || SYSTEM_CLIENT_ID_PREFIXES.some((prefix) => order.c.startsWith(prefix))) return null;
    return order.s;
  }
  function createFillSoundScope({ now, readCurrentSymbol }) {
    let ownFillAt = null;
    let foreignFillAt = null;
    const stats = { ownFills: 0, foreignFills: 0, allowed: 0, suppressed: 0, unattributed: 0 };
    function within(time, windowMs) {
      return time !== null && now() - time <= windowMs;
    }
    return Object.freeze({
      recordOrderUpdate(order) {
        if (!SOUND_STATUSES.has(order.X)) return;
        const symbol = readOrdinaryOrderSymbol(order);
        const currentSymbol = readCurrentSymbol();
        if (symbol === null || currentSymbol === null || symbol === currentSymbol) {
          ownFillAt = now();
          stats.ownFills += 1;
          return;
        }
        foreignFillAt = now();
        stats.foreignFills += 1;
      },
      allowSound() {
        if (within(ownFillAt, OWN_SOUND_WINDOW_MS)) {
          ownFillAt = null;
          stats.allowed += 1;
          return true;
        }
        if (within(foreignFillAt, FOREIGN_SOUND_WINDOW_MS)) {
          stats.suppressed += 1;
          return false;
        }
        stats.unattributed += 1;
        return true;
      },
      snapshot: () => ({ ...stats })
    });
  }

  // src/binance-orderbook-trade/order-sound/install.js
  var ORDER_UPDATE_MARKER = '"ORDER_TRADE_UPDATE"';
  var TRADE_SOUND_PATH = /\/trade-sound\.mp3$/;
  var UNATTRIBUTED_PLAY_LIMIT = 3;
  var SOUND_AFTER_FILL_MS = 3e3;
  var RENAMED_SOUND_LIMIT = 3;
  function isTradeSound(element, view) {
    return element instanceof view.HTMLAudioElement && TRADE_SOUND_PATH.test(new URL(element.src, view.location.href).pathname);
  }
  function installFillSoundScope(view, observeCancellation, onContractBreak) {
    if (typeof onContractBreak !== "function") throw new Error("Fill sound scope requires a contract break handler");
    const scope = createFillSoundScope({
      now: () => view.Date.now(),
      readCurrentSymbol: () => parseFuturesTradingSymbolFromPathname(view.location.pathname)
    });
    const NativeWebSocket = view.WebSocket;
    const nativeAddEventListener = NativeWebSocket.prototype.addEventListener;
    const playDescriptor = Object.getOwnPropertyDescriptor(view.HTMLMediaElement.prototype, "play");
    const nativePlay = playDescriptor.value;
    const accountSockets = /* @__PURE__ */ new Set();
    const breaks = [];
    const reported = /* @__PURE__ */ new Set();
    let orderUpdates = 0;
    let tradeSoundPlays = 0;
    let lastSoundingFillAt = -Infinity;
    let soundingFills = 0;
    const soundsAfterFills = /* @__PURE__ */ new Map();
    function report(reason, detail) {
      if (reported.has(reason)) return;
      reported.add(reason);
      const entry = Object.freeze({ reason, detail });
      breaks.push(entry);
      queueMicrotask(() => onContractBreak(entry));
    }
    function noteOtherAudio(element) {
      if (tradeSoundPlays > 0 || view.Date.now() - lastSoundingFillAt > SOUND_AFTER_FILL_MS) return;
      const { pathname } = new URL(element.currentSrc || element.src, view.location.href);
      const followed = soundsAfterFills.get(pathname) ?? { fills: 0, lastFill: 0 };
      if (followed.lastFill === soundingFills) return;
      followed.fills += 1;
      followed.lastFill = soundingFills;
      soundsAfterFills.set(pathname, followed);
      if (followed.fills === RENAMED_SOUND_LIMIT) {
        report("sound-asset", `${pathname} played after ${followed.fills} fills while ${TRADE_SOUND_PATH.source} never played`);
      }
    }
    function observeFrame(event) {
      if (typeof event.data !== "string" || !event.data.includes(ORDER_UPDATE_MARKER)) return;
      const update = JSON.parse(event.data).data;
      if (update?.e !== "ORDER_TRADE_UPDATE") return;
      orderUpdates += 1;
      if (SOUND_STATUSES.has(update.o?.X)) {
        lastSoundingFillAt = view.Date.now();
        soundingFills += 1;
      }
      scope.recordOrderUpdate(update.o);
      if (event.isTrusted && accountSockets.has(this)) observeCancellation?.(update.o);
    }
    view.WebSocket = new Proxy(NativeWebSocket, {
      construct(target, args, newTarget) {
        const socket = Reflect.construct(target, args, newTarget);
        const { origin, pathname } = new URL(socket.url);
        if (origin === "wss://fstream.binance.com" && pathname === "/private/stream") {
          accountSockets.add(socket);
          Reflect.apply(nativeAddEventListener, socket, ["close", () => accountSockets.delete(socket), { once: true }]);
        }
        Reflect.apply(nativeAddEventListener, socket, ["message", observeFrame]);
        return socket;
      }
    });
    function play() {
      if (isTradeSound(this, view)) {
        tradeSoundPlays += 1;
        if (orderUpdates === 0 && tradeSoundPlays === UNATTRIBUTED_PLAY_LIMIT) {
          report("sound-stream", `Trade sound played ${tradeSoundPlays} times, but no page WebSocket carried ${ORDER_UPDATE_MARKER}`);
        }
        if (!scope.allowSound()) return view.Promise.resolve();
      } else if (this instanceof view.HTMLAudioElement) {
        noteOtherAudio(this);
      }
      return Reflect.apply(nativePlay, this, arguments);
    }
    Object.defineProperty(view.HTMLMediaElement.prototype, "play", { ...playDescriptor, value: play });
    return Object.freeze({
      snapshot: scope.snapshot,
      breaks: () => [...breaks],
      hasAccountStream: () => [...accountSockets].some((socket) => socket.readyState === NativeWebSocket.OPEN)
    });
  }
  function installOrderSoundScope(observeCancellation, { onContractBreak }) {
    if (!isTopLevelTradingPage() || Object.hasOwn(self, "__BINANCE_ORDER_SOUND__")) return;
    const { snapshot, breaks, hasAccountStream } = installFillSoundScope(self, observeCancellation, onContractBreak);
    Object.defineProperty(self, "__BINANCE_ORDER_SOUND__", { value: Object.freeze({ snapshot, breaks }), configurable: true });
    return hasAccountStream;
  }

  // src/binance-orderbook-trade/core/conditional-cancel.js
  var CONDITIONAL_CANCEL_PATH = "/bapi/futures/v1/private/future/order/cancel-algoOrder";
  function readAlgoId(value) {
    if (!Number.isSafeInteger(value) || value <= 0) return null;
    return String(value);
  }
  function readCancellableConditionalOrders(payload, symbol) {
    if (payload?.success !== true || !Array.isArray(payload.data)) {
      throw new Error("open-algo-order response has no data list");
    }
    if (typeof symbol !== "string" || !symbol) throw new Error("Conditional cancellation needs a symbol");
    const cancellable = [];
    let keptCount = 0;
    for (const order of payload.data) {
      if (typeof order?.symbol !== "string" || typeof order.algoStatus !== "string") {
        throw new Error("open-algo-order item lacks symbol or algoStatus");
      }
      if (order.symbol !== symbol || order.algoStatus !== "NEW") continue;
      const algoId = readAlgoId(order.algoId);
      if (order.algoType !== "CONDITIONAL" || algoId === null || typeof order.closePosition !== "boolean") {
        throw new Error(`open-algo-order item has algoType ${JSON.stringify(order.algoType)}, algoId ${JSON.stringify(order.algoId)}, closePosition ${JSON.stringify(order.closePosition)}`);
      }
      const hasQuantity = typeof order.quantity === "string" && /^\d+(?:\.\d+)?$/.test(order.quantity) && /[1-9]/.test(order.quantity);
      if (hasQuantity === order.closePosition) {
        throw new Error(`open-algo-order item has closePosition ${order.closePosition} with quantity ${JSON.stringify(order.quantity)}`);
      }
      if (order.closePosition) {
        keptCount += 1;
        continue;
      }
      cancellable.push({ algoId, clientAlgoId: order.clientAlgoId, orderType: order.orderType, quantity: order.quantity });
    }
    return { cancellable, keptCount };
  }
  function classifyConditionalRow(cellTexts, baseAsset, closePositionLabels) {
    const kept = cellTexts.some((text) => closePositionLabels.includes(text));
    const quantityPattern = new RegExp(`^\\d+(?:\\.\\d+)? ${baseAsset}$`);
    const quantity = cellTexts.filter((text) => quantityPattern.test(text)).length === 1;
    if (kept === quantity) return null;
    return kept ? "kept" : "quantity";
  }
  function createConditionalCancelGuard(allowedAlgoIds) {
    const allowed = new Set(allowedAlgoIds);
    if (allowed.size !== allowedAlgoIds.length || allowed.size === 0) {
      throw new Error("Conditional cancellation needs distinct algo IDs");
    }
    const admitted = /* @__PURE__ */ new Set();
    const refusals = [];
    return {
      admit(body) {
        let request;
        if (typeof body !== "string") {
          refusals.push("request body is not text");
          return null;
        }
        try {
          request = JSON.parse(body);
        } catch {
          refusals.push("request body is not JSON");
          return null;
        }
        const algoId = readAlgoId(request?.algoId);
        if (algoId === null || !allowed.has(algoId)) {
          refusals.push(`algoId ${JSON.stringify(request?.algoId)} is not a cancellable conditional order of this symbol`);
          return null;
        }
        if (admitted.has(algoId)) {
          refusals.push(`algoId ${algoId} was already sent`);
          return null;
        }
        admitted.add(algoId);
        return algoId;
      },
      /** Refuses a request the caller rejects before reading its body. */
      refuse(reason) {
        refusals.push(reason);
        return null;
      },
      get refusals() {
        return [...refusals];
      }
    };
  }
  function isConditionalCancelConfirmed(httpStatus, payload, algoId) {
    return httpStatus === 200 && payload?.success === true && payload.code === "000000" && readAlgoId(payload.data?.algoId) === algoId && payload.data.msg === "success";
  }
  function formatOptionCancelStatus({ basicCleared, cancelledCount, keptCount }) {
    if (!basicCleared && cancelledCount === 0) {
      return keptCount > 0 ? localizedText(
        `无可撤挂单 · 保留全部平仓 ${keptCount} 笔`,
        `No cancellable orders · ${keptCount} close-position kept`
      ) : localizedText("当前交易对无挂单", "No open orders for this symbol");
    }
    const parts2 = [localizedText("撤单已完成", "Cancellation completed")];
    if (cancelledCount > 0) {
      parts2.push(localizedText(
        `条件委托已撤 ${cancelledCount} 笔`,
        `${cancelledCount} conditional cancelled`
      ));
    }
    if (keptCount > 0) {
      parts2.push(localizedText(
        `保留全部平仓 ${keptCount} 笔`,
        `${keptCount} close-position kept`
      ));
    }
    return combineLocalizedText(parts2, " · ");
  }

  // src/binance-orderbook-trade/i18n-usage/install.js
  var USAGE_DATABASE = "pika-i18n-usage";
  var USAGE_LIKE = /i18n[-_]?usage/i;
  var USAGE_OPEN_EXPECTED_MS = 12e4;
  function installI18nUsageBlock(view, { onContractBreak, setTimeout: setTimeout2 }) {
    if (typeof onContractBreak !== "function" || typeof setTimeout2 !== "function") {
      throw new Error("I18n usage block requires a contract break handler and setTimeout");
    }
    const prototype = view.IDBFactory.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, "open");
    const nativeOpen = descriptor.value;
    if (typeof nativeOpen !== "function") throw new Error("I18n usage block requires the native IndexedDB open method");
    const stats = { blocked: 0 };
    const breaks = [];
    const reported = /* @__PURE__ */ new Set();
    function report(key, reason, detail) {
      if (reported.has(key)) return;
      reported.add(key);
      const entry = Object.freeze({ reason, detail });
      breaks.push(entry);
      queueMicrotask(() => onContractBreak(entry));
    }
    function open(name) {
      if (name === USAGE_DATABASE) {
        stats.blocked += 1;
        throw new view.DOMException("", "NotAllowedError");
      }
      if (typeof name === "string" && USAGE_LIKE.test(name)) {
        report(name, "usage-db-name", `Usage-like database opened under a new name: ${name}`);
      }
      return Reflect.apply(nativeOpen, this, arguments);
    }
    setTimeout2(() => {
      if (stats.blocked > 0) return;
      const module = typeof view.__getActiveI18nKeys === "function" ? "present" : "absent";
      report("missing", "usage-db-missing", `No ${USAGE_DATABASE} open within ${USAGE_OPEN_EXPECTED_MS / 1e3} s (Binance usage debug hook ${module})`);
    }, USAGE_OPEN_EXPECTED_MS);
    Object.defineProperty(prototype, "open", { ...descriptor, value: open });
    return Object.freeze({ snapshot: () => ({ ...stats }), breaks: () => [...breaks] });
  }
  function installBinanceI18nUsageBlock({ onContractBreak }) {
    if (!isTopLevelTradingPage() || Object.hasOwn(self, "__BINANCE_I18N_USAGE__")) return;
    const block = installI18nUsageBlock(self, { onContractBreak, setTimeout: self.setTimeout.bind(self) });
    Object.defineProperty(self, "__BINANCE_I18N_USAGE__", { value: block, configurable: true });
  }

  // src/binance-orderbook-trade/core/transfer-batch.js
  var TRANSFER_SOURCE_ORDER = Object.freeze(["MAIN", "CARD", "TOPTION"]);
  var USDT_STEP = "0.00000001";
  var USDT_SCALE2 = 8;
  function requireDecimal2(value, name) {
    const normalized = normalizeDecimalString(value);
    if (normalized === null) throw new Error(`${name} is not a decimal: ${String(value)}`);
    return normalized;
  }
  function smaller(left, right) {
    return compareDecimalStrings(left, right) <= 0 ? left : right;
  }
  function parseTransferWallets(payload) {
    if (payload?.success !== true || !Array.isArray(payload.data)) {
      throw new Error("Transfer wallet response is invalid");
    }
    const readAssets = (code) => {
      const wallets = payload.data.filter((wallet) => wallet?.accountType === code && wallet.activate === true);
      if (wallets.length > 1) throw new Error(`Transfer wallet ${code} is duplicated`);
      if (wallets.length === 0) return null;
      if (!Array.isArray(wallets[0].assetBalances)) throw new Error(`Transfer wallet ${code} has no asset list`);
      return wallets[0].assetBalances.filter((asset) => asset?.asset === "USDT");
    };
    const balances = {};
    for (const code of TRANSFER_SOURCE_ORDER) {
      const assets = readAssets(code);
      if (assets?.length > 1) throw new Error(`Transfer wallet ${code} lists USDT twice`);
      balances[code] = assets === null ? null : requireDecimal2(assets.length === 0 ? "0" : assets[0].free, `${code} free balance`);
    }
    return {
      balances,
      // Binance asks for the Futures deposit limit only when that wallet already lists USDT.
      depositLimited: (readAssets("FUTURE")?.length ?? 0) > 0
    };
  }
  function parseResidualDeposit(payload) {
    const value = payload?.data?.residualDeposit;
    if (value === void 0 || value === null) return "0";
    if (Number(value) === -1) return null;
    return requireDecimal2(value, "Futures deposit limit");
  }
  function resolveTransferAvailable(free, residualDeposit) {
    return floorDecimalToStep(residualDeposit === null ? free : smaller(free, residualDeposit), USDT_STEP);
  }
  function selectTransferSource(balances, currentCode, minimum) {
    if (!TRANSFER_SOURCE_ORDER.includes(currentCode)) throw new Error(`Unknown transfer source: ${currentCode}`);
    const funded = (code) => balances[code] !== null && isDecimalAtLeast(balances[code], minimum);
    if (balances[currentCode] === null || funded(currentCode)) return currentCode;
    return TRANSFER_SOURCE_ORDER.find(funded) ?? null;
  }
  function readTransferBatch(serialized) {
    if (serialized === null) return { version: 1, baselines: {} };
    const record = JSON.parse(serialized);
    const entries = Object.entries(record?.baselines ?? { invalid: null });
    if (record?.version !== 1 || !entries.every(([code, value]) => TRANSFER_SOURCE_ORDER.includes(code) && isPositiveDecimalString(value))) {
      throw new Error("Invalid transfer batch record");
    }
    return record;
  }
  function advanceTransferBatch(record, balances, minimum) {
    const baselines = { ...record.baselines };
    for (const code of TRANSFER_SOURCE_ORDER) {
      const balance = balances[code];
      if (balance === null) continue;
      if (!isDecimalAtLeast(balance, minimum)) delete baselines[code];
      else if (!baselines[code] || compareDecimalStrings(balance, baselines[code]) > 0) baselines[code] = balance;
    }
    return { version: 1, baselines };
  }
  function settleTransferBatch(record, { source, balance, amount, minimum }) {
    const remaining = subtractDecimalStrings(balance, amount);
    if (remaining !== null && isDecimalAtLeast(remaining, minimum)) return record;
    const baselines = { ...record.baselines };
    delete baselines[source];
    return { version: 1, baselines };
  }
  function dropTransferBaselines(record, sources) {
    return {
      version: 1,
      baselines: Object.fromEntries(Object.entries(record.baselines).filter(([code]) => !sources.includes(code)))
    };
  }
  function resolveTransferSlice({ baseline, splits, available, minimum }) {
    if (!Number.isSafeInteger(splits) || splits < 1) throw new Error(`Invalid transfer split: ${splits}`);
    if (!isPositiveDecimalString(available)) return null;
    const parsed = parseDecimalString(floorDecimalToStep(baseline, USDT_STEP));
    if (parsed === null) throw new Error(`Invalid transfer baseline: ${String(baseline)}`);
    const units = parsed.digits * 10n ** BigInt(USDT_SCALE2 - parsed.scale);
    const slice = formatDecimalParts(units / BigInt(splits), USDT_SCALE2);
    const remaining = subtractDecimalStrings(available, slice);
    return isPositiveDecimalString(slice) && remaining !== null && isDecimalAtLeast(remaining, minimum) ? slice : available;
  }

  // src/binance-orderbook-trade/dom/transfer-dialog.js
  var TRANSFER_DIALOG_SELECTOR = ".bn-modal.transfer-warp";
  var TRANSFER_BUTTON_SELECTOR = '[data-testid="orderform-transfer-button"]';
  var TRANSFER_NOTICE_ATTRIBUTE = "data-jh-transfer-notice";
  var NOTICE_STYLE_ID = "jh-transfer-notice-style";
  var MANUAL_CONTROL_SELECTOR = '[role="combobox"], [role="option"], button, .transfer-wallet_convert-icon';
  function readAccountCode(element) {
    const text = element?.textContent ?? "";
    return Object.keys(BINANCE_PAGE_TEXT.transferAccount).find((code) => matchesBinancePageText(text, BINANCE_PAGE_TEXT.transferAccount[code])) ?? null;
  }
  function findTransferIcons(document2) {
    return Array.from(document2.querySelectorAll("svg[aria-label]")).filter((icon) => matchesBinancePageText(icon.getAttribute("aria-label"), BINANCE_PAGE_TEXT.transferAction));
  }
  function findTransferOpener(target) {
    const button = target.closest?.(TRANSFER_BUTTON_SELECTOR);
    if (button) return button;
    const icon = target.closest?.("svg[aria-label]");
    return icon && matchesBinancePageText(icon.getAttribute("aria-label"), BINANCE_PAGE_TEXT.transferAction) ? icon : null;
  }
  function findTransferDialog(document2) {
    return document2.querySelector(TRANSFER_DIALOG_SELECTOR);
  }
  function readConfirmButton(dialog) {
    const buttons = dialog.querySelectorAll(".bn-modal-footer button.bn-button__primary");
    if (buttons.length !== 1 || buttons[0].disabled || buttons[0].getAttribute("aria-disabled") === "true") return null;
    return buttons[0];
  }
  function readTransferDialog(dialog) {
    const content = dialog.querySelector(".transfer-content");
    if (!content) return null;
    const selects = content.querySelectorAll('.transfer-wallet_content__select [role="combobox"]');
    if (selects.length > 2) return { managed: false };
    const from = readAccountCode(selects[0]);
    const to = readAccountCode(selects[1]);
    if (selects.length === 2 && to !== "FUTURE") return { managed: false, from, to };
    const coinField = content.querySelector(".transfer-coin_single-formItem .bn-select-field-input");
    const coin = coinField?.querySelector(".transfer-coin_choice .typography-subtitle1") ?? null;
    const amountInput = content.querySelector(".transfer-amount-input input");
    const available = content.querySelector(".transfer-available-label")?.closest(".flex-align")?.lastElementChild ?? null;
    const missing = [
      [selects.length === 2, "account selects"],
      [coin || coinField?.textContent.trim() === "", "coin"],
      [amountInput, "amount input"],
      [available && !available.querySelector(".transfer-available-label"), "available balance"]
    ].filter(([found]) => !found).map(([, name]) => name);
    if (missing.length > 0) throw new Error(`transfer dialog lacks: ${missing.join(", ")}`);
    return {
      managed: true,
      from,
      to,
      coin: coin && coin.textContent.trim(),
      amountInput,
      available,
      availableText: available.textContent.replace(/\s*USDT\s*$/, "").trim(),
      confirmButton: readConfirmButton(dialog),
      hasError: Array.from(content.querySelectorAll(".bn-formItem-errMsg")).some((element) => element.textContent.trim() !== "")
    };
  }
  function findSelectableSources(dialog, code) {
    const list = dialog.querySelector('.transfer-wallet_content__select [role="listbox"]');
    return Array.from(list?.querySelectorAll('[role="option"]') ?? []).filter((option) => readAccountCode(option) === code && option.getAttribute("aria-disabled") !== "true");
  }
  function isTransferDialogSourceSelectable(dialog, code) {
    return findSelectableSources(dialog, code).length > 0;
  }
  function selectTransferDialogSource(dialog, code) {
    const options = findSelectableSources(dialog, code);
    if (options.length !== 1) throw new Error(`${options.length} source options for ${code}`);
    options[0].click();
  }
  function setTransferDialogAmount(input, amount) {
    const view = input.ownerDocument.defaultView;
    Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, "value").set.call(input, amount);
    input.dispatchEvent(new view.Event("input", { bubbles: true }));
  }
  function isManualTransferControl(event, dialog) {
    if (!event.isTrusted || !dialog.contains(event.target)) return false;
    if (event.type === "input") return true;
    const control = event.target.closest?.(MANUAL_CONTROL_SELECTOR);
    return !!control && dialog.querySelector(".transfer-content")?.contains(control) === true;
  }
  function ensureNoticeStyle(document2) {
    if (document2.getElementById(NOTICE_STYLE_ID)) return;
    const style = document2.createElement("style");
    style.id = NOTICE_STYLE_ID;
    style.textContent = `
    [${TRANSFER_NOTICE_ATTRIBUTE}] { display: inline-block; position: relative; visibility: hidden; }
    [${TRANSFER_NOTICE_ATTRIBUTE}]::after {
      content: attr(${TRANSFER_NOTICE_ATTRIBUTE}); position: absolute; top: 0; left: 0; white-space: nowrap; visibility: visible;
    }
  `;
    document2.head.appendChild(style);
  }
  function setTransferDialogNotice(available, text) {
    if (text === null) {
      available.removeAttribute(TRANSFER_NOTICE_ATTRIBUTE);
      return;
    }
    ensureNoticeStyle(available.ownerDocument);
    if (available.getAttribute(TRANSFER_NOTICE_ATTRIBUTE) !== text) {
      available.setAttribute(TRANSFER_NOTICE_ATTRIBUTE, text);
    }
  }

  // src/binance-orderbook-trade/transfer-dialog/assistant.js
  var WALLET_PATH = "/bapi/asset/v2/private/asset-service/wallet/balance";
  var RESIDUAL_PATH = "/bapi/futures/v1/private/future/user-data/get-asset-residual-deposit";
  var TRANSFER_PATH = "/bapi/asset/v1/private/asset-service/wallet/transfer";
  var PATHS = [WALLET_PATH, RESIDUAL_PATH, TRANSFER_PATH];
  var RESIDUAL_REUSE_MS = 1e4;
  var AVAILABLE_SETTLE_MS = 5e3;
  var DIALOG_REQUEST_GRACE_MS = 5e3;
  var SOURCE_SWITCH_GRACE_MS = 1e3;
  var SOURCE_OPTION_GRACE_MS = 5e3;
  var DIALOG_REPLACE_MS = 2e3;
  var WALLET_REQUEST_GRACE_MS = 3e3;
  var COIN_GRACE_MS = 2e4;
  var AUTO_CONFIRM_OPEN_MS = 1e4;
  var AUTO_CONFIRM_MAX_MS = 2e4;
  var CONFIRM_READY_GRACE_MS = 5e3;
  var CONFIRM_REQUEST_GRACE_MS = 5e3;
  var TRANSFER_RESPONSE_MAX_MS = 3e4;
  async function readPayload(response) {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (payload?.success !== true) throw new Error(payload?.message || "Binance rejected the request");
    return payload;
  }
  function createTransferDialogAssistant({
    view,
    storage,
    splits,
    minimum,
    readStorageKey,
    copy,
    onContractBreak,
    onError,
    runTransfer,
    onAutoConfirmed,
    onUnknownTransfer
  }) {
    const { document: document2 } = view;
    const reported = /* @__PURE__ */ new Set();
    let session = null;
    let sessionCount = 0;
    let confirmRequestedAt = null;
    const unanswered = /* @__PURE__ */ new Set();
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
      document2.removeEventListener("click", current.onManual, true);
      document2.removeEventListener("input", current.onManual, true);
      if (current.available) setTransferDialogNotice(current.available, null);
    }
    function attachDialog(current, dialog) {
      current.observer.disconnect();
      view.clearTimeout(current.settleTimer);
      view.clearTimeout(current.sourceTimer);
      Object.assign(current, {
        dialog,
        manual: false,
        sourceDecided: false,
        filled: false,
        settledSource: null,
        settleTimer: null,
        sourceTimer: null,
        available: null
      });
      current.observer.observe(dialog, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["aria-disabled", "disabled"]
      });
      current.observer.observe(document2.body, { childList: true });
    }
    function followDialog(current, dialog) {
      if (current.ended || current.dialog === dialog) return current.dialog === dialog;
      if (dialog && view.performance.now() - current.startedAt < DIALOG_REPLACE_MS) {
        attachDialog(current, dialog);
        return true;
      }
      endSession(current);
      return false;
    }
    function setResultUnknown(unknown) {
      resultUnknown = unknown;
      onUnknownTransfer(unknown);
    }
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
        deadline: requestedAt + AUTO_CONFIRM_MAX_MS,
        source: null,
        amount: null,
        pending: false,
        clicked: false,
        settled: false,
        finish: null
      };
    }
    function releaseAutoConfirm() {
      confirmRequestedAt = null;
      if (session?.auto && (!session.auto.clicked || session.auto.settled)) session.auto = null;
    }
    function readConfirmable(current, auto) {
      if (current.ended || current.auto !== auto || current.manual || view.performance.now() > auto.deadline) return null;
      const state = current.dialog.isConnected ? readTransferDialog(current.dialog) : null;
      const ready = state?.managed && state.confirmButton && !state.hasError && state.to === "FUTURE" && state.coin === "USDT" && state.from === auto.source && current.settledSource === auto.source && compareDecimalStrings(state.amountInput.value, auto.amount) === 0 && compareDecimalStrings(state.availableText, auto.amount) >= 0;
      return ready ? state.confirmButton : null;
    }
    function confirmWhenReady(current) {
      const { auto } = current;
      if (!auto || auto.amount === null || auto.pending || auto.clicked || !readConfirmable(current, auto)) return;
      auto.pending = true;
      runTransfer(async () => {
        auto.pending = false;
        const button = readConfirmable(current, auto);
        if (!button) return;
        const result = new Promise((resolve) => {
          auto.finish = (outcome2) => {
            auto.settled = true;
            resolve(outcome2);
          };
        });
        auto.clicked = true;
        unanswered.add(auto);
        const requestTimer = view.setTimeout(() => {
          report("confirm-request", "the confirm button sent no transfer request");
          auto.finish("unknown");
        }, CONFIRM_REQUEST_GRACE_MS);
        auto.requestSent = () => view.clearTimeout(requestTimer);
        button.click();
        const outcome = await result;
        view.clearTimeout(requestTimer);
        unanswered.delete(auto);
        if (outcome === "success") onAutoConfirmed();
        if (outcome === "unknown") setResultUnknown(true);
      }).then((result) => {
        if (result?.status === "not_started") current.auto = null;
      }).catch(onError);
    }
    function ensureSession() {
      const dialog = findTransferDialog(document2);
      if (!dialog) return null;
      if (session && followDialog(session, dialog)) return session;
      const current = {
        ended: false,
        startedAt: view.performance.now(),
        wallets: null,
        walletFailed: false,
        walletTimer: null,
        coinTimer: null,
        residual: void 0,
        shared: null,
        batch: null,
        batchRequested: false,
        auto: takeAutoConfirm()
      };
      current.onManual = (event) => {
        if (!current.dialog.isConnected) endSession(current);
        else if (isManualTransferControl(event, current.dialog)) current.manual = true;
      };
      current.observer = new view.MutationObserver(() => render(current));
      attachDialog(current, dialog);
      current.walletTimer = view.setTimeout(() => {
        endSession(current);
        report("dialog-request", "the dialog sent no wallet balance request");
      }, WALLET_REQUEST_GRACE_MS);
      current.coinTimer = view.setTimeout(() => {
        if (!current.dialog.isConnected || readTransferDialog(current.dialog)?.coin !== null) return;
        endSession(current);
        report("dialog-structure", "the coin field stayed empty");
      }, COIN_GRACE_MS);
      document2.addEventListener("click", current.onManual, true);
      document2.addEventListener("input", current.onManual, true);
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
      if (current.manual || current.filled || current.batch === null || state.amountInput.value !== "") return;
      const baseline = current.batch.baselines[state.from];
      if (!baseline) return;
      const amount = resolveTransferSlice({
        baseline,
        splits: splits[state.from],
        available: normalizeDecimalString(state.availableText),
        minimum
      });
      if (amount === null) return;
      current.filled = true;
      setTransferDialogAmount(state.amountInput, amount);
      view.setTimeout(() => {
        if (current.ended || current.manual) return;
        if (compareDecimalStrings(state.amountInput.value, amount) !== 0) {
          report("amount-input", `wrote ${amount}, dialog kept "${state.amountInput.value}"`);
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
        if (state?.confirmButton === null && !state.hasError) {
          report("confirm-button", `the confirm button stayed unavailable for ${amount}`);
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
        current.settledSource = source;
        current.filled = true;
        setTransferDialogNotice(state.available, null);
        if (!isPositiveDecimalString(state.availableText)) {
          report("available-balance", `expected ${expected}, dialog shows "${state.availableText}"`);
        }
      }, AVAILABLE_SETTLE_MS);
    }
    function switchSource(current, target) {
      try {
        selectTransferDialogSource(current.dialog, target);
      } catch (error) {
        current.manual = true;
        report("source-select", error);
        return;
      }
      view.setTimeout(() => {
        if (current.ended || current.manual || !current.dialog.isConnected) return;
        const state = readTransferDialog(current.dialog);
        if (state?.from === target && state.to === "FUTURE") return;
        current.manual = true;
        report("source-select", `selected ${target}, dialog shows ${state?.from} to ${state?.to}`);
      }, SOURCE_SWITCH_GRACE_MS);
    }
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
      if (coin !== null && coin !== "USDT" || !TRANSFER_SOURCE_ORDER.includes(from)) {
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
      if (depositLimited && current.residual === void 0) {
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
      if (!current.dialog.isConnected && !followDialog(current, findTransferDialog(document2))) return;
      let state;
      try {
        state = readTransferDialog(current.dialog);
      } catch (error) {
        endSession(current);
        report("dialog-structure", error);
        return;
      }
      if (state?.managed) {
        renderState(current, state);
        confirmWhenReady(current);
      } else if (state && current.available) setTransferDialogNotice(current.available, null);
    }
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
          report("wallet-response", error);
          return;
        }
        current.walletFailed = false;
        render(current);
      }, () => {
        current.walletFailed = current.wallets === null;
        render(current);
      });
    }
    function requestResidual(current, body, send) {
      const reuse = current.shared;
      if (reuse && reuse.body === body && view.performance.now() - reuse.at < RESIDUAL_REUSE_MS) {
        return reuse.accepted.then((response) => response.clone(), () => sendResidual(current, body, send));
      }
      return sendResidual(current, body, send);
    }
    function sendResidual(current, body, send) {
      const request = send();
      const copyOf = request.then((response) => response.clone());
      const payload = copyOf.then((response) => readPayload(response.clone()));
      const accepted = Promise.all([copyOf, payload]).then(([response]) => response);
      accepted.catch(() => {
      });
      const entry = { body, at: view.performance.now(), accepted };
      current.shared = entry;
      payload.then(parseResidualDeposit).then((residual) => {
        current.residual = residual;
      }, () => {
        if (current.shared === entry) current.shared = null;
        current.residual = "0";
      }).then(() => render(current));
      return request;
    }
    async function readTransferOutcome(response) {
      try {
        const { ok, body } = await response.then(async (value) => ({ ok: value.ok, body: await value.clone().json() }));
        if (!ok || typeof body?.success !== "boolean") return "unknown";
        return body.success ? "success" : "rejected";
      } catch {
        return "unknown";
      }
    }
    async function trackTransfer(response) {
      const transfer = {};
      unanswered.add(transfer);
      const outcome = await new Promise((resolve) => {
        const timer = view.setTimeout(() => resolve("unknown"), TRANSFER_RESPONSE_MAX_MS);
        void readTransferOutcome(response).then((value) => {
          view.clearTimeout(timer);
          resolve(value);
        });
      });
      unanswered.delete(transfer);
      if (outcome === "unknown") setResultUnknown(true);
      return outcome;
    }
    function matchesConfirmed(auto, body) {
      const { asset, amount, kindType } = JSON.parse(body);
      return asset === "USDT" && kindType === `${auto.source}_FUTURE` && compareDecimalStrings(String(amount), auto.amount) === 0;
    }
    function observeTransfer(current, body, outcome) {
      const balances = current.wallets?.balances ?? {};
      const { auto } = current;
      endSession(current);
      if (auto?.clicked) {
        auto.requestSent();
        void outcome.then(auto.finish);
      }
      outcome.then(async (result) => {
        if (result !== "success") return;
        const { asset, amount, kindType } = JSON.parse(body);
        const source = kindType.split("_")[0];
        const balance = balances[source] ?? null;
        if (asset !== "USDT" || balance === null) return;
        const key = await readStorageKey();
        const record = readTransferBatch(storage.getItem(key));
        storage.setItem(key, JSON.stringify(settleTransferBatch(record, { source, balance, amount, minimum })));
      }).catch(onError);
    }
    document2.addEventListener("click", (event) => {
      const opening = findTransferOpener(event.target) !== null;
      if (event.isTrusted && event.detail <= 1) {
        releaseAutoConfirm();
        if (opening && !event.altKey) confirmRequestedAt = view.performance.now();
      }
      if (!opening) return;
      const before = sessionCount;
      const check = (seen) => view.setTimeout(() => {
        const opened = document2.querySelector('.bn-modal [role="dialog"]');
        if (!opened || sessionCount !== before || session?.dialog.isConnected) return;
        if (opened === seen) report("dialog-request", "the transfer button opened no recognized dialog request");
        else check(opened);
      }, DIALOG_REQUEST_GRACE_MS);
      check(null);
    }, true);
    for (const type of ["pointerdown", "keydown"]) {
      document2.addEventListener(type, (event) => {
        if (event.isTrusted) releaseAutoConfirm();
      }, true);
    }
    return {
      /** Sends one page request, sharing or observing it when it belongs to the open dialog. */
      request({ url, method, body, send }) {
        if (!PATHS.some((path) => url.includes(path))) return send();
        const { origin, pathname } = new URL(url, view.location.href);
        if (origin !== view.location.origin || !PATHS.includes(pathname)) return send();
        const current = ensureSession();
        const transfers = pathname === TRANSFER_PATH && method === "POST";
        if (!current || current.ended) {
          const request2 = send();
          if (transfers) void trackTransfer(request2.then((response) => response.clone()));
          return request2;
        }
        if (pathname === RESIDUAL_PATH && method === "POST" && body === '{"asset":"USDT"}') {
          renderSoon(current);
          return requestResidual(current, body, send);
        }
        if (transfers && current.auto?.clicked && !matchesConfirmed(current.auto, body)) {
          report("confirm-request", "the confirmed transfer differs from the filled one");
          current.auto.finish("rejected");
          return Promise.reject(new TypeError("Transfer request blocked"));
        }
        const request = send();
        const observe = () => request.then((response) => response.clone());
        if (pathname === WALLET_PATH && method === "GET") {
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
          storage.setItem(storageKey, JSON.stringify(dropTransferBaselines(record, ["MAIN", "CARD"])));
        } catch (error) {
          onError(error);
        }
      }
    };
  }

  // src/binance-orderbook-trade/core/binance-csrf-token.js
  var SESSION_COOKIE = "cr00";
  var SHIFTS = [
    7,
    12,
    17,
    22,
    7,
    12,
    17,
    22,
    7,
    12,
    17,
    22,
    7,
    12,
    17,
    22,
    5,
    9,
    14,
    20,
    5,
    9,
    14,
    20,
    5,
    9,
    14,
    20,
    5,
    9,
    14,
    20,
    4,
    11,
    16,
    23,
    4,
    11,
    16,
    23,
    4,
    11,
    16,
    23,
    4,
    11,
    16,
    23,
    6,
    10,
    15,
    21,
    6,
    10,
    15,
    21,
    6,
    10,
    15,
    21,
    6,
    10,
    15,
    21
  ];
  var SINES = [
    3614090360,
    3905402710,
    606105819,
    3250441966,
    4118548399,
    1200080426,
    2821735955,
    4249261313,
    1770035416,
    2336552879,
    4294925233,
    2304563134,
    1804603682,
    4254626195,
    2792965006,
    1236535329,
    4129170786,
    3225465664,
    643717713,
    3921069994,
    3593408605,
    38016083,
    3634488961,
    3889429448,
    568446438,
    3275163606,
    4107603335,
    1163531501,
    2850285829,
    4243563512,
    1735328473,
    2368359562,
    4294588738,
    2272392833,
    1839030562,
    4259657740,
    2763975236,
    1272893353,
    4139469664,
    3200236656,
    681279174,
    3936430074,
    3572445317,
    76029189,
    3654602809,
    3873151461,
    530742520,
    3299628645,
    4096336452,
    1126891415,
    2878612391,
    4237533241,
    1700485571,
    2399980690,
    4293915773,
    2240044497,
    1873313359,
    4264355552,
    2734768916,
    1309151649,
    4149444226,
    3174756917,
    718787259,
    3951481745
  ];
  function md5Hex(text) {
    const bytes = new TextEncoder().encode(text);
    const paddedLength = (bytes.length + 8 >> 6) + 1 << 6;
    const message = new Uint8Array(paddedLength);
    message.set(bytes);
    message[bytes.length] = 128;
    const view = new DataView(message.buffer);
    const bitLength = bytes.length * 8;
    view.setUint32(paddedLength - 8, bitLength >>> 0, true);
    view.setUint32(paddedLength - 4, Math.floor(bitLength / 2 ** 32), true);
    let a0 = 1732584193;
    let b0 = 4023233417;
    let c0 = 2562383102;
    let d0 = 271733878;
    const words = new Uint32Array(16);
    for (let offset = 0; offset < paddedLength; offset += 64) {
      for (let i = 0; i < 16; i += 1) words[i] = view.getUint32(offset + i * 4, true);
      let a = a0;
      let b = b0;
      let c = c0;
      let d = d0;
      for (let i = 0; i < 64; i += 1) {
        let f;
        let g;
        if (i < 16) {
          f = b & c | ~b & d;
          g = i;
        } else if (i < 32) {
          f = d & b | ~d & c;
          g = (5 * i + 1) % 16;
        } else if (i < 48) {
          f = b ^ c ^ d;
          g = (3 * i + 5) % 16;
        } else {
          f = c ^ (b | ~d);
          g = 7 * i % 16;
        }
        const sum = a + f + SINES[i] + words[g] >>> 0;
        a = d;
        d = c;
        c = b;
        b = b + (sum << SHIFTS[i] | sum >>> 32 - SHIFTS[i]) >>> 0;
      }
      a0 = a0 + a >>> 0;
      b0 = b0 + b >>> 0;
      c0 = c0 + c >>> 0;
      d0 = d0 + d >>> 0;
    }
    const digest = new DataView(new ArrayBuffer(16));
    [a0, b0, c0, d0].forEach((word, i) => digest.setUint32(i * 4, word, true));
    return Array.from(new Uint8Array(digest.buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
  }
  function readBinanceSessionCookie(cookieString) {
    const values = cookieString.split(";").flatMap((pair) => {
      const separator = pair.indexOf("=");
      return separator !== -1 && pair.slice(0, separator).trim() === SESSION_COOKIE ? [pair.slice(separator + 1).trim()] : [];
    });
    if (values.length > 1) throw new Error(`币安会话 cookie cr00 出现 ${values.length} 个，无法确定当前会话`);
    return values[0] ?? null;
  }
  function readBinanceCsrfToken(cookieString) {
    const session = readBinanceSessionCookie(cookieString);
    if (session === null) throw new Error("币安未登录：缺少 cr00 cookie");
    return md5Hex(session);
  }

  // src/binance-orderbook-trade/core/signed-out-recovery.js
  var SIGNED_OUT_RELOAD_STORAGE_KEY = "jh-signed-out-reload-at";
  function parseSignedOutReloadRecord(raw) {
    if (raw === null) return null;
    const reloadedAt = Number(raw);
    if (!Number.isSafeInteger(reloadedAt) || reloadedAt <= 0 || String(reloadedAt) !== raw) {
      throw new Error(`未登录自动刷新记录无效：${raw}`);
    }
    return reloadedAt;
  }
  function decideSignedOutRecovery({ now, signedOutSince, graceMs, reloadedAt }) {
    if (signedOutSince === null || now - signedOutSince < graceMs) return "wait";
    return reloadedAt === null ? "reload" : "exhausted";
  }

  // src/binance-orderbook-trade/dom/signed-out-render.js
  var MODE_TABS_ID = "position-direction";
  function isSignedInRender(root) {
    return root.getElementById(MODE_TABS_ID) !== null;
  }
  function isSignedOutRender(root, { signInLabels, isVisible, exclude }) {
    if (isSignedInRender(root)) return false;
    return Array.from(root.querySelectorAll("a, button")).some((element) => signInLabels.includes(element.textContent.trim()) && !exclude?.contains(element) && isVisible(element));
  }

  // src/binance-orderbook-trade/dom/orderbook-order-dots.js
  var CONDITIONAL_TRIGGER_ATTRIBUTE = "data-jh-conditional-trigger";
  var STYLE_ID2 = "jh-orderbook-order-dots-style";
  var PRICE_SELECTOR = "#futuresOrderbook .orderbook-progress :is(.ask-light, .bid-light).emit-price";
  var MARKED_SELECTOR = `#futuresOrderbook [${CONDITIONAL_TRIGGER_ATTRIBUTE}]`;
  var DOT_PX = 5.6;
  var DOT_OPACITY = 0.8;
  var OrderbookPriceCellError = class extends Error {
  };
  function normalizeTriggerPrice(value) {
    if (typeof value !== "string") return null;
    const raw = value.trim();
    const normalized = normalizeDecimalString(raw);
    if (normalized !== null) return normalized;
    const match = /^(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/.exec(raw);
    if (!match) return null;
    const exponent = Number(match[3]);
    if (!Number.isSafeInteger(exponent)) return null;
    const integerPart = match[1];
    const fractionPart = match[2] ?? "";
    const digits = integerPart + fractionPart;
    const decimalPosition = integerPart.length + exponent;
    const expandedLength = decimalPosition <= 0 ? 2 - decimalPosition + digits.length : Math.max(decimalPosition, digits.length + 1);
    if (expandedLength > 256) return null;
    const expanded = decimalPosition <= 0 ? `0.${"0".repeat(-decimalPosition)}${digits}` : decimalPosition >= digits.length ? `${digits}${"0".repeat(decimalPosition - digits.length)}` : `${digits.slice(0, decimalPosition)}.${digits.slice(decimalPosition)}`;
    return normalizeDecimalString(expanded);
  }
  function readConditionalTriggerPrices(payload, symbol) {
    if (payload?.success !== true || !Array.isArray(payload.data)) {
      throw new Error("open-algo-order response has no data list");
    }
    const prices = /* @__PURE__ */ new Set();
    for (const order of payload.data) {
      if (typeof order?.symbol !== "string" || typeof order.algoStatus !== "string" || typeof order.orderType !== "string") {
        throw new Error("open-algo-order item lacks symbol, algoStatus or orderType");
      }
      if (order.symbol !== symbol || order.algoStatus !== "NEW") continue;
      if (order.orderType === "TRAILING_STOP_MARKET" && order.triggerPrice === null) continue;
      const price = normalizeTriggerPrice(order.triggerPrice);
      if (!isPositiveDecimalString(price)) {
        throw new Error(`open-algo-order ${order.orderType} has trigger price ${JSON.stringify(order.triggerPrice)}`);
      }
      prices.add(price);
    }
    return [...prices];
  }
  function triggerLevels(triggers, step) {
    const ask = /* @__PURE__ */ new Set();
    const bid = /* @__PURE__ */ new Set();
    for (const trigger of triggers) {
      const floor = normalizeDecimalString(floorDecimalToStep(trigger, step));
      bid.add(floor);
      ask.add(compareDecimalStrings(floor, trigger) === 0 ? floor : normalizeDecimalString(addDecimalStrings(floor, step)));
    }
    return { ask, bid };
  }
  function markConditionalTriggerRows(document2, triggers, step) {
    if (!step || triggers.length === 0) {
      for (const text of document2.querySelectorAll(MARKED_SELECTOR)) text.removeAttribute(CONDITIONAL_TRIGGER_ATTRIBUTE);
      return 0;
    }
    const levels = triggerLevels(triggers, step);
    let marked = 0;
    let missing = null;
    for (const priceNode of document2.querySelectorAll(PRICE_SELECTOR)) {
      const price = normalizeDecimalString(priceNode.textContent.replace(/,/g, "").trim());
      const holds = price !== null && (priceNode.classList.contains("ask-light") ? levels.ask : levels.bid).has(price);
      const text = priceNode.querySelector(":scope > span");
      if (holds && !text) missing = price;
      if (holds && text) marked += 1;
      if (text && holds !== text.hasAttribute(CONDITIONAL_TRIGGER_ATTRIBUTE)) text.toggleAttribute(CONDITIONAL_TRIGGER_ATTRIBUTE, holds);
    }
    if (missing !== null) throw new OrderbookPriceCellError(`order book price ${missing} has no text span`);
    return marked;
  }
  function ensureOrderbookOrderDotStyle(document2) {
    if (document2.getElementById(STYLE_ID2)) return;
    const style = document2.createElement("style");
    style.id = STYLE_ID2;
    const shift = `calc((3px - ${DOT_PX}px) / 2)`;
    style.textContent = `
    #futuresOrderbook .orderbook-progress .progress-dot {
      width: ${DOT_PX}px; height: ${DOT_PX}px; transform: translate(${shift}, ${shift});
      box-shadow: 0 0 0 1px ${BINANCE_THEME.surface}; opacity: ${DOT_OPACITY};
    }
    ${MARKED_SELECTOR}::after {
      content: ''; position: absolute; top: calc(50% - ${DOT_PX / 2}px); margin-inline-start: 5px;
      width: ${DOT_PX}px; height: ${DOT_PX}px; border-radius: 50%; pointer-events: none;
      background: ${BINANCE_THEME.text}; opacity: ${DOT_OPACITY};
    }
  `;
    document2.head.appendChild(style);
  }

  // src/binance-orderbook-trade/index.user.js
  var activeCancelReceipts = null;
  var observeTakerOrderUpdate = null;
  var recentTerminalOrders = [];
  var RECENT_TERMINAL_ORDER_LIMIT = 200;
  function observeAccountOrderUpdate(order) {
    if (isTerminalOrderFrame(order)) {
      recentTerminalOrders.push(order);
      if (recentTerminalOrders.length > RECENT_TERMINAL_ORDER_LIMIT) recentTerminalOrders.shift();
    }
    activeCancelReceipts?.observeOrderUpdate(order);
    observeTakerOrderUpdate?.(order);
  }
  var dependencyBreaks = [];
  var renderDependencyAlert = null;
  function reportDependencyBreak(area) {
    return ({ reason, detail }) => {
      const entry = Object.freeze({ area, reason, detail });
      dependencyBreaks.push(entry);
      console.error("[订单簿下单] Binance dependency check failed", entry);
      renderDependencyAlert?.();
    };
  }
  installBinanceI18nUsageBlock({ onContractBreak: reportDependencyBreak("i18n-usage") });
  installChartWriteFilter({
    onOrderLineContractBreak: reportDependencyBreak("chart-save"),
    onWriteFilterContractBreak: reportDependencyBreak("chart-write")
  });
  var hasCancellationAccountStream = installOrderSoundScope(
    observeAccountOrderUpdate,
    { onContractBreak: reportDependencyBreak("trade-sound") }
  );
  (function initializeOrderbookTrade() {
    "use strict";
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
      DEBUG: false
    };
    const LOCAL_QTY_MULTIPLIER_PREFIX = "jh_binance_qty_multiplier_v2";
    const LOCAL_CLOSE_SIDE_KEY = "jh_binance_close_side";
    const LOCAL_OPEN_SIDE_KEY = "jh_binance_open_side";
    const LOCAL_LADDER_OPEN_PERCENT_KEY = "jh_binance_ladder_open_percent";
    const LOCAL_LADDER_CLOSE_PERCENT_KEY = "jh_binance_ladder_close_percent";
    const LOCAL_LADDER_OPEN_LEVELS_KEY = "jh_binance_ladder_open_levels";
    const LOCAL_LADDER_CLOSE_LEVELS_KEY = "jh_binance_ladder_close_levels";
    const LOCAL_LADDER_OPEN_STEP_KEY = "jh_binance_ladder_open_step";
    const LOCAL_LADDER_CLOSE_STEP_KEY = "jh_binance_ladder_close_step";
    const LOCAL_LADDER_OPEN_TAKER_KEY = "jh_binance_ladder_open_taker";
    const LOCAL_LADDER_CLOSE_TAKER_KEY = "jh_binance_ladder_close_taker";
    const LOCAL_ORDERBOOK_PRECISION_SAMPLES_PREFIX = "jh_binance_orderbook_precision_samples_v3";
    const BINANCE_PERSIST_KEY = "persist:futures-trade-ui";
    const BINANCE_POST_ONLY_ORDER_TYPE = "POST_ONLY";
    const BINANCE_CONDITIONAL_ORDER_TYPE = "CONDITIONAL";
    const BINANCE_POST_ONLY_TIME_IN_FORCE = "GTC";
    const PANEL_ID = "jh-binance-close-qty-multiplier-panel";
    const INPUT_ID = "jh-binance-close-qty-multiplier-input";
    const DEC_ID = "jh-binance-close-qty-multiplier-dec";
    const INC_ID = "jh-binance-close-qty-multiplier-inc";
    const RESET_ID = "jh-binance-close-qty-multiplier-reset";
    const SIDE_LONG_ID = "jh-binance-close-side-long";
    const SIDE_SHORT_ID = "jh-binance-close-side-short";
    const LADDER_BODY_ID = "jh-binance-ladder-body";
    const LADDER_TITLE_ID = "jh-binance-ladder-title";
    const LADDER_TAKER_OPTIONS_ID = "jh-binance-ladder-taker-options";
    const LADDER_STATUS_ID = "jh-binance-ladder-status";
    const LADDER_STATUS_ROW_ID = "jh-binance-ladder-status-row";
    const AUTOMATIC_USDT_REBALANCE_STATUS_ID = "jh-binance-auto-rebalance-status";
    const DEPENDENCY_ALERT_ID = "jh-binance-dependency-alert";
    const TRANSFER_WARNING_ID = "jh-binance-transfer-warning";
    const CANCEL_FAILURE_ID = "jh-binance-cancel-failure";
    const USDT_REBALANCE_ACTION_ID = "jh-binance-usdt-rebalance-action";
    const MULTIPLIER_PRESS_FEEDBACK_ATTR = "data-jh-press-feedback";
    const ORDERBOOK_PRECISION_RECOMMENDATION_ID = "jh-binance-orderbook-precision-recommendation";
    const DEPTH_PROFILE_ENABLED_KEY = "jh_binance_depth_profile_enabled_v1";
    const DEFAULT_MULTIPLIER = "1";
    const DEFAULT_CLOSE_SIDE = "LONG";
    const DEFAULT_OPEN_SIDE = "LONG";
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
      CLOSE: `${LOCAL_QTY_MULTIPLIER_PREFIX}:CLOSE`
    };
    const LADDER_PERCENT_STORAGE_KEYS = {
      OPEN: LOCAL_LADDER_OPEN_PERCENT_KEY,
      CLOSE: LOCAL_LADDER_CLOSE_PERCENT_KEY
    };
    const LADDER_LEVELS_STORAGE_KEYS = {
      OPEN: LOCAL_LADDER_OPEN_LEVELS_KEY,
      CLOSE: LOCAL_LADDER_CLOSE_LEVELS_KEY
    };
    const LADDER_STEP_STORAGE_KEYS = {
      OPEN: LOCAL_LADDER_OPEN_STEP_KEY,
      CLOSE: LOCAL_LADDER_CLOSE_STEP_KEY
    };
    const LADDER_TAKER_STORAGE_KEYS = {
      OPEN: LOCAL_LADDER_OPEN_TAKER_KEY,
      CLOSE: LOCAL_LADDER_CLOSE_TAKER_KEY
    };
    const LADDER_MODE_OPTION_STORAGE_KEYS = {
      OPEN: [
        LOCAL_LADDER_OPEN_TAKER_KEY,
        LOCAL_LADDER_OPEN_PERCENT_KEY,
        LOCAL_LADDER_OPEN_LEVELS_KEY,
        LOCAL_LADDER_OPEN_STEP_KEY
      ],
      CLOSE: [
        LOCAL_LADDER_CLOSE_TAKER_KEY,
        LOCAL_LADDER_CLOSE_PERCENT_KEY,
        LOCAL_LADDER_CLOSE_LEVELS_KEY,
        LOCAL_LADDER_CLOSE_STEP_KEY
      ]
    };
    const LADDER_OPTION_STORAGE_KEYS = Object.values(LADDER_MODE_OPTION_STORAGE_KEYS).flat();
    const LOCAL_POSITION_SEEN_PREFIX = "jh_binance_position_seen";
    const LADDER_SUBMIT_START_TIMEOUT_MS = 3500;
    const LADDER_SUBMIT_FAILURE_FEEDBACK_GRACE_MS = 1e3;
    const LADDER_SUBMIT_RESPONSE_TIMEOUT_MS = 12e3;
    const OPENABLE_QTY_RECOVERY_TIMEOUT_MS = 5e3;
    const OPENABLE_QTY_RECOVERY_POLL_MS = 100;
    const SUBMITTED_ORDER_LISTING_TIMEOUT_MS = 2e3;
    const CANCEL_FILL_EVIDENCE_TIMEOUT_MS = 3e3;
    const CLOSE_ORDERS_PREFLIGHT_MAX_PASSES = 3;
    const LADDER_ACTION_FEEDBACK_MIN_MS = 240;
    const CONTINUOUS_CLOSE_POSITION_CHECK_MS = 1e3;
    const MULTIPLIER_PRESS_FEEDBACK_MS = 140;
    const LADDER_REPLACE_OPEN_ORDERS_CLEAR_TIMEOUT_MS = 6500;
    const LADDER_REPLACE_ROW_SETTLE_MS = 240;
    const MAX_OPEN_ORDERS_RECOVERY_CANCEL_COUNT = 50;
    const OPEN_ORDERS_LAZY_LOAD_TIMEOUT_MS = 7e3;
    const CANCEL_OPEN_ORDERS_CLEAR_SETTLE_MS = 1200;
    const ROW_CANCEL_DIALOG_CLOSE_TIMEOUT_MS = 6e4;
    const CANCEL_DIALOG_DISCOVERY_TIMEOUT_MS = 5e3;
    const CANCEL_DIALOG_VISIBLE_POLL_MS = 25;
    const AUTO_CONFIRM_CLICK_GUARD_MS = 1e3;
    const CANCEL_NO_ORDERS_FEEDBACK_MS = 600;
    const CHART_ORDERS_MENU_TIMEOUT_MS = 1800;
    const CHART_ORDERS_MENU_POLL_MS = 50;
    const CONTINUOUS_CHART_REMOVE_SAVE_QUIET_MS = 120;
    const CONTINUOUS_CHART_REMOVE_SAVE_MAX_WAIT_MS = 400;
    const CONTINUOUS_CHART_SUBMIT_EVENT_WAIT_MS = 250;
    let coalescerToolNameBreakReported = false;
    function reportCoalescerToolNameBreak(error) {
      if (coalescerToolNameBreakReported) return;
      coalescerToolNameBreakReported = true;
      reportDependencyBreak("chart-save")({ reason: "coalescer-tool-name", detail: error.message });
    }
    const LADDER_MAKER_BUFFER_LEVELS = 1;
    const LADDER_REPRICE_PAUSE_EVERY_ATTEMPTS = 5;
    const LADDER_REPRICE_PAUSE_MS = 3e3;
    const LADDER_REPRICE_DELAY_MS = 180;
    const BINANCE_PLACE_ORDER_BAPI_PATH = "/bapi/futures/v1/private/future/order/place-order";
    const BINANCE_USER_POSITION_BAPI_PATH = "/bapi/futures/v6/private/future/user-data/user-position";
    const BINANCE_WALLET_BALANCE_BAPI_PATH = "/bapi/asset/v2/private/asset-service/wallet/balance?needBalanceDetail=true&quoteAsset=USDT";
    const BINANCE_FUTURES_MAX_WITHDRAW_BAPI_PATH = "/bapi/futures/v1/private/future/user-data/getMaxWithdrawAmount";
    const BINANCE_WALLET_TRANSFER_BAPI_PATH = "/bapi/asset/v1/private/asset-service/wallet/transfer";
    const USDT_REBALANCE_FLAT_STABLE_MS = 2e3;
    const USDT_REBALANCE_TIMEOUT_RETRY_MS = 3e3;
    const USDT_REBALANCE_REQUEST_TIMEOUT_MS = 5e3;
    const USDT_REBALANCE_BALANCE_CONFIRM_MS = 5e3;
    const ACCOUNT_READ_TIMEOUT_MS = 15e3;
    const USDT_REBALANCE_BALANCE_POLL_MS = 1e3;
    const POSITION_CHECK_RETRY_MS = 3e3;
    const AUTOMATIC_USDT_REBALANCE_EPISODE_PREFIX = "userscripts:automatic-usdt-rebalance:v2:";
    const TRANSFER_BATCH_PREFIX = "userscripts:transfer-batch:v1:";
    const UNREARMABLE_AUTOMATIC_USDT_REBALANCE_EPISODE = JSON.stringify({ version: 1, status: "active" });
    const USDT_REBALANCE_RATIO = formatUsdtRebalanceRatio(USDT_REBALANCE_TARGET_PERCENTS);
    const USDT_REBALANCE_COPY = Object.freeze({
      allocated: formatUsdtRebalanceAllocatedStatus(USDT_REBALANCE_RATIO),
      tooltip: formatUsdtRebalanceTooltip(USDT_REBALANCE_RATIO)
    });
    const LADDER_OPEN_QTY_READY_TIMEOUT_MS = 1200;
    const TRADE_INPUT_SYNC_TIMEOUT_MS = 350;
    const SINGLE_ORDER_DRAFT_MAX_AGE_MS = 15e3;
    const TRADE_INPUT_SYNC_STABLE_FRAMES = 2;
    const LADDER_INPUT_SETTLE_TIMEOUT_MS = 1200;
    const LADDER_INPUT_SETTLE_STABLE_MS = 180;
    const LADDER_INPUT_SETTLE_MAX_WRITES = 5;
    const ORDERBOOK_PRECISION_READY_POLL_MS = 100;
    const ORDERBOOK_PRECISION_READY_TIMEOUT_MS = 5e3;
    const ORDERBOOK_PRECISION_OPTION_WAIT_MS = 1200;
    const ORDERBOOK_PRECISION_INITIAL_TRADE_LIMIT = 10;
    const ORDERBOOK_PRECISION_TRADE_EXPANSION_STEP = 10;
    const ORDERBOOK_PRECISION_MIN_EFFECTIVE_MOVES = 5;
    const ORDERBOOK_PRECISION_SHORTCUT_LIMIT = 4;
    const ORDERBOOK_PRECISION_REFRESH_FEEDBACK_MS = 900;
    const ORDERBOOK_PRECISION_CANDIDATE_OPTIONS = [
      "0.00000001",
      "0.0000001",
      "0.000001",
      "0.00001",
      "0.0001",
      "0.001",
      "0.01",
      "0.1",
      "1",
      "10",
      "100",
      "1000"
    ];
    const DEFAULT_OPEN_LEVERAGE = 2;
    const BNC_HEADERS_READY_TIMEOUT_MS = 5e3;
    const CONDITIONAL_TRIGGER_DEBOUNCE_MS = 500;
    const CONDITIONAL_TRIGGER_RETRY_DELAYS_MS = Object.freeze([1e4, 2e4, 4e4, 6e4]);
    const AUTO_OPEN_LEVERAGE_DEDUPE_MS = 1200;
    const DOM_LOOKUP_CACHE_MS = 250;
    const INPUT_BORDER_COLOR = "var(--color-InputLine)";
    const INPUT_ERROR_COLOR = "var(--color-Error)";
    const INPUT_FOCUS_COLOR = "var(--color-PrimaryYellow)";
    const INPUT_DEFAULT_BG = "transparent";
    const PRIMARY_EMPHASIS_COLOR = BINANCE_THEME.text;
    const PRIMARY_EMPHASIS_FONT_WEIGHT = "500";
    const CONTROL_BORDER_COLOR = BINANCE_THEME.controlLine;
    const PANEL_DIVIDER_COLOR = BINANCE_THEME.line;
    const CONTROL_BACKGROUND_COLOR = BINANCE_THEME.surface;
    const CONTROL_TEXT_COLOR = BINANCE_THEME.textMuted;
    const CONTROL_FONT_WEIGHT = "500";
    const MUTED_TEXT_COLOR = BINANCE_THEME.textMuted;
    const NEUTRAL_CONTROL_STYLE = `border-color:${CONTROL_BORDER_COLOR};background:${CONTROL_BACKGROUND_COLOR};color:${CONTROL_TEXT_COLOR};font-weight:${CONTROL_FONT_WEIGHT};cursor:pointer;opacity:1;`;
    const DISABLED_CONTROL_BORDER = CONTROL_BORDER_COLOR;
    const DISABLED_CONTROL_BG = BINANCE_THEME.disabledSurface;
    const DISABLED_CONTROL_TEXT = BINANCE_THEME.disabledText;
    const DISABLED_CONTROL_OPACITY = "0.65";
    const OPTION_LABEL_COLUMN_WIDTH = Object.freeze({ "zh-CN": 36, en: 60 });
    const LADDER_CONTROL_BUTTON_HEIGHT = 32;
    const LADDER_CONTROL_BUTTON_FONT_SIZE = 14;
    const TRADE_UI_STATE_TIMEOUT_MS = 1e3;
    const ORDER_TYPE_MENU_TIMEOUT_MS = 1e4;
    const ORDER_TYPE_MENU_POLL_MS = 50;
    const ORDER_TYPE_TABS_RECHECK_MS = 3e3;
    const ORDER_TYPE_COPY = Object.freeze({
      conditional: localizedText("条件委托", "Conditional"),
      postOnly: localizedText("只做 Maker", "Post Only"),
      conditionalFailed: localizedText("未能切换到条件委托", "Could not switch to Conditional"),
      postOnlyFailed: localizedText("未能切换到只做 Maker", "Could not switch to Post Only")
    });
    const reportedOrderTypeMenuBreaks = /* @__PURE__ */ new Set();
    let orderTypeTabList = null;
    let orderTypeTabsObserver = null;
    let orderTypeMenuDecoration = null;
    let orderTypeTabsRecheckTimer = 0;
    const TRADE_ACTION_BUTTON_READY_TIMEOUT_SECONDS = 3;
    const TRADE_ACTION_BUTTON_READY_TIMEOUT_MS = TRADE_ACTION_BUTTON_READY_TIMEOUT_SECONDS * 1e3;
    const ROUTE_WATCHDOG_MS = 5e3;
    const PANEL_PLACEMENT_WAIT_LIMIT_MS = 15e3;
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
    let lastConfirmedCloseState = null;
    let lastDisplayCloseState = null;
    let closeGuard = null;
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
    let unresolvedMarketClick = null;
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
    let pendingLadderCancel = null;
    let ladderCancelFailure = null;
    let recentLadderSubmissions = [];
    let abandonedLadderSubmission = null;
    let orderbookClicksIgnoredUntil = 0;
    let cancelCurrentSymbolOpenOrdersBlocksLadderActions = false;
    let cancelNoOrdersFeedbackActive = false;
    let cancelNoOrdersFeedbackTimer = 0;
    let chartOrdersRecoveryPendingAtStartup = sessionStorage.getItem(CHART_ORDERS_RECOVERY_STORAGE_KEY) !== null;
    let chartOrdersRecoveryTask = null;
    let chartOrdersRecoveryLastError = null;
    let ladderStopRequested = false;
    let activeUiLocale = resolveUiLocaleFromPathname(location.pathname);
    let ladderStatusText = PANEL_COPY.state.idle;
    let ladderStatusTitle = PANEL_COPY.state.idle;
    let automaticUsdtRebalanceStatusText = "";
    let transferResultUnknown = false;
    let automaticUsdtRebalanceStatusTitle = "";
    let usdtRebalanceEligibilityTimer = 0;
    let usdtRebalanceEligibilityEpoch = 0;
    let usdtRebalanceEligibilityTask = null;
    let usdtRebalanceEligible = false;
    let usdtRebalanceTask = null;
    let automaticUsdtRebalanceObservationTask = null;
    let automaticUsdtRebalanceObservationRequested = false;
    let ownExclusiveAccountOperationRequests = 0;
    let automaticUsdtRebalanceLockController = null;
    let automaticUsdtRebalanceStatusPending = false;
    let ladderPanelBodySignature = "";
    let latestTakerStats = null;
    let panelPositionInvalidated = true;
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
      }
    });
    let ladderSubmitCaptureSequence = 0;
    let activeLadderSubmitCapture = null;
    const multiplierPressFeedbackTimers = /* @__PURE__ */ new WeakMap();
    let orderbookPrecisionSelectionTask = null;
    let precisionPreferenceContext = null;
    const ladderDefaultsPending = /* @__PURE__ */ new Map();
    let pendingNativePrecisionChoice = null;
    let orderbookPrecisionOptionsLoadRequestedSymbol = null;
    let orderbookPrecisionOptionsLoadAttemptedSymbol = null;
    let orderbookPrecisionObserver = null;
    let orderbookPrecisionObserverRoot = null;
    let lastObservedOrderbookPrecision = null;
    let orderbookPrecisionRefreshFeedback = { symbol: null, state: "idle" };
    let orderbookPrecisionRefreshFeedbackTimer = null;
    let orderbookPrecisionState = {
      symbol: null,
      samples: [],
      recommendation: null,
      current: null,
      nativeOptions: [],
      nativeOptionsStatus: null,
      status: PANEL_COPY.status.precisionInsufficient
    };
    let depthProfileEnabled = localStorage.getItem(DEPTH_PROFILE_ENABLED_KEY) !== "0";
    let depthProfileSession = null;
    let depthProfileView = null;
    let depthProfileFrame = null;
    let depthProfileData = null;
    let depthProfileStatus = { status: "connecting", detail: "" };
    let depthProfileFailedSymbol = null;
    let depthProfileObserver = null;
    let depthProfileObserverRoot = null;
    let depthProfileRenderQueued = false;
    let depthProfileSyncQueued = false;
    const controlledNativeButtons = /* @__PURE__ */ new Set();
    let lastObservedSymbol = getCurrentSymbol();
    const MODE_HINT_ID = "jh-binance-trade-mode-hint";
    const MULTIPLIER_HINT_ID = "jh-binance-qty-multiplier-hint";
    const NATIVE_ACTION_DISABLED_ATTR = "data-jh-native-action-disabled";
    const PREFIX = "[订单簿下单]";
    (function injectDisabledControlStyle() {
      const styleId = "jh-disabled-control-style";
      if (document.getElementById(styleId)) return;
      const style = document.createElement("style");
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
      const styleId = "jh-compact-order-form-style";
      if (document.getElementById(styleId)) return;
      const style = document.createElement("style");
      style.id = styleId;
      style.textContent = buildCompactOrderFormCss({ panelId: PANEL_ID, takerOptionsId: LADDER_TAKER_OPTIONS_ID });
      (document.head || document.documentElement).appendChild(style);
    })();
    (function injectOrderTypeTabsStyle() {
      const styleId = "jh-order-type-tabs-style";
      if (document.getElementById(styleId)) return;
      const style = document.createElement("style");
      style.id = styleId;
      style.textContent = buildOrderTypeTabsCss();
      (document.head || document.documentElement).appendChild(style);
    })();
    function emit(level, ...args) {
      if (!CFG.DEBUG && level !== "ERR") return;
      console.error(PREFIX, `[${level}]`, ...args);
    }
    function log(...args) {
      emit("LOG", ...args);
    }
    function warn(...args) {
      emit("WARN", ...args);
    }
    function err(...args) {
      emit("ERR", ...args);
    }
    const unregisterChartMutationOwner = registerChartMutationOwner(window, "orderbook", () => {
      return [
        ladderTask,
        continuousLadderTask,
        singleOrderTask,
        cancelCurrentSymbolOpenOrdersTask,
        chartOrdersRecoveryTask,
        continuousChartSaveController
      ].some((value) => value !== null);
    });
    window.addEventListener("pagehide", (event) => {
      if (!event.persisted) unregisterChartMutationOwner();
    });
    function parseJsonSafe(raw) {
      if (!raw || typeof raw !== "string") return null;
      try {
        return JSON.parse(raw);
      } catch (_e) {
        return null;
      }
    }
    function parsePersistedField(state, key) {
      const value = state?.[key];
      if (typeof value === "string") return parseJsonSafe(value) || {};
      return value && typeof value === "object" ? value : {};
    }
    function readPersistedBinanceOrderForm() {
      try {
        const state = parseJsonSafe(window.localStorage?.getItem(BINANCE_PERSIST_KEY));
        return parsePersistedField(state, "futuresOrderForm");
      } catch (_e) {
        return {};
      }
    }
    function isPersistedPostOnlyOrderType() {
      const form = readPersistedBinanceOrderForm();
      return form.orderType === BINANCE_POST_ONLY_ORDER_TYPE && form.subOrderType === BINANCE_POST_ONLY_ORDER_TYPE;
    }
    function ensurePostOnlyPreferencePersisted() {
      try {
        const raw = window.localStorage?.getItem(BINANCE_PERSIST_KEY);
        const state = parseJsonSafe(raw) || {};
        const form = parsePersistedField(state, "futuresOrderForm");
        const nextForm = {
          ...form,
          orderType: BINANCE_POST_ONLY_ORDER_TYPE,
          subOrderType: BINANCE_POST_ONLY_ORDER_TYPE,
          timeInForce: BINANCE_POST_ONLY_TIME_IN_FORCE
        };
        if (form.orderType === nextForm.orderType && form.subOrderType === nextForm.subOrderType && form.timeInForce === nextForm.timeInForce) {
          return { ok: true, changed: false };
        }
        const nextState = {
          ...state,
          futuresOrderForm: JSON.stringify(nextForm),
          _persist: state._persist || JSON.stringify({ version: 1, rehydrated: true })
        };
        window.localStorage?.setItem(BINANCE_PERSIST_KEY, JSON.stringify(nextState));
        return { ok: true, changed: true };
      } catch (e) {
        return { ok: false, changed: false, error: e };
      }
    }
    const postOnlyPreferenceInit = ensurePostOnlyPreferencePersisted();
    if (!postOnlyPreferenceInit.ok) {
      warn("无法写入只做Maker偏好", postOnlyPreferenceInit.error);
    } else if (postOnlyPreferenceInit.changed) {
      log("已写入只做Maker偏好，Binance 会在页面初始化时读取");
    }
    function setInputValueReact(input, value) {
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        "value"
      )?.set;
      setter?.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      input.blur();
    }
    function delay(ms) {
      return new Promise((resolve) => {
        window.setTimeout(resolve, ms);
      });
    }
    function createLadderStoppedError() {
      const error = new Error("已停止");
      error.name = "LadderStoppedError";
      return error;
    }
    function isLadderStoppedError(error) {
      return error?.name === "LadderStoppedError";
    }
    function createContinuousRecoverableLadderError(kind, message) {
      const localizedMessage = localizeKnownUiStatus(message);
      const error = new Error(formatLocalizedText(localizedMessage, "zh-CN"));
      error.safeNoSubmit = true;
      error.continuousRecoveryKind = kind;
      error.localizedText = localizedMessage;
      return error;
    }
    function createContinuousUnconfirmedSubmitError(message) {
      if (!isLocalizedText(message)) throw new Error("未确认下单结果文案必须提供中英文");
      const error = new Error(formatLocalizedText(message, "zh-CN"));
      error.continuousRecoveryKind = "submit_unconfirmed";
      error.localizedText = message;
      return error;
    }
    function removeContinuousTerminalWording(message) {
      const localizedMessage = localizeKnownUiStatus(message);
      const zh = formatLocalizedText(localizedMessage, "zh-CN").replace(/[，；]\s*已停止(?:重新挂单)?/g, "");
      const en = formatLocalizedText(localizedMessage, "en").replace(/;\s*(?:replacement\s+)?stopped\b/gi, "");
      return localizedText(zh, en);
    }
    function createContinuousRoundRecoveryError(kind, message, cooldownMs = null) {
      const localizedMessage = removeContinuousTerminalWording(message);
      const error = new Error(formatLocalizedText(localizedMessage, "zh-CN"));
      error.continuousRecoveryKind = kind;
      error.localizedText = localizedMessage;
      if (cooldownMs !== null) error.continuousRecoveryCooldownMs = cooldownMs;
      return error;
    }
    function getLadderOpenPercent(symbol = getCurrentSymbol(), precision = readCurrentOrderbookPrecisionValue()) {
      return loadModeSymbolPrecisionNumberOption(
        localStorage,
        LADDER_PERCENT_STORAGE_KEYS,
        "OPEN",
        symbol,
        precision,
        LADDER_OPEN_PERCENTS,
        DEFAULT_LADDER_OPEN_PERCENT
      );
    }
    function setLadderOpenPercent(value, symbol = getCurrentSymbol(), precision = readCurrentOrderbookPrecisionValue()) {
      const saved = saveModeSymbolPrecisionNumberOption(
        localStorage,
        LADDER_PERCENT_STORAGE_KEYS,
        "OPEN",
        symbol,
        precision,
        value,
        LADDER_OPEN_PERCENTS
      );
      if (!saved) return false;
      scheduleRenderPanel();
      return true;
    }
    function getLadderClosePercent(symbol = getCurrentSymbol(), precision = readCurrentOrderbookPrecisionValue()) {
      migrateModeSymbolPrecisionNumberOption(
        localStorage,
        LADDER_PERCENT_STORAGE_KEYS,
        "CLOSE",
        symbol,
        precision,
        100,
        DEFAULT_LADDER_CLOSE_PERCENT,
        LADDER_CLOSE_PERCENTS
      );
      return loadModeSymbolPrecisionNumberOption(
        localStorage,
        LADDER_PERCENT_STORAGE_KEYS,
        "CLOSE",
        symbol,
        precision,
        LADDER_CLOSE_PERCENTS,
        DEFAULT_LADDER_CLOSE_PERCENT
      );
    }
    function setLadderClosePercent(value, symbol = getCurrentSymbol(), precision = readCurrentOrderbookPrecisionValue()) {
      const saved = saveModeSymbolPrecisionNumberOption(
        localStorage,
        LADDER_PERCENT_STORAGE_KEYS,
        "CLOSE",
        symbol,
        precision,
        value,
        LADDER_CLOSE_PERCENTS
      );
      if (!saved) return false;
      scheduleRenderPanel();
      return true;
    }
    function getLadderLevels(mode = getActiveTradeMode(), symbol = getCurrentSymbol(), precision = readCurrentOrderbookPrecisionValue()) {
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
    function setLadderLevels(value, mode = getActiveTradeMode(), symbol = getCurrentSymbol(), precision = readCurrentOrderbookPrecisionValue()) {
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
    function getLadderTakerPercent(mode = getActiveTradeMode(), symbol = getCurrentSymbol(), precision = readCurrentOrderbookPrecisionValue()) {
      return loadModeSymbolPrecisionNumberOption(
        localStorage,
        LADDER_TAKER_STORAGE_KEYS,
        mode,
        symbol,
        precision,
        LADDER_TAKER_PERCENTS,
        DEFAULT_LADDER_TAKER_PERCENTS[mode]
      );
    }
    function setLadderTakerPercent(value, mode = getActiveTradeMode(), symbol = getCurrentSymbol(), precision = readCurrentOrderbookPrecisionValue()) {
      const saved = saveModeSymbolPrecisionNumberOption(
        localStorage,
        LADDER_TAKER_STORAGE_KEYS,
        mode,
        symbol,
        precision,
        value,
        LADDER_TAKER_PERCENTS
      );
      if (!saved) return false;
      scheduleRenderPanel();
      return true;
    }
    function getLadderStep(mode = getActiveTradeMode(), symbol = getCurrentSymbol(), precision = readCurrentOrderbookPrecisionValue()) {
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
    function setLadderStep(value, mode = getActiveTradeMode(), symbol = getCurrentSymbol(), precision = readCurrentOrderbookPrecisionValue()) {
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
      const percent = spec.mode === "OPEN" ? getLadderOpenPercent(symbol, precision) : getLadderClosePercent(symbol, precision);
      return {
        percent,
        levels: getLadderLevels(spec.mode, symbol, precision),
        ladderStep: getLadderStep(spec.mode, symbol, precision)
      };
    }
    function areLadderOptionContextsEqual(left, right) {
      return left.percent === right.percent && left.levels === right.levels && left.ladderStep === right.ladderStep;
    }
    function hasLadderOptionContextChanged(plan) {
      const current = readLadderOptionContext(plan.spec, plan.symbol, plan.precision);
      return !areLadderOptionContextsEqual(current, plan.optionContext);
    }
    function ui(text) {
      return formatLocalizedText(text, activeUiLocale);
    }
    const LOCALIZED_STATUS_EXACT = /* @__PURE__ */ new Map([
      ["未知阶梯动作", "Unknown ladder action"],
      ["未识别当前交易对", "Current symbol not recognized"],
      ["交易对正在切换", "Symbol is changing"],
      ["当前交易对无基础单", "No basic orders for this symbol"],
      ["当前交易对无挂单", "No open orders for this symbol"],
      ["打开当前委托时交易对已变化", "Symbol changed while opening Open Orders"],
      ["未能打开当前委托", "Could not open Open Orders"],
      ["未找到当前委托面板", "Open Orders panel not found"],
      ["未找到当前委托基础单", "Basic Open Orders tab not found"],
      ["未确认仅显示当前交易对挂单", "Could not confirm that only this symbol is shown"],
      ["读取挂单时交易对已变化", "Symbol changed while reading open orders"],
      ["未找到当前委托的全撤按钮", "Cancel All was not found in Open Orders"],
      ["撤单前交易对已变化", "Symbol changed before cancellation"],
      ["准备撤单时未找到当前委托面板", "Open Orders panel was not found while preparing cancellation"],
      ["准备撤单时未确认仅显示当前交易对挂单", "Could not confirm this-symbol-only orders while preparing cancellation"],
      ["准备撤单时未找到全撤按钮", "Cancel All was not found while preparing cancellation"],
      ["准备撤单时当前委托已离开基础单", "Open Orders left the Basic tab while preparing cancellation"],
      ["读取挂单时当前委托已离开基础单", "Open Orders left the Basic tab while reading orders"],
      ["等待撤单完成时当前委托已离开基础单", "Open Orders left the Basic tab while waiting for cancellation"],
      ["撤单确认弹窗已打开", "Cancellation confirmation opened"],
      ["撤单确认弹窗结构异常，未执行弹窗操作", "Cancellation dialog changed; no dialog action was taken"],
      ["未能准备撤单图表保存，未执行撤单", "Could not prepare chart saving; cancellation was not executed"],
      ["确认撤单前交易对已变化", "Symbol changed before cancellation was confirmed"],
      ["未识别到撤单确认弹窗，无法确认撤单结果，请核对当前委托", "Cancellation dialog was not recognized; the result is unknown. Check open orders"],
      ["撤单已取消", "Cancellation cancelled"],
      ["撤单已确认，等待挂单清空", "Cancellation confirmed; waiting for open orders to clear"],
      ["等待撤单完成时交易对已变化", "Symbol changed while waiting for cancellation"],
      ["等待撤单完成时未找到当前委托面板", "Open Orders panel was not found while waiting for cancellation"],
      ["等待撤单完成时未确认仅显示当前交易对挂单", "Could not confirm this-symbol-only orders while waiting for cancellation"],
      ["等待撤单完成时未确认当前委托列表已加载完成", "Could not confirm the Open Orders list finished loading while waiting for cancellation"],
      ["读取挂单时未确认当前委托列表已加载完成", "Could not confirm the Open Orders list finished loading while reading orders"],
      ["当前交易对挂单仍存在，已停止重新挂单", "Open orders still exist for this symbol; replacement stopped"],
      ["当前交易对挂单仍存在，撤单未完成", "Open orders still exist for this symbol; cancellation is incomplete"],
      ["原挂单已撤，继续阶梯挂单", "Previous orders cancelled; continuing ladder placement"],
      ["撤单已完成", "Cancellation completed"],
      ["撤单已执行，但图表保存合并失败", "Cancellation executed, but chart-save coalescing failed"],
      ["正在读取账户再平衡计划", "Loading account rebalance plan"],
      ["已全部平仓", "All positions closed"],
      ["空闲", "Idle"],
      ["单击下单未执行：交易对正在切换", "Single order not placed: symbol is changing"],
      ["单击下单未执行：仓位确认中", "Single order not placed: confirming positions"],
      ["单击下单未执行：未找到数量输入框", "Single order not placed: quantity input not found"],
      ["单击下单未执行：未找到价格输入框", "Single order not placed: price input not found"],
      ["单击下单未执行：数量规则读取中", "Single order not placed: loading quantity rules"],
      ["交易对已切换", "Symbol changed"],
      ["开仓/平仓模式已切换", "Trade mode changed"],
      ["当前方向已无持仓", "No position in this direction"],
      ["价格精度已变化，下一轮按新精度继续", "Precision changed; the next round will use the new precision"],
      ["比例、笔数或间距已变化，下一轮按新设置继续", "Ratio, orders, or gap changed; the next round will use the new settings"],
      ["价格框或数量框未稳定", "Price or quantity input did not stabilize"],
      ["未找到价格输入框", "Price input not found"],
      ["未找到数量输入框", "Quantity input not found"],
      ["交易规则尚未就绪，请稍后重试", "Trading rules are not ready; try again shortly"],
      ["交易规则中无此合约", "No exchange rules for this contract"],
      ["此合约交易规则无效", "Exchange rules for this contract are invalid"],
      ["下单数量规则尚未就绪，请稍后重试", "Order quantity rules are not ready; try again shortly"],
      ["只做 Maker 未生效，请刷新页面后重试", "Post Only is not active; refresh the page and try again"],
      ["未识别价格精度", "Price precision not recognized"],
      ["重挂前价格精度已变化，已停止", "Precision changed before replacement; stopped"],
      ["开始前价格精度已变化，已停止", "Precision changed before start; stopped"],
      ["读取交易规则时价格精度已变化，已停止", "Precision changed while reading trading rules; stopped"],
      ["读取下单数量时比例、笔数或间距已变化", "Ratio, orders, or gap changed while reading order quantity"],
      ["盘口已刷新，未读取到对手盘价格", "Order book refreshed, but the opposite-side price is unavailable"],
      ["刷新盘口后最小下单量未就绪", "Minimum order quantity is not ready after refreshing the order book"],
      ["执行中价格精度已变化，已停止", "Precision changed during execution; stopped"],
      ["执行中比例、笔数或间距已变化", "Ratio, orders, or gap changed during execution"],
      ["未能确定唯一的当前交易表单输入框", "Could not identify one active trade-form input set"],
      ["执行中价格输入框已消失", "Price input disappeared during execution"],
      ["执行中数量输入框已消失", "Quantity input disappeared during execution"],
      ["当前方向暂无可平数量", "No closable quantity in this direction"],
      ["查找当前委托", "Locating Open Orders"],
      ["当前委托完整列表 7 秒内未加载完成", "The complete open-order list did not load within 7 seconds"],
      ["同向可撤挂单总量不足本轮目标，未撤销已有挂单", "Cancellable same-direction order quantity is below the target for this round; existing orders were not cancelled"],
      ["原挂单未完成替换，已停止重新挂单", "Previous orders were not fully replaced; replacement stopped"],
      ["撤销待替换挂单前交易对已变化", "Symbol changed before cancelling replacement orders"],
      ["撤销待替换挂单时交易对已变化", "Symbol changed while cancelling replacement orders"],
      ["可开数量已足够，未撤单，继续阶梯挂单", "Openable quantity is sufficient; nothing cancelled, continuing the ladder"],
      ["撤单后可开数量未恢复，可用保证金不足", "Cancelling did not restore the openable quantity: not enough available margin"],
      ["未读取到可开数量，无法核对撤单效果", "Openable quantity is unavailable; cannot check what a cancellation freed"],
      ["同向可撤挂单数量不足，已停止重新挂单", "Not enough cancellable same-direction orders; replacement stopped"],
      ["待替换挂单的撤单按钮已失效，已停止重新挂单", "Replacement-order cancel control became unavailable; replacement stopped"],
      ["无法确认原生订单数量，已停止撤单", "Could not verify the native order quantity; cancellation stopped"],
      ["原生订单数量不一致，已停止撤单", "Native order quantities are inconsistent; cancellation stopped"],
      ["无法确认待替换订单，已停止重新挂单", "Could not identify the replacement order; replacement stopped"],
      ["未收到匹配的成功撤单回执，已停止重新挂单", "Cancellation was not confirmed; replacement stopped"],
      ["无法确认已撤挂单数量，已停止重新挂单", "Could not verify the cancelled quantity; replacement stopped"],
      ["当前委托范围已变化或存在弹窗，已停止撤单", "Open-order scope changed or a dialog is open; cancellation stopped"],
      ["待撤挂单包含重复订单编号，已停止撤单", "Selected orders contain a duplicate order ID; cancellation stopped"],
      ["订单行身份发生变化，已停止撤单", "The native order ID changed; cancellation stopped"],
      ["无法确认原生订单编号，已停止撤单", "Could not verify the native order ID; cancellation stopped"],
      ["已撤订单列表尚未更新，已停止重新挂单", "Cancelled orders have not cleared from the list; replacement stopped"],
      ["已撤订单身份发生冲突，已停止重新挂单", "Cancelled order identity conflicts; replacement stopped"],
      ["未连接到账户订单更新，已停止撤单", "Account order updates are unavailable; cancellation stopped"],
      ["已有撤单任务正在执行", "A cancellation is already running"],
      ["待替换挂单的撤单按钮点击失败，已停止重新挂单", "Could not click the replacement-order cancel control; replacement stopped"],
      ["待替换挂单状态未稳定，已停止重新挂单", "Replacement-order state did not stabilize; replacement stopped"],
      ["未能恢复隐藏其他合约状态", "Could not restore Hide Other Symbols"],
      ["账户余额已变化，已停止账户再平衡", "Account balances changed; account rebalance stopped"],
      ["划转后账户余额未及时更新", "Account balances did not update after the transfer"],
      ["当前不在可操作的合约页面", "The current page is not an operable Futures trading page"],
      ["当前仍有交易任务运行", "A trading task is still running"],
      ["未读取到全账户持仓数量", "Could not read the account-wide position count"],
      ["全账户仍有持仓", "Positions still exist in the account"],
      ["未读取到全账户当前委托数量", "Could not read the account-wide open-order count"],
      ["全账户仍有当前委托", "Open orders still exist in the account"],
      ["Binance 登录态已失效", "Binance session has expired"],
      ["未登录自动刷新记录写入失败，不自动刷新", "Could not store the signed-out reload record; not reloading"],
      ["Binance 请求超时", "Binance request timed out"],
      ["已停止", "Stopped"],
      ["未知阶梯模式", "Unknown ladder mode"],
      ["单击下单处理中", "A single order is in progress"],
      ["仓位确认暂未完成", "Position confirmation is not complete yet"],
      ["币安请求头尚未就绪", "Binance request headers are not ready"],
      ["仓位接口仍返回持仓", "The position API still reports an open position"],
      ["仓位确认请求频率受限", "Position confirmation is rate-limited"],
      ["最新成交价样本状态异常", "Latest trade price samples are in an invalid state"],
      ["确认平仓结果时交易对已变化", "Symbol changed while confirming the close result"],
      ["确认平仓结果时下单模式已变化", "Trade mode changed while confirming the close result"],
      ["确认平仓结果时币安请求头尚未就绪", "Binance request headers were not ready while confirming the close result"],
      ["下单结果跟踪状态异常，已停止", "Order result tracking entered an invalid state; stopped"],
      ["未确认下单结果文案必须提供中英文", "An unconfirmed order message must provide Chinese and English text"],
      ["读取交易规则时交易对已变化，已停止", "Symbol changed while reading trading rules; stopped"],
      ["未读取到当前成交价，无法选择最远挂单", "Latest trade price unavailable; cannot choose the farthest orders"],
      ["已释放挂单名额，但本轮仍达到最大下单限制", "Order slots were freed, but this round still hit the maximum open orders"],
      ["价格精度已变化，已停止提交", "Precision changed; submission stopped"],
      ["刷新盘口后数量校验失败，已停止", "Quantity check failed after refreshing the order book; stopped"],
      ["加载待撤挂单时交易对已变化", "Symbol changed while loading orders to cancel"],
      ["单行撤单确认弹窗仍未关闭，未恢复页面状态", "The single-order cancellation dialog is still open; page state was not restored"],
      ["原挂单未完成替换", "Previous orders were not fully replaced"],
      ["图表“显示当前委托”控件已变化", 'The chart "Show open orders" control changed'],
      ["图表“显示当前委托”菜单未关闭", 'The chart "Show open orders" menu did not close'],
      ["图表“显示当前委托”菜单未打开", 'The chart "Show open orders" menu did not open'],
      ["图表“显示当前委托”菜单标识缺失", 'The chart "Show open orders" menu identifier is missing'],
      ["未找到图表“显示当前委托”控件", 'Chart "Show open orders" control not found'],
      ["图表委托线保存参数异常", "Chart order-line save options are invalid"],
      ["已有容量撤单任务正在执行", "A capacity cancellation is already running"],
      ["开仓/平仓模式已变化，已停止提交", "Trade mode changed; submission stopped"],
      ["当前委托状态无法观察，已停止", "Open orders cannot be observed; stopped"],
      ["待撤订单按钮已失效", "The cancel button for the order is no longer valid"],
      ["待替换挂单已成交或消失，重新核对持仓", "Orders to replace were filled or removed; rechecking positions"],
      ["待替换挂单撤销失败，已停止重新挂单", "Cancelling orders to replace failed; replacement stopped"],
      ["执行中下单模式已变化，已停止", "Trade mode changed during execution; stopped"],
      ["执行中交易对已变化，已停止", "Symbol changed during execution; stopped"],
      ["执行中只做 Maker 已失效，请刷新页面后重试", "Post Only became inactive during execution; refresh the page and try again"],
      ["持仓接口数据格式异常", "Position API returned an unexpected format"],
      ["持仓接口缺少交易对", "Position API response is missing the symbol"],
      ["持仓接口返回失败", "Position API returned a failure"],
      ["提交前交易对已变化，已停止", "Symbol changed before submission; stopped"],
      ["撤单图表保存合并已启动", "Chart-save coalescing for cancellation is already running"],
      ["撤单确认回调无效", "Cancellation confirmation callback is invalid"],
      ["撤单确认弹窗状态无法观察，已停止", "The cancellation dialog cannot be observed; stopped"],
      ["最大挂单限制响应缺少 success=false", "Maximum open orders response is missing success=false"],
      ["未找到图表保存接口", "Chart save interface not found"],
      ["未知交易输入字段", "Unknown trade input field"],
      ["下单类型已变化，已停止提交", "Order type changed; submission stopped"],
      ["未能释放挂单名额", "Could not free order slots"],
      ["未读取到可开数量", "Openable quantity unavailable"],
      ["未读取到可平数量", "Closable quantity unavailable"],
      ["可用余额不足", "Insufficient available balance"],
      ["当前可开数量为 0", "Openable quantity is 0"],
      ["当前方向没有可平仓位", "No closable position in this direction"],
      ["本次连续任务已有未确认的撤单，已停止", "This continuous task already has an unconfirmed cancellation; stopped"],
      ["没有待重定价的阶梯订单", "No ladder orders to reprice"],
      ["点击后等待过久，已停止提交", "Waited too long after the click; submission stopped"],
      ["盘口价格校验失败", "Order book price check failed"],
      ["自动杠杆检查缺少交易对", "Automatic leverage check is missing the symbol"],
      ["订单簿点击提交失败", "Order book click submission failed"],
      ["运行中的连续阶梯任务缺少轮次进度", "The running continuous ladder task has no round progress"],
      ["运行中的阶梯任务缺少动作类型", "The running ladder task has no action type"],
      ["连续交易仅支持阶梯平仓", "Continuous trading supports ladder close only"],
      ["重挂前交易对已变化，已停止", "Symbol changed before replacement; stopped"],
      ["当前委托列表与原生数据不一致，已停止撤单", "The open-order list does not match the native data; cancellation stopped"],
      ["已有同向平仓挂单持续变化，已停止", "Existing close orders kept changing; stopped"],
      ["开始前交易对已变化，已停止", "Symbol changed before start; stopped"],
      ["重挂前开仓/平仓模式已变化，已停止", "Trade mode changed before replacement; stopped"],
      ["钱包余额接口数据格式异常", "Wallet balance API returned an unexpected format"],
      ["钱包余额接口返回失败", "Wallet balance API returned a failure"],
      ["阶梯重挂流程异常", "Ladder replacement flow failed"],
      ["USDT 余额精度超过 8 位", "USDT balance has more than 8 decimal places"],
      ["USDT 再平衡比例合计必须为 100", "USDT rebalance ratios must total 100"],
      ["USDT 再平衡比例必须且只能包含资金、现货和 U本位合约", "USDT rebalance ratios must cover exactly Funding, Spot, and USDⓈ-M Futures"],
      ["USDT 再平衡比例必须是不小于 1 的整数百分比", "USDT rebalance ratios must be whole percentages of at least 1"],
      ["USDT 再平衡计划出现非正划转金额", "USDT rebalance plan contains a non-positive transfer"],
      ["USDT 再平衡计划未闭合", "USDT rebalance plan does not balance"],
      ["USDT 再平衡计划超过两笔划转", "USDT rebalance plan needs more than two transfers"],
      ["USDT 划出账户余额不足", "Insufficient USDT in the source account"],
      ["USDT 划转失败", "USDT transfer failed"],
      ["USDT 划转账户不能相同", "USDT transfer accounts must differ"],
      ["USDT 划转账户无效", "USDT transfer account is invalid"],
      ["USDT 划转金额必须大于 0", "USDT transfer amount must be greater than 0"],
      ["达到最大下单限制", "Maximum open orders reached"],
      ["基础委托接口返回缺少列表数据", "Basic open-orders response has no data list"],
      ["统计当前交易对基础委托时缺少交易对", "Basic open-orders count needs a symbol"],
      ["基础委托接口返回项缺少交易对", "Basic open-orders item lacks symbol"],
      ["检查挂单堆积时币安请求头尚未就绪", "Binance headers are not ready while checking open orders"],
      ["基础委托查询请求频率受限", "Basic open-orders check was rate-limited"],
      ["基础委托查询暂未完成", "Basic open-orders check did not complete"],
      ["挂单自动清理失败", "Automatic open-order cleanup failed"],
      ["未知错误", "Unknown error"]
    ]);
    const STATUS_TERMS_EN = Object.freeze({
      开仓: "Open",
      平仓: "Close",
      开多: "Open Long",
      开空: "Open Short",
      平多: "Close Long",
      平空: "Close Short",
      可开数量: "openable quantity",
      可平数量: "closable quantity",
      点击价: "clicked price",
      目标量: "target quantity",
      计划价: "planned price",
      计划量: "planned quantity",
      吃单量: "taker quantity",
      资金: "Funding",
      现货: "Spot",
      U本位合约: "USDⓈ-M Futures",
      钱包余额接口: "Wallet balance API",
      U本位可划转余额接口: "USDⓈ-M transferable balance API",
      "USDT 划转接口": "USDT transfer API",
      持仓接口: "Position API",
      杠杆调整接口: "Leverage API",
      基础委托接口: "Basic open-orders API",
      "Binance 接口": "Binance API",
      显示: "shown",
      隐藏: "hidden",
      未捕获错误码: "no error code captured"
    });
    function statusTermEn(value) {
      return STATUS_TERMS_EN[value] ?? value;
    }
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
      [/^(.+)（错误码 ([^（）]+)）$/, (m) => `${formatLocalizedText(localizeKnownUiStatus(m[1]), "en")} (error code ${m[2]})`],
      [/^(.+)（(未捕获错误码|错误码 [^（）]+)）$/, (m) => `${formatLocalizedText(localizeKnownUiStatus(m[1]), "en")} (${m[2] === "未捕获错误码" ? statusTermEn(m[2]) : m[2].replace("错误码", "error code")})`],
      [/^(.+)异常：HTTP (\d+)$/, (m) => `${statusTermEn(m[1])} failed: HTTP ${m[2]}`],
      [/^U本位可划转余额读取失败：(.*)$/, (m) => `Could not read the USDⓈ-M transferable balance: ${formatLocalizedText(localizeKnownUiStatus(m[1]), "en")}`],
      [/^(.+)账户未启用$/, (m) => `${statusTermEn(m[1])} account is not activated`],
      [/^(.+)账户余额格式异常$/, (m) => `${statusTermEn(m[1])} account balance has an unexpected format`],
      [/^(.+)账户存在重复的 USDT 余额$/, (m) => `${statusTermEn(m[1])} account has duplicate USDT balances`],
      [/^(.+)账户仍有不可划转 USDT$/, (m) => `${statusTermEn(m[1])} account still has non-transferable USDT`],
      [/^(.+)账户 USDT (可用|锁定|冻结|划出中)余额无效$/, (m) => `${statusTermEn(m[1])} account USDT ${{ 可用: "available", 锁定: "locked", 冻结: "frozen", 划出中: "withdrawing" }[m[2]]} balance is invalid`],
      [/^钱包余额缺少 (.+)账户$/, (m) => `Wallet balances are missing the ${statusTermEn(m[1])} account`],
      [/^钱包余额存在重复的(.+)账户$/, (m) => `Wallet balances contain duplicate ${statusTermEn(m[1])} accounts`],
      [/^币安请求头缺少 lang，钱包余额不会返回 U本位合约账户$/, () => "Binance request headers lack lang, so wallet balances omit the USDⓈ-M Futures account"],
      [/^USDT 余额无效：(.*)$/, (m) => `Invalid USDT balance: ${m[1]}`],
      [/^U本位可划转余额无效$/, () => "USDⓈ-M transferable balance is invalid"],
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
      [/^图表“显示当前委托”未切换为(.+)$/, (m) => `Chart open orders were not ${statusTermEn(m[1])}`]
    ]);
    const LOCALIZED_REBALANCE_ERRORS = new Map(Object.values(PANEL_COPY.rebalanceErrors).flatMap((copy) => [[copy.zhCN, copy], [copy.en, copy]]));
    function localizeKnownUiStatus(text) {
      if (typeof text !== "string") return text;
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
        `账户再平衡部分完成 · ${match[1]} 笔 · ${formatLocalizedText(localizeKnownUiStatus(match[2]), "zh-CN")}`,
        `Account rebalance partially completed · ${match[1]} transfers · ${formatLocalizedText(localizeKnownUiStatus(match[2]), "en")}`
      );
      match = /^账户再平衡失败 · (.+)$/.exec(text);
      if (match) return localizedText(
        `账户再平衡失败 · ${formatLocalizedText(localizeKnownUiStatus(match[1]), "zh-CN")}`,
        `Account rebalance failed · ${formatLocalizedText(localizeKnownUiStatus(match[1]), "en")}`
      );
      match = /^单击下单未执行：未找到可用(开仓|平仓)动作$/.exec(text);
      if (match) return localizedText(
        text,
        `Single order not placed: no available ${match[1] === "开仓" ? "open" : "close"} action`
      );
      const actionEnglish = {
        开多: "Open Long",
        开空: "Open Short",
        平多: "Close Long",
        平空: "Close Short"
      };
      match = /^单击(开多|开空|平多|平空)(准备中|确认中|已提交)(.*)$/.exec(text);
      if (match) {
        const phaseEnglish = {
          准备中: "preparing",
          确认中: "confirming",
          已提交: "submitted"
        }[match[2]];
        return localizedText(text, `${actionEnglish[match[1]]} single order ${phaseEnglish}${match[3]}`);
      }
      match = /^单击(开多|开空|平多|平空)失败：(.+)$/.exec(text);
      if (match) return localizedText(
        text,
        `${actionEnglish[match[1]]} single order failed: ${formatLocalizedText(localizeKnownUiStatus(match[2]), "en")}`
      );
      match = /^单击下单失败：(.+)$/.exec(text);
      if (match) return localizedText(
        text,
        `Single order failed: ${formatLocalizedText(localizeKnownUiStatus(match[1]), "en")}`
      );
      match = /^未能切换至(开仓|平仓)$/.exec(text);
      if (match) return localizedText(text, `Could not switch to ${match[1] === "开仓" ? "Open" : "Close"} mode`);
      match = /^订单簿(买盘|卖盘)不足 (\d+) 档，档幅 (\d+)$/.exec(text);
      if (match) return localizedText(
        text,
        `${match[1] === "买盘" ? "Bid" : "Ask"} depth is below ${match[2]} levels at gap ${match[3]}`
      );
      match = /^刷新后订单簿(买盘|卖盘)不足 (\d+) 档$/.exec(text);
      if (match) return localizedText(
        text,
        `After refresh, ${match[1] === "买盘" ? "bid" : "ask"} depth is below ${match[2]} levels`
      );
      match = /^读取(可开数量|可平数量)时价格精度已变化，已停止$/.exec(text);
      if (match) return localizedText(text, `Precision changed while reading ${match[1] === "可开数量" ? "openable" : "closable"} quantity; stopped`);
      match = /^下单按钮 (\d+) 秒内未(渲染完成|恢复可点击|达到可点击状态)$/.exec(text);
      if (match) {
        const ending = {
          渲染完成: "finish rendering",
          恢复可点击: "become clickable again",
          达到可点击状态: "become clickable"
        }[match[2]];
        return localizedText(text, `Order button did not ${ending} within ${match[1]} seconds`);
      }
      match = /^未找到(.*)方向的可撤基础单$/.exec(text);
      if (match) return localizedText(text, `No cancellable Basic orders found for ${match[1] || "the current"} direction`);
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
      if (element.hidden !== (text === "")) element.hidden = text === "";
    }
    function renderTransferWarningRow(element) {
      if (!element) return;
      if (element.hidden === transferResultUnknown) element.hidden = !transferResultUnknown;
      const text = transferResultUnknown ? ui(PANEL_COPY.transferResultUnknown) : "";
      setElementText(element, text);
      if (element.title !== text) element.title = text;
    }
    function renderCancelFailureRow(element) {
      if (!element) return;
      const text = ladderCancelFailure?.symbol === getCurrentSymbol() ? ui(ladderCancelFailure.text) : "";
      if (element.hidden !== (text === "")) element.hidden = text === "";
      setElementText(element, text);
      if (element.title !== text) element.title = text;
    }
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
    function setAutomaticUsdtRebalanceStatus(text, title = text, pending = false) {
      automaticUsdtRebalanceStatusPending = pending;
      automaticUsdtRebalanceStatusText = localizeKnownUiStatus(text);
      automaticUsdtRebalanceStatusTitle = localizeKnownUiStatus(title);
      renderAutomaticUsdtRebalanceStatus(document.getElementById(AUTOMATIC_USDT_REBALANCE_STATUS_ID));
    }
    function clearFinishedAutomaticUsdtRebalanceStatus() {
      const { completed, notRepeated, noTransfer, paused } = PANEL_COPY.automaticRebalance;
      if ([completed, notRepeated, noTransfer, paused].includes(automaticUsdtRebalanceStatusText)) {
        setAutomaticUsdtRebalanceStatus("");
      }
    }
    function isValidMultiplier(value) {
      return /^\d+$/.test(String(value || "").trim()) && Number(value) > 0;
    }
    function applyInputVisualState(input, multiplier) {
      if (!input) return;
      const isFocused = document.activeElement === input;
      const isValid = isValidMultiplier(multiplier);
      if (!isValid) {
        input.style.borderColor = INPUT_ERROR_COLOR;
        input.style.background = INPUT_DEFAULT_BG;
        input.style.boxShadow = "none";
        return;
      }
      input.style.borderColor = isFocused ? INPUT_FOCUS_COLOR : INPUT_BORDER_COLOR;
      input.style.background = INPUT_DEFAULT_BG;
      input.style.boxShadow = "none";
    }
    function findQtyInput() {
      return findTradeInputs({ requirePrice: false })?.qtyInput || null;
    }
    function findPriceInput() {
      return findTradeInputs()?.priceInput || null;
    }
    function findTradeInputs(options = null) {
      return findActiveTradeInputs(document, {
        panelId: PANEL_ID,
        isVisibleElement,
        requirePrice: options?.requirePrice !== false,
        priceField: options?.priceField ?? "limit"
      });
    }
    function isOwnPanelButton2(button) {
      return !!button?.closest?.(`#${PANEL_ID}`);
    }
    function getActiveTradeMode() {
      const activeTab = document.querySelector('#position-direction [role="tab"][aria-selected="true"]') || document.querySelector('.bn-tabs__buySell [role="tab"][aria-selected="true"]') || document.querySelector('[role="tab"].bn-tab__buySell[aria-selected="true"]');
      return parseTradeModeLabel(activeTab?.textContent) || "UNKNOWN";
    }
    function getCurrentOrderType() {
      const activeTab = findVisibleTradeScopeElement(
        '[role="tab"][aria-selected="true"][data-tab-key]',
        (tab) => !isTradeModeTab2(tab)
      );
      const key = activeTab?.getAttribute("data-tab-key");
      return key ? key.toUpperCase() : null;
    }
    function isPostOnlyOrderTypeActive() {
      if (getCurrentOrderType() !== BINANCE_POST_ONLY_ORDER_TYPE) return false;
      return !!findVisibleTradeScopeElement(
        '[role="tab"][aria-selected="true"][data-tab-key]',
        (tab) => String(tab.getAttribute("data-tab-key") || "").toUpperCase() === BINANCE_POST_ONLY_ORDER_TYPE && includesBinancePageText(tab.textContent, BINANCE_PAGE_TEXT.postOnly)
      );
    }
    function getActiveTradeTab() {
      return document.querySelector('#position-direction [role="tab"][aria-selected="true"]') || document.querySelector('.bn-tabs__buySell [role="tab"][aria-selected="true"]') || document.querySelector('[role="tab"].bn-tab__buySell[aria-selected="true"]') || null;
    }
    function isTradeModeTab2(node) {
      return isTradeModeTab(node, { panelId: PANEL_ID });
    }
    function isVisibleElement(el) {
      if (!el) return false;
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") return false;
      const rects = Array.from(el.getClientRects());
      if (!rects.length) return false;
      if (el.offsetWidth || el.offsetHeight) return true;
      return rects.some((rect) => rect.width > 0 && rect.height > 0);
    }
    function buttonTextMatches2(button, labels) {
      return includesBinancePageText(button?.textContent, labels);
    }
    function isTradeActionButton2(node) {
      return isTradeActionButton(node, { panelId: PANEL_ID });
    }
    function isTradeUiNode(node) {
      if (!(node instanceof Element)) return false;
      if (node.closest(`#${PANEL_ID}`)) return false;
      if (isTradeModeTab2(node) || isTradeActionButton2(node)) return true;
      return !!node.closest(
        '#position-direction, .bn-tabs__buySell, [data-testid="max-sell-amount"], [data-testid="max-buy-amount"], input[id^="unitAmount-"], input[id^="limitPrice-"]'
      );
    }
    function mutationTouchesTradeUi(mutation) {
      if (!mutation) return false;
      if (mutation.type === "attributes") {
        return isTradeUiNode(mutation.target);
      }
      if (mutation.type === "characterData") {
        return isTradeUiNode(mutation.target?.parentElement || null);
      }
      if (mutation.type === "childList") {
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
      if (tradeScopeCache.activeTab === activeTab && tradeScopeCache.expiresAt > now && tradeScopeCache.scopes.every((scope) => scope?.isConnected)) {
        return tradeScopeCache.scopes;
      }
      const scopes = [];
      const seen = /* @__PURE__ */ new Set();
      const pushScope = (node) => {
        if (!node || seen.has(node)) return;
        seen.add(node);
        scopes.push(node);
      };
      const tradeFormRoot = findTradeFormRoot(activeTab, findQtyInput());
      pushScope(tradeFormRoot);
      const tabRoot = activeTab?.closest("#position-direction") || activeTab?.closest(".bn-tabs__buySell") || activeTab?.parentElement || null;
      if (tabRoot) {
        let node = tabRoot.parentElement;
        let depth = 0;
        while (node && node !== document.body && depth < 6) {
          pushScope(node);
          node = node.parentElement;
          depth += 1;
        }
      }
      tradeScopeCache = activeTab && scopes.length ? {
        activeTab,
        expiresAt: now + DOM_LOOKUP_CACHE_MS,
        scopes
      } : { activeTab: null, expiresAt: 0, scopes: [] };
      return scopes;
    }
    function findVisibleElementInScopes(scopes, selector, predicate = () => true) {
      const seen = /* @__PURE__ */ new Set();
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
        isVisibleElement
      });
      tradeButtonCache = {
        mode,
        expiresAt: now + DOM_LOOKUP_CACHE_MS,
        buttons
      };
      return buttons;
    }
    function findTradeButton(labels, mode) {
      return collectTradeButtons(mode).find((candidate) => buttonTextMatches2(candidate, labels)) || null;
    }
    function findCloseLongButton() {
      return findTradeButton(BINANCE_PAGE_TEXT.tradeAction.CLOSE_LONG, "CLOSE");
    }
    function findCloseShortButton() {
      return findTradeButton(BINANCE_PAGE_TEXT.tradeAction.CLOSE_SHORT, "CLOSE");
    }
    function findOpenLongButton() {
      return findTradeButton(BINANCE_PAGE_TEXT.tradeAction.OPEN_LONG, "OPEN");
    }
    function findOpenShortButton() {
      return findTradeButton(BINANCE_PAGE_TEXT.tradeAction.OPEN_SHORT, "OPEN");
    }
    let cachedBncHeaders = null;
    let bapiFetchSeenCount = 0;
    let bncHeaderExtractError = null;
    let resolveBncHeadersReady;
    const bncHeadersReady = new Promise((resolve) => {
      resolveBncHeadersReady = resolve;
    });
    const HEADER_KEYS_TO_CACHE = [
      "bnc-uuid",
      "device-info",
      "fvideo-id",
      "clienttype",
      "x-passthrough-token",
      "lang"
    ];
    function readHeaderValue(headers, key) {
      if (!headers) return null;
      if (typeof headers.get === "function") {
        return headers.get(key) || headers.get(key.toUpperCase()) || null;
      }
      return headers[key] || headers[key.toUpperCase()] || headers[key.toLowerCase()] || null;
    }
    function extractHeadersFromFetchArgs(args) {
      const url = getFetchRequestUrl(args);
      if (!url.includes("/bapi/")) return null;
      bapiFetchSeenCount += 1;
      let headers = args[1]?.headers;
      if (!headers && args[0] instanceof Request) {
        headers = args[0].headers;
      }
      if (!headers) return null;
      const csrftoken = readHeaderValue(headers, "csrftoken");
      if (!csrftoken) return null;
      const snapshot = {};
      for (const key of HEADER_KEYS_TO_CACHE) {
        const val = readHeaderValue(headers, key);
        if (val != null && val !== "") snapshot[key] = val;
      }
      return { csrftoken, headers: snapshot };
    }
    let csrfDerivationBreakReported = false;
    function checkNativeCsrfTokenDerivation(requestUrl, nativeCsrfToken, request) {
      const { pathname } = new URL(requestUrl, window.location.href);
      if (!pathname.includes("/private/")) return;
      let derivation;
      try {
        derivation = readBinanceCsrfToken(document.cookie) === nativeCsrfToken ? null : "csrftoken is not md5(cr00)";
      } catch (error) {
        derivation = error.message;
      }
      if (derivation === null) return;
      request.then((response) => {
        if (!response.ok || csrfDerivationBreakReported) return;
        csrfDerivationBreakReported = true;
        reportDependencyBreak("request-headers")({
          reason: "csrf-derivation",
          detail: `${pathname} was accepted although ${derivation}`
        });
      }, () => {
      });
    }
    function getFetchRequestUrl(args) {
      if (typeof args[0] === "string") return args[0];
      if (args[0] instanceof Request) return args[0].url;
      if (args[0] instanceof URL) return args[0].href;
      return args[0]?.url || "";
    }
    function readBinanceOrderEndpoint(rawUrl) {
      const requestUrl = new URL(rawUrl, window.location.href);
      if (requestUrl.origin !== window.location.origin) return null;
      if (requestUrl.pathname === BINANCE_PLACE_ORDER_BAPI_PATH) return "placeOrder";
      if (requestUrl.pathname === BINANCE_ALGO_ORDER_BAPI_PATH) return "algoOrder";
      return null;
    }
    function matchCapturedOrderRequest(endpoint, requestBody, expectation) {
      const expectedEndpoint = expectation?.kind === "conditional" ? "algoOrder" : "placeOrder";
      if (endpoint !== expectedEndpoint) return { ok: false, reason: "endpoint" };
      if (!expectation) return { ok: true, clientOrderId: null };
      if (expectation.kind === "conditional") return matchConditionalOrderRequest(requestBody, expectation);
      if (expectation.kind === "marketClick") return matchMarketClickRequest(requestBody, expectation);
      return matchPlaceOrderRequest(requestBody, expectation);
    }
    function getFetchRequestMethod(args) {
      const method = args[1]?.method || (args[0] instanceof Request ? args[0].method : null) || "GET";
      return String(method).toUpperCase();
    }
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
        abandonedAt: null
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
        contentType: response.headers.get("content-type") || "",
        retryAfter: response.headers.get("retry-after"),
        orderCount10s: response.headers.get("x-mbx-order-count-10s"),
        orderCount1m: response.headers.get("x-mbx-order-count-1m"),
        usedWeight1m: response.headers.get("x-mbx-used-weight-1m")
      };
    }
    async function observeLadderSubmitResponse(response, capture, requestUrl) {
      const responseHeaders = readLadderSubmitResponseDiagnosticHeaders(response);
      const contentType = response.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        capture.responseDiagnostics.push({
          ...responseHeaders,
          bodyKind: "non_json",
          payloadSummary: null,
          errorName: null
        });
        return;
      }
      let payload;
      try {
        payload = await response.clone().json();
      } catch (error) {
        capture.responseDiagnostics.push({
          ...responseHeaders,
          bodyKind: "invalid_json",
          payloadSummary: null,
          errorName: error?.name || "Error"
        });
        return;
      }
      const payloadSummary = summarizeBinancePlaceOrderPayload(payload);
      capture.responseDiagnostics.push({
        ...responseHeaders,
        bodyKind: "json",
        payloadSummary,
        errorName: null
      });
      const code = getBinanceApiErrorCode(payload);
      if (code != null) {
        capture.apiErrors.push({
          requestUrl,
          code,
          message: payloadSummary.message,
          success: payloadSummary.success
        });
        return;
      }
      if (response.ok && isBinancePlaceOrderSuccessPayload(payload) && (capture.expectation?.kind !== "conditional" || isConditionalOrderAccepted(payload, capture.clientOrderId))) {
        capture.apiSuccesses.push({ requestUrl });
        capture.acceptedAt = Date.now();
      }
    }
    function trackLadderSubmitResponse(request, capture, requestUrl) {
      const observation = request.then(
        (response) => observeLadderSubmitResponse(response, capture, requestUrl),
        (error) => {
          capture.responseDiagnostics.push({
            httpStatus: null,
            contentType: "",
            retryAfter: null,
            orderCount10s: null,
            orderCount1m: null,
            usedWeight1m: null,
            bodyKind: "network_error",
            payloadSummary: null,
            errorName: error?.name || "Error"
          });
        }
      ).catch((error) => {
        capture.responseDiagnostics.push({
          httpStatus: null,
          contentType: "",
          retryAfter: null,
          orderCount10s: null,
          orderCount1m: null,
          usedWeight1m: null,
          bodyKind: "observation_error",
          payloadSummary: null,
          errorName: error?.name || "Error"
        });
      });
      capture.responseObservations.push(observation);
      capture.requestStartedAt = Date.now();
      capture.pendingResponses += 1;
      recentLadderSubmissions = recentLadderSubmissions.filter((submission) => submission !== capture && (isLadderSubmissionInFlight(submission) || isLadderSubmissionAwaitingList(submission) || isLadderSubmissionOutcomeUnknown(submission)));
      recentLadderSubmissions.push(capture);
      void observation.then(() => {
        capture.pendingResponses -= 1;
      });
      capture.resolveRequestStarted();
    }
    function isLadderSubmissionInFlight(submission) {
      return submission.pendingResponses > 0 && Date.now() - submission.requestStartedAt < LADDER_SUBMIT_RESPONSE_TIMEOUT_MS;
    }
    function isLadderSubmissionAwaitingList(submission) {
      return submission.expectation?.kind === "maker" && submission.acceptedAt !== null && Date.now() - submission.acceptedAt < SUBMITTED_ORDER_LISTING_TIMEOUT_MS && !hasLadderSubmissionEnded(submission);
    }
    function isLadderSubmissionOutcomeUnknown(submission) {
      const { expectation, acceptedAt, requestStartedAt, responseDiagnostics, apiErrors, apiSuccesses } = submission;
      return expectation?.kind === "maker" && acceptedAt === null && Date.now() - requestStartedAt < LADDER_SUBMIT_RESPONSE_TIMEOUT_MS + SUBMITTED_ORDER_LISTING_TIMEOUT_MS && !hasLadderSubmissionEnded(submission) && readConfirmedOrderRejection({ settled: true, diagnostics: responseDiagnostics, apiErrors }, apiSuccesses) === null && resolveBinanceSubmitResponseRecovery(responseDiagnostics, apiErrors)?.kind !== "rate_limited";
    }
    function hasLadderSubmissionEnded(submission) {
      return recentTerminalOrders.some((order) => order.c === submission.clientOrderId);
    }
    function getSubmissionsAwaitingList(symbol) {
      return recentLadderSubmissions.filter((submission) => submission.expectation?.symbol === symbol && isLadderSubmissionAwaitingList(submission));
    }
    function isSubmittedOrderAwaitingList(symbol) {
      return getSubmissionsAwaitingList(symbol).length > 0;
    }
    function waitForLadderSubmissionsInFlight() {
      const unstarted = abandonedLadderSubmission;
      const startWaitMs = unstarted ? LADDER_SUBMIT_START_TIMEOUT_MS - (Date.now() - unstarted.abandonedAt) : 0;
      if (startWaitMs <= 0 && !recentLadderSubmissions.some(isLadderSubmissionInFlight)) return null;
      const waitForResponses = () => Promise.all(
        recentLadderSubmissions.filter(isLadderSubmissionInFlight).map((submission) => Promise.race([
          Promise.all(submission.responseObservations),
          delay(LADDER_SUBMIT_RESPONSE_TIMEOUT_MS - (Date.now() - submission.requestStartedAt))
        ]))
      );
      return startWaitMs > 0 ? Promise.race([unstarted.requestStarted, delay(startWaitMs)]).then(waitForResponses) : waitForResponses();
    }
    function cacheBncHeaders(snapshot) {
      const becameReady = !cachedBncHeaders;
      cachedBncHeaders = snapshot;
      if (!becameReady) return;
      resolveBncHeadersReady();
      resolveBncHeadersReady = null;
      queueMicrotask(() => {
        if (isFuturesTradingPage() && (getActiveTradeMode() === "OPEN" || !autoOpenLeveragePositionCheckTask)) {
          queueAutoOpenLeveragePositionCheck("headers_ready");
        }
        if (isFuturesTradingPage() && (readAccountPositionCount() > 0 || getOpenOrdersTabCount() > 0)) {
          queueAutomaticUsdtRebalanceActivityObservation();
        }
        scheduleConditionalTriggerRefresh();
      });
    }
    async function waitForLadderSubmitResponseObservations(captureId, timeoutMs, abortSignal = null) {
      const capture = activeLadderSubmitCapture?.captureId === captureId ? activeLadderSubmitCapture : null;
      if (!capture) throw new Error("下单结果跟踪状态异常，已停止");
      const observations = capture.responseObservations.slice();
      let settled = observations.length === 0;
      if (observations.length > 0) {
        const allObservations = Promise.all(observations).then(() => {
          settled = true;
        });
        await waitForPromiseOrAbort(
          Promise.race([
            allObservations,
            delay(timeoutMs)
          ]),
          abortSignal
        );
      }
      return {
        settled,
        apiErrors: capture.apiErrors.slice(),
        diagnostics: capture.responseDiagnostics.slice()
      };
    }
    function readLadderSubmitApiErrors(captureId) {
      const capture = activeLadderSubmitCapture?.captureId === captureId ? activeLadderSubmitCapture : null;
      if (!capture) throw new Error("下单结果跟踪状态异常，已停止");
      return capture.apiErrors.slice();
    }
    function readLadderSubmitApiSuccesses(captureId) {
      const capture = activeLadderSubmitCapture?.captureId === captureId ? activeLadderSubmitCapture : null;
      if (!capture) throw new Error("下单结果跟踪状态异常，已停止");
      return capture.apiSuccesses.slice();
    }
    const BLOCKED_ORDER_RETENTION_MS = 6e4;
    const blockedOrderBodies = /* @__PURE__ */ new Map();
    let activeConditionalCancelBatch = null;
    const scriptAccountRequests = /* @__PURE__ */ new WeakSet();
    let transferBatchKey = null;
    function readTransferBatchKey() {
      transferBatchKey ?? (transferBatchKey = readUsdtRebalanceAccountKey().then(getTransferBatchKey).catch((error) => {
        transferBatchKey = null;
        throw error;
      }));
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
        failed: () => ui(TRANSFER_DIALOG_COPY.failed)
      },
      onContractBreak: reportDependencyBreak("transfer-dialog"),
      runTransfer: (operation) => withAccountOperationLock("shared", operation),
      onAutoConfirmed: ignoreOrderbookClicksAfterAutoConfirm,
      onUnknownTransfer: (unknown) => {
        transferResultUnknown = unknown;
        renderTransferWarningRow(document.getElementById(TRANSFER_WARNING_ID));
      },
      onError: (error) => {
        err("划转金额未自动填写:", error);
        if (ladderTask || continuousLadderTask || singleOrderTask || cancelCurrentSymbolOpenOrdersTask) return;
        const message = error?.name === "AbortError" ? "Binance 请求超时" : error?.message || String(error);
        setLadderStatus(combineLocalizedText([
          localizedText("划转金额未自动填写", "Transfer amount not filled"),
          localizeKnownUiStatus(message)
        ], " · "), message);
      }
    });
    (function installFetchInterceptor() {
      const originalFetch = window.fetch;
      window.fetch = function(...args) {
        let nativeCsrfToken = null;
        try {
          const extracted = extractHeadersFromFetchArgs(args);
          if (extracted) {
            cacheBncHeaders(extracted.headers);
            nativeCsrfToken = extracted.csrftoken;
          }
        } catch (error) {
          bncHeaderExtractError = error;
        }
        const capture = activeLadderSubmitCapture;
        const requestUrl = getFetchRequestUrl(args);
        const orderEndpoint = getFetchRequestMethod(args) === "POST" ? readBinanceOrderEndpoint(requestUrl) : null;
        const shouldObserveResponse = !!capture && orderEndpoint !== null;
        const requestBody = args[1]?.body;
        if (typeof requestBody === "string" && orderEndpoint !== null && (blockedOrderBodies.get(requestBody) ?? 0) > Date.now()) {
          return Promise.reject(new TypeError("Order request blocked"));
        }
        if (shouldObserveResponse) {
          const check = matchCapturedOrderRequest(orderEndpoint, requestBody, capture.expectation);
          if (!check.ok) {
            capture.blockedReason = check.reason;
            if (typeof requestBody === "string") {
              blockedOrderBodies.set(requestBody, Date.now() + BLOCKED_ORDER_RETENTION_MS);
            }
            return Promise.reject(new TypeError("Order request blocked"));
          }
          if (capture.expectation?.kind === "taker" || capture.expectation?.kind === "marketClick") {
            capture.clientOrderId = check.clientOrderId;
            registerTakerOrderEvidence(check.clientOrderId);
          } else if (capture.clientOrderId === null) {
            capture.clientOrderId = check.clientOrderId;
          }
        }
        const conditionalCancelBatch = activeConditionalCancelBatch && new URL(requestUrl, window.location.href).pathname === CONDITIONAL_CANCEL_PATH ? activeConditionalCancelBatch : null;
        let admittedAlgoId = null;
        if (conditionalCancelBatch) {
          if (conditionalCancelBatch.expiresAt !== null && conditionalCancelBatch.expiresAt <= Date.now()) {
            activeConditionalCancelBatch = null;
          } else {
            admittedAlgoId = getFetchRequestMethod(args) === "POST" ? conditionalCancelBatch.guard.admit(requestBody) : conditionalCancelBatch.guard.refuse(`method ${getFetchRequestMethod(args)}`);
            if (admittedAlgoId === null) {
              conditionalCancelBatch.onRefused();
              return Promise.reject(new TypeError("Conditional cancel blocked"));
            }
          }
        }
        const send = () => originalFetch.apply(this, args);
        const request = scriptAccountRequests.has(args[1]) ? send() : transferDialogAssistant.request({
          url: requestUrl,
          method: getFetchRequestMethod(args),
          body: requestBody,
          send
        });
        if (admittedAlgoId !== null) conditionalCancelBatch.onAdmitted(admittedAlgoId, request);
        if (activeCancelReceipts && getFetchRequestMethod(args) === "POST") {
          const url = new URL(requestUrl, window.location.href);
          if (url.origin === window.location.origin && url.pathname === "/bapi/futures/v1/private/future/order/cancel-order") {
            activeCancelReceipts.observe(args[1]?.body, request);
          }
        }
        if (shouldObserveResponse) {
          trackLadderSubmitResponse(request, capture, requestUrl);
        } else if (orderEndpoint === "placeOrder") {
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
        "content-type": "application/json",
        ...base,
        csrftoken: readBinanceCsrfToken(document.cookie),
        "x-trace-id": crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        "x-ui-request-trace": crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`
      };
    }
    async function adjustLeverageApi(symbol, leverage) {
      if (!cachedBncHeaders) {
        throw new Error("币安请求头尚未就绪");
      }
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 5e3);
      try {
        const resp = await fetch(
          "https://www.binance.com/bapi/futures/v1/private/future/user-data/adjustLeverage",
          {
            method: "POST",
            headers: getBncHeaders(),
            body: JSON.stringify({ symbol, leverage }),
            credentials: "include",
            signal: controller.signal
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
      return node.closest("#futuresOrderbook .row-content");
    }
    function findClickedPriceNode(node) {
      if (!node) return null;
      const priceNode = node.closest("#futuresOrderbook .ask-light.emit-price, #futuresOrderbook .bid-light.emit-price");
      if (!priceNode) return null;
      return findOrderbookRow(priceNode) ? priceNode : null;
    }
    function findPriceNodeFromRow(row) {
      if (!row) return null;
      return row.querySelector(".ask-light.emit-price, .bid-light.emit-price");
    }
    function parsePrice(node) {
      const txt = (node.textContent || "").replace(/,/g, "").trim();
      return /^\d+(\.\d+)?$/.test(txt) ? txt : null;
    }
    function parseNumber(text) {
      if (text == null) return null;
      const n = Number(String(text).replace(/,/g, "").trim());
      return Number.isFinite(n) ? n : null;
    }
    function getOrderbookPrices(side, levels) {
      const isBid = side === "BID";
      const selector = isBid ? "#futuresOrderbook .bid-light.emit-price" : "#futuresOrderbook .ask-light.emit-price";
      let prices = Array.from(document.querySelectorAll(selector)).filter((node) => isVisibleElement(node) && findOrderbookRow(node)).map((node) => parsePrice(node)).filter(Boolean);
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
      return Array.from(document.querySelectorAll(".tradew-tradelist .price.emit-price")).filter((node) => isVisibleElement(node)).map((node) => parsePrice(node)).filter(Boolean);
    }
    async function waitForOrderbookPrecisionBootstrapReady(symbol, timeoutMs = ORDERBOOK_PRECISION_READY_TIMEOUT_MS) {
      const deadline = Date.now() + Math.max(0, Number(timeoutMs) || 0);
      while (!document.hidden && isFuturesTradingPage() && isCurrentObservedSymbol(symbol)) {
        const trigger = findOrderbookPrecisionTrigger();
        const bid = getOrderbookPrices("BID", 1)[0] || null;
        const ask = getOrderbookPrices("ASK", 1)[0] || null;
        if (trigger?.element && bid && ask) return trigger;
        if (Date.now() >= deadline) return null;
        await delay(ORDERBOOK_PRECISION_READY_POLL_MS);
      }
      return null;
    }
    function orderbookPrecisionSamplesKey(symbol = getCurrentSymbol()) {
      const normalizedSymbol = String(symbol || "").toUpperCase();
      return normalizedSymbol ? `${LOCAL_ORDERBOOK_PRECISION_SAMPLES_PREFIX}:${normalizedSymbol}` : null;
    }
    function readStoredOrderbookPrecisionSamples(symbol = getCurrentSymbol()) {
      const key = orderbookPrecisionSamplesKey(symbol);
      if (!key) return [];
      const parsed = parseJsonSafe(localStorage.getItem(key));
      return Array.isArray(parsed) ? parsed.map((sample) => normalizeDecimalString(sample)).filter((sample) => sample && isPositiveDecimalString(sample)) : [];
    }
    function saveStoredOrderbookPrecisionSamples(symbol, samples) {
      const key = orderbookPrecisionSamplesKey(symbol);
      if (!key) return [];
      if (!Array.isArray(samples)) {
        throw new Error("最新成交价样本状态异常");
      }
      const normalizedSamples = samples.map((sample) => normalizeDecimalString(sample)).filter((sample) => sample && isPositiveDecimalString(sample));
      localStorage.setItem(key, JSON.stringify(normalizedSamples));
      return normalizedSamples;
    }
    function getOrderbookPrecisionRecommendation(symbol = getCurrentSymbol()) {
      const samples = readStoredOrderbookPrecisionSamples(symbol);
      return recommendOrderbookPrecision({
        samples,
        options: ORDERBOOK_PRECISION_CANDIDATE_OPTIONS
      });
    }
    function isOrderbookPrecisionNumericText(text) {
      const raw = String(text || "").replace(/,/g, "").trim();
      return /^(?:\d+|\d+\.\d+|0?\.\d+)$/.test(raw) && raw.length <= 16;
    }
    function isInsideOrderbookPriceRow(node) {
      return !!node?.closest?.("#futuresOrderbook .row-content");
    }
    function findOrderbookPrecisionTrigger() {
      const tickSize = document.querySelector("#futuresOrderbook .orderbook-tickSize");
      const tickContent = tickSize?.querySelector(".tick-content") || null;
      const text = (tickContent?.textContent || tickSize?.textContent || "").trim();
      if (!tickSize || !isOrderbookPrecisionNumericText(text)) return null;
      return {
        element: tickContent || tickSize,
        value: normalizeDecimalString(text)
      };
    }
    function readCurrentOrderbookPrecisionValue() {
      return findOrderbookPrecisionTrigger()?.value || null;
    }
    function precisionPreferenceKey(symbol, mode) {
      return `jh_binance_orderbook_precision:${symbol}:${mode}`;
    }
    function currentPrecisionPreferenceContext() {
      const symbol = getCurrentSymbol();
      const mode = getActiveTradeMode();
      if (!isCurrentObservedSymbol(symbol) || mode === "UNKNOWN") {
        precisionPreferenceContext = null;
      } else if (precisionPreferenceContext?.symbol !== symbol || precisionPreferenceContext.mode !== mode) {
        precisionPreferenceContext = {
          symbol,
          mode,
          key: precisionPreferenceKey(symbol, mode),
          restorePending: true
        };
      }
      return precisionPreferenceContext;
    }
    function precisionRestoreBlocked() {
      return ladderTask || continuousLadderTask || singleOrderTask || cancelCurrentSymbolOpenOrdersTask;
    }
    function restoreModePrecision() {
      const context = currentPrecisionPreferenceContext();
      if (!context?.restorePending || document.hidden || orderbookPrecisionSelectionTask || pendingNativePrecisionChoice || precisionRestoreBlocked()) return;
      let value = localStorage.getItem(context.key);
      if (!findOrderbookPrecisionTrigger()) return;
      if (orderbookPrecisionState.symbol !== context.symbol || !orderbookPrecisionState.nativeOptions.length) {
        queueOrderbookPrecisionOptionsLoad(context.symbol);
        return;
      }
      const shortcutOptions = getOrderbookPrecisionShortcutOptions(
        orderbookPrecisionState.nativeOptions,
        ORDERBOOK_PRECISION_SHORTCUT_LIMIT
      );
      const recommendation = getOrderbookPrecisionRecommendation(context.symbol);
      value ?? (value = shortcutOptions.includes(recommendation) ? recommendation : shortcutOptions[1]);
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
      const choice = { ...context, restorePending: false };
      precisionPreferenceContext = choice;
      const targetPrecision = readOrderbookPrecisionOptionValue(option);
      pendingNativePrecisionChoice = choice;
      try {
        await delay(0);
        const selected = await waitForOrderbookPrecisionValue({
          symbol: choice.symbol,
          triggerElement: trigger.element,
          startPrecision: trigger.value,
          targetPrecision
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
        ladderPanelBodySignature = "";
        scheduleRenderPanel();
      }
      const nativeOptions = readVisibleOrderbookPrecisionOptionValues();
      const previousNativeOptions = orderbookPrecisionState.symbol === symbol ? orderbookPrecisionState.nativeOptions : [];
      const nativeOptionsChanged = isCurrentObservedSymbol(symbol) && nativeOptions.includes(precision) && JSON.stringify(nativeOptions) !== JSON.stringify(previousNativeOptions);
      if (nativeOptionsChanged) {
        orderbookPrecisionState = {
          ...orderbookPrecisionState,
          symbol,
          nativeOptions,
          nativeOptionsStatus: null
        };
        scheduleRenderPanel();
      }
    }
    const reportOrderbookPrecisionBreak = reportDependencyBreak("orderbook-precision");
    let orderbookPrecisionBreakReported = false;
    function recordOrderbookPrecisionDomFailure(symbol, error) {
      if (error.structural && !orderbookPrecisionBreakReported) {
        orderbookPrecisionBreakReported = true;
        reportOrderbookPrecisionBreak({ reason: "precision-menu", detail: error.message });
      }
      if (!isCurrentObservedSymbol(symbol)) return;
      orderbookPrecisionState = {
        ...orderbookPrecisionState,
        symbol,
        nativeOptions: [],
        nativeOptionsStatus: error.message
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
      const root = document.querySelector("#futuresOrderbook .orderbook-tickSize");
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
        characterData: true
      });
    }
    function readOrderbookPrecisionOptionValue(node) {
      if (!node) return null;
      const item = node.matches?.('.bn-select-option[role="option"]') ? node : node.closest?.('.bn-select-option[role="option"]');
      const textNode = item?.querySelector("span") || node;
      return normalizeDecimalString(textNode?.textContent || "");
    }
    function getVisibleOrderbookPrecisionOverlay(triggerElement = findOrderbookPrecisionTrigger()?.element) {
      return findNativeOrderbookPrecisionOverlay(triggerElement, isVisibleElement);
    }
    function getVisibleOrderbookPrecisionOptionNodes(triggerElement = findOrderbookPrecisionTrigger()?.element) {
      const overlay = getVisibleOrderbookPrecisionOverlay(triggerElement);
      if (!overlay) return [];
      return Array.from(overlay.querySelectorAll('.bn-select-option[role="option"]')).filter((node) => node.closest(".bn-select-overlay") === overlay).filter((node) => isVisibleElement(node)).filter((node) => isOrderbookPrecisionNumericText(readOrderbookPrecisionOptionValue(node)));
    }
    function readVisibleOrderbookPrecisionOptionValues(triggerElement = findOrderbookPrecisionTrigger()?.element) {
      const values = /* @__PURE__ */ new Set();
      for (const node of getVisibleOrderbookPrecisionOptionNodes(triggerElement)) {
        const value = readOrderbookPrecisionOptionValue(node);
        if (value) values.add(value);
      }
      return Array.from(values);
    }
    function findVisibleOrderbookPrecisionOption(value, triggerElement = findOrderbookPrecisionTrigger()?.element) {
      const normalized = normalizeDecimalString(value);
      if (!normalized) return null;
      return getVisibleOrderbookPrecisionOptionNodes(triggerElement).find((node) => readOrderbookPrecisionOptionValue(node) === normalized) || null;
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
      const clickTarget = triggerElement.closest?.(".bn-tooltips-ele");
      if (!triggerElement.matches?.(".tick-content") || !clickTarget || !clickTarget.closest("#futuresOrderbook .orderbook-tickSize") || isInsideOrderbookPriceRow(clickTarget)) return false;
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
      const toggleTarget = triggerElement.closest(".bn-select-trigger");
      if (!toggleTarget || !isVisibleElement(toggleTarget) || !clickDomTarget(toggleTarget)) return false;
      return waitForOrderbookPrecisionMenuState(triggerElement, false);
    }
    async function waitForOrderbookPrecisionValue(options, timeoutMs = ORDERBOOK_PRECISION_OPTION_WAIT_MS) {
      const { symbol, triggerElement, startPrecision, targetPrecision } = options;
      const deadline = Date.now() + Math.max(0, Number(timeoutMs) || 0);
      while (!document.hidden && isFuturesTradingPage()) {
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
      const disabledAttrs = disabled ? ' disabled aria-disabled="true"' : "";
      const title = disabled ? ui(localizedText("价格精度暂不可调整", "Precision is temporarily unavailable")) : selected && recommended ? ui(localizedText(`当前且推荐的价格精度 ${value}`, `Current and recommended precision: ${value}`)) : selected ? ui(localizedText(`当前价格精度 ${value}`, `Current precision: ${value}`)) : recommended ? ui(localizedText(`推荐价格精度 ${value}`, `Recommended precision: ${value}`)) : ui(localizedText(`切换到价格精度 ${value}`, `Switch to precision ${value}`));
      const activeStyle = selected ? `border-color:var(--color-PrimaryYellow);background:var(--color-BadgeBg);color:${PRIMARY_EMPHASIS_COLOR};font-weight:${PRIMARY_EMPHASIS_FONT_WEIGHT};` : NEUTRAL_CONTROL_STYLE;
      const recommendationMarker = recommended ? `<span aria-hidden="true" style="position:absolute;top:3px;right:3px;width:6px;height:6px;border-radius:50%;background:var(--color-PrimaryYellow);box-shadow:0 0 0 1px ${BINANCE_THEME.surface};"></span>` : "";
      const ariaLabel = ui(localizedText(
        `切换价格精度到 ${value}${recommended ? "，推荐档位" : ""}`,
        `Switch precision to ${value}${recommended ? ", recommended" : ""}`
      ));
      return `<button type="button" data-orderbook-precision-value="${value}"${disabledAttrs} aria-pressed="${selected}" aria-label="${ariaLabel}" title="${title}" style="position:relative;box-sizing:border-box;width:100%;min-width:0;height:32px;padding:0;border-radius:6px;border:1px solid ${CONTROL_BORDER_COLOR};font-size:12px;line-height:30px;white-space:nowrap;overflow:hidden;cursor:pointer;${activeStyle}">${recommendationMarker}${formatOrderbookPrecisionShortcutLabel(value)}</button>`;
    }
    function renderOrderbookPrecisionShortcutSlots(options, current, recommendation, disabled, emptyLabel) {
      if (!options.length) {
        return [`<span data-orderbook-precision-status="true" role="status" style="grid-column:span 4;min-width:0;color:${MUTED_TEXT_COLOR};font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${emptyLabel}</span>`];
      }
      const slots = options.map((value) => renderOrderbookPrecisionShortcut(value, current, recommendation, disabled));
      while (slots.length < ORDERBOOK_PRECISION_SHORTCUT_LIMIT) {
        slots.push('<span aria-hidden="true" style="height:32px;visibility:hidden;"></span>');
      }
      return slots;
    }
    function renderOrderbookPrecisionRefreshButton(symbol, disabled) {
      const feedbackState = orderbookPrecisionRefreshFeedback.symbol === symbol ? orderbookPrecisionRefreshFeedback.state : "idle";
      const feedback = feedbackState === "success" ? {
        label: PANEL_COPY.status.precisionUpdated,
        color: "var(--color-Buy)",
        icon: '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:17px;height:17px;fill:currentColor;"><path d="m9.55 16.6-4.25-4.25 1.4-1.4 2.85 2.85 7.75-7.75 1.4 1.4Z"></path></svg>'
      } : feedbackState === "retry" ? {
        label: PANEL_COPY.status.precisionInsufficient,
        color: "var(--color-PrimaryYellow)",
        icon: '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:17px;height:17px;fill:currentColor;"><path d="M11 6h2v8h-2V6Zm0 10h2v2h-2v-2Z"></path></svg>'
      } : {
        label: formatPrecisionRefreshTooltip(ORDERBOOK_PRECISION_INITIAL_TRADE_LIMIT),
        color: CONTROL_TEXT_COLOR,
        icon: '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:16px;height:16px;fill:currentColor;"><path d="M19.5 7.2A8 8 0 1 0 20 15h-2.25a6 6 0 1 1-.1-5.8L15 12h7V5l-2.5 2.2Z"></path></svg>'
      };
      const disabledAttrs = disabled ? ' disabled aria-disabled="true"' : "";
      const feedbackLabel = ui(feedback.label);
      return `<button type="button" data-orderbook-precision-refresh="true" data-orderbook-precision-refresh-state="${feedbackState}"${disabledAttrs} title="${feedbackLabel}" aria-label="${feedbackLabel}" aria-live="polite" style="width:32px;height:32px;padding:0;border-radius:6px;border:1px solid ${CONTROL_BORDER_COLOR};display:flex;align-items:center;justify-content:center;${NEUTRAL_CONTROL_STYLE}color:${feedback.color};">${feedback.icon}</button>`;
    }
    function showOrderbookPrecisionRefreshFeedback(symbol, state) {
      if (!["success", "retry"].includes(state)) {
        throw new Error(`价格精度刷新反馈状态异常：${state}`);
      }
      if (orderbookPrecisionRefreshFeedbackTimer !== null) {
        window.clearTimeout(orderbookPrecisionRefreshFeedbackTimer);
      }
      orderbookPrecisionRefreshFeedback = { symbol, state };
      refreshOrderbookPrecisionRecommendation();
      orderbookPrecisionRefreshFeedbackTimer = window.setTimeout(() => {
        orderbookPrecisionRefreshFeedbackTimer = null;
        if (orderbookPrecisionRefreshFeedback.symbol !== symbol || orderbookPrecisionRefreshFeedback.state !== state) return;
        orderbookPrecisionRefreshFeedback = { symbol, state: "idle" };
        refreshOrderbookPrecisionRecommendation();
      }, ORDERBOOK_PRECISION_REFRESH_FEEDBACK_MS);
    }
    function refreshOrderbookPrecisionRecommendation(panel = document.getElementById(PANEL_ID)) {
      const el = panel?.querySelector?.(`#${ORDERBOOK_PRECISION_RECOMMENDATION_ID}`);
      if (!el) return;
      const symbol = getCurrentSymbol();
      if (!symbol) {
        el.textContent = "";
        return;
      }
      const samples = readStoredOrderbookPrecisionSamples(symbol);
      const recommendation = recommendOrderbookPrecision({
        samples,
        options: ORDERBOOK_PRECISION_CANDIDATE_OPTIONS
      });
      const current = readCurrentOrderbookPrecisionValue();
      const existingStatus = orderbookPrecisionState.symbol === symbol ? orderbookPrecisionState.status : null;
      const status = recommendation ? "ready" : existingStatus && existingStatus !== "ready" ? existingStatus : PANEL_COPY.status.precisionInsufficient;
      orderbookPrecisionState = {
        ...orderbookPrecisionState,
        symbol,
        samples,
        recommendation,
        current,
        status
      };
      const selectionBusy = Boolean(orderbookPrecisionSelectionTask || pendingNativePrecisionChoice);
      const controlsBusy = selectionBusy;
      const nativeOptions = orderbookPrecisionState.symbol === symbol ? orderbookPrecisionState.nativeOptions : [];
      const shortcutOptions = getOrderbookPrecisionShortcutOptions(
        nativeOptions,
        ORDERBOOK_PRECISION_SHORTCUT_LIMIT
      );
      if (!nativeOptions.length) queueOrderbookPrecisionOptionsLoad(symbol);
      const canRefresh = !controlsBusy;
      const emptyPrecisionLabel = ui(selectionBusy ? PANEL_COPY.state.loadingPrecisionOptions : orderbookPrecisionState.nativeOptionsStatus ? PANEL_COPY.status.precisionOptionsUnavailable : PANEL_COPY.state.waitingPrecisionOptions);
      const recommendationHtml = [
        '<div style="margin-top:10px;">',
        `<div style="display:grid;grid-template-columns:${OPTION_LABEL_COLUMN_WIDTH[activeUiLocale]}px repeat(4,minmax(0,1fr)) 32px;align-items:center;gap:4px;height:32px;overflow:hidden;">`,
        `<span title="${ui(PANEL_COPY.tooltip.pricePrecision)}" style="color:${MUTED_TEXT_COLOR};font-size:13px;white-space:nowrap;cursor:help;">${ui(PANEL_COPY.field.pricePrecision)}</span>`,
        ...renderOrderbookPrecisionShortcutSlots(shortcutOptions, current, recommendation, controlsBusy, emptyPrecisionLabel),
        renderOrderbookPrecisionRefreshButton(symbol, !canRefresh),
        "</div>",
        "</div>"
      ].join("");
      if (el.innerHTML !== recommendationHtml) {
        el.innerHTML = recommendationHtml;
      }
    }
    async function waitForStableOrderbookPrecisionOptions(symbol, timeoutMs = ORDERBOOK_PRECISION_READY_TIMEOUT_MS) {
      const deadline = Date.now() + Math.max(0, Number(timeoutMs) || 0);
      let lastPrecision = null;
      while (!document.hidden && isFuturesTradingPage() && isCurrentObservedSymbol(symbol)) {
        const remainingMs = Math.max(0, deadline - Date.now());
        const trigger = await waitForOrderbookPrecisionBootstrapReady(symbol, remainingMs);
        if (!trigger?.element) return { status: "订单簿尚未就绪" };
        const tickSize = trigger.element.closest(".orderbook-tickSize");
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
          if (trigger.element.isConnected && currentTrigger?.element === trigger.element && currentTrigger.value === startPrecision && options.length > 0 && values.includes(startPrecision)) snapshot = { precision: startPrecision, values };
        } finally {
          if (!optionsInitiallyVisible) {
            closed = await closeOrderbookPrecisionOptions(trigger.element, true);
          }
        }
        if (!closed) return { status: "无法关闭价格精度下拉" };
        const settledTrigger = findOrderbookPrecisionTrigger();
        if (snapshot && isCurrentObservedSymbol(symbol) && trigger.element.isConnected && tickSize?.isConnected && settledTrigger?.element === trigger.element && settledTrigger.element.closest(".orderbook-tickSize") === tickSize && settledTrigger.value === startPrecision) return snapshot;
        if (Date.now() >= deadline) break;
        await delay(ORDERBOOK_PRECISION_READY_POLL_MS);
      }
      if (!isCurrentObservedSymbol(symbol)) return null;
      return {
        status: lastPrecision ? `未找到当前价格精度 ${lastPrecision} 的选项` : "订单簿尚未就绪"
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
          nativeOptionsStatus: snapshot.status
        };
        scheduleRenderPanel();
        return false;
      }
      orderbookPrecisionState = {
        ...orderbookPrecisionState,
        symbol,
        current: snapshot.precision,
        nativeOptions: snapshot.values,
        nativeOptionsStatus: null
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
        if (current?.element !== trigger.element || restoring && precisionRestoreBlocked()) {
          context.restorePending = restoring;
          return false;
        }
        if (current.value !== startPrecision) return false;
        const values = readVisibleOrderbookPrecisionOptionValues(trigger.element);
        if (!values.includes(startPrecision)) {
          orderbookPrecisionState = { ...orderbookPrecisionState, status: "读取价格精度选项失败" };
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
          symbol: context.symbol,
          triggerElement: trigger.element,
          startPrecision,
          targetPrecision
        });
        if (currentPrecisionPreferenceContext() !== context) return false;
        if (!selected) {
          orderbookPrecisionState = { ...orderbookPrecisionState, status: `价格精度未切换到 ${targetPrecision}` };
          return false;
        }
        orderbookPrecisionState = { ...orderbookPrecisionState, current: targetPrecision, status: "ready" };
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
      if (!isCurrentObservedSymbol(symbol) || document.hidden || !force && orderbookPrecisionOptionsLoadAttemptedSymbol === symbol || orderbookPrecisionOptionsLoadRequestedSymbol === symbol || orderbookPrecisionSelectionTask || !findOrderbookPrecisionTrigger()?.element) return;
      orderbookPrecisionOptionsLoadRequestedSymbol = symbol;
      window.setTimeout(async () => {
        try {
          if (!isCurrentObservedSymbol(symbol) || document.hidden || orderbookPrecisionSelectionTask) return;
          orderbookPrecisionOptionsLoadAttemptedSymbol = symbol;
          orderbookPrecisionState = {
            ...orderbookPrecisionState,
            symbol,
            nativeOptionsStatus: "读取档位"
          };
          scheduleRenderPanel();
          await runOrderbookPrecisionSelectionTask(runLoadOrderbookPrecisionOptions);
        } catch (error) {
          err("读取原生订单簿缩放档位失败:", error);
          if (isCurrentObservedSymbol(symbol)) {
            orderbookPrecisionState = {
              ...orderbookPrecisionState,
              nativeOptionsStatus: "读取价格精度选项失败"
            };
            scheduleRenderPanel();
          }
        } finally {
          if (document.hidden && orderbookPrecisionOptionsLoadAttemptedSymbol === symbol) orderbookPrecisionOptionsLoadAttemptedSymbol = null;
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
          status: "未识别当前交易对"
        };
        scheduleRenderPanel();
        return;
      }
      const {
        samples: latestSamples,
        recommendation
      } = recommendOrderbookPrecisionWithExpandingWindow({
        prices: getLatestTradePrices(),
        options: ORDERBOOK_PRECISION_CANDIDATE_OPTIONS,
        initialLimit: ORDERBOOK_PRECISION_INITIAL_TRADE_LIMIT,
        expansionStep: ORDERBOOK_PRECISION_TRADE_EXPANSION_STEP,
        minSamples: ORDERBOOK_PRECISION_MIN_EFFECTIVE_MOVES
      });
      const samples = saveStoredOrderbookPrecisionSamples(symbol, latestSamples);
      orderbookPrecisionState = {
        ...orderbookPrecisionState,
        symbol,
        samples,
        recommendation,
        current: readCurrentOrderbookPrecisionValue(),
        status: recommendation ? "ready" : PANEL_COPY.status.precisionInsufficient
      };
      const currentPrecision = orderbookPrecisionState.current;
      if (!orderbookPrecisionState.nativeOptions.length) {
        queueOrderbookPrecisionOptionsLoad(symbol, true);
      }
      refreshOrderbookPrecisionRecommendation();
      showOrderbookPrecisionRefreshFeedback(symbol, recommendation ? "success" : "retry");
      scheduleRenderPanel();
      if (recommendation && recommendation !== currentPrecision) {
        void selectOrderbookPrecision(recommendation).catch((error) => {
          err("自动应用推荐价格精度失败:", error);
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
        lastMakerPrice
      });
    }
    function getLadderActionSpec2(actionType) {
      const spec = getLadderActionSpec(actionType);
      if (!spec) return null;
      const buttonGetters = {
        OPEN_LONG: findOpenLongButton,
        OPEN_SHORT: findOpenShortButton,
        CLOSE_LONG: findCloseLongButton,
        CLOSE_SHORT: findCloseShortButton
      };
      const statusLabels = {
        OPEN_LONG: PANEL_COPY.action.openLong,
        OPEN_SHORT: PANEL_COPY.action.openShort,
        CLOSE_LONG: PANEL_COPY.action.closeLong,
        CLOSE_SHORT: PANEL_COPY.action.closeShort
      };
      return {
        ...spec,
        statusLabel: statusLabels[actionType],
        buttonGetter: buttonGetters[actionType]
      };
    }
    function localizedActionStatus(label, zhCN, en) {
      return localizedText(
        `${formatLocalizedText(label, "zh-CN")}${zhCN}`,
        `${formatLocalizedText(label, "en")}${en}`
      );
    }
    function localizedContinuousAction(label) {
      return localizedText(
        `连续${formatLocalizedText(label, "zh-CN")}`,
        `Continuous ${formatLocalizedText(label, "en")}`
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
        const text = (tab.textContent || "").trim();
        const key = String(tab.getAttribute("data-tab-key") || "").toUpperCase();
        return key === BINANCE_POST_ONLY_ORDER_TYPE && includesBinancePageText(text, BINANCE_PAGE_TEXT.postOnly);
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
        () => getActiveTradeMode() === mode ? mode : null,
        TRADE_UI_STATE_TIMEOUT_MS
      );
      invalidateTradeButtonCache();
      scheduleRenderPanel();
      return activeMode === mode;
    }
    async function ensurePostOnlyOrderType() {
      if (isPostOnlyOrderTypeActive()) return true;
      const tab = findPostOnlyOrderTab();
      if (!tab) return selectOrderTypeMenuOption(ORDER_TYPE_MENU_OPTION.postOnly, BINANCE_POST_ONLY_ORDER_TYPE);
      const mutationRoot = getTradeMutationRoot();
      tab.click();
      const active = await waitForTradeFormMutationState(
        mutationRoot,
        () => isPostOnlyOrderTypeActive() ? true : null,
        TRADE_UI_STATE_TIMEOUT_MS
      );
      invalidateTradeButtonCache();
      return active === true;
    }
    function reportOrderTypeMenuBreak(reason, detail = null) {
      if (reportedOrderTypeMenuBreaks.has(reason)) return;
      reportedOrderTypeMenuBreaks.add(reason);
      reportDependencyBreak("order-type-menu")({ reason, detail });
    }
    function findOrderTypeTabList2() {
      const marketTab = findMarketOrderTab();
      return marketTab ? findOrderTypeTabList(marketTab) : null;
    }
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
      const menu = slot.isConnected ? findOrderTypeMenu(slot) : null;
      return menu && isVisibleElement(menu) ? menu : null;
    }
    async function selectOrderTypeMenuOption(testId, expectedKey) {
      const tabList = findOrderTypeTabList2();
      const slot = tabList ? findOrderTypeMenuSlot(tabList) : null;
      if (!slot) {
        reportOrderTypeMenuBreak("slot-not-found");
        return false;
      }
      if (!hoverOrderTypeMenuSlot(slot, true)) {
        reportOrderTypeMenuBreak("slot-not-found", "trigger");
        return false;
      }
      const deadline = Date.now() + ORDER_TYPE_MENU_TIMEOUT_MS;
      let menu = findOpenOrderTypeMenu(slot);
      while (!menu && Date.now() < deadline) {
        await delay(ORDER_TYPE_MENU_POLL_MS);
        menu = findOpenOrderTypeMenu(slot);
      }
      const option = menu ? findOrderTypeMenuOption(menu, testId) : null;
      if (!option) {
        if (slot.isConnected) hoverOrderTypeMenuSlot(slot, false);
        if (menu) reportOrderTypeMenuBreak("option-not-found", testId);
        return false;
      }
      const mutationRoot = getTradeMutationRoot();
      option.click();
      const active = await waitForTradeFormMutationState(
        mutationRoot,
        () => getCurrentOrderType() === expectedKey ? true : null,
        TRADE_UI_STATE_TIMEOUT_MS
      );
      if (slot.isConnected) hoverOrderTypeMenuSlot(slot, false);
      invalidateTradeButtonCache();
      return active === true;
    }
    function reportOrderTypeSwitch(selected, failureText) {
      if (!selected) setLadderStatus(failureText);
    }
    function syncOrderTypeTabLayout() {
      if (!orderTypeTabList?.isConnected) return !findMarketOrderTab();
      const button = syncOrderTypeTabs(orderTypeTabList, {
        conditionalLabel: ui(ORDER_TYPE_COPY.conditional),
        postOnlyLabel: ui(ORDER_TYPE_COPY.postOnly),
        onConditionalClick: () => {
          if (getCurrentOrderType() === "CONDITIONAL") return;
          void selectOrderTypeMenuOption(ORDER_TYPE_MENU_OPTION.conditional, "CONDITIONAL").then((selected) => reportOrderTypeSwitch(selected, ORDER_TYPE_COPY.conditionalFailed));
        }
      });
      return !!button;
    }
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
        const menu = findOrderTypeMenu(slot);
        if (menu && isVisibleElement(menu)) {
          markOrderTypeMenu(menu);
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
      const tabList = findOrderTypeTabList2();
      if (tabList !== orderTypeTabList) {
        orderTypeTabsObserver?.disconnect();
        orderTypeTabsObserver = null;
        orderTypeTabList = tabList;
        if (tabList) {
          tabList.addEventListener("click", handleOrderTypeSlotClick, true);
          tabList.addEventListener("mouseover", handleOrderTypeSlotHover);
          orderTypeTabsObserver = new MutationObserver(() => noteOrderTypeTabsRecognized(syncOrderTypeTabLayout()));
          orderTypeTabsObserver.observe(tabList, {
            subtree: true,
            childList: true,
            attributes: true,
            attributeFilter: ["aria-selected", "data-tab-key"]
          });
        }
      }
      const recognized = syncOrderTypeTabLayout();
      if (recheck && !recognized) reportOrderTypeMenuBreak("tabs-not-recognized");
      else noteOrderTypeTabsRecognized(recognized);
    }
    function readOpenableQtyForSide(side) {
      const { longQty, shortQty } = readOpenableQty();
      return { qty: side === "LONG" ? longQty : shortQty };
    }
    async function readOpenBaseQtyForLadder(spec, referencePrice) {
      const priceInput = findPriceInput();
      if (!priceInput || !referencePrice) return null;
      setInputValueReact(priceInput, referencePrice);
      const readQuantity = () => readOpenableQtyForSide(spec.side);
      const classifyUnavailableQuantity = (quantity) => ({
        ...quantity,
        confirmedZeroOpenBalance: isConfirmedZeroOpenBalance(quantity.qty)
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
        LADDER_OPEN_QTY_READY_TIMEOUT_MS
      );
      return ready || classifyUnavailableQuantity(readQuantity());
    }
    function readCloseBaseQtyForLadder(spec) {
      const symbol = getCurrentSymbol();
      if (!isCloseSnapshotReady(symbol)) return { qty: null };
      const raw = readCloseContext(symbol);
      const hasConfirmedContext = raw.knowsLong && raw.knowsShort;
      const qty = hasConfirmedContext ? spec.side === "LONG" ? raw.longQty : raw.shortQty : null;
      return { qty: qty != null ? normalizeDecimalString(String(qty)) : null };
    }
    function createClosePositionCompletedError() {
      const error = new Error("当前方向已无持仓");
      error.name = "ClosePositionCompletedError";
      return error;
    }
    function isClosePositionCompletedError(error) {
      return error?.name === "ClosePositionCompletedError";
    }
    async function throwIfClosePositionCompleted(context, abortSignal = null) {
      if (context?.spec?.mode !== "CLOSE") return;
      throwIfAborted(abortSignal);
      if (!isCurrentObservedSymbol(context.symbol)) {
        throw new Error("确认平仓结果时交易对已变化");
      }
      if (getActiveTradeMode() !== "CLOSE") {
        throw new Error("确认平仓结果时下单模式已变化");
      }
      if (!await waitForPromiseOrAbort(waitForBncHeaders(context.symbol), abortSignal)) {
        const error = createContinuousRecoverableLadderError(
          "position_state_not_ready",
          "确认平仓结果时币安请求头尚未就绪"
        );
        error.skipImmediateCloseRecheck = true;
        throw error;
      }
      let state;
      try {
        state = await waitForPromiseOrAbort(fetchCurrentSymbolPositionSideState(
          context.symbol,
          context.spec.side
        ), abortSignal);
      } catch (error) {
        throwIfAborted(abortSignal);
        if (error?.name === "PositionPayloadContractError" || [401, 403].includes(error?.httpStatus) || error?.httpStatus >= 400 && error.httpStatus < 500 && ![418, 429].includes(error.httpStatus)) {
          throw error;
        }
        const rateLimited = [418, 429].includes(error?.httpStatus);
        const recoveryError = createContinuousRecoverableLadderError(
          rateLimited ? "rate_limited" : "position_state_not_ready",
          rateLimited ? "仓位确认请求频率受限" : "仓位确认暂未完成"
        );
        if (rateLimited) {
          recoveryError.continuousRecoveryCooldownMs = resolveBinanceRateLimitCooldownMs(error.retryAfter);
        }
        recoveryError.skipImmediateCloseRecheck = true;
        throw recoveryError;
      }
      throwIfAborted(abortSignal);
      if (!isCurrentObservedSymbol(context.symbol)) {
        throw new Error("确认平仓结果时交易对已变化");
      }
      if (getActiveTradeMode() !== "CLOSE") {
        throw new Error("确认平仓结果时下单模式已变化");
      }
      if (state.status === "flat") throw createClosePositionCompletedError();
      updateLadderDefaultsFromPosition(context.symbol, state.status);
      return state;
    }
    async function buildLadderPlan(actionType, expectedContext = null, abortSignal = null) {
      const spec = getLadderActionSpec2(actionType);
      if (!spec) throw new Error("未知阶梯动作");
      const startSymbol = getCurrentSymbol();
      if (!startSymbol) throw new Error("未识别当前交易对");
      const clickedContext = expectedContext?.stage === "start";
      if (clickedContext && (!expectedContext.symbol || !expectedContext.precision)) {
        throw new Error("Ladder start context requires the clicked symbol and precision");
      }
      if (expectedContext?.symbol && startSymbol !== expectedContext.symbol) {
        throw new Error(clickedContext ? "开始前交易对已变化，已停止" : "重挂前交易对已变化，已停止");
      }
      if (expectedContext?.mode && spec.mode !== expectedContext.mode) {
        throw new Error("重挂前开仓/平仓模式已变化，已停止");
      }
      const modeLabel = spec.mode === "OPEN" ? "开仓" : "平仓";
      const modeReady = await activateTradeMode(spec.mode);
      if (getCurrentSymbol() !== startSymbol) {
        throw new Error(`切换至${modeLabel}时交易对已变化，已停止`);
      }
      if (!modeReady) {
        throw createContinuousRecoverableLadderError(
          "controls_not_ready",
          `未能切换至${modeLabel}`
        );
      }
      const startPrecision = readCurrentOrderbookPrecisionValue();
      if (!startPrecision) {
        throw createContinuousRecoverableLadderError(
          "market_data_not_ready",
          "未识别价格精度"
        );
      }
      if (expectedContext?.precision && startPrecision !== expectedContext.precision) {
        throw createContinuousRecoverableLadderError(
          "precision_changed",
          clickedContext ? "开始前价格精度已变化，已停止" : "重挂前价格精度已变化，已停止"
        );
      }
      const postOnlyReady = await ensurePostOnlyOrderType();
      if (!postOnlyReady) {
        throw createContinuousRecoverableLadderError(
          "controls_not_ready",
          "只做 Maker 未生效，请刷新页面后重试"
        );
      }
      const optionContext = readLadderOptionContext(spec, startSymbol, startPrecision);
      if (expectedContext?.optionContext && !areLadderOptionContextsEqual(optionContext, expectedContext.optionContext)) {
        throw createContinuousRecoverableLadderError("options_changed", "执行中比例、笔数或间距已变化");
      }
      const levels = optionContext.levels;
      const ladderStep = optionContext.ladderStep;
      const prices = getBufferedMakerPrices(spec.priceSide, levels, ladderStep);
      if (prices.length < levels) {
        throw createContinuousRecoverableLadderError(
          "market_data_not_ready",
          `订单簿${spec.priceSide === "BID" ? "买盘" : "卖盘"}不足 ${levels} 档，档幅 ${ladderStep}`
        );
      }
      const rules = await waitForPromiseOrAbort(ensureRules(startSymbol), abortSignal);
      if (getCurrentSymbol() !== startSymbol) {
        throw new Error("读取交易规则时交易对已变化，已停止");
      }
      if (readCurrentOrderbookPrecisionValue() !== startPrecision) {
        throw createContinuousRecoverableLadderError(
          "precision_changed",
          "读取交易规则时价格精度已变化，已停止"
        );
      }
      if (!rules) {
        const reason = getRulesUnavailableReason(startSymbol);
        throw createContinuousRecoverableLadderError(
          "market_data_not_ready",
          reason === "missing" ? "交易规则中无此合约" : reason === "invalid" ? "此合约交易规则无效" : "交易规则尚未就绪，请稍后重试"
        );
      }
      const ruleContext = getQtyRuleContext(startSymbol, spec.mode, prices[0]);
      if (ruleContext.status !== "ready" || !ruleContext.stepSize || !ruleContext.baseMinQty) {
        throw createContinuousRecoverableLadderError(
          "market_data_not_ready",
          "下单数量规则尚未就绪，请稍后重试"
        );
      }
      const minRequiredQtyByLevel = spec.mode === "OPEN" ? prices.map((price) => getQtyRuleContext(startSymbol, spec.mode, price).effectiveMinQty || ruleContext.baseMinQty) : prices.map(() => ruleContext.baseMinQty);
      let minRequiredQty = minRequiredQtyByLevel.filter(Boolean).reduce((maxQty, qty) => maxDecimalString(maxQty, qty), ruleContext.baseMinQty);
      const base = spec.mode === "OPEN" ? await readOpenBaseQtyForLadder(spec, prices[0]) : readCloseBaseQtyForLadder(spec);
      const quantityLabel = spec.mode === "OPEN" ? "可开数量" : "可平数量";
      if (getCurrentSymbol() !== startSymbol) {
        throw new Error(`读取${quantityLabel}时交易对已变化，已停止`);
      }
      if (getActiveTradeMode() !== spec.mode) {
        throw new Error(`读取${quantityLabel}时下单模式已变化，已停止`);
      }
      if (readCurrentOrderbookPrecisionValue() !== startPrecision) {
        throw createContinuousRecoverableLadderError(
          "precision_changed",
          `读取${quantityLabel}时价格精度已变化，已停止`
        );
      }
      if (!isPostOnlyOrderTypeActive()) {
        throw new Error(`读取${quantityLabel}时只做 Maker 已失效，请刷新页面后重试`);
      }
      if (!areLadderOptionContextsEqual(
        readLadderOptionContext(spec, startSymbol, startPrecision),
        optionContext
      )) {
        throw createContinuousRecoverableLadderError(
          "options_changed",
          "读取下单数量时比例、笔数或间距已变化"
        );
      }
      const baseQty = expectedContext?.closePositionQty !== void 0 ? capCloseLadderBaseQty(base.qty, expectedContext.closePositionQty) : normalizeDecimalString(base?.qty ?? "");
      let unavailableQuantityMessage = getUnavailableLadderQuantityMessage(
        spec.mode,
        baseQty,
        base?.confirmedZeroOpenBalance === true
      );
      if (unavailableQuantityMessage) {
        if (!baseQty) {
          throw createContinuousRecoverableLadderError(
            "market_data_not_ready",
            unavailableQuantityMessage
          );
        }
        if (spec.mode === "CLOSE") {
          await throwIfClosePositionCompleted({ spec, symbol: startSymbol }, abortSignal);
          const error = createContinuousRecoverableLadderError(
            "position_quantity_not_ready",
            "当前方向暂无可平数量"
          );
          error.skipImmediateCloseRecheck = true;
          throw error;
        }
        throw new Error(unavailableQuantityMessage);
      }
      let percent = optionContext.percent;
      if (percent == null) throw new Error("未知阶梯模式");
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
          stepSize: ruleContext.stepSize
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
            replacementTotalQty: spec.mode === "OPEN" ? multiplyDecimalByInt(minRequiredQty, levels) : null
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
        autoFitPercent,
        autoFitLevels,
        prices: orderPrices,
        orders: orderPrices.map((price, index) => ({ price, qty: allocation.quantities[index] }))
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
        replacementTotalQty
      } = options;
      const percentLabel = mode === "OPEN" ? "开仓比例" : "平仓比例";
      const actionLabel = mode === "OPEN" ? "开仓" : "平仓";
      const percentHint = minimumPercent ? `，需 >= ${minimumPercent}%` : "";
      const error = new Error(`数量低于最小下单量 ${minRequiredQty}${percentHint}`);
      error.localizedText = localizedText(
        error.message,
        `Quantity is below the minimum order quantity ${minRequiredQty}${minimumPercent ? `; requires at least ${minimumPercent}%` : ""}`
      );
      const minimumText = minimumPercent ? `至少需要${percentLabel} ${minimumPercent}% 才能保持当前档位。` : "";
      const maxText = maxAutoFitPercent ? `自动上限 ${maxAutoFitPercent}%。` : "";
      const levelsText = levels ? `当前档位 ${levels} 档。` : "";
      const replacementText = mode === "OPEN" ? "脚本只会尝试替换当前交易对的同向开仓基础单，不会自动全撤。" : "脚本不会自动撤单。";
      error.statusTitle = `当前${percentLabel} ${percent}%，目标数量小于最小下单量 ${minRequiredQty}，无法阶梯${actionLabel}；${levelsText}${minimumText}${maxText}已尝试自动提高比例和自动降档；${replacementText}`;
      error.localizedStatusTitle = localizedText(
        error.statusTitle,
        `Current ${mode === "OPEN" ? "open" : "close"} ratio is ${percent}%. The target quantity is below the minimum order quantity ${minRequiredQty}, so the ladder cannot ${mode === "OPEN" ? "open" : "close"}. ${levels ? `Current plan: ${levels} orders. ` : ""}${minimumPercent ? `At least ${minimumPercent}% is required to keep the current order count. ` : ""}${maxAutoFitPercent ? `Automatic limit: ${maxAutoFitPercent}%. ` : ""}The script tried increasing the ratio and reducing the order count. ${mode === "OPEN" ? "Only same-symbol, same-direction Basic open orders may be replaced; Cancel All is never automatic." : "Orders are not cancelled automatically."}`
      );
      if (mode === "CLOSE") {
        error.safeNoSubmit = true;
        error.continuousRecoveryKind = "position_quantity_not_ready";
      }
      if (mode === "OPEN" && spec && symbol && precision && replacementTotalQty && isPositiveDecimalString(replacementTotalQty)) {
        error.openOrdersReplacementPlan = {
          spec,
          symbol,
          precision,
          optionContext,
          totalQty: replacementTotalQty,
          belowMinimumQty: true
        };
      }
      return error;
    }
    function assertLadderMakerPrice(plan, price) {
      const oppositeSide = plan.spec.orderSide === "BUY" ? "ASK" : "BID";
      const oppositePrice = getBestOrderbookPrice(oppositeSide);
      if (!oppositePrice) {
        throw createContinuousRecoverableLadderError(
          "market_data_not_ready",
          "盘口已刷新，未读取到对手盘价格"
        );
      }
      const cmp = compareDecimalStrings(price, oppositePrice);
      if (cmp == null) throw new Error("盘口价格校验失败");
      if (plan.spec.orderSide === "BUY" && cmp >= 0) {
        throw createLadderMakerPriceConflictError(`盘口已移动，买单 ${price} 可能吃单，对手卖一 ${oppositePrice}`);
      }
      if (plan.spec.orderSide === "SELL" && cmp <= 0) {
        throw createLadderMakerPriceConflictError(`盘口已移动，卖单 ${price} 可能吃单，对手买一 ${oppositePrice}`);
      }
    }
    function createLadderMakerPriceConflictError(message) {
      const error = new Error(message);
      error.ladderFailureKind = "maker_price_conflict";
      error.safeNoSubmit = true;
      return error;
    }
    function isRetryableLadderMakerPriceFailure(plan, error) {
      if (plan?.spec?.mode !== "OPEN" && plan?.spec?.mode !== "CLOSE") return false;
      if (error?.ladderFailureKind === "maker_price_conflict") return error.safeNoSubmit === true;
      return isBinancePostOnlyMakerRejectCode(error?.binanceCode) && error.safeNoSubmit === true;
    }
    function isRecoverableMaxOpenOrdersFailure(plan, error, allowRecovery) {
      return allowRecovery === true && plan?.spec?.mode === "CLOSE" && error?.ladderFailureKind === "max_open_orders" && isBinanceMaxOpenOrdersErrorCode(error.binanceCode) && error.safeNoSubmit === true;
    }
    function createLadderSubmitApiError(apiErrorCode) {
      const error = new Error(`Maker 挂单被拒绝（错误码 ${apiErrorCode}）`);
      error.binanceCode = apiErrorCode;
      error.safeNoSubmit = true;
      return error;
    }
    function createLadderMaxOpenOrdersError(apiError) {
      if (apiError.success !== false) throw new Error("最大挂单限制响应缺少 success=false");
      const error = new Error(`${apiError.message || "达到最大下单限制"}（错误码 ${apiError.code}）`);
      error.binanceCode = apiError.code;
      error.ladderFailureKind = "max_open_orders";
      error.safeNoSubmit = true;
      return error;
    }
    function createLadderExchangeRejectionError(apiError) {
      const parts2 = [localizedText("交易所拒单", "Order rejected by the exchange")];
      if (apiError.message) parts2.push(apiError.message);
      parts2.push(localizedText(`错误码 ${apiError.code}`, `Error code ${apiError.code}`));
      const message = combineLocalizedText(parts2, " · ");
      const error = new Error(formatLocalizedText(message, "zh-CN"));
      error.localizedText = message;
      return error;
    }
    function createLadderReduceOnlyConflictError(apiError) {
      const parts2 = [localizedText("只减仓订单被拒绝", "Reduce-only order rejected")];
      if (typeof apiError.message === "string" && apiError.message.length > 0) parts2.push(apiError.message);
      parts2.push(localizedText(`错误码 ${apiError.code}`, `Error code ${apiError.code}`));
      const message = combineLocalizedText(parts2, " · ");
      const error = new Error(formatLocalizedText(message, "zh-CN"));
      error.localizedText = message;
      error.binanceCode = apiError.code;
      error.ladderFailureKind = "reduce_only_conflict";
      error.safeNoSubmit = true;
      return error;
    }
    function formatLadderRepriceDiagnostics(repriceAttempts, lastRepriceApiErrorCode) {
      if (repriceAttempts <= 0) return "";
      const zhCode = lastRepriceApiErrorCode == null ? "" : `，错误码 ${lastRepriceApiErrorCode}`;
      const enCode = lastRepriceApiErrorCode == null ? "" : `, error code ${lastRepriceApiErrorCode}`;
      return localizedText(
        `（刷新盘口 ${repriceAttempts} 次${zhCode}）`,
        ` (Order book refreshed ${repriceAttempts} times${enCode})`
      );
    }
    function refreshRemainingLadderOrders(plan, completedCount, lastMakerPrice) {
      assertLadderExecutionContext(plan);
      const remainingCount = plan.orders.length - completedCount;
      if (remainingCount <= 0) throw new Error("没有待重定价的阶梯订单");
      const prices = getBufferedMakerPrices(plan.spec.priceSide, remainingCount, plan.ladderStep, lastMakerPrice);
      if (prices.length !== remainingCount) {
        throw createContinuousRecoverableLadderError(
          "market_data_not_ready",
          `刷新后订单簿${plan.spec.priceSide === "BID" ? "买盘" : "卖盘"}不足 ${remainingCount} 档`
        );
      }
      const repricedOrders = repriceRemainingLadderOrders({
        orders: plan.orders,
        completedCount,
        prices
      });
      if (plan.spec.mode === "OPEN") {
        for (let index = completedCount; index < repricedOrders.length; index += 1) {
          const order = repricedOrders[index];
          const ruleContext = getQtyRuleContext(plan.symbol, "OPEN", order.price);
          if (ruleContext.status !== "ready" || !ruleContext.effectiveMinQty) {
            throw createContinuousRecoverableLadderError(
              "market_data_not_ready",
              "刷新盘口后最小下单量未就绪"
            );
          }
          const comparison = compareDecimalStrings(order.qty, ruleContext.effectiveMinQty);
          if (comparison == null) throw new Error("刷新盘口后数量校验失败，已停止");
          if (comparison < 0) {
            throw new Error(`刷新盘口后第 ${index + 1} 档数量 ${order.qty} 低于最小下单量 ${ruleContext.effectiveMinQty}，已停止`);
          }
        }
      }
      plan.orders = repricedOrders;
      return remainingCount;
    }
    function assertLadderBaseExecutionContext(plan) {
      if (!isCurrentObservedSymbol(plan.symbol)) throw new Error("执行中交易对已变化，已停止");
      if (getActiveTradeMode() !== plan.spec.mode) throw new Error("执行中下单模式已变化，已停止");
      if (readCurrentOrderbookPrecisionValue() !== plan.precision) {
        throw createContinuousRecoverableLadderError(
          "precision_changed",
          "执行中价格精度已变化，已停止"
        );
      }
      if (hasLadderOptionContextChanged(plan)) {
        throw createContinuousRecoverableLadderError(
          "options_changed",
          "执行中比例、笔数或间距已变化"
        );
      }
    }
    function assertLadderExecutionContext(plan) {
      assertLadderBaseExecutionContext(plan);
      if (!isPostOnlyOrderTypeActive()) throw new Error("执行中只做 Maker 已失效，请刷新页面后重试");
    }
    function assertSubmittedPriceMatchesExpectedPrice(expectedPrice, submittedPrice, expectedLabel = "点击价") {
      const expected = normalizeDecimalString(expectedPrice);
      const submitted = normalizeDecimalString(submittedPrice);
      const cmp = compareDecimalStrings(expected, submitted);
      if (cmp !== 0) {
        throw createContinuousRecoverableLadderError(
          "input_unstable",
          `价格框未同步，${expectedLabel} ${expected || expectedPrice}，当前提交价 ${submitted || submittedPrice || "-"}`
        );
      }
    }
    function assertSubmittedQtyMatchesExpectedQty(expectedQty, submittedQty, expectedLabel = "目标量") {
      const expected = normalizeDecimalString(expectedQty);
      const submitted = normalizeDecimalString(submittedQty);
      const cmp = compareDecimalStrings(expected, submitted);
      if (cmp !== 0) {
        throw createContinuousRecoverableLadderError(
          "input_unstable",
          `数量框未同步，${expectedLabel} ${expected || expectedQty}，当前提交量 ${submitted || submittedQty || "-"}`
        );
      }
    }
    async function syncTradeInputs(expectedPrice, expectedQty, options = null) {
      const includePrice = options?.includePrice !== false;
      const priceField = options?.priceField ?? "limit";
      const priceLabel = options?.priceLabel || "点击价";
      const qtyLabel = options?.qtyLabel || "目标量";
      const settleControlledForm = options?.settleControlledForm === true;
      const syncTimeoutMs = settleControlledForm ? LADDER_INPUT_SETTLE_TIMEOUT_MS : TRADE_INPUT_SYNC_TIMEOUT_MS;
      const stableDurationMs = settleControlledForm ? LADDER_INPUT_SETTLE_STABLE_MS : 0;
      const maxWriteAttempts = settleControlledForm ? LADDER_INPUT_SETTLE_MAX_WRITES : 2;
      const previousSubmittedInputs = settleControlledForm ? options?.previousSubmittedInputs || null : null;
      const isRecoveryWriteAllowed = settleControlledForm ? ({
        field,
        preWriteValue,
        rollbackValue,
        submittedValue
      }) => {
        if (field !== "qty" && field !== "price") {
          throw new Error("未知交易输入字段");
        }
        return isScriptOwnedTradeInputRecoveryState({
          preWriteValue,
          rollbackValue,
          submittedValue,
          previousSubmittedValue: field === "qty" ? previousSubmittedInputs?.submittedQty : previousSubmittedInputs?.submittedPrice,
          compareValues: compareDecimalStrings
        });
      } : ({ rollbackValue, submittedValue }) => rollbackValue === submittedValue;
      const writeTradeInputValue = settleControlledForm ? createBoundedInputWriter({
        writeValue: setInputValueReact,
        maxWriteAttempts
      }) : setInputValueReact;
      const inputs = findTradeInputs({ requirePrice: includePrice, priceField });
      if (!inputs || !includePrice && inputs.priceInput) {
        throw createContinuousRecoverableLadderError(
          "controls_not_ready",
          "未能确定唯一的当前交易表单输入框"
        );
      }
      const observationRoot = inputs.root;
      const resolveTradeInputs = createTradeInputResolver(document, {
        initialRoot: observationRoot,
        panelId: PANEL_ID,
        isVisibleElement
      });
      const resolveSynchronizedTradeInputs = includePrice ? () => resolveTradeInputs({ priceField }) : () => {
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
        requiredStableMatchFrames: settleControlledForm ? TRADE_INPUT_SYNC_STABLE_FRAMES : 1,
        requiredStableMatchMs: stableDurationMs,
        maxWriteAttempts,
        recoverProvisionalMatchRollback: settleControlledForm,
        isRecoveryWriteAllowed,
        readNowMs: () => performance.now()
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
          supplementalTimeoutMs: LADDER_INPUT_SETTLE_TIMEOUT_MS
        } : null
      );
      if (synchronized) return synchronized;
      const currentInputs = findTradeInputs({ requirePrice: includePrice, priceField });
      if (includePrice) {
        assertSubmittedPriceMatchesExpectedPrice(
          expectedPrice,
          currentInputs?.priceInput.value || "",
          priceLabel
        );
      }
      assertSubmittedQtyMatchesExpectedQty(expectedQty, currentInputs?.qtyInput.value || "", qtyLabel);
      throw createContinuousRecoverableLadderError(
        "input_unstable",
        "价格框或数量框未稳定"
      );
    }
    function isSubmitButtonBusy(button) {
      if (!button) return false;
      const text = (button.textContent || "").toLowerCase();
      const cls = String(button.className || "").toLowerCase();
      return button.disabled || button.getAttribute("aria-disabled") === "true" || button.getAttribute("aria-busy") === "true" || button.getAttribute("data-loading") === "true" || includesBinancePageText(text, BINANCE_PAGE_TEXT.submitBusy) || cls.includes("loading") || !!button.querySelector('[class*="loading"], [class*="spinner"], [aria-busy="true"]');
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
        abortSignal
      );
      if (button) return button;
      const currentButton = plan.spec.buttonGetter();
      if (!currentButton || !currentButton.isConnected || !isVisibleElement(currentButton)) {
        throw createContinuousRecoverableLadderError(
          "controls_not_ready",
          `下单按钮 ${TRADE_ACTION_BUTTON_READY_TIMEOUT_SECONDS} 秒内未渲染完成`
        );
      }
      if (isSubmitButtonBusy(currentButton)) {
        throw createContinuousRecoverableLadderError(
          "controls_not_ready",
          `下单按钮 ${TRADE_ACTION_BUTTON_READY_TIMEOUT_SECONDS} 秒内未恢复可点击`
        );
      }
      throw createContinuousRecoverableLadderError(
        "controls_not_ready",
        `下单按钮 ${TRADE_ACTION_BUTTON_READY_TIMEOUT_SECONDS} 秒内未达到可点击状态`
      );
    }
    function readVisibleOrderFeedbackEntries2() {
      return readVisibleOrderFeedbackEntries(document, { isVisibleElement });
    }
    function takeOrderFeedbackSnapshot() {
      const entries = readVisibleOrderFeedbackEntries2();
      return {
        elements: new Set(entries.map(({ el }) => el)),
        textByElement: new Map(entries.map(({ el, text }) => [el, text])),
        htmlByElement: new Map(entries.map(({ el }) => [el, el.innerHTML]))
      };
    }
    function readNewVisibleOrderFeedbackText(previousSnapshot) {
      const snapshot = previousSnapshot || { elements: /* @__PURE__ */ new Set(), textByElement: /* @__PURE__ */ new Map(), htmlByElement: /* @__PURE__ */ new Map() };
      for (const { el, text } of readVisibleOrderFeedbackEntries2()) {
        if (!snapshot.elements.has(el)) return text;
        if (snapshot.textByElement.get(el) !== text) return text;
        if (snapshot.htmlByElement.get(el) !== el.innerHTML) return text;
      }
      return "";
    }
    function waitForOrderSubmitStartOrFailureFeedback(submitCaptureId, previousFeedbackSnapshot, timeoutMs) {
      const capture = activeLadderSubmitCapture?.captureId === submitCaptureId ? activeLadderSubmitCapture : null;
      if (!capture) throw new Error("下单结果跟踪状态异常，已停止");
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
            isNewFeedback: true
          });
          return acknowledgement.status === "failure" ? { status: "failure", message: acknowledgement.message } : null;
        };
        const observeFailure = () => {
          if (seenFailure) return;
          seenFailure = readFailure();
          if (seenFailure) failureTimer = window.setTimeout(() => finish(seenFailure), LADDER_SUBMIT_FAILURE_FEEDBACK_GRACE_MS);
        };
        const observer = new MutationObserver(observeFailure);
        const timer = window.setTimeout(() => finish(seenFailure ?? { status: "timeout" }), timeoutMs);
        observer.observe(document.body, {
          subtree: true,
          childList: true,
          characterData: true
        });
        capture.requestStarted.then(() => finish({ status: "request_started" }));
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
            isNewFeedback: true
          });
          return acknowledgement.status === "failure" ? { status: "failure", message: acknowledgement.message } : null;
        };
        const observer = new MutationObserver(() => {
          const failure2 = readFailure();
          if (failure2) finish(failure2);
        });
        const timer = window.setTimeout(() => finish({ status: "timeout" }), timeoutMs);
        observer.observe(document.body, {
          subtree: true,
          childList: true,
          characterData: true
        });
        const failure = readFailure();
        if (failure) finish(failure);
      });
    }
    async function waitForOrderSubmitAcknowledgement(button, label, previousFeedbackSnapshot, submitCaptureId, mode, abortSignal = null) {
      const sawBusy = isSubmitButtonBusy(button);
      const activity = await waitForPromiseOrAbort(
        waitForOrderSubmitStartOrFailureFeedback(
          submitCaptureId,
          previousFeedbackSnapshot,
          LADDER_SUBMIT_START_TIMEOUT_MS
        ),
        abortSignal
      );
      const responseObservation = activity.status === "request_started" ? await waitForLadderSubmitResponseObservations(
        submitCaptureId,
        LADDER_SUBMIT_RESPONSE_TIMEOUT_MS,
        abortSignal
      ) : { settled: false, apiErrors: [], diagnostics: [] };
      const capturedApiErrors = responseObservation.apiErrors;
      const capturedApiSuccesses = readLadderSubmitApiSuccesses(submitCaptureId);
      const reduceOnlyRejection = readConfirmedReduceOnlyRejection(
        mode,
        responseObservation,
        capturedApiSuccesses
      );
      if (reduceOnlyRejection) throw createLadderReduceOnlyConflictError(reduceOnlyRejection);
      if (mode === "CLOSE" && capturedApiErrors.some(({ code }) => code === 90802022)) {
        const error = new Error("只减仓拒单响应不完整或存在冲突，订单结果未确认（错误码 90802022）");
        error.localizedText = localizedText(
          error.message,
          "Incomplete or conflicting reduce-only response; order outcome unconfirmed (90802022)"
        );
        throw error;
      }
      if (capturedApiErrors.length === 1 && isBinancePostOnlyMakerRejectCode(capturedApiErrors[0].code)) {
        throw createLadderSubmitApiError(capturedApiErrors[0].code);
      }
      if (capturedApiErrors.length === 1 && isBinanceMaxOpenOrdersErrorCode(capturedApiErrors[0].code)) {
        throw createLadderMaxOpenOrdersError(capturedApiErrors[0]);
      }
      const responseRecovery = resolveBinanceSubmitResponseRecovery(
        responseObservation.diagnostics,
        capturedApiErrors
      );
      if (responseRecovery) {
        const responseDiagnostic2 = responseObservation.diagnostics.length === 0 ? "" : responseObservation.diagnostics.map(formatBinancePlaceOrderResponseDiagnostic).join(" | ");
        const reason = responseRecovery.kind === "rate_limited" ? localizedText(
          `下单请求频率受限${responseDiagnostic2 ? `：${responseDiagnostic2}` : ""}`,
          `Order request rate limited${responseDiagnostic2 ? `: ${responseDiagnostic2}` : ""}`
        ) : localizedText(
          `Binance 服务异常，订单结果未确认${responseDiagnostic2 ? `：${responseDiagnostic2}` : ""}`,
          `Binance service error; order outcome unconfirmed${responseDiagnostic2 ? `: ${responseDiagnostic2}` : ""}`
        );
        throw createContinuousRoundRecoveryError(
          responseRecovery.kind,
          reason,
          responseRecovery.cooldownMs
        );
      }
      let failureActivity = activity.status === "failure" ? activity : null;
      if (!failureActivity && capturedApiErrors.length > 0) {
        failureActivity = await waitForOrderFailureFeedback(
          previousFeedbackSnapshot,
          LADDER_SUBMIT_START_TIMEOUT_MS
        );
        if (failureActivity.status !== "failure") failureActivity = null;
      }
      if (failureActivity && capturedApiErrors.length === 0 && mode === "CLOSE" && isPostOnlyMakerRejectionFeedback(failureActivity.message)) {
        throw createLadderMakerPriceConflictError(failureActivity.message);
      }
      if (failureActivity) {
        const capturedCodes = [...new Set(capturedApiErrors.map(({ code }) => code))];
        const diagnostic = capturedCodes.length === 0 ? "未捕获错误码" : `错误码 ${capturedCodes.join(", ")}`;
        throw new Error(`${failureActivity.message}（${diagnostic}）`);
      }
      const rejection = readConfirmedOrderRejection(responseObservation, capturedApiSuccesses);
      if (rejection) throw createLadderExchangeRejectionError(rejection);
      if (capturedApiSuccesses.length === 1) return;
      const responseDiagnostic = responseObservation.diagnostics.length === 0 ? "" : responseObservation.diagnostics.map(formatBinancePlaceOrderResponseDiagnostic).join(" | ");
      const settleHint = responseObservation.settled ? `下单请求已返回，但结果未识别${responseDiagnostic ? `：${responseDiagnostic}` : ""}` : sawBusy ? "下单按钮已恢复，但下单请求仍未返回" : "下单请求仍未返回";
      const englishSettleHint = responseObservation.settled ? `the request returned but its result was not recognized${responseDiagnostic ? `: ${responseDiagnostic}` : ""}` : sawBusy ? "the submit button recovered but the request has not returned" : "the request has not returned";
      throw createContinuousUnconfirmedSubmitError(localizedText(
        `未确认${label}成功（${settleHint}）；请在当前委托和历史成交中核对`,
        `Order submission was not confirmed (${englishSettleHint}); check Open Orders and Trade History`
      ));
    }
    const TAKER_OUTCOME_EVIDENCE_TIMEOUT_MS = 5e3;
    const TAKER_ORDER_EVIDENCE_LIMIT = 200;
    const MARKET_ORDER_TYPE = "MARKET";
    const takerOrderEvidence = /* @__PURE__ */ new Map();
    function registerTakerOrderEvidence(clientOrderId) {
      takerOrderEvidence.set(clientOrderId, { seen: false, waiters: /* @__PURE__ */ new Set(), frames: [] });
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
      console.error(PREFIX, `[TAKER] ${event}`, detail);
    }
    function readTakerSamplePrice(entry) {
      if (document.hidden || !isCurrentObservedSymbol(entry.symbol)) return null;
      return normalizeDecimalString(getBestOrderbookPrice(entry.side === "SELL" ? "BID" : "ASK"));
    }
    function scheduleTakerSamples(stats, entry) {
      for (const horizon of TAKER_SAMPLE_HORIZONS_SECONDS) {
        setTimeout(() => {
          const price = readTakerSamplePrice(entry);
          recordTakerSample(stats, entry.clientOrderId, horizon, price);
          logTaker(`after ${horizon}s`, {
            symbol: entry.symbol,
            side: entry.side,
            fillPrice: entry.fillPrice,
            price,
            result: entry.samples[horizon].state
          });
          scheduleRenderPanel();
        }, horizon * 1e3);
      }
    }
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
      logTaker("filled", { symbol: filled.symbol, side: filled.side, positionSide: filled.positionSide, fillPrice: filled.fillPrice });
      scheduleTakerSamples(stats, filled);
      scheduleRenderPanel();
    }
    function findMarketOrderTab() {
      return findVisibleTradeScopeElement('[role="tab"]', (tab) => String(tab.getAttribute("data-tab-key") || "").toUpperCase() === MARKET_ORDER_TYPE && includesBinancePageText((tab.textContent || "").trim(), BINANCE_PAGE_TEXT.marketOrder));
    }
    function isMarketOrderTypeActive() {
      const tab = findVisibleTradeScopeElement(
        '[role="tab"][aria-selected="true"][data-tab-key]',
        (candidate) => !isTradeModeTab2(candidate) && String(candidate.getAttribute("data-tab-key") || "").toUpperCase() === MARKET_ORDER_TYPE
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
        () => isMarketOrderTypeActive() ? true : null,
        TRADE_UI_STATE_TIMEOUT_MS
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
      body: ["请求内容无法读取", "unreadable request body"],
      type: ["订单类型", "order type"],
      symbol: ["交易对", "symbol"],
      side: ["买卖方向", "side"],
      positionSide: ["持仓方向", "position side"],
      quantity: ["数量", "quantity"],
      clientOrderId: ["客户端订单号", "client order ID"],
      endpoint: ["下单接口", "order endpoint"],
      unexpectedField: ["多余字段", "unexpected field"],
      algoType: ["条件单类型", "algo type"],
      triggerPrice: ["触发价格", "trigger price"],
      workingType: ["触发价类型", "trigger price type"],
      priceProtect: ["价格保护", "price protection"],
      timeInForce: ["有效方式", "time in force"],
      clientAlgoId: ["条件单客户端编号", "client algo ID"]
    });
    function throwIfOrderRequestBlocked(capture, cause) {
      if (!capture?.blockedReason) return;
      const [zhField, enField] = ORDER_REQUEST_FIELD_COPY[capture.blockedReason];
      throw createTerminalLadderError(
        `下单请求与计划不一致（${zhField}），已拦截并停止`,
        `The order request did not match the plan (${enField}); blocked and stopped`,
        cause
      );
    }
    const MARKET_QTY_REJECTION_COPY = Object.freeze({
      rules_missing: ["市价单数量规则未就绪", "market quantity rules are not ready"],
      below_min: ["数量低于市价单最小数量", "quantity is below the market minimum"],
      off_step: ["数量不符合市价单步长", "quantity does not match the market step"],
      above_max: ["数量超过市价单最大数量", "quantity exceeds the market maximum"],
      account_stream: ["未连接到账户订单更新", "account order updates are not connected"],
      notional_unavailable: ["无法按市价核对最小下单金额", "the market minimum notional could not be checked"],
      mark_price_unavailable: ["页面标记价格读取失败", "the page mark price could not be read"],
      min_notional_rejected: ["交易所拒绝：名义价值不足", "the exchange rejected it below the minimum notional"]
    });
    const BINANCE_MIN_NOTIONAL_ERROR_CODE = 90804164;
    const reportTakerMarkPriceBreak = reportDependencyBreak("taker-mark-price");
    let takerMarkPriceBreakReported = false;
    const MARK_PRICE_CONTAINER_MAX_DEPTH = 5;
    const MARK_PRICE_BOOK_BAND_PERCENT = 5;
    function readPageMarkPrice() {
      const names = BINANCE_PAGE_TEXT.markPrice;
      const values = [];
      let labels = 0;
      for (const element of document.body.querySelectorAll("*")) {
        if (element.children.length !== 0) continue;
        const name = element.textContent.trim();
        if (!names.includes(name) || element.closest(`#${PANEL_ID}`) || !isVisibleElement(element)) continue;
        labels += 1;
        for (let node = element, depth = 0; node && depth <= MARK_PRICE_CONTAINER_MAX_DEPTH; node = node.parentElement, depth += 1) {
          const match = /^(.+?)\s*(\S+)$/.exec((node.innerText || "").trim());
          if (match && match[1].trim() === name) {
            values.push(match[2]);
            break;
          }
        }
      }
      if (values.length !== 1) return { missing: "structure", labels, candidates: values.length };
      const price = normalizeDecimalString(values[0]);
      return price && compareDecimalStrings(price, "0") === 1 ? { price } : { missing: "value" };
    }
    function reportTakerMarkPriceOnce(detail) {
      if (takerMarkPriceBreakReported) return;
      takerMarkPriceBreakReported = true;
      reportTakerMarkPriceBreak({ reason: "ticker-label", detail });
    }
    function readMarketValuationPrices() {
      const mark = readPageMarkPrice();
      if (mark.missing) {
        if (mark.missing === "structure") {
          reportTakerMarkPriceOnce(`${mark.labels} visible ${BINANCE_PAGE_TEXT.markPrice.join("/")} labels with ${mark.candidates} value containers; expected exactly 1`);
        }
        return { skipReason: "mark_price_unavailable" };
      }
      const markPrice = mark.price;
      const bid = normalizeDecimalString(getBestOrderbookPrice("BID"));
      const ask = normalizeDecimalString(getBestOrderbookPrice("ASK"));
      if (bid && ask && !isMarkPriceNearBook(markPrice, bid, ask, MARK_PRICE_BOOK_BAND_PERCENT)) {
        reportTakerMarkPriceOnce(`mark ${markPrice} is outside ${bid} −${MARK_PRICE_BOOK_BAND_PERCENT}% … ${ask} +${MARK_PRICE_BOOK_BAND_PERCENT}%`);
        return { skipReason: "mark_price_unavailable" };
      }
      if (!bid || !ask) return { skipReason: "notional_unavailable" };
      return { prices: [bid, ask, markPrice], markPrice };
    }
    function resolveTakerQuantity(plan, order) {
      if (plan.spec.mode !== "OPEN") return { qty: order.qty };
      const valuation = readMarketValuationPrices();
      if (valuation.skipReason) return { skipReason: valuation.skipReason };
      const { markPrice } = valuation;
      const price = valuation.prices.reduce((lowest, value) => compareDecimalStrings(value, lowest) < 0 ? value : lowest);
      const rules = getCachedRules(plan.symbol);
      const qty = raiseQtyToMarketNotional({
        qty: order.qty,
        minNotional: rules?.minNotional,
        price,
        stepSize: rules?.marketStepSize
      });
      if (!qty) return { skipReason: "notional_unavailable" };
      if (compareDecimalStrings(qty, order.qty) !== 0) {
        logTaker("raised to the minimum notional", {
          symbol: plan.symbol,
          plannedQty: order.qty,
          qty,
          price,
          markPrice,
          minNotional: rules.minNotional
        });
      }
      return { qty };
    }
    function formatTakerSkipNote(reason) {
      if (!reason) return "";
      const [zhReason, enReason] = MARKET_QTY_REJECTION_COPY[reason];
      return localizedText(` · 本轮吃单改为挂单：${zhReason}`, ` · Taker orders placed as Post Only: ${enReason}`);
    }
    async function executeLadderTakerOrder(plan, order, orderIndex, setExecutionStatus, abortSignal, takerBudget) {
      const rules = getCachedRules(plan.symbol);
      if (!rules?.marketMinQty || !rules.marketStepSize || !rules.marketMaxQty) return { status: "skipped", reason: "rules_missing" };
      const takerQuantity = resolveTakerQuantity(plan, order);
      if (takerQuantity.skipReason) return { status: "skipped", reason: takerQuantity.skipReason };
      const takerQty = takerQuantity.qty;
      const qtyCheck = validateMarketOrderQty(takerQty, {
        minQty: rules?.marketMinQty,
        stepSize: rules?.marketStepSize,
        maxQty: rules?.marketMaxQty
      });
      if (!qtyCheck.ok) return { status: "skipped", reason: qtyCheck.reason };
      if (!hasCancellationAccountStream?.()) return { status: "skipped", reason: "account_stream" };
      takerBudget.remaining -= 1;
      let clicked = false;
      let failure = null;
      try {
        assertLadderBaseExecutionContext(plan);
        if (!await activateMarketOrderType()) {
          throw createTerminalLadderError("未能切换到市价单，已停止吃单", "Could not switch to a market order; taker stopped");
        }
        throwIfAborted(abortSignal);
        assertLadderBaseExecutionContext(plan);
        await waitForReadyLadderSubmitButton(plan, abortSignal);
        await syncTradeInputs(null, takerQty, {
          includePrice: false,
          qtyLabel: "吃单量",
          settleControlledForm: true,
          abortSignal
        });
        throwIfAborted(abortSignal);
        const button = await waitForReadyLadderSubmitButton(plan, abortSignal);
        throwIfAborted(abortSignal);
        assertLadderBaseExecutionContext(plan);
        if (!isMarketOrderTypeActive()) {
          throw createTerminalLadderError("吃单前市价单已失效，已停止", "The market order form changed before the taker order; stopped");
        }
        assertSubmittedQtyMatchesExpectedQty(takerQty, findTradeInputs({ requirePrice: false })?.qtyInput.value || "", "吃单量");
        if (CFG.SAFE_MODE) return { status: "placed" };
        const previousFeedback = takeOrderFeedbackSnapshot();
        const dialogsBeforeClick = new Set(getVisibleDialogs());
        const submitCaptureId = beginLadderSubmitResponseCapture({
          kind: "taker",
          symbol: plan.symbol,
          side: plan.spec.orderSide,
          positionSide: plan.spec.side,
          quantity: takerQty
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
              ` taker ${orderIndex + 1}/${plan.orders.length} confirming`
            ),
            localizedText(`第 ${orderIndex + 1} 笔吃单确认中`, `Taker ${orderIndex + 1} confirming`)
          );
          waitForTradeUiMutation({ timeoutMs: 500 });
          try {
            await waitForOrderSubmitAcknowledgement(
              button,
              plan.spec.label,
              previousFeedback,
              submitCaptureId,
              plan.spec.mode,
              abortSignal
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
            positionSide: plan.spec.side
          });
          for (const frame of takerOrderEvidence.get(submitCapture.clientOrderId)?.frames ?? []) observeTakerStatsFrame(frame);
          scheduleRenderPanel();
        };
        if (submitCapture.clientOrderId === null && getVisibleDialogs().some((dialog) => !dialogsBeforeClick.has(dialog))) {
          throw createTerminalLadderError(
            "吃单后出现确认弹窗，未自动确认，已停止",
            "A confirmation dialog appeared after the taker order; it was not confirmed and the task stopped",
            acknowledgementError
          );
        }
        if (acknowledgementError) {
          const stopped = isLadderStoppedError(acknowledgementError) || abortSignal?.aborted === true;
          if (submitCapture.clientOrderId === null) {
            takerBudget.remaining += 1;
            throw acknowledgementError;
          }
          if (stopped) {
            logTaker("stopped after the request was sent", { symbol: plan.symbol, clientOrderId: submitCapture.clientOrderId });
            recordPlacedTaker();
            return { status: "placed" };
          }
          if (isConfirmedTakerRejection(submitCapture)) {
            takerBudget.remaining += 1;
            if (submitCapture.apiErrors[0].code === BINANCE_MIN_NOTIONAL_ERROR_CODE) {
              logTaker("rejected below the minimum notional", { symbol: plan.symbol, qty: takerQty });
              return { status: "skipped", reason: "min_notional_rejected" };
            }
            throw acknowledgementError;
          }
          const placed = await waitForTakerOrderEvidence(
            submitCapture.clientOrderId,
            TAKER_OUTCOME_EVIDENCE_TIMEOUT_MS,
            abortSignal
          );
          if (!placed) {
            if (acknowledgementError.continuousRecoveryKind === "rate_limited" && submitCapture.responseDiagnostics.length === 1 && submitCapture.apiSuccesses.length === 0) {
              takerBudget.remaining += 1;
            }
            throw acknowledgementError;
          }
          logTaker("acknowledgement resolved by account stream", { symbol: plan.symbol, clientOrderId: submitCapture.clientOrderId });
        }
        recordPlacedTaker();
        return { status: "placed" };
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
            marketFormLeftByLadder = true;
            throw createTerminalLadderError(
              "吃单后未能切回只做 Maker，已停止",
              "Could not return to Post Only after the taker order; stopped",
              failure ?? restoreError
            );
          }
        }
      }
    }
    async function executeLadderPlan(plan, progress, setExecutionStatus, abortSignal = null, options = null) {
      if (!findTradeInputs()) {
        throw createContinuousRecoverableLadderError("controls_not_ready", "未能确定唯一的当前交易表单输入框");
      }
      let done = 0;
      let repriceAttempts = 0;
      let consecutiveRepriceAttempts = 0;
      let lastRepriceApiErrorCode = null;
      let previousAcknowledgedInputs = null;
      let maxOpenOrdersRecoveryAttempts = 0;
      const takerBudget = options?.takerBudget || null;
      if (takerBudget && !takerBudget.allocated) {
        takerBudget.remaining = allocateLadderTakerOrders({
          levels: plan.orders.length,
          percent: takerBudget.percent,
          carry: takerBudget.carry
        });
        takerBudget.allocated = true;
      }
      let refreshBeforeMaker = getLadderReferenceMakerPrice(progress, plan.spec.priceSide) !== null;
      const recoverMaxOpenOrdersCapacity = async (error) => {
        if (!isRecoverableMaxOpenOrdersFailure(plan, error, options?.allowMaxOpenOrdersRecovery)) return false;
        if (maxOpenOrdersRecoveryAttempts > 0) {
          throw createContinuousRoundRecoveryError(
            "order_capacity_not_ready",
            "已释放挂单名额，但本轮仍达到最大下单限制"
          );
        }
        maxOpenOrdersRecoveryAttempts += 1;
        const recovery = await cancelCurrentSymbolOpenOrdersForPlan(
          plan,
          progress,
          setExecutionStatus,
          abortSignal,
          {
            strategy: "farthest_for_capacity",
            unresolvedCapacityOrders: options.unresolvedCapacityOrders,
            confirmedCancelledOrders: options.confirmedCancelledOrders
          }
        );
        throwIfAborted(abortSignal);
        if (!recovery?.ok) {
          const message = recovery?.message || "未能释放挂单名额";
          if (["symbol_changed", "dialog_not_closed", "capacity_terminal"].includes(recovery?.status)) {
            throw new Error(message);
          }
          throw createContinuousRoundRecoveryError(
            "order_capacity_not_ready",
            message
          );
        }
        return true;
      };
      while (done < plan.orders.length) {
        throwIfAborted(abortSignal);
        if (ladderStopRequested) break;
        if (pendingLadderCancel) {
          await pauseLadderForPendingCancel(progress, abortSignal);
          previousAcknowledgedInputs = null;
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
              takerBudget
            );
          } catch (e) {
            if (await recoverMaxOpenOrdersCapacity(e)) continue;
            throw e;
          }
          if (takerResult.status === "skipped") {
            previousAcknowledgedInputs = null;
            takerBudget.skippedReason = takerResult.reason;
            takerBudget.remaining = 0;
            const [zhReason, enReason] = MARKET_QTY_REJECTION_COPY[takerResult.reason];
            const detail = localizedText(`本轮吃单改为挂单：${zhReason}`, `Taker orders placed as Post Only this round: ${enReason}`);
            setExecutionStatus(combineLocalizedText([plan.spec.statusLabel, detail], "："), detail);
            continue;
          }
          done++;
          recordLadderSubmittedOrder(progress);
          previousAcknowledgedInputs = null;
          refreshBeforeMaker = true;
          setExecutionStatus(localizedActionStatus(
            plan.spec.statusLabel,
            `已吃单 ${done}/${plan.orders.length} 笔`,
            ` taker orders sent ${done}/${plan.orders.length}`
          ), null);
          throwIfAborted(abortSignal);
          continue;
        }
        if (refreshBeforeMaker) {
          refreshBeforeMaker = false;
          refreshRemainingLadderOrders(plan, done, getLadderReferenceMakerPrice(progress, plan.spec.priceSide));
        }
        const order = plan.orders[done];
        let acknowledgedClientOrderId = null;
        try {
          assertLadderExecutionContext(plan);
          if (!await ensurePostOnlyOrderType()) throw new Error("执行中只做 Maker 已失效，请刷新页面后重试");
          throwIfAborted(abortSignal);
          assertLadderExecutionContext(plan);
          assertLadderMakerPrice(plan, order.price);
          await waitForReadyLadderSubmitButton(plan, abortSignal);
          throwIfAborted(abortSignal);
          assertLadderExecutionContext(plan);
          assertLadderMakerPrice(plan, order.price);
          if (!findTradeInputs()) {
            throw createContinuousRecoverableLadderError(
              "controls_not_ready",
              "未能确定唯一的当前交易表单输入框"
            );
          }
          const synchronizedInputs = await syncTradeInputs(order.price, order.qty, {
            priceLabel: "计划价",
            qtyLabel: "计划量",
            settleControlledForm: true,
            previousSubmittedInputs: previousAcknowledgedInputs,
            abortSignal
          });
          throwIfAborted(abortSignal);
          const submittedPrice = synchronizedInputs.submittedPrice;
          assertLadderExecutionContext(plan);
          assertLadderMakerPrice(plan, submittedPrice);
          const button = await waitForReadyLadderSubmitButton(plan, abortSignal);
          throwIfAborted(abortSignal);
          assertLadderExecutionContext(plan);
          const currentInputs = findTradeInputs();
          assertSubmittedPriceMatchesExpectedPrice(
            order.price,
            currentInputs?.priceInput.value || "",
            "计划价"
          );
          assertSubmittedQtyMatchesExpectedQty(
            order.qty,
            currentInputs?.qtyInput.value || "",
            "计划量"
          );
          if (!CFG.SAFE_MODE) {
            const previousFeedback = takeOrderFeedbackSnapshot();
            const submitCaptureId = beginLadderSubmitResponseCapture({ kind: "maker", symbol: plan.symbol });
            const submitCapture = activeLadderSubmitCapture;
            let chartSubmitCapture = null;
            try {
              throwIfAborted(abortSignal);
              chartSubmitCapture = options?.chartSaveController?.beginSubmitCapture(
                options.chartSaveRound
              ) || null;
              button.click();
              setExecutionStatus(
                localizedActionStatus(
                  plan.spec.statusLabel,
                  `挂单 ${done + 1}/${plan.orders.length} 确认中`,
                  ` order ${done + 1}/${plan.orders.length} confirming`
                ),
                localizedText(
                  `第 ${done + 1} 笔确认中`,
                  `Order ${done + 1} confirming`
                )
              );
              waitForTradeUiMutation({ timeoutMs: 500 });
              try {
                await waitForOrderSubmitAcknowledgement(
                  button,
                  plan.spec.label,
                  previousFeedback,
                  submitCaptureId,
                  plan.spec.mode,
                  abortSignal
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
                  err("订单线图表保存捕获清理失败:", error);
                  try {
                    options.chartSaveController.flush();
                  } catch (flushError) {
                    err("订单线图表保存刷新失败:", flushError);
                  }
                }
              }
            }
            previousAcknowledgedInputs = {
              submittedPrice: synchronizedInputs.submittedPrice,
              submittedQty: synchronizedInputs.submittedQty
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
          const repriceDetail = shouldPause ? localizedText(
            `盘口持续移动，3s 后继续 · 剩余 ${remainingLevels} 档 · 已刷新 ${repriceAttempts} 次`,
            `Order book keeps moving; continue in 3s · ${remainingLevels} remaining · Refreshed ${repriceAttempts} times`
          ) : localizedText(
            `盘口已移动，刷新剩余 ${remainingLevels} 档 · 已刷新 ${repriceAttempts} 次`,
            `Order book moved; refreshing ${remainingLevels} remaining · Refreshed ${repriceAttempts} times`
          );
          setExecutionStatus(
            combineLocalizedText([plan.spec.statusLabel, repriceDetail], "："),
            repriceDetail
          );
          await waitForPromiseOrAbort(
            delay(shouldPause ? LADDER_REPRICE_PAUSE_MS : LADDER_REPRICE_DELAY_MS),
            abortSignal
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
          ` placed ${done}/${plan.orders.length}`
        ), null);
        throwIfAborted(abortSignal);
      }
      return { done, repriceAttempts, lastRepriceApiErrorCode };
    }
    async function withAccountOperationLock(mode, operation, { wait = false, signal, reportUnavailable = true } = {}) {
      if (!navigator.locks) throw new Error("Account operations require Web Locks");
      const exclusive = mode === "exclusive";
      if (exclusive) ownExclusiveAccountOperationRequests += 1;
      try {
        return await navigator.locks.request("userscripts:usdt-account-operation:v1", {
          mode,
          ...wait ? signal ? { signal } : {} : { ifAvailable: true }
        }, async (lock) => {
          if (!lock) {
            const ownRebalance = ownExclusiveAccountOperationRequests > (exclusive ? 1 : 0);
            const message = ownRebalance ? PANEL_COPY.automaticRebalance.accountBusyThisTab : PANEL_COPY.automaticRebalance.accountBusy;
            if (reportUnavailable) setLadderStatus(message);
            return { status: "not_started", message };
          }
          return operation();
        });
      } finally {
        if (exclusive) ownExclusiveAccountOperationRequests -= 1;
      }
    }
    async function startLadder(actionType, continuousProgress = null, chartSaveController = null, unresolvedCapacityOrders = null, confirmedCancelledOrders = null, takerCarry = null) {
      const spec = getLadderActionSpec2(actionType);
      if (!spec) {
        setLadderStatus(localizedText("未知阶梯动作", "Unknown ladder action"));
        return { status: "not_started" };
      }
      const continuousSession = continuousProgress !== null;
      if (continuousSession && (!unresolvedCapacityOrders || !confirmedCancelledOrders)) {
        throw new Error("Continuous rounds require the session cancellation ledgers");
      }
      const roundUnresolvedCapacityOrders = continuousSession ? unresolvedCapacityOrders : /* @__PURE__ */ new Set();
      const roundConfirmedCancelledOrders = continuousSession ? confirmedCancelledOrders : /* @__PURE__ */ new Map();
      const setStartStatus = (singleStatus, continuousDetail) => {
        setLadderStatus(
          continuousSession ? combineLocalizedText([localizedContinuousAction(spec.statusLabel), continuousDetail], " · ") : singleStatus
        );
      };
      const actionSymbol = getCurrentSymbol();
      if (!isCurrentObservedSymbol(actionSymbol)) {
        setStartStatus(
          localizedActionStatus(spec.statusLabel, "尚未开始：交易对正在切换", " not started: symbol is changing"),
          localizedText("尚未开始 · 交易对正在切换", "Not started · Symbol is changing")
        );
        return { status: "not_started" };
      }
      if (cancelCurrentSymbolOpenOrdersTask) {
        setStartStatus(
          localizedActionStatus(spec.statusLabel, "尚未开始：撤单处理中", " not started: cancelling orders"),
          localizedText("尚未开始 · 撤单处理中", "Not started · Cancelling orders")
        );
        return { status: "not_started" };
      }
      if (singleOrderTask) {
        return { status: "not_started" };
      }
      if (ladderTask) {
        setStartStatus(
          localizedActionStatus(spec.statusLabel, "尚未开始：已有阶梯任务正在执行，请先停止", " not started: another ladder is running; stop it first"),
          localizedText("尚未开始 · 已有阶梯任务正在执行，请先停止", "Not started · Another ladder is running; stop it first")
        );
        return { status: "not_started" };
      }
      if (continuousLadderTask && !continuousSession) {
        setLadderStatus(localizedActionStatus(
          spec.statusLabel,
          "尚未开始：连续交易正在运行，请先停止",
          " not started: continuous trading is running; stop it first"
        ));
        return { status: "not_started" };
      }
      if (spec?.mode === "CLOSE" && !isCloseSnapshotReady(actionSymbol)) {
        setStartStatus(
          localizedActionStatus(spec.statusLabel, "尚未开始：仓位确认中", " not started: confirming positions"),
          localizedText("尚未开始 · 仓位确认中", "Not started · Confirming positions")
        );
        return { status: "not_started" };
      }
      const actionPrecision = readCurrentOrderbookPrecisionValue();
      if (!actionPrecision) {
        setStartStatus(
          localizedActionStatus(spec.statusLabel, "尚未开始：未识别价格精度", " not started: price precision not recognized"),
          localizedText("尚未开始 · 未识别价格精度", "Not started · Price precision not recognized")
        );
        return { status: "not_started" };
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
            progress
          ));
          return;
        }
        setLadderStatus(singleStatus);
      };
      let chartSaveRound = null;
      let accountLockAcquired = continuousSession;
      if (continuousSession) invalidateUsdtRebalanceEligibility();
      ladderAbortController = abortController;
      clearKeptLadderFailure();
      activeLadderActionType = actionType;
      if (continuousSession) activeContinuousLadderRoundProgress = progress;
      activeLadderPanelContext = {
        mode: spec.mode,
        symbol: actionSymbol,
        precision: actionPrecision
      };
      const feedbackStartedAt = performance.now();
      setExecutionStatus(
        localizedActionStatus(spec.statusLabel, "准备中", " preparing"),
        localizedText("准备中", "Preparing")
      );
      const executeRound = async () => {
        throwIfAborted(abortController.signal);
        chartSaveRound = chartSaveController?.beginRound() || null;
        const takerBudget = {
          percent: getLadderTakerPercent(spec.mode, actionSymbol, activeLadderPanelContext.precision),
          carry: takerCarry,
          allocated: false,
          remaining: 0,
          skippedReason: null
        };
        let execution;
        try {
          execution = await runLadderPlanWithOpenOrderReplacement(
            actionType,
            progress,
            setExecutionStatus,
            abortController.signal,
            {
              allowMaxOpenOrdersRecovery: spec.mode === "CLOSE",
              unresolvedCapacityOrders: roundUnresolvedCapacityOrders,
              confirmedCancelledOrders: roundConfirmedCancelledOrders,
              allowReduceOnlyRecovery: continuousSession && spec.mode === "CLOSE",
              chartSaveController,
              chartSaveRound,
              takerBudget,
              startContext: { stage: "start", symbol: actionSymbol, precision: actionPrecision }
            }
          );
        } finally {
          if (takerCarry && takerBudget.remaining > 0 && !takerBudget.skippedReason) {
            returnUnspentTakerOrders(takerCarry, takerBudget.remaining);
          }
        }
        const {
          plan,
          done,
          repriceAttempts,
          lastRepriceApiErrorCode
        } = execution;
        const takerNote = formatTakerSkipNote(takerBudget.skippedReason);
        return {
          plan,
          done,
          repriceAttempts,
          lastRepriceApiErrorCode,
          wasStopped: ladderStopRequested,
          takerNote
        };
      };
      const executionTask = (async () => {
        let result;
        try {
          result = await (continuousSession ? executeRound() : withAccountOperationLock("shared", () => {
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
                err("阶梯轮次失败后的图表保存清理失败:", chartSaveError);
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
        delay
      }).then((outcome) => {
        if (outcome.status === "not_started") {
          throwIfAborted(abortController.signal);
          return outcome;
        }
        const { plan, done, repriceAttempts, lastRepriceApiErrorCode, wasStopped, takerNote } = outcome;
        if (!isCurrentObservedSymbol(actionSymbol)) {
          if (!continuousSession) {
            setLadderStatus(formatInterruptedLadderProgress(
              spec.statusLabel,
              localizedText("交易对已切换", "Symbol changed"),
              progress
            ));
          }
          return {
            status: "interrupted",
            reason: "交易对已切换",
            progress: snapshotLadderProgress(progress)
          };
        }
        const diagnostics = formatLadderRepriceDiagnostics(repriceAttempts, lastRepriceApiErrorCode);
        if (!continuousSession) {
          setLadderStatus(
            wasStopped ? combineLocalizedText([formatStoppedLadderProgress(spec.statusLabel, progress), diagnostics, takerNote]) : combineLocalizedText([formatCompletedLadderProgress(
              spec.statusLabel,
              done,
              plan.orders.length,
              progress
            ), diagnostics, takerNote])
          );
        }
        return {
          status: wasStopped ? "stopped" : "completed",
          progress: snapshotLadderProgress(progress),
          takerNote
        };
      }).catch(async (e) => {
        if (isLadderStoppedError(e)) {
          if (!continuousSession && isCurrentObservedSymbol(actionSymbol)) {
            setLadderStatus(formatStoppedLadderProgress(spec.statusLabel, progress));
          }
          return {
            status: "stopped",
            progress: snapshotLadderProgress(progress)
          };
        }
        if (isClosePositionCompletedError(e)) {
          if (!continuousSession && isCurrentObservedSymbol(actionSymbol)) {
            setLadderStatus(formatPositionClosedLadderProgress(spec.statusLabel, progress));
          }
          return {
            status: "position_closed",
            reason: e.message,
            progress: snapshotLadderProgress(progress)
          };
        }
        if (spec.mode === "CLOSE" && e?.safeNoSubmit === true && e.skipImmediateCloseRecheck !== true) {
          try {
            await throwIfClosePositionCompleted(
              { spec, symbol: actionSymbol },
              abortController.signal
            );
          } catch (positionError) {
            if (isClosePositionCompletedError(positionError)) {
              if (!continuousSession && isCurrentObservedSymbol(actionSymbol)) {
                setLadderStatus(formatPositionClosedLadderProgress(spec.statusLabel, progress));
              }
              return {
                status: "position_closed",
                reason: positionError.message,
                progress: snapshotLadderProgress(progress)
              };
            }
            if (isLadderStoppedError(positionError)) {
              if (!continuousSession && isCurrentObservedSymbol(actionSymbol)) {
                setLadderStatus(formatStoppedLadderProgress(spec.statusLabel, progress));
              }
              return { status: "stopped", progress: snapshotLadderProgress(progress) };
            }
            err("安全失败后确认当前方向持仓失败:", positionError);
          }
        }
        err("Maker 阶梯执行失败:", e);
        if (!isCurrentObservedSymbol(actionSymbol)) {
          if (!continuousSession) {
            setLadderStatus(formatInterruptedLadderProgress(
              spec.statusLabel,
              localizedText("交易对已切换", "Symbol changed"),
              progress
            ));
          }
          return {
            status: "interrupted",
            reason: "交易对已切换",
            progress: snapshotLadderProgress(progress)
          };
        }
        const failureMessage = localizeKnownUiStatus(
          e?.localizedText || e?.message || localizedText("未知错误", "Unknown error")
        );
        const failureText = formatFailedLadderProgress(spec.statusLabel, failureMessage, progress);
        const failureTitle = e?.statusTitle ? formatFailedLadderProgress(
          spec.statusLabel,
          localizeKnownUiStatus(e.localizedStatusTitle || e.statusTitle),
          progress
        ) : failureText;
        if (!continuousSession) {
          setLadderStatus(failureText, failureTitle);
          keepLadderFailureBesideCancel(actionSymbol, failureText);
        }
        return {
          status: "failed",
          error: e,
          reason: failureMessage,
          titleReason: e?.localizedStatusTitle || e?.statusTitle || failureMessage,
          progress: snapshotLadderProgress(progress)
        };
      }).finally(() => {
        if (ladderAbortController === abortController) ladderAbortController = null;
        if (activeContinuousLadderRoundProgress === progress) {
          activeContinuousLadderRoundProgress = null;
        }
        ladderTask = null;
        activeLadderActionType = null;
        activeLadderPanelContext = null;
        ladderStopRequested = false;
        if (pendingLadderCancel) void startPendingLadderCancel();
        if (!continuousSession) restartUsdtRebalanceEligibilityAfterTradingAction(accountLockAcquired);
        scheduleRenderPanel();
      });
      scheduleRenderPanel();
      return await ladderTask;
    }
    async function readContinuousLadderReadiness(actionType, actionSymbol, positionCheckState, abortSignal) {
      const spec = getLadderActionSpec2(actionType);
      if (!spec || spec.mode !== "CLOSE") {
        throw new Error("连续交易仅支持阶梯平仓");
      }
      if (!isCurrentObservedSymbol(actionSymbol)) {
        return { status: "stopped", reason: "symbol_changed" };
      }
      if (getActiveTradeMode() !== spec.mode) {
        return { status: "stopped", reason: "mode_changed" };
      }
      if (ladderTask || singleOrderTask || cancelCurrentSymbolOpenOrdersTask || !readCurrentOrderbookPrecisionValue()) {
        return { status: "waiting" };
      }
      const button = spec.buttonGetter();
      if (!isCloseSnapshotReady(actionSymbol) || !button || !button.isConnected || !isVisibleElement(button) || isSubmitButtonBusy(button)) {
        const now = Date.now();
        const retryAt = positionCheckState.retryAt || 0;
        if (now >= retryAt && now - positionCheckState.checkedAt >= CONTINUOUS_CLOSE_POSITION_CHECK_MS) {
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
        return { status: "waiting" };
      }
      return { status: "ready" };
    }
    function getContinuousLadderStopReason(reason) {
      const reasonTextByCode = {
        symbol_changed: localizedText("交易对已切换", "Symbol changed"),
        mode_changed: localizedText("开仓/平仓模式已切换", "Trade mode changed")
      };
      const reasonText = reasonTextByCode[reason];
      if (!reasonText) throw new Error(`未知连续交易停止原因：${reason}`);
      return reasonText;
    }
    function setContinuousLadderProgressStatus(label, phase, progress, reason = null, titleReason = reason) {
      setLadderStatus(
        formatContinuousLadderProgress(label, phase, progress, reason),
        formatContinuousLadderProgress(label, phase, progress, titleReason)
      );
    }
    async function startContinuousChartSaveCoalescing(signal, actionSymbol) {
      try {
        const target = findBinanceTradingViewTarget(document);
        if (!target) return null;
        return await afterTradingViewMarkerSaves(target.tradingViewApi, () => {
          throwIfAborted(signal);
          if (!isCurrentObservedSymbol(actionSymbol) || findBinanceTradingViewTarget(document)?.tradingViewApi !== target.tradingViewApi) {
            throw createLadderStoppedError();
          }
          return createTradingViewContinuousSaveController(target.tradingViewApi, {
            settleQuietMs: CONTINUOUS_CHART_REMOVE_SAVE_QUIET_MS,
            maxWaitMs: CONTINUOUS_CHART_REMOVE_SAVE_MAX_WAIT_MS,
            submitEventDiscoveryMs: CONTINUOUS_CHART_SUBMIT_EVENT_WAIT_MS,
            onToolNameContractBreak: reportCoalescerToolNameBreak
          });
        }, { signal });
      } catch (error) {
        if (isLadderStoppedError(error) || error.name === "TradingViewMarkerSaveDrainTimeoutError") throw error;
        warn("未启用连续交易图表保存合并:", error?.message || error);
        return null;
      }
    }
    function stopContinuousChartSaveCoalescing(coalescer) {
      if (!coalescer) return;
      try {
        const result = coalescer.stop();
        log("连续交易图表保存已合并", result);
      } catch (error) {
        err("连续交易图表保存合并清理失败:", error);
      } finally {
        if (continuousChartSaveController === coalescer) {
          continuousChartSaveController = null;
        }
      }
    }
    async function readContinuousCleanupBasicOrderCount(symbol, abortSignal) {
      throwIfAborted(abortSignal);
      if (!await waitForPromiseOrAbort(waitForBncHeaders(symbol), abortSignal)) {
        throw createContinuousRecoverableLadderError(
          "open_orders_not_ready",
          "检查挂单堆积时币安请求头尚未就绪"
        );
      }
      let payload;
      try {
        payload = await fetchUsdtRebalanceBapi("/bapi/futures/v1/private/future/order/open-orders", {
          method: "POST",
          body: {},
          label: "基础委托接口",
          timeoutMs: ACCOUNT_READ_TIMEOUT_MS,
          signal: abortSignal
        });
      } catch (error) {
        throwIfAborted(abortSignal);
        if ([418, 429].includes(error?.httpStatus)) {
          const rateLimitError = createContinuousRecoverableLadderError(
            "rate_limited",
            "基础委托查询请求频率受限"
          );
          rateLimitError.continuousRecoveryCooldownMs = resolveBinanceRateLimitCooldownMs(error.retryAfter);
          throw rateLimitError;
        }
        const isTransient = error?.name === "AbortError" || error instanceof TypeError || error?.httpStatus === 408 || error?.httpStatus >= 500 && error.httpStatus < 600;
        if (isTransient) {
          throw createContinuousRecoverableLadderError(
            "open_orders_not_ready",
            "基础委托查询暂未完成"
          );
        }
        throw error;
      }
      throwIfAborted(abortSignal);
      return countCurrentSymbolBasicOrders(payload, symbol);
    }
    async function startContinuousLadder(actionType) {
      const spec = getLadderActionSpec2(actionType);
      if (!spec || spec.mode !== "CLOSE") return startLadder(actionType);
      if (continuousLadderTask) return continuousLadderTask;
      const actionSymbol = getCurrentSymbol();
      if (!isCurrentObservedSymbol(actionSymbol)) {
        setLadderStatus(localizedActionStatus(
          spec.statusLabel,
          "尚未开始：交易对正在切换",
          " not started: symbol is changing"
        ));
        return { status: "not_started" };
      }
      const abortController = new AbortController();
      const continuousProgress = createContinuousLadderProgress();
      const unresolvedCapacityOrders = /* @__PURE__ */ new Set();
      const confirmedCancelledOrders = /* @__PURE__ */ new Map();
      const takerCarry = createTakerCarry();
      const positionCheckState = { checkedAt: Date.now(), retryAt: 0 };
      let chartSaveCoalescer = null;
      continuousLadderAbortController = abortController;
      clearKeptLadderFailure();
      continuousChartSaveController = chartSaveCoalescer;
      activeContinuousLadderActionType = actionType;
      activeContinuousLadderProgress = continuousProgress;
      let sessionLockAcquired = false;
      const executionTask = withAccountOperationLock("shared", async () => {
        sessionLockAcquired = true;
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
              "stopped",
              continuousProgress,
              getContinuousLadderStopReason("symbol_changed")
            );
            return { status: "stopped", reason: "symbol_changed" };
          }
          if (getActiveTradeMode() !== spec.mode) {
            setContinuousLadderProgressStatus(
              spec.statusLabel,
              "stopped",
              continuousProgress,
              getContinuousLadderStopReason("mode_changed")
            );
            return { status: "stopped", reason: "mode_changed" };
          }
          if (cancelCurrentSymbolOpenOrdersTask) {
            await waitForPromiseOrAbort(
              cancelCurrentSymbolOpenOrdersTask.catch(() => null),
              abortController.signal
            );
            continue;
          }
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
                  abortController.signal
                );
                continue;
              }
              if (!isCurrentObservedSymbol(actionSymbol)) {
                setContinuousLadderProgressStatus(
                  spec.statusLabel,
                  "stopped",
                  continuousProgress,
                  getContinuousLadderStopReason("symbol_changed")
                );
                return { status: "stopped", reason: "symbol_changed" };
              }
              if (getActiveTradeMode() !== spec.mode) {
                setContinuousLadderProgressStatus(
                  spec.statusLabel,
                  "stopped",
                  continuousProgress,
                  getContinuousLadderStopReason("mode_changed")
                );
                return { status: "stopped", reason: "mode_changed" };
              }
              if (basicOrderCount >= CONTINUOUS_LADDER_AUTO_CLEANUP_THRESHOLD) {
                const reportCleanupStatus = (detail) => {
                  if (abortController.signal.aborted) return;
                  setContinuousLadderProgressStatus(
                    spec.statusLabel,
                    "running",
                    continuousProgress,
                    localizeKnownUiStatus(detail)
                  );
                };
                reportCleanupStatus(localizedText(
                  `挂单达 ${basicOrderCount} 笔，自动撤单中`,
                  `Reached ${basicOrderCount} basic orders; auto-cancelling`
                ));
                const cleanupResult = await runCancelTask(actionSymbol, {
                  autoConfirm: true,
                  showNoOrdersFeedback: false,
                  abortSignal: abortController.signal,
                  onStatus: reportCleanupStatus
                });
                throwIfAborted(abortController.signal);
                if (cleanupResult.status === "symbol_changed" || cleanupResult.status === "symbol_changing" || !isCurrentObservedSymbol(actionSymbol)) {
                  setContinuousLadderProgressStatus(
                    spec.statusLabel,
                    "stopped",
                    continuousProgress,
                    getContinuousLadderStopReason("symbol_changed")
                  );
                  return { status: "stopped", reason: "symbol_changed" };
                }
                if (getActiveTradeMode() !== spec.mode) {
                  setContinuousLadderProgressStatus(
                    spec.statusLabel,
                    "stopped",
                    continuousProgress,
                    getContinuousLadderStopReason("mode_changed")
                  );
                  return { status: "stopped", reason: "mode_changed" };
                }
                if (!cleanupResult.ok) {
                  const failureReason = localizeKnownUiStatus(cleanupResult.message || "挂单自动清理失败");
                  const phase = cleanupResult.status === "aborted" ? "interrupted" : "failed";
                  setContinuousLadderProgressStatus(
                    spec.statusLabel,
                    phase,
                    continuousProgress,
                    failureReason
                  );
                  return { status: phase, reason: failureReason };
                }
                if (cleanupResult.status === "cleared") {
                  unresolvedCapacityOrders.clear();
                  log("连续阶梯自动清理完成", { symbol: actionSymbol, basicOrderCount });
                }
              }
            }
          }
          let outcome = null;
          let recovery = cleanupRecovery;
          if (!recovery) {
            if (!isCurrentObservedSymbol(actionSymbol)) {
              setContinuousLadderProgressStatus(
                spec.statusLabel,
                "stopped",
                continuousProgress,
                getContinuousLadderStopReason("symbol_changed")
              );
              return { status: "stopped", reason: "symbol_changed" };
            }
            outcome = await startLadder(
              actionType,
              continuousProgress,
              chartSaveCoalescer,
              unresolvedCapacityOrders,
              confirmedCancelledOrders,
              takerCarry
            );
            if (!outcome?.progress) {
              if (outcome.status !== "not_started") return outcome;
              recovery = {
                cooldownMs: 3e3,
                reason: localizedText("等待交易页面就绪", "Waiting for the trading page")
              };
            } else {
              recordContinuousLadderRound(continuousProgress, outcome);
              if (outcome.status === "position_closed") {
                setLadderStatus(formatContinuousLadderPositionClosedProgress(
                  spec.statusLabel,
                  continuousProgress
                ));
                return outcome;
              }
              recovery = outcome.status === "completed" ? null : resolveContinuousLadderRecovery(outcome.error);
              if (outcome.status !== "completed" && !recovery) {
                setContinuousLadderProgressStatus(
                  spec.statusLabel,
                  outcome.status,
                  continuousProgress,
                  outcome.reason || null,
                  outcome.titleReason || outcome.reason || null
                );
                if (outcome.status === "failed") {
                  keepLadderFailureBesideCancel(actionSymbol, formatContinuousLadderProgress(
                    spec.statusLabel,
                    "failed",
                    continuousProgress,
                    outcome.reason
                  ));
                }
                return outcome;
              }
              if (!recovery) {
                setContinuousLadderProgressStatus(spec.statusLabel, "running", continuousProgress);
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
                  abortController.signal
                );
              } catch (error) {
                if (isClosePositionCompletedError(error)) {
                  return { status: "stopped", reason: "position_flat" };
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
                recovery?.reason ?? null
              );
              setLadderStatus(outcome?.takerNote ? combineLocalizedText([waitStatus, outcome.takerNote]) : waitStatus);
            }
          });
          if (readiness.status === "stopped") {
            if (readiness.reason === "position_flat") {
              setLadderStatus(formatContinuousLadderPositionClosedProgress(
                spec.statusLabel,
                continuousProgress
              ));
              return { status: "position_closed", reason: "当前方向已无持仓" };
            }
            setContinuousLadderProgressStatus(
              spec.statusLabel,
              "stopped",
              continuousProgress,
              getContinuousLadderStopReason(readiness.reason)
            );
            return readiness;
          }
          continue;
        }
      });
      continuousLadderTask = executionTask.then((outcome) => {
        if (outcome.status === "not_started") throwIfAborted(abortController.signal);
        return outcome;
      }).catch((e) => {
        if (isLadderStoppedError(e)) {
          setContinuousLadderProgressStatus(spec.statusLabel, "stopped", continuousProgress);
          return { status: "stopped" };
        }
        err("连续阶梯交易失败:", e);
        setContinuousLadderProgressStatus(
          spec.statusLabel,
          "failed",
          continuousProgress,
          localizeKnownUiStatus(e?.localizedText || e?.message || localizedText("未知错误", "Unknown error")),
          localizeKnownUiStatus(e?.localizedStatusTitle || e?.statusTitle || e?.localizedText || e?.message || localizedText("未知错误", "Unknown error"))
        );
        keepLadderFailureBesideCancel(actionSymbol, formatContinuousLadderProgress(
          spec.statusLabel,
          "failed",
          continuousProgress,
          localizeKnownUiStatus(e?.localizedText || e?.message || localizedText("未知错误", "Unknown error"))
        ));
        return { status: "failed", error: e };
      }).finally(() => {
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
      const activeSpec = getLadderActionSpec2(activeActionType);
      if (!activeSpec) throw new Error("运行中的阶梯任务缺少动作类型");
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
            throw new Error("运行中的连续阶梯任务缺少轮次进度");
          }
          setLadderStatus(formatActiveContinuousLadderProgress(
            activeSpec.statusLabel,
            localizedText("停止中", "Stopping"),
            activeContinuousLadderProgress,
            activeContinuousLadderRoundProgress
          ));
        } else {
          setLadderStatus(localizedActionStatus(activeSpec.statusLabel, "停止中", " stopping"));
        }
      } else {
        setContinuousLadderProgressStatus(
          activeSpec.statusLabel,
          "stopping",
          activeContinuousLadderProgress
        );
      }
      scheduleRenderPanel();
    }
    function getNormalizedText2(el) {
      return normalizeText(el?.textContent || "");
    }
    function getAccountOrdersTabGroup2(tab) {
      return getAccountOrdersTabGroup(tab, { isVisibleElement });
    }
    function findOpenOrdersTab2() {
      return findOpenOrdersTab(document, { isVisibleElement });
    }
    function getOpenOrdersTabCount() {
      const tab = findOpenOrdersTab2();
      if (!tab) return null;
      return parseOpenOrdersTabCount(getNormalizedText2(tab));
    }
    function findSelectedAccountOrdersTab2() {
      return findSelectedAccountOrdersTab(document, { isVisibleElement });
    }
    function getAccountOrdersTabIdentity2(tab) {
      return getAccountOrdersTabIdentity(tab);
    }
    function findAccountOrdersTabByIdentity2(identity) {
      return findAccountOrdersTabByIdentity(document, identity, { isVisibleElement });
    }
    function getAccountOrdersObservationRoot() {
      return getAccountOrdersObservationRoots(document, { isVisibleElement });
    }
    function waitForAccountOrdersState(readState, timeoutMs, abortSignal = null) {
      const resolveObservationRoots = () => getAccountOrdersObservationRoot() || document.body;
      return waitForAccountOrdersMutationState(
        resolveObservationRoots,
        readState,
        timeoutMs,
        abortSignal
      );
    }
    async function activateOpenOrdersTab(abortSignal = null) {
      throwIfAborted(abortSignal);
      const tab = findOpenOrdersTab2();
      if (!tab) return false;
      if (tab.getAttribute("aria-selected") === "true") return true;
      throwIfAborted(abortSignal);
      tab.click();
      const activeTab = await waitForAccountOrdersState(() => {
        const freshTab = findOpenOrdersTab2();
        return freshTab?.getAttribute("aria-selected") === "true" ? freshTab : null;
      }, 2200, abortSignal);
      return Boolean(activeTab);
    }
    async function restoreAccountOrdersTab(previousTabIdentity, symbol = null) {
      if (symbol && !isCurrentObservedSymbol(symbol)) return false;
      if (!previousTabIdentity) return true;
      const previousTab = findAccountOrdersTabByIdentity2(previousTabIdentity);
      if (!previousTab) return false;
      if (previousTab.getAttribute("aria-selected") === "true") return true;
      if (symbol && !isCurrentObservedSymbol(symbol)) return false;
      previousTab.click();
      const restoredTab = await waitForAccountOrdersState(() => {
        if (symbol && !isCurrentObservedSymbol(symbol)) return null;
        const freshTab = findAccountOrdersTabByIdentity2(previousTabIdentity);
        return freshTab?.getAttribute("aria-selected") === "true" ? freshTab : null;
      }, 2200);
      return Boolean(restoredTab) && (!symbol || isCurrentObservedSymbol(symbol));
    }
    function getActiveOpenOrdersScope2() {
      return getActiveOpenOrdersScope(document, {
        isVisibleElement,
        findHideOtherSymbolCheckbox,
        findCurrentSymbolCancelAllButton
      });
    }
    function findOpenOrdersBasicSubTab2(root) {
      return findOpenOrdersBasicSubTab(root, { isVisibleElement });
    }
    function findSelectedOpenOrdersSubTab2(root) {
      return findSelectedOpenOrdersSubTab(root, { isVisibleElement });
    }
    function getOpenOrdersSubTabIdentity2(tab) {
      return getOpenOrdersSubTabIdentity(tab);
    }
    function findOpenOrdersSubTabByIdentity2(root, identity) {
      return findOpenOrdersSubTabByIdentity(root, identity, { isVisibleElement });
    }
    async function waitForActiveOpenOrdersScope(abortSignal = null) {
      return waitForAccountOrdersState(
        () => getActiveOpenOrdersScope2(),
        2200,
        abortSignal
      );
    }
    function isOpenOrdersBasicSubTabSelected(root) {
      return findOpenOrdersBasicSubTab2(root)?.getAttribute("aria-selected") === "true";
    }
    async function activateOpenOrdersBasicSubTab(root, abortSignal = null) {
      throwIfAborted(abortSignal);
      const previousSubTabIdentity = getOpenOrdersSubTabIdentity2(findSelectedOpenOrdersSubTab2(root));
      const basicTab = findOpenOrdersBasicSubTab2(root);
      if (!basicTab) return { ready: false, previousSubTabIdentity };
      if (basicTab.getAttribute("aria-selected") === "true") {
        return { ready: true, previousSubTabIdentity };
      }
      throwIfAborted(abortSignal);
      basicTab.click();
      const selectedBasicTab = await waitForAccountOrdersState(() => {
        const scope = getActiveOpenOrdersScope2();
        const freshBasicTab = scope ? findOpenOrdersBasicSubTab2(scope) : null;
        return freshBasicTab?.getAttribute("aria-selected") === "true" ? freshBasicTab : null;
      }, 2200, abortSignal);
      return {
        ready: Boolean(selectedBasicTab),
        previousSubTabIdentity
      };
    }
    async function restoreOpenOrdersSubTab(previousSubTabIdentity, symbol = null) {
      if (symbol && !isCurrentObservedSymbol(symbol)) return false;
      if (!previousSubTabIdentity) return true;
      const scope = getActiveOpenOrdersScope2();
      const previousSubTab = scope ? findOpenOrdersSubTabByIdentity2(scope, previousSubTabIdentity) : null;
      if (!previousSubTab) return false;
      if (previousSubTab.getAttribute("aria-selected") === "true") return true;
      if (symbol && !isCurrentObservedSymbol(symbol)) return false;
      previousSubTab.click();
      const restoredSubTab = await waitForAccountOrdersState(() => {
        if (symbol && !isCurrentObservedSymbol(symbol)) return null;
        const freshScope = getActiveOpenOrdersScope2();
        const freshSubTab = freshScope ? findOpenOrdersSubTabByIdentity2(freshScope, previousSubTabIdentity) : null;
        return freshSubTab?.getAttribute("aria-selected") === "true" ? freshSubTab : null;
      }, 2200);
      return Boolean(restoredSubTab) && (!symbol || isCurrentObservedSymbol(symbol));
    }
    function findCurrentSymbolCancelAllButton(root) {
      if (!root) return null;
      const buttons = Array.from(root.querySelectorAll("button")).filter(isVisibleElement).filter((element) => isBinanceCancelAllText(getNormalizedText2(element)));
      if (buttons.length !== 1) return null;
      const [button] = buttons;
      if (!button || button.disabled || button.getAttribute("aria-disabled") === "true") return null;
      return button;
    }
    function findHideOtherSymbolCheckbox(root) {
      for (const searchRoot of getOpenOrdersFilterSearchRoots(root)) {
        const checkbox = Array.from(searchRoot.querySelectorAll('[role="checkbox"][name="hideOtherSymbol"]')).find(isVisibleElement);
        if (checkbox) return checkbox;
      }
      return null;
    }
    function getCheckboxCheckedState(checkbox) {
      if (!checkbox) return null;
      const ariaChecked = checkbox.getAttribute("aria-checked");
      if (ariaChecked === "true") return true;
      if (ariaChecked === "false") return false;
      return null;
    }
    function readOpenOrdersScopeText2(root) {
      return readOpenOrdersScopeText(root, {
        isVisibleElement,
        isRowCancelIcon: (icon) => matchesBinancePageText(
          icon.getAttribute("aria-label"),
          BINANCE_PAGE_TEXT.accountOrders.rowCancel
        )
      });
    }
    function readVisibleOpenOrderSymbols(root) {
      return readVisibleOpenOrderSymbolsText(readOpenOrdersScopeText2(root));
    }
    function isOpenOrdersScopeLimitedToSymbol(root, symbol) {
      return isOpenOrdersScopeLimitedToSymbolText(readOpenOrdersScopeText2(root), symbol);
    }
    function hasCurrentSymbolOpenOrders(root, symbol, symbolFilterOk, cancelAllButton) {
      return hasCurrentSymbolOpenOrdersEvidence({
        scopeText: readOpenOrdersScopeText2(root),
        symbol,
        symbolFilterOk,
        cancelAllAvailable: Boolean(cancelAllButton)
      });
    }
    async function waitForCurrentSymbolOpenOrders(symbol, abortSignal = null) {
      const readEvidence = ({ final = false } = {}) => {
        if (!isCurrentObservedSymbol(symbol)) {
          return { hasOrders: false, cancelAllButton: null };
        }
        const currentRoot = getActiveOpenOrdersScope2();
        const cancelAllButton = findCurrentSymbolCancelAllButton(currentRoot);
        if (!final && !cancelAllButton && isSubmittedOrderAwaitingList(symbol)) return null;
        const filterChecked = getCheckboxCheckedState(findHideOtherSymbolCheckbox(currentRoot));
        if (isFilteredCurrentSymbolOpenOrdersEmpty({
          scopeText: readOpenOrdersScopeText2(currentRoot),
          symbol,
          filterChecked,
          cancelAllAvailable: Boolean(cancelAllButton)
        }) && readNativeOpenOrderWindow(currentRoot, symbol)?.data.length === 0) {
          return { hasOrders: false, cancelAllButton: null };
        }
        if (hasCurrentSymbolOpenOrders(currentRoot, symbol, filterChecked === true, cancelAllButton)) {
          return { hasOrders: true, cancelAllButton };
        }
        if (filterChecked === true && isOpenOrdersScopeConfirmedForSymbol(currentRoot, symbol) && isCurrentSymbolOpenOrdersDefinitivelyClear({
          scopeText: readOpenOrdersScopeText2(currentRoot),
          symbol,
          openOrdersCount: getOpenOrdersTabCount()
        })) {
          return { hasOrders: false, cancelAllButton: null };
        }
        return final ? { hasOrders: null, cancelAllButton: null } : null;
      };
      const evidence = await waitForAccountOrdersState(
        readEvidence,
        isSubmittedOrderAwaitingList(symbol) ? SUBMITTED_ORDER_LISTING_TIMEOUT_MS : 1600,
        abortSignal
      );
      return evidence || readEvidence({ final: true });
    }
    function isOpenOrdersScopeConfirmedForSymbol(root, symbol) {
      const checkbox = findHideOtherSymbolCheckbox(root);
      return isOpenOrdersScopeConfirmedForSymbolText(
        readOpenOrdersScopeText2(root),
        symbol,
        getCheckboxCheckedState(checkbox)
      );
    }
    async function waitForCurrentSymbolOpenOrdersCleared(root, symbol) {
      const startedAt = Date.now();
      const deadline = startedAt + LADDER_REPLACE_OPEN_ORDERS_CLEAR_TIMEOUT_MS;
      let currentRoot = root;
      let clearCandidateSince = null;
      let scopeFirstLostAfterMs = null;
      let lastStatus = currentRoot ? "symbol_filter_not_confirmed" : "scope_not_found";
      const mutationSignal = createAccountOrdersMutationSignal(
        () => getAccountOrdersObservationRoot() || document.body
      );
      if (!mutationSignal) throw new Error("当前委托状态无法观察，已停止");
      try {
        while (true) {
          const observedVersion = mutationSignal.version;
          if (!isCurrentObservedSymbol(symbol)) {
            return { ok: false, status: "symbol_changed", root: currentRoot };
          }
          const refreshedRoot = getActiveOpenOrdersScope2();
          currentRoot = refreshedRoot;
          let clearCandidate = false;
          if (!currentRoot) {
            clearCandidateSince = null;
            lastStatus = "scope_not_found";
            scopeFirstLostAfterMs ?? (scopeFirstLostAfterMs = Date.now() - startedAt);
          } else if (!isOpenOrdersScopeConfirmedForSymbol(currentRoot, symbol)) {
            clearCandidateSince = null;
            lastStatus = "symbol_filter_not_confirmed";
          } else if (!isOpenOrdersBasicSubTabSelected(currentRoot)) {
            clearCandidateSince = null;
            lastStatus = "basic_tab_not_ready";
          } else {
            lastStatus = "not_cleared";
            const openOrdersCount = getOpenOrdersTabCount();
            const scopeText = readOpenOrdersScopeText2(currentRoot);
            const noVisibleOrders = isCurrentSymbolOpenOrdersClearCandidate({
              scopeText,
              symbol,
              openOrdersCount
            });
            const nativeListEmpty = noVisibleOrders && readNativeOpenOrderWindow(currentRoot, symbol)?.data.length === 0;
            clearCandidate = noVisibleOrders && nativeListEmpty;
            if (noVisibleOrders && !nativeListEmpty) lastStatus = "list_not_confirmed";
            if (isCurrentSymbolOpenOrdersDefinitivelyClear({
              scopeText,
              symbol,
              openOrdersCount
            })) {
              return {
                ok: true,
                status: "cleared",
                root: currentRoot,
                definitivelyCleared: true
              };
            }
            const stability = updateOpenOrdersClearStability({
              clearCandidate,
              clearCandidateSince,
              nowMs: Date.now(),
              settleMs: CANCEL_OPEN_ORDERS_CLEAR_SETTLE_MS
            });
            clearCandidateSince = stability.clearCandidateSince;
            if (stability.cleared) {
              return {
                ok: true,
                status: "cleared",
                root: currentRoot,
                definitivelyCleared: false
              };
            }
          }
          const nowMs = Date.now();
          if (!shouldContinueOpenOrdersClearObservation({
            nowMs,
            deadlineMs: deadline,
            clearCandidate
          })) break;
          const nextCheckAt = clearCandidate && clearCandidateSince !== null ? clearCandidateSince + CANCEL_OPEN_ORDERS_CLEAR_SETTLE_MS : deadline;
          await mutationSignal.waitForChange(
            observedVersion,
            Math.max(0, nextCheckAt - nowMs)
          );
        }
      } finally {
        mutationSignal.dispose();
      }
      if (!isCurrentObservedSymbol(symbol)) {
        return { ok: false, status: "symbol_changed", root: currentRoot };
      }
      if (lastStatus === "scope_not_found") {
        const missingScope = {
          ...describeMissingOpenOrdersScope(document, { isVisibleElement }),
          lostAfterMs: scopeFirstLostAfterMs
        };
        emit("ERR", "等待撤单完成时未找到当前委托面板", missingScope);
        return { ok: false, status: lastStatus, root: currentRoot, missingScope };
      }
      if (lastStatus === "list_not_confirmed") reportOpenOrderListShape(currentRoot, "cancellation check");
      return { ok: false, status: lastStatus, root: currentRoot };
    }
    function describeMissingOpenOrdersScope2({ reason, selectedTab, lostAfterMs }) {
      const what = reason === "tab_not_found" ? "未找到当前委托标签" : reason === "tab_not_selected" ? selectedTab ? `当前选中：${selectedTab}` : "当前委托标签未选中" : "当前委托已选中，但未识别到委托列表";
      return lostAfterMs === null ? what : `${what}，撤单确认后 ${(lostAfterMs / 1e3).toFixed(1)} 秒起`;
    }
    function findOpenOrderRowCells(row) {
      return getOpenOrderRowCells(row, { isVisibleElement });
    }
    function findOpenOrderRowCancelButton(row) {
      const icon = Array.from(row.querySelectorAll("svg[aria-label]")).find((candidate) => matchesBinancePageText(
        candidate.getAttribute("aria-label"),
        BINANCE_PAGE_TEXT.accountOrders.rowCancel
      ));
      if (!icon || !isVisibleElement(icon)) return null;
      const ancestor = icon.closest('button, [role="button"], a, [tabindex]');
      const target = ancestor && row.contains(ancestor) ? ancestor : icon;
      if (!isVisibleElement(target)) return null;
      if (target.disabled || target.getAttribute("aria-disabled") === "true") return null;
      return target;
    }
    function clickDomTarget(target) {
      if (!target || !target.isConnected || !isVisibleElement(target)) return false;
      if (typeof target.click === "function") {
        target.click();
        return true;
      }
      return target.dispatchEvent(new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        view: window
      }));
    }
    function readOpenOrderRowElements(root, key = null) {
      return findOpenOrderRowElements(root, {
        isVisibleElement,
        isRowCancelIcon: (icon) => matchesBinancePageText(
          icon.getAttribute("aria-label"),
          BINANCE_PAGE_TEXT.accountOrders.rowCancel
        )
      }, key);
    }
    function readCurrentSymbolOpenOrderRows(root, symbol, plan = null, key = null) {
      if (!root || !symbol) return [];
      return readOpenOrderRowElements(root, key).map((row) => {
        const cells = findOpenOrderRowCells(row);
        const symbolText = (cells[1]?.textContent || "").replace(/\s+/g, " ").trim();
        const sideText = (cells[3]?.textContent || "").replace(/\s+/g, " ").trim();
        const price = normalizeDecimalString((cells[4]?.textContent || "").replace(/,/g, "").trim());
        const qty = normalizeDecimalString((cells[5]?.textContent || "").replace(/,/g, "").match(/\d+(?:\.\d+)?/)?.[0] || "");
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
          key: getOpenOrderRowKey(cells)
        };
      }).filter((row) => isOpenOrderRowCurrentSymbol(row.symbolText, symbol) && isOpenOrderRowForPlan(row.sideText, plan) && row.price && isPositiveDecimalString(row.price) && row.qty && isPositiveDecimalString(row.qty) && row.cancelButton);
    }
    function isOpenOrderRowForPlan(sideText, plan) {
      if (!plan) return true;
      if (plan.spec?.mode === "OPEN" && plan.spec.side === "LONG") {
        return includesCompactBinancePageText(sideText, BINANCE_PAGE_TEXT.tradeAction.OPEN_LONG);
      }
      if (plan.spec?.mode === "OPEN" && plan.spec.side === "SHORT") {
        return includesCompactBinancePageText(sideText, BINANCE_PAGE_TEXT.tradeAction.OPEN_SHORT);
      }
      if (plan.spec?.mode === "CLOSE" && plan.spec.side === "LONG") {
        return includesCompactBinancePageText(sideText, BINANCE_PAGE_TEXT.tradeAction.CLOSE_LONG);
      }
      if (plan.spec?.mode === "CLOSE" && plan.spec.side === "SHORT") {
        return includesCompactBinancePageText(sideText, BINANCE_PAGE_TEXT.tradeAction.CLOSE_SHORT);
      }
      return false;
    }
    function readCurrentSymbolOpenOrderRowsState(root, symbol, plan = null) {
      const currentRoot = getActiveOpenOrdersScope2() || root;
      if (!currentRoot) return null;
      const rows = readCurrentSymbolOpenOrderRows(currentRoot, symbol, plan);
      if (rows.length) return { root: currentRoot, rows, status: "matched" };
      const currentSymbolRows = readCurrentSymbolOpenOrderRows(currentRoot, symbol);
      if (currentSymbolRows.length) {
        return { root: currentRoot, rows: [], status: "other_direction" };
      }
      const checkbox = findHideOtherSymbolCheckbox(currentRoot);
      const cancelAllButton = findCurrentSymbolCancelAllButton(currentRoot);
      if (isFilteredCurrentSymbolOpenOrdersEmpty({
        scopeText: readOpenOrdersScopeText2(currentRoot),
        symbol,
        filterChecked: getCheckboxCheckedState(checkbox),
        cancelAllAvailable: Boolean(cancelAllButton)
      })) {
        return { root: currentRoot, rows: [], status: "empty" };
      }
      return null;
    }
    async function waitForCurrentSymbolOpenOrderRows(root, symbol, plan = null, abortSignal = null) {
      let state = await waitForAccountOrdersState(
        () => readCurrentSymbolOpenOrderRowsState(root, symbol, plan),
        1600,
        abortSignal
      );
      if (state?.status !== "other_direction") return state?.rows || [];
      const transitioned = await waitForAccountOrdersState(() => {
        const nextState = readCurrentSymbolOpenOrderRowsState(root, symbol, plan);
        return nextState?.status !== "other_direction" ? nextState : null;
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
        if (!isCurrentObservedSymbol(symbol)) throw new Error("加载待撤挂单时交易对已变化");
        const root = getActiveOpenOrdersScope2();
        if (!root || !hasNativeCancelScope(symbol)) return null;
        const view = readNativeOpenOrderWindow(root, symbol);
        if (!view) return null;
        if (view.complete) return readCurrentSymbolOpenOrderRowsState(root, symbol, plan);
        if (requested?.host !== view.host || requested.data !== view.data || requested.count !== view.count || requested.offset !== view.offset) {
          requested = view;
          onProgress(view.count, view.data.length);
          view.host.scrollTop = view.offset ? 0 : view.host.scrollHeight;
          view.host.dispatchEvent(new Event("scroll", { bubbles: true }));
        }
        return null;
      }, OPEN_ORDERS_LAZY_LOAD_TIMEOUT_MS, abortSignal);
      if (!state) {
        reportOpenOrderListShape(getActiveOpenOrdersScope2(), "complete-list load");
        throw new Error("当前委托完整列表 7 秒内未加载完成");
      }
      return state.rows;
    }
    function readOpenOrdersDistanceReferencePrice() {
      const referencePrice = normalizeDecimalString(getLatestTradePrices()[0] || "");
      if (!referencePrice || !isPositiveDecimalString(referencePrice)) {
        throw new Error("未读取到当前成交价，无法选择最远挂单");
      }
      return referencePrice;
    }
    function selectOpenOrderRowsToCancelForPlan(plan, rows) {
      const targets = [];
      const ids = /* @__PURE__ */ new Set();
      let quantity = "0";
      for (const row of rows) {
        const target = readNativeReplacementOrder2(row.row, plan.symbol);
        const id = String(target.orderId);
        if (ids.has(id)) throw new Error("待撤挂单包含重复订单编号，已停止撤单");
        ids.add(id);
        if (!isPositiveDecimalString(target.remainingQty)) continue;
        targets.push(target);
        quantity = addDecimalStrings(quantity, target.remainingQty);
        if (compareDecimalStrings(quantity, plan.totalQty) >= 0) return targets;
      }
      return [];
    }
    function getPlanDirectionLabel(plan) {
      if (plan?.spec?.mode === "OPEN" && plan.spec.side === "LONG") return "开多";
      if (plan?.spec?.mode === "OPEN" && plan.spec.side === "SHORT") return "开空";
      if (plan?.spec?.mode === "CLOSE" && plan.spec.side === "LONG") return "平多";
      if (plan?.spec?.mode === "CLOSE" && plan.spec.side === "SHORT") return "平空";
      return "";
    }
    function readOpenableQtyForReplacement(plan) {
      const { qty } = readOpenableQtyForSide(plan.spec.side);
      return qty == null ? null : normalizeDecimalString(String(qty));
    }
    async function waitForOpenableQty(plan, accept, checkScope, abortSignal) {
      const deadline = Date.now() + OPENABLE_QTY_RECOVERY_TIMEOUT_MS;
      while (true) {
        checkScope();
        const qty = readOpenableQtyForReplacement(plan);
        if (qty !== null && accept(qty)) return qty;
        if (Date.now() >= deadline) {
          if (qty === null) throw new Error("未读取到可开数量，无法核对撤单效果");
          return null;
        }
        await waitForPromiseOrAbort(delay(OPENABLE_QTY_RECOVERY_POLL_MS), abortSignal);
      }
    }
    const doesOpenableQtyFitPlan = (plan, qty) => compareDecimalStrings(qty, plan.totalQty) >= 0;
    async function waitForOpenableQtyRecovery(plan, beforeQty, releasedQty, checkScope, abortSignal) {
      const recoveredQty = addDecimalStrings(beforeQty, multiplyDecimalByRatio(releasedQty, 50, 100));
      const recovered = await waitForOpenableQty(plan, (qty) => doesOpenableQtyFitPlan(plan, qty) || compareDecimalStrings(qty, recoveredQty) >= 0, checkScope, abortSignal);
      if (recovered === null) throw new Error("撤单后可开数量未恢复，可用保证金不足");
      return doesOpenableQtyFitPlan(plan, recovered);
    }
    async function cancelOpenOrderRowsForPlan(targets, plan, progress, setExecutionStatus, abortSignal, options) {
      if (activeCancelReceipts) throw new Error("已有撤单任务正在执行");
      const receipts = createNativeCancelReceipts(LADDER_SUBMIT_RESPONSE_TIMEOUT_MS, recentTerminalOrders);
      const cancelledIds = /* @__PURE__ */ new Set();
      const reduceOnlyRecovery = options?.strategy === "confirmed_reduce_only_conflict";
      const rereadsVanishedTargets = reduceOnlyRecovery || options?.strategy === "close_orders_over_position";
      const targetQty = options?.cancelTargetQty ?? plan.totalQty;
      let targetLeftList = false;
      let openablePlanFits = false;
      let cancelQty = "0";
      let unclickedQty = targets.reduce((total, target) => addDecimalStrings(total, target.remainingQty), "0");
      const checkScope = () => {
        throwIfAborted(abortSignal);
        assertLadderExecutionContext(plan);
        if (!hasNativeCancelScope(plan.symbol) || getVisibleDialogs().length) {
          throw new Error("当前委托范围已变化或存在弹窗，已停止撤单");
        }
      };
      activeCancelReceipts = receipts;
      try {
        for (const target of targets) {
          checkScope();
          const openableQtyBefore = plan.belowMinimumQty ? await waitForOpenableQty(plan, () => true, checkScope, abortSignal) : null;
          if (openableQtyBefore !== null && doesOpenableQtyFitPlan(plan, openableQtyBefore)) {
            openablePlanFits = true;
            break;
          }
          const rows = readCurrentSymbolOpenOrderRows(getActiveOpenOrdersScope2(), plan.symbol, plan);
          const matches = rows.filter((row2) => sameNativeOrder(target, readNativeOrderIdentity2(row2.row, plan.symbol)));
          const committed = !matches.length && rereadsVanishedTargets ? readNativeOpenOrderWindow(getActiveOpenOrdersScope2(), plan.symbol) : null;
          if (committed && !committed.data.some((order) => sameNativeOrder(target, order))) {
            targetLeftList = true;
            const detail = localizedText(
              "待替换挂单已成交或消失，重新核对持仓",
              "A selected order filled or left the list; rechecking the position"
            );
            setExecutionStatus(combineLocalizedText([plan.spec.statusLabel, detail], "："), detail);
            break;
          }
          if (matches.length !== 1) throw new Error("无法确认待替换订单，已停止重新挂单");
          const row = matches[0];
          const current = readNativeReplacementOrder2(row.row, plan.symbol);
          if (compareDecimalStrings(current.origQty, target.origQty) !== 0 || compareDecimalStrings(current.executedQty, target.executedQty) < 0 || !isPositiveDecimalString(current.remainingQty)) throw new Error("原生订单数量不一致，已停止撤单");
          unclickedQty = subtractDecimalStrings(unclickedQty, target.remainingQty);
          const availableQty = addDecimalStrings(addDecimalStrings(unclickedQty, current.remainingQty), cancelQty);
          if (compareDecimalStrings(availableQty, targetQty) < 0) throw new Error("同向可撤挂单数量不足，已停止重新挂单");
          if (!hasCancellationAccountStream?.()) throw new Error("未连接到账户订单更新，已停止撤单");
          const ticket = receipts.expect(target, current);
          const confirmed = ticket.result.then((ok) => {
            if (ok) recordLadderCancelledOrder(progress, target.clientOrderId);
            return ok;
          });
          try {
            if (!clickDomTarget(row.cancelButton)) throw new Error("待替换挂单的撤单按钮点击失败，已停止重新挂单");
            await waitForNativeCancelDispatch(ticket, () => {
              const detail = localizedText("单行撤单确认弹窗已打开", "Single-order cancellation dialog opened");
              setExecutionStatus(combineLocalizedText([plan.spec.statusLabel, detail], "："), detail);
            }, abortSignal);
            if (!ticket.hasStarted) {
              ticket.noteFailure("request not dispatched");
              ticket.finish(false);
            }
            const identity = { symbol: target.symbol, orderId: target.orderId, clientOrderId: target.clientOrderId };
            if (await confirmed && options?.confirmedCancelledOrders) {
              options.confirmedCancelledOrders.set(String(target.orderId), identity);
            }
            if (!await confirmed) {
              const endFrame = rereadsVanishedTargets ? await waitForCancelledTargetEnd(receipts, target, current, abortSignal) : null;
              console.error("[订单簿下单] Cancellation not confirmed", {
                orderId: target.orderId,
                reason: ticket.failure,
                ended: summarizeOrderEndFrame(endFrame)
              });
              if (!endFrame) throw new Error("未收到匹配的成功撤单回执，已停止重新挂单");
              options?.confirmedCancelledOrders?.set(String(target.orderId), identity);
              targetLeftList = true;
              break;
            }
            checkScope();
            const releasedQty = await waitForPromiseOrAbort(ticket.released, abortSignal);
            checkScope();
            if (!isPositiveDecimalString(releasedQty)) throw new Error("无法确认已撤挂单数量，已停止重新挂单");
            cancelQty = addDecimalStrings(cancelQty, releasedQty);
            cancelledIds.add(String(target.orderId));
            if (openableQtyBefore !== null) {
              openablePlanFits = await waitForOpenableQtyRecovery(
                plan,
                openableQtyBefore,
                releasedQty,
                checkScope,
                abortSignal
              );
              if (openablePlanFits) break;
            }
            if (compareDecimalStrings(cancelQty, targetQty) >= 0) break;
          } finally {
            if (!ticket.hasStarted) ticket.finish(false);
            ticket.stopQuantityWait();
            await confirmed;
            await ticket.released;
          }
        }
        if (targetLeftList) return { targetLeftList: true };
        if (!openablePlanFits && compareDecimalStrings(cancelQty, targetQty) < 0) {
          throw new Error("同向可撤挂单数量不足，已停止重新挂单");
        }
        if (options?.strategy === "confirmed_reduce_only_conflict") return;
        const listUpdated = await waitForAccountOrdersState(() => {
          checkScope();
          const root = getActiveOpenOrdersScope2();
          const view = readNativeOpenOrderWindow(root, plan.symbol);
          if (!view || view.offset === -1) return false;
          const absent = (order) => {
            if (!sameNativeOrder(order, order)) return false;
            return !cancelledIds.has(String(order.orderId));
          };
          return view.data.every((item) => item.symbol === plan.symbol ? absent(item) : absent(item.strategySubIdTwo) && absent(item.strategySubIdThree));
        }, LADDER_REPLACE_OPEN_ORDERS_CLEAR_TIMEOUT_MS, abortSignal);
        if (!listUpdated) {
          reportOpenOrderListShape(getActiveOpenOrdersScope2(), "replacement list update");
          throw new Error("已撤订单列表尚未更新，已停止重新挂单");
        }
      } finally {
        activeCancelReceipts = null;
      }
    }
    function hasNativeCancelScope(symbol) {
      if (!isCurrentObservedSymbol(symbol)) return false;
      const root = getActiveOpenOrdersScope2();
      const basic = root && findOpenOrdersBasicSubTab2(root);
      return Boolean(basic && basic === findSelectedOpenOrdersSubTab2(root) && getCheckboxCheckedState(findHideOtherSymbolCheckbox(root)) === true);
    }
    async function waitForCancelledTargetEnd(receipts, target, quantity, abortSignal) {
      let timer;
      try {
        return await waitForPromiseOrAbort(Promise.race([
          receipts.ended(target, quantity),
          new Promise((resolve) => {
            timer = setTimeout(() => resolve(null), CANCEL_FILL_EVIDENCE_TIMEOUT_MS);
          })
        ]), abortSignal);
      } finally {
        clearTimeout(timer);
      }
    }
    function summarizeOrderEndFrame(frame) {
      if (!frame) return null;
      return Object.fromEntries(["x", "X", "er", "q", "z", "T"].filter((key) => frame[key] !== void 0).map((key) => [key, frame[key]]));
    }
    async function waitForNativeCancelDispatch(ticket, showDialogStatus, abortSignal) {
      if (ticket.hasStarted) return;
      const watcher = new AbortController();
      const signal = abortSignal ? AbortSignal.any([watcher.signal, abortSignal]) : watcher.signal;
      try {
        const dialog = await Promise.race([
          ticket.started.then(() => null),
          waitForDialogMutationState(
            document,
            () => getVisibleDialogs()[0],
            LADDER_SUBMIT_START_TIMEOUT_MS,
            signal
          )
        ]);
        if (!dialog) return;
        showDialogStatus();
        if (!await waitForDialogToClose(dialog, ROW_CANCEL_DIALOG_CLOSE_TIMEOUT_MS, abortSignal)) {
          const error = new Error("单行撤单确认弹窗仍未关闭，未恢复页面状态");
          error.name = "DialogNotClosedError";
          throw error;
        }
        if (!ticket.hasStarted) {
          let timer;
          try {
            await waitForPromiseOrAbort(Promise.race([
              ticket.started,
              new Promise((resolve) => {
                timer = setTimeout(resolve, LADDER_SUBMIT_START_TIMEOUT_MS);
              })
            ]), abortSignal);
          } finally {
            clearTimeout(timer);
          }
        }
      } finally {
        watcher.abort();
      }
    }
    async function cancelFarthestOpenOrderRowsForPlan(plan, targets, progress, setExecutionStatus, abortSignal, unresolvedOrders) {
      const selected = targets.map((row) => ({
        key: row.key,
        identity: readNativeOrderIdentity2(row.row, plan.symbol)
      }));
      if (new Set(selected.map((t) => String(t.identity.orderId))).size !== selected.length) {
        throw new Error("待撤挂单包含重复订单编号，已停止撤单");
      }
      if (selected.some((target) => unresolvedOrders.has(String(target.identity.orderId)))) {
        throw new Error("本次连续任务已有未确认的撤单，已停止");
      }
      if (activeCancelReceipts) throw new Error("已有容量撤单任务正在执行");
      const receipts = createNativeCancelReceipts(LADDER_SUBMIT_RESPONSE_TIMEOUT_MS);
      const pending = /* @__PURE__ */ new Set();
      let releasedCount = 0;
      let cancelledCount = 0;
      let unconfirmedCount = 0;
      const unconfirmedReasons = [];
      const report = (detail) => setExecutionStatus(combineLocalizedText([plan.spec.statusLabel, detail], "："), detail);
      const reportReleased = () => {
        if (!isCurrentObservedSymbol(plan.symbol)) return;
        if (abortSignal?.aborted) {
          report(localizedText("停止中", "Stopping"));
          return;
        }
        report(localizedText(
          `释放挂单名额 ${releasedCount}/${selected.length}`,
          `Freeing order slots ${releasedCount}/${selected.length}`
        ));
      };
      const checkScope = () => {
        throwIfAborted(abortSignal);
        assertLadderExecutionContext(plan);
        if (!hasNativeCancelScope(plan.symbol) || getVisibleDialogs().length) {
          throw new Error("当前委托范围已变化或存在弹窗，已停止撤单");
        }
      };
      activeCancelReceipts = receipts;
      try {
        for (const target of selected) {
          if (pending.size >= 2) await Promise.race(pending);
          checkScope();
          if (receipts.admissionClosed) break;
          const matchesIdentity = (row2) => sameNativeOrder(target.identity, readNativeOrderIdentity2(row2.row, plan.symbol));
          const currentRoot = getActiveOpenOrdersScope2();
          let row = readCurrentSymbolOpenOrderRows(currentRoot, plan.symbol, plan, target.key).find(matchesIdentity);
          if (!row) {
            const completeRows = await loadAllCurrentSymbolOpenOrderRows(
              plan.symbol,
              plan,
              abortSignal,
              (count, total) => report(localizedText(
                `上限恢复：委托 ${count}/${total}`,
                `Releasing capacity: orders ${count}/${total}`
              ))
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
          const settled = ticket.result.then((confirmed) => {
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
            if (!clickDomTarget(row.cancelButton)) throw new Error("待撤订单按钮已失效");
            await waitForNativeCancelDispatch(ticket, () => report(localizedText(
              "单行撤单确认弹窗已打开",
              "Single-order cancellation dialog opened"
            )), abortSignal);
          } finally {
            if (!ticket.hasStarted) {
              ticket.noteFailure("no request observed");
              ticket.finish(false);
            }
          }
          if (!ticket.hasStarted) break;
        }
      } finally {
        try {
          await Promise.all(pending);
        } finally {
          activeCancelReceipts = null;
        }
      }
      checkScope();
      if (!releasedCount && unconfirmedCount) {
        const counts = /* @__PURE__ */ new Map();
        for (const reason of unconfirmedReasons) counts.set(reason, (counts.get(reason) ?? 0) + 1);
        const zhReasons = [...counts].map(([reason, count]) => `${count} 笔 ${reason}`).join("；");
        const enReasons = [...counts].map(([reason, count]) => `${count}× ${reason}`).join("; ");
        err("容量撤单均未确认", { symbol: plan.symbol, reasons: unconfirmedReasons });
        throw createTerminalLadderError(
          `未收到匹配的成功撤单回执，已停止本轮（${zhReasons}）`,
          `No matching successful cancellation receipt; this round stopped (${enReasons})`
        );
      }
      return { ok: true, releasedCount, cancelledCount, unconfirmedCount };
    }
    async function setHideOtherSymbolChecked(root, desiredChecked, symbol = getCurrentSymbol(), abortSignal = null) {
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
        const currentRoot = getActiveOpenOrdersScope2();
        const currentCheckbox = findHideOtherSymbolCheckbox(currentRoot);
        return getCheckboxCheckedState(currentCheckbox) === desiredChecked ? currentCheckbox : null;
      }, 1e3, abortSignal);
      return Boolean(updatedCheckbox) && isCurrentObservedSymbol(symbol);
    }
    async function ensureOpenOrdersLimitedToCurrentSymbol(root, symbol, abortSignal = null) {
      throwIfAborted(abortSignal);
      const checkbox = findHideOtherSymbolCheckbox(root);
      if (!checkbox) {
        return {
          ok: false,
          originalChecked: null
        };
      }
      const originalChecked = getCheckboxCheckedState(checkbox);
      if (originalChecked === null) {
        return {
          ok: false,
          originalChecked
        };
      }
      if (!originalChecked && !await setHideOtherSymbolChecked(
        root,
        true,
        symbol,
        abortSignal
      )) {
        return { ok: false, originalChecked };
      }
      const settledRoot = await waitForAccountOrdersState(() => {
        if (!isCurrentObservedSymbol(symbol)) return null;
        const currentRoot = getActiveOpenOrdersScope2();
        const currentCheckbox = findHideOtherSymbolCheckbox(currentRoot);
        const cancelAllButton = findCurrentSymbolCancelAllButton(currentRoot);
        return isCurrentSymbolOpenOrdersFilterReady({
          scopeText: readOpenOrdersScopeText2(currentRoot),
          symbol,
          filterChecked: getCheckboxCheckedState(currentCheckbox),
          cancelAllAvailable: Boolean(cancelAllButton)
        }) ? currentRoot : null;
      }, 1600, abortSignal);
      return {
        ok: Boolean(settledRoot) && isCurrentObservedSymbol(symbol),
        originalChecked
      };
    }
    async function restoreOpenOrdersSymbolFilter(root, originalChecked, symbol = getCurrentSymbol()) {
      if (originalChecked !== false) return true;
      return setHideOtherSymbolChecked(root, false, symbol);
    }
    function getVisibleDialogs() {
      return Array.from(document.querySelectorAll(
        '[role="dialog"], [class*="modal"], [class*="Modal"], [class*="popover"], [class*="Popover"], [class*="drawer"], [class*="Drawer"]'
      )).filter(isVisibleElement);
    }
    async function waitForDialogToClose(dialog, timeoutMs = ROW_CANCEL_DIALOG_CLOSE_TIMEOUT_MS, abortSignal = null) {
      return Boolean(await waitForDialogMutationState(
        document,
        () => !dialog.isConnected || !isVisibleElement(dialog) ? true : null,
        timeoutMs,
        abortSignal
      ));
    }
    const reportedCancelDialogBreaks = /* @__PURE__ */ new Set();
    const reportCancelDialogDependency = reportDependencyBreak("cancel-dialog");
    function reportCancelDialogBreak(reason, diagnostics) {
      if (reportedCancelDialogBreaks.has(reason)) return;
      reportedCancelDialogBreaks.add(reason);
      reportCancelDialogDependency({
        reason,
        detail: JSON.stringify(diagnostics)
      });
    }
    function createBinanceCancelAllDialogDecisionWatcher(symbol, options = null) {
      const { onConfirmed } = options || {};
      if (onConfirmed !== void 0 && typeof onConfirmed !== "function") {
        throw new Error("撤单确认回调无效");
      }
      const lifecycleController = new AbortController();
      const dialogSignal = createDialogMutationSignal(document);
      if (!dialogSignal) throw new Error("撤单确认弹窗状态无法观察，已停止");
      const watcher = {
        action: null,
        error: null,
        seenDialog: false,
        diagnostics: null,
        inspectDialog,
        dialogSignal
      };
      function inspectDialog() {
        const contract = findBinanceCancelAllDialog(document, isVisibleElement, symbol);
        if (!contract) {
          const sample = readCancelDialogDiagnostics(document, isVisibleElement, symbol);
          const previous = watcher.diagnostics;
          if (!previous || sample.actionCounts.some((action) => action.buttons > 0) || !previous.actionCounts.some((action) => action.buttons > 0) && sample.visibleCandidates > 0) {
            watcher.diagnostics = sample;
          }
        }
        return contract;
      }
      const recordResolvedAction = (action) => {
        if (!action || watcher.action) return;
        if (action === "confirmed") onConfirmed?.();
        watcher.action = action;
      };
      const recordAction = (eventTarget) => {
        const contract = inspectDialog();
        if (!contract) return;
        watcher.seenDialog = true;
        recordResolvedAction(classifyBinanceCancelAllDialogAction(contract, eventTarget));
      };
      const rejectInvalidDialogAction = (event, error) => {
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
        if (event.key !== "Escape" && event.key !== "Enter" && event.key !== " ") return;
        try {
          const contract = inspectDialog();
          if (!contract) return;
          watcher.seenDialog = true;
          const action = classifyBinanceCancelAllDialogKeyboardAction(
            contract,
            event.key,
            document.activeElement || event.target
          );
          recordResolvedAction(action);
        } catch (error) {
          rejectInvalidDialogAction(event, error);
        } finally {
          dialogSignal.notify();
        }
      };
      const handlePageHide = (event) => {
        if (!event.persisted) {
          lifecycleController.abort();
          dialogSignal.notify();
        }
      };
      document.addEventListener("click", handleClick, true);
      document.addEventListener("keydown", handleKeydown, true);
      window.addEventListener("pagehide", handlePageHide);
      return {
        watcher,
        lifecycleSignal: lifecycleController.signal,
        dispose() {
          document.removeEventListener("click", handleClick, true);
          document.removeEventListener("keydown", handleKeydown, true);
          window.removeEventListener("pagehide", handlePageHide);
          dialogSignal.dispose();
        }
      };
    }
    function ignoreOrderbookClicksAfterAutoConfirm() {
      orderbookClicksIgnoredUntil = performance.now() + AUTO_CONFIRM_CLICK_GUARD_MS;
    }
    async function waitForBinanceCancelAllDialogDecision(watcher, lifecycleSignal, onDialogSeen, { symbol, autoConfirm, abortSignal = null }) {
      const discoveryDeadline = Date.now() + CANCEL_DIALOG_DISCOVERY_TIMEOUT_MS;
      let reportedDialog = false;
      let autoConfirmed = false;
      const handleAbort = () => watcher.dialogSignal.notify();
      abortSignal?.addEventListener("abort", handleAbort, { once: true });
      try {
        while (true) {
          const observedVersion = watcher.dialogSignal.version;
          if (lifecycleSignal.aborted || abortSignal?.aborted && watcher.action !== "confirmed") {
            return { status: "aborted" };
          }
          if (watcher.error) throw watcher.error;
          const contract = watcher.inspectDialog();
          if (contract) {
            watcher.seenDialog = true;
            const confirming = autoConfirm && contract.namesContract && !autoConfirmed && watcher.action === null && !abortSignal?.aborted && !contract.confirmButton.disabled && contract.confirmButton.getAttribute("aria-disabled") !== "true" && isCurrentObservedSymbol(symbol);
            if (!reportedDialog || confirming) {
              reportedDialog = true;
              onDialogSeen(confirming);
            }
            if (confirming) {
              autoConfirmed = true;
              ignoreOrderbookClicksAfterAutoConfirm();
              contract.confirmButton.click();
              if (watcher.error === null && watcher.action !== "confirmed") return { status: "not_found" };
              continue;
            }
          }
          const status = resolveCancelDialogDecision({
            seenDialog: watcher.seenDialog,
            action: watcher.action,
            dialogVisible: Boolean(contract),
            aborted: lifecycleSignal.aborted || Boolean(abortSignal?.aborted) && watcher.action !== "confirmed",
            nowMs: Date.now(),
            discoveryDeadlineMs: discoveryDeadline
          });
          if (status !== "waiting") return { status };
          const remainingDiscoveryMs = watcher.seenDialog ? null : Math.max(0, discoveryDeadline - Date.now());
          const waitMs = !watcher.seenDialog ? Math.min(remainingDiscoveryMs, CANCEL_DIALOG_VISIBLE_POLL_MS) : remainingDiscoveryMs;
          await watcher.dialogSignal.waitForChange(observedVersion, waitMs);
        }
      } finally {
        abortSignal?.removeEventListener("abort", handleAbort);
      }
    }
    function getBinanceChartOrdersTarget2() {
      return getBinanceChartOrdersTarget(document);
    }
    function clearChartOrdersRecoveryRecord() {
      sessionStorage.removeItem(CHART_ORDERS_RECOVERY_STORAGE_KEY);
    }
    function readChartOrdersRecoveryRecord() {
      return parseChartOrdersRecoveryRecord(
        sessionStorage.getItem(CHART_ORDERS_RECOVERY_STORAGE_KEY),
        Date.now()
      );
    }
    function dispatchChartOrdersPointerEvents(element, eventTypes, relatedTarget = null) {
      for (const type of eventTypes) {
        element.dispatchEvent(new MouseEvent(type, {
          bubbles: type !== "mouseenter" && type !== "mouseleave",
          cancelable: true,
          composed: true,
          relatedTarget,
          view: window
        }));
      }
    }
    async function waitForBinanceChartOrdersPopover(target, expectedChecked = null) {
      const deadline = Date.now() + CHART_ORDERS_MENU_TIMEOUT_MS;
      while (Date.now() < deadline) {
        const current2 = findActiveBinanceChartOrdersPopover(
          document,
          target,
          isVisibleElement
        );
        if (current2 && (expectedChecked === null || current2.checked === expectedChecked)) {
          return current2;
        }
        await delay(CHART_ORDERS_MENU_POLL_MS);
      }
      const current = findActiveBinanceChartOrdersPopover(
        document,
        target,
        isVisibleElement
      );
      if (current && (expectedChecked === null || current.checked === expectedChecked)) {
        return current;
      }
      throw new Error(expectedChecked === null ? "图表“显示当前委托”菜单未打开" : `图表“显示当前委托”未切换为${expectedChecked ? "显示" : "隐藏"}`);
    }
    async function openBinanceChartOrdersPopover(target) {
      const currentTarget = getBinanceChartOrdersTarget2();
      assertSameBinanceChartOrdersTarget(target, currentTarget);
      dispatchChartOrdersPointerEvents(
        currentTarget.trigger,
        ["pointerover", "mouseover", "mouseenter"]
      );
      return waitForBinanceChartOrdersPopover(currentTarget);
    }
    async function closeBinanceChartOrdersPopover(target) {
      const currentTarget = getBinanceChartOrdersTarget2();
      assertSameBinanceChartOrdersTarget(target, currentTarget);
      const current = findActiveBinanceChartOrdersPopover(
        document,
        currentTarget,
        isVisibleElement
      );
      if (!current) return;
      dispatchChartOrdersPointerEvents(
        current.popover,
        ["pointerout", "mouseout", "mouseleave"],
        currentTarget.chartRoot
      );
      dispatchChartOrdersPointerEvents(
        currentTarget.trigger,
        ["pointerout", "mouseout", "mouseleave"],
        currentTarget.chartRoot
      );
      dispatchChartOrdersPointerEvents(
        currentTarget.chartRoot,
        ["pointerover", "mouseover", "mouseenter"],
        currentTarget.trigger
      );
      const deadline = Date.now() + CHART_ORDERS_MENU_TIMEOUT_MS;
      while (Date.now() < deadline) {
        if (!findActiveBinanceChartOrdersPopover(
          document,
          currentTarget,
          isVisibleElement
        )) return;
        await delay(CHART_ORDERS_MENU_POLL_MS);
      }
      if (findActiveBinanceChartOrdersPopover(
        document,
        currentTarget,
        isVisibleElement
      )) {
        throw new Error("图表“显示当前委托”菜单未关闭");
      }
    }
    async function toggleBinanceChartOrdersWithCoalescedSave(target, expectedChecked, expectDrawingEvents) {
      if (typeof expectDrawingEvents !== "boolean") {
        throw new Error("图表委托线保存参数异常");
      }
      let popoverCloseOutcomePromise = null;
      const coalescingOutcome = await afterTradingViewMarkerSaves(target.tradingViewApi, () => coalesceChartOrderVisibilitySaves(
        target.tradingViewApi,
        async () => {
          assertSameBinanceChartOrdersTarget(target, getBinanceChartOrdersTarget2());
          const current = findActiveBinanceChartOrdersPopover(document, target, isVisibleElement);
          if (!current || current.checked === expectedChecked) {
            throw new Error("Chart orders checkbox changed while waiting for marker saves");
          }
          current.checkbox.click();
          await waitForBinanceChartOrdersPopover(target, expectedChecked);
          popoverCloseOutcomePromise = closeBinanceChartOrdersPopover(target).then(
            () => null,
            (error) => error
          );
        },
        expectDrawingEvents ? {} : { eventDiscoveryTimeoutMs: 0 }
      )).then(
        (result2) => ({ result: result2, error: null }),
        (error) => ({ result: null, error })
      );
      const popoverCloseError = popoverCloseOutcomePromise ? await popoverCloseOutcomePromise : null;
      if (coalescingOutcome.error) throw coalescingOutcome.error;
      if (popoverCloseError) throw popoverCloseError;
      const { result } = coalescingOutcome;
      if (!result) return;
      log("图表当前委托保存已合并", {
        drawingEvents: result.drawingEventCount,
        saveRequests: result.saveRequestCount,
        fullSaves: result.fullSaveCount
      });
    }
    async function restoreLegacyHiddenBinanceChartOrders(target) {
      assertSameBinanceChartOrdersTarget(target, getBinanceChartOrdersTarget2());
      const current = await openBinanceChartOrdersPopover(target);
      if (!current.checked) {
        await toggleBinanceChartOrdersWithCoalescedSave(
          target,
          true,
          true
        );
      } else {
        await closeBinanceChartOrdersPopover(target);
      }
      clearChartOrdersRecoveryRecord();
    }
    async function recoverChartOrdersStateAfterReload() {
      const recovery = readChartOrdersRecoveryRecord();
      if (recovery.status === "missing") {
        chartOrdersRecoveryPendingAtStartup = false;
        return { status: "missing" };
      }
      if (recovery.status === "invalid") {
        emit("ERR", "图表当前委托恢复记录无效，未修改页面状态");
        clearChartOrdersRecoveryRecord();
        chartOrdersRecoveryPendingAtStartup = false;
        return { status: recovery.status };
      }
      const target = findBinanceChartOrdersTarget(document);
      if (!target) return { status: "target_not_ready" };
      await restoreLegacyHiddenBinanceChartOrders(target);
      chartOrdersRecoveryPendingAtStartup = false;
      chartOrdersRecoveryLastError = null;
      log("已恢复刷新前的图表当前委托显示状态");
      return { status: "restored" };
    }
    function scheduleChartOrdersRecovery() {
      if (!chartOrdersRecoveryPendingAtStartup || chartOrdersRecoveryTask || cancelCurrentSymbolOpenOrdersTask || document.hidden || !isFuturesTradingPage()) return;
      const task = recoverChartOrdersStateAfterReload();
      chartOrdersRecoveryTask = task;
      task.catch((error) => {
        const message = String(error?.message || error);
        if (message !== chartOrdersRecoveryLastError) {
          chartOrdersRecoveryLastError = message;
          emit("ERR", "恢复刷新前的图表当前委托显示失败", error);
        }
      }).finally(() => {
        if (chartOrdersRecoveryTask === task) chartOrdersRecoveryTask = null;
      });
    }
    async function runCancelCurrentSymbolOpenOrders(symbol, options = null) {
      const {
        waitUntilCleared = false,
        abortSignal = null,
        onStatus = null
      } = options || {};
      const reportStatus = onStatus || setLadderStatus;
      if (abortSignal?.aborted) return { ok: false, status: "aborted" };
      const currentSymbol = getCurrentSymbol();
      if (currentSymbol !== symbol) {
        const clickedBaseAsset = formatStatusBaseAsset(symbol);
        const currentBaseAsset = currentSymbol ? formatStatusBaseAsset(currentSymbol) : "未知";
        const message = `撤单未执行：交易对已变化，点击时 ${clickedBaseAsset}，当前 ${currentBaseAsset}`;
        reportStatus(message);
        return { ok: false, status: "symbol_changed", message };
      }
      if (!isCurrentObservedSymbol(symbol)) {
        const message = "交易对正在切换";
        reportStatus(message);
        return { ok: false, status: "symbol_changing", message };
      }
      const unlistedSubmissions = getSubmissionsAwaitingList(symbol);
      const unknownSubmissions = recentLadderSubmissions.filter((submission) => submission.expectation?.symbol === symbol && isLadderSubmissionOutcomeUnknown(submission));
      const concludeNoOrders = () => {
        if ([...unlistedSubmissions, ...unknownSubmissions].every(hasLadderSubmissionEnded)) {
          reportStatus(localizedText("当前交易对无基础单", "No basic orders for this symbol"));
          return { ok: true, status: "no_orders" };
        }
        const message = localizedText(
          "刚提交的订单未出现在当前委托，结果未确认，请核对当前委托和历史成交",
          "A just-submitted order is not listed; outcome unconfirmed; check Open Orders and Trade History"
        );
        reportStatus(message);
        return { ok: false, status: "list_not_confirmed", message };
      };
      if (getOpenOrdersTabCount() === 0 && unlistedSubmissions.length > 0) {
        try {
          await waitForAccountOrdersState(
            () => getOpenOrdersTabCount() !== 0 || !isSubmittedOrderAwaitingList(symbol),
            SUBMITTED_ORDER_LISTING_TIMEOUT_MS,
            abortSignal
          );
        } catch (error) {
          if (abortSignal?.aborted) return { ok: false, status: "aborted" };
          throw error;
        }
        if (!isCurrentObservedSymbol(symbol)) {
          const message = "读取挂单时交易对已变化";
          reportStatus(message);
          return { ok: false, status: "symbol_changed", message };
        }
      }
      if (abortSignal?.aborted) return { ok: false, status: "aborted" };
      if (getOpenOrdersTabCount() === 0) return concludeNoOrders();
      const previousAccountOrdersTabIdentity = getAccountOrdersTabIdentity2(findSelectedAccountOrdersTab2());
      let openOrdersScope = null;
      let previousOpenOrdersSubTabIdentity = null;
      let symbolFilterOriginalChecked = null;
      let restoreTemporaryUiState = true;
      let chartRemovalSaveController = null;
      let successStatusMessage = null;
      const armChartSaveCoalescing = () => {
        try {
          if (chartRemovalSaveController) {
            throw new Error("撤单图表保存合并已启动");
          }
          const target = findBinanceTradingViewTarget(document);
          if (!target) throw new Error("未找到图表保存接口");
          continuousChartSaveController?.releaseSaveChart();
          chartRemovalSaveController = createTradingViewRemovalSaveController(
            target.tradingViewApi
          );
        } catch (error) {
          error.name = "ChartSaveCoalescingError";
          throw error;
        }
      };
      const finishChartSaveCoalescing = async () => {
        if (!chartRemovalSaveController) return;
        const controller = chartRemovalSaveController;
        chartRemovalSaveController = null;
        const result = await controller.finish();
        log("撤单图表保存已合并", result);
      };
      try {
        const tabReady = await activateOpenOrdersTab(abortSignal);
        if (abortSignal?.aborted) return { ok: false, status: "aborted" };
        if (!isCurrentObservedSymbol(symbol)) {
          const message = "打开当前委托时交易对已变化";
          reportStatus(message);
          return { ok: false, status: "symbol_changed", message };
        }
        if (!tabReady) {
          const message = "未能打开当前委托";
          reportStatus(message);
          return { ok: false, status: "tab_not_ready", message };
        }
        openOrdersScope = await waitForActiveOpenOrdersScope(abortSignal);
        if (abortSignal?.aborted) return { ok: false, status: "aborted" };
        if (!openOrdersScope || !isCurrentObservedSymbol(symbol)) {
          const message = "未找到当前委托面板";
          reportStatus(message);
          return { ok: false, status: "scope_not_found", message };
        }
        const basicSubTabState = await activateOpenOrdersBasicSubTab(openOrdersScope, abortSignal);
        previousOpenOrdersSubTabIdentity = basicSubTabState.previousSubTabIdentity;
        if (abortSignal?.aborted) return { ok: false, status: "aborted" };
        if (!basicSubTabState.ready || !isCurrentObservedSymbol(symbol)) {
          const message = "未找到当前委托基础单";
          reportStatus(message);
          return { ok: false, status: "basic_tab_not_ready", message };
        }
        openOrdersScope = await waitForActiveOpenOrdersScope(abortSignal);
        if (abortSignal?.aborted) return { ok: false, status: "aborted" };
        if (!openOrdersScope || !isCurrentObservedSymbol(symbol)) {
          const message = "未找到当前委托面板";
          reportStatus(message);
          return { ok: false, status: "scope_not_found", message };
        }
        const symbolFilter = await ensureOpenOrdersLimitedToCurrentSymbol(openOrdersScope, symbol, abortSignal);
        symbolFilterOriginalChecked = symbolFilter.originalChecked;
        if (abortSignal?.aborted) return { ok: false, status: "aborted" };
        if (!symbolFilter.ok || !isCurrentObservedSymbol(symbol)) {
          const message = "未确认仅显示当前交易对挂单";
          reportStatus(message);
          return { ok: false, status: "symbol_filter_not_confirmed", message };
        }
        openOrdersScope = await waitForActiveOpenOrdersScope(abortSignal);
        if (abortSignal?.aborted) return { ok: false, status: "aborted" };
        if (!openOrdersScope || !isCurrentObservedSymbol(symbol)) {
          const message = "未找到当前委托面板";
          reportStatus(message);
          return { ok: false, status: "scope_not_found", message };
        }
        const openOrdersEvidence = await waitForCurrentSymbolOpenOrders(symbol, abortSignal);
        if (abortSignal?.aborted) return { ok: false, status: "aborted" };
        if (!isCurrentObservedSymbol(symbol)) {
          const message = "读取挂单时交易对已变化";
          reportStatus(message);
          return { ok: false, status: "symbol_changed", message };
        }
        const evidenceScope = getActiveOpenOrdersScope2();
        if (!evidenceScope || !isOpenOrdersBasicSubTabSelected(evidenceScope)) {
          const message = "读取挂单时当前委托已离开基础单";
          reportStatus(message);
          return { ok: false, status: "basic_tab_not_ready", message };
        }
        if (openOrdersEvidence.hasOrders === null) {
          const message = "读取挂单时未确认当前委托列表已加载完成";
          reportStatus(message);
          return { ok: false, status: "list_not_confirmed", message };
        }
        if (!openOrdersEvidence.hasOrders) return concludeNoOrders();
        let cancelAllButton = openOrdersEvidence.cancelAllButton;
        if (!cancelAllButton) {
          const message = "未找到当前委托的全撤按钮";
          reportStatus(message);
          return { ok: false, status: "cancel_button_not_found", message };
        }
        if (!isCurrentObservedSymbol(symbol)) {
          const message = "撤单前交易对已变化";
          reportStatus(message);
          return { ok: false, status: "symbol_changed", message };
        }
        cancelCurrentSymbolOpenOrdersBlocksLadderActions = true;
        scheduleRenderPanel();
        openOrdersScope = await waitForActiveOpenOrdersScope(abortSignal);
        if (abortSignal?.aborted) return { ok: false, status: "aborted" };
        if (!openOrdersScope || !isCurrentObservedSymbol(symbol)) {
          const message = "准备撤单时未找到当前委托面板";
          reportStatus(message);
          return { ok: false, status: "scope_not_found", message };
        }
        if (!isOpenOrdersScopeConfirmedForSymbol(openOrdersScope, symbol)) {
          const message = "准备撤单时未确认仅显示当前交易对挂单";
          reportStatus(message);
          return { ok: false, status: "symbol_filter_not_confirmed", message };
        }
        if (!isOpenOrdersBasicSubTabSelected(openOrdersScope)) {
          const message = "准备撤单时当前委托已离开基础单";
          reportStatus(message);
          return { ok: false, status: "basic_tab_not_ready", message };
        }
        cancelAllButton = findCurrentSymbolCancelAllButton(openOrdersScope);
        if (!cancelAllButton) {
          const message = "准备撤单时未找到全撤按钮";
          reportStatus(message);
          return { ok: false, status: "cancel_button_not_found", message };
        }
        const saveTarget = findBinanceTradingViewTarget(document);
        if (saveTarget) {
          await afterTradingViewMarkerSaves(
            saveTarget.tradingViewApi,
            () => {
            },
            abortSignal ? { signal: abortSignal } : void 0
          );
        }
        if (abortSignal?.aborted) return { ok: false, status: "aborted" };
        if (!isCurrentObservedSymbol(symbol)) {
          throw new Error("Symbol changed while waiting for chart marker saves");
        }
        openOrdersScope = await waitForActiveOpenOrdersScope(abortSignal);
        if (abortSignal?.aborted) return { ok: false, status: "aborted" };
        if (!isCurrentObservedSymbol(symbol) || !openOrdersScope || !isOpenOrdersScopeConfirmedForSymbol(openOrdersScope, symbol)) {
          throw new Error("Current-symbol orders scope changed while waiting for chart marker saves");
        }
        if (!isOpenOrdersBasicSubTabSelected(openOrdersScope)) {
          const message = "准备撤单时当前委托已离开基础单";
          reportStatus(message);
          return { ok: false, status: "basic_tab_not_ready", message };
        }
        cancelAllButton = findCurrentSymbolCancelAllButton(openOrdersScope);
        if (!cancelAllButton) throw new Error("Cancel control changed while waiting for chart marker saves");
        if (abortSignal?.aborted) return { ok: false, status: "aborted" };
        const dialogDecisionWatcher = createBinanceCancelAllDialogDecisionWatcher(symbol, {
          onConfirmed: armChartSaveCoalescing
        });
        let dialogDecision;
        try {
          cancelAllButton.click();
          dialogDecision = await waitForBinanceCancelAllDialogDecision(
            dialogDecisionWatcher.watcher,
            dialogDecisionWatcher.lifecycleSignal,
            (confirming) => reportStatus(confirming ? localizedText("正在撤单", "Cancelling orders") : localizedText("撤单确认弹窗已打开", "Cancellation confirmation opened")),
            { symbol, autoConfirm: options?.autoConfirm === true, abortSignal }
          );
        } catch (error) {
          restoreTemporaryUiState = false;
          const chartSaveSetupFailed = error?.name === "ChartSaveCoalescingError";
          if (!chartSaveSetupFailed) reportCancelDialogBreak("dialog-structure", readCancelDialogDiagnostics(document, isVisibleElement, symbol));
          emit("ERR", chartSaveSetupFailed ? "撤单图表保存合并启动失败" : "币安撤单确认弹窗结构异常", error);
          const message = chartSaveSetupFailed ? "未能准备撤单图表保存，未执行撤单" : "撤单确认弹窗结构异常，未执行弹窗操作";
          reportStatus(message);
          return {
            ok: false,
            status: chartSaveSetupFailed ? "chart_save_not_ready" : "dialog_contract_invalid",
            message
          };
        } finally {
          dialogDecisionWatcher.dispose();
        }
        if (dialogDecision.status === "aborted") {
          if (abortSignal?.aborted) {
            restoreTemporaryUiState = getVisibleDialogs().length === 0;
            return { ok: false, status: "aborted" };
          }
          restoreTemporaryUiState = false;
          const interruptedBaseAsset = formatStatusBaseAsset(symbol);
          const message = `原交易对 ${interruptedBaseAsset} 页面已离开，撤单确认跟踪已停止`;
          reportStatus(message);
          return { ok: false, status: "aborted", message };
        }
        if (!isCurrentObservedSymbol(symbol)) {
          const message = "确认撤单前交易对已变化";
          reportStatus(message);
          return { ok: false, status: "symbol_changed", message };
        }
        if (dialogDecision.status === "not_found") {
          reportCancelDialogBreak("dialog-not-observed", dialogDecisionWatcher.watcher.diagnostics);
          const message = "未识别到撤单确认弹窗，无法确认撤单结果，请核对当前委托";
          reportStatus(message);
          return { ok: false, status: "dialog_not_found", message };
        }
        if (dialogDecision.status === "cancelled") {
          const message = "撤单已取消";
          successStatusMessage = message;
          return { ok: false, status: "cancelled", message };
        }
        waitForTradeUiMutation({ timeoutMs: 800 });
        reportStatus(localizedText("撤单已确认，等待挂单清空", "Cancellation confirmed; waiting for open orders to clear"));
        openOrdersScope = await waitForActiveOpenOrdersScope();
        if (!openOrdersScope || !isCurrentObservedSymbol(symbol)) {
          const message = "未找到当前委托面板";
          reportStatus(message);
          return { ok: false, status: "scope_not_found", message };
        }
        const clearResult = await waitForCurrentSymbolOpenOrdersCleared(openOrdersScope, symbol);
        openOrdersScope = clearResult.root || openOrdersScope;
        if (!clearResult.ok) {
          if (clearResult.status === "symbol_changed") {
            const message2 = "等待撤单完成时交易对已变化";
            reportStatus(message2);
            return { ok: false, status: "symbol_changed", message: message2 };
          }
          if (clearResult.status === "scope_not_found") {
            const message2 = `等待撤单完成时未找到当前委托面板（${describeMissingOpenOrdersScope2(clearResult.missingScope)}）`;
            reportStatus(message2);
            return { ok: false, status: "scope_not_found", message: message2 };
          }
          if (clearResult.status === "symbol_filter_not_confirmed") {
            const message2 = "等待撤单完成时未确认仅显示当前交易对挂单";
            reportStatus(message2);
            return { ok: false, status: "symbol_filter_not_confirmed", message: message2 };
          }
          if (clearResult.status === "basic_tab_not_ready") {
            const message2 = "等待撤单完成时当前委托已离开基础单";
            reportStatus(message2);
            return { ok: false, status: "basic_tab_not_ready", message: message2 };
          }
          if (clearResult.status === "list_not_confirmed") {
            const message2 = "等待撤单完成时未确认当前委托列表已加载完成";
            reportStatus(message2);
            return { ok: false, status: "list_not_confirmed", message: message2 };
          }
          const message = waitUntilCleared ? "当前交易对挂单仍存在，已停止重新挂单" : "当前交易对挂单仍存在，撤单未完成";
          reportStatus(message);
          return { ok: false, status: "not_cleared", message };
        }
        successStatusMessage = waitUntilCleared ? "原挂单已撤，继续阶梯挂单" : "撤单已完成";
        return { ok: true, status: "cleared" };
      } catch (error) {
        if (abortSignal?.aborted) return { ok: false, status: "aborted" };
        throw error;
      } finally {
        let chartSaveCoalescingSucceeded = true;
        try {
          await finishChartSaveCoalescing();
        } catch (error) {
          chartSaveCoalescingSucceeded = false;
          emit("ERR", "撤单图表保存合并失败", error);
          reportStatus(localizedText("撤单已执行，但图表保存合并失败", "Cancellation executed, but chart-save coalescing failed"));
        }
        let temporaryUiRestoreSucceeded = true;
        if (restoreTemporaryUiState && isCurrentObservedSymbol(symbol)) {
          openOrdersScope = await waitForActiveOpenOrdersScope();
          let basicStillSelected = Boolean(openOrdersScope) && isOpenOrdersBasicSubTabSelected(openOrdersScope);
          if (openOrdersScope && symbolFilterOriginalChecked === false) {
            const restored = await restoreOpenOrdersSymbolFilter(openOrdersScope, symbolFilterOriginalChecked, symbol);
            if (!restored) {
              temporaryUiRestoreSucceeded = false;
              reportStatus(localizedText("未能恢复隐藏其他合约状态", "Could not restore Hide Other Symbols"));
            }
          }
          const scopeAfterFilterRestore = getActiveOpenOrdersScope2();
          basicStillSelected = basicStillSelected && Boolean(scopeAfterFilterRestore) && isOpenOrdersBasicSubTabSelected(scopeAfterFilterRestore);
          if (previousOpenOrdersSubTabIdentity && basicStillSelected) {
            temporaryUiRestoreSucceeded = await restoreOpenOrdersSubTab(previousOpenOrdersSubTabIdentity, symbol) && temporaryUiRestoreSucceeded;
          }
          if (isCurrentObservedSymbol(symbol)) {
            temporaryUiRestoreSucceeded = await restoreAccountOrdersTab(previousAccountOrdersTabIdentity, symbol) && temporaryUiRestoreSucceeded;
          }
        }
        if (restoreTemporaryUiState && isCurrentObservedSymbol(symbol) && chartSaveCoalescingSucceeded && temporaryUiRestoreSucceeded && successStatusMessage) {
          reportStatus(successStatusMessage);
        }
      }
    }
    function findOpenOrdersConditionalSubTab2(root) {
      return findOpenOrdersConditionalSubTab(root, { isVisibleElement });
    }
    function isOpenOrdersConditionalSubTabSelected(root) {
      return findOpenOrdersConditionalSubTab2(root)?.getAttribute("aria-selected") === "true";
    }
    function hasConditionalCancelScope(symbol) {
      if (!isCurrentObservedSymbol(symbol) || getVisibleDialogs().length) return false;
      const root = getActiveOpenOrdersScope2();
      return Boolean(root && isOpenOrdersConditionalSubTabSelected(root) && getCheckboxCheckedState(findHideOtherSymbolCheckbox(root)) === true);
    }
    function readConditionalQuantityRows(symbol) {
      const baseAsset = formatStatusBaseAsset(symbol);
      const rows = [];
      for (const row of readOpenOrderRowElements(getActiveOpenOrdersScope2())) {
        const cells = findOpenOrderRowCells(row).map(getNormalizedText2);
        if (!isOpenOrderRowCurrentSymbol(cells[1], symbol)) continue;
        const kind = classifyConditionalRow(cells, baseAsset, BINANCE_PAGE_TEXT.accountOrders.closePositionQuantity);
        if (kind === null) {
          throw Object.assign(new Error(`Unreadable Conditional row: ${cells.join(" | ")}`), {
            statusText: localizedText("无法识别条件委托行，已停止撤单", "A Conditional row could not be read; cancellation stopped")
          });
        }
        if (kind === "quantity") rows.push(row);
      }
      return rows;
    }
    async function activateOpenOrdersConditionalSubTab(root) {
      const previousSubTabIdentity = getOpenOrdersSubTabIdentity2(findSelectedOpenOrdersSubTab2(root));
      const conditionalTab = findOpenOrdersConditionalSubTab2(root);
      if (!conditionalTab) return { ready: false, previousSubTabIdentity };
      if (conditionalTab.getAttribute("aria-selected") === "true") return { ready: true, previousSubTabIdentity };
      conditionalTab.click();
      const selected = await waitForAccountOrdersState(() => {
        const scope = getActiveOpenOrdersScope2();
        return scope && isOpenOrdersConditionalSubTabSelected(scope) ? scope : null;
      }, 2200);
      return { ready: Boolean(selected), previousSubTabIdentity };
    }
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
            interference ?? (interference = reason);
          }
        },
        onAdmitted(algoId, request) {
          const receipt = request.then(
            (response) => response.clone().json().then(
              (payload) => ({ status: response.status, payload }),
              (error) => ({ status: response.status, payload: null, error: `unreadable response ${error?.name}` })
            ),
            (error) => ({ status: null, payload: null, error: `no response ${error?.name}` })
          );
          if (click && !click.hasStarted) {
            click.hasStarted = true;
            click.resolve({ admitted: true, algoId, receipt });
          } else {
            interference ?? (interference = `algoId ${algoId} was sent without this batch's click`);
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
        }
      };
      return batch;
    }
    async function runCancelCurrentSymbolConditionalOrders(symbol) {
      const stop = (statusText, status = "conditional_failed") => ({ ok: false, status, message: statusText });
      const { cancellable, keptCount } = readCancellableConditionalOrders(
        await fetchUsdtRebalanceBapi("/bapi/futures/v1/private/future/order/open-algo-order", {
          method: "POST",
          body: { algoType: "CONDITIONAL" },
          label: "Conditional orders",
          timeoutMs: ACCOUNT_READ_TIMEOUT_MS
        }),
        symbol
      );
      if (!cancellable.length) return { ok: true, status: "no_conditional", cancelledCount: 0, keptCount };
      if (!isCurrentObservedSymbol(symbol)) {
        return stop(localizedText("读取条件委托时交易对已变化", "Symbol changed while reading conditional orders"));
      }
      cancelCurrentSymbolOpenOrdersBlocksLadderActions = true;
      scheduleRenderPanel();
      const previousAccountOrdersTabIdentity = getAccountOrdersTabIdentity2(findSelectedAccountOrdersTab2());
      let previousSubTabIdentity = null;
      let symbolFilterOriginalChecked = null;
      const batch = createConditionalCancelBatch(cancellable.map((order) => order.algoId));
      let unresolvedClick = false;
      const confirmedAlgoIds = [];
      activeConditionalCancelBatch = batch;
      try {
        if (!await activateOpenOrdersTab()) return stop(localizedText("未能打开当前委托", "Could not open Open Orders"));
        let scope = await waitForActiveOpenOrdersScope();
        if (!scope) return stop(localizedText("未找到当前委托面板", "Open Orders panel not found"));
        const subTab = await activateOpenOrdersConditionalSubTab(scope);
        previousSubTabIdentity = subTab.previousSubTabIdentity;
        if (!subTab.ready) return stop(localizedText("未找到当前委托条件委托", "Conditional Open Orders tab not found"));
        scope = await waitForActiveOpenOrdersScope();
        const symbolFilter = scope ? await ensureOpenOrdersLimitedToCurrentSymbol(scope, symbol) : { ok: false, originalChecked: null };
        symbolFilterOriginalChecked = symbolFilter.originalChecked;
        if (!symbolFilter.ok) return stop(localizedText("未确认仅显示当前交易对挂单", "Could not confirm that only this symbol is shown"));
        const listed = await waitForAccountOrdersState(() => hasConditionalCancelScope(symbol) && readConditionalQuantityRows(symbol).length === cancellable.length, 2200);
        if (!listed) {
          return stop(localizedText(
            "条件委托列表与接口数据不一致，已停止撤单",
            "The Conditional list does not match Binance's data; cancellation stopped"
          ));
        }
        for (let index = 0; index < cancellable.length; index += 1) {
          if (!hasConditionalCancelScope(symbol) || batch.interference) {
            return stop(localizedText(
              `条件委托撤单期间页面范围或请求已变化，已停止${batch.interference ? `（${batch.interference}）` : ""}`,
              `Conditional cancellation stopped: the page scope or its requests changed${batch.interference ? ` (${batch.interference})` : ""}`
            ));
          }
          const rows = readConditionalQuantityRows(symbol);
          const target = rows.length ? findOpenOrderRowCancelButton(rows[0]) : null;
          if (!target) {
            return stop(localizedText("未找到条件委托的撤销按钮，已停止", "A Conditional row's cancel control was not found; stopped"));
          }
          const ticket = batch.expectClick();
          unresolvedClick = true;
          let dialogShown = false;
          if (!clickDomTarget(target)) {
            batch.endClick();
            unresolvedClick = false;
            return stop(localizedText("条件委托撤销按钮点击失败，已停止", "Clicking a Conditional row's cancel control failed; stopped"));
          }
          await waitForNativeCancelDispatch(ticket, () => {
            dialogShown = true;
            setLadderStatus(localizedText("条件委托撤单确认弹窗已打开", "Conditional cancellation dialog opened"));
          }, null);
          batch.endClick();
          if (!ticket.hasStarted && dialogShown) {
            return stop(localizedText("条件委托撤单弹窗已关闭，未撤单，已停止", "The conditional cancellation dialog closed without cancelling; stopped"));
          }
          if (!ticket.hasStarted) {
            reportDependencyBreak("conditional-cancel")({
              reason: "no-request",
              detail: `A Conditional row's ${BINANCE_PAGE_TEXT.accountOrders.rowCancel[0]} click sent no fetch to ${CONDITIONAL_CANCEL_PATH}`
            });
            return stop(localizedText("条件委托撤销点击后未发出撤单请求，已停止", "A Conditional cancel click sent no request; stopped"));
          }
          unresolvedClick = false;
          const outcome = await ticket.started;
          if (!outcome.admitted) {
            return stop(localizedText(
              `条件委托撤单请求不在可撤范围内，已停止（${outcome.reason}）`,
              `A Conditional cancel request was outside the allowed orders; stopped (${outcome.reason})`
            ));
          }
          let timer;
          const response = await Promise.race([
            outcome.receipt,
            new Promise((resolve) => {
              timer = setTimeout(() => resolve(null), LADDER_SUBMIT_RESPONSE_TIMEOUT_MS);
            })
          ]).finally(() => clearTimeout(timer));
          if (!response || !isConditionalCancelConfirmed(response.status, response.payload, outcome.algoId)) {
            const detail = response === null ? "response timeout" : response.error ? response.error : `HTTP ${response.status} code ${response.payload?.code} ${response.payload?.message ?? response.payload?.data?.msg ?? ""}`.trim();
            return stop(localizedText(`条件委托撤单未确认，已停止（${detail}）`, `A Conditional cancellation was not confirmed; stopped (${detail})`));
          }
          confirmedAlgoIds.push(outcome.algoId);
          const remaining = cancellable.length - confirmedAlgoIds.length;
          setLadderStatus(localizedText(
            `正在撤条件委托 ${confirmedAlgoIds.length}/${cancellable.length}`,
            `Cancelling conditional orders ${confirmedAlgoIds.length}/${cancellable.length}`
          ));
          const rowLeft = await waitForAccountOrdersState(() => hasConditionalCancelScope(symbol) && readConditionalQuantityRows(symbol).length <= remaining ? true : null, 2200);
          if (!rowLeft) {
            return stop(localizedText("已撤条件委托仍在列表中，已停止", "A cancelled conditional order is still listed; stopped"));
          }
        }
        let listedAfter = null;
        const deadline = Date.now() + 3e3;
        while (true) {
          const payload = await fetchUsdtRebalanceBapi("/bapi/futures/v1/private/future/order/open-algo-order", {
            method: "POST",
            body: { algoType: "CONDITIONAL" },
            label: "Conditional orders",
            timeoutMs: ACCOUNT_READ_TIMEOUT_MS
          });
          const open = new Set(readCancellableConditionalOrders(payload, symbol).cancellable.map((order) => order.algoId));
          listedAfter = confirmedAlgoIds.filter((algoId) => open.has(algoId));
          if (!listedAfter.length || Date.now() >= deadline) break;
          await delay(500);
        }
        if (listedAfter.length) {
          return stop(localizedText(
            `已撤条件委托仍在接口列表中：${listedAfter.join(", ")}`,
            `Cancelled conditional orders are still listed by Binance: ${listedAfter.join(", ")}`
          ));
        }
        return { ok: true, status: "conditional_cleared", cancelledCount: confirmedAlgoIds.length, keptCount };
      } catch (error) {
        if (error?.statusText) return stop(error.statusText);
        throw error;
      } finally {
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
          const scopeAfterFilterRestore = getActiveOpenOrdersScope2();
          conditionalStillSelected = conditionalStillSelected && Boolean(scopeAfterFilterRestore) && isOpenOrdersConditionalSubTabSelected(scopeAfterFilterRestore);
          if (previousSubTabIdentity && conditionalStillSelected) {
            restored = await restoreOpenOrdersSubTab(previousSubTabIdentity, symbol) && restored;
          }
          restored = await restoreAccountOrdersTab(previousAccountOrdersTabIdentity, symbol) && restored;
          if (!restored) {
            err("Option 撤条件委托后未能恢复当前委托的页面状态");
          }
        }
      }
    }
    async function cancelCurrentSymbolOpenOrders(options = null) {
      const symbol = getCurrentSymbol();
      if (!isCurrentObservedSymbol(symbol)) {
        const message = "交易对正在切换";
        setLadderStatus(message);
        return { ok: false, status: "symbol_changing", message };
      }
      setLadderCancelFailure(null);
      let failure = null;
      try {
        const result = await withAccountOperationLock("shared", () => runCancelWithAccountLock(symbol, options));
        if (!result.ok && result.status !== "cancelled") failure = result.message;
        return result;
      } catch (error) {
        failure = error.message;
        throw error;
      } finally {
        if (failure !== null && (ladderTask || continuousLadderTask)) {
          setLadderCancelFailure({
            symbol,
            text: combineLocalizedText([PANEL_COPY.cancelBesideLadderFailed, localizeKnownUiStatus(failure)], "：")
          });
        }
      }
    }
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
    async function pauseLadderForPendingCancel(progress, abortSignal) {
      const cancellation = await waitForPromiseOrAbort(
        startPendingLadderCancel().catch(() => null),
        abortSignal
      );
      const cleared = cancellation?.status === "cleared";
      if (cleared) releaseLadderMakers(progress);
      return cleared;
    }
    async function runCancelWithAccountLock(symbol, options = null) {
      if (cancelCurrentSymbolOpenOrdersTask) return cancelCurrentSymbolOpenOrdersTask;
      if (singleOrderTask) {
        return { ok: false, status: "single_order_running", message: "单击下单处理中" };
      }
      if (pendingLadderCancel) return pendingLadderCancel.promise;
      if (ladderTask) return queueLadderCancel(symbol, options);
      return runCancelTask(symbol, options);
    }
    async function runCancelCurrentSymbolOrders(symbol, request) {
      const basic = await runCancelCurrentSymbolOpenOrders(symbol, request);
      if (!request.includeConditional || !["cleared", "no_orders"].includes(basic.status)) return basic;
      let conditional;
      try {
        conditional = await runCancelCurrentSymbolConditionalOrders(symbol);
      } catch (error) {
        err("Option 撤条件委托失败:", error);
        const reason = error?.name === "AbortError" ? "Binance 请求超时" : error?.message || String(error);
        conditional = {
          ok: false,
          message: combineLocalizedText([
            localizedText("撤条件委托失败", "Conditional cancellation failed"),
            localizeKnownUiStatus(reason)
          ], "：")
        };
      }
      if (!conditional.ok) {
        setLadderStatus(conditional.message);
        return { ...basic, ok: false, message: conditional.message, conditional };
      }
      setLadderStatus(formatOptionCancelStatus({
        basicCleared: basic.status === "cleared",
        cancelledCount: conditional.cancelledCount,
        keptCount: conditional.keptCount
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
        showNoOrdersFeedback: options?.showNoOrdersFeedback !== false
      };
      const submissions = waitForLadderSubmissionsInFlight();
      const task = submissions ? submissions.then(() => runCancelCurrentSymbolOrders(symbol, request)) : runCancelCurrentSymbolOrders(symbol, request);
      cancelCurrentSymbolOpenOrdersTask = task;
      scheduleRenderPanel();
      try {
        const result = await task;
        if (request.showNoOrdersFeedback && result?.status === "no_orders" && result.ok && !result.conditional?.cancelledCount) {
          showCancelNoOrdersFeedback();
        }
        return result;
      } finally {
        if (cancelCurrentSymbolOpenOrdersTask === task) {
          cancelCurrentSymbolOpenOrdersTask = null;
          cancelCurrentSymbolOpenOrdersBlocksLadderActions = false;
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
    async function clearCloseOrdersOverPosition(plan, rows, progress, setExecutionStatus, abortSignal, onDispatch, confirmedCancelledOrders) {
      const root = getActiveOpenOrdersScope2();
      const view = readNativeOpenOrderWindow(root, plan.symbol);
      if (!view?.complete || view.data.filter((item) => item?.symbol === plan.symbol).length !== readCurrentSymbolOpenOrderRows(root, plan.symbol).length) {
        reportOpenOrderListShape(root, "close-order sum");
        throw new Error("当前委托列表与原生数据不一致，已停止撤单");
      }
      const seenIds = /* @__PURE__ */ new Set();
      const candidates = /* @__PURE__ */ new Map();
      let occupiedQty = "0";
      for (const row of rows) {
        const target = readNativeReplacementOrder2(row.row, plan.symbol);
        const id = String(target.orderId);
        if (seenIds.has(id)) throw new Error("待撤挂单包含重复订单编号，已停止撤单");
        seenIds.add(id);
        if (!isPositiveDecimalString(target.remainingQty)) continue;
        if (recentTerminalOrders.some((frame) => isOrderEndEvidence(frame, target, target))) continue;
        candidates.set(id, { key: id, price: row.price, target });
        occupiedQty = addDecimalStrings(occupiedQty, target.remainingQty);
      }
      if (!candidates.size) return { ok: true, status: "fits" };
      const { positionQty } = await throwIfClosePositionCompleted(plan, abortSignal);
      throwIfAborted(abortSignal);
      assertLadderExecutionContext(plan);
      const reservedQty = addDecimalStrings(occupiedQty, plan.totalQty);
      if (compareDecimalStrings(reservedQty, positionQty) <= 0) return { ok: true, status: "fits" };
      const requiredQty = subtractDecimalStrings(reservedQty, positionQty);
      const ranked = selectFarthestOpenOrders(
        [...candidates.values()],
        readOpenOrdersDistanceReferencePrice(),
        candidates.size
      );
      const targets = [];
      let selectedQty = "0";
      for (const { target } of ranked) {
        targets.push(target);
        selectedQty = addDecimalStrings(selectedQty, target.remainingQty);
        if (compareDecimalStrings(selectedQty, requiredQty) >= 0) break;
      }
      const detail = localizedText(
        `已有同向平仓挂单占用可平数量，先撤销距当前价最远的 ${targets.length} 笔`,
        `Existing close orders reserve the position; cancelling the ${targets.length} farthest first`
      );
      setExecutionStatus(combineLocalizedText([plan.spec.statusLabel, detail], "："), detail);
      onDispatch();
      const cancellation = await cancelOpenOrderRowsForPlan(targets, plan, progress, setExecutionStatus, abortSignal, {
        strategy: "close_orders_over_position",
        cancelTargetQty: compareDecimalStrings(selectedQty, requiredQty) >= 0 ? requiredQty : selectedQty,
        confirmedCancelledOrders
      });
      throwIfAborted(abortSignal);
      return { ok: true, status: cancellation?.targetLeftList ? "target_left_list" : "rows_cleared" };
    }
    async function cancelCurrentSymbolOpenOrdersForPlan(plan, progress, setExecutionStatus, abortSignal = null, options = null) {
      throwIfAborted(abortSignal);
      const setPlanStepStatus = (message) => {
        const localizedMessage = localizeKnownUiStatus(message);
        setExecutionStatus(
          combineLocalizedText([plan.spec.statusLabel, localizedMessage], "："),
          localizedMessage
        );
      };
      const symbol = getCurrentSymbol();
      if (!isCurrentObservedSymbol(symbol) || symbol !== plan?.symbol) {
        const message = "撤销待替换挂单前交易对已变化";
        setPlanStepStatus(message);
        return { ok: false, status: "symbol_changed", message };
      }
      const capacityRecovery = options?.strategy === "farthest_for_capacity";
      const occupyingCloseOrders = options?.strategy === "close_orders_over_position";
      const previousAccountOrdersTabIdentity = getAccountOrdersTabIdentity2(findSelectedAccountOrdersTab2());
      const previousOpenOrdersScrollTop = findOpenOrderRowsScrollContainer(
        getActiveOpenOrdersScope2()
      )?.scrollTop ?? null;
      let openOrdersScope = null;
      let previousOpenOrdersSubTabIdentity = null;
      let symbolFilterOriginalChecked = null;
      let restoreTemporaryUiState = true;
      let capacityDispatchEntered = false;
      let replacementDispatchEntered = false;
      let checkingConfirmedCancellationIdentities = false;
      try {
        setPlanStepStatus("查找当前委托");
        const tabReady = await activateOpenOrdersTab(abortSignal);
        throwIfAborted(abortSignal);
        if (!isCurrentObservedSymbol(symbol)) {
          const message = "打开当前委托时交易对已变化";
          setPlanStepStatus(message);
          return { ok: false, status: "symbol_changed", message };
        }
        if (!tabReady) {
          const message = "未能打开当前委托";
          setPlanStepStatus(message);
          return { ok: false, status: "tab_not_ready", message };
        }
        openOrdersScope = await waitForActiveOpenOrdersScope(abortSignal);
        throwIfAborted(abortSignal);
        if (!openOrdersScope) {
          const message = "未找到当前委托面板";
          setPlanStepStatus(message);
          return { ok: false, status: "scope_not_found", message };
        }
        previousOpenOrdersSubTabIdentity = getOpenOrdersSubTabIdentity2(
          findSelectedOpenOrdersSubTab2(openOrdersScope)
        );
        const basicSubTabState = await activateOpenOrdersBasicSubTab(
          openOrdersScope,
          abortSignal
        );
        throwIfAborted(abortSignal);
        if (!basicSubTabState.ready) {
          const message = "未找到当前委托基础单";
          setPlanStepStatus(message);
          return { ok: false, status: "basic_tab_not_ready", message };
        }
        openOrdersScope = await waitForActiveOpenOrdersScope(abortSignal);
        throwIfAborted(abortSignal);
        if (!openOrdersScope) {
          const message = "未找到当前委托面板";
          setPlanStepStatus(message);
          return { ok: false, status: "scope_not_found", message };
        }
        symbolFilterOriginalChecked = getCheckboxCheckedState(
          findHideOtherSymbolCheckbox(openOrdersScope)
        );
        const symbolFilter = await ensureOpenOrdersLimitedToCurrentSymbol(
          openOrdersScope,
          symbol,
          abortSignal
        );
        throwIfAborted(abortSignal);
        if (!symbolFilter.ok) {
          const message = "未确认仅显示当前交易对挂单";
          setPlanStepStatus(message);
          return { ok: false, status: "symbol_filter_not_confirmed", message };
        }
        openOrdersScope = await waitForActiveOpenOrdersScope(abortSignal);
        throwIfAborted(abortSignal);
        if (!openOrdersScope) {
          const message = "未找到当前委托面板";
          setPlanStepStatus(message);
          return { ok: false, status: "scope_not_found", message };
        }
        let rows = capacityRecovery || occupyingCloseOrders ? await loadAllCurrentSymbolOpenOrderRows(
          symbol,
          plan,
          abortSignal,
          (count, total) => setPlanStepStatus(capacityRecovery ? localizedText(`上限恢复：委托 ${count}/${total}`, `Releasing capacity: orders ${count}/${total}`) : localizedText(`核对已有平仓挂单：委托 ${count}/${total}`, `Checking existing close orders: ${count}/${total}`))
        ) : await waitForCurrentSymbolOpenOrderRows(
          openOrdersScope,
          symbol,
          plan,
          abortSignal
        );
        throwIfAborted(abortSignal);
        if (options?.confirmedCancelledOrders) {
          checkingConfirmedCancellationIdentities = true;
          rows = rows.filter((row) => {
            const identity = readNativeOrderIdentity2(row.row, plan.symbol);
            const cancelled = options.confirmedCancelledOrders.get(String(identity.orderId));
            if (!cancelled) return true;
            if (!sameNativeOrder(cancelled, identity)) {
              const error = new Error("已撤订单身份发生冲突，已停止重新挂单");
              error.name = "CancelledOrderIdentityError";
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
          const message = `未找到${directionLabel || ""}方向的可撤基础单`;
          setPlanStepStatus(message);
          return { ok: false, status: "rows_not_found", message };
        }
        if (capacityRecovery) {
          const referencePrice = readOpenOrdersDistanceReferencePrice();
          const targets = selectFarthestOpenOrders(
            rows,
            referencePrice,
            MAX_OPEN_ORDERS_RECOVERY_CANCEL_COUNT
          );
          const preparingDetail = localizedText(
            `达到挂单上限，准备撤销距当前价最远的 ${targets.length} 笔同向挂单`,
            `Order limit reached; cancelling the ${targets.length} farthest same-direction orders`
          );
          setExecutionStatus(
            combineLocalizedText([plan.spec.statusLabel, preparingDetail], "："),
            preparingDetail
          );
          capacityDispatchEntered = true;
          const result = await cancelFarthestOpenOrderRowsForPlan(
            plan,
            targets,
            progress,
            setExecutionStatus,
            abortSignal,
            options.unresolvedCapacityOrders
          );
          throwIfAborted(abortSignal);
          const completedDetail = result.unconfirmedCount > 0 ? localizedText(
            `已释放 ${result.releasedCount} 个挂单名额 · ${result.unconfirmedCount} 笔未确认，继续本轮`,
            `Freed ${result.releasedCount} order slots · ${result.unconfirmedCount} unconfirmed; continuing this round`
          ) : localizedText(
            `已释放 ${result.releasedCount} 个挂单名额，继续本轮`,
            `Freed ${result.releasedCount} order slots; continuing this round`
          );
          setExecutionStatus(
            combineLocalizedText([plan.spec.statusLabel, completedDetail], "："),
            completedDetail
          );
          return { ok: true, status: "capacity_released", ...result };
        }
        const rowsToCancel = selectOpenOrderRowsToCancelForPlan(plan, rows);
        if (!rowsToCancel.length) {
          const message = "同向可撤挂单总量不足本轮目标，未撤销已有挂单";
          setPlanStepStatus(message);
          return { ok: false, status: "rows_not_selected", message };
        }
        setPlanStepStatus(`撤销 ${rowsToCancel.length} 笔同向挂单`);
        replacementDispatchEntered = true;
        const cancellation = await cancelOpenOrderRowsForPlan(
          rowsToCancel,
          plan,
          progress,
          setExecutionStatus,
          abortSignal,
          options
        );
        throwIfAborted(abortSignal);
        if (cancellation?.targetLeftList) {
          setPlanStepStatus("待替换挂单已成交或消失，重新核对持仓");
          return { ok: true, status: "target_left_list" };
        }
        setPlanStepStatus(progress.cancelledOrders > 0 ? "原挂单已撤，继续阶梯挂单" : "可开数量已足够，未撤单，继续阶梯挂单");
        return { ok: true, status: "rows_cleared" };
      } catch (e) {
        if (isLadderStoppedError(e) || isClosePositionCompletedError(e)) throw e;
        if (e?.name === "DialogNotClosedError") restoreTemporaryUiState = false;
        const message = e?.message || "待替换挂单撤销失败，已停止重新挂单";
        setPlanStepStatus(message);
        let status = capacityDispatchEntered || capacityRecovery && checkingConfirmedCancellationIdentities ? "capacity_terminal" : "row_cancel_failed";
        if (e?.name === "DialogNotClosedError") status = "dialog_not_closed";
        if (["precision_changed", "options_changed"].includes(e?.continuousRecoveryKind)) {
          return { ok: false, status: "settings_changed", message, settingsChange: e };
        }
        return { ok: false, status, message };
      } finally {
        if ((capacityDispatchEntered || replacementDispatchEntered) && (getActiveTradeMode() !== plan.spec.mode || !hasNativeCancelScope(symbol) || getVisibleDialogs().length)) {
          restoreTemporaryUiState = false;
        }
        if (restoreTemporaryUiState && isCurrentObservedSymbol(symbol)) {
          openOrdersScope = await waitForActiveOpenOrdersScope();
          if (symbolFilterOriginalChecked === false) {
            const restored = openOrdersScope ? await restoreOpenOrdersSymbolFilter(openOrdersScope, symbolFilterOriginalChecked, symbol) : false;
            if (!restored) setPlanStepStatus("未能恢复隐藏其他合约状态");
          }
          if (previousOpenOrdersSubTabIdentity) {
            await restoreOpenOrdersSubTab(previousOpenOrdersSubTabIdentity, symbol);
          }
          if (previousOpenOrdersScrollTop !== null) {
            const restoredRows = await waitForAccountOrdersState(() => {
              if (!isCurrentObservedSymbol(symbol)) return null;
              const root = getActiveOpenOrdersScope2();
              if (!root) return null;
              if (previousOpenOrdersSubTabIdentity && getOpenOrdersSubTabIdentity2(
                findSelectedOpenOrdersSubTab2(root)
              ) !== previousOpenOrdersSubTabIdentity) return null;
              if (symbolFilterOriginalChecked !== null && getCheckboxCheckedState(
                findHideOtherSymbolCheckbox(root)
              ) !== symbolFilterOriginalChecked) return null;
              const hasRows = readOpenOrderRowElements(root).length > 0;
              const empty = !hasRows && !findCurrentSymbolCancelAllButton(root) && hasBinanceCurrentSymbolOpenOrdersEmptyText(readOpenOrdersScopeText2(root));
              if (!hasRows && !empty) return null;
              return { root, scrollContainer: findOpenOrderRowsScrollContainer(root) };
            }, 2200);
            const scrollContainer = restoredRows?.scrollContainer;
            if (isCurrentObservedSymbol(symbol) && restoredRows?.root === getActiveOpenOrdersScope2() && scrollContainer?.isConnected && restoredRows.root.contains(scrollContainer)) {
              scrollContainer.scrollTop = Math.min(
                previousOpenOrdersScrollTop,
                scrollContainer.scrollHeight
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
      const zhLevelText = plan.levels === plan.requestedLevels ? `${plan.levels}档` : `${plan.levels}/${plan.requestedLevels}档`;
      const enLevelText = plan.levels === plan.requestedLevels ? `${plan.levels} orders` : `${plan.levels}/${plan.requestedLevels} orders`;
      return localizedText(
        `${plan.percent}% / ${zhLevelText} / 幅${plan.ladderStep}`,
        `${plan.percent}% / ${enLevelText} / gap ${plan.ladderStep}`
      );
    }
    function formatLadderPlanStatus(plan) {
      return combineLocalizedText([
        localizedActionStatus(plan.spec.statusLabel, "计划", " plan"),
        formatLadderPlanDetail(plan)
      ], "：");
    }
    function isReplaceableCloseLadderOpenOrdersFailure(plan, error) {
      if (plan?.spec?.mode !== "CLOSE") return false;
      if (error?.ladderFailureKind === "reduce_only_conflict" && error.safeNoSubmit === true) return true;
      return isReduceOnlyOpenOrdersConflictFeedback(error?.message || "");
    }
    function isReplaceableOpenLadderOpenOrdersFailure(plan, error) {
      if (plan?.spec?.mode !== "OPEN") return false;
      return isOpenLadderOpenOrdersCapacityFeedback(error?.message || "");
    }
    function getOpenLadderMinimumQtyReplacementPlan(error) {
      const plan = error?.openOrdersReplacementPlan;
      if (plan?.spec?.mode === "OPEN" && plan.symbol && plan.precision && plan.optionContext && plan.optionContext.percent != null && Number.isInteger(plan.optionContext.levels) && Number.isInteger(plan.optionContext.ladderStep) && plan.totalQty && isPositiveDecimalString(plan.totalQty)) {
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
      if (plan?.spec?.mode === "OPEN") {
        return localizedText(
          "同向开仓挂单可能占用可开数量，准备撤销后重新挂单",
          "Same-direction open orders may consume available quantity; cancelling before replacement"
        );
      }
      return localizedText(
        "同向平仓挂单占用可平数量，准备撤销后重新挂单",
        "Same-direction close orders consume available quantity; cancelling before replacement"
      );
    }
    function formatOpenOrdersReplacementStatus(plan) {
      return combineLocalizedText([
        plan.spec.statusLabel,
        formatOpenOrdersReplacementDetail(plan)
      ], "：");
    }
    function createLadderExpectedContext(plan) {
      return {
        symbol: plan.symbol,
        mode: plan.spec.mode,
        precision: plan.precision
      };
    }
    async function runContinuousCloseLadderPlan(actionType, progress, setExecutionStatus, abortSignal, options) {
      let expectedContext = null;
      const result = await runCloseLadderWithPositionRecovery({
        signal: abortSignal,
        assertContext: assertLadderExecutionContext,
        buildPlan: async (positionQty) => {
          const context = expectedContext === null ? null : { ...expectedContext, closePositionQty: positionQty };
          const plan = await buildLadderPlan(actionType, context, abortSignal);
          if (expectedContext === null) {
            expectedContext = { ...createLadderExpectedContext(plan), optionContext: plan.optionContext };
          }
          return plan;
        },
        executePlan: (plan, { recovering }) => {
          setLadderPlannedOrders(progress, plan.orders.length);
          setExecutionStatus(formatLadderPlanStatus(plan), formatLadderPlanDetail(plan));
          return executeLadderPlan(plan, progress, setExecutionStatus, abortSignal, {
            ...options,
            allowMaxOpenOrdersRecovery: options.allowMaxOpenOrdersRecovery && !recovering
          });
        },
        readPositionQty: async (plan) => (await throwIfClosePositionCompleted(plan, abortSignal)).positionQty,
        replaceOrders: (plan) => cancelCurrentSymbolOpenOrdersForPlan(
          plan,
          progress,
          setExecutionStatus,
          abortSignal,
          {
            strategy: "confirmed_reduce_only_conflict",
            confirmedCancelledOrders: options.confirmedCancelledOrders
          }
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
              const ready = isCloseSnapshotReady(plan.symbol) && button && button.isConnected && isVisibleElement(button) && !isSubmitButtonBusy(button);
              if (!ready && Date.now() >= nextPositionCheckAt) {
                await throwIfClosePositionCompleted(plan, abortSignal);
                nextPositionCheckAt = Date.now() + CONTINUOUS_LADDER_RECOVERY_COOLDOWN_MS;
                assertLadderExecutionContext(plan);
              }
              return { status: ready ? "ready" : "waiting" };
            },
            onWaitStateChange: ({ phase }) => {
              const detail = phase === "waiting_ready" ? localizedText("只减仓冲突，等待按钮恢复后复核", "Reduce-only conflict; waiting for the button before rechecking") : localizedText("只减仓冲突，3s 后复核仓位", "Reduce-only conflict; rechecking position in 3s");
              setExecutionStatus(combineLocalizedText([plan.spec.statusLabel, detail], " · "), detail);
            }
          });
          return { ordersCleared };
        },
        onPositionIncreased: (from, to) => {
          err(`${actionType} 只减仓恢复期间持仓增加 ${from} → ${to}，按新数量继续`);
        }
      });
      if (result.status === "position_closed") throw createClosePositionCompletedError();
      return result;
    }
    async function runLadderPlanWithOpenOrderReplacement(actionType, progress, setExecutionStatus, abortSignal = null, options = null) {
      if (options?.allowReduceOnlyRecovery === true && getLadderActionSpec2(actionType)?.mode === "CLOSE") {
        return runContinuousCloseLadderPlan(actionType, progress, setExecutionStatus, abortSignal, options);
      }
      if (options?.startContext?.stage !== "start") throw new Error("Single ladder requires its clicked context");
      let expectedContext = options.startContext;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        throwIfAborted(abortSignal);
        let plan = null;
        try {
          plan = await buildLadderPlan(actionType, expectedContext, abortSignal);
          if (attempt === 0) {
            plan = await clearCloseOrdersBeforeLadder(
              actionType,
              plan,
              expectedContext,
              progress,
              setExecutionStatus,
              abortSignal,
              options.confirmedCancelledOrders
            );
          }
          setLadderPlannedOrders(progress, plan.orders.length);
          throwIfAborted(abortSignal);
          setExecutionStatus(formatLadderPlanStatus(plan), formatLadderPlanDetail(plan));
          const execution = await executeLadderPlan(
            plan,
            progress,
            setExecutionStatus,
            abortSignal,
            { ...options, allowMaxOpenOrdersRecovery: options.allowMaxOpenOrdersRecovery && attempt === 0 }
          );
          return { plan, ...execution };
        } catch (e) {
          const replacementPlan = getReplaceableLadderOpenOrdersPlan(plan, e);
          if (attempt > 0 || !replacementPlan) throw e;
          assertLadderExecutionContext(replacementPlan);
          setExecutionStatus(
            formatOpenOrdersReplacementStatus(replacementPlan),
            formatOpenOrdersReplacementDetail(replacementPlan)
          );
          expectedContext = createLadderExpectedContext(replacementPlan);
          const result = await cancelCurrentSymbolOpenOrdersForPlan(
            replacementPlan,
            progress,
            setExecutionStatus,
            abortSignal
          );
          throwIfAborted(abortSignal);
          if (!result?.ok) await throwOpenOrdersReplacementFailure(replacementPlan, result, abortSignal);
        }
      }
      throw new Error("阶梯重挂流程异常");
    }
    async function throwOpenOrdersReplacementFailure(plan, result, abortSignal) {
      if (plan.spec.mode === "CLOSE" && !["symbol_changed", "dialog_not_closed"].includes(result.status)) {
        try {
          await throwIfClosePositionCompleted(plan, abortSignal);
        } catch (positionError) {
          if (isClosePositionCompletedError(positionError) || isLadderStoppedError(positionError)) throw positionError;
          err("替换挂单失败后确认当前方向持仓失败:", positionError);
        }
      }
      const message = result.message || "原挂单未完成替换";
      if (["symbol_changed", "dialog_not_closed"].includes(result.status)) {
        throw new Error(message);
      }
      throw createContinuousRoundRecoveryError(
        "open_orders_not_ready",
        message
      );
    }
    async function clearCloseOrdersBeforeLadder(actionType, plan, startContext, progress, setExecutionStatus, abortSignal, confirmedCancelledOrders) {
      if (plan.spec.mode !== "CLOSE" || getOpenOrdersTabCount() === 0) return plan;
      let changed = false;
      for (let pass = 0; ; pass += 1) {
        if (pass === CLOSE_ORDERS_PREFLIGHT_MAX_PASSES) throw new Error("已有同向平仓挂单持续变化，已停止");
        const result = await cancelCurrentSymbolOpenOrdersForPlan(
          plan,
          progress,
          setExecutionStatus,
          abortSignal,
          { strategy: "close_orders_over_position", confirmedCancelledOrders }
        );
        throwIfAborted(abortSignal);
        if (!result?.ok) await throwOpenOrdersReplacementFailure(plan, result, abortSignal);
        if (result.status === "target_left_list") {
          changed = true;
          continue;
        }
        if (result.status === "fits" && !changed) return plan;
        break;
      }
      const { positionQty } = await throwIfClosePositionCompleted(plan, abortSignal);
      throwIfAborted(abortSignal);
      return buildLadderPlan(actionType, {
        ...startContext,
        optionContext: plan.optionContext,
        closePositionQty: positionQty
      }, abortSignal);
    }
    function readQtyByDataTestId(testId) {
      const el = document.querySelector(`[data-testid="${testId}"]`);
      if (!el) return null;
      const txt = (el.textContent || "").replace(/,/g, "");
      const m = txt.match(/(\d+(?:\.\d+)?)/);
      if (!m) return null;
      return parseNumber(m[1]);
    }
    function readCloseableQty() {
      return {
        longQty: readQtyByDataTestId("max-sell-amount"),
        shortQty: readQtyByDataTestId("max-buy-amount")
      };
    }
    function readOpenableQty() {
      return {
        longQty: readQtyByDataTestId("max-buy-amount"),
        shortQty: readQtyByDataTestId("max-sell-amount")
      };
    }
    function isConfirmedZeroOpenBalance(qty) {
      const available = readTradeAvailableBalance(getTradeMutationRoot(), { panelId: PANEL_ID, isVisibleElement });
      const normalizedQty = normalizeDecimalString(String(qty ?? ""));
      const normalizedBalance = normalizeDecimalString(available?.amount ?? "");
      return normalizedQty !== null && normalizedBalance !== null && compareDecimalStrings(normalizedQty, "0") === 0 && compareDecimalStrings(normalizedBalance, "0") === 0;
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
        hasShort: false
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
        hasShort
      };
    }
    function getActiveCloseGuard(symbol = getCurrentSymbol()) {
      return closeGuard && closeGuard.symbol === symbol && Date.now() < closeGuard.expiresAt ? closeGuard : null;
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
        shouldCommit
      } = resolveCloseDisplayQuantities({
        rawLongQty: rawCloseContext.longQty,
        rawShortQty: rawCloseContext.shortQty,
        cachedLongQty: cache?.longQty ?? null,
        cachedShortQty: cache?.shortQty ?? null,
        transitionPending
      });
      const isPending = transitionPending || !rawCloseContext.knowsLong && !rawCloseContext.knowsShort;
      const knowsLong = longQty != null;
      const knowsShort = shortQty != null;
      const hasLong = longQty > 0;
      const hasShort = shortQty > 0;
      if (symbol && rawCloseContext.symbol === symbol && isCurrentObservedSymbol(symbol) && getActiveTradeMode() === "CLOSE" && shouldCommit) {
        const closeMode = hasLong && hasShort ? "dual" : hasLong ? "single_long" : hasShort ? "single_short" : "unknown";
        lastConfirmedCloseState = {
          symbol,
          longQty,
          shortQty,
          closeMode,
          longDisabled: !hasLong,
          shortDisabled: !hasShort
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
        isPending
      };
      lastDisplayCloseState = result;
      return result;
    }
    function getCachedCloseState(symbol) {
      return symbol && lastConfirmedCloseState?.symbol === symbol ? lastConfirmedCloseState : null;
    }
    function findAccountPositionTab2() {
      return findAccountPositionTab(document, { isVisibleElement });
    }
    function readAccountPositionCount() {
      const tab = findAccountPositionTab2();
      return tab ? parseAccountPositionTabCount(tab.textContent) : null;
    }
    function readCurrentLeverageFromDom() {
      const leverageButton = findCurrentLeverageButtonFromScopes(getTradeSearchScopes(), {
        panelId: PANEL_ID,
        isVisibleElement
      });
      return parseLeverageButtonText(leverageButton?.textContent);
    }
    async function waitForBncHeaders(symbol) {
      if (cachedBncHeaders) return true;
      await Promise.race([
        bncHeadersReady,
        delay(BNC_HEADERS_READY_TIMEOUT_MS)
      ]);
      return Boolean(cachedBncHeaders && isCurrentObservedSymbol(symbol));
    }
    async function fetchCurrentPositionsPayload({ timeoutMs }) {
      if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new Error("Position read needs a timeout");
      if (!cachedBncHeaders) throw new Error("币安请求头尚未就绪");
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), timeoutMs);
      try {
        const resp = await fetch(`${window.location.origin}${BINANCE_USER_POSITION_BAPI_PATH}`, {
          method: "POST",
          headers: getBncHeaders(),
          body: JSON.stringify({}),
          credentials: "include",
          signal: controller.signal
        });
        if (!resp.ok) {
          const error = new Error(`持仓接口异常：HTTP ${resp.status}`);
          error.httpStatus = resp.status;
          error.retryAfter = resp.headers.get("retry-after");
          throw error;
        }
        return await resp.json();
      } finally {
        window.clearTimeout(timer);
      }
    }
    async function fetchUsdtRebalanceBapi(path, options) {
      if (!Number.isFinite(options.timeoutMs) || options.timeoutMs <= 0) throw new Error(`${path} needs a timeout`);
      if (!cachedBncHeaders) throw new Error("币安请求头尚未就绪");
      const externalSignal = options.signal || null;
      throwIfAborted(externalSignal);
      const method = options.method || "GET";
      const controller = new AbortController();
      const handleExternalAbort = () => controller.abort(externalSignal.reason);
      externalSignal?.addEventListener("abort", handleExternalAbort, { once: true });
      const timer = window.setTimeout(() => controller.abort(), options.timeoutMs);
      try {
        const request = {
          method,
          headers: getBncHeaders(),
          credentials: "include",
          signal: controller.signal
        };
        if (Object.hasOwn(options, "body")) request.body = JSON.stringify(options.body);
        scriptAccountRequests.add(request);
        const response = await fetch(`${window.location.origin}${path}`, request);
        if (response.status === 401) {
          const error = new Error("Binance 登录态已失效");
          error.httpStatus = 401;
          error.retryAfter = response.headers.get("retry-after");
          throw error;
        }
        if (!response.ok) {
          const error = new Error(`${options.label || "Binance 接口"}异常：HTTP ${response.status}`);
          error.httpStatus = response.status;
          error.retryAfter = response.headers.get("retry-after");
          throw error;
        }
        return await response.json();
      } finally {
        window.clearTimeout(timer);
        externalSignal?.removeEventListener("abort", handleExternalAbort);
      }
    }
    async function readCurrentUsdtRebalanceBalances() {
      if (!cachedBncHeaders?.lang) throw new Error("币安请求头缺少 lang，钱包余额不会返回 U本位合约账户");
      const [walletPayload, futuresPayload] = await Promise.all([
        fetchUsdtRebalanceBapi(BINANCE_WALLET_BALANCE_BAPI_PATH, {
          label: "钱包余额接口",
          timeoutMs: USDT_REBALANCE_REQUEST_TIMEOUT_MS
        }),
        fetchUsdtRebalanceBapi(BINANCE_FUTURES_MAX_WITHDRAW_BAPI_PATH, {
          method: "POST",
          body: { assetName: "USDT" },
          label: "U本位可划转余额接口",
          timeoutMs: USDT_REBALANCE_REQUEST_TIMEOUT_MS
        })
      ]);
      return withFuturesTransferableBalance(
        parseUsdtWalletBalances(walletPayload),
        futuresPayload
      );
    }
    function assertUsdtRebalanceLocalState({ allowHidden = false, epoch = null, automatic = false } = {}) {
      if (!isFuturesTradingPage() || !allowHidden && document.hidden) {
        throw new Error("Current futures page is not eligible for account transfers");
      }
      const route = new URL(window.location.href);
      if (automatic && route.search !== "") {
        throw new Error("Automatic transfers require an ordinary USD-M Futures account");
      }
      if (epoch !== null && epoch !== usdtRebalanceEligibilityEpoch) {
        throw new Error("Account eligibility changed before transfer");
      }
      if (readAccountPositionCount() !== 0 || getOpenOrdersTabCount() !== 0) {
        throw new Error("全账户持仓和当前委托必须为零");
      }
    }
    function assertNoScriptTradingTask() {
      if (ladderTask || continuousLadderTask || singleOrderTask || cancelCurrentSymbolOpenOrdersTask) {
        throw new Error("A trading task is still running");
      }
    }
    async function readUsdtRebalanceAccountKey() {
      const payload = await fetchUsdtRebalanceBapi("/bapi/accounts/v1/private/account/user/base-detail", {
        method: "POST",
        body: {},
        label: "Account identity",
        timeoutMs: USDT_REBALANCE_REQUEST_TIMEOUT_MS
      });
      if (payload?.code !== "000000" || typeof payload.data?.userId !== "string" || payload.data.userId.length === 0 || payload.data.isPortfolioMarginRetailUser !== false || payload.data.isExistFutureAccount !== true) {
        throw new Error("Unsupported or unverified account identity");
      }
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload.data.userId));
      return AUTOMATIC_USDT_REBALANCE_EPISODE_PREFIX + Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    }
    function readUsdtRebalanceEpisode(key) {
      return readAutomaticRebalanceEpisode(localStorage.getItem(key));
    }
    function writeUsdtRebalanceEpisode(key, status, outcome) {
      const serialized = JSON.stringify({ version: 1, status, outcome });
      localStorage.setItem(key, serialized);
      if (localStorage.getItem(key) !== serialized) throw new Error("Automatic transfer state could not be persisted");
      return serialized;
    }
    async function readAuthoritativeUsdtRebalanceFlatState() {
      const [positions, basic, conditional] = await Promise.all([
        fetchCurrentPositionsPayload({ timeoutMs: USDT_REBALANCE_REQUEST_TIMEOUT_MS }),
        fetchUsdtRebalanceBapi("/bapi/futures/v1/private/future/order/open-orders", {
          method: "POST",
          body: {},
          label: "All basic orders",
          timeoutMs: USDT_REBALANCE_REQUEST_TIMEOUT_MS
        }),
        fetchUsdtRebalanceBapi("/bapi/futures/v1/private/future/order/open-algo-order", {
          method: "POST",
          body: { algoType: "CONDITIONAL" },
          label: "All conditional orders",
          timeoutMs: USDT_REBALANCE_REQUEST_TIMEOUT_MS
        })
      ]);
      const basicCount = assertCompleteOpenOrders(basic);
      const conditionalCount = assertCompleteOpenOrders(conditional);
      return resolveAllFuturesPositionStatus(positions).status === "flat" && basicCount === 0 && conditionalCount === 0;
    }
    async function assertUsdtRebalanceTradingState(options = {}) {
      assertUsdtRebalanceLocalState(options);
      if (!await readAuthoritativeUsdtRebalanceFlatState()) {
        throw new Error("全账户仍有持仓或当前委托");
      }
      assertUsdtRebalanceLocalState(options);
    }
    async function observeAutomaticUsdtRebalanceActivity() {
      return withAccountOperationLock("shared", async () => {
        const key = await readUsdtRebalanceAccountKey();
        const previous = readUsdtRebalanceEpisode(key);
        if (previous.status !== "consumed") return;
        const flat = await readAuthoritativeUsdtRebalanceFlatState();
        if (await readUsdtRebalanceAccountKey() !== key) throw new Error("Account identity changed");
        if (!isFuturesTradingPage()) return;
        const next = observeAutomaticRebalanceActivity(previous, flat);
        if (next.status !== previous.status) writeUsdtRebalanceEpisode(key, next.status);
      }, { wait: true });
    }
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
        automaticUsdtRebalanceObservationRequested = true;
        return;
      }
      automaticUsdtRebalanceObservationTask = observeAutomaticUsdtRebalanceActivity().catch((error) => {
        log("Automatic USDT activity observation failed", error.name, error.message.slice(0, 240));
      }).finally(() => {
        automaticUsdtRebalanceObservationTask = null;
        if (automaticUsdtRebalanceObservationRequested) {
          automaticUsdtRebalanceObservationRequested = false;
          observeRestingUsdtRebalanceActivity();
          if (automaticUsdtRebalanceObservationTask) return;
        }
        if (usdtRebalanceEligibilityTimer === 0 && !usdtRebalanceEligibilityTask && !usdtRebalanceTask && !ladderTask && !continuousLadderTask && !singleOrderTask && !cancelCurrentSymbolOpenOrdersTask && readAccountPositionCount() === 0 && getOpenOrdersTabCount() === 0) {
          restartUsdtRebalanceEligibilityFromCurrentAccountState();
        }
      });
    }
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
          if (await readUsdtRebalanceAccountKey() !== accountKey) throw new Error("Account identity changed");
          await assertUsdtRebalanceTradingState(options);
          const currentBalances = await readCurrentUsdtRebalanceBalances();
          if (!areUsdtBalancesEqual(currentBalances, expectedBalances)) {
            throw new Error("账户余额已变化，已停止账户再平衡");
          }
          if (await readUsdtRebalanceAccountKey() !== accountKey) throw new Error("Account identity changed");
          assertUsdtRebalanceLocalState(options);
          if (completed === 0) writeUsdtRebalanceEpisode(accountKey, "consumed");
          if (options.automatic) {
            setAutomaticUsdtRebalanceStatus(localizedText(
              `自动再平衡中 · ${completed + 1}/${plan.transfers.length} 笔`,
              `Automatic USDT transfer ${completed + 1}/${plan.transfers.length}`
            ));
          } else {
            setLadderStatus(localizedText(
              `账户再平衡中 · ${completed + 1}/${plan.transfers.length} 笔`,
              `Account rebalance · ${completed + 1}/${plan.transfers.length} transfers`
            ));
          }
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
      writeUsdtRebalanceEpisode(accountKey, "consumed", options.automatic ? "automatic_completed" : void 0);
      usdtRebalanceEligible = false;
      if (options.automatic) {
        setAutomaticUsdtRebalanceStatus(PANEL_COPY.automaticRebalance.completed);
      } else {
        setLadderStatus(localizedText(
          `账户再平衡已完成 · ${completed}/${plan.transfers.length} 笔`,
          `Account rebalance completed · ${completed}/${plan.transfers.length} transfers`
        ));
      }
      return { status: "completed", plan, completed };
    }
    async function runAutomaticUsdtRebalance(epoch, signal) {
      return withAccountOperationLock("exclusive", async () => {
        const options = { epoch, automatic: true };
        setAutomaticUsdtRebalanceStatus(PANEL_COPY.automaticRebalance.checkingAccount, void 0, true);
        assertUsdtRebalanceLocalState(options);
        const accountKey = await readUsdtRebalanceAccountKey();
        if (signal.aborted || usdtRebalanceEligibilityEpoch !== epoch) return { status: "invalidated" };
        const record = readUsdtRebalanceEpisode(accountKey);
        if (record.status !== "active") {
          if (record.outcome === "automatic_completed") {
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
        writeUsdtRebalanceEpisode(accountKey, "consumed");
        if (plan.transfers.length === 0) {
          setAutomaticUsdtRebalanceStatus(PANEL_COPY.automaticRebalance.noTransfer);
          return { status: "no_transfer", plan };
        }
        return executeUsdtRebalancePlan(plan, accountKey, options);
      }, { wait: true, signal });
    }
    function startAutomaticUsdtRebalance(epoch) {
      if (usdtRebalanceTask) return usdtRebalanceTask;
      const controller = new AbortController();
      automaticUsdtRebalanceLockController = controller;
      setAutomaticUsdtRebalanceStatus(PANEL_COPY.automaticRebalance.waitingForAccess, void 0, true);
      const task = runAutomaticUsdtRebalance(epoch, controller.signal).catch((error) => {
        if (controller.signal.aborted && error.name === "AbortError") return { status: "invalidated" };
        const message = error?.name === "AbortError" ? "Binance 请求超时" : error.message;
        setAutomaticUsdtRebalanceStatus(combineLocalizedText([
          PANEL_COPY.automaticRebalance.stopped,
          localizeKnownUiStatus(message)
        ]), message);
        return { status: "failed" };
      }).finally(() => {
        if (usdtRebalanceTask === task) usdtRebalanceTask = null;
        if (automaticUsdtRebalanceLockController === controller) automaticUsdtRebalanceLockController = null;
        observeRestingUsdtRebalanceActivity();
        scheduleRenderPanel();
      });
      usdtRebalanceTask = task;
      scheduleRenderPanel();
      return task;
    }
    function planUsdtRebalance(balances) {
      return buildUsdtRebalancePlan(balances, USDT_REBALANCE_TARGET_PERCENTS);
    }
    async function submitUsdtRebalanceTransfer(transfer) {
      const payload = await fetchUsdtRebalanceBapi(BINANCE_WALLET_TRANSFER_BAPI_PATH, {
        method: "POST",
        body: {
          asset: "USDT",
          amount: transfer.amount,
          kindType: transfer.kindType
        },
        label: "USDT 划转接口",
        timeoutMs: USDT_REBALANCE_REQUEST_TIMEOUT_MS
      });
      if (payload?.success !== true) throw new Error(payload?.message || "USDT 划转失败");
      return payload;
    }
    async function waitForUsdtRebalanceBalances(expectedBalances) {
      const deadline = Date.now() + USDT_REBALANCE_BALANCE_CONFIRM_MS;
      while (true) {
        const actualBalances = await readCurrentUsdtRebalanceBalances();
        if (areUsdtBalancesEqual(actualBalances, expectedBalances)) return actualBalances;
        if (Date.now() >= deadline) throw new Error("划转后账户余额未及时更新");
        await delay(USDT_REBALANCE_BALANCE_POLL_MS);
      }
    }
    async function runUsdtRebalance() {
      setLadderStatus(localizedText("正在读取账户再平衡计划", "Loading account rebalance plan"));
      let plan = null;
      try {
        assertNoScriptTradingTask();
        return await withAccountOperationLock("exclusive", async () => {
          const accountKey = await readUsdtRebalanceAccountKey();
          readUsdtRebalanceEpisode(accountKey);
          await assertUsdtRebalanceTradingState({ allowHidden: true });
          plan = planUsdtRebalance(await readCurrentUsdtRebalanceBalances());
          if (plan.transfers.length === 0) {
            usdtRebalanceEligible = false;
            setLadderStatus(USDT_REBALANCE_COPY.allocated);
            return { status: "already_balanced", plan };
          }
          return executeUsdtRebalancePlan(plan, accountKey, { allowHidden: true });
        });
      } catch (error) {
        const message = error?.name === "AbortError" ? "Binance 请求超时" : error?.message || String(error);
        const completed = error.rebalanceCompleted || 0;
        const prefix = completed > 0 && plan ? `账户再平衡部分完成 · ${completed}/${plan.transfers.length} 笔` : "账户再平衡失败";
        setLadderStatus(`${prefix} · ${message}`, message);
        throw error;
      }
    }
    function startUsdtRebalance() {
      if (usdtRebalanceTask || !usdtRebalanceEligible) return usdtRebalanceTask;
      let task = null;
      task = runUsdtRebalance().catch((error) => {
        err("USDT 再平衡失败:", error);
        return { status: "failed", error };
      }).finally(() => {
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
        source: "user_position_api"
      };
    }
    async function fetchCurrentSymbolPositionSideState(symbol, side) {
      const payload = await fetchCurrentPositionsPayload({ timeoutMs: ACCOUNT_READ_TIMEOUT_MS });
      return {
        ...resolveSymbolPositionSideStatus(payload, symbol, side),
        source: "user_position_api"
      };
    }
    function isStableOpenContext(symbol) {
      return getActiveTradeMode() === "OPEN" && isCurrentObservedSymbol(symbol);
    }
    async function autoResetOpenLeverageToDefault(symbol, triggerSource) {
      if (!isStableOpenContext(symbol)) return false;
      if (!await waitForBncHeaders(symbol)) {
        log("bapi header 尚未缓存，跳过杠杆重置", symbol);
        return false;
      }
      if (!isStableOpenContext(symbol)) return false;
      const currentLeverage = readCurrentLeverageFromDom();
      if (currentLeverage === DEFAULT_OPEN_LEVERAGE) {
        log("开仓杠杆已是默认值", symbol, `${DEFAULT_OPEN_LEVERAGE}x`, triggerSource);
        return true;
      }
      if (!isStableOpenContext(symbol)) return false;
      const finalPositionState = await fetchCurrentSymbolPositionState(symbol);
      if (!isStableOpenContext(symbol)) return false;
      if (finalPositionState.status !== "flat") {
        log("当前币种仍有持仓，跳过杠杆重置", symbol, finalPositionState.source);
        return false;
      }
      try {
        await adjustLeverageApi(symbol, DEFAULT_OPEN_LEVERAGE);
      } catch (e) {
        err("自动重置杠杆失败", symbol, `${DEFAULT_OPEN_LEVERAGE}x`, e.message || e);
        return false;
      }
      log(
        "无仓切回开仓，已自动重置杠杆",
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
      if (lastAutoOpenLeverage.symbol === symbol && now - lastAutoOpenLeverage.at < AUTO_OPEN_LEVERAGE_DEDUPE_MS) {
        return;
      }
      lastAutoOpenLeverage = { symbol, at: now };
      let task = null;
      task = autoResetOpenLeverageToDefault(symbol, triggerSource).catch((e) => {
        err("自动重置开仓杠杆失败:", e);
        return false;
      }).finally(() => {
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
    function updateLadderDefaultsFromPosition(symbol, status) {
      const seenKey = `${LOCAL_POSITION_SEEN_PREFIX}:${symbol}`;
      if (status === "has_position") {
        localStorage.setItem(seenKey, "1");
        ladderDefaultsPending.delete(symbol);
        return;
      }
      if (localStorage.getItem(seenKey) === null) return;
      if (precisionRestoreBlocked()) {
        rememberPendingLadderDefaults(symbol).rechecking = false;
        return;
      }
      const pending = ladderDefaultsPending.get(symbol);
      ladderDefaultsPending.delete(symbol);
      localStorage.removeItem(seenKey);
      const context = currentPrecisionPreferenceContext();
      for (const mode of ["OPEN", "CLOSE"]) {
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
          saved: { OPEN: readSavedLadderOptions(symbol, "OPEN"), CLOSE: readSavedLadderOptions(symbol, "CLOSE") }
        });
      }
      return ladderDefaultsPending.get(symbol);
    }
    function readSavedLadderOptions(symbol, mode) {
      return JSON.stringify([
        localStorage.getItem(precisionPreferenceKey(symbol, mode)),
        ...readSymbolOptions(localStorage, LADDER_MODE_OPTION_STORAGE_KEYS[mode], symbol)
      ]);
    }
    function resumePendingLadderDefaults() {
      const pending = ladderDefaultsPending.get(getCurrentSymbol());
      if (!pending || pending.rechecking || precisionRestoreBlocked()) return;
      pending.rechecking = true;
      queueAutoOpenLeveragePositionCheck("trading_task_finished");
    }
    async function runAutoOpenLeveragePositionCheck(symbol, triggerSource, resetIfFlat, retried) {
      if (!await waitForBncHeaders(symbol)) {
        log("bapi header 尚未缓存，跳过持仓检查", symbol, triggerSource);
        return true;
      }
      if (!isCurrentObservedSymbol(symbol)) return true;
      const positionState = await fetchCurrentSymbolPositionState(symbol);
      if (!isCurrentObservedSymbol(symbol)) return true;
      updateLadderDefaultsFromPosition(symbol, positionState.status);
      if (retried) return true;
      const observation = observeAutoOpenLeveragePositionState(
        lastObservedAccountPositionState,
        { symbol, status: positionState.status }
      );
      lastObservedAccountPositionState = observation.state;
      if (positionState.status === "flat" && isStableOpenContext(symbol) && (observation.shouldReset || resetIfFlat)) {
        queueAutoOpenLeverageReset(triggerSource);
      }
      return positionState.status === "flat" || readAccountPositionCount() !== 0;
    }
    function rememberClosedPositionOptions(symbol) {
      if (!isCurrentObservedSymbol(symbol) || readAccountPositionCount() !== 0) return;
      if (localStorage.getItem(`${LOCAL_POSITION_SEEN_PREFIX}:${symbol}`) !== null) rememberPendingLadderDefaults(symbol);
    }
    function retryPositionCheckOnce(symbol) {
      window.setTimeout(() => {
        if (autoOpenLeveragePositionCheckTask || !isFuturesTradingPage() || !isCurrentObservedSymbol(symbol)) return;
        queueAutoOpenLeveragePositionCheck("position_check_retry", { retried: true });
      }, POSITION_CHECK_RETRY_MS);
    }
    function queueAutoOpenLeveragePositionCheck(triggerSource, options = {}) {
      const symbol = getCurrentSymbol();
      if (!isCurrentObservedSymbol(symbol)) return;
      const resetIfFlat = options.resetIfFlat === true;
      const retried = options.retried === true;
      const retryOnce = () => {
        if (!retried) retryPositionCheckOnce(symbol);
      };
      if (autoOpenLeveragePositionCheckTask) {
        const pending = pendingAutoOpenLeveragePositionCheck;
        pendingAutoOpenLeveragePositionCheck = {
          symbol,
          triggerSource,
          resetIfFlat: resetIfFlat || pending?.symbol === symbol && pending.resetIfFlat
        };
        return;
      }
      let task = null;
      task = runAutoOpenLeveragePositionCheck(symbol, triggerSource, resetIfFlat, retried).then((settled) => {
        if (settled) return;
        rememberClosedPositionOptions(symbol);
        retryOnce();
      }).catch((e) => {
        err("自动检查当前币种持仓失败:", e);
        rememberClosedPositionOptions(symbol);
        if (e?.httpStatus === void 0 && e?.name !== "PositionPayloadContractError") retryOnce();
      }).finally(() => {
        if (autoOpenLeveragePositionCheckTask !== task) return;
        autoOpenLeveragePositionCheckTask = null;
        const pending = pendingAutoOpenLeveragePositionCheck;
        pendingAutoOpenLeveragePositionCheck = null;
        if (pending && isCurrentObservedSymbol(pending.symbol)) {
          queueAutoOpenLeveragePositionCheck(pending.triggerSource, {
            resetIfFlat: pending.resetIfFlat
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
    function createUsdtRebalanceNotSettledError(message) {
      const error = new Error(message);
      error.name = "UsdtRebalanceNotSettledError";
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
      if (!headersReady) throw createUsdtRebalanceNotSettledError("币安请求头尚未就绪");
      const positionState = resolveAllFuturesPositionStatus(await fetchCurrentPositionsPayload({
        timeoutMs: USDT_REBALANCE_REQUEST_TIMEOUT_MS
      }));
      if (epoch !== usdtRebalanceEligibilityEpoch) return false;
      if (positionState.status !== "flat") throw createUsdtRebalanceNotSettledError("仓位接口仍返回持仓");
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
      setAutomaticUsdtRebalanceStatus(PANEL_COPY.automaticRebalance.waitingForFlat, void 0, true);
      const epoch = usdtRebalanceEligibilityEpoch;
      usdtRebalanceEligibilityTimer = window.setTimeout(
        () => runUsdtRebalanceEligibilityCheck(epoch, { retried: false }),
        USDT_REBALANCE_FLAT_STABLE_MS
      );
    }
    function runUsdtRebalanceEligibilityCheck(epoch, { retried }) {
      usdtRebalanceEligibilityTimer = 0;
      if (retried) setAutomaticUsdtRebalanceStatus(PANEL_COPY.automaticRebalance.waitingForFlat, void 0, true);
      let task = null;
      task = confirmUsdtRebalanceEligibility(epoch).catch((error) => {
        if (epoch !== usdtRebalanceEligibilityEpoch) return false;
        const timedOut = error?.name === "AbortError";
        if ((timedOut || error?.name === "UsdtRebalanceNotSettledError") && !retried) {
          if (timedOut) setAutomaticUsdtRebalanceStatus(PANEL_COPY.automaticRebalance.retryingAfterTimeout, void 0, true);
          usdtRebalanceEligibilityTimer = window.setTimeout(
            () => runUsdtRebalanceEligibilityCheck(epoch, { retried: true }),
            USDT_REBALANCE_TIMEOUT_RETRY_MS
          );
          return false;
        }
        const message = timedOut ? "Binance 请求超时" : error.message;
        setAutomaticUsdtRebalanceStatus(combineLocalizedText([
          PANEL_COPY.automaticRebalance.eligibilityFailed,
          localizeKnownUiStatus(message)
        ]), message);
        return false;
      }).finally(() => {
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
      const positionTab = findAccountPositionTab2();
      return positionTab ? getAccountOrdersTabGroup2(positionTab) : null;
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
        handleAccountPositionObservation("account_position_mutation");
      });
      accountPositionObserver.observe(root, {
        subtree: true,
        childList: true,
        characterData: true
      });
      handleAccountPositionObservation("account_position_ready");
    }
    function applyCachedCloseUiState() {
      if (getActiveTradeMode() !== "CLOSE") return false;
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
      return direction === "SHORT" ? { side: "平空", button: closeShortBtn, by: dual ? "dual_panel" : "single_short", longQty, shortQty } : { side: "平多", button: closeLongBtn, by: dual ? "dual_panel" : "single_long", longQty, shortQty };
    }
    function resolveOpenAction() {
      const openLongBtn = findOpenLongButton();
      const openShortBtn = findOpenShortButton();
      const sideCfg = loadOpenSide();
      if (sideCfg === "SHORT") {
        return { side: "开空", button: openShortBtn, by: "open_panel", mode: "OPEN" };
      }
      return { side: "开多", button: openLongBtn, by: "open_panel", mode: "OPEN" };
    }
    function resolveTradeAction() {
      const mode = getActiveTradeMode();
      if (mode === "OPEN") {
        return resolveOpenAction();
      }
      const closeAction = resolveCloseAction();
      return closeAction ? { ...closeAction, mode: "CLOSE" } : null;
    }
    function getCurrentSymbol() {
      return parseFuturesTradingSymbolFromPathname(location.pathname);
    }
    function isCurrentObservedSymbol(symbol) {
      return !!symbol && getCurrentSymbol() === symbol && lastObservedSymbol === symbol;
    }
    let rulesTable = null;
    let rulesTableRequest = null;
    let rulesTableFailedUntil = 0;
    const RULES_RETRY_COOLDOWN_MS = 5e3;
    const RULES_REFRESH_AGE_MS = 10 * 60 * 1e3;
    const RULES_MAX_USABLE_AGE_MS = 60 * 60 * 1e3;
    function getCachedRules(symbol) {
      const entry = symbol ? rulesTable?.index.get(symbol) : null;
      return entry && Date.now() - entry.fetchedAt < RULES_MAX_USABLE_AGE_MS ? entry.rules : null;
    }
    function needsRulesRefresh() {
      return !rulesTable || Date.now() - rulesTable.fetchedAt >= RULES_REFRESH_AGE_MS;
    }
    function getRulesUnavailableReason(symbol) {
      if (rulesTable?.invalid.has(symbol)) return "invalid";
      if (rulesTable && !rulesTable.index.has(symbol)) return "missing";
      return "loading";
    }
    async function ensureRules(symbol) {
      if (!symbol) return null;
      const usable = getCachedRules(symbol);
      if (!needsRulesRefresh()) return usable;
      const refresh = refreshRules();
      return usable || refresh.then(() => getCachedRules(symbol));
    }
    function refreshRules() {
      if (rulesTableRequest) return rulesTableRequest;
      if (rulesTableFailedUntil > Date.now()) return Promise.resolve(null);
      const promise = (async () => {
        try {
          const resp = await fetch("https://fapi.binance.com/fapi/v1/exchangeInfo");
          if (!resp.ok) {
            rulesTableFailedUntil = Date.now() + RULES_RETRY_COOLDOWN_MS;
            err("exchangeInfo HTTP failure:", resp.status);
            return null;
          }
          const data = await resp.json();
          const { index, invalid } = buildExchangeRulesIndex(data?.symbols, rulesTable?.index, Date.now());
          rulesTable = { index, invalid: new Set(invalid.map((row) => row.symbol)), fetchedAt: Date.now() };
          if (invalid.length) err("exchangeInfo has invalid rules for", invalid);
          log("exchangeInfo:", index.size, "contracts");
          return rulesTable;
        } catch (error) {
          rulesTableFailedUntil = Date.now() + RULES_RETRY_COOLDOWN_MS;
          err("exchangeInfo request failed:", error);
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
      const fromInput = normalizeDecimalString(priceInput?.value || "");
      if (fromInput) return fromInput;
      return readPageMarkPrice().price || null;
    }
    function getQtyRuleContext(symbol, tradeMode, priceOverride) {
      const rules = getCachedRules(symbol);
      if (!rules) return { status: "pending" };
      const orderType = getCurrentOrderType();
      const isMarketOrder = orderType === "MARKET";
      const baseMinQty = normalizeDecimalString(
        (isMarketOrder ? rules.marketMinQty : rules.limitMinQty) || rules.limitMinQty
      );
      const stepSize = normalizeDecimalString(
        (isMarketOrder ? rules.marketStepSize : rules.limitStepSize) || rules.limitStepSize
      );
      if (!baseMinQty || !stepSize) return { status: "pending" };
      const referencePrice = getReferencePrice(priceOverride);
      const minNotionalQty = tradeMode === "OPEN" && rules.minNotional && referencePrice && stepSize ? ceilQtyByNotional(rules.minNotional, referencePrice, stepSize) : null;
      const effectiveMinQty = maxDecimalString(baseMinQty, minNotionalQty);
      return {
        status: "ready",
        orderType,
        baseMinQty,
        stepSize,
        minNotional: normalizeDecimalString(rules.minNotional),
        referencePrice,
        minNotionalQty,
        effectiveMinQty
      };
    }
    function getPanelQtyRuleContext(symbol, tradeMode) {
      const orderType = getCurrentOrderType();
      if (orderType !== MARKET_ORDER_TYPE && orderType !== BINANCE_CONDITIONAL_ORDER_TYPE) {
        return getQtyRuleContext(symbol, tradeMode);
      }
      const rules = getCachedRules(symbol);
      if (!rules) return { status: "pending" };
      const baseMinQty = normalizeDecimalString(rules.marketMinQty);
      const stepSize = normalizeDecimalString(rules.marketStepSize);
      const minNotional = normalizeDecimalString(rules.minNotional);
      if (!baseMinQty || !stepSize || tradeMode === "OPEN" && !minNotional) return { status: "pending", reason: "missing" };
      const context = {
        status: "ready",
        orderType,
        baseMinQty,
        stepSize,
        minNotional,
        referencePrice: null,
        minNotionalQty: null,
        effectiveMinQty: baseMinQty,
        triggerValued: orderType === BINANCE_CONDITIONAL_ORDER_TYPE && tradeMode === "OPEN"
      };
      if (tradeMode !== "OPEN") return context;
      const valuation = readMarketValuationPrices();
      if (valuation.skipReason) return { status: "pending" };
      const lowest = valuation.prices.reduce((low, price) => compareDecimalStrings(price, low) < 0 ? price : low);
      const effectiveMinQty = raiseQtyToMarketNotional({ qty: baseMinQty, minNotional, price: lowest, stepSize });
      if (!effectiveMinQty) return { status: "pending" };
      return { ...context, referencePrice: lowest, minNotionalQty: effectiveMinQty, effectiveMinQty };
    }
    function multiplierKey(mode, symbol, precision) {
      return modeSymbolPrecisionOptionStorageKey(
        MULTIPLIER_STORAGE_KEYS,
        mode,
        symbol || getCurrentSymbol(),
        precision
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
        precision: readCurrentOrderbookPrecisionValue()
      };
      return context.symbol && context.precision && ["OPEN", "CLOSE"].includes(context.mode) ? context : null;
    }
    function beginMultiplierEdit() {
      multiplierEditContext = getPanelOptionContext();
      if (!multiplierEditContext) return false;
      isEditingMultiplier = true;
      return true;
    }
    function isMultiplierEditContextCurrent(context = multiplierEditContext) {
      return !!context && isCurrentObservedSymbol(context.symbol) && getActiveTradeMode() === context.mode && context.precision === readCurrentOrderbookPrecisionValue();
    }
    function stopMultiplierEdit() {
      multiplierEditContext = null;
      isEditingMultiplier = false;
    }
    function updateMultiplier(nextValue, context) {
      if (!context) return false;
      if (!isCurrentObservedSymbol(context.symbol) || getActiveTradeMode() !== context.mode || context.precision !== readCurrentOrderbookPrecisionValue()) return false;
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
      button.setAttribute(MULTIPLIER_PRESS_FEEDBACK_ATTR, "true");
      const timer = window.setTimeout(() => {
        button.removeAttribute(MULTIPLIER_PRESS_FEEDBACK_ATTR);
        multiplierPressFeedbackTimers.delete(button);
      }, MULTIPLIER_PRESS_FEEDBACK_MS);
      multiplierPressFeedbackTimers.set(button, timer);
    }
    function setNativeActionButtonDisabled(button, disabled) {
      if (!button) return;
      const alreadyDisabled = button.getAttribute(NATIVE_ACTION_DISABLED_ATTR) === "true";
      if (disabled === alreadyDisabled) {
        if (disabled) controlledNativeButtons.add(button);
        else controlledNativeButtons.delete(button);
        return;
      }
      if (disabled) {
        button.setAttribute(NATIVE_ACTION_DISABLED_ATTR, "true");
        button.disabled = true;
        button.setAttribute("aria-disabled", "true");
        controlledNativeButtons.add(button);
        return;
      }
      button.removeAttribute(NATIVE_ACTION_DISABLED_ATTR);
      button.disabled = false;
      button.setAttribute("aria-disabled", "false");
      controlledNativeButtons.delete(button);
    }
    function syncNativeCloseButtons(tradeMode, closeContext) {
      const { closeLongBtn, closeShortBtn, knowsLong, knowsShort, hasLong, hasShort } = closeContext;
      const desiredStates = /* @__PURE__ */ new Map();
      if (tradeMode === "CLOSE") {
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
        const isDisabledByUs = button.getAttribute(NATIVE_ACTION_DISABLED_ATTR) === "true";
        if (shouldDisable === isDisabledByUs) continue;
        setNativeActionButtonDisabled(button, shouldDisable);
      }
    }
    function ladderOptionButton(label, value, selected, group) {
      const activeStyle = selected ? `border-color:var(--color-PrimaryYellow);background:var(--color-BadgeBg);color:${PRIMARY_EMPHASIS_COLOR};font-weight:${PRIMARY_EMPHASIS_FONT_WEIGHT};` : NEUTRAL_CONTROL_STYLE;
      return `<button type="button" data-ladder-group="${group}" data-ladder-value="${value}" style="box-sizing:border-box;width:100%;min-width:0;height:28px;padding:0;border-radius:6px;border:1px solid ${CONTROL_BORDER_COLOR};font-size:13px;line-height:26px;cursor:pointer;${activeStyle}">${label}</button>`;
    }
    function ladderTakerOptionButton(value, selected) {
      const activeStyle = selected ? `border-color:var(--color-PrimaryYellow);background:var(--color-BadgeBg);color:${PRIMARY_EMPHASIS_COLOR};font-weight:${PRIMARY_EMPHASIS_FONT_WEIGHT};` : NEUTRAL_CONTROL_STYLE;
      const label = value === 0 ? ui(PANEL_COPY.field.takerOff) : `${value}%`;
      return `<button type="button" data-ladder-group="taker" data-ladder-value="${value}" aria-pressed="${selected}" style="box-sizing:border-box;min-width:34px;height:20px;padding:0 5px;border-radius:4px;border:1px solid ${CONTROL_BORDER_COLOR};font-size:12px;line-height:18px;cursor:pointer;white-space:nowrap;${activeStyle}">${label}</button>`;
    }
    function renderLadderTakerHeader(mode, symbol, precision) {
      const options = document.getElementById(LADDER_TAKER_OPTIONS_ID);
      const title = document.getElementById(LADDER_TITLE_ID);
      if (!options || !title) return;
      const selected = ["OPEN", "CLOSE"].includes(mode) && precision ? getLadderTakerPercent(mode, symbol, precision) : null;
      const signature = `${selected}|${activeUiLocale}`;
      if (options.dataset.renderedSelection !== signature) {
        options.innerHTML = selected === null ? "" : LADDER_TAKER_PERCENTS.map((value) => ladderTakerOptionButton(value, value === selected)).join("");
        options.dataset.renderedSelection = signature;
      }
      const tooltip = latestTakerStats && latestTakerStats.entries.length > 0 ? formatTakerStatsLines(latestTakerStats, activeUiLocale).join("\n") : ui(PANEL_COPY.tooltip.ladder);
      if (title.title !== tooltip) title.title = tooltip;
    }
    function ladderOptionRow(title, tooltip, options, selected, group, suffix = "") {
      return [
        `<div style="display:grid;grid-template-columns:${OPTION_LABEL_COLUMN_WIDTH[activeUiLocale]}px repeat(5,minmax(0,1fr));align-items:center;gap:4px;height:34px;margin-top:6px;overflow:hidden;">`,
        `<span title="${ui(tooltip)}" style="color:${MUTED_TEXT_COLOR};font-size:13px;white-space:nowrap;cursor:help;">${ui(title)}</span>`,
        ...options.map((value) => ladderOptionButton(`${value}${suffix}`, value, Number(value) === Number(selected), group)),
        "</div>"
      ].join("");
    }
    function ladderActionButton(actionType, label, tone, disabled = false) {
      const isBuyTone = tone === "BUY";
      const borderColor = isBuyTone ? "var(--color-Buy)" : "var(--color-Sell)";
      const background = isBuyTone ? "var(--color-GreenAlpha01)" : "var(--color-RedAlpha01)";
      const disabledAttrs = disabled ? ' disabled aria-disabled="true"' : "";
      const continuousHint = actionType.startsWith("CLOSE_") ? ` title="${ui(PANEL_COPY.tooltip.continuousClose)}"` : "";
      const cursor = disabled ? "not-allowed" : "pointer";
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
      const actionDisabled = ladderRunning || !!singleOrderTask || cancelCurrentSymbolOpenOrdersBlocksLadderActions;
      const activeActionType = activeLadderActionType || activeContinuousLadderActionType;
      const activeStopButtons = activeActionType ? [ladderExecutionButton(activeActionType)] : [];
      if (!["OPEN", "CLOSE"].includes(tradeMode)) {
        return {
          optionRows: [`<div style="margin-top:6px;color:${MUTED_TEXT_COLOR};font-size:12px;">${ui(PANEL_COPY.state.waitingTradeMode)}</div>`],
          actionButtons: activeStopButtons
        };
      }
      if (!precision) {
        return {
          optionRows: [`<div style="margin-top:6px;color:${MUTED_TEXT_COLOR};font-size:12px;">${ui(PANEL_COPY.state.waitingPricePrecision)}</div>`],
          actionButtons: activeStopButtons
        };
      }
      const otherModeRunning = !!activeActionType && !activeActionType.startsWith(`${tradeMode}_`);
      if (tradeMode === "OPEN") {
        return {
          optionRows: [
            ladderOptionRow(PANEL_COPY.field.ratio, PANEL_COPY.tooltip.ratio, LADDER_OPEN_PERCENTS, getLadderOpenPercent(symbol, precision), "percent", "%"),
            ladderOptionRow(PANEL_COPY.field.orderCount, PANEL_COPY.tooltip.orderCount, LADDER_LEVEL_OPTIONS, getLadderLevels(tradeMode, symbol, precision), "levels", ""),
            ladderOptionRow(PANEL_COPY.field.interval, PANEL_COPY.tooltip.interval, LADDER_STEP_OPTIONS, getLadderStep(tradeMode, symbol, precision), "step", "")
          ],
          actionButtons: otherModeRunning ? activeStopButtons : [
            ladderExecutionButton("OPEN_LONG", PANEL_COPY.action.openLong, "BUY", actionDisabled),
            ladderExecutionButton("OPEN_SHORT", PANEL_COPY.action.openShort, "SELL", actionDisabled)
          ]
        };
      }
      const closeLongDisabled = shouldDisableCloseControl({
        actionDisabled,
        knowsPosition: closeContext?.knowsLong,
        hasPosition: closeContext?.hasLong
      });
      const closeShortDisabled = shouldDisableCloseControl({
        actionDisabled,
        knowsPosition: closeContext?.knowsShort,
        hasPosition: closeContext?.hasShort
      });
      return {
        optionRows: [
          ladderOptionRow(PANEL_COPY.field.ratio, PANEL_COPY.tooltip.ratio, LADDER_CLOSE_PERCENTS, getLadderClosePercent(symbol, precision), "percent", "%"),
          ladderOptionRow(PANEL_COPY.field.orderCount, PANEL_COPY.tooltip.orderCount, LADDER_LEVEL_OPTIONS, getLadderLevels(tradeMode, symbol, precision), "levels", ""),
          ladderOptionRow(PANEL_COPY.field.interval, PANEL_COPY.tooltip.interval, LADDER_STEP_OPTIONS, getLadderStep(tradeMode, symbol, precision), "step", "")
        ],
        actionButtons: otherModeRunning ? activeStopButtons : [
          ladderExecutionButton(
            "CLOSE_LONG",
            PANEL_COPY.action.closeLong,
            "SELL",
            closeLongDisabled
          ),
          ladderExecutionButton(
            "CLOSE_SHORT",
            PANEL_COPY.action.closeShort,
            "BUY",
            closeShortDisabled
          )
        ]
      };
    }
    function refreshLadderPanel(panel, tradeMode, closeContext) {
      const body = panel.querySelector(`#${LADDER_BODY_ID}`);
      const status = panel.querySelector(`#${LADDER_STATUS_ID}`);
      const statusRow = panel.querySelector(`#${LADDER_STATUS_ROW_ID}`);
      const rebalanceButton = panel.querySelector(`#${USDT_REBALANCE_ACTION_ID}`);
      const mode = activeLadderPanelContext?.mode || (["OPEN", "CLOSE"].includes(tradeMode) ? tradeMode : null);
      const symbol = activeLadderPanelContext?.symbol || getCurrentSymbol();
      const precision = activeLadderPanelContext?.precision || readCurrentOrderbookPrecisionValue();
      if (body) {
        const singleOrderRunning = !!singleOrderTask;
        const cancelRunning = !!cancelCurrentSymbolOpenOrdersTask || !!pendingLadderCancel;
        const cancelPresentation = resolveCancelSymbolButtonPresentation({
          singleOrderRunning,
          cancelRunning,
          noOrdersFeedback: cancelNoOrdersFeedbackActive
        });
        renderLadderTakerHeader(mode, symbol, precision);
        const controlSections = getLadderControlSections(mode, closeContext, symbol, precision);
        const bodyHtml = [
          ...controlSections.optionRows,
          `<div id="${ORDERBOOK_PRECISION_RECOMMENDATION_ID}" data-panel-group="precision"></div>`,
          '<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;margin-top:12px;">',
          ...controlSections.actionButtons,
          `<button type="button" data-ladder-cancel-symbol="true" title="${ui(PANEL_COPY.tooltip.cancelConditional)}" style="min-width:0;height:${LADDER_CONTROL_BUTTON_HEIGHT}px;border:1px solid ${CONTROL_BORDER_COLOR};border-radius:6px;font-size:${LADDER_CONTROL_BUTTON_FONT_SIZE}px;line-height:${LADDER_CONTROL_BUTTON_HEIGHT - 2}px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;${NEUTRAL_CONTROL_STYLE}">${ui(PANEL_COPY.action.cancel)}</button>`,
          "</div>"
        ].join("");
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
            if (cancelButton.getAttribute("aria-disabled") !== "true") {
              cancelButton.setAttribute("aria-disabled", "true");
            }
          } else if (cancelButton.hasAttribute("aria-disabled")) {
            cancelButton.removeAttribute("aria-disabled");
          }
        }
      }
      if (statusRow) {
        if (statusRow.style.visibility !== "visible") statusRow.style.visibility = "visible";
        const minHeight = continuousLadderTask ? "36px" : "18px";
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
        if (disabled) rebalanceButton.setAttribute("aria-disabled", "true");
        else rebalanceButton.removeAttribute("aria-disabled");
      }
    }
    function refreshComputedInfo(panel, multiplier, qtyRuleContext) {
      const input = panel.querySelector(`#${INPUT_ID}`);
      const minEl = panel.querySelector("#jh-binance-close-qty-min");
      const finalEl = panel.querySelector("#jh-binance-close-qty-final");
      const formulaPrefixEl = panel.querySelector("[data-multiplier-formula-prefix]");
      const constraintDividerEl = panel.querySelector("[data-multiplier-constraint-divider]");
      const calculationEl = panel.querySelector("[data-multiplier-calculation]");
      const hintEl = panel.querySelector(`#${MODE_HINT_ID}`);
      const multiplierHintEl = panel.querySelector(`#${MULTIPLIER_HINT_ID}`);
      const decBtn = panel.querySelector(`#${DEC_ID}`);
      const incBtn = panel.querySelector(`#${INC_ID}`);
      const resetBtn = panel.querySelector(`#${RESET_ID}`);
      const sideLongBtn = panel.querySelector(`#${SIDE_LONG_ID}`);
      const sideShortBtn = panel.querySelector(`#${SIDE_SHORT_ID}`);
      const tradeMode = getActiveTradeMode();
      const modeReady = ["OPEN", "CLOSE"].includes(tradeMode);
      const precisionReady = Boolean(readCurrentOrderbookPrecisionValue());
      const numericContextReady = modeReady && precisionReady;
      const rulesPending = qtyRuleContext?.status !== "ready";
      const effectiveMinQty = rulesPending ? null : qtyRuleContext?.effectiveMinQty || null;
      const finalQty = effectiveMinQty ? multiplyDecimalByInt(effectiveMinQty, multiplier) : null;
      const closeSide = loadCloseSide();
      const openSide = loadOpenSide();
      const rawCloseContext = readCloseContext();
      const closeContext = resolveDisplayCloseState(rawCloseContext, getCurrentSymbol());
      const { knowsLong, knowsShort, hasLong, hasShort, isUsingCache } = closeContext;
      const rawCloseReady = !closeContext.isPending && rawCloseContext.knowsLong && rawCloseContext.knowsShort;
      const closeMode = hasLong && hasShort ? "dual" : hasLong ? "single_long" : hasShort ? "single_short" : "unknown";
      let formulaPrefixText = "";
      let finalText = "";
      let constraintText = "";
      if (!precisionReady) {
        finalText = ui(PANEL_COPY.state.waitingPricePrecision);
      } else if (!modeReady) {
        finalText = ui(PANEL_COPY.state.waitingTradeMode);
      } else if (rulesPending || !effectiveMinQty) {
        const reason = qtyRuleContext?.reason || (getCachedRules(getCurrentSymbol()) ? "loading" : getRulesUnavailableReason(getCurrentSymbol()));
        finalText = ui(reason === "missing" ? PANEL_COPY.state.minimumQuantityMissing : reason === "invalid" ? PANEL_COPY.state.minimumQuantityInvalid : PANEL_COPY.state.minimumQuantityLoading);
      } else if (isValidMultiplier(multiplier) && finalQty) {
        formulaPrefixText = `${effectiveMinQty} × ${multiplier} =`;
        finalText = finalQty;
        if (tradeMode === "OPEN" && qtyRuleContext?.minNotionalQty && qtyRuleContext?.referencePrice) {
          constraintText = `≥${qtyRuleContext.minNotional}U @ ${qtyRuleContext.referencePrice}`;
        }
      } else {
        finalText = ui(PANEL_COPY.state.positiveIntegerMultiplier);
      }
      if (formulaPrefixEl) {
        setElementText(formulaPrefixEl, formulaPrefixText);
        formulaPrefixEl.style.display = formulaPrefixText ? "inline" : "none";
      }
      if (finalEl) {
        setElementText(finalEl, finalText);
        finalEl.style.color = formulaPrefixText ? PRIMARY_EMPHASIS_COLOR : MUTED_TEXT_COLOR;
      }
      if (constraintDividerEl) {
        constraintDividerEl.style.display = constraintText ? "block" : "none";
      }
      if (minEl) {
        setElementText(minEl, constraintText);
        minEl.style.display = constraintText ? "block" : "none";
      }
      if (calculationEl) {
        const triggerNote = constraintText && qtyRuleContext?.triggerValued ? ui(PANEL_COPY.state.conditionalTriggerValuation) : "";
        const calculationTitle = [formulaPrefixText, finalText, constraintText, triggerNote].filter(Boolean).join(" ");
        if (calculationEl.title !== calculationTitle) calculationEl.title = calculationTitle;
      }
      let multiplierHintText = PANEL_COPY.field.minimumOrderQuantity;
      if (multiplierHintEl) {
        if (tradeMode === "OPEN") {
          multiplierHintText = PANEL_COPY.field.minimumOpenQuantity;
        } else if (tradeMode === "CLOSE") {
          multiplierHintText = PANEL_COPY.field.minimumCloseQuantity;
        }
        const renderedMultiplierHint = ui(multiplierHintText);
        setElementText(multiplierHintEl, renderedMultiplierHint);
      }
      let hintText = ui(PANEL_COPY.field.clickOrderbook);
      let hintTitle = "";
      if (hintEl) {
        if (tradeMode === "OPEN") {
          const action = openSide === "LONG" ? PANEL_COPY.side.openLong : PANEL_COPY.side.openShort;
          hintTitle = ui(localizedText(
            `开仓模式：单击订单簿价格后将${CFG.SAFE_MODE ? "填数量" : formatLocalizedText(action, "zh-CN")}`,
            `Open mode: clicking an order-book price will ${CFG.SAFE_MODE ? "fill the quantity" : formatLocalizedText(action, "en")}`
          ));
        } else if (!rawCloseReady) {
          hintTitle = ui(isUsingCache ? localizedText(
            "平仓模式：正在确认可平仓位，暂沿用上次识别结果",
            "Close mode: confirming positions; showing the last known result"
          ) : localizedText("平仓模式：正在确认可平仓位", "Close mode: confirming positions"));
        } else if (closeMode === "single_long") {
          hintTitle = ui(localizedText(
            `平仓模式：当前仅有多仓，单击订单簿价格后将${CFG.SAFE_MODE ? "填数量" : "平多"}`,
            `Close mode: long position only; clicking an order-book price will ${CFG.SAFE_MODE ? "fill the quantity" : "close long"}`
          ));
        } else if (closeMode === "single_short") {
          hintTitle = ui(localizedText(
            `平仓模式：当前仅有空仓，单击订单簿价格后将${CFG.SAFE_MODE ? "填数量" : "平空"}`,
            `Close mode: short position only; clicking an order-book price will ${CFG.SAFE_MODE ? "fill the quantity" : "close short"}`
          ));
        } else if (closeMode === "dual") {
          const action = closeSide === "LONG" ? "平多" : "平空";
          const englishAction = closeSide === "LONG" ? "close long" : "close short";
          hintTitle = ui(localizedText(
            `平仓模式：双向持仓时单击订单簿价格后将${CFG.SAFE_MODE ? "填数量" : action}`,
            `Close mode: hedged positions; clicking an order-book price will ${CFG.SAFE_MODE ? "fill the quantity" : englishAction}`
          ));
        } else {
          hintText = ui(PANEL_COPY.state.noClosablePosition);
          hintTitle = ui(localizedText(
            "平仓模式：当前交易对暂无可平仓位",
            "Close mode: no position to close for this symbol"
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
        input.style.opacity = input.disabled ? "0.65" : "1";
        input.style.cursor = input.disabled ? "not-allowed" : "text";
      }
      if (sideLongBtn) {
        const isOpenMode = tradeMode === "OPEN";
        const isDisabled = isOpenMode ? false : shouldDisableCloseControl({
          knowsPosition: knowsLong,
          hasPosition: hasLong
        });
        const isActive = isOpenMode ? openSide === "LONG" : closeMode === "single_long" || closeMode !== "single_short" && closeSide === "LONG";
        const sideLongText = ui(localizedText(isOpenMode ? "开多" : "平多", "Long"));
        const sideLongTitle = ui(isOpenMode ? PANEL_COPY.side.openLong : PANEL_COPY.side.closeLong);
        setElementText(sideLongBtn, sideLongText);
        if (sideLongBtn.title !== sideLongTitle) sideLongBtn.title = sideLongTitle;
        sideLongBtn.style.order = "0";
        if (sideLongBtn.disabled !== isDisabled) sideLongBtn.disabled = isDisabled;
        if (sideLongBtn.getAttribute("aria-checked") !== String(isActive)) {
          sideLongBtn.setAttribute("aria-checked", String(isActive));
        }
        const desiredTabIndex = isActive ? 0 : -1;
        if (sideLongBtn.tabIndex !== desiredTabIndex) sideLongBtn.tabIndex = desiredTabIndex;
        sideLongBtn.style.boxShadow = isActive && !isDisabled ? `inset 0 0 0 1px ${isOpenMode ? "var(--color-Buy)" : "var(--color-Sell)"}` : "none";
        sideLongBtn.style.background = isActive ? isOpenMode ? "var(--color-GreenAlpha01)" : "var(--color-RedAlpha01)" : CONTROL_BACKGROUND_COLOR;
        sideLongBtn.style.color = isActive ? isOpenMode ? "var(--color-Buy)" : "var(--color-Sell)" : CONTROL_TEXT_COLOR;
      }
      if (sideShortBtn) {
        const isOpenMode = tradeMode === "OPEN";
        const isDisabled = isOpenMode ? false : shouldDisableCloseControl({
          knowsPosition: knowsShort,
          hasPosition: hasShort
        });
        const isActive = isOpenMode ? openSide === "SHORT" : closeMode === "single_short" || closeMode !== "single_long" && closeSide === "SHORT";
        const sideShortText = ui(localizedText(isOpenMode ? "开空" : "平空", "Short"));
        const sideShortTitle = ui(isOpenMode ? PANEL_COPY.side.openShort : PANEL_COPY.side.closeShort);
        setElementText(sideShortBtn, sideShortText);
        if (sideShortBtn.title !== sideShortTitle) sideShortBtn.title = sideShortTitle;
        sideShortBtn.style.order = "1";
        if (sideShortBtn.disabled !== isDisabled) sideShortBtn.disabled = isDisabled;
        if (sideShortBtn.getAttribute("aria-checked") !== String(isActive)) {
          sideShortBtn.setAttribute("aria-checked", String(isActive));
        }
        const desiredTabIndex = isActive ? 0 : -1;
        if (sideShortBtn.tabIndex !== desiredTabIndex) sideShortBtn.tabIndex = desiredTabIndex;
        sideShortBtn.style.boxShadow = isActive && !isDisabled ? `inset 0 0 0 1px ${isOpenMode ? "var(--color-Sell)" : "var(--color-Buy)"}` : "none";
        sideShortBtn.style.background = isActive ? isOpenMode ? "var(--color-RedAlpha01)" : "var(--color-GreenAlpha01)" : CONTROL_BACKGROUND_COLOR;
        sideShortBtn.style.color = isActive ? isOpenMode ? "var(--color-Sell)" : "var(--color-Buy)" : CONTROL_TEXT_COLOR;
      }
      for (const [button, side] of [
        [sideLongBtn, tradeMode === "OPEN" ? "开多" : "平多"],
        [sideShortBtn, tradeMode === "OPEN" ? "开空" : "平空"]
      ]) {
        if (!button) continue;
        const running = !!singleOrderTask && singleOrderPresentation.symbol === getCurrentSymbol() && singleOrderPresentation.mode === tradeMode && singleOrderPresentation.side === side;
        if (running) {
          if (button.getAttribute("data-jh-action-running") !== "true") button.setAttribute("data-jh-action-running", "true");
          if (button.getAttribute("aria-busy") !== "true") button.setAttribute("aria-busy", "true");
        } else {
          if (button.hasAttribute("data-jh-action-running")) button.removeAttribute("data-jh-action-running");
          if (button.hasAttribute("aria-busy")) button.removeAttribute("aria-busy");
        }
      }
      syncNativeCloseButtons(tradeMode, rawCloseContext);
      refreshLadderPanel(panel, tradeMode, closeContext);
      refreshOrderbookPrecisionRecommendation(panel);
    }
    function positionPanel(panel) {
      syncOrderFormFit();
      const insertionPoint = findTradePanelInsertionPoint(document);
      if (insertionPoint && placeTradePanel(panel, insertionPoint)) {
        panel.style.display = "";
        panelPlacementObserver.watch(panel);
        return true;
      }
      if (panel.parentElement !== document.body) document.body.appendChild(panel);
      panel.style.display = "none";
      if (!document.hidden && isFuturesTradingPage()) panelPlacementObserver.wait();
      return false;
    }
    function isPanelPositionCurrent(panel) {
      const insertionPoint = findTradePanelInsertionPoint(document);
      return Boolean(
        insertionPoint && panel.parentElement === insertionPoint.parent && panel.nextElementSibling === insertionPoint.before
      );
    }
    function ensurePanel() {
      if (panelElement) return panelElement;
      const panel = document.createElement("div");
      panelElement = panel;
      panel.id = PANEL_ID;
      panel.style.boxSizing = "border-box";
      panel.style.flex = "none";
      panel.style.margin = "8px 0 0";
      panel.style.fontWeight = "400";
      panel.style.letterSpacing = "normal";
      panel.style.textAlign = "left";
      panel.style.whiteSpace = "normal";
      panel.style.display = "none";
      panel.style.padding = "8px 10px";
      panel.style.borderRadius = "10px";
      panel.style.background = BINANCE_THEME.surface;
      panel.style.border = `1px solid ${BINANCE_THEME.line}`;
      panel.style.color = BINANCE_THEME.text;
      panel.style.fontSize = "13px";
      panel.style.lineHeight = "18px";
      panel.style.fontFamily = "BinancePlex, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
      panel.style.boxShadow = "none";
      const initialStatus = ui(PANEL_COPY.state.idle);
      panel.innerHTML = [
        '<div data-panel-zone="single-order">',
        `<div title="${ui(PANEL_COPY.tooltip.singleOrder)}" style="height:20px;color:${PRIMARY_EMPHASIS_COLOR};font-size:14px;font-weight:${PRIMARY_EMPHASIS_FONT_WEIGHT};line-height:20px;cursor:help;">${ui(PANEL_COPY.section.singleOrder)}</div>`,
        '<div data-panel-group="direction" style="display:flex;align-items:center;justify-content:flex-start;gap:6px;height:32px;overflow:hidden;">',
        `<span id="${MODE_HINT_ID}" style="width:78px;flex:0 0 78px;color:${MUTED_TEXT_COLOR};font-size:13px;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${ui(PANEL_COPY.field.clickOrderbook)}</span>`,
        `<div data-side-selector role="radiogroup" aria-labelledby="${MODE_HINT_ID}" style="box-sizing:border-box;display:grid;grid-template-columns:54px 54px;height:32px;border:1px solid var(--color-InputLine);border-radius:6px;overflow:hidden;background:${CONTROL_BACKGROUND_COLOR};">`,
        `<button id="${SIDE_LONG_ID}" type="button" role="radio" aria-checked="false" style="width:54px;height:30px;padding:0;border:0;border-radius:5px 0 0 5px;background:${CONTROL_BACKGROUND_COLOR};color:${CONTROL_TEXT_COLOR};font-size:14px;font-weight:${CONTROL_FONT_WEIGHT};line-height:30px;cursor:pointer;">${ui(PANEL_COPY.side.long)}</button>`,
        `<button id="${SIDE_SHORT_ID}" type="button" role="radio" aria-checked="false" style="width:54px;height:30px;padding:0;border:0;border-left:1px solid var(--color-InputLine);border-radius:0 5px 5px 0;background:${CONTROL_BACKGROUND_COLOR};color:${CONTROL_TEXT_COLOR};font-size:14px;font-weight:${CONTROL_FONT_WEIGHT};line-height:30px;cursor:pointer;">${ui(PANEL_COPY.side.short)}</button>`,
        "</div>",
        "</div>",
        '<div data-panel-group="multiplier" style="margin-top:8px;">',
        // Sized so the reset button fits the 280px minimum panel width with the zh-CN label.
        '<div data-multiplier-controls style="display:flex;align-items:center;justify-content:flex-start;gap:4px;height:32px;overflow:hidden;">',
        `<label id="${MULTIPLIER_HINT_ID}" for="${INPUT_ID}" style="color:${MUTED_TEXT_COLOR};font-size:13px;line-height:18px;white-space:nowrap;">${ui(PANEL_COPY.field.minimumOrderQuantity)}</label>`,
        `<input id="${INPUT_ID}" type="text" inputmode="numeric" autocomplete="off" spellcheck="false" style="width:52px;height:32px;padding:0 6px;border-radius:8px;border:1px solid ${INPUT_BORDER_COLOR};background:${INPUT_DEFAULT_BG};color:${PRIMARY_EMPHASIS_COLOR};caret-color:${INPUT_FOCUS_COLOR};outline:none;font-size:15px;font-weight:${PRIMARY_EMPHASIS_FONT_WEIGHT};line-height:32px;transition:border-color .16s ease,background-color .16s ease,box-shadow .16s ease;">`,
        `<span style="font-size:13px;font-weight:${CONTROL_FONT_WEIGHT};color:${CONTROL_TEXT_COLOR};">${ui(PANEL_COPY.field.multiplierUnit)}</span>`,
        `<button id="${DEC_ID}" type="button" aria-label="${ui(PANEL_COPY.aria.decrementMultiplier)}" style="width:30px;height:32px;padding:0;border-radius:6px;border:1px solid ${CONTROL_BORDER_COLOR};font-size:18px;line-height:30px;${NEUTRAL_CONTROL_STYLE}">-</button>`,
        `<button id="${INC_ID}" type="button" aria-label="${ui(PANEL_COPY.aria.incrementMultiplier)}" style="width:30px;height:32px;padding:0;border-radius:6px;border:1px solid ${CONTROL_BORDER_COLOR};font-size:18px;line-height:30px;${NEUTRAL_CONTROL_STYLE}">+</button>`,
        `<button id="${RESET_ID}" type="button" aria-label="${ui(PANEL_COPY.aria.resetMultiplier)}" title="${ui(PANEL_COPY.aria.resetMultiplier)}" style="display:flex;align-items:center;justify-content:center;width:30px;height:32px;padding:0;border-radius:6px;border:1px solid ${CONTROL_BORDER_COLOR};${NEUTRAL_CONTROL_STYLE}"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 8a5.5 5.5 0 1 0 1.7-4"/><path d="M2.5 2.5v3h3"/></svg></button>`,
        "</div>",
        '<div data-multiplier-calculation style="display:flex;align-items:center;gap:7px;height:18px;margin-top:4px;overflow:hidden;white-space:nowrap;">',
        `<span data-multiplier-formula-prefix style="flex:0 1 auto;min-width:0;color:${MUTED_TEXT_COLOR};overflow:hidden;text-overflow:ellipsis;"></span>`,
        `<span id="jh-binance-close-qty-final" style="flex:0 0 auto;font-weight:${PRIMARY_EMPHASIS_FONT_WEIGHT};color:${PRIMARY_EMPHASIS_COLOR};"></span>`,
        `<span data-multiplier-constraint-divider aria-hidden="true" style="display:none;flex:0 0 1px;width:1px;height:12px;background:${CONTROL_BORDER_COLOR};"></span>`,
        `<span id="jh-binance-close-qty-min" style="display:none;flex:1 1 auto;min-width:0;color:${MUTED_TEXT_COLOR};overflow:hidden;text-overflow:ellipsis;"></span>`,
        "</div>",
        "</div>",
        "</div>",
        `<div data-panel-group="ladder" style="margin:12px -10px 0;padding:11px 10px 0;border-top:2px solid ${PANEL_DIVIDER_COLOR};">`,
        `<div ${LADDER_HEADER_ATTR} style="display:flex;align-items:center;gap:6px;height:20px;">`,
        `<span id="${LADDER_TITLE_ID}" title="${ui(PANEL_COPY.tooltip.ladder)}" style="flex:0 0 auto;color:${PRIMARY_EMPHASIS_COLOR};font-size:14px;font-weight:${PRIMARY_EMPHASIS_FONT_WEIGHT};line-height:20px;white-space:nowrap;cursor:help;">${ui(PANEL_COPY.section.ladder)}</span>`,
        `<span id="${LADDER_TAKER_OPTIONS_ID}" role="group" aria-label="${ui(PANEL_COPY.section.ladder)}" style="display:flex;gap:4px;flex:1 1 auto;min-width:0;justify-content:flex-end;"></span>`,
        "</div>",
        `<div id="${LADDER_BODY_ID}"></div>`,
        "</div>",
        `<div id="${LADDER_STATUS_ROW_ID}" style="display:flex;align-items:flex-start;min-height:18px;margin-top:6px;visibility:visible;color:${MUTED_TEXT_COLOR};font-size:13px;line-height:18px;overflow:hidden;">`,
        `<span id="${LADDER_STATUS_ID}" title="${initialStatus}" style="flex:1 1 auto;min-width:0;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere;">${initialStatus}</span>`,
        `<button id="${USDT_REBALANCE_ACTION_ID}" type="button" data-usdt-rebalance="true" hidden title="${ui(USDT_REBALANCE_COPY.tooltip)}" style="flex:0 0 auto;height:18px;margin-left:8px;padding:0;border:0;background:transparent;color:var(--color-PrimaryYellow);font-size:13px;font-weight:500;line-height:18px;cursor:pointer;">${ui(PANEL_COPY.action.accountRebalance)}</button>`,
        "</div>",
        `<div id="${AUTOMATIC_USDT_REBALANCE_STATUS_ID}" hidden style="height:18px;margin-top:6px;color:${MUTED_TEXT_COLOR};font-size:13px;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></div>`,
        `<div id="${TRANSFER_WARNING_ID}" role="alert" hidden style="height:18px;margin-top:6px;color:${INPUT_ERROR_COLOR};font-size:13px;font-weight:500;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></div>`,
        `<div id="${CANCEL_FAILURE_ID}" role="alert" hidden style="height:18px;margin-top:6px;color:${INPUT_ERROR_COLOR};font-size:13px;font-weight:500;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></div>`,
        `<div id="${DEPENDENCY_ALERT_ID}" role="alert" hidden style="height:18px;margin-top:6px;color:${INPUT_ERROR_COLOR};font-size:13px;font-weight:500;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:help;"></div>`
      ].join("");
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
        input.value = initialContext ? loadMultiplier(initialContext.mode, initialContext.symbol, initialContext.precision) || "" : "";
        input.addEventListener("focus", () => {
          beginMultiplierEdit();
          applyInputVisualState(input, input.value);
          input.select();
        });
        input.addEventListener("input", () => {
          if (!isMultiplierEditContextCurrent()) {
            stopMultiplierEdit();
            renderPanel();
            return;
          }
          const value = String(input.value || "").replace(/[^\d]/g, "");
          if (input.value !== value) input.value = value;
          if (isValidMultiplier(value)) {
            saveMultiplier(
              value,
              multiplierEditContext.mode,
              multiplierEditContext.symbol,
              multiplierEditContext.precision
            );
          }
          const symbol = multiplierEditContext.symbol || "-";
          const qtyRuleContext = getPanelQtyRuleContext(symbol !== "-" ? symbol : null, multiplierEditContext.mode);
          refreshComputedInfo(panel, value, qtyRuleContext);
          applyInputVisualState(input, value);
        });
        input.addEventListener("blur", () => {
          const editContext = multiplierEditContext;
          if (!isMultiplierEditContextCurrent(editContext)) {
            stopMultiplierEdit();
            renderPanel();
            return;
          }
          const value = String(input.value || "").trim();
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
        decBtn.addEventListener("click", () => {
          const context = getPanelOptionContext();
          if (!context || !isCurrentObservedSymbol(context.symbol)) return;
          const current = Number(loadMultiplier(context.mode, context.symbol, context.precision));
          if (updateMultiplier(String(Math.max(1, current - 1)), context)) {
            showMultiplierPressFeedback(decBtn);
          }
        });
      }
      if (incBtn) {
        incBtn.addEventListener("click", () => {
          const context = getPanelOptionContext();
          if (!context || !isCurrentObservedSymbol(context.symbol)) return;
          const current = Number(loadMultiplier(context.mode, context.symbol, context.precision));
          if (updateMultiplier(String(current + 1), context)) {
            showMultiplierPressFeedback(incBtn);
          }
        });
      }
      if (resetBtn) {
        resetBtn.addEventListener("click", () => {
          const context = getPanelOptionContext();
          if (!context || !isCurrentObservedSymbol(context.symbol)) return;
          if (updateMultiplier("1", context)) showMultiplierPressFeedback(resetBtn);
        });
      }
      if (sideLongBtn) {
        sideLongBtn.addEventListener("click", () => {
          if (getActiveTradeMode() === "OPEN") {
            updateOpenSide("LONG");
            return;
          }
          updateCloseSide("LONG");
        });
      }
      if (sideShortBtn) {
        sideShortBtn.addEventListener("click", () => {
          if (getActiveTradeMode() === "OPEN") {
            updateOpenSide("SHORT");
            return;
          }
          updateCloseSide("SHORT");
        });
      }
      const handleSideSelectorKeydown = (event) => {
        const direction = ["ArrowRight", "ArrowDown"].includes(event.key) ? 1 : ["ArrowLeft", "ArrowUp"].includes(event.key) ? -1 : 0;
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
      sideLongBtn?.addEventListener("keydown", handleSideSelectorKeydown);
      sideShortBtn?.addEventListener("keydown", handleSideSelectorKeydown);
      panel.addEventListener("click", (event) => {
        const target = event.target instanceof Element ? event.target : null;
        if (!target) return;
        const optionBtn = target.closest("[data-ladder-group][data-ladder-value]");
        if (optionBtn) {
          const optionContext = getPanelOptionContext();
          if (!optionContext) return;
          const group = optionBtn.getAttribute("data-ladder-group");
          const value = Number(optionBtn.getAttribute("data-ladder-value"));
          if (group === "percent" && optionContext.mode === "OPEN") {
            setLadderOpenPercent(value, optionContext.symbol, optionContext.precision);
          }
          if (group === "percent" && optionContext.mode === "CLOSE") {
            setLadderClosePercent(value, optionContext.symbol, optionContext.precision);
          }
          if (group === "levels") {
            setLadderLevels(value, optionContext.mode, optionContext.symbol, optionContext.precision);
          }
          if (group === "taker") {
            setLadderTakerPercent(value, optionContext.mode, optionContext.symbol, optionContext.precision);
          }
          if (group === "step") {
            setLadderStep(value, optionContext.mode, optionContext.symbol, optionContext.precision);
          }
          return;
        }
        const precisionShortcutBtn = target.closest("[data-orderbook-precision-value]");
        if (precisionShortcutBtn) {
          if (precisionShortcutBtn.disabled || precisionShortcutBtn.getAttribute("aria-disabled") === "true") return;
          selectOrderbookPrecision(precisionShortcutBtn.getAttribute("data-orderbook-precision-value"));
          return;
        }
        const precisionRefreshBtn = target.closest("[data-orderbook-precision-refresh]");
        if (precisionRefreshBtn) {
          if (precisionRefreshBtn.disabled || precisionRefreshBtn.getAttribute("aria-disabled") === "true") return;
          refreshOrderbookPrecisionSamplesNow();
          return;
        }
        const actionBtn = target.closest("[data-ladder-action]");
        if (actionBtn) {
          if (actionBtn.disabled || actionBtn.getAttribute("aria-disabled") === "true") return;
          const actionType = actionBtn.getAttribute("data-ladder-action");
          if (event.altKey && getLadderActionSpec2(actionType)?.mode === "CLOSE") {
            startContinuousLadder(actionType);
          } else {
            startLadder(actionType);
          }
          return;
        }
        const stopBtn = target.closest("[data-ladder-stop]");
        if (stopBtn) {
          if (stopBtn.disabled || stopBtn.getAttribute("aria-disabled") === "true") return;
          stopLadder();
          return;
        }
        const cancelSymbolBtn = target.closest("[data-ladder-cancel-symbol]");
        if (cancelSymbolBtn) {
          if (cancelSymbolBtn.disabled || cancelSymbolBtn.getAttribute("aria-disabled") === "true") return;
          cancelCurrentSymbolOpenOrders({ autoConfirm: event.isTrusted, includeConditional: event.altKey && event.isTrusted });
          return;
        }
        const rebalanceBtn = target.closest("[data-usdt-rebalance]");
        if (rebalanceBtn) {
          if (rebalanceBtn.disabled || rebalanceBtn.getAttribute("aria-disabled") === "true") return;
          startUsdtRebalance();
        }
      });
      return panel;
    }
    function depthProfileStatusPresentation() {
      const copyByStatus = {
        connecting: localizedText("连接深度数据", "Connecting depth"),
        synchronizing: localizedText("同步深度数据", "Syncing depth"),
        resyncing: localizedText("重新同步深度", "Resyncing depth"),
        reconnecting: localizedText("重新连接深度", "Reconnecting depth"),
        failed: localizedText("深度数据不可用", "Depth unavailable"),
        ready: null
      };
      const copy = copyByStatus[depthProfileStatus.status];
      if (copy === void 0) throw new Error(`Unknown depth profile status: ${depthProfileStatus.status}`);
      const text = depthProfileStatus.status === "ready" ? "" : ui(copy);
      const title = depthProfileStatus.detail ? `${text}: ${depthProfileStatus.detail}` : text;
      return { text, title };
    }
    function getCurrentDepthProfilePrice() {
      const node = Array.from(document.querySelectorAll(".tradew-tradelist .price.emit-price")).find((candidate) => isVisibleElement(candidate));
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
    function paintDepthProfileUi(geometry) {
      setDepthProfileGeometry(depthProfileView, geometry);
      const status = depthProfileStatusPresentation();
      setDepthProfileViewState(depthProfileView, {
        expanded: depthProfileEnabled,
        expandedLabel: ui(localizedText("隐藏深度剖面", "Hide depth profile")),
        collapsedLabel: ui(localizedText("深", "D")),
        status: status.text,
        statusTitle: status.title
      });
      if (depthProfileEnabled && depthProfileData) {
        renderDepthProfile(
          depthProfileView,
          depthProfileData,
          geometry,
          getCurrentDepthProfilePrice()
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
      const visibleRoots = Array.from(document.querySelectorAll(".chart-widget-root")).filter((root2) => root2.getClientRects().length > 0);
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
        attributeFilter: ["class", "style"]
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
          depthProfileStatus = { status: "ready", detail: "" };
          scheduleDepthProfileRender();
        },
        onStatus(status) {
          if (depthProfileSession !== session || getCurrentSymbol() !== symbol) return;
          depthProfileStatus = status;
          if (status.status !== "ready") depthProfileData = null;
          if (status.status === "failed") depthProfileFailedSymbol = symbol;
          scheduleDepthProfileRender();
        }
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
        err("depth profile host discovery failed:", error);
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
          localStorage.setItem(DEPTH_PROFILE_ENABLED_KEY, depthProfileEnabled ? "1" : "0");
          if (depthProfileEnabled) depthProfileFailedSymbol = null;
          else {
            stopDepthProfileSession();
            depthProfileData = null;
            depthProfileStatus = { status: "connecting", detail: "" };
          }
          syncDepthProfile();
        }
      });
      paintDepthProfileUi(geometry);
      if (!depthProfileEnabled) return;
      const symbol = getCurrentSymbol();
      if (!symbol) return;
      if (depthProfileSession?.symbol !== symbol) stopDepthProfileSession();
      if (depthProfileFailedSymbol === symbol) return;
      if (!depthProfileSession || !depthProfileSession.isActive()) {
        depthProfileData = null;
        depthProfileStatus = { status: "connecting", detail: "" };
        startDepthProfileSession(symbol);
      }
    }
    function removePanel() {
      panelPlacementObserver.stop();
      panelElement?.remove();
      panelElement = null;
      ladderPanelBodySignature = "";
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
      const symbol = getCurrentSymbol() || "-";
      if (symbol !== "-" && needsRulesRefresh()) {
        refreshRules().then((table) => {
          if (table) scheduleRenderPanel();
        });
      }
      const optionContext = getPanelOptionContext();
      const storedMultiplier = optionContext ? loadMultiplier(optionContext.mode, optionContext.symbol, optionContext.precision) : null;
      if (input && !isEditingMultiplier && input.value !== storedMultiplier) {
        input.value = storedMultiplier || "";
      }
      const multiplier = input ? String((isEditingMultiplier ? input.value : storedMultiplier) || "").trim() : storedMultiplier || "";
      const qtyRuleContext = getPanelQtyRuleContext(symbol !== "-" ? symbol : null, getActiveTradeMode());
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
        const mutations = allMutations.filter((mutation) => !isPanelMutation(mutation, PANEL_ID));
        const closeQuantityChanged = mutations.some(mutationTouchesCloseQuantity);
        let matched = false;
        for (const mutation of mutations) {
          if (mutationTouchesTradeUi(mutation)) {
            matched = true;
            break;
          }
        }
        if (!matched) return;
        invalidateTradeButtonCache();
        let confirmedCloseSnapshot = false;
        if (closeQuantityChanged && closeGuard && closeGuard.symbol === getCurrentSymbol() && !closeGuard.snapshotReady && getActiveTradeMode() === "CLOSE" && findCloseLongButton() && findCloseShortButton()) {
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
        attributeFilter: ["aria-selected", "disabled", "aria-disabled", "class", "value"]
      });
      tradeUiMutationTimeout = window.setTimeout(() => {
        clearTradeUiMutationWait();
        scheduleRenderPanel();
      }, timeoutMs);
    }
    function handleTradeModeTabTransition(tab, isEnteringClose, isEnteringOpen, source) {
      if (!isEnteringClose && !isEnteringOpen) return false;
      if (source === "mutation") currentPrecisionPreferenceContext();
      stopMultiplierEdit();
      if (isEnteringClose) {
        invalidateTradeButtonCache();
        closeGuard = {
          symbol: getCurrentSymbol(),
          expiresAt: Date.now() + 500,
          snapshotReady: false
        };
      }
      if (isEnteringOpen) {
        invalidateTradeButtonCache();
        const reset = () => queueAutoOpenLeveragePositionCheck(source, { resetIfFlat: true });
        if (source === "click") window.requestAnimationFrame(reset);
        else reset();
      }
      const apply = () => applyCachedCloseUiState();
      if (source === "click") window.requestAnimationFrame(apply);
      else apply();
      scheduleRenderPanel();
      waitForTradeUiMutation();
      return true;
    }
    function getTradeModeObserverRoot() {
      const activeTab = getActiveTradeTab();
      return activeTab?.closest("#position-direction, .bn-tabs__buySell") || activeTab?.parentElement || document.querySelector("#position-direction") || document.querySelector(".bn-tabs__buySell") || document.querySelector('[role="tab"].bn-tab__buySell')?.parentElement || null;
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
          if (mutation.type !== "attributes" || mutation.attributeName !== "aria-selected") continue;
          if (!isTradeModeTab2(mutation.target)) continue;
          const isSelected = mutation.target.getAttribute("aria-selected") === "true";
          const mode = parseTradeModeLabel(mutation.target.textContent);
          const isEnteringClose = isSelected && mode === "CLOSE";
          const isEnteringOpen = isSelected && mode === "OPEN";
          if (handleTradeModeTabTransition(mutation.target, isEnteringClose, isEnteringOpen, "mutation")) return;
        }
      });
      tradeModeTabObserver.observe(root, {
        subtree: true,
        attributes: true,
        attributeFilter: ["aria-selected"]
      });
    }
    function installUiSyncObservers() {
      document.addEventListener("click", rememberNativePrecisionClick, true);
      document.addEventListener("click", (event) => {
        const tab = event.target instanceof Element ? event.target.closest('[role="tab"]') : null;
        if (!isTradeModeTab2(tab)) return;
        const mode = parseTradeModeLabel(tab.textContent);
        const isEnteringClose = mode === "CLOSE" && tab.getAttribute("aria-selected") !== "true";
        const isEnteringOpen = mode === "OPEN" && tab.getAttribute("aria-selected") !== "true";
        handleTradeModeTabTransition(tab, isEnteringClose, isEnteringOpen, "click");
        ensureTradeModeTabObserver();
      }, true);
      const startObserve = () => {
        ensureTradeModeTabObserver();
        window.setTimeout(ensureTradeModeTabObserver, 1e3);
      };
      if (document.body) {
        startObserve();
      } else {
        window.addEventListener("DOMContentLoaded", startObserve, { once: true });
      }
    }
    function resolveTargetQty(tradeMode, priceOverride) {
      const symbol = getCurrentSymbol();
      const precision = readCurrentOrderbookPrecisionValue();
      if (!precision) throw new Error("未识别价格精度");
      const qtyRuleContext = getQtyRuleContext(symbol, tradeMode, priceOverride);
      if (qtyRuleContext.status !== "ready" || !qtyRuleContext.effectiveMinQty) {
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
        rule: qtyRuleContext
      };
    }
    function resolveMarketClickPlan(mode, extraPrices) {
      const symbol = getCurrentSymbol();
      const precision = readCurrentOrderbookPrecisionValue();
      if (!precision) throw new Error("未识别价格精度");
      const rules = getCachedRules(symbol);
      if (!rules) {
        if (symbol && needsRulesRefresh()) refreshRules();
        return null;
      }
      let prices = [];
      if (mode === "OPEN") {
        const valuation = readMarketValuationPrices();
        if (valuation.skipReason) return { reason: valuation.skipReason };
        prices = [...extraPrices, ...valuation.prices];
      }
      const multiplier = loadMultiplier(mode, symbol, precision);
      const result = resolveMarketClickQty({ mode, multiplier, rules, prices });
      if (result.reason) return { reason: result.reason };
      return { qty: result.qty, source: `MULTIPLIER(${multiplier}x @ ${result.unitQty})`, symbol, precision, rule: null };
    }
    const MARKET_CLICK_UNRESOLVED_HOLD_MS = 15e3;
    const reportMarketFormBreak = reportDependencyBreak("market-form");
    const MARKET_FORM_OPTION_COPY = Object.freeze({
      slippageTolerance: ["滑点容差", "slippage tolerance"],
      takeProfitStopLoss: ["止盈/止损", "TP/SL"]
    });
    function readMarketClickRefusal(symbol) {
      if (marketFormLeftByLadder) {
        return localizedText(
          "单击下单未执行：阶梯吃单后表单停在市价，请先手动选择下单类型",
          "Single order not placed: a ladder left the form on Market; choose the order type yourself first"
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
        "单击下单未执行：上一笔市价单结果未确认，请先核对当前委托和历史成交",
        "Single order not placed: the previous market order is unconfirmed; check Open Orders and Trade History first"
      );
    }
    const MARKET_FORM_REQUIRED_OPTIONS = Object.freeze({
      OPEN: Object.freeze(["slippageTolerance", "takeProfitStopLoss"]),
      CLOSE: Object.freeze(["slippageTolerance"])
    });
    function assertMarketFormOptionsUnchecked(mode) {
      const root = findTradeInputs({ requirePrice: false })?.root;
      const states = root ? readTradeFormOptionStates(root, { panelId: PANEL_ID, isVisibleElement }) : null;
      const missing = states ? MARKET_FORM_REQUIRED_OPTIONS[mode].filter((key) => states[key] === null) : ["form"];
      if (missing.length) {
        reportMarketFormBreak({ reason: "form-options", detail: `not found exactly once: ${missing.join(", ")}` });
        throw createTerminalLadderError("未识别市价单表单选项，已停止", "Market form options not recognized; stopped");
      }
      const checked = Object.keys(MARKET_FORM_OPTION_COPY).filter((key) => states[key] === true);
      if (checked.length) {
        throw createTerminalLadderError(
          `请先取消勾选${checked.map((key) => MARKET_FORM_OPTION_COPY[key][0]).join("、")}`,
          `Clear ${checked.map((key) => MARKET_FORM_OPTION_COPY[key][1]).join(" and ")} first`
        );
      }
    }
    async function settleFailedMarketClick(capture, acknowledgementError, dialogsBeforeClick, symbol) {
      if (isConfirmedTakerRejection(capture)) throw acknowledgementError;
      unresolvedMarketClick = { symbol, clientOrderId: capture.clientOrderId, until: performance.now() + MARKET_CLICK_UNRESOLVED_HOLD_MS };
      if (capture.clientOrderId === null && getVisibleDialogs().some((dialog) => !dialogsBeforeClick.has(dialog))) {
        throw createTerminalLadderError(
          "下单后出现确认弹窗，未自动确认，已停止",
          "A confirmation dialog appeared after the order; it was not confirmed and the click stopped",
          acknowledgementError
        );
      }
      if (capture.clientOrderId !== null && await waitForTakerOrderEvidence(capture.clientOrderId, TAKER_OUTCOME_EVIDENCE_TIMEOUT_MS, null)) {
        unresolvedMarketClick = null;
        logTaker("market click acknowledgement resolved by account stream", { symbol, clientOrderId: capture.clientOrderId });
        return true;
      }
      throw acknowledgementError;
    }
    const reportConditionalFormBreak = reportDependencyBreak("conditional-form");
    const CONDITIONAL_FORM_POLL_MS = 50;
    async function pollConditionalForm(read, timeoutMs) {
      const deadline = performance.now() + timeoutMs;
      for (; ; ) {
        const value = read();
        if (value) return value;
        if (performance.now() >= deadline) return null;
        await delay(CONDITIONAL_FORM_POLL_MS);
      }
    }
    function readConditionalFormRoot() {
      const root = findTradeInputs({ priceField: "none" })?.root;
      if (!root) throw new Error("未能确定唯一的当前交易表单输入框");
      return root;
    }
    function readConditionalSelects() {
      const selects = findConditionalFormSelects(readConditionalFormRoot(), { panelId: PANEL_ID, isVisibleElement });
      return selects.ok ? selects : null;
    }
    function requireConditionalSelects() {
      const selects = findConditionalFormSelects(readConditionalFormRoot(), { panelId: PANEL_ID, isVisibleElement });
      if (selects.ok) return selects;
      reportConditionalFormBreak({ reason: "form-selects", detail: selects.detail });
      throw createTerminalLadderError("未识别条件委托表单，已停止", "Conditional form not recognized; stopped");
    }
    function assertConditionalTakeProfitStopLossUnchecked() {
      if (isConditionalTakeProfitStopLossChecked(readConditionalFormRoot(), { panelId: PANEL_ID, isVisibleElement })) {
        throw createTerminalLadderError("请先取消勾选止盈/止损", "Clear the TP/SL option first");
      }
    }
    async function chooseConditionalSelectValue(selectKey, labels) {
      const combobox = requireConditionalSelects()[selectKey];
      if (matchesBinancePageText(readConditionalSelectValue(combobox), labels)) return;
      const trigger = findConditionalSelectTrigger(combobox);
      if (!trigger) {
        reportConditionalFormBreak({ reason: "select-trigger", detail: `${selectKey} select has no .bn-select-trigger` });
        throw createTerminalLadderError("未识别条件委托表单，已停止", "Conditional form not recognized; stopped");
      }
      trigger.click();
      const listed = await pollConditionalForm(() => {
        const current = readConditionalSelects()?.[selectKey];
        return current ? findConditionalSelectOption(current, labels, { isVisibleElement }) : null;
      }, TRADE_UI_STATE_TIMEOUT_MS);
      if (!listed) {
        throw createTerminalLadderError("条件委托下拉框未打开，已停止", "The conditional form select did not open; stopped");
      }
      if (!listed.option) {
        reportConditionalFormBreak({
          reason: "select-option",
          detail: `${selectKey} list has ${listed.matches} options labelled ${labels.join("/")}; expected 1`
        });
        trigger.click();
        throw createTerminalLadderError("未识别条件委托表单，已停止", "Conditional form not recognized; stopped");
      }
      listed.option.click();
      const chosen = await pollConditionalForm(() => {
        const current = readConditionalSelects()?.[selectKey];
        return current && matchesBinancePageText(readConditionalSelectValue(current), labels);
      }, TRADE_UI_STATE_TIMEOUT_MS);
      invalidateTradeButtonCache();
      if (!chosen) {
        throw createTerminalLadderError("条件委托选项未生效，已停止", "The conditional form option did not apply; stopped");
      }
    }
    async function prepareConditionalMarketForm() {
      assertConditionalTakeProfitStopLossUnchecked();
      await chooseConditionalSelectValue("priceType", BINANCE_PAGE_TEXT.conditionalForm.priceType.MARKET);
      await chooseConditionalSelectValue("triggerType", BINANCE_PAGE_TEXT.conditionalForm.triggerType.LAST);
    }
    function assertConditionalMarketFormReady(triggerPrice, qty) {
      assertConditionalTakeProfitStopLossUnchecked();
      const selects = requireConditionalSelects();
      if (!matchesBinancePageText(readConditionalSelectValue(selects.priceType), BINANCE_PAGE_TEXT.conditionalForm.priceType.MARKET) || !matchesBinancePageText(readConditionalSelectValue(selects.triggerType), BINANCE_PAGE_TEXT.conditionalForm.triggerType.LAST)) {
        throw createTerminalLadderError("提交前条件委托已不是最新价触发的市价单，已停止", "The conditional form is no longer a last-price market order; stopped");
      }
      const inputs = findTradeInputs({ priceField: "trigger" });
      assertSubmittedPriceMatchesExpectedPrice(triggerPrice, inputs?.priceInput.value || "", "触发价");
      assertSubmittedQtyMatchesExpectedQty(qty, inputs?.qtyInput.value || "", "目标量");
    }
    document.addEventListener("click", (event) => {
      if (!marketFormLeftByLadder || !event.isTrusted) return;
      const target = event.target;
      const orderTypeTab = target.closest?.('[role="tab"][data-tab-key]');
      if (orderTypeTab && !isTradeModeTab2(orderTypeTab) || target.closest?.(`[${ORDER_TYPE_SLOT_ATTR}],[${ORDER_TYPE_CONDITIONAL_BUTTON_ATTR}],[role="option"]`)) {
        marketFormLeftByLadder = false;
      }
    }, true);
    document.addEventListener("click", async (e) => {
      try {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
        const priceNode = findClickedPriceNode(e.target);
        if (!priceNode) return;
        if (!e.isTrusted) return;
        if (performance.now() < orderbookClicksIgnoredUntil) {
          setLadderStatus(localizedText("单击下单未执行：确认弹窗刚自动关闭", "Single order not placed: a dialog was just confirmed automatically"));
          return;
        }
        const clickedSymbol = getCurrentSymbol();
        if (!isCurrentObservedSymbol(clickedSymbol)) {
          warn("交易对正在切换，已忽略本次点击");
          setLadderStatus(localizedText("单击下单未执行：交易对正在切换", "Single order not placed: symbol is changing"));
          return;
        }
        if (getActiveTradeMode() === "CLOSE" && !isCloseSnapshotReady(clickedSymbol)) {
          warn("仓位确认中");
          setLadderStatus(localizedText("单击下单未执行：仓位确认中", "Single order not placed: confirming positions"));
          return;
        }
        if (CFG.DEBUG) {
          log("命中订单簿价格 click", {
            targetClass: e.target?.className || "",
            targetText: (e.target?.textContent || "").trim().slice(0, 24)
          });
        }
        const now = Date.now();
        const clickedAt = performance.now();
        if (CFG.COOLDOWN_MS > 0 && now - lastTs < CFG.COOLDOWN_MS) {
          if (CFG.DEBUG) warn("跳过：cooldown");
          return;
        }
        const clickedPrice = parsePrice(priceNode);
        if (!clickedPrice) {
          if (CFG.DEBUG) warn("跳过：价格解析失败");
          return;
        }
        const orderType = getCurrentOrderType();
        const isConditionalClick = orderType === BINANCE_CONDITIONAL_ORDER_TYPE;
        const isMarketClick = orderType === MARKET_ORDER_TYPE;
        if (orderType !== "LIMIT" && orderType !== BINANCE_POST_ONLY_ORDER_TYPE && !isConditionalClick && !isMarketClick) {
          setLadderStatus(localizedText(
            "单击下单未执行：请先切到只做 Maker、限价、市价或条件委托",
            "Single order not placed: switch to Post Only, Limit, Market or Conditional first"
          ));
          return;
        }
        const marketClickRefusal = isMarketClick ? readMarketClickRefusal(clickedSymbol) : null;
        if (marketClickRefusal) {
          setLadderStatus(marketClickRefusal);
          return;
        }
        const qtyInput = isConditionalClick ? findTradeInputs({ priceField: "none" })?.qtyInput : findQtyInput();
        if (!qtyInput) {
          warn("未找到数量输入框");
          setLadderStatus(localizedText("单击下单未执行：未找到数量输入框", "Single order not placed: quantity input not found"));
          return;
        }
        if (!isConditionalClick && !isMarketClick && !findPriceInput()) {
          warn("未找到价格输入框");
          setLadderStatus(localizedText("单击下单未执行：未找到价格输入框", "Single order not placed: price input not found"));
          return;
        }
        const action = resolveTradeAction();
        if (!action || !action.button) {
          const message = `未找到可用${getActiveTradeMode() === "OPEN" ? "开仓" : "平仓"}动作`;
          warn(message);
          setLadderStatus(localizedText(
            `单击下单未执行：${message}`,
            `Single order not placed: no available ${getActiveTradeMode() === "OPEN" ? "open" : "close"} action`
          ));
          return;
        }
        const qtyPlan = isConditionalClick || isMarketClick ? resolveMarketClickPlan(action.mode, isConditionalClick ? [clickedPrice] : []) : resolveTargetQty(action.mode, clickedPrice);
        if (qtyPlan?.reason) {
          const [zhReason, enReason] = MARKET_QTY_REJECTION_COPY[qtyPlan.reason];
          setLadderStatus(localizedText(`单击下单未执行：${zhReason}`, `Single order not placed: ${enReason}`));
          return;
        }
        if (!qtyPlan || !qtyPlan.qty) {
          warn("未找到可用数量来源（数量倍率/有效最小量）");
          const clickSymbol = getCurrentSymbol();
          const reason = getCachedRules(clickSymbol) ? "loading" : getRulesUnavailableReason(clickSymbol);
          setLadderStatus(reason === "missing" ? localizedText("单击下单未执行：交易规则中无此合约", "Single order not placed: no exchange rules for this contract") : reason === "invalid" ? localizedText("单击下单未执行：此合约交易规则无效", "Single order not placed: exchange rules for this contract are invalid") : localizedText("单击下单未执行：数量规则读取中", "Single order not placed: loading quantity rules"));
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
          平空: PANEL_COPY.side.closeShort
        }[action.side];
        const zhAction = isConditionalClick ? `条件${action.side}` : isMarketClick ? `市价${action.side}` : action.side;
        const enAction = isConditionalClick ? `Conditional ${formatLocalizedText(actionLabel, "en")}` : isMarketClick ? `Market ${formatLocalizedText(actionLabel, "en")}` : formatLocalizedText(actionLabel, "en");
        const zhOrder = isConditionalClick ? `触发 ${clickedPrice} × ${qtyPlan.qty}` : isMarketClick ? `数量 ${qtyPlan.qty}` : `${clickedPrice} × ${qtyPlan.qty}`;
        const enOrder = isConditionalClick ? `trigger ${clickedPrice} × ${qtyPlan.qty}` : isMarketClick ? `qty ${qtyPlan.qty}` : `${clickedPrice} × ${qtyPlan.qty}`;
        setLadderStatus(localizedText(
          `单击${zhAction}准备中`,
          `${enAction} single order preparing`
        ));
        singleOrderPresentation = Object.freeze({ symbol: qtyPlan.symbol, mode: action.mode, side: action.side });
        singleOrderTask = withAccountOperationLock("shared", async () => {
          singleOrderLockAcquired = true;
          invalidateUsdtRebalanceEligibility();
          const assertClickedContext = () => {
            const currentSymbol = getCurrentSymbol();
            if (!isCurrentObservedSymbol(qtyPlan.symbol)) {
              const clickedBaseAsset = formatStatusBaseAsset(qtyPlan.symbol);
              const currentBaseAsset = currentSymbol ? formatStatusBaseAsset(currentSymbol) : "未知";
              throw new Error(`交易对已变化，点击时 ${clickedBaseAsset}，当前 ${currentBaseAsset}`);
            }
            if (getActiveTradeMode() !== action.mode) {
              throw new Error("开仓/平仓模式已变化，已停止提交");
            }
            if (readCurrentOrderbookPrecisionValue() !== qtyPlan.precision) {
              throw new Error("价格精度已变化，已停止提交");
            }
            if (getCurrentOrderType() !== orderType) {
              throw new Error("下单类型已变化，已停止提交");
            }
          };
          assertClickedContext();
          if (isConditionalClick) {
            await prepareConditionalMarketForm();
            assertClickedContext();
          }
          if (isMarketClick) assertMarketFormOptionsUnchecked(action.mode);
          if (isMarketClick) {
            await syncTradeInputs(null, qtyPlan.qty, { includePrice: false, qtyLabel: "目标量" });
          } else {
            await syncTradeInputs(clickedPrice, qtyPlan.qty, isConditionalClick ? { priceField: "trigger", priceLabel: "触发价", qtyLabel: "目标量" } : { priceLabel: "点击价", qtyLabel: "目标量" });
          }
          assertClickedContext();
          if (isConditionalClick) assertConditionalMarketFormReady(clickedPrice, qtyPlan.qty);
          if (isMarketClick) {
            assertMarketFormOptionsUnchecked(action.mode);
            assertSubmittedQtyMatchesExpectedQty(qtyPlan.qty, findTradeInputs({ requirePrice: false })?.qtyInput.value || "", "目标量");
          }
          const currentAction = resolveTradeAction();
          if (!currentAction || currentAction.mode !== action.mode || currentAction.side !== action.side || !currentAction.button || currentAction.button.disabled || currentAction.button.getAttribute("aria-disabled") === "true") {
            throw new Error(`提交前${action.side}按钮状态已变化，已停止`);
          }
          log(
            "已填价格/数量",
            clickedPrice,
            qtyPlan.qty,
            "来源",
            qtyPlan.source,
            "symbol",
            qtyPlan.symbol,
            "effectiveMinQty",
            qtyPlan.rule?.effectiveMinQty,
            "referencePrice",
            qtyPlan.rule?.referencePrice,
            "触发价格",
            clickedPrice,
            "mode",
            action.mode,
            "action",
            action.side,
            "by",
            action.by,
            "longQty",
            action.longQty,
            "shortQty",
            action.shortQty
          );
          if (CFG.SAFE_MODE) {
            warn(`SAFE_MODE=true，仅填价格/数量，不点击${action.side}`);
            return;
          }
          if (!isCurrentObservedSymbol(qtyPlan.symbol)) {
            throw new Error("提交前交易对已变化，已停止");
          }
          if (Math.max(Date.now() - now, performance.now() - clickedAt) > SINGLE_ORDER_DRAFT_MAX_AGE_MS) {
            throw new Error("点击后等待过久，已停止提交");
          }
          const previousFeedback = takeOrderFeedbackSnapshot();
          const dialogsBeforeClick = new Set(getVisibleDialogs());
          const submitCaptureId = beginLadderSubmitResponseCapture(isConditionalClick ? {
            kind: "conditional",
            mode: action.mode,
            symbol: qtyPlan.symbol,
            ...ORDER_ACTION_SIDES[action.side],
            quantity: qtyPlan.qty,
            triggerPrice: clickedPrice
          } : isMarketClick ? {
            kind: "marketClick",
            symbol: qtyPlan.symbol,
            ...ORDER_ACTION_SIDES[action.side],
            quantity: qtyPlan.qty
          } : null);
          const submitCapture = activeLadderSubmitCapture;
          let acknowledgementError = null;
          try {
            currentAction.button.click();
            setLadderStatus(localizedText(
              `单击${zhAction}确认中 · ${zhOrder}`,
              `${enAction} single order confirming · ${enOrder}`
            ));
            waitForTradeUiMutation({ timeoutMs: 400 });
            try {
              await waitForOrderSubmitAcknowledgement(
                currentAction.button,
                `单击${zhAction}`,
                previousFeedback,
                submitCaptureId,
                action.mode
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
            `${enAction} single order submitted · ${enOrder}`
          ));
          log(`单击${zhAction}已确认提交`);
        });
        scheduleRenderPanel();
        try {
          await singleOrderTask;
        } catch (singleOrderError) {
          const message = singleOrderError?.message || "订单簿点击提交失败";
          const localizedMessage = singleOrderError?.localizedText ?? localizeKnownUiStatus(message);
          setLadderStatus(localizedText(
            `单击${zhAction}失败：${formatLocalizedText(localizedMessage, "zh-CN")}`,
            `${enAction} single order failed: ${formatLocalizedText(localizedMessage, "en")}`
          ), message);
          err("single order submit failed:", singleOrderError);
          warn(message);
        } finally {
          singleOrderTask = null;
          singleOrderPresentation = null;
          restartUsdtRebalanceEligibilityAfterTradingAction(singleOrderLockAcquired);
          scheduleRenderPanel();
        }
      } catch (e2) {
        err("click handler 异常:", e2);
        const message = e2?.message || "订单簿点击提交失败";
        warn(message);
        if (!ladderTask && !continuousLadderTask && !cancelCurrentSymbolOpenOrdersTask && !singleOrderTask) {
          setLadderStatus(localizedText(
            `单击下单失败：${message}`,
            `Single order failed: ${formatLocalizedText(localizeKnownUiStatus(message), "en")}`
          ), message);
        }
      }
    }, true);
    window.addEventListener("storage", (event) => {
      if (event.key === DEPTH_PROFILE_ENABLED_KEY) {
        depthProfileEnabled = event.newValue !== "0";
        if (depthProfileEnabled) depthProfileFailedSymbol = null;
        else stopDepthProfileSession();
        scheduleDepthProfileSync();
      }
      if (event.key?.startsWith(`${LOCAL_QTY_MULTIPLIER_PREFIX}:`) || isSymbolScopedSideStorageKey(event.key, [LOCAL_CLOSE_SIDE_KEY, LOCAL_OPEN_SIDE_KEY]) || event.key?.startsWith(`${LOCAL_ORDERBOOK_PRECISION_SAMPLES_PREFIX}:`) || isModeSymbolOptionStorageKey(event.key, LADDER_OPTION_STORAGE_KEYS)) scheduleRenderPanel();
    });
    installUiSyncObservers();
    function clearSymbolOwnedRuntimeState(symbol) {
      precisionPreferenceContext = null;
      conditionalTriggers = { symbol: null, prices: [] };
      markConditionalTriggerRows(document, [], null);
      scheduleConditionalTriggerRefresh();
      stopDepthProfileSession();
      depthProfileData = null;
      depthProfileFailedSymbol = null;
      depthProfileStatus = { status: "connecting", detail: "" };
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
        status: recommendation ? "ready" : PANEL_COPY.status.precisionInsufficient
      };
    }
    function checkSymbolChangeForLeverage() {
      const symbol = getCurrentSymbol();
      if (!symbol || symbol === lastObservedSymbol) return;
      lastObservedSymbol = symbol;
      clearSymbolOwnedRuntimeState(symbol);
      if (!ladderTask && !continuousLadderTask && !singleOrderTask && !cancelCurrentSymbolOpenOrdersTask && !usdtRebalanceTask) {
        setLadderStatus(usdtRebalanceEligible ? PANEL_COPY.state.allPositionsClosed : PANEL_COPY.state.idle);
      }
      scheduleRenderPanel();
      queueAutoOpenLeveragePositionCheck("symbol_change");
    }
    const ORDER_FORM_FIT_ATTR = "data-jh-order-form-fit";
    const ORDER_FORM_BOX_GRACE_MS = 6e4;
    const reportOrderFormHeightBreak = reportDependencyBreak("order-form-height");
    let orderFormFitBox = null;
    let orderFormBoxMissingSince = null;
    let orderFormHeightBreakReported = false;
    (function injectOrderFormFitStyle() {
      const style = document.createElement("style");
      style.id = "jh-order-form-fit-style";
      style.textContent = `[${ORDER_FORM_FIT_ATTR}] { height: auto !important; max-height: none !important; }`;
      (document.head || document.documentElement).appendChild(style);
    })();
    function syncOrderFormFit() {
      if (orderFormFitBox?.isConnected) return;
      orderFormFitBox = null;
      const found = findFlexLayoutOrderFormBox(document);
      if (found.layout === "grid" || !findTradePanelInsertionPoint(document)) {
        orderFormBoxMissingSince = null;
        return;
      }
      if (found.box) {
        found.box.setAttribute(ORDER_FORM_FIT_ATTR, "");
        orderFormFitBox = found.box;
        orderFormBoxMissingSince = null;
        return;
      }
      const now = performance.now();
      orderFormBoxMissingSince ?? (orderFormBoxMissingSince = now);
      if (now - orderFormBoxMissingSince >= ORDER_FORM_BOX_GRACE_MS && !orderFormHeightBreakReported) {
        orderFormHeightBreakReported = true;
        reportOrderFormHeightBreak({
          reason: "form-box",
          detail: `no single sidebar box around the grid-area orderform element for ${ORDER_FORM_BOX_GRACE_MS / 1e3} s`
        });
      }
    }
    const LEGEND_LINK_HEADER_GRACE_MS = 6e4;
    const reportLegendLinkBreak = reportDependencyBreak("legend-link");
    let legendLinkHeaderMissingSince = null;
    let legendLinkBreakReported = false;
    function syncLegendLinkView() {
      const content = {
        href: buildLegendChartUrl(getCurrentSymbol(), activeUiLocale),
        label: ui(PANEL_COPY.legendLink.label),
        title: ui(PANEL_COPY.legendLink.title)
      };
      let status;
      try {
        status = syncLegendLink(document, content);
      } catch (error) {
        removeLegendLink(document);
        if (!legendLinkBreakReported) {
          legendLinkBreakReported = true;
          reportLegendLinkBreak({ reason: "page-header", detail: String(error?.message || error) });
        }
        return;
      }
      if (status !== "header-not-ready") {
        legendLinkHeaderMissingSince = null;
        return;
      }
      const now = performance.now();
      legendLinkHeaderMissingSince ?? (legendLinkHeaderMissingSince = now);
      if (now - legendLinkHeaderMissingSince >= LEGEND_LINK_HEADER_GRACE_MS && !legendLinkBreakReported) {
        legendLinkBreakReported = true;
        reportLegendLinkBreak({
          reason: "page-header",
          detail: `no page header menu matched for ${LEGEND_LINK_HEADER_GRACE_MS / 1e3} s`
        });
      }
    }
    const ACCOUNT_ORDERS_TAB_GRACE_MS = 6e4;
    const reportAccountOrdersBreak = reportDependencyBreak("account-orders");
    let accountOrdersTabMissingSince = null;
    let accountOrdersBreakReported = false;
    const TRADE_QUANTITY_TESTID_GRACE_MS = 6e4;
    let tradeQuantityTestIdsMissingSince = null;
    let tradeQuantityBreakReported = false;
    function syncTradeQuantityContract() {
      const formUp = findQtyInput() && (findOpenLongButton() || findCloseLongButton());
      if (!formUp || document.querySelector('[data-testid="max-buy-amount"], [data-testid="max-sell-amount"]')) {
        tradeQuantityTestIdsMissingSince = null;
        return;
      }
      const now = performance.now();
      tradeQuantityTestIdsMissingSince ?? (tradeQuantityTestIdsMissingSince = now);
      if (now - tradeQuantityTestIdsMissingSince < TRADE_QUANTITY_TESTID_GRACE_MS || tradeQuantityBreakReported) return;
      tradeQuantityBreakReported = true;
      reportDependencyBreak("trade-quantity")({
        reason: "testid",
        detail: `no max-buy-amount or max-sell-amount for ${TRADE_QUANTITY_TESTID_GRACE_MS / 1e3} s on a rendered trade form`
      });
    }
    const DEPTH_PROFILE_GEOMETRY_GRACE_MS = 6e4;
    let depthProfileGeometryMissingSince = null;
    const depthProfileBreaksReported = /* @__PURE__ */ new Set();
    function reportDepthProfileBreak(reason, detail) {
      if (depthProfileBreaksReported.has(reason)) return;
      depthProfileBreaksReported.add(reason);
      reportDependencyBreak("depth-profile")({ reason, detail });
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
          failure = { reason: "chart-geometry", detail: "no pane height, price scale or unique price axis on a loaded chart" };
        }
      } catch (error) {
        failure = { reason: "chart-host", detail: error.message };
      }
      if (!failure) {
        depthProfileGeometryMissingSince = null;
        return;
      }
      const now = performance.now();
      depthProfileGeometryMissingSince ?? (depthProfileGeometryMissingSince = now);
      if (now - depthProfileGeometryMissingSince < DEPTH_PROFILE_GEOMETRY_GRACE_MS) return;
      reportDepthProfileBreak(failure.reason, `${failure.detail} for ${DEPTH_PROFILE_GEOMETRY_GRACE_MS / 1e3} s`);
    }
    const REQUEST_HEADERS_GRACE_MS = 6e4;
    let requestHeadersMissingSince = null;
    let requestHeadersBreakReported = false;
    function syncRequestHeadersContract() {
      if (cachedBncHeaders || !(findOpenLongButton() || findCloseLongButton())) {
        requestHeadersMissingSince = null;
        return;
      }
      const now = performance.now();
      requestHeadersMissingSince ?? (requestHeadersMissingSince = now);
      if (now - requestHeadersMissingSince < REQUEST_HEADERS_GRACE_MS || requestHeadersBreakReported) return;
      requestHeadersBreakReported = true;
      reportDependencyBreak("request-headers")({
        reason: "bapi-fetch",
        detail: `no csrftoken in ${bapiFetchSeenCount} /bapi/ requests for ${REQUEST_HEADERS_GRACE_MS / 1e3} s` + (bncHeaderExtractError ? `; last read error: ${bncHeaderExtractError.message}` : "")
      });
    }
    const TRANSFER_ICON_GRACE_MS = 6e4;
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
      transferIconMissingSince ?? (transferIconMissingSince = now);
      if (now - transferIconMissingSince < TRANSFER_ICON_GRACE_MS || transferIconBreakReported) return;
      transferIconBreakReported = true;
      reportDependencyBreak("transfer-icon")({
        reason: "label",
        detail: `${icons.length} visible svgs labelled as transfer beside the order form's transfer button for ${TRANSFER_ICON_GRACE_MS / 1e3} s`
      });
    }
    let conditionalTriggers = { symbol: null, prices: [] };
    let conditionalTriggerTimer = null;
    let conditionalTriggerFetch = null;
    let conditionalTriggerRefetch = false;
    let conditionalTriggerBreakReported = false;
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
    function scheduleConditionalTriggerRetry() {
      if (conditionalTriggerReadFailures === 0 || conditionalTriggerRetryTimer !== null || conditionalTriggerFetch) return;
      const delays = CONDITIONAL_TRIGGER_RETRY_DELAYS_MS;
      const delay2 = delays[Math.min(conditionalTriggerReadFailures, delays.length) - 1];
      conditionalTriggerRetryTimer = window.setTimeout(() => {
        conditionalTriggerRetryTimer = null;
        void refreshConditionalTriggers();
      }, delay2);
    }
    async function readConditionalTriggers(symbol) {
      let payload;
      try {
        payload = await fetchUsdtRebalanceBapi("/bapi/futures/v1/private/future/order/open-algo-order", {
          method: "POST",
          body: { algoType: "CONDITIONAL" },
          label: "Conditional orders",
          timeoutMs: ACCOUNT_READ_TIMEOUT_MS
        });
      } catch (error) {
        err("条件委托触发价读取失败:", error);
        return null;
      }
      try {
        return readConditionalTriggerPrices(payload, symbol);
      } catch (error) {
        if (!conditionalTriggerBreakReported) {
          conditionalTriggerBreakReported = true;
          reportDependencyBreak("orderbook-dots")({ reason: "conditional-orders", detail: error.message });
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
    function markOrderbookDots() {
      try {
        markConditionalTriggerRows(document, currentConditionalTriggerPrices(), readCurrentOrderbookPrecisionValue());
      } catch (error) {
        if (!(error instanceof OrderbookPriceCellError)) throw error;
        if (conditionalTriggerBreakReported) return;
        conditionalTriggerBreakReported = true;
        reportDependencyBreak("orderbook-dots")({ reason: "price-cell", detail: error.message });
      }
    }
    function syncOrderbookDots() {
      if (document.hidden || !isFuturesTradingPage()) {
        stopOrderbookDots();
        return;
      }
      ensureOrderbookOrderDotStyle(document);
      scheduleConditionalTriggerRetry();
      markOrderbookDots();
      const root = document.getElementById("futuresOrderbook");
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
    function reportOpenOrderListShape(root, where) {
      if (accountOrdersListShapeReported || !root) return;
      const detail = describeMissingOpenOrderListOwner(root);
      if (detail === null) return;
      accountOrdersListShapeReported = true;
      reportAccountOrdersBreak({ reason: "native-list", detail: `${where}: ${detail}` });
    }
    function readNativeOrderRow(read, row, symbol) {
      try {
        return read(row, symbol);
      } catch (error) {
        if (error instanceof NativeOrderRowShapeError && !accountOrderRowShapeReported) {
          accountOrderRowShapeReported = true;
          reportAccountOrdersBreak({ reason: "native-order-row", detail: `${symbol}: no order props above a mounted row` });
        }
        throw error;
      }
    }
    function readNativeOrderIdentity2(row, symbol) {
      return readNativeOrderRow(readNativeOrderIdentity, row, symbol);
    }
    function readNativeReplacementOrder2(row, symbol) {
      return readNativeOrderRow(readNativeReplacementOrder, row, symbol);
    }
    function syncAccountOrdersContract() {
      if (findOpenOrdersTab2()) {
        accountOrdersTabMissingSince = null;
        return;
      }
      const now = performance.now();
      accountOrdersTabMissingSince ?? (accountOrdersTabMissingSince = now);
      if (now - accountOrdersTabMissingSince < ACCOUNT_ORDERS_TAB_GRACE_MS || accountOrdersBreakReported) return;
      accountOrdersBreakReported = true;
      const labelledTabs = Array.from(document.querySelectorAll('[role="tab"]')).filter((tab) => isVisibleElement(tab) && isOpenOrdersTabText(getNormalizedText2(tab))).length;
      reportAccountOrdersBreak({
        reason: "open-orders-tab",
        detail: `no unique bottom Open Orders tab for ${ACCOUNT_ORDERS_TAB_GRACE_MS / 1e3} s (${labelledTabs} labelled tabs)`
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
    const SIGNED_OUT_RENDER_GRACE_MS = 2e4;
    let signedOutRenderSince = null;
    let signedOutRecoveryExhaustedLogged = false;
    const signedOutReloadAtStartup = parseSignedOutReloadRecord(sessionStorage.getItem(SIGNED_OUT_RELOAD_STORAGE_KEY));
    if (signedOutReloadAtStartup !== null) {
      err("上次加载显示未登录，已于", new Date(signedOutReloadAtStartup).toISOString(), "自动刷新一次");
    }
    function hasRunningTradingTask() {
      return Boolean(ladderTask || continuousLadderTask || singleOrderTask || cancelCurrentSymbolOpenOrdersTask || usdtRebalanceTask);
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
        exclude: document.getElementById(PANEL_ID)
      });
      if (!signedOut || !readBinanceSessionCookie(document.cookie) || hasRunningTradingTask()) {
        signedOutRenderSince = null;
        return;
      }
      const now = performance.now();
      signedOutRenderSince ?? (signedOutRenderSince = now);
      const decision = decideSignedOutRecovery({
        now,
        signedOutSince: signedOutRenderSince,
        graceMs: SIGNED_OUT_RENDER_GRACE_MS,
        reloadedAt: parseSignedOutReloadRecord(sessionStorage.getItem(SIGNED_OUT_RELOAD_STORAGE_KEY))
      });
      if (decision === "wait") return;
      if (decision === "exhausted") {
        if (!signedOutRecoveryExhaustedLogged) {
          signedOutRecoveryExhaustedLogged = true;
          err("自动刷新一次后页面仍显示未登录，不再自动刷新");
        }
        return;
      }
      const record = String(Date.now());
      sessionStorage.setItem(SIGNED_OUT_RELOAD_STORAGE_KEY, record);
      if (sessionStorage.getItem(SIGNED_OUT_RELOAD_STORAGE_KEY) !== record) {
        throw new Error("未登录自动刷新记录写入失败，不自动刷新");
      }
      err(`页面显示未登录但会话 cookie 仍在，已持续 ${SIGNED_OUT_RENDER_GRACE_MS / 1e3} s，自动刷新一次`);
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
      if (!wasTrading && getActiveTradeMode() === "OPEN") {
        queueAutoOpenLeveragePositionCheck("route_return");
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
    window.addEventListener("resize", scheduleDepthProfileSync);
    window.addEventListener("pagehide", () => {
      panelPlacementObserver.stop();
      stopDepthProfileObserver();
      stopDepthProfileSession();
      removeDepthProfileRuntimeView();
    }, { once: true });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        try {
          continuousChartSaveController?.flush();
        } catch (error) {
          err("页面隐藏前图表保存刷新失败:", error);
        }
        stopTradingTimers({
          preserveTradeUiMutationWait: Boolean(
            ladderTask || continuousLadderTask || singleOrderTask || cancelCurrentSymbolOpenOrdersTask
          )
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
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", renderPanel, { once: true });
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
      get cachedCloseState() {
        return getCachedCloseState(getCurrentSymbol());
      },
      get displayCloseState() {
        return lastDisplayCloseState;
      },
      get closeGuard() {
        return closeGuard;
      },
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
      renderPanel
    };
    log("脚本加载完成", location.href);
  })();
})();
