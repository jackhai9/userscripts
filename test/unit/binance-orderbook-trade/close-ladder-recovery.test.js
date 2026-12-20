import test from 'node:test';
import assert from 'node:assert/strict';
import {
  capCloseLadderBaseQty,
  runCloseLadderWithPositionRecovery,
} from '../../../src/binance-orderbook-trade/core/close-ladder-recovery.js';
import { formatLocalizedText } from '../../../src/shared/ui-locale.js';

function rejection() {
  return Object.assign(new Error('Reduce-only rejected (90802022)'), {
    binanceCode: 90802022,
    safeNoSubmit: true,
    ladderFailureKind: 'reduce_only_conflict',
  });
}

function scenario({
  quantities, failures = [rejection()], replaceResult = { ok: true }, onWait = () => {}, domQty = '100',
}) {
  const events = [];
  const replacementPlans = [];
  let readIndex = 0;
  let executionIndex = 0;
  const signal = new AbortController();
  const options = {
    signal: signal.signal,
    assertContext: () => {},
    buildPlan: async (positionQty) => {
      const baseQty = positionQty === null ? domQty : capCloseLadderBaseQty(domQty, positionQty);
      events.push(['build', baseQty]);
      return { spec: { mode: 'CLOSE' }, baseQty };
    },
    executePlan: async () => {
      events.push(['execute']);
      const error = failures[executionIndex++];
      if (error) throw error;
      return { done: 3 };
    },
    readPositionQty: async () => {
      const qty = quantities[readIndex++];
      assert.notEqual(qty, undefined, 'Unexpected position read');
      events.push(['position', qty]);
      return qty;
    },
    replaceOrders: async (plan) => {
      replacementPlans.push(plan);
      events.push(['replace']);
      return replaceResult;
    },
    waitForRecovery: async () => {
      events.push(['wait']);
      return { ordersCleared: onWait(signal) === 'orders_cleared' };
    },
    onPositionIncreased: (from, to) => {
      events.push(['increase', from, to]);
    },
  };
  return { options, events, replacementPlans };
}

test('user replaces only the smaller tail when fills precede the first recovery position read', async () => {
  // Given a round planned from 100 units but both confirmed recovery reads already show one unit.
  const { options, events, replacementPlans } = scenario({ quantities: ['1', '1', '1'] });

  // When the unchanged tail needs scoped replacement after the native reduce-only rejection.
  const result = await runCloseLadderWithPositionRecovery(options);

  // Then cancellation uses the current one-unit plan and the confirmed replacement executes that tail.
  assert.deepEqual(replacementPlans.map((plan) => plan.baseQty), ['1']);
  assert.equal(result.plan.baseQty, '1');
  assert.equal(result.done, 3);
  assert.equal(events.filter(([type]) => type === 'execute').length, 2);
});

test('user keeps existing orders when fresh tail planning cannot read closeable quantity', async () => {
  // Given confirmed tail positions but the native closeable quantity disappears before replacement.
  const { options, events, replacementPlans } = scenario({ quantities: ['1', '1', '1'] });
  options.buildPlan = async (positionQty) => ({
    spec: { mode: 'CLOSE' },
    baseQty: positionQty === null ? '100' : capCloseLadderBaseQty(null, positionQty),
  });

  // When recovery attempts to prepare a replacement from the unread native quantity.
  const completion = runCloseLadderWithPositionRecovery(options);

  // Then the quantity error ends recovery before any cancellation or second submission.
  await assert.rejects(completion, /Invalid close recovery quantity.*90802022/);
  assert.deepEqual(replacementPlans, []);
  assert.equal(events.filter(([type]) => type === 'execute').length, 1);
});

