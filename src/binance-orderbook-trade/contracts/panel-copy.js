import { localizedText } from '../../shared/ui-locale.js';

const freezeCopy = (copy) => Object.freeze(copy);

export const PANEL_COPY = Object.freeze({
  section: freezeCopy({
    singleOrder: localizedText('单击下单', 'Single Order'),
    ladder: localizedText('阶梯下单 · 吃单', 'Ladder Orders · Taker'),
  }),
  field: freezeCopy({
    clickOrderbook: localizedText('单击订单簿时', 'On click'),
    minimumOrderQuantity: localizedText('最小下单量的', 'Minimum order qty'),
    minimumOpenQuantity: localizedText('最小开仓量的', 'Minimum open qty'),
    minimumCloseQuantity: localizedText('最小平仓量的', 'Minimum close qty'),
    ratio: localizedText('比例', 'Ratio'),
    orderCount: localizedText('笔数', 'Orders'),
    interval: localizedText('间距', 'Gap'),
    takerOff: localizedText('关', 'Off'),
    pricePrecision: localizedText('精度', 'Precision'),
    multiplierUnit: localizedText('倍', '×'),
  }),
  action: freezeCopy({
    openLong: localizedText('阶梯开多', 'Open Long'),
    openShort: localizedText('阶梯开空', 'Open Short'),
    closeLong: localizedText('阶梯平多', 'Close Long'),
    closeShort: localizedText('阶梯平空', 'Close Short'),
    cancel: localizedText('撤单', 'Cancel'),
    cancelRunning: localizedText('撤单处理中', 'Cancelling'),
    noOrders: localizedText('无挂单', 'No Orders'),
    accountRebalance: localizedText('账户再平衡', 'Account Rebalance'),
    stopLadderByAction: freezeCopy({
      OPEN_LONG: localizedText('停止开多', 'Stop Open Long'),
      OPEN_SHORT: localizedText('停止开空', 'Stop Open Short'),
      CLOSE_LONG: localizedText('停止平多', 'Stop Close Long'),
      CLOSE_SHORT: localizedText('停止平空', 'Stop Close Short'),
    }),
  }),
  side: freezeCopy({
    long: localizedText('多', 'Long'),
    short: localizedText('空', 'Short'),
    openLong: localizedText('开多', 'Open Long'),
    openShort: localizedText('开空', 'Open Short'),
    closeLong: localizedText('平多', 'Close Long'),
    closeShort: localizedText('平空', 'Close Short'),
  }),
  state: freezeCopy({
    idle: localizedText('空闲', 'Idle'),
    allPositionsClosed: localizedText('已全部平仓', 'All positions closed'),
    waitingTradeMode: localizedText('等待开仓/平仓状态', 'Waiting for trade mode'),
    waitingPricePrecision: localizedText('等待价格精度', 'Waiting for precision'),
    waitingPrecisionOptions: localizedText('等待精度档位', 'Waiting for options'),
    loadingPrecisionOptions: localizedText('读取精度档位', 'Loading options'),
    minimumQuantityLoading: localizedText('最小量读取中', 'Loading minimum qty'),
    minimumQuantityMissing: localizedText('无此合约规则', 'No contract rules'),
    minimumQuantityInvalid: localizedText('合约规则无效', 'Invalid contract rules'),
    conditionalTriggerValuation: localizedText(
      '条件委托还按触发价核算最小金额：触发价低于盘口和标记价格时，实际数量会更大',
      'A conditional order is also checked at its trigger price: a trigger below the book and mark price sends more',
    ),
    positiveIntegerMultiplier: localizedText('请输入正整数倍数', 'Enter a positive integer'),
    noClosablePosition: localizedText('暂无可平仓位', 'No position to close'),
  }),
  status: freezeCopy({
    precisionUpdated: localizedText('精度推荐已更新', 'Precision recommendation updated'),
    precisionOptionsUnavailable: localizedText('档位读取失败，请刷新', 'Options unavailable. Refresh.'),
    precisionInsufficient: localizedText(
      '近期价格变化不足，请稍后重试',
      'Recent price movement is insufficient. Try again later.',
    ),
  }),
  aria: freezeCopy({
    decrementMultiplier: localizedText('减少倍数', 'Decrease multiplier'),
    incrementMultiplier: localizedText('增加倍数', 'Increase multiplier'),
    resetMultiplier: localizedText('重置为 1 倍', 'Reset to 1×'),
  }),
  cancelBesideLadderFailed: localizedText('撤单未完成', 'Cancellation not completed'),
  transferResultUnknown: localizedText(
    '划转结果未知，请核对余额；下次打开划转不会自动确认',
    'Transfer result unknown; check the balances. The next transfer will not be confirmed automatically',
  ),
  automaticRebalance: freezeCopy({
    waitingForFlat: localizedText('自动再平衡：等待账户持续无持仓、无挂单', 'Automatic USDT transfer: waiting for stable flat account'),
    waitingForAccess: localizedText('自动再平衡：等待账户操作完成', 'Automatic USDT transfer: waiting for account access'),
    checkingAccount: localizedText('自动再平衡：正在检查账户', 'Automatic USDT transfer: checking account'),
    completed: localizedText('已自动进行账户再平衡', 'Account automatically rebalanced'),
    notRepeated: localizedText('本轮不再自动执行账户再平衡', 'No further automatic rebalance in this round'),
    noTransfer: localizedText('自动再平衡：无需划转', 'Automatic account rebalance: no transfer needed'),
    paused: localizedText('自动再平衡已暂停：执行条件已变化', 'Automatic USDT transfer paused: eligibility changed'),
    stopped: localizedText('自动再平衡已停止：', 'Automatic USDT transfer stopped: '),
    eligibilityFailed: localizedText('自动再平衡资格检查失败：', 'Automatic USDT eligibility check failed: '),
    retryingAfterTimeout: localizedText(
      '自动再平衡：Binance 请求超时，3 秒后重试',
      'Automatic USDT transfer: Binance request timed out; retrying in 3s',
    ),
    accountBusy: localizedText('账户操作已阻止：其他标签页正在划转资金', 'Account operation blocked: another tab is transferring funds'),
    accountBusyThisTab: localizedText('账户操作已阻止：本页正在进行账户再平衡', 'Account operation blocked: this tab is rebalancing the account'),
  }),
  rebalanceErrors: freezeCopy({
    pageIneligible: localizedText('当前合约页面不符合账户划转条件', 'Current futures page is not eligible for account transfers'),
    ordinaryAccountRequired: localizedText('自动划转仅支持普通 U 本位合约账户', 'Automatic transfers require an ordinary USD-M Futures account'),
    eligibilityChanged: localizedText('划转前账户执行条件已变化', 'Account eligibility changed before transfer'),
    tradingTaskRunning: localizedText('当前仍有交易任务运行', 'A trading task is still running'),
    identityUnverified: localizedText('账户身份或模式不受支持或尚未核实', 'Unsupported or unverified account identity'),
    identityChanged: localizedText('账户身份已变化', 'Account identity changed'),
    flatRequired: localizedText('全账户持仓和当前委托必须为零', 'Account-wide positions and open orders must be zero'),
    accountNotFlat: localizedText('全账户仍有持仓或当前委托', 'Positions or open orders still exist in the account'),
    invalidRecord: localizedText('自动再平衡记录无效', 'Invalid automatic rebalance episode'),
    invalidOutcome: localizedText('自动再平衡结果记录无效', 'Invalid automatic rebalance episode outcome'),
  }),
  legendLink: freezeCopy({
    label: localizedText('Legend ↗', 'Legend ↗'),
    title: localizedText(
      '在新标签页打开 CoinGlass Legend 中的同名币安永续合约',
      'Open the same Binance perpetual in CoinGlass Legend in a new tab',
    ),
  }),
  tooltip: freezeCopy({
    singleOrder: localizedText(
      '单击订单簿中的某个价格，按当前方向和数量设置提交一笔订单。',
      'Click a price in the order book to submit one order using the current side and quantity settings.',
    ),
    ladder: localizedText(
      '根据当前比例、笔数、间距和价格精度设置，依次提交阶梯订单。右侧选择每轮以市价吃单的比例：关 = 全部只做 Maker；选中比例时，每轮先按比例提交市价单，再把其余笔数挂只做 Maker 单。连续平仓按比例累计到后续轮次，单轮下单至少吃单 1 笔。',
      'Submit ladder orders sequentially using the current ratio, order count, gap, and precision. The options on the right set the share of each round sent as market orders: Off keeps every order Post Only; otherwise each round first sends that share as market orders, then places the rest as Post Only. Continuous close carries fractions to later rounds; a one-round ladder takes at least one.',
    ),
    ratio: localizedText(
      '本次阶梯下单使用可开/可平数量的百分比。',
      'Percentage of the available open or close quantity used by this ladder.',
    ),
    orderCount: localizedText(
      '计划拆分成多少笔阶梯订单。',
      'Number of orders in the ladder.',
    ),
    interval: localizedText(
      '相邻订单跨越多少个订单簿价格级别。',
      'Number of order-book price levels between adjacent orders.',
    ),
    pricePrecision: localizedText(
      '与订单簿中的价格精度联动。黄点表示推荐值。比例、笔数、间距会随所选精度恢复对应设置。',
      'Linked to the order-book price precision. The yellow dot marks the recommendation. Ratio, orders, and gap restore their saved values for the selected precision.',
    ),
    continuousClose: localizedText(
      'Option/Alt + 单击：连续交易',
      'Option/Alt + click: continuous trading',
    ),
    cancelConditional: localizedText(
      'Option/Alt + 单击：同时撤带数量的条件委托（保留全部平仓）',
      'Option/Alt + click: also cancel conditional orders with a quantity (close-position orders stay)',
    ),
  }),
});

