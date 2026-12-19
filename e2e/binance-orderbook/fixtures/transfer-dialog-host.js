/**
 * Models Binance's transfer dialog (common-widget 1.6.86, read and observed live on 2026-12-17).
 * Self-contained so it can run both in jsdom and through `page.evaluate`.
 *
 * Modeled behavior: the available balance starts at `0` and is min(free, deposit limit), recomputed
 * after each wallet read and source change with only the latest computation applied; every
 * computation asks for the limit again once the Futures wallet lists USDT; a failed limit counts as
 * zero; switching the source keeps the typed amount; a transfer clears the amount whatever its result
 * and refreshes the wallets 1.5 s later. The confirm button is inactive until an amount is committed
 * and ignores clicks while a transfer runs. After a success the host page closes the dialog (reported
 * by the user on 2026-12-17); `afterTransfer: 'stay'` keeps it open. `confirm: 'restricted'` models an
 * account restriction: Binance shows a field error and keeps the button inactive.
 * The convert icon swaps both accounts. A transfer out of Futures shows the available balance behind a plain
 * label without the tooltip label of the other direction (observed live on 2026-12-17).
 * The dialog first renders inline; about 10 ms later Binance
 * removes it and mounts another one under `<body>`. Each computes on its own, and one wallet request
 * serves both. On the first opening after a page load the coin field stays empty until the asset list
 * arrives (about 1.4 s, observed live on 2026-12-17); `coins: 'pending'` models it until `loadCoins()`.
 * Until the page has applied its first wallet response, every source option is disabled and labeled as
 * not activated; that happened 4-6 ms after the response (observed live on 2026-12-17).
 * `sources: 'inactive'` models options that never become selectable.
 */