test('user can stop while the fresh tail replacement plan is being prepared', async () => {
  // Given a Stop signal delivered after the planner starts building the smaller tail.
  const { options, events, replacementPlans } = scenario({ quantities: ['1', '1', '1'] });
  const controller = new AbortController();
  const stopped = Object.assign(new Error('Stopped'), { name: 'LadderStoppedError' });
  options.signal = controller.signal;
  options.buildPlan = async (positionQty) => {
    if (positionQty !== null) controller.abort(stopped);
    return { spec: { mode: 'CLOSE' }, baseQty: positionQty ?? '100' };
  };

  // When recovery resumes after the planner yields with the Stop signal active.
  const completion = runCloseLadderWithPositionRecovery(options);

  // Then Stop propagates before cancellation and preserves the single executed plan.
  await assert.rejects(completion, (error) => error === stopped);
  assert.deepEqual(replacementPlans, []);
  assert.equal(events.filter(([type]) => type === 'execute').length, 1);
});

test('user keeps orders when the trading context changes during tail replacement planning', async () => {
  // Given the original context changes while the planner prepares the confirmed one-unit tail.
  const { options, events, replacementPlans } = scenario({ quantities: ['1', '1', '1'] });
  let contextChanged = false;
  options.buildPlan = async (positionQty) => {
    if (positionQty !== null) contextChanged = true;
    return { spec: { mode: 'CLOSE' }, baseQty: positionQty ?? '100' };
  };
  options.assertContext = () => {
    if (contextChanged) throw new Error('Symbol changed');
  };

  // When recovery revalidates the completed replacement plan against the active context.
  const completion = runCloseLadderWithPositionRecovery(options);

  // Then the context error ends the round before cancellation or another submission.
  await assert.rejects(completion, /Symbol changed.*90802022/);
  assert.deepEqual(replacementPlans, []);
  assert.equal(events.filter(([type]) => type === 'execute').length, 1);
});

test('user finishes close recovery immediately when the position is confirmed flat', async () => {
  // Given a reduce-only rejection followed by an authoritative zero position.
  const { options, events } = scenario({ quantities: ['0'] });
  // When the close round reads the confirmed position.
  const result = await runCloseLadderWithPositionRecovery(options);

  // Then the round ends without cancellation or another submission.
  assert.deepEqual(result, { status: 'position_closed' });
  assert.deepEqual(events, [['build', '100'], ['execute'], ['position', '0']]);
});

test('user keeps recovering while each fresh position snapshot proves a real decrease', async () => {
  // Given three rejections followed by strictly decreasing confirmed positions.
  const { options, events } = scenario({
    quantities: ['100', '80', '80', '60', '60', '40'],
    failures: [rejection(), rejection(), rejection()],
  });
  // When the close round rebuilds from each smaller position.
  const result = await runCloseLadderWithPositionRecovery(options);

  // Then all three decreases authorize new plans without cancellation.
  assert.equal(result.done, 3);
  assert.deepEqual(events.filter(([type]) => type === 'build'), [
    ['build', '100'], ['build', '80'], ['build', '60'], ['build', '40'],
  ]);
  assert.equal(events.filter(([type]) => type === 'replace').length, 0);
  assert.equal(events.filter(([type]) => type === 'wait').length, 3);
});

test('user can replace conflicting close orders once at an unchanged position', async () => {
  // Given a rejection and an unchanged position before and after the recovery wait.
  const { options, events } = scenario({ quantities: ['100', '100', '100'] });
  // When the close round runs its scoped replacement workflow.
  const result = await runCloseLadderWithPositionRecovery(options);

  // Then one replacement and its readiness wait precede a rebuilt plan.
  assert.equal(result.done, 3);
  assert.deepEqual(events, [
    ['build', '100'], ['execute'], ['position', '100'], ['wait'], ['position', '100'],
    ['build', '100'], ['replace'], ['wait'], ['position', '100'], ['build', '100'], ['execute'],
  ]);
});