/**
 * Rebalance copy is built from the orderbook's validated allocation instead of this
 * shared map, so changing the allocation does not alter the other bundled scripts.
 */
export function formatUsdtRebalanceTooltip(ratio) {
  return localizedText(
    `将资金、现货和 U 本位账户的 USDT 按 ${ratio} 分配`,
    `Allocate USDT across Funding, Spot, and USDⓈ-M Futures accounts at a ${ratio} ratio`,
  );
}

export function formatUsdtRebalanceAllocatedStatus(ratio) {
  return localizedText(`USDT 已按 ${ratio} 分配`, `USDT is already allocated at ${ratio}`);
}

export function formatPrecisionRefreshTooltip(tradeCount) {
  const count = Number(tradeCount);
  if (!Number.isInteger(count) || count <= 1) {
    throw new Error(`价格精度成交样本数无效：${tradeCount}`);
  }
  return localizedText(
    `优先根据最新 ${count} 条成交价；价格变化不足时自动扩大范围，重新计算推荐精度。`,
    `Use the latest ${count} trades first; expand the range when price movement is insufficient and recalculate the recommended precision.`,
  );
}

/** Each area is one hook into Binance or TradingView internals, with what breaks for the user. */
const DEPENDENCY_AREAS = Object.freeze({
  'account-orders': Object.freeze({
    label: localizedText('当前委托面板', 'Open Orders panel'),
    consequence: localizedText(
      '阶梯下单前的挂单读取、撤单、挂单数量和自动账户再平衡都无法使用；请确认底部「当前委托」标签仍在页面布局中',
      'reading orders before ladders, cancellation, open-order counts and automatic account rebalance cannot work; check that the bottom "Open Orders" tab is still in the page layout',
    ),
    reasons: Object.freeze({
      'open-orders-tab': localizedText('底部当前委托标签结构', 'bottom Open Orders tab structure'),
      'native-list': localizedText('当前委托列表组件结构', 'Open Orders list component structure'),
      'native-order-row': localizedText('当前委托订单行组件结构', 'Open Orders row component structure'),
    }),
  }),
  'cancel-dialog': Object.freeze({
    label: localizedText('撤单弹窗跟踪', 'Cancellation dialog tracking'),
    consequence: localizedText(
      '无法确认本次撤单结果，请核对币安当前委托；可能是币安文案或结构调整，也可能是弹窗未及时出现，请保留此提示供排查',
      'the cancellation result cannot be confirmed; check Binance open orders. The copy or structure may have changed, or the dialog may not have appeared in time; retain this warning for diagnosis',
    ),
    reasons: Object.freeze({
      'dialog-not-observed': localizedText('未观察到符合约定的弹窗', 'expected dialog not observed'),
      'dialog-structure': localizedText('弹窗操作结构不符', 'dialog action structure mismatch'),
    }),
  }),
  'conditional-cancel': Object.freeze({
    label: localizedText('条件委托撤单', 'Conditional order cancellation'),
    consequence: localizedText(
      'Option/Alt + 撤单无法撤条件委托；点击条件委托行的撤销按钮后未观察到撤单请求，请核对币安当前委托的条件委托',
      'Option/Alt + Cancel cannot cancel conditional orders: a Conditional row\'s cancel click sent no observed request; check Binance\'s Conditional open orders',
    ),
    reasons: Object.freeze({
      'no-request': localizedText('撤销按钮未发出撤单请求', 'cancel click sent no request'),
    }),
  }),
  'chart-save': Object.freeze({
    label: localizedText('挂单线保存过滤', 'Order-line save filter'),
    consequence: localizedText(
      '已回退币安原生保存，挂单线每次变化都会保存整张图，连续挂单可能再次造成 IndexedDB 积压',
      "Binance's native save is back in effect; every order-line change saves the whole chart, so continuous orders may stall IndexedDB again",
    ),
    reasons: Object.freeze({
      bootstrap: localizedText('图表启动钩子', 'chart bootstrap hook'),
      'api-shape': localizedText('图表接口结构', 'chart API shape'),
      'subscription-batch': localizedText('保存监听注册顺序', 'save listener registration order'),
      'listener-shape': localizedText('保存监听函数结构', 'save listener body'),
      'removal-hook': localizedText('挂单线移除钩子', 'order-line removal hook'),
      'removal-capture': localizedText('挂单线移除路径', 'order-line removal path'),
      'chart-model': localizedText('图表模型接口', 'chart model API'),
      'lookup-error': localizedText('图表查询接口', 'chart lookup API'),
      'order-tool-name': localizedText('挂单线类型名', 'order-line tool name'),
      'coalescer-tool-name': localizedText('连续挂单保存合并的画线类型读取', 'drawing type read of continuous-order save coalescing'),
      'event-type': localizedText('画线事件类型', 'drawing event type'),
    }),
  }),
  'chart-write': Object.freeze({
    label: localizedText('图表重复写入过滤', 'Unchanged chart write filter'),
    consequence: localizedText(
      '每次图表保存都会重写全部币种的画线记录，磁盘写入和 IndexedDB 压力回升',
      'every chart save rewrites the drawings of every symbol again, raising disk writes and IndexedDB load',
    ),
    reasons: Object.freeze({
      'write-layout': localizedText('图表存储布局', 'chart storage layout'),
    }),
  }),
  'conditional-form': Object.freeze({
    label: localizedText('条件委托单击下单', 'Conditional single order'),
    consequence: localizedText(
      '下单框在条件委托时单击订单簿不会下单；请在币安表单中手动下条件单，或切到只做 Maker 或限价后单击',
      'clicking the orderbook while the form is on Conditional places no order; place the conditional order in the Binance form by hand, or switch to Post Only or Limit and click',
    ),
    reasons: Object.freeze({
      'form-selects': localizedText('委托价格和触发价类型选择框', 'price type and trigger type selects'),
      'select-trigger': localizedText('选择框展开入口', 'select opener'),
      'select-option': localizedText('选择框选项', 'select option'),
    }),
  }),
  'market-form': Object.freeze({
    label: localizedText('市价单击下单', 'Market single order'),
    consequence: localizedText(
      '下单框在市价时单击订单簿不会下单；请在币安表单中手动下市价单，或切到只做 Maker 或限价后单击',
      'clicking the orderbook while the form is on Market places no order; place the market order in the Binance form by hand, or switch to Post Only or Limit and click',
    ),
    reasons: Object.freeze({
      'form-options': localizedText('滑点容差和止盈/止损选项', 'slippage tolerance and TP/SL options'),
    }),
  }),
  'i18n-usage': Object.freeze({
    label: localizedText('翻译统计拦截', 'Translation usage block'),
    consequence: localizedText(
      '币安的翻译使用统计又会写入 IndexedDB，长时间交易后刷新页面可能一次排队上万个事务',
      "Binance's translation usage telemetry writes to IndexedDB again; after long trading sessions a reload may queue thousands of transactions at once",
    ),
    reasons: Object.freeze({
      'usage-db-name': localizedText('统计数据库名称', 'usage database name'),
      'usage-db-missing': localizedText('统计数据库未出现', 'usage database not opened'),
    }),
  }),
  'legend-link': Object.freeze({
    label: localizedText('Legend 跳转按钮', 'Legend link'),
    consequence: localizedText(
      '顶部导航栏按钮区的「Legend ↗」按钮不会出现',
      'the "Legend ↗" link in the page header button group does not appear',
    ),
    reasons: Object.freeze({
      'page-header': localizedText('顶部导航栏结构', 'page header structure'),
    }),
  }),
  'trade-quantity': Object.freeze({
    label: localizedText('可开/可平数量', 'Openable/closeable quantity'),
    consequence: localizedText(
      '读不到可开和可平数量，阶梯下单和平仓方向判断都停在等待状态',
      'openable and closeable quantities cannot be read; ladders and close-direction checks stay pending',
    ),
    reasons: Object.freeze({
      testid: localizedText('数量字段标识', 'quantity field ids'),
    }),
  }),
  'depth-profile': Object.freeze({
    label: localizedText('深度剖面', 'Depth profile'),
    consequence: localizedText(
      '图表上不显示深度剖面',
      'the depth profile is not drawn on the chart',
    ),
    reasons: Object.freeze({
      'chart-geometry': localizedText('图表价格轴结构', 'chart price axis structure'),
      'chart-host': localizedText('图表宿主结构', 'chart host structure'),
    }),
  }),
  'orderbook-precision': Object.freeze({
    label: localizedText('盘口精度档位', 'Order book precision options'),
    consequence: localizedText(
      '读不到盘口精度档位，精度推荐和切换精度不可用',
      'the order book precision options cannot be read; precision recommendation and switching are unavailable',
    ),
    reasons: Object.freeze({
      'precision-menu': localizedText('精度下拉菜单结构', 'precision menu structure'),
    }),
  }),
  'request-headers': Object.freeze({
    label: localizedText('币安请求头', 'Binance request headers'),
    consequence: localizedText(
      '自动杠杆重置、持仓检查和自动账户再平衡等直接调用币安接口的功能不可用',
      'automatic leverage reset, position checks, automatic account rebalance and other direct Binance API calls are unavailable',
    ),
    reasons: Object.freeze({
      'bapi-fetch': localizedText('币安自身接口请求', "Binance's own API requests"),
      'csrf-derivation': localizedText('csrftoken 与 cr00 会话 cookie 的对应关系', 'how csrftoken derives from the cr00 session cookie'),
    }),
  }),
  'order-form-height': Object.freeze({
    label: localizedText('下单区高度', 'Order form height'),
    consequence: localizedText(
      '下单区仍限高 730px，下半部分需要在下单区内滚动才能看到',
      'the order form stays capped at 730px; scroll inside it to reach its lower part',
    ),
    reasons: Object.freeze({
      'form-box': localizedText('下单区外框结构', 'order form box structure'),
    }),
  }),
  'order-type-menu': Object.freeze({
    label: localizedText('下单类型切换', 'Order type switching'),
    consequence: localizedText(
      '下单框停在条件委托等类型时，阶梯无法切回只做 Maker 而不会启动，「条件委托」按钮也可能失效；请手动选择下单类型',
      'while the form is on Conditional or another menu type, ladders cannot return to Post Only and do not start, and the "Conditional" button may not work; choose the order type by hand',
    ),
    reasons: Object.freeze({
      'tabs-not-recognized': localizedText('下单类型标签结构', 'order type tab structure'),
      'slot-not-found': localizedText('下单类型菜单入口', 'order type menu entry'),
      'option-not-found': localizedText('下单类型菜单选项', 'order type menu option'),
    }),
  }),
  'taker-mark-price': Object.freeze({
    label: localizedText('吃单标记价格', 'Taker mark price'),
    consequence: localizedText(
      '开仓吃单无法按标记价格核对最小下单金额，这些吃单会改为只做 Maker 挂单；市价和条件委托的开仓单击也不会下单',
      'opening taker orders cannot be checked against the minimum notional at the mark price, so they are placed Post Only; opening market and conditional clicks place no order',
    ),
    reasons: Object.freeze({
      'ticker-label': localizedText('行情栏标记价格', 'ticker mark price'),
    }),
  }),
  'trade-sound': Object.freeze({
    label: localizedText('成交提示音分币种', 'Per-symbol trade sound'),
    consequence: localizedText(
      '其他币种成交时，所有标签页都会响提示音',
      'every tab plays the trade sound when any symbol fills',
    ),
    reasons: Object.freeze({
      'sound-stream': localizedText('账户订单推送', 'account order stream'),
      'sound-asset': localizedText('提示音文件', 'trade sound file'),
    }),
  }),
  'orderbook-dots': Object.freeze({
    label: localizedText('订单簿条件委托标记', 'Order book conditional-order dots'),
    consequence: localizedText(
      '订单簿上不显示条件委托触发价的圆点；基础委托的黄点不受影响',
      'the order book shows no dots at conditional trigger prices; Basic-order yellow dots are unaffected',
    ),
    reasons: Object.freeze({
      'conditional-orders': localizedText('条件委托列表接口', 'conditional order list API'),
      'price-cell': localizedText('订单簿价格单元格', 'order book price cell'),
    }),
  }),
  'transfer-icon': Object.freeze({
    label: localizedText('划转图标', 'Transfer icon'),
    consequence: localizedText(
      '点「可用」旁的划转图标只会填好金额、不会自动确认；下单区的「划转」按钮不受影响',
      'the transfer icon beside the available balance only fills in the amount and does not confirm; the order form\'s Transfer button still confirms',
    ),
    reasons: Object.freeze({
      label: localizedText('图标的划转标签', 'icon transfer label'),
    }),
  }),
  'transfer-dialog': Object.freeze({
    label: localizedText('划转弹窗辅助', 'Transfer dialog assistant'),
    consequence: localizedText(
      '不会自动选择账户、填写金额或确认，币安原生划转仍可手动使用；划转前请核对账户和金额',
      "the source account and amount are not filled in or confirmed; Binance's own transfer dialog still works by hand. Check the account and amount before transferring",
    ),
    reasons: Object.freeze({
      'dialog-request': localizedText('弹窗余额请求', 'dialog balance request'),
      'dialog-structure': localizedText('弹窗结构', 'dialog structure'),
      'wallet-response': localizedText('账户余额格式', 'wallet balance format'),
      'available-balance': localizedText('可用资产显示', 'available balance display'),
      'source-select': localizedText('转出账户选择', 'source account selection'),
      'amount-input': localizedText('金额输入框', 'amount input'),
      'confirm-button': localizedText('确认按钮', 'confirm button'),
      'confirm-request': localizedText('自动确认的划转请求', 'automatically confirmed transfer request'),
    }),
  }),
});

