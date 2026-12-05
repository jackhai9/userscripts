import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { cmcDetail, tradingDataset } from '../../../test/helpers/data-media-migration-host.js';
import { binanceThemeRule } from '../fixtures/binance-theme.js';

/**
 * Offline runtime for the two generated data panels with labelled example data. The review preview
 * (`data-panels-preview.mjs`) and the showcase site embed share it, so both run the unchanged
 * generated artifacts behind the same explicit request boundaries.
 */
export async function createDataPanelsOfflinePayload() {
  const anchor = Date.UTC(2026, 9, 9, 0, 0, 0);
  const dataset = tradingDataset(anchor, { oi: 104_000, previousOi: 100_000, supply: 20_000_000, ratio: 1.23, funding: 0.00000029 });
  const shape = [0, 0.15, 0.08, 0.18, 0.11, 0.06, 0.25, 0.23, 0.42, 0.38, 0.46, 0.33, 0.57, 0.62, 0.53, 0.65, 0.72, 0.59, 0.7, 0.75, 0.79, 0.63, 0.69, 0.73, 0.84, 0.92, 0.86, 0.95, 0.89, 1];
  dataset.openInterestHist = shape.map((value, index) => ({
    timestamp: anchor - (shape.length - 1 - index) * 300_000,
    sumOpenInterest: String(100_000 + value * 4_000), sumOpenInterestValue: String((100_000 + value * 4_000) * 60_000),
    CMCCirculatingSupply: '20000000',
  }));
  for (const [key, base, range] of [
    ['topLongShortAccountRatio', 1.05, 0.18],
    ['topLongShortPositionRatio', 1.12, 0.28],
    ['globalLongShortAccountRatio', 1.02, 0.12],
  ]) {
    dataset[key] = shape.map((value, index) => ({ timestamp: anchor - (shape.length - 1 - index) * 300_000, longShortRatio: String(base + value * range) }));
  }
  dataset.takerlongshortRatio = shape.map((value, index) => {
    const buy = 480 + value * 320;
    const sell = 430 + shape[shape.length - 1 - index] * 290;
    return { timestamp: anchor - (shape.length - 1 - index) * 300_000, buyVol: String(buy), sellVol: String(sell), buySellRatio: String(buy / sell) };
  });
  dataset.basis = shape.map((value, index) => ({ timestamp: anchor - (shape.length - 1 - index) * 300_000, basisRate: String(-0.0014 + value * 0.0004) }));
  dataset.fundingRate = Array.from({ length: 40 }, (_, index) => ({
    symbol: 'BTCUSDT', fundingTime: anchor - (39 - index) * 14_400_000,
    fundingRate: String(index === 39 ? 0.00000029 : (index % 11 === 0 ? -1 : 1) * (0.00005 + shape[index % shape.length] * 0.00005)),
  }));


  const artifacts = [];
  for (const name of ['binance-trading-data', 'binance-coinmarketcap-data']) {
    const source = await readFile(new URL(`../../../scripts/${name}.user.js`, import.meta.url), 'utf8');
    const version = source.match(/^\/\/ @version\s+(.+)$/m)?.[1];
    if (!version) throw new Error(`Missing generated version for ${name}`);
    artifacts.push({ name, version, sha256: createHash('sha256').update(source).digest('hex'), source });
  }
  /** The live Binance token rules, applied the way the native page applies them. */
  const themeRules = { light: binanceThemeRule('light'), dark: binanceThemeRule('dark') };
  return { anchor, dataset, detail: cmcDetail(), artifacts, themeRules };
}