test('user stops after replacement when a repeated rejection shows no position progress', async () => {
  // Given a second reduce-only rejection after one replacement at the same quantity.
  const { options, events } = scenario({
    quantities: ['100', '100', '100', '100', '100'],
    failures: [rejection(), rejection()],
  });
  // When the close round rechecks position progress.
  const completion = runCloseLadderWithPositionRecovery(options);

  // Then the native rejection is preserved without another replacement or outer retry permission.
  await assert.rejects(completion, (error) => {
    assert.match(formatLocalizedText(error.localizedText, 'en'), /position has not decreased/i);
    assert.match(error.message, /90802022/);
    assert.equal(error.continuousRecoveryKind, undefined);
    return true;
  });
  assert.equal(events.filter(([type]) => type === 'replace').length, 1);
  assert.equal(events.filter(([type]) => type === 'execute').length, 2);
});

test('user can replace close orders again only after a confirmed position decrease', async () => {
  // Given a replacement followed by a real decrease and another unchanged rejection.
  const { options, events } = scenario({
    quantities: ['100', '100', '100', '100', '80', '80', '80', '80'],
    failures: [rejection(), rejection(), rejection()],
  });
  // When the close round continues its progress-guarded recovery.
  const result = await runCloseLadderWithPositionRecovery(options);

  // Then the smaller position authorizes the second replacement and matching plan quantity.
  assert.equal(result.done, 3);
  assert.equal(events.filter(([type]) => type === 'replace').length, 2);
  assert.deepEqual(events.filter(([type]) => type === 'build'), [
    ['build', '100'], ['build', '100'], ['build', '100'],
    ['build', '80'], ['build', '80'], ['build', '80'],
  ]);
});

test('user keeps closing the larger position when opening orders fill during the recovery wait', async () => {
  // Given a reduce-only rejection and the user's opening orders growing the position from 100 to 101.
  const { options, events } = scenario({ quantities: ['100', '101'], domQty: '200' });

  // When the close round rechecks the authoritative quantity.
  const result = await runCloseLadderWithPositionRecovery(options);

  // Then it reports the growth and submits a plan for 101 without cancelling anything.
  assert.equal(result.done, 3);
  assert.deepEqual(events.filter(([type]) => type === 'increase'), [['increase', '100', '101']]);
  assert.deepEqual(events.filter(([type]) => type === 'build'), [['build', '200'], ['build', '101']]);
  assert.equal(events.filter(([type]) => type === 'replace').length, 0);
  assert.equal(events.filter(([type]) => type === 'execute').length, 2);
});

test('user gets one more replacement after the position grows and stops when it then stays unchanged', async () => {
  // Given a spent replacement at 100, growth to 110, and three more rejections at an unchanged 110.
  const { options, events } = scenario({
    quantities: ['100', '100', '100', '110', '110', '110', '110', '110', '110', '110'],
    failures: [rejection(), rejection(), rejection(), rejection()],
    domQty: '200',
  });

  // When recovery runs until the position stops changing.
  const completion = runCloseLadderWithPositionRecovery(options);

  // Then growth rebuilds once without cancelling, grants one replacement at 110, and stops after it.
  await assert.rejects(completion, (error) => {
    assert.match(formatLocalizedText(error.localizedText, 'en'), /position has not decreased/);
    return true;
  });
  assert.deepEqual(events.filter(([type]) => type === 'increase'), [['increase', '100', '110']]);
  assert.equal(events.filter(([type]) => type === 'replace').length, 2);
  assert.equal(events.filter(([type]) => type === 'execute').length, 4);
});

test('user stops recovery when position reads alternate between two quantities', async () => {
  // Given a replacement at 100 and later reads switching between 95 and the earlier 100.
  const { options, events } = scenario({
    quantities: ['100', '100', '95', '95', '100'],
    failures: [rejection(), rejection()],
  });

  // When the second rejection rereads the earlier, higher quantity.
  const completion = runCloseLadderWithPositionRecovery(options);

  // Then the return to 100 is not growth and the no-progress rule ends the round.
  await assert.rejects(completion, (error) => {
    assert.match(formatLocalizedText(error.localizedText, 'en'), /position has not decreased/);
    return true;
  });
  assert.equal(events.filter(([type]) => type === 'increase').length, 0);
  assert.equal(events.filter(([type]) => type === 'replace').length, 1);
  assert.equal(events.filter(([type]) => type === 'execute').length, 2);
});

