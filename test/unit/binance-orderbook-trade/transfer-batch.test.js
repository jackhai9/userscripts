import test from 'node:test';
import assert from 'node:assert/strict';

import { TRANSFER_MIN_SOURCE_USDT as MINIMUM, TRANSFER_PREFILL_SPLITS } from '../../../src/binance-orderbook-trade/config.js';
import {
  advanceTransferBatch, dropTransferBaselines, parseResidualDeposit, parseTransferWallets, readTransferBatch,
  resolveTransferAvailable, resolveTransferSlice, selectTransferSource, settleTransferBatch,
} from '../../../src/binance-orderbook-trade/core/transfer-batch.js';

const wallet = (accountType, free, activate = true) => ({
  accountType, activate, assetBalances: free === undefined ? [] : [{ asset: 'USDT', free }],
});
const payload = (...data) => ({ success: true, data });

/** Opens the dialog repeatedly and transfers every prefilled amount until the account is empty. */
function drain(balance, splits) {
  let record = readTransferBatch(null);
  let units = BigInt(Math.round(Number(balance) * 1e8));
  const amounts = [];
  while (amounts.length < 20) {
    const free = (Number(units) / 1e8).toFixed(8);
    record = advanceTransferBatch(record, { MAIN: free, CARD: null, TOPTION: null }, MINIMUM);
    if (!record.baselines.MAIN) return { amounts, left: free };
    const amount = resolveTransferSlice({ baseline: record.baselines.MAIN, splits, available: resolveTransferAvailable(free, null), minimum: MINIMUM });
    amounts.push(amount);
    units -= BigInt(Math.round(Number(amount) * 1e8));
  }
  throw new Error('the account never emptied');
}

test('user splits Spot into 5, Funding into 10 and Options into 3 parts', () => {
  // Given the configured splits and one funded batch per account
  const balances = { MAIN: '10', CARD: '100', TOPTION: '30' };

  // When each account is split
  const slices = Object.entries(balances).map(([code, baseline]) => resolveTransferSlice({
    baseline, splits: TRANSFER_PREFILL_SPLITS[code], available: baseline, minimum: MINIMUM,
  }));

  // Then every slice is the agreed share
  assert.deepEqual(slices, ['2', '10', '10']);
});

test('user transfers equal parts of the initial balance until the account is empty', () => {
  // Given balances that do and do not divide evenly
  const cases = [['10', 5], ['10', 3], ['0.07', 5]];

  // When every prefilled amount is transferred
  const results = cases.map(([balance, splits]) => drain(balance, splits));

  // Then parts stay equal and the remainder joins the last one instead of staying behind
  assert.deepEqual(results, [
    { amounts: ['2', '2', '2', '2', '2'], left: '0.00000000' },
    { amounts: ['3.33333333', '3.33333333', '3.33333334'], left: '0.00000000' },
    { amounts: ['0.014', '0.014', '0.014', '0.014', '0.014'], left: '0.00000000' },
  ]);
});

test('user keeps the same part after a pause and a partial top-up', () => {
  // Given a batch that started at 10 and has 8 left
  const started = advanceTransferBatch(readTransferBatch(null), { MAIN: '10', CARD: '100', TOPTION: null }, MINIMUM);

  // When the balance is read again at 8 and after a top-up to 9
  const paused = advanceTransferBatch(started, { MAIN: '8', CARD: '100', TOPTION: null }, MINIMUM);
  const toppedUp = advanceTransferBatch(paused, { MAIN: '9', CARD: '100', TOPTION: null }, MINIMUM);

  // Then the initial balance still decides the part
  assert.deepEqual(toppedUp, { version: 1, baselines: { MAIN: '10', CARD: '100' } });
});

test('user starts a new batch after more funds arrive or the account was emptied', () => {
  // Given a batch that started at 10
  const record = { version: 1, baselines: { MAIN: '10', CARD: '100' } };

  // When the balance exceeds it, or is seen below the minimum and then refilled to 8
  const larger = advanceTransferBatch(record, { MAIN: '15', CARD: '90', TOPTION: null }, MINIMUM);
  const emptied = advanceTransferBatch(record, { MAIN: '0.00999999', CARD: '90', TOPTION: null }, MINIMUM);
  const refilled = advanceTransferBatch(emptied, { MAIN: '8', CARD: '90', TOPTION: null }, MINIMUM);

  // Then only that account restarts from the new balance
  assert.deepEqual(larger.baselines, { MAIN: '15', CARD: '100' });
  assert.deepEqual(emptied.baselines, { CARD: '100' });
  assert.deepEqual(refilled.baselines, { MAIN: '8', CARD: '100' });
});

test('user keeps a batch when an account is missing from the response', () => {
  // Given a batch for Options and a response that omits that account
  const record = { version: 1, baselines: { TOPTION: '30' } };
  const { balances } = parseTransferWallets(payload(wallet('MAIN', '1'), wallet('CARD', undefined), wallet('FUTURE', '1')));

  // When the batch is advanced
  const advanced = advanceTransferBatch(record, balances, MINIMUM);

  // Then an unknown balance is not read as emptied
  assert.deepEqual(balances, { MAIN: '1', CARD: '0', TOPTION: null });
  assert.deepEqual(advanced.baselines, { TOPTION: '30', MAIN: '1' });
});

