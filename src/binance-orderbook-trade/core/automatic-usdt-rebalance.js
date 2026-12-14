/** A missing record qualifies; `consumed` waits for new verified account activity. */
export function readAutomaticRebalanceEpisode(serialized) {
  if (serialized === null) return { version: 1, status: 'active' };
  const record = JSON.parse(serialized);
  if (record?.version !== 1 || !['active', 'consumed'].includes(record.status)) {
    throw new Error('Invalid automatic rebalance episode');
  }
  // Manual, zero-transfer and failed plans consume the episode without claiming automatic completion.
  if (Object.hasOwn(record, 'outcome')
    && (record.status !== 'consumed' || record.outcome !== 'automatic_completed')) {
    throw new Error('Invalid automatic rebalance episode outcome');
  }
  return record;
}

export function observeAutomaticRebalanceActivity(record, flat) {
  if (!flat && record.status === 'consumed') return { version: 1, status: 'active' };
  return record;
}

/** Both pinned all-symbol BAPI endpoints return the entire order array. */
export function assertCompleteOpenOrders(payload) {
  if (payload?.success !== true || !Array.isArray(payload.data)) {
    throw new Error('Invalid complete open-order response');
  }
  return payload.data.length;
}