test('user spends a replacement when the position rebounds below its earlier high', async () => {
  // Given a decrease from 100 to 80, then a second rejection with the position back at 90.
  const { options, events } = scenario({
    quantities: ['100', '80', '90', '90', '90'],
    failures: [rejection(), rejection()],
  });

  // When the second rejection rechecks the position.
  const result = await runCloseLadderWithPositionRecovery(options);

  // Then 90 is not growth: recovery replaces once at 90 and the next submission completes.
  assert.equal(result.done, 3);
  assert.equal(events.filter(([type]) => type === 'increase').length, 0);
  assert.deepEqual(events.filter(([type]) => type === 'build'), [
    ['build', '100'], ['build', '80'], ['build', '90'], ['build', '90'],
  ]);
  assert.equal(events.filter(([type]) => type === 'replace').length, 1);
});

test('user stops close recovery when scoped cancellation is unconfirmed', async () => {
  // Given an unchanged position and an unconfirmed scoped-cancellation result.
  const { options, events } = scenario({
    quantities: ['100', '100'],
    replaceResult: { ok: false, status: 'row_cancel_failed', message: 'Cancellation unconfirmed' },
  });
  // When the close round attempts its allowed replacement.
  const completion = runCloseLadderWithPositionRecovery(options);

  // Then the cancellation reason ends the round before another submission.
  await assert.rejects(completion, /Cancellation unconfirmed/);
  assert.equal(events.filter(([type]) => type === 'execute').length, 1);
});

test('user stops close recovery when the authoritative position cannot be read', async () => {
  // Given a position adapter failure carrying an unrelated continuous retry classification.
  const { options, events } = scenario({ quantities: [] });
  options.readPositionQty = async () => {
    throw Object.assign(new Error('Position unavailable'), {
      continuousRecoveryKind: 'position_state_not_ready', safeNoSubmit: true,
    });
  };
  // When the close round reads the position after a reduce-only rejection.
  const completion = runCloseLadderWithPositionRecovery(options);

  // Then the error loses outer retry permission and cannot authorize another submission.
  await assert.rejects(completion, (error) => {
    assert.match(error.message, /Position unavailable/);
    assert.equal(error.continuousRecoveryKind, undefined);
    assert.equal(error.safeNoSubmit, undefined);
    return true;
  });
  assert.equal(events.filter(([type]) => type === 'execute').length, 1);
});

test('user stops after an unknown submission during reduce-only recovery', async () => {
  // Given a genuine position decrease followed by an unconfirmed submission outcome.
  const unknown = Object.assign(new Error('Submission unconfirmed'), { continuousRecoveryKind: 'submit_unconfirmed' });
  const { options } = scenario({ quantities: ['100', '80'], failures: [rejection(), unknown] });
  // When the rebuilt plan executes under reduce-only recovery.
  const completion = runCloseLadderWithPositionRecovery(options);

  // Then the uncertain outcome stays terminal for continuous mode.
  await assert.rejects(completion, (error) => {
    assert.match(error.message, /Submission unconfirmed/);
    assert.equal(error.continuousRecoveryKind, undefined);
    return true;
  });
});

