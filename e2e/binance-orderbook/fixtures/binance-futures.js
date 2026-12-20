import { renderBinanceThemeStyle } from './binance-theme.js';
import { BINANCE_NATIVE_LAYERS } from './binance-layers.js';
import { FIXTURE_CSRF_TOKEN } from './binance-session.js';

function escapeJsonForScript(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

export function renderBinanceFuturesFixture(scenario) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <title>Binance Futures UI Fixture</title>
  ${renderBinanceThemeStyle('light')}
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: Arial, sans-serif; color: #1e2329; background: #fafafa; }
    button, [role="tab"], [role="checkbox"], .cursor-pointer { cursor: pointer; }
    #fixture-layout { display: grid; grid-template-columns: 1fr 360px; gap: 16px; min-height: 900px; padding: 20px; }
    #fixture-main, #trade-form, .react-grid-item { background: #fff; border: 1px solid #eaecef; }
    #fixture-main { min-width: 700px; padding: 16px; }
    #trade-form { position: relative; width: 340px; min-height: 640px; padding: 12px; }
    .trade-header { position: relative; }
    .quick-controls { height: 32px; margin-bottom: 8px; }
    .trade-mode-row { display: block; width: 100%; }
    .trade-mode-column { width: 100%; }
    #position-direction, #account-tabs, .sub-tabs { display: flex; gap: 8px; }
    [role="tab"] { min-width: 80px; min-height: 30px; padding: 6px 10px; border: 1px solid #d8dce1; }
    [role="tab"][aria-selected="true"] { background: #f0b90b22; border-color: #f0b90b; }
    .order-type-tabs, .available-balance, .order-entry { min-height: 38px; padding-top: 8px; }
    .order-entry button { width: 48%; height: 36px; }
    /* Binance underlines the active order type tab with a 16px --color-BtnBg bar in its ::after, shown by opacity (rules read 2026-12-19). */
    /* Live order type row (2026-12-20): a scrolling flex list with 16px gaps beside a 24px info icon, tabs as wide as their 14px text, the slot with a 14px arrow. */
    .order-type-tabs .bn-tab-list { display: flex; gap: 16px; margin-right: 24px; overflow-x: auto; }
    .order-type-tabs .bn-tab { position: relative; display: flex; flex: none; min-width: 0; padding: 0; border: 0; font-size: 14px; line-height: 30px; white-space: nowrap; }
    .order-type-tabs .bn-select-field { display: flex; align-items: center; }
    .order-type-tabs .bn-select-field::after { content: ''; flex: none; width: 14px; height: 14px; }
    .bn-tab__default::after { content: ''; opacity: 0; background-image: linear-gradient(to right, transparent calc(50% - 8px), var(--color-BtnBg) calc(50% - 8px), var(--color-BtnBg) calc(50% + 8px), transparent calc(50% + 8px)); width: 16px; height: 3px; margin: 0 auto; position: absolute; left: 0; right: 0; bottom: -3px; }
    .bn-tab__default.active::after { opacity: 1; }
    #futuresOrderbook { width: 300px; min-height: 300px; }
    .orderbook-tickSize, .row-content, .tradew-tradelist { min-height: 24px; }
    .orderbook-tickSize { position: relative; width: 120px; }
    .bn-tooltips-ele { display: inline-block; min-width: 70px; min-height: 24px; }
    .bn-select-bubble { position: fixed; z-index: 20; width: 120px; padding: 4px; background: #fff; border: 1px solid #d8dce1; }
    .bn-select-option { display: block; min-height: 28px; padding: 4px; }
    /* Binance nests each level's content in a positioned row that also holds its own-order dot (2026-12-19). */
    .orderbook-progress { position: relative; }
    .row-content { display: flex; gap: 16px; }
    .emit-price { display: inline-block; min-width: 70px; min-height: 20px; }
    header.header { display: flex; align-items: center; height: 64px; padding: 0 24px; }
    .header-menu-list { display: flex; flex: 0 1 auto; gap: 24px; white-space: nowrap; }
    .header-children { flex: 1 1 0%; }
    .header-user-info { display: flex; flex: 0 0 auto; width: 240px; }
    .chart-widget-root { width: 700px; height: 300px; margin-top: 20px; border: 1px solid #d8dce1; }
    .chart-toolbar { display: flex; align-items: center; gap: 12px; height: 32px; padding: 6px; }
    .chart-toolbar .bn-tooltips-wrap { display: inline-block; min-width: 24px; min-height: 18px; }
    .chart-orders-popover { position: absolute; z-index: 50; display: none; padding: 8px; background: #fff; border: 1px solid #d8dce1; }
    .chart-orders-popover.active { display: block; }
    .chart-widget-root iframe { width: 100%; height: 100%; border: 0; }
    .chart-frame-host { position: relative; height: 100%; }
    .chart-frame-wrap { height: 100%; }
    .react-grid-item { margin: 16px 20px; min-height: 240px; padding: 12px; }
    #account-tabs { margin-bottom: 12px; }
    #OPEN_ORDERS { min-height: 160px; padding: 10px; }
    [role="checkbox"] { display: inline-block; min-width: 150px; min-height: 28px; padding: 4px 8px; border: 1px solid #d8dce1; }
    .open-order-row { display: grid; grid-template-columns: repeat(12, minmax(60px, 1fr)); min-height: 28px; margin-top: 6px; }
    .cursor-pointer { display: inline-block; min-width: 60px; min-height: 28px; margin-top: 8px; padding: 4px 8px; border: 1px solid #d8dce1; }
    .bn-modal-root { position: fixed; inset: 0; z-index: ${BINANCE_NATIVE_LAYERS.modalMask}; background: rgba(0, 0, 0, 0.3); display: grid; place-items: center; }
    [role="dialog"] { width: 340px; min-height: 150px; padding: 20px; background: #fff; }
    [role="dialog"] button { width: 120px; height: 36px; margin: 24px 8px 0 0; }
  </style>
  <script src="/__binance_orderbook_userscript__.js"></script>
</head>
<body class="theme-root light">
  <header class="header header-theme-light"><div class="header-menu-list"><div class="header-menu-layout">合约</div><div class="header-menu-layout">期权</div><div class="header-menu-layout">交易机器人</div><div class="header-menu-layout">跟单交易</div><div class="header-menu-layout">更多</div></div><div class="header-children"><div class="bn-flex"></div></div><div class="header-user-info normal"></div></header>
  ${scenario.host.markPrice === null ? '' : `<div class="ticker-mark"><div><div class="bn-tooltips-wrap"><div class="bn-tooltips-ele">${scenario.host.markLabel}</div></div></div><div>${scenario.host.markPrice}</div></div>`.repeat(scenario.host.duplicateMarkTicker ? 2 : 1)}${scenario.host.hiddenMarkTicker ? `<div class="ticker-mark" style="display:none"><div><div class="bn-tooltips-wrap"><div class="bn-tooltips-ele">${scenario.host.markLabel}</div></div></div><div>1</div></div>` : ''}
  <div id="fixture-layout">
    <main id="fixture-main">
      <section id="futuresOrderbook">
        <div class="orderbook-tickSize"><div class="bn-tooltips-wrap bn-tooltips-web bn-select bn-select__auto"><div class="bn-tooltips-ele bn-select-trigger"><span class="tick-content">0.1</span></div></div></div>
        <div class="orderbook-progress"><div class="progress-container"><div class="row-content"><div class="ask-light emit-price"><span>81.2</span></div></div></div></div>
        <div class="orderbook-progress"><div class="progress-container"><div class="row-content"><div class="ask-light emit-price"><span>81.1</span></div></div></div></div>
        <div class="orderbook-progress"><div class="progress-container"><div class="row-content"><div class="ask-light emit-price"><span>81.05</span></div></div></div></div>
        <div class="orderbook-progress"><div class="progress-container"><div class="row-content"><div class="ask-light emit-price"><span>81.04</span></div></div></div></div>
        <div class="orderbook-progress"><div class="progress-container"><div class="row-content"><div class="ask-light emit-price"><span>81.03</span></div></div></div></div>
        <div class="orderbook-progress"><div class="progress-container"><div class="row-content"><div class="ask-light emit-price"><span>81.02</span></div></div></div></div>
        <div class="orderbook-progress"><div class="progress-container"><div class="row-content"><div class="bid-light emit-price"><span>81.0</span></div></div></div></div>
        <div class="orderbook-progress"><div class="progress-container"><div class="row-content"><div class="bid-light emit-price"><span>80.9</span></div></div></div></div>
        <div class="orderbook-progress"><div class="progress-container"><div class="row-content"><div class="bid-light emit-price"><span>80.8</span></div></div></div></div>
        <div class="orderbook-progress"><div class="progress-container"><div class="row-content"><div class="bid-light emit-price"><span>80.7</span></div></div></div></div>
        <div class="orderbook-progress"><div class="progress-container"><div class="row-content"><div class="bid-light emit-price"><span>80.6</span></div></div></div></div>
        <div class="orderbook-progress"><div class="progress-container"><div class="row-content"><div class="bid-light emit-price"><span>80.5</span></div></div></div></div>
      </section>
      <section class="tradew-tradelist">
        <span class="price emit-price">81.00</span><span class="price emit-price">81.01</span>
        <span class="price emit-price">81.02</span><span class="price emit-price">81.03</span>
        <span class="price emit-price">81.04</span><span class="price emit-price">81.05</span>
      </section>
      <section class="chart-widget-root">
        <div class="chart-toolbar flex items-center gap-[--space-m]">
          <span>intervals</span>
          <span class="bn-tooltips-wrap bn-tooltips-web" data-testid="chart-screenshot">shot</span>
          <span class="bn-tooltips-wrap bn-tooltips-web" data-testid="chart-orders-trigger">
            <span class="bn-tooltips-ele" aria-describedby="chart-orders-menu">orders</span>
          </span>
          <span class="bn-tooltips-wrap bn-tooltips-web w-full cursor-pointer">最新价格</span>
        </div>
        <!-- Live 2026-12-18: the chart frame sits two wrappers below its positioned host. -->
        <div class="chart-frame-host"><div class="chart-frame-wrap"><iframe title="TradingView chart"></iframe></div></div>
      </section>
      <div id="chart-orders-menu" role="tooltip" class="bn-bubble chart-orders-popover"></div>
    </main>
    <section id="trade-form">
      <div class="trade-header">
        <div class="quick-controls"><button type="button">全仓</button> <button type="button">2x</button></div>
        <div class="trade-mode-row">
          <div class="trade-mode-column">
            <div id="position-direction">
              <div role="tab" data-trade-mode="OPEN" aria-selected="true">开仓</div>
              <div role="tab" data-trade-mode="CLOSE" aria-selected="false">平仓</div>
            </div>
            <div class="order-type-tabs"></div>
          </div>
        </div>
        <div class="available-balance"><span>可用</span><span>100.00 USDT</span></div>
      </div>
      <div class="order-entry">
        <input id="limitPrice-open" value="81.0"><input id="unitAmount-open" value="">
        <button type="button">开多</button><button type="button">开空</button>
      </div>
    </section>
  </div>
  <section id="account-widget" class="react-grid-item"></section>
  <script>
    (() => {
      const scenario = ${escapeJsonForScript(scenario)};
      const state = {
        positions: scenario.positions.map((item) => ({ ...item })),
        orders: scenario.orders.map((item) => ({ ...item })),
        accountTab: scenario.ui.accountTab,
        openOrdersSubTab: scenario.ui.openOrdersSubTab,
        hideOtherSymbols: scenario.ui.hideOtherSymbols,
        showOrders: scenario.ui.showOrders,
        signedOut: scenario.ui.signedOut,
        tradeMode: scenario.ui.tradeMode,
        orderbookPrecision: scenario.ui.orderbookPrecision,
        leverage: scenario.ui.leverage,
        openableQuantity: scenario.ui.openableQuantity,
        orderType: scenario.host.orderTypeMenu ? scenario.host.menuOrderType : 'POST_ONLY',
        menuOrderType: scenario.host.menuOrderType,
        conditionalPriceType: scenario.host.conditionalPriceType,
        conditionalTriggerType: scenario.host.conditionalTriggerType,
        conditionalTakeProfitStopLoss: scenario.host.conditionalTakeProfitStopLoss,
        dialogOpen: false,
        events: [],
      };
      const accountWidget = document.querySelector('#account-widget');
      const record = (type, detail = {}) => state.events.push({
        type,
        at: performance.now(),
        ...detail,
      });
      const currentOrders = () => state.orders.filter((item) => item.symbol === scenario.currentSymbol);
      const visibleOrders = () => state.orders.filter((item) => (
        (state.openOrdersSubTab === 'all' || item.kind === state.openOrdersSubTab)
        && (!state.hideOtherSymbols || item.symbol === scenario.currentSymbol)
      ));
      /** FlexLayout puts the label in a nested bn-tab; the grid layout's tab holds it directly. */
      const setAccountTabText = (key, text) => {
        const tab = accountWidget.querySelector('[data-account-tab="' + key + '"]');
        (tab.querySelector('.bn-tab') || tab).textContent = text;
      };
      const selected = (value, expected) => String(value === expected);
      const scheduleCommit = (callback) => setTimeout(callback, scenario.host.mutationDelayMs);
      let orderSubmitSequence = 0;
      let loadedOrderCount = scenario.host.orderRowsPageSize;
      const userscriptFetch = window.fetch;
      window.fetch = async (...args) => {
        const response = await userscriptFetch(...args);
        const url = new URL(typeof args[0] === 'string' ? args[0] : args[0].url, location.href);
        if (url.pathname === '/bapi/futures/v1/private/future/user-data/adjustLeverage' && response.ok) {
          const body = JSON.parse(args[1].body);
          state.leverage = body.leverage;
          document.querySelector('.quick-controls button:nth-child(2)').textContent = body.leverage + 'x';
          record('leverage-adjusted', { symbol: body.symbol, leverage: body.leverage });
        }
        return response;
      };

      function currentPositionQuantity(side) {
        return state.positions
          .filter((item) => item.symbol === scenario.currentSymbol && item.side === side)
          .reduce((total, item) => total + Number(item.quantity), 0);
      }

      const ORDER_TYPE_LABELS = { LIMIT: '限价', MARKET: '市价', POST_ONLY: '只做Maker', CONDITIONAL: '条件委托', TRAILING: '跟踪委托' };
      const MENU_LABEL_TEST_IDS = { POST_ONLY: 'postOnly', CONDITIONAL: 'conditional', TRAILING: 'trailingStop' };
      // The live slot shows the menu option's full text, with a fullwidth Ｍ (NVDAUSDT, 2026-12-18).
      const SLOT_LABELS = { ...ORDER_TYPE_LABELS, POST_ONLY: '只做Ｍaker (Post Only)' };
      // The live menu's options, with their stable test IDs (2026-12-18).
      const ORDER_TYPE_MENU_OPTIONS = [
        ['conditional', 'CONDITIONAL', '条件委托'],
        ['trailingStop', 'TRAILING', '跟踪委托'],
        ['postOnly', 'POST_ONLY', '只做Maker (Post Only)'],
        ['ordertype_twap_login', 'TWAP', 'TWAP'],
      ];

      function selectOrderType(key) {
        state.orderType = key;
        if (scenario.host.orderTypeMenu && !['LIMIT', 'MARKET'].includes(key)) state.menuOrderType = key;
        record('order-type', { value: state.orderType });
        renderOrderTypeTabs();
        renderTradeMode();
      }

      function closeOrderTypeMenu() {
        document.querySelector('#fixture-order-type-menu')?.closest('.bn-bubble-content')?.remove();
        document.querySelector('.order-type-tabs [role="combobox"]')?.setAttribute('aria-expanded', 'false');
      }

      /** Binance opens the menu on hover, portaled to the body, and closes it after a pick. */
      function openOrderTypeMenu() {
        if (document.querySelector('#fixture-order-type-menu')) return;
        const bubble = document.createElement('div');
        bubble.className = 'bn-bubble-content';
        bubble.style.cssText = 'position:fixed;left:8px;top:8px;z-index:10000;background:#fff;';
        bubble.innerHTML = '<div class="bn-select-overlay"><div class="bn-select-overlay-options" role="listbox" id="fixture-order-type-menu">'
          + ORDER_TYPE_MENU_OPTIONS.map(([testId, key, label]) => (
            '<div role="option" data-testid="' + testId + '" data-key="' + key + '" aria-selected="'
            + selected(state.menuOrderType, key) + '" class="bn-select-option">' + label + '</div>'
          )).join('') + '</div></div>';
        bubble.querySelectorAll('[role="option"]').forEach((option) => {
          option.addEventListener('click', () => {
            record('order-type-menu-pick', { testId: option.dataset.testid });
            closeOrderTypeMenu();
            scheduleCommit(() => selectOrderType(option.dataset.key));
          });
        });
        // React's hover bubbles through the portal, so moving from the trigger into the menu keeps it open.
        bubble.addEventListener('mouseout', (event) => {
          if (!bubble.contains(event.relatedTarget) && !document.querySelector('.order-type-tabs .bn-select')?.contains(event.relatedTarget)) {
            closeOrderTypeMenu();
          }
        });
        document.body.append(bubble);
        document.querySelector('.order-type-tabs [role="combobox"]').setAttribute('aria-expanded', 'true');
        record('order-type-menu-opened');
      }

      /** React keeps the list and its tabs; a pick changes their attributes and the slot's label. */
      function renderOrderTypeMenuTabs(tabs) {
        const list = tabs.querySelector('[role="tablist"]');
        if (list) {
          const [limit, market, slot] = list.querySelectorAll(':scope > [role="tab"]');
          slot.dataset.tabKey = state.menuOrderType;
          const label = slot.querySelector('.bn-select-field-input > [data-testid]');
          label.dataset.testid = MENU_LABEL_TEST_IDS[state.menuOrderType];
          label.textContent = SLOT_LABELS[state.menuOrderType];
          for (const element of [limit, market, slot]) {
            element.setAttribute('aria-selected', selected(state.orderType, element.dataset.tabKey));
            element.classList.toggle('active', state.orderType === element.dataset.tabKey);
          }
          return;
        }
        const tab = (key, content) => '<div role="tab" data-tab-key="' + key + '" aria-selected="'
          + selected(state.orderType, key) + '" class="bn-tab bn-tab__default' + (state.orderType === key ? ' active' : '') + '">' + content + '</div>';
        tabs.innerHTML = '<div role="tablist" class="bn-tab-list">'
          + tab('LIMIT', '<div data-testid="limit">限价</div>')
          + tab('MARKET', '<div data-testid="market">市价</div>')
          + tab(state.menuOrderType, '<div class="bn-select"><div class="bn-select-trigger">'
            + '<div class="bn-select-field" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-controls="fixture-order-type-menu">'
            + '<div class="bn-select-field-input"><div data-testid="' + MENU_LABEL_TEST_IDS[state.menuOrderType] + '">'
            + SLOT_LABELS[state.menuOrderType] + '</div></div></div></div></div>')
          + '</div>';
        if (!scenario.host.orderTypeTabsInteractive) return;
        tabs.querySelectorAll('[role="tab"]').forEach((element) => {
          element.addEventListener('click', () => scheduleCommit(() => selectOrderType(element.dataset.tabKey)));
        });
        const select = tabs.querySelector('.bn-select');
        select.addEventListener('mouseover', openOrderTypeMenu);
        select.addEventListener('mouseout', (event) => {
          const bubble = document.querySelector('#fixture-order-type-menu')?.closest('.bn-bubble-content');
          if (!select.contains(event.relatedTarget) && !bubble?.contains(event.relatedTarget)) closeOrderTypeMenu();
        });
      }

      function renderOrderTypeTabs() {
        if (state.signedOut) return;
        const tabs = document.querySelector('.order-type-tabs');
        if (scenario.host.orderTypeMenu) {
          renderOrderTypeMenuTabs(tabs);
          return;
        }
        tabs.innerHTML = scenario.host.orderTypeTabs.map((key) => (
          '<div role="tab" data-tab-key="' + key + '" aria-selected="' + selected(state.orderType, key) + '">'
          + ORDER_TYPE_LABELS[key] + '</div>'
        )).join('');
        if (!scenario.host.orderTypeTabsInteractive) return;
        tabs.querySelectorAll('[data-tab-key]').forEach((tab) => {
          tab.addEventListener('click', () => scheduleCommit(() => {
            state.orderType = tab.dataset.tabKey;
            record('order-type', { value: state.orderType });
            renderOrderTypeTabs();
            renderTradeMode();
          }));
        });
      }

      const CONDITIONAL_TRIGGER_TYPES = ['最新', '标记'];

      function closeConditionalSelect() {
        const list = document.querySelector('[data-conditional-list]');
        if (!list) return;
        document.querySelector('[aria-controls="' + list.id + '"]')?.setAttribute('aria-expanded', 'false');
        list.closest('.bn-bubble-content').remove();
      }

      /** The live selects open on a click, portal an unlabelled option list and close after a pick (2026-12-18). */
      function toggleConditionalSelect(name) {
        const listId = 'fixture-conditional-' + name;
        const open = document.getElementById(listId);
        closeConditionalSelect();
        if (open) return;
        const values = name === 'price-type' ? scenario.host.conditionalPriceTypeOptions : CONDITIONAL_TRIGGER_TYPES;
        const current = name === 'price-type' ? state.conditionalPriceType : state.conditionalTriggerType;
        const bubble = document.createElement('div');
        bubble.className = 'bn-bubble-content';
        bubble.style.cssText = 'position:fixed;right:8px;top:8px;z-index:10000;background:#fff;';
        bubble.innerHTML = '<div class="bn-select-overlay"><div class="bn-select-overlay-options" role="listbox" data-conditional-list id="' + listId + '">'
          + values.map((value) => '<div role="option" class="bn-select-option" aria-selected="' + selected(current, value) + '">' + value + '</div>').join('')
          + '</div></div>';
        bubble.querySelectorAll('[role="option"]').forEach((option) => {
          option.addEventListener('click', () => {
            const value = option.textContent;
            record('conditional-select-pick', { name, value });
            closeConditionalSelect();
            scheduleCommit(() => {
              if (name === 'price-type') state.conditionalPriceType = value;
              else state.conditionalTriggerType = value;
              renderTradeMode();
            });
          });
        });
        document.body.append(bubble);
        document.querySelector('[aria-controls="' + listId + '"]').setAttribute('aria-expanded', 'true');
        record('conditional-select-opened', { name });
      }

      /** The trigger row and the price row; 市价 replaces the price input with a disabled market field. */
      function conditionalFields(mode) {
        const select = (name, value) => '<div class="bn-select"><div class="bn-select-trigger" data-conditional-select="' + name + '">'
          + '<div class="bn-select-field" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-controls="fixture-conditional-' + name + '">'
          + value + '</div></div></div>';
        const priceInput = state.conditionalPriceType === '市价'
          ? '<input id="marketPrice-' + mode + '" disabled placeholder="市价" value="">'
          : '<input id="limitPrice-' + mode + '" value="">';
        return '<div class="conditional-row"><input id="triggerPrice-' + mode + '" value="">' + select('trigger-type', state.conditionalTriggerType) + '</div>'
          + '<div class="conditional-row">' + priceInput + select('price-type', state.conditionalPriceType) + '</div>';
      }

      /** Mirrors the live algo-order bodies; Binance picks STOP or TAKE_PROFIT from the trigger's side of the last price. */
      function conditionalRequestBody(side, positionSide, quantity, submitSequence) {
        const orderEntry = document.querySelector('.order-entry');
        const triggerPrice = orderEntry.querySelector('input[id^="triggerPrice-"]').value;
        const market = state.conditionalPriceType === '市价';
        const stop = (side === 'BUY') === (Number(triggerPrice) >= 81);
        return {
          symbol: scenario.currentSymbol,
          side,
          positionSide,
          quantity: Number(quantity),
          newClientOrderId: 'web_coin_fixture_' + submitSequence,
          ...(state.tradeMode === 'CLOSE' ? { timeInForce: 'GTE_GTC' } : {}),
          workingType: state.conditionalTriggerType === '最新' ? 'CONTRACT_PRICE' : 'MARK_PRICE',
          priceProtect: true,
          algoType: 'CONDITIONAL',
          orderType: (stop ? 'STOP' : 'TAKE_PROFIT') + (market ? '_MARKET' : ''),
          clientAlgoId: 'web_algo_coin_fixture_' + submitSequence,
          triggerPrice,
          ...(market ? {} : { price: orderEntry.querySelector('input[id^="limitPrice-"]').value }),
          ...(state.conditionalTakeProfitStopLoss ? { attachedOrders: [] } : {}),
          ...scenario.host.algoOrderBodyOverrides,
        };
      }

      function renderTradeMode() {
        if (state.signedOut) return;
        closeConditionalSelect();
        const direction = document.querySelector('#position-direction');
        direction.innerHTML =
          '<div role="tab" data-trade-mode="OPEN" aria-selected="' + selected(state.tradeMode, 'OPEN') + '">开仓</div>' +
          '<div role="tab" data-trade-mode="CLOSE" aria-selected="' + selected(state.tradeMode, 'CLOSE') + '">平仓</div>';
        const orderEntry = document.querySelector('.order-entry');
        // A market form has no price input, as observed on the live MARKET tab.
        const priceInput = (mode) => (state.orderType === 'MARKET' ? ''
          : state.orderType === 'CONDITIONAL' ? conditionalFields(mode)
            : '<input id="limitPrice-' + mode + '" value="81.0">');
        const marketOption = (key, label) => (scenario.host.marketFormOptions[key] === null ? ''
          : '<div role="checkbox" data-market-option="' + key + '" aria-checked="' + scenario.host.marketFormOptions[key] + '">' + label + '</div>');
        // Live option checkboxes: Market shows 滑点容差 in both modes and 止盈/止损 only when opening;
        // Conditional shows 止盈/止损 only when opening.
        const formOptions = (mode) => (state.orderType === 'CONDITIONAL'
          ? (mode === 'open' ? '<div role="checkbox" data-conditional-tpsl aria-checked="' + state.conditionalTakeProfitStopLoss + '">止盈/止损</div>' : '')
          : state.orderType === 'MARKET'
            ? marketOption('slippageTolerance', '滑点容差') + (mode === 'open' ? marketOption('takeProfitStopLoss', '止盈/止损') : '')
            : '');
        if (state.tradeMode === 'OPEN') {
          orderEntry.innerHTML =
            priceInput('open') + '<input id="unitAmount-open" value="">' + formOptions('open') +
            '<button type="button">开多</button><button type="button">开空</button>' +
            '<div data-testid="max-buy-amount">可开 ' + state.openableQuantity + ' HYPE</div>' +
            '<div data-testid="max-sell-amount">可开 ' + state.openableQuantity + ' HYPE</div>';
        } else {
          orderEntry.innerHTML =
            priceInput('close') + '<input id="unitAmount-close" value="">' + formOptions('close') +
            '<button type="button">平多</button><button type="button">平空</button>' +
            '<div data-testid="max-sell-amount">可平 ' + currentPositionQuantity('LONG') + ' HYPE</div>' +
            '<div data-testid="max-buy-amount">可平 ' + currentPositionQuantity('SHORT') + ' HYPE</div>';
        }
        orderEntry.querySelectorAll('[data-conditional-select]').forEach((trigger) => {
          trigger.addEventListener('click', () => toggleConditionalSelect(trigger.dataset.conditionalSelect));
        });
        direction.querySelectorAll('[data-trade-mode]').forEach((tab) => {
          tab.addEventListener('click', () => scheduleCommit(() => {
            state.tradeMode = tab.dataset.tradeMode;
            record('trade-mode', { value: state.tradeMode });
            renderTradeMode();
          }));
        });
        orderEntry.querySelectorAll('button').forEach((button) => {
          button.addEventListener('click', () => {
            const busyAttribute = scenario.host.submitButtonBusyAttribute;
            if (button.getAttribute(busyAttribute) === 'true') {
              record('order-submit-while-busy', { action: button.textContent.trim() });
              return;
            }
            if (scenario.host.submitButtonBusyMs > 0) {
              button.setAttribute(busyAttribute, 'true');
              record('submit-button-busy', { action: button.textContent.trim() });
              setTimeout(() => {
                if (scenario.host.submitButtonClearsInputsWhenReady) {
                  orderEntry.querySelectorAll('input').forEach((input) => {
                    input.value = '';
                    input.dispatchEvent(new Event('input', { bubbles: true }));
                  });
                  record('native-submit-cleanup-cleared-inputs');
                }
                button.removeAttribute(busyAttribute);
                record('submit-button-ready', { action: button.textContent.trim() });
              }, scenario.host.submitButtonBusyMs);
            }
            orderSubmitSequence += 1;
            const submitSequence = orderSubmitSequence;
            const submitSymbol = scenario.currentSymbol;
            const action = button.textContent.trim();
            const price = orderEntry.querySelector('input[id^="limitPrice-"]')?.value || '';
            const quantity = orderEntry.querySelector('input[id^="unitAmount-"]')?.value || '';
            const conditional = state.orderType === 'CONDITIONAL';
            const clientOrderId = conditional ? 'web_algo_coin_fixture_' + submitSequence : 'web_fixture_' + submitSequence;
            // Hedge mode closes a long with SELL + positionSide LONG.
            const side = ['开多', '平空'].includes(action) ? 'BUY' : 'SELL';
            const positionSide = ['开多', '平多'].includes(action) ? 'LONG' : 'SHORT';
            // Mirrors the observed native bodies of both endpoints.
            const requestBody = conditional ? conditionalRequestBody(side, positionSide, quantity, submitSequence) : {
              symbol: scenario.currentSymbol,
              type: state.orderType === 'MARKET' ? 'MARKET' : 'LIMIT',
              side,
              positionSide,
              quantity: Number(quantity),
              ...(state.orderType === 'MARKET' ? {} : { price, timeInForce: 'GTX' }),
              newClientOrderId: clientOrderId,
              placeType: 'order-form',
              ...scenario.host.placeOrderBodyOverrides,
            };
            const endpoint = conditional ? 'algo-order' : 'place-order';
            record('order-submitted', {
              submitSequence, action, price, quantity, orderType: state.orderType, clientOrderId, endpoint, requestBody,
            });
            const showFeedback = (outcome) => {
              const feedback = document.createElement('div');
              feedback.setAttribute('role', 'alert');
              feedback.textContent = outcome === 'success' ? '订单已提交成功' : (scenario.host.submitFailureFeedback ?? '订单提交失败');
              document.body.append(feedback);
              record('order-submit-feedback', { action: button.textContent.trim(), submitSequence, outcome });
            };
            window.fetch('/bapi/futures/v1/private/future/order/' + endpoint, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(requestBody),
            }).catch((error) => {
              record('order-submit-request-failed', { submitSequence, message: error.message });
              return null;
            }).then(async (response) => {
              if (!response) return;
              const payload = await response.json();
              const outcome = response.ok && payload.success === true ? 'success'
                : payload.success === false ? 'rejected' : 'unknown';
              record('order-submit-api-' + outcome, { submitSequence, code: payload.code });
              if (outcome === 'success' && !conditional) publishSubmittedChartOrder(submitSequence, submitSymbol);
              if (outcome === 'unknown') return;
              if (scenario.host.submitFeedbackDelayMs > 0) {
                setTimeout(() => showFeedback(outcome), scenario.host.submitFeedbackDelayMs);
              } else {
                showFeedback(outcome);
              }
            });
          });
        });
        orderEntry.querySelectorAll('input').forEach((input) => {
          input.addEventListener('input', () => {
            record('trade-input-written', { id: input.id, value: input.value });
          });
        });
      }

      const shownSymbols = new Set([scenario.currentSymbol]);
      let precisionControlSequence = 0;
      let precisionControl;

      /**
       * The native Select keeps its portal ID in Dropdown.overlay on both owner
       * branches; its custom field does not expose an aria-controls shortcut.
       */
      function bindPrecisionControl(root) {
        const select = root.querySelector('.bn-select');
        const trigger = select.querySelector('.bn-select-trigger');
        const listboxId = 'bn-select-fixture-precision-' + (++precisionControlSequence);
        const ownerBranch = () => ({
          stateNode: select,
          return: {
            memoizedProps: { overlay: { props: { id: listboxId } } },
            return: { stateNode: root, return: null },
          },
        });
        const fiber = ownerBranch();
        fiber.alternate = ownerBranch();
        select.__reactFiber$fixture = fiber;
        const control = {
          root,
          select,
          listboxId,
          symbol: scenario.currentSymbol,
          options: [...scenario.host.precisionOptions],
          bubble: null,
        };
        trigger.addEventListener('click', () => renderPrecisionOverlay(control));
        return control;
      }

      function closePrecisionOverlay(control) {
        control.bubble.remove();
        control.bubble = null;
        control.select.classList.remove('active');
        record('precision-overlay-closed', { symbol: control.symbol, listboxId: control.listboxId });
      }

      function renderPrecisionOverlay(control) {
        if (control.select.classList.contains('active')) {
          closePrecisionOverlay(control);
          return;
        }
        const bubble = document.createElement('div');
        bubble.className = 'bn-bubble bn-tooltips active bn-select-bubble';
        const rect = control.select.getBoundingClientRect();
        bubble.style.top = rect.bottom + 'px';
        bubble.style.left = rect.left + 'px';
        bubble.innerHTML = '<div class="bn-bubble-content"><div class="bn-select-overlay">' +
          '<div class="bn-select-overlay-options" role="listbox" id="' + control.listboxId + '">' +
          control.options.map((value) => (
            '<div class="bn-select-option" role="option" aria-selected="' + selected(value, state.orderbookPrecision) +
            '" data-precision-value="' + value + '"><span>' + value + '</span></div>'
          )).join('') + '</div></div></div>';
        control.bubble = bubble;
        document.body.append(bubble);
        control.select.classList.add('active');
        record('precision-overlay-opened', { symbol: control.symbol, listboxId: control.listboxId });
        bubble.querySelectorAll('[data-precision-value]').forEach((option) => {
          option.addEventListener('click', () => {
            state.orderbookPrecision = option.dataset.precisionValue;
            control.root.querySelector('.tick-content').textContent = state.orderbookPrecision;
            record('precision-selected', {
              value: state.orderbookPrecision,
              symbol: control.symbol,
              listboxId: control.listboxId,
            });
            closePrecisionOverlay(control);
          });
        });
      }

      function replacePrecisionControl({ scope, symbol, value, options }) {
        if (!['select', 'root'].includes(scope)) throw new Error('Unsupported precision replacement scope');
        if (!options.includes(value)) throw new Error('Replacement precision must be a native option');
        const previousControl = precisionControl;
        if (previousControl.bubble) closePrecisionOverlay(previousControl);
        scenario.host.precisionOptions = [...options];
        state.orderbookPrecision = value;
        const root = scope === 'root' ? previousControl.root.cloneNode(true) : previousControl.root;
        if (scope === 'select') {
          previousControl.select.replaceWith(previousControl.select.cloneNode(true));
        } else {
          previousControl.root.replaceWith(root);
        }
        root.querySelector('.tick-content').textContent = value;
        // A contract shown for the first time has its own displayed precision saved, like the initial one.
        if (scenario.host.savedLadderOptions && !shownSymbols.has(symbol)) {
          for (const mode of ['OPEN', 'CLOSE']) localStorage.setItem('jh_binance_orderbook_precision:' + symbol + ':' + mode, value);
        }
        shownSymbols.add(symbol);
        if (scenario.currentSymbol !== symbol) {
          scenario.currentSymbol = symbol;
          history.pushState({}, '', '/zh-CN/futures/' + symbol);
        }
        precisionControl = bindPrecisionControl(root);
        record('precision-control-replaced', { scope, symbol, listboxId: precisionControl.listboxId });
        return { previousListboxId: previousControl.listboxId, listboxId: precisionControl.listboxId };
      }

      // Seeded once per tab, so a reload keeps what the userscript stored or removed since.
      if (scenario.host.savedLadderOptions && !sessionStorage.getItem('fixture:ladder-options-seeded')) {
        sessionStorage.setItem('fixture:ladder-options-seeded', '1');
        for (const symbol of new Set([scenario.currentSymbol, 'HYPEUSDT', 'BTCUSDT'])) {
          for (const mode of ['open', 'close']) {
            localStorage.setItem('jh_binance_orderbook_precision:' + symbol + ':' + mode.toUpperCase(), scenario.ui.orderbookPrecision);
            for (const precision of scenario.host.precisionOptions) {
              localStorage.setItem('jh_binance_ladder_' + mode + '_taker:' + symbol + ':' + precision, '0');
              localStorage.setItem('jh_binance_ladder_' + mode + '_step:' + symbol + ':' + precision, '5');
            }
          }
        }
      }

      localStorage.setItem('jh_binance_orderbook_precision_samples_v3:' + scenario.currentSymbol, '["81.0","81.01","81.02","81.03","81.04","81.05"]');

      function renderOrdersRows() {
        const allOrders = visibleOrders();
        const orders = loadedOrderCount === null ? allOrders : allOrders.slice(0, loadedOrderCount);
        if (!orders.length) return '<div data-empty-orders>暂无当前委托。</div>';
        return orders.map((item) => item.kind === 'conditional' ? renderConditionalRow(item) : '<div class="open-order-row" data-order-id="' + item.id + '">' +
          '<span>2026-09-12 10:27:51</span>' +
          '<span>' + item.symbol + ' 永续</span> <span>限价</span> <span>' + item.side + '</span> ' +
          '<span>' + item.price + '</span> <span>' + item.quantity + '</span> ' +
          '<span>0</span> <span>只做Maker</span> <span>--</span> <span>--</span> <span>--</span>' +
          '<span><svg aria-label="撤销挂单" width="16" height="16" viewBox="0 0 16 16"><path d="M4 4L12 12M4 12L12 4" stroke="currentColor"/></svg></span>' +
          '</div>').join('');
      }

      /**
       * Binance's Conditional row as seen on RESOLVUSDT (2026-12-20): 13 cells, the quantity cell reads
       * 全部平仓 for a closePosition order, and the actions cell holds 修改订单 and 撤销挂单.
       */
      function renderConditionalRow(item) {
        const quantityText = item.quantityText ?? (item.closePosition ? '全部平仓' : item.quantity + ' ' + item.symbol.replace(/USDT$/, ''));
        const icon = (label) => '<span><svg aria-label="' + label + '" width="16" height="16" viewBox="0 0 16 16"><path d="M4 4L12 12M4 12L12 4" stroke="currentColor"/></svg></span>';
        return '<div class="open-order-row" data-order-id="' + item.id + '" data-conditional-row>' +
          '<span>2026-09-12 10:27:51</span>' +
          '<span>' + item.symbol + ' 永续</span> <span>市价止损</span> <span>' + item.side + '</span> ' +
          '<span>市价</span> <span>' + quantityText + '</span> ' +
          '<span>--</span> <span>是</span> <span>否</span> <span>最新价格 &gt;= ' + item.price + '</span> <span>--</span> <span>--</span>' +
          '<span>' + icon('修改订单') + icon('撤销挂单') + '</span>' +
          '</div>';
      }

      function renderAccountWidget() {
        const positionCount = state.positions.length;
        const orderCount = state.orders.length;
        const basicCount = state.orders.filter((order) => order.kind === 'basic').length;
        const conditionalCount = state.orders.filter((order) => order.kind === 'conditional').length;
        const flexLayout = scenario.host.accountLayout === 'flex';
        const subTabs =
          (flexLayout ? '<div role="tab" data-open-orders-sub-tab="all" aria-selected="' + selected(state.openOrdersSubTab, 'all') + '">全部(' + orderCount + ')</div>' : '') +
          '<div role="tab" data-open-orders-sub-tab="basic" aria-selected="' + selected(state.openOrdersSubTab, 'basic') + '">基础单(' + basicCount + ')</div>' +
          '<div role="tab" data-open-orders-sub-tab="conditional" aria-selected="' + selected(state.openOrdersSubTab, 'conditional') + '">条件委托(' + conditionalCount + ')</div>';
        const filterCheckbox = '<div role="checkbox" name="hideOtherSymbol" data-open-orders-filter aria-checked="' + state.hideOtherSymbols + '">隐藏其他合约</div>';
        const ordersBody =
            '<div class="orders-content"' + (scenario.host.orderRowsPageSize === null ? ' style="overflow-y:auto"' : ' style="height:96px;overflow-y:auto"') + '>' +
              (scenario.host.orderRowsMountDelayMs === 0 ? renderOrdersRows()
                : scenario.host.loadingRendersEmptyState ? '<div data-orders-loading>暂无当前委托。</div>'
                  : '<div data-orders-loading>Loading orders</div>') + '</div>' +
            (visibleOrders().length && (scenario.host.orderRowsMountDelayMs === 0 || !scenario.host.loadingRendersEmptyState)
              ? '<button class="bn-button bn-button__text bn-button__text__yellow data-size-tiny" data-cancel-all>全撤</button>' : '');
        const accountTabs = [['positions', '仓位(' + positionCount + ')'], ['openOrders', '当前委托(' + orderCount + ')'], ['history', '历史委托']];
        if (!flexLayout) {
          accountWidget.innerHTML =
            '<div id="account-tabs">' +
              accountTabs.map(([key, label]) => '<div role="tab" data-account-tab="' + key + '" aria-selected="' + selected(state.accountTab, key) + '">' + label + '</div>').join('') +
            '</div>' +
            '<div id="OPEN_ORDERS" style="display:' + (state.accountTab === 'openOrders' ? 'block' : 'none') + '">' +
              '<div class="sub-tabs">' + subTabs + '</div>' + filterCheckbox + ordersBody +
            '</div>';
        } else {
          // Binance's FlexLayout page (2026-12-13): outer tab buttons wrap bn-tabs, the selected tab's
          // filter checkbox sits in the tab bar toolbar, each tab's content is a focusable linked tabpanel
          // (so a row icon's nearest [tabindex] ancestor is the panel), and aria-hidden stamps repeat every
          // tab off screen.
          const tabButton = ([key, label]) => '<div id="flexlayout-tabbutton-#' + key + '" class="flexlayout__tab_button" role="tab" data-account-tab="' + key + '" aria-selected="' + selected(state.accountTab, key) + '" aria-controls="flexlayout-tab-#' + key + '">' +
            '<div class="flexlayout__tab_button_content"><div class="bn-tab" role="tab" aria-selected="' + selected(state.accountTab, key) + '">' + label + '</div></div></div>';
          const panel = (key, body) => '<div id="flexlayout-tab-#' + key + '" class="flexlayout__tab" role="tabpanel" tabindex="0" aria-labelledby="flexlayout-tabbutton-#' + key + '" style="display:' + (state.accountTab === key ? 'block' : 'none') + '">' + body + '</div>';
          accountWidget.innerHTML =
            '<div class="flexlayout__tabset_tabbar_outer">' +
              '<div class="flexlayout__tabset_tabbar_inner_tab_container" role="tablist">' + accountTabs.map(tabButton).join('') + '</div>' +
              '<div class="flexlayout__tab_toolbar">' + (state.accountTab === 'openOrders' ? filterCheckbox
                : '<div role="checkbox" name="hideOtherSymbol" aria-checked="false">隐藏其他合约</div>') + '</div>' +
            '</div>' +
            panel('positions', '<div>仓位</div>') +
            panel('openOrders', '<div role="tablist">' + subTabs + '</div>' + ordersBody) +
            panel('history', '<div>历史委托</div>') +
            '<div class="flexlayout__layout_tab_stamps" aria-hidden="true" style="position:absolute;top:-9830px">' +
              accountTabs.map(([, label]) => '<div class="bn-tab" role="tab" aria-selected="false">' + label + '</div>').join('') +
            '</div>';
        }

        accountWidget.querySelectorAll('[data-account-tab]').forEach((tab) => {
          tab.addEventListener('click', () => scheduleCommit(() => {
            state.accountTab = tab.dataset.accountTab;
            loadedOrderCount = scenario.host.orderRowsPageSize;
            record('account-tab', { value: state.accountTab });
            renderAccountWidget();
          }));
        });
        accountWidget.querySelectorAll('[data-open-orders-sub-tab]').forEach((tab) => {
          tab.addEventListener('click', () => scheduleCommit(() => {
            state.openOrdersSubTab = tab.dataset.openOrdersSubTab;
            loadedOrderCount = scenario.host.orderRowsPageSize;
            record('open-orders-sub-tab', { value: state.openOrdersSubTab });
            renderAccountWidget();
          }));
        });
        accountWidget.querySelector('[name="hideOtherSymbol"][data-open-orders-filter]')?.addEventListener('click', () => scheduleCommit(() => {
          state.hideOtherSymbols = !state.hideOtherSymbols;
          loadedOrderCount = scenario.host.orderRowsPageSize;
          record('hide-other-symbols', { value: state.hideOtherSymbols });
          renderAccountWidget();
        }));
        accountWidget.querySelector('[data-cancel-all]')?.addEventListener('click', openCancelDialog);
        const content = accountWidget.querySelector('.orders-content');
        if (scenario.host.orderRowsMountDelayMs > 0) {
          commitOrderWindow(content);
          setTimeout(() => {
            if (!content.isConnected) return;
            content.innerHTML = renderOrdersRows();
            bindRowCancellation(content);
            if (visibleOrders().length && !accountWidget.querySelector('[data-cancel-all]')) {
              const button = document.createElement('button');
              button.className = 'bn-button bn-button__text bn-button__text__yellow data-size-tiny';
              button.type = 'button';
              button.setAttribute('data-cancel-all', '');
              button.textContent = '全撤';
              button.addEventListener('click', openCancelDialog);
              content.after(button);
            }
            record('order-rows-mounted', { ids: Array.from(content.querySelectorAll('[data-order-id]'), row => row.dataset.orderId) });
          }, scenario.host.orderRowsMountDelayMs);
        } else bindRowCancellation(content);
        if (scenario.host.orderRowsPageSize !== null) {
          content.addEventListener('scroll', () => {
            if (content.scrollTop + content.clientHeight < content.scrollHeight - 2) return;
            if (loadedOrderCount >= visibleOrders().length) return;
            loadedOrderCount += scenario.host.orderRowsPageSize;
            content.innerHTML = renderOrdersRows();
            bindRowCancellation(content);
            record('order-rows-page-loaded', { ids: Array.from(content.querySelectorAll('[data-order-id]'), row => row.dataset.orderId) });
          });
        }
      }

      /** The fixture renders DOM directly; this component is its stable React element-type identity. */
      function NativeOrderRow() { return null; }

      /** Event caches stay on the mounted hosts while React commits child-only updates to the current Fiber tree. */
      function commitOrderWindow(content) {
        const data = visibleOrders();
        const renderItem = item => ({ type: NativeOrderRow, key: String(item.id), props: { ...item } });
        const emptyState = { type: 'div', key: null, props: {} };
        const loading = Boolean(content.querySelector('[data-orders-loading]'));
        const list = { props: { data, renderItem, loading, emptyState, conRef: { current: content } } };
        const window = loadedOrderCount === null ? data : data.slice(0, loadedOrderCount);
        const elements = window.map(renderItem);
        const parentProps = { children: [null, null, { props: { children: list } }] };
        const contentProps = { children: [null, loading ? null : data.length
          ? { props: { children: [null, elements, null] } } : emptyState] };
        const previous = content.__reactFiber$fixture;
        const makeFiber = (tag, stateNode, memoizedProps) => ({
          tag, stateNode, memoizedProps, elementType: null, key: null,
          flags: 0, child: null, sibling: null, return: null, alternate: null,
        });
        let root;
        if (previous) {
          const oldRoot = previous.return.return.return.stateNode.current;
          root = oldRoot.alternate;
          if (!root.child) {
            const parent = makeFiber(5, content.parentElement, null);
            const owner = makeFiber(0, null, null);
            const host = makeFiber(5, content, null);
            const next = [root, parent, owner, host];
            const old = [oldRoot, oldRoot.child, oldRoot.child.child, oldRoot.child.child.child];
            next.forEach((fiber, index) => {
              fiber.alternate = old[index];
              old[index].alternate = fiber;
              if (index) {
                fiber.return = next[index - 1];
                next[index - 1].child = fiber;
              }
            });
          }
        } else {
          root = makeFiber(3, { current: null }, null);
          // React creates the HostRoot at createRoot and commits its first render on the
          // alternate, so a mounted root always has a childless previous branch.
          const createdRoot = makeFiber(3, root.stateNode, null);
          root.alternate = createdRoot;
          createdRoot.alternate = root;
          const parent = makeFiber(5, content.parentElement, null);
          const owner = makeFiber(0, null, null);
          const host = makeFiber(5, content, null);
          root.child = parent;
          parent.return = root;
          parent.child = owner;
          owner.return = parent;
          owner.child = host;
          host.return = owner;
          content.parentElement.__reactFiber$fixture = parent;
          content.__reactFiber$fixture = host;
          content.parentElement.__reactProps$fixture = parentProps;
          content.__reactProps$fixture = contentProps;
        }
        const host = root.child.child.child;
        root.child.memoizedProps = parentProps;
        root.child.child.memoizedProps = list.props;
        host.memoizedProps = contentProps;
        host.child = null;
        if (!loading && !data.length) {
          const empty = makeFiber(5, content.querySelector('[data-empty-orders]'), emptyState.props);
          empty.elementType = emptyState.type;
          empty.key = emptyState.key;
          empty.return = host;
          host.child = empty;
        }
        let previousRow = null;
        content.querySelectorAll('.open-order-row').forEach((row, index) => {
          const order = window[index];
          const element = makeFiber(0, null, elements[index].props);
          element.elementType = elements[index].type;
          element.key = elements[index].key;
          const { symbol, orderId, clientOrderId } = order;
          const identity = makeFiber(0, null, { symbol, orderId, clientOrderId,
            origQty: order.quantity, executedQty: order.executedQty ?? 0 });
          const rowHost = makeFiber(5, row, null);
          element.return = host;
          element.child = identity;
          identity.return = element;
          identity.child = rowHost;
          rowHost.return = identity;
          row.__reactFiber$fixture = rowHost;
          if (previousRow) previousRow.sibling = element;
          else host.child = element;
          previousRow = element;
        });
        root.stateNode.current = root;
      }

      function bindRowCancellation(content) {
        commitOrderWindow(content);
        content.querySelectorAll('.open-order-row').forEach((row) => {
          row.querySelector('svg[aria-label="撤销挂单"]').addEventListener('click', () => {
            const orderId = row.dataset.orderId;
            if (row.hasAttribute('data-conditional-row')) {
              // 'unchanged' models a click that sends nothing; Conditional rows never opened a dialog live.
              const conditionalMode = scenario.host.rowCancelModesById[orderId] ?? 'clear';
              if (conditionalMode === 'dialog') throw new Error('Conditional rows have no observed cancellation dialog');
              if (conditionalMode === 'clear') requestConditionalRowCancellation(orderId);
              else record('conditional-row-cancel-requested', { orderId, sent: false });
              return;
            }
            record('row-cancel-requested', { orderId });
            const mode = scenario.host.rowCancelModesById[orderId] ?? scenario.host.rowCancelMode;
            if (mode === 'unchanged') return;
            if (mode === 'dialog') openRowCancelDialog(orderId);
            else requestRowCancellation(orderId);
          });
        });
      }

      function requestRowCancellation(id) {
        const order = state.orders.find(item => item.id === id);
        if (!('orderId' in order)) {
          clearNativeOrder(id);
          return;
        }
        const { symbol, orderId, clientOrderId } = order;
        fetch('/bapi/futures/v1/private/future/order/cancel-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ symbol, orderId, clientOrderId }),
        }).then(async response => {
          const payload = await response.json();
          record('row-cancel-response', { orderId: id, httpStatus: response.status, payload });
          if (response.status === 200 && payload.success === true && payload.code === '000000'
            && payload.data?.status === 'CANCELED' && payload.data.orderId === orderId
            && payload.data.clientOrderId === clientOrderId && (payload.data.symbol === undefined || payload.data.symbol === symbol)
            && state.orders.some(item => item.id === id)) {
            if (scenario.host.openableQuantityUpdatesOnReceipt) releaseOpenableQuantity();
            clearNativeOrder(id);
          }
        });
      }

      /** Binance's row control posts the list's own row model, which starts as observed on 2026-12-20. */
      function requestConditionalRowCancellation(id) {
        const order = state.orders.find(item => item.id === id);
        record('conditional-row-cancel-requested', { orderId: id });
        fetch('/bapi/futures/v1/private/future/order/cancel-algoOrder', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            algoId: order.algoId, clientAlgoId: 'web_algo_coin_' + order.algoId, algoType: 'CONDITIONAL',
            orderType: 'STOP_MARKET', symbol: order.symbol, side: 'BUY', positionSide: 'SHORT',
            quantity: order.closePosition ? '0' : order.quantity, algoStatus: 'NEW', triggerPrice: order.price,
          }),
        }).then(async response => {
          const payload = await response.json();
          record('conditional-row-cancel-response', { orderId: id, httpStatus: response.status, payload });
          if (response.status === 200 && payload.success === true && payload.data?.algoId === order.algoId) clearNativeOrder(id);
        }, error => {
          record('conditional-row-cancel-failed', { orderId: id, message: error.message });
        });
      }

      /** Binance recalculates the openable quantity from the account, independently of the order list. */
      function releaseOpenableQuantity() {
        if (scenario.host.openableQuantityAfterRowCancel !== null) {
          const quantities = scenario.host.openableQuantityAfterRowCancel;
          const quantity = Array.isArray(quantities) ? quantities.shift() : quantities;
          if (quantity === undefined) throw new Error('Unexpected row cancellation: no openable quantity is declared for it');
          const showQuantity = () => {
            state.openableQuantity = quantity;
            record('openable-quantity-updated', { quantity });
            if (state.tradeMode === 'OPEN') {
              document.querySelectorAll('.order-entry [data-testid^="max-"]').forEach(element => {
                element.textContent = '可开 ' + state.openableQuantity + ' HYPE';
              });
            }
          };
          if (scenario.host.openableQuantityUpdateDelayMs > 0) setTimeout(showQuantity, scenario.host.openableQuantityUpdateDelayMs);
          else showQuantity();
        }
      }

      /** A row action removes only its captured native ID, even for an unsafe caller. */
      function clearNativeOrder(orderId) {
        setTimeout(() => {
          const removed = state.orders.filter(order => order.id === orderId);
          if (removed.length !== 1) throw new Error('Row cancellation requires one existing native order');
          state.orders = state.orders.filter(order => order.id !== orderId);
          if (!scenario.host.openableQuantityUpdatesOnReceipt) releaseOpenableQuantity();
          scheduleChartOrderRemovals(removed);
          record('row-cancel-cleared', { orderId });
          renderAccountWidget();
        }, scenario.host.rowCancelDelayMs);
      }

      function openRowCancelDialog(orderId) {
        if (state.dialogOpen) throw new Error('Fixture opened a duplicate row cancellation dialog');
        state.dialogOpen = true;
        record('row-dialog-opened', { orderId });
        const root = document.createElement('div');
        root.className = 'bn-modal-root';
        root.innerHTML = '<div role="dialog"><div class="bn-modal-title">取消此委托？</div>' +
          '<button type="button" data-row-dialog-action="cancel">取消</button>' +
          '<button type="button" class="bn-button bn-button__primary" data-row-dialog-action="confirm">确认</button></div>';
        root.querySelector('[data-row-dialog-action="cancel"]').addEventListener('click', () => closeDialog('row-cancel'));
        root.querySelector('[data-row-dialog-action="confirm"]').addEventListener('click', () => {
          closeDialog('row-confirm');
          requestRowCancellation(orderId);
        });
        document.body.append(root);
      }

      function closeDialog(action) {
        document.removeEventListener('keydown', handleDialogKeydown);
        document.querySelector('.bn-modal-root')?.remove();
        state.dialogOpen = false;
        record('dialog-closed', { action });
      }

      function handleDialogKeydown(event) {
        if (event.key === 'Escape' && state.dialogOpen) closeDialog('escape');
      }

      function attachDialogHandlers(root, scope) {
        root.addEventListener('click', (event) => {
          if (event.target === root) closeDialog('backdrop');
        });
        root.querySelector('[data-dialog-action="cancel"]').addEventListener('click', () => closeDialog('cancel'));
        root.querySelector('[data-dialog-action="confirm"]').addEventListener('click', () => {
          record('cancel-requested', { ...scope });
          setTimeout(() => {
            if (scenario.host.clearMode === 'capturedScope') {
              const removedOrders = state.orders.filter((item) => scope.orderIds.includes(item.id));
              state.orders = state.orders.filter((item) => !scope.orderIds.includes(item.id));
              scheduleChartOrderRemovals(removedOrders);
              record('cancel-cleared', { ...scope, orderIds: removedOrders.map((item) => item.id) });
            }
            closeDialog('confirm');
            renderAccountWidget();
          }, scenario.host.clearDelayMs);
        });
      }

      function openCancelDialog() {
        if (state.dialogOpen) throw new Error('Fixture opened a duplicate cancel dialog');
        if (scenario.host.dialogMode === 'missing') {
          record('dialog-missing');
          return;
        }
        /** The host honors the initiating UI scope, including an unsafe unfiltered request. */
        const scope = Object.freeze({
          symbol: scenario.currentSymbol,
          accountTab: state.accountTab,
          openOrdersSubTab: state.openOrdersSubTab,
          hideOtherSymbols: state.hideOtherSymbols,
          orderIds: Object.freeze(visibleOrders().map((item) => item.id)),
        });
        state.dialogOpen = true;
        record('dialog-opened', { scope });
        const root = document.createElement('div');
        root.className = 'bn-modal-root';
        const primaryClass = scenario.host.dialogMode === 'missingPrimary'
          ? ''
          : ' class="bn-button bn-button__primary"';
        const extraAction = scenario.host.dialogMode === 'extraAction'
          ? '<button type="button" data-dialog-action="extra">稍后</button>'
          : '';
        const question = scenario.host.cancelQuestion === 'counted'
          ? '您确定要取消 ' + scope.symbol + ' 的全部 ' + scope.orderIds.length + ' 个未成交基础订单吗？'
          : '确定取消全部订单？';
        // Binance inserts the dialog hidden and reveals it through CSS alone, without a DOM mutation.
        if (scenario.host.dialogRevealDelayMs > 0) {
          root.animate([{ visibility: 'hidden' }, { visibility: 'hidden' }], { duration: scenario.host.dialogRevealDelayMs });
        }
        root.innerHTML = '<div role="dialog"><div class="bn-modal-title">' + question + '</div>' +
          '<button type="button" data-dialog-action="cancel">取消</button>' +
          '<button type="button"' + primaryClass + ' data-dialog-action="confirm"><span>确认</span></button>' +
          extraAction + '</div>';
        if (scenario.host.confirmEnableDelayMs > 0) {
          const confirm = root.querySelector('[data-dialog-action="confirm"]');
          confirm.setAttribute('aria-disabled', 'true');
          setTimeout(() => confirm.removeAttribute('aria-disabled'), scenario.host.confirmEnableDelayMs);
        }
        document.body.append(root);
        document.addEventListener('keydown', handleDialogKeydown);
        attachDialogHandlers(root, scope);
        if (scenario.host.dialogReplacementDelayMs !== null) {
          setTimeout(() => {
            if (!state.dialogOpen || !root.isConnected) return;
            const replacement = root.cloneNode(true);
            root.replaceWith(replacement);
            attachDialogHandlers(replacement, scope);
            record('dialog-replaced');
          }, scenario.host.dialogReplacementDelayMs);
        }
      }

      const chartOrdersPopover = document.querySelector('#chart-orders-menu');
      const chartOrdersTrigger = document.querySelector('[data-testid="chart-orders-trigger"]');
      const chartRoot = document.querySelector('.chart-widget-root');
      const chartEventListeners = new Map();
      const chartOrderDrawings = new Map((state.showOrders ? currentOrders() : []).map(order => [
        'order-' + order.id,
        { toolname: 'LineToolOrder', symbol: order.symbol },
      ]));
      function readChartSnapshot() {
        return { checked: state.showOrders, drawingIds: [...chartOrderDrawings.keys()] };
      }
      const tradingViewApi = {
        saveChart(callback, options) {
          if (typeof callback !== 'function') throw new TypeError('Native chart save requires a callback');
          const snapshot = options?.includeDrawings === false
            ? { checked: state.showOrders, drawingIds: [] }
            : readChartSnapshot();
          record('chart-serialized', { snapshot: JSON.parse(JSON.stringify(snapshot)) });
          return callback(snapshot);
        },
        subscribe(eventName, listener) {
          const listeners = chartEventListeners.get(eventName) || new Set();
          listeners.add(listener);
          chartEventListeners.set(eventName, listeners);
        },
        unsubscribe(eventName, listener) {
          const listeners = chartEventListeners.get(eventName);
          if (!listeners?.delete(listener)) {
            throw new Error('Fixture could not unsubscribe the TradingView listener');
          }
          if (!listeners.size) chartEventListeners.delete(eventName);
        },
        emit(eventName, ...args) {
          for (const listener of chartEventListeners.get(eventName) || []) listener(...args);
        },
      };
      if (scenario.host.orderDrawingEvents) {
        tradingViewApi.activeChart = () => ({
          getShapeById(drawingId) {
            const drawing = chartOrderDrawings.get(drawingId);
            if (!drawing) throw new Error('No native chart order drawing exists for ' + drawingId);
            return { lineDataSource: () => drawing };
          },
        });
      }

      let chartSaveRequestSequence = 0;
      function requestChartSave(details) {
        const requestId = ++chartSaveRequestSequence;
        record('chart-save-requested', { ...details, requestId, snapshot: readChartSnapshot() });
        tradingViewApi.saveChart(snapshot => record('chart-saved', { requestId, snapshot }));
      }

      /** Native broker events request a complete chart serialization 100 ms later. */
      function publishNativeOrderDrawingEvent(drawingId, eventType) {
        record('chart-drawing-event', { drawingId, eventType, toolname: 'LineToolOrder' });
        tradingViewApi.emit('drawing_event', drawingId, eventType);
        setTimeout(() => {
          requestChartSave({ drawingId, eventType });
        }, 100);
      }

      function publishSubmittedChartOrder(submitSequence, submitSymbol) {
        if (!scenario.host.orderDrawingEvents || !state.showOrders || submitSymbol !== scenario.currentSymbol) return;
        const drawingId = 'order-submitted-' + submitSequence;
        if (chartOrderDrawings.has(drawingId)) throw new Error('A native submitted drawing cannot be created twice');
        chartOrderDrawings.set(drawingId, { toolname: 'LineToolOrder', symbol: submitSymbol });
        publishNativeOrderDrawingEvent(drawingId, 'create');
      }

      function scheduleChartOrderRemovals(orders) {
        if (!state.showOrders) return;
        orders.forEach((order, index) => {
          setTimeout(() => {
            const drawingId = 'order-' + order.id;
            // Off-chart order cancellations have no visible drawing to remove.
            if (!chartOrderDrawings.delete(drawingId)) return;
            if (scenario.host.orderDrawingEvents) {
              publishNativeOrderDrawingEvent(drawingId, 'remove');
              return;
            }
            tradingViewApi.emit('drawing_event', 'order-' + order.id, 'remove');
            requestChartSave({ checked: true, index, orderId: order.id });
          }, scenario.host.mutationDelayMs + (index * 2));
        });
      }

      function renderChartOrdersPopover() {
        chartOrdersPopover.innerHTML =
          '<div role="checkbox" aria-checked="true">仓位</div>' +
          '<div role="checkbox" data-chart-orders-checkbox aria-checked="' + state.showOrders + '">当前委托</div>' +
          '<div role="checkbox" aria-checked="true">止盈止损</div>';
        chartOrdersPopover.querySelector('[data-chart-orders-checkbox]').addEventListener('click', () => {
          const nextChecked = !state.showOrders;
          const drawings = currentOrders().map((order) => ({ ...order }));
          state.showOrders = nextChecked;
          renderChartOrdersPopover();
          record('chart-orders-checked', { value: nextChecked, drawings: drawings.length });
          drawings.forEach((order, index) => {
            setTimeout(() => {
              const drawingId = 'order-' + order.id;
              if (nextChecked) chartOrderDrawings.set(drawingId, { toolname: 'LineToolOrder', symbol: order.symbol });
              else chartOrderDrawings.delete(drawingId);
              tradingViewApi.emit(
                'drawing_event',
                'order-' + order.id,
                nextChecked ? 'properties_changed' : 'remove',
              );
              requestChartSave({ checked: nextChecked, index, orderId: order.id });
            }, scenario.host.mutationDelayMs + (index * 2));
          });
        });
      }

      function openChartOrdersPopover() {
        chartOrdersPopover.classList.add('active');
        record('chart-orders-popover-opened');
      }

      function closeChartOrdersPopover() {
        if (!chartOrdersPopover.classList.contains('active')) return;
        record('chart-orders-popover-close-requested');
        if (scenario.host.chartOrdersPopoverCloseMode === 'stuck') return;
        chartOrdersPopover.classList.remove('active');
        record('chart-orders-popover-closed');
      }

      chartOrdersTrigger.addEventListener('mouseenter', openChartOrdersPopover);
      chartRoot.addEventListener('mouseenter', (event) => {
        if (event.target === chartRoot) closeChartOrdersPopover();
      });
      document.querySelector('.chart-widget-root iframe').contentWindow.tradingViewApi = tradingViewApi;
      renderChartOrdersPopover();

      window.__BINANCE_FIXTURE__ = {
        replacePrecisionControl,
        /** Native account publications update counters without replacing their observer root. */
        setPositions(positions) {
          if (!Array.isArray(positions)) throw new Error('Native positions must be an array');
          state.positions = positions.map(position => ({ ...position }));
          setAccountTabText('positions', '仓位(' + state.positions.length + ')');
          if (state.tradeMode === 'CLOSE') {
            document.querySelector('[data-testid="max-sell-amount"]').textContent = '可平 ' + currentPositionQuantity('LONG') + ' HYPE';
            document.querySelector('[data-testid="max-buy-amount"]').textContent = '可平 ' + currentPositionQuantity('SHORT') + ' HYPE';
          }
          record('native-positions-updated', { count: state.positions.length });
        },
        setOrders(orders) {
          if (!Array.isArray(orders) || orders.some(order => !['basic', 'conditional'].includes(order.kind))) {
            throw new Error('Native orders must be an array with explicit order kinds');
          }
          state.orders = orders.map(order => ({ ...order }));
          loadedOrderCount = scenario.host.orderRowsPageSize;
          setAccountTabText('openOrders', '当前委托(' + state.orders.length + ')');
          const allSubTab = accountWidget.querySelector('[data-open-orders-sub-tab="all"]');
          if (allSubTab) allSubTab.textContent = '全部(' + state.orders.length + ')';
          accountWidget.querySelector('[data-open-orders-sub-tab="basic"]').textContent =
            '基础单(' + state.orders.filter(order => order.kind === 'basic').length + ')';
          accountWidget.querySelector('[data-open-orders-sub-tab="conditional"]').textContent =
            '条件委托(' + state.orders.filter(order => order.kind === 'conditional').length + ')';
          const content = accountWidget.querySelector('.orders-content');
          content.innerHTML = renderOrdersRows();
          bindRowCancellation(content);
          const cancelAll = accountWidget.querySelector('[data-cancel-all]');
          if (!visibleOrders().length && cancelAll) cancelAll.remove();
          if (visibleOrders().length && !cancelAll) {
            const button = document.createElement('button');
            button.className = 'bn-button bn-button__text bn-button__text__yellow data-size-tiny';
            button.type = 'button';
            button.setAttribute('data-cancel-all', '');
            button.textContent = '全撤';
            button.addEventListener('click', openCancelDialog);
            content.after(button);
          }
          record('native-orders-updated', { count: state.orders.length });
        },
        /** Binance re-renders the header signed in, as after a late auth answer. */
        signIn() {
          if (!state.signedOut) throw new Error('The fixture page is already signed in');
          state.signedOut = false;
          signInPrompt.replaceWith(tradeModeRow);
          renderOrderTypeTabs();
          renderTradeMode();
          record('signed-in', {});
        },
        switchSymbol(symbol) {
          if (typeof symbol !== 'string' || !symbol) throw new Error('A symbol is required');
          scenario.currentSymbol = symbol;
          loadedOrderCount = scenario.host.orderRowsPageSize;
          history.pushState({}, '', '/zh-CN/futures/' + symbol);
          renderTradeMode();
          renderAccountWidget();
          record('symbol-changed', { symbol });
        },
        snapshot: () => JSON.parse(JSON.stringify({
          currentSymbol: scenario.currentSymbol,
          positions: state.positions,
          orders: state.orders,
          accountTab: state.accountTab,
          openOrdersSubTab: state.openOrdersSubTab,
          hideOtherSymbols: state.hideOtherSymbols,
          showOrders: state.showOrders,
          tradeMode: state.tradeMode,
          orderbookPrecision: state.orderbookPrecision,
          leverage: state.leverage,
          openableQuantity: state.openableQuantity,
          orderType: state.orderType,
          dialogOpen: state.dialogOpen,
          events: state.events,
        })),
      };
      document.querySelector('.tick-content').textContent = state.orderbookPrecision;
      document.querySelector('.quick-controls button:nth-child(2)').textContent = state.leverage + 'x';
      precisionControl = bindPrecisionControl(document.querySelector('#futuresOrderbook .orderbook-tickSize'));
      // A signed-out render (live 2026-12-19/20) has sign-in links where the mode and order-type rows are.
      const tradeModeRow = document.querySelector('.trade-mode-row');
      const signInPrompt = document.createElement('div');
      signInPrompt.className = 'sign-in-prompt';
      signInPrompt.innerHTML = '<a href="/zh-CN/login">登录</a> 或 <a href="/zh-CN/register">注册</a>';
      if (state.signedOut) tradeModeRow.replaceWith(signInPrompt);
      renderOrderTypeTabs();
      renderTradeMode();
      renderAccountWidget();
      const sendBootstrap = () => window.fetch('/bapi/fixture-bootstrap', {
        headers: { csrftoken: ${JSON.stringify(FIXTURE_CSRF_TOKEN)}, lang: 'zh-CN' },
      });
      window.__BINANCE_FIXTURE__.sendBootstrap = sendBootstrap;
      if (!scenario.host.holdBootstrap) sendBootstrap();
    })();
  </script>
</body>
</html>`;
}