test('user ends a batch with the transfer that empties the account', () => {
  // Given 2 left of a batch of 10
  const record = { version: 1, baselines: { MAIN: '10', CARD: '100' } };
  const last = { source: 'MAIN', balance: '2', minimum: MINIMUM };

  // When 2 or only 1 is transferred
  const emptied = settleTransferBatch(record, { ...last, amount: '2' });
  const partial = settleTransferBatch(record, { ...last, amount: '1' });

  // Then only the emptying transfer ends it
  assert.deepEqual(emptied.baselines, { CARD: '100' });
  assert.deepEqual(partial.baselines, record.baselines);
});

test('user starts new Spot and Funding batches after a rebalance while Options continues', () => {
  // Given batches for all three accounts
  const record = { version: 1, baselines: { MAIN: '10', CARD: '100', TOPTION: '30' } };

  // When the accounts touched by the rebalance are dropped
  const reset = dropTransferBaselines(record, ['MAIN', 'CARD']);

  // Then the untouched Options batch remains
  assert.deepEqual(reset, { version: 1, baselines: { TOPTION: '30' } });
});

test('user is moved to the first funded account only when the current one is empty', () => {
  // Given different funding states
  const pick = (MAIN, CARD, TOPTION, current = 'MAIN') => selectTransferSource({ MAIN, CARD, TOPTION }, current, MINIMUM);

  // When the source is chosen
  const choices = [
    pick('10', '100', '30'), pick('0', '100', '30'), pick('0.009', '0', '30'), pick('0', null, '30'),
    pick('0', '0', '0'), pick('5', '0', '0', 'CARD'), pick('5', '9', '0', 'CARD'), pick(null, '9', '0'),
  ];

  // Then order, dust, unknown and already funded accounts are respected
  assert.deepEqual(choices, ['MAIN', 'CARD', 'TOPTION', 'TOPTION', null, 'MAIN', 'CARD', 'MAIN']);
  assert.throws(() => pick('1', '1', '1', 'SAVING'), /Unknown transfer source: SAVING/);
});

test('user never gets an amount above what is available', () => {
  // Given a part of 2 and several available amounts, including a Futures deposit limit
  const slice = (available) => resolveTransferSlice({ baseline: '10', splits: 5, available, minimum: MINIMUM });

  // When the amount is resolved
  const amounts = [slice('1.5'), slice('0'), slice('2.005'), slice(resolveTransferAvailable('8', '0.5'))];

  // Then it is capped, absent at zero, and absorbs dust
  assert.deepEqual(amounts, ['1.5', null, '2.005', '0.5']);
  assert.equal(resolveTransferAvailable('8.123456789', null), '8.12345678');
  assert.throws(() => resolveTransferSlice({ baseline: '10', splits: 0, available: '1', minimum: MINIMUM }), /Invalid transfer split/);
  assert.throws(() => resolveTransferSlice({ baseline: 'x', splits: 5, available: '1', minimum: MINIMUM }), /Invalid transfer baseline/);
});

test('user sees unlimited, limited and failed deposit limits read as the dialog reads them', () => {
  // Given responses observed or handled by the native dialog
  const responses = [{ data: { residualDeposit: '-1' } }, { data: { residualDeposit: -1 } }, { data: { residualDeposit: '12.5' } }, { data: {} }, null];

  // When they are parsed
  const limits = responses.map(parseResidualDeposit);

  // Then -1 is unlimited and an absent value is zero
  assert.deepEqual(limits, [null, null, '12.5', '0', '0']);
  assert.throws(() => parseResidualDeposit({ data: { residualDeposit: 'many' } }), /Futures deposit limit is not a decimal/);
});

test('user is not given amounts from a malformed wallet or stored batch', () => {
  // Given invalid wallet payloads and stored records
  const wallets = [
    { success: false, data: [] }, payload({ accountType: 'MAIN', activate: true }), payload(wallet('MAIN', '1'), wallet('MAIN', '2')),
    payload({ ...wallet('MAIN', '1'), assetBalances: [{ asset: 'USDT', free: '1' }, { asset: 'USDT', free: '2' }] }), payload(wallet('MAIN', 'x')),
  ];
  const records = ['null', '{"version":2,"baselines":{}}', '{"version":1}', '{"version":1,"baselines":{"SAVING":"1"}}', '{"version":1,"baselines":{"MAIN":"0"}}'];

  // When they are read
  const inactive = parseTransferWallets(payload(wallet('MAIN', '5', false), wallet('FUTURE', undefined)));

  // Then each one is rejected, and an inactive account is unknown
  for (const invalid of wallets) assert.throws(() => parseTransferWallets(invalid), /Transfer wallet|free balance/);
  for (const invalid of records) assert.throws(() => readTransferBatch(invalid), /Invalid transfer batch record/);
  assert.deepEqual(inactive, { balances: { MAIN: null, CARD: null, TOPTION: null }, depositLimited: false });
});
