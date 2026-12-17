import {
  compareDecimalStrings,
  floorDecimalToStep,
  formatDecimalParts,
  isDecimalAtLeast,
  isPositiveDecimalString,
  normalizeDecimalString,
  parseDecimalString,
  subtractDecimalStrings,
} from './decimal.js';

/** Source accounts in the order in which an empty one hands over to the next. */
export const TRANSFER_SOURCE_ORDER = Object.freeze(['MAIN', 'CARD', 'TOPTION']);
const USDT_STEP = '0.00000001';
const USDT_SCALE = 8;

function requireDecimal(value, name) {
  const normalized = normalizeDecimalString(value);
  if (normalized === null) throw new Error(`${name} is not a decimal: ${String(value)}`);
  return normalized;
}

function smaller(left, right) {
  return compareDecimalStrings(left, right) <= 0 ? left : right;
}

/**
 * Reads the dialog's own wallet response. A missing or inactive account is unknown (`null`), never
 * zero: treating it as emptied would restart its batch.
 */
export function parseTransferWallets(payload) {
  if (payload?.success !== true || !Array.isArray(payload.data)) {
    throw new Error('Transfer wallet response is invalid');
  }
  const readAssets = (code) => {
    const wallets = payload.data.filter((wallet) => wallet?.accountType === code && wallet.activate === true);
    if (wallets.length > 1) throw new Error(`Transfer wallet ${code} is duplicated`);
    if (wallets.length === 0) return null;
    if (!Array.isArray(wallets[0].assetBalances)) throw new Error(`Transfer wallet ${code} has no asset list`);
    return wallets[0].assetBalances.filter((asset) => asset?.asset === 'USDT');
  };
  const balances = {};
  for (const code of TRANSFER_SOURCE_ORDER) {
    const assets = readAssets(code);
    if (assets?.length > 1) throw new Error(`Transfer wallet ${code} lists USDT twice`);
    balances[code] = assets === null
      ? null
      : requireDecimal(assets.length === 0 ? '0' : assets[0].free, `${code} free balance`);
  }
  return {
    balances,
    // Binance asks for the Futures deposit limit only when that wallet already lists USDT.
    depositLimited: (readAssets('FUTURE')?.length ?? 0) > 0,
  };
}

/** `null` means unlimited (-1). The dialog itself treats a failed or absent value as zero. */
export function parseResidualDeposit(payload) {
  const value = payload?.data?.residualDeposit;
  if (value === undefined || value === null) return '0';
  if (Number(value) === -1) return null;
  return requireDecimal(value, 'Futures deposit limit');
}

/** The amount the dialog must show for a source once its own requests have settled. */
export function resolveTransferAvailable(free, residualDeposit) {
  return floorDecimalToStep(residualDeposit === null ? free : smaller(free, residualDeposit), USDT_STEP);
}

/** Keeps a funded source; otherwise returns the first funded one, or `null` when there is none. */
export function selectTransferSource(balances, currentCode, minimum) {
  if (!TRANSFER_SOURCE_ORDER.includes(currentCode)) throw new Error(`Unknown transfer source: ${currentCode}`);
  const funded = (code) => balances[code] !== null && isDecimalAtLeast(balances[code], minimum);
  // An unreadable current account is not proof that it is empty.
  if (balances[currentCode] === null || funded(currentCode)) return currentCode;
  return TRANSFER_SOURCE_ORDER.find(funded) ?? null;
}

export function readTransferBatch(serialized) {
  if (serialized === null) return { version: 1, baselines: {} };
  const record = JSON.parse(serialized);
  const entries = Object.entries(record?.baselines ?? { invalid: null });
  if (record?.version !== 1
    || !entries.every(([code, value]) => TRANSFER_SOURCE_ORDER.includes(code) && isPositiveDecimalString(value))) {
    throw new Error('Invalid transfer batch record');
  }
  return record;
}

/**
 * A batch starts at the first balance seen and keeps that baseline however long the user pauses.
 * It restarts after the account was emptied or once its balance exceeds the baseline; a smaller
 * top-up keeps the slice size.
 */
export function advanceTransferBatch(record, balances, minimum) {
  const baselines = { ...record.baselines };
  for (const code of TRANSFER_SOURCE_ORDER) {
    const balance = balances[code];
    if (balance === null) continue;
    if (!isDecimalAtLeast(balance, minimum)) delete baselines[code];
    else if (!baselines[code] || compareDecimalStrings(balance, baselines[code]) > 0) baselines[code] = balance;
  }
  return { version: 1, baselines };
}

/** Ends the batch of a source that a confirmed transfer emptied, before any later refill is seen. */
export function settleTransferBatch(record, { source, balance, amount, minimum }) {
  const remaining = subtractDecimalStrings(balance, amount);
  if (remaining !== null && isDecimalAtLeast(remaining, minimum)) return record;
  const baselines = { ...record.baselines };
  delete baselines[source];
  return { version: 1, baselines };
}

/** Drops the named sources after the script itself redistributed their funds. */
export function dropTransferBaselines(record, sources) {
  return {
    version: 1,
    baselines: Object.fromEntries(Object.entries(record.baselines).filter(([code]) => !sources.includes(code))),
  };
}

/**
 * One equal part of the batch, capped by what is available now. A remainder too small to count as
 * funds joins this transfer. Returns `null` when nothing can be transferred.
 */
export function resolveTransferSlice({ baseline, splits, available, minimum }) {
  if (!Number.isSafeInteger(splits) || splits < 1) throw new Error(`Invalid transfer split: ${splits}`);
  if (!isPositiveDecimalString(available)) return null;
  const parsed = parseDecimalString(floorDecimalToStep(baseline, USDT_STEP));
  if (parsed === null) throw new Error(`Invalid transfer baseline: ${String(baseline)}`);
  const units = parsed.digits * 10n ** BigInt(USDT_SCALE - parsed.scale);
  const slice = formatDecimalParts(units / BigInt(splits), USDT_SCALE);
  const remaining = subtractDecimalStrings(available, slice);
  return isPositiveDecimalString(slice) && remaining !== null && isDecimalAtLeast(remaining, minimum)
    ? slice
    : available;
}