/** Replaces the native `0`, which Binance also shows while the balance is still loading. */
export const TRANSFER_DIALOG_COPY = Object.freeze({
  loading: localizedText('加载中…', 'Loading…'),
  failed: localizedText('余额读取失败，请重新打开', 'Balance unavailable; reopen this dialog'),
});

export const DEPENDENCY_ALERT = localizedText(
  '⚠ 币安依赖检查异常，可能需更新脚本',
  '⚠ Binance dependency check failed; script update may be needed',
);

/**
 * Explains which Binance/TradingView dependencies no longer match, what that
 * means for the user, and the raw details. Unknown areas or reasons are a
 * programming error, not a display fallback.
 */
export function formatDependencyAlertTooltip(entries) {
  if (!Array.isArray(entries) || !entries.length) throw new Error('Dependency alert requires at least one break');
  const groups = new Map();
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
  const lines = locale => [...groups.values()].map(({ definition, labels, details }) => (locale === 'zhCN'
    ? `${definition.label.zhCN}失效（${labels.map(label => label.zhCN).join('、')}）：${definition.consequence.zhCN}。细节：${details.join('; ')}`
    : `${definition.label.en} broken (${labels.map(label => label.en).join(', ')}): ${definition.consequence.en}. Details: ${details.join('; ')}`));
  return localizedText(lines('zhCN').join('\n'), lines('en').join('\n'));
}