export function installTransferDialogHost(view, { csrftoken, labels = 'zh', to = 'FUTURE', structure = 'current', coins = 'loaded', sources = 'activated', afterTransfer = 'stay', confirm: confirmMode = 'current' }) {
  // Injected as a string into the page, so the session's token comes in from Node.
  if (typeof csrftoken !== 'string') throw new Error('The transfer dialog host requires the session csrftoken');
  const { document } = view;
  const NAMES = {
    zh: { SAVING: '理财账户', MAIN: '现货', CARD: '资金账户', TOPTION: '期权账户', FUTURE: 'U本位合约账户' },
    en: { SAVING: 'Earn', MAIN: 'Spot', CARD: 'Funding', TOPTION: 'Options', FUTURE: 'USDⓈ-M Futures' },
  }[labels];
  const WALLETS = '/bapi/asset/v2/private/asset-service/wallet/balance?quoteAsset=USDT&needBalanceDetail=true&needEuFuture=true&includeOption=true';
  const LIMIT = '/bapi/futures/v1/private/future/user-data/get-asset-residual-deposit';
  const TRANSFER = '/bapi/asset/v1/private/asset-service/wallet/transfer';
  const headers = { 'content-type': 'application/json', csrftoken, 'bnc-uuid': 'fixture-uuid', lang: 'zh-CN' };
  let wallets = null;
  let coinsLoaded = coins === 'loaded';
  const COIN = '<div class="transfer-coin_choice"><img alt="" class="transfer-coin_choice__icon"><span class="typography-subtitle1">USDT</span><span>USDT</span></div>';

  const post = async (path, body) => {
    const response = await view.fetch(path, { method: 'POST', headers, body: JSON.stringify(body) });
    const payload = await response.json();
    if (!response.ok || payload.success !== true) throw new Error('request failed');
    return payload.data;
  };
  const INACTIVE = { zh: '未激活', en: ' Not activated' }[labels];
  const options = (codes) => {
    const active = wallets !== null && sources === 'activated';
    return codes.map((item) => `<div role="option" aria-disabled="${!active}" data-code="${item}" class="bn-select-option"><div>${NAMES[item]}${active ? '' : INACTIVE}</div></div>`).join('');
  };
  const SOURCES = ['SAVING', 'MAIN', 'CARD', 'TOPTION'];
  const select = (code, codes) => `
    <div class="bn-select"><div class="bn-select-field" role="combobox"><div class="bn-select-field-input"><span class="t-subtitle1">${NAMES[code]}</span></div></div>
    <div class="bn-bubble"><div class="bn-select-overlay-options" role="listbox">${options(codes)}</div></div></div>`;

  function open() {
    let shared = null;
    const walletRead = () => { shared ??= readWallets(); return shared; };
    const inline = document.querySelector('[data-inline-dialogs]');
    const first = mount(walletRead, inline);
    const replacement = new MessageChannel();
    replacement.port1.onmessage = () => {
      replacement.port1.close();
      first.remove();
      mount(walletRead, document.body);
    };
    replacement.port2.postMessage(null);
  }

  async function readWallets() {
    const response = await view.fetch(WALLETS, { method: 'GET', headers });
    const payload = response.ok ? await response.json() : { data: [] };
    // Binance renders the response in a later task than the one that delivered it.
    await new Promise((resolve) => {
      const commit = new MessageChannel();
      commit.port1.onmessage = () => { commit.port1.close(); resolve(); };
      commit.port2.postMessage(null);
    });
    wallets = payload.data ?? [];
    document.querySelectorAll('.transfer-wallet_content__select > div:first-child [role="listbox"]')
      .forEach((list) => { list.innerHTML = options(SOURCES); });
  }

  function mount(walletRead, parent) {
    const dialog = document.createElement('div');
    dialog.className = 'bn-trans data-show bn-mask bn-modal common-widget-css_wrap ' + (structure === 'renamed-dialog' ? 'renamed-warp' : 'transfer-warp');
    let from = 'MAIN';
    let target = to;
    let sequence = 0;
    dialog.innerHTML = `<div role="dialog" class="bn-modal-wrap"><div class="bn-modal-header"><button type="button" data-close>×</button></div>
      <div class="bn-modal-content transfer-content">
        <div class="transfer-wallet_content"><div class="transfer-wallet_content__select"><div>${select(from, SOURCES)}</div><div>${select(to, ['SAVING', 'CARD', 'FUTURE', 'TOPTION'])}</div></div><span class="transfer-wallet_convert-icon" data-convert></span></div>
        <div class="bn-formItem transfer-coin_single-formItem"><label>币种</label><div class="bn-select"><div class="bn-select-field" role="combobox" aria-label="Select an option"><div class="bn-select-field-input">${coinsLoaded ? COIN : ''}</div></div></div></div>
        <div class="${structure === 'renamed-amount' ? 'renamed-amount' : 'transfer-amount-input'} bn-textField"><input class="bn-textField-input" value=""><button type="button" data-max>最大</button></div>
        <div class="bn-formItem-errMsg">${confirmMode === 'restricted' ? '账户受限' : ''}</div>
        <div class="flex-align typography-body3 mt-8"><div class="transfer-available-tooltips-wrap"><span class="transfer-available-label">可用资产</span></div><span class="color-t_primary" data-available>0 USDT</span></div>
      </div><div class="bn-modal-footer"><button type="button" class="${confirmMode === 'renamed' ? 'renamed-button' : 'bn-button bn-button__primary'}" data-confirm aria-disabled="true">确认</button></div></div>`;
    const wrapper = document.createElement('div');
    wrapper.className = '_CWC';
    wrapper.append(dialog);
    parent.append(wrapper);
    const input = dialog.querySelector('input');
    const confirm = dialog.querySelector('[data-confirm]');
    const available = dialog.querySelector('[data-available]').firstChild;
    const syncConfirm = () => {
      if (Number(input.value) > 0 && !['never-active', 'restricted'].includes(confirmMode)) confirm.removeAttribute('aria-disabled');
      else confirm.setAttribute('aria-disabled', 'true');
    };
    let sending = false;
    let clicks = 0;

    async function compute() {
      const current = ++sequence;
      const usdt = (code) => wallets?.find((wallet) => wallet.accountType === code)?.assetBalances.find((asset) => asset.asset === 'USDT');
      const read = async () => {
        if (!usdt('FUTURE')) return Number.MAX_SAFE_INTEGER;
        try {
          return (await post(LIMIT, { asset: 'USDT' })).residualDeposit;
        } catch {
          return 0;
        }
      };
      const limit = Number(await read());
      const free = usdt(from)?.free ?? '0';
      if (current !== sequence) return;
      available.data = `${limit === -1 || limit >= Number(free) ? free : limit} USDT`;
    }

    dialog.querySelector('[role="listbox"]').addEventListener('click', (event) => {
      const code = event.target.closest('[role="option"]')?.dataset.code;
      if (!code) return;
      from = code;
      dialog.querySelector('[role="combobox"] span').firstChild.data = NAMES[code];
      void compute();
    });
    dialog.querySelector('[data-convert]').addEventListener('click', () => {
      [from, target] = [target, from];
      const names = dialog.querySelectorAll('.transfer-wallet_content__select [role="combobox"] span');
      names[0].firstChild.data = NAMES[from];
      names[1].firstChild.data = NAMES[target];
      dialog.querySelector('[data-available]').previousElementSibling.outerHTML = from === 'FUTURE'
        ? '<span class="color-t_TertiaryText mr-4">可用资产</span>'
        : '<div class="transfer-available-tooltips-wrap"><span class="transfer-available-label">可用资产</span></div>';
      void compute();
    });
    input.addEventListener('input', syncConfirm);
    dialog.querySelector('[data-close]').addEventListener('click', () => wrapper.remove());
    confirm.addEventListener('click', async () => {
      clicks += 1;
      if (confirm.getAttribute('aria-disabled') === 'true' || sending || confirmMode === 'dead'
        || (confirmMode === 'ignores-first-click' && clicks === 1)) return;
      sending = true;
      const amount = confirmMode === 'wrong-amount' ? String(Number(input.value) * 2) : input.value;
      const succeeded = await post(TRANSFER, { asset: 'USDT', amount, kindType: `${from}_${target}` }).then(() => true, () => false);
      sending = false;
      input.value = '';
      syncConfirm();
      if (succeeded && afterTransfer === 'close') wrapper.remove();
      view.setTimeout(() => readWallets().then(compute), 1500);
    });
    void walletRead().then(compute);
    void compute();
    return wrapper;
  }

  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.testid = 'orderform-transfer-button';
  button.textContent = '划转';
  button.style.cssText = 'position:fixed;left:0;top:0;z-index:99999';
  button.addEventListener('click', open);
  // Live 2026-12-19: the icon beside the available balance opens the same dialog and carries only an aria-label.
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('aria-label', '划转');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('width', '16');
  icon.setAttribute('height', '16');
  icon.style.cssText = 'position:fixed;left:80px;top:0;z-index:99999';
  const arrows = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  arrows.setAttribute('d', 'M2 8h20M2 16h20');
  arrows.setAttribute('stroke', 'currentColor');
  arrows.setAttribute('stroke-width', '4');
  icon.append(arrows);
  icon.addEventListener('click', open);
  const inline = document.createElement('div');
  inline.dataset.inlineDialogs = '';
  document.body.append(button, icon, inline);
  return {
    /** Delivers the asset list, which fills every coin field that is already shown. */
    loadCoins(markup = COIN) {
      coinsLoaded = true;
      document.querySelectorAll('.transfer-coin_single-formItem .bn-select-field-input')
        .forEach((field) => { field.innerHTML = markup; });
    },
  };
}

