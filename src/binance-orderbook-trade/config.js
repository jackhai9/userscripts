/**
 * Target USDT allocation for automatic and manually confirmed account rebalancing,
 * in whole percentages that total 100. The panel shows the reduced ratio
 * (70/20/10 is 7:2:1); Futures keeps any 1e-8 USDT rounding remainder.
 */
export const USDT_REBALANCE_TARGET_PERCENTS = Object.freeze({
  FUNDING: 70,
  MAIN: 20,
  UMFUTURE: 10,
});

/**
 * Number of equal parts in which the native transfer dialog prefills each source account's batch.
 * Funding holds most of the 70/20/10 allocation above, so it is split further to keep its transfers
 * near the size of the Spot ones. `TOPTION` is Binance's code for the Options account.
 */
export const TRANSFER_PREFILL_SPLITS = Object.freeze({
  MAIN: 5,
  CARD: 10,
  TOPTION: 3,
});

/** A source below this USDT amount counts as empty, so leftover dust never blocks the next account. */
export const TRANSFER_MIN_SOURCE_USDT = '0.01';