test('user cannot trigger capacity cancellation after reduce-only recovery has started', async () => {
  // Given a reduce-only conflict followed by a maximum-open-orders rejection.
  const { options, events } = scenario({ quantities: ['100', '80'] });
  const executions = [];
  options.executePlan = async (_plan, { recovering }) => {
    executions.push(recovering);
    if (!recovering) throw rejection();
    throw Object.assign(new Error('Maximum open orders (90802025)'), {
      safeNoSubmit: true, binanceCode: 90802025, ladderFailureKind: 'max_open_orders',
    });
  };
  // When the round retries the smaller position with recovery active.
  const completion = runCloseLadderWithPositionRecovery(options);

  // Then the executor receives the recovery flag and no capacity replacement is authorized.
  await assert.rejects(completion, (error) => {
    assert.match(error.message, /90802025/);
    assert.equal(error.continuousRecoveryKind, undefined);
    return true;
  });
  assert.deepEqual(executions, [false, true]);
  assert.equal(events.filter(([type]) => type === 'replace').length, 0);
});

test('user can stop close recovery during its cooldown', async () => {
  // Given a reduce-only rejection and a user stop delivered during the recovery wait.
  const stopped = Object.assign(new Error('Stopped'), { name: 'LadderStoppedError' });
  const { options, events } = scenario({ quantities: ['100'], onWait: (signal) => signal.abort(stopped) });
  // When the close round observes the stop signal.
  const completion = runCloseLadderWithPositionRecovery(options);

  // Then the original stop error propagates before another position read or side effect.
  await assert.rejects(completion, (error) => error === stopped);
  assert.deepEqual(events, [['build', '100'], ['execute'], ['position', '100'], ['wait']]);
});

test('user stops close recovery when the symbol changes during the wait', async () => {
  // Given a symbol change while the rejected close round waits for readiness.
  let changed = false;
  const { options, events } = scenario({ quantities: ['100'], onWait: () => { changed = true; } });
  options.assertContext = () => { if (changed) throw new Error('Symbol changed'); };
  // When the close round revalidates its captured context.
  const completion = runCloseLadderWithPositionRecovery(options);

  // Then the symbol change is terminal before any replacement.
  await assert.rejects(completion, /Symbol changed/);
  assert.equal(events.filter(([type]) => type === 'replace').length, 0);
});

test('user cannot recover a reduce-only conflict from toast text alone', async () => {
  // Given a reduce-only message without a confirmed safe native response.
  const error = new Error('Reduce-only rejected (90802022)');
  const { options, events } = scenario({ quantities: [], failures: [error] });
  // When the close round handles that failure.
  const completion = runCloseLadderWithPositionRecovery(options);

  // Then the same error propagates without a position read or cancellation.
  await assert.rejects(completion, (actual) => actual === error);
  assert.deepEqual(events, [['build', '100'], ['execute']]);
});

test('user caps a recovery plan by both fresh closeable quantity and the confirmed position', () => {
  // Given exact DOM/API quantity pairs and two missing or malformed inputs.
  const pairs = [['60', '80'], ['100', '80'], ['1.000000000000000002', '1.000000000000000001'], ['0', '80']];
  const invalidPairs = [[null, '80'], ['100', 'invalid']];

  // When valid quantities are capped and invalid quantities are prepared for validation.
  const quantities = pairs.map(([dom, api]) => capCloseLadderBaseQty(dom, api));
  const invalidActions = invalidPairs.map(([dom, api]) => () => capCloseLadderBaseQty(dom, api));

  // Then the smaller exact quantity wins and missing DOM evidence never falls back to the API amount.
  assert.deepEqual(quantities, ['60', '80', '1.000000000000000001', '0']);
  invalidActions.forEach((action) => assert.throws(action, /quantity/i));
});

