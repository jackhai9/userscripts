import { isPositiveDecimalString } from './decimal.js';

/** Raw API strings only: the UI parser tolerates grouping commas, the rules contract must not. */
function isRuleNumber(value) {
  return typeof value === 'string' && /^\d+(\.\d+)?$/.test(value) && isPositiveDecimalString(value);
}

/**
 * Reads one exchangeInfo symbol row. LOT_SIZE minQty and stepSize are required; an absent
 * MARKET_LOT_SIZE or MIN_NOTIONAL value stays unknown, but a present malformed one invalidates
 * the row like an invalid LOT_SIZE.
 */
export function readExchangeRuleRow(row) {
  const filters = Array.isArray(row?.filters) ? row.filters : [];
  const lot = filters.find((f) => f?.filterType === 'LOT_SIZE');
  const marketLot = filters.find((f) => f?.filterType === 'MARKET_LOT_SIZE');
  const minNotional = filters.find((f) => f?.filterType === 'MIN_NOTIONAL');
  const optionalFields = [
    ...['minQty', 'stepSize', 'maxQty'].map((field) => [`MARKET_LOT_SIZE.${field}`, marketLot?.[field]]),
    ['MIN_NOTIONAL.notional', minNotional?.notional],
  ];
  const invalidFields = [
    ...['minQty', 'stepSize'].filter((field) => !isRuleNumber(lot?.[field])).map((field) => `LOT_SIZE.${field}`),
    ...optionalFields.filter(([, value]) => value != null && !isRuleNumber(value)).map(([name]) => name),
  ];
  if (invalidFields.length) return { invalidFields };
  return {
    rules: {
      limitMinQty: lot.minQty,
      limitStepSize: lot.stepSize,
      marketMinQty: marketLot?.minQty ?? null,
      marketStepSize: marketLot?.stepSize ?? null,
      marketMaxQty: marketLot?.maxQty ?? null,
      minNotional: minNotional?.notional ?? null,
    },
  };
}

/**
 * Builds the page's rules index from one complete USD-M exchangeInfo table. Each row is validated
 * on its own, so one malformed contract cannot affect the others. A malformed row keeps that
 * contract's previous valid rules with their original fetch time, so it neither breaks the contract
 * early nor extends its one-hour usable age. A contract absent from the new table inherits nothing.
 * A response without a symbols array is a failed table and throws before any state changes.
 */
export function buildExchangeRulesIndex(symbols, previousIndex, fetchedAt) {
  if (!Array.isArray(symbols)) throw new Error('exchangeInfo has no symbols array');
  const index = new Map();
  const invalid = [];
  for (const row of symbols) {
    const symbol = row?.symbol;
    if (typeof symbol !== 'string' || !symbol) continue;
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