/** Run unchanged generated source with explicit offline boundaries inside a fresh iframe realm. */
export function bootPreview(configuration) {
  const { locale, theme, selection, anchor, artifacts } = configuration;
  const now = Date.now();
  const shift = now - anchor;
  const dataset = configuration.dataset;
  for (const [endpoint, response] of Object.entries(dataset)) {
    if (endpoint === 'fundingInfo') continue;
    if (endpoint === 'premiumIndex') {
      response.time += shift;
      response.nextFundingTime += shift;
    } else {
      for (const row of response) row[endpoint === 'fundingRate' ? 'fundingTime' : 'timestamp'] += shift;
    }
  }
  const detail = configuration.detail;
  detail.latestUpdateTime = new Date(now).toISOString();
  const themeStyle = document.createElement('style');
  themeStyle.id = 'webstudio-universal-uikit-colors';
  themeStyle.textContent = configuration.themeRules[theme];
  document.head.append(themeStyle);
  document.body.className = `theme-root ${theme}`;
  document.documentElement.lang = locale;
  document.body.style.cssText = 'margin:0;background:var(--color-SecondaryBg);font:13px system-ui;color:var(--color-SecondaryText)';
  if (configuration.presentation !== 'embed') {
    const note = document.createElement('div');
    note.textContent = locale === 'zh-CN' ? '示例数据 · BTCUSDT · 离线预览' : 'Example data · BTCUSDT · Offline preview';
    note.style.cssText = 'position:fixed;left:16px;top:14px;font-size:12px;z-index:1';
    document.body.append(note);
  }
  const previewLocation = {
    origin: 'https://www.binance.com', hostname: 'www.binance.com',
    pathname: `/${locale}/futures/BTCUSDT`, href: `https://www.binance.com/${locale}/futures/BTCUSDT`,
  };
  const storage = new Map();
  const previewStorage = {
    getItem: key => storage.has(String(key)) ? storage.get(String(key)) : null,
    setItem: (key, value) => storage.set(String(key), String(value)),
    removeItem: key => storage.delete(String(key)),
    clear: () => storage.clear(),
  };
  const requests = [];
  window.previewEvidence = { requests, versions: artifacts.map(({ name, version, sha256 }) => ({ name, version, sha256 })) };

  function requireParams(url, expected) {
    const actual = Object.fromEntries(url.searchParams);
    if (JSON.stringify(Object.keys(actual).sort()) !== JSON.stringify(Object.keys(expected).sort()) || Object.entries(expected).some(([key, value]) => actual[key] !== value)) {
      throw new Error(`Unexpected offline request parameters: ${url.pathname}`);
    }
  }

  async function offlineFetch(input) {
    const url = new URL(input, previewLocation.origin);
    if (url.origin !== previewLocation.origin) throw new Error(`Unmodeled offline request origin: ${url.origin}`);
    requests.push(url.pathname);
    if (url.pathname === '/fapi/v1/time') {
      requireParams(url, {});
      return new Response(JSON.stringify({ serverTime: Date.now() }), { headers: { 'Content-Type': 'application/json' } });
    }
    const endpoint = url.pathname.split('/').at(-1);
    if (!Object.hasOwn(dataset, endpoint)) throw new Error(`Unmodeled offline request: ${url.pathname}`);
    if (endpoint === 'fundingRate') {
      if (url.pathname !== '/fapi/v1/fundingRate') throw new Error('Invalid funding history path');
      requireParams(url, { symbol: 'BTCUSDT', limit: '40' });
    } else if (endpoint === 'premiumIndex') {
      if (url.pathname !== '/fapi/v1/premiumIndex') throw new Error('Invalid current funding path');
      requireParams(url, { symbol: 'BTCUSDT' });
    } else if (endpoint === 'fundingInfo') {
      if (url.pathname !== '/fapi/v1/fundingInfo') throw new Error('Invalid funding interval path');
      requireParams(url, {});
    } else if (endpoint === 'basis') {
      if (url.pathname !== '/futures/data/basis') throw new Error('Invalid basis path');
      requireParams(url, { pair: 'BTCUSDT', period: '5m', limit: '30', contractType: 'PERPETUAL' });
    } else {
      if (url.pathname !== `/futures/data/${endpoint}`) throw new Error('Invalid history path');
      requireParams(url, { symbol: 'BTCUSDT', period: '5m', limit: '30' });
    }
    return new Response(JSON.stringify(dataset[endpoint]), { headers: { 'Content-Type': 'application/json' } });
  }

  function offlineCmc(options) {
    if (options.method !== 'GET' || options.timeout !== 20_000) throw new Error('Invalid offline GM request');
    const url = new URL(options.url);
    if (!/^\d+$/.test(url.searchParams.get('_'))) throw new Error('Missing CMC request timestamp');
    url.searchParams.delete('_');
    requests.push(url.pathname);
    let response;
    if (url.origin === 'https://api.coinmarketcap.com' && url.pathname === '/data-api/v1/cryptocurrency/map') {
      requireParams(url, { symbol: 'BTC', listing_status: 'active' });
      response = { data: [{ id: 1, symbol: 'BTC', slug: 'bitcoin', is_active: 1 }] };
    } else if (url.origin === 'https://api.coinmarketcap.com' && url.pathname === '/data-api/v3/cryptocurrency/detail') {
      requireParams(url, { id: '1', convertId: '2781', languageCode: 'zh' });
      response = { data: detail };
    } else if (url.origin === 'https://dapi.coinmarketcap.com' && url.pathname === '/dex-stats/v3/dexer/crypto-holder/show_holders') {
      requireParams(url, { cryptoId: '1' });
      response = { data: { showFlag: true, count: 10_000 } };
    } else {
      throw new Error(`Unmodeled offline CMC request: ${url.origin}${url.pathname}`);
    }
    queueMicrotask(() => options.onload({ status: 200, responseText: JSON.stringify(response) }));
  }

  // All data boundaries are local, and links cannot navigate this review fixture externally.
  document.addEventListener('click', event => {
    if (event.target.closest('a[href]')) event.preventDefault();
  }, { capture: true });
  for (const artifact of artifacts) {
    const name = artifact.name === 'binance-trading-data' ? 'trading' : 'cmc';
    if (selection !== 'both' && selection !== name) continue;
    const run = new Function('location', 'fetch', 'GM_xmlhttpRequest', 'localStorage', artifact.source);
    run(previewLocation, offlineFetch, offlineCmc, previewStorage);
  }
}