for (const { name, quantities, replacements, waits, plannedQuantities } of [
  { name: 'during the initial recovery wait', quantities: ['100', '0'], replacements: 0, waits: 1, plannedQuantities: ['100'] },
  { name: 'after the scoped replacement', quantities: ['100', '100', '0'], replacements: 1, waits: 2, plannedQuantities: ['100', '100'] },
]) {
  test(`user finishes the close round when the position becomes flat ${name}`, async () => {
    // Given a reduce-only rejection and authoritative position reads that become zero.
    const { options, events } = scenario({ quantities });

    // When the close round performs its allowed recovery steps.
    const result = await runCloseLadderWithPositionRecovery(options);

    // Then the flat result ends recovery without executing another order plan.
    assert.deepEqual(result, { status: 'position_closed' });
    assert.equal(events.filter(([type]) => type === 'execute').length, 1);
    assert.equal(events.filter(([type]) => type === 'replace').length, replacements);
    assert.equal(events.filter(([type]) => type === 'wait').length, waits);
    assert.deepEqual(events.filter(([type]) => type === 'build').map(([, qty]) => qty), plannedQuantities);
  });
}

test('user completes an ordinary close round without reading or replacing positions', async () => {
  // Given a first plan that succeeds and no recovery position reads.
  const { options, events } = scenario({ quantities: [], failures: [] });
  delete options.signal;

  // When the close round executes without a stop signal or rejection.
  const result = await runCloseLadderWithPositionRecovery(options);

  // Then the original plan and exact execution result are returned without recovery work.
  assert.deepEqual(result, { plan: { spec: { mode: 'CLOSE' }, baseQty: '100' }, done: 3 });
  assert.deepEqual(events, [['build', '100'], ['execute']]);
});

test('user stops reduce-only recovery when the position adapter returns an unread quantity', async () => {
  // Given a confirmed rejection and a position read that returns no authoritative quantity.
  const { options, events } = scenario({ quantities: [null] });

  // When recovery tries to establish its position baseline.
  const completion = runCloseLadderWithPositionRecovery(options);

  // Then invalid position evidence is terminal and cannot authorize waiting or cancellation.
  await assert.rejects(completion, (error) => {
    assert.equal(error.name, 'CloseLadderRecoveryError');
    assert.match(error.message, /Invalid confirmed position quantity/);
    assert.match(error.message, /90802022/);
    assert.equal(error.continuousRecoveryKind, undefined);
    return true;
  });
  assert.equal(events.filter(([type]) => type === 'execute').length, 1);
  assert.equal(events.filter(([type]) => type === 'replace').length, 0);
  assert.equal(events.filter(([type]) => type === 'wait').length, 0);
});

test('user keeps closing the larger position when it grows after a replacement', async () => {
  // Given unchanged position evidence authorizing one replacement followed by growth to 101.
  const { options, events } = scenario({ quantities: ['100', '100', '101'], domQty: '200' });

  // When the post-replacement position is revalidated.
  const result = await runCloseLadderWithPositionRecovery(options);

  // Then the next submission is planned for 101.
  assert.equal(result.done, 3);
  assert.deepEqual(events.filter(([type]) => type === 'increase'), [['increase', '100', '101']]);
  assert.equal(events.filter(([type]) => type === 'replace').length, 1);
  assert.deepEqual(events.filter(([type]) => type === 'build'), [
    ['build', '200'], ['build', '100'], ['build', '101'],
  ]);
});

function contextChange(kind) {
  return Object.assign(new Error(`${kind} during recovery`), { continuousRecoveryKind: kind });
}

for (const kind of ['precision_changed', 'options_changed']) {
  test(`user continues the session on the next round when ${kind} happens during reduce-only recovery`, async () => {
    // Given a rejected close round whose panel settings change while it waits to recheck the position.
    let changed = false;
    const { options, events } = scenario({ quantities: ['100'], onWait: () => { changed = true; } });
    const change = contextChange(kind);
    options.assertContext = () => { if (changed) throw change; };

    // When recovery revalidates the captured context after the wait.
    const completion = runCloseLadderWithPositionRecovery(options);

    // Then the settings change keeps its next-round recovery instead of ending the session, without a replacement.
    await assert.rejects(completion, error => error === change);
    assert.equal(events.filter(([type]) => type === 'replace').length, 0);
  });
}