/** Answers the dialog's requests from explicit balances; `hold`, `fail` and `requests` control and record them. */
export function createTransferApi({ balances, residual = '-1', inactive = [] }) {
  const state = { balances: { ...balances }, residual, requests: [], failures: new Map(), holds: new Map() };
  const name = (pathname) => pathname.split('/').at(-1);
  return {
    state,
    failNext(endpoint, response) { state.failures.set(endpoint, [...(state.failures.get(endpoint) ?? []), response]); },
    hold(endpoint) {
      const gate = Promise.withResolvers();
      state.holds.set(endpoint, gate.promise);
      return () => { state.holds.delete(endpoint); gate.resolve(); };
    },
    count: (endpoint) => state.requests.filter((request) => request.endpoint === endpoint).length,
    async handle({ pathname, body }) {
      const endpoint = name(pathname);
      state.requests.push({ endpoint, body });
      await state.holds.get(endpoint);
      const failure = state.failures.get(endpoint)?.shift();
      if (failure) return failure;
      if (endpoint === 'balance') {
        return { status: 200, body: { success: true, data: Object.entries(state.balances).map(([accountType, free]) => ({
          accountType, activate: !inactive.includes(accountType),
          assetBalances: free === null ? [] : [{ asset: 'USDT', free, locked: '0', freeze: '0', withdrawing: '0' }],
        })) } };
      }
      if (endpoint === 'get-asset-residual-deposit') return { status: 200, body: { success: true, data: { residualDeposit: state.residual } } };
      if (endpoint === 'transfer') {
        const [from, to] = body.kindType.split('_');
        const units = (value) => BigInt(Math.round(Number(value ?? 0) * 1e8));
        const text = (value) => String(Number(value) / 1e8);
        state.balances[from] = text(units(state.balances[from]) - units(body.amount));
        state.balances[to] = text(units(state.balances[to]) + units(body.amount));
        return { status: 200, body: { success: true } };
      }
      throw new Error(`Undeclared transfer dialog request: ${endpoint}`);
    },
  };
}