test('user still ends the session when a recovery step fails with a recoverable kind of its own', async () => {
  // Given a position read during recovery that fails with a kind the outer session could otherwise retry.
  const { options } = scenario({ quantities: [] });
  options.readPositionQty = async () => { throw contextChange('position_quantity_not_ready'); };

  // When reduce-only recovery reads the authoritative position.
  const completion = runCloseLadderWithPositionRecovery(options);

  // Then only panel-setting changes pass through; this failure stays a terminal recovery error.
  await assert.rejects(completion, error => error.name === 'CloseLadderRecoveryError' && error.continuousRecoveryKind === undefined);
});

test('user continues the session on the next round when the recovery rebuild sees changed panel settings', async () => {
  // Given a rejected close round whose rebuild finds the ratio, order count or gap changed.
  const { options, events } = scenario({ quantities: ['100', '99', '99'] });
  const change = contextChange('options_changed');
  options.buildPlan = async (positionQty) => {
    if (positionQty !== null) throw change;
    return { spec: { mode: 'CLOSE' }, baseQty: '100' };
  };

  // When recovery rebuilds the plan from the decreased position.
  const completion = runCloseLadderWithPositionRecovery(options);

  // Then the change keeps its next-round recovery and nothing is replaced.
  await assert.rejects(completion, error => error === change);
  assert.equal(events.filter(([type]) => type === 'replace').length, 0);
});

test('user still ends the session when a replacement fails while the panel settings also change', async () => {
  // Given a replacement at an unchanged position that fails, e.g. with a native dialog still open, while precision changes.
  let changed = false;
  const { options } = scenario({ quantities: ['100', '100'] });
  options.replaceOrders = async () => {
    changed = true;
    return { ok: false, status: 'dialog_not_closed', message: 'Native dialog still open' };
  };
  options.assertContext = () => { if (changed) throw contextChange('precision_changed'); };

  // When recovery evaluates the replacement.
  const completion = runCloseLadderWithPositionRecovery(options);

  // Then the failed replacement decides the outcome and stays terminal.
  await assert.rejects(completion, error => error.name === 'CloseLadderRecoveryError' && /Native dialog still open/.test(error.message));
});

test('user continues the session when the replacement stopped only because the panel settings changed', async () => {
  // Given a replacement that stopped before any unknown cancellation because the ratio, order count or gap changed.
  const change = contextChange('options_changed');
  const { options } = scenario({
    quantities: ['100', '100'],
    replaceResult: { ok: false, status: 'settings_changed', message: change.message, settingsChange: change },
  });

  // When recovery evaluates the replacement.
  const completion = runCloseLadderWithPositionRecovery(options);

  // Then the settings change keeps its next-round recovery.
  await assert.rejects(completion, error => error === change);
});

test('user continues the session when precision changes while the recovered plan is placing orders', async () => {
  // Given a recovered plan whose execution sees a precision change after the position decreased.
  const change = contextChange('precision_changed');
  const { options, events } = scenario({ quantities: ['100', '99'], failures: [rejection(), change] });

  // When recovery executes the rebuilt plan.
  const completion = runCloseLadderWithPositionRecovery(options);

  // Then the change passes through unwrapped and no replacement was spent.
  await assert.rejects(completion, error => error === change);
  assert.equal(events.filter(([type]) => type === 'replace').length, 0);
});

test('user who cancels every order during recovery continues without a second replacement', async () => {
  // Given a confirmed conflict at an unchanged position.
  const { options, events } = scenario({ quantities: ['100', '100'], onWait: () => 'orders_cleared' });

  // When the user's own cancellation cleared the orders while recovery waited.
  const result = await runCloseLadderWithPositionRecovery(options);

  // Then the fresh plan executes at once and nothing is cancelled again.
  assert.equal(result.done, 3);
  assert.deepEqual(events.map(([type]) => type), ['build', 'execute', 'position', 'wait', 'position', 'build', 'execute']);
});
