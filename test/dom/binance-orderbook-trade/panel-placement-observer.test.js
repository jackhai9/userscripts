import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { createPanelPlacementObserver } from '../../../src/binance-orderbook-trade/dom/panel-placement-observer.js';
import { findTradePanelInsertionPoint } from '../../../src/binance-orderbook-trade/dom/trade-form.js';

const form = `<section id="native-form"><header><div id="quick">Leverage</div>
  <div id="mode-row"><div><div id="position-direction">
  <div role="tab">Open</div><div role="tab">Close</div>
  </div></div></div></header></section>`;

function createHost(t, html = '') {
  const dom = new JSDOM(`<body>${html}</body>`);
  t.after(() => dom.window.close());
  const { document } = dom.window;
  dom.window.HTMLElement.prototype.getBoundingClientRect = () => { throw new Error('Structural observation must not read layout'); };
  let ready = 0;
  let insertionQueries = 0;
  const querySelector = document.querySelector.bind(document);
  document.querySelector = selector => {
    if (selector === '#position-direction') insertionQueries += 1;
    return querySelector(selector);
  };
  const timers = new Map();
  let nextTimer = 0;
  const controller = createPanelPlacementObserver(document, {
    panelId: 'owned-panel', onReady() { ready += 1; },
    waitLimitMs: 15000,
    setTimeout(callback, delay) { nextTimer += 1; timers.set(nextTimer, { callback, delay }); return nextTimer; },
    clearTimeout(id) { timers.delete(id); },
  });
  t.after(() => controller.stop());
  return {
    document, controller, timers,
    get ready() { return ready; },
    get insertionQueries() { return insertionQueries; },
    expireWait() {
      const pending = [...timers.entries()];
      timers.clear();
      for (const [, { callback }] of pending) callback();
    },
  };
}

test('user gets one placement signal when the native form mounts after unrelated market updates', async t => {
  // Given the page has market rows and a script panel but no native placement anchor.
  const host = createHost(t, '<div id="market"></div><div id="owned-panel"><button>Order</button></div>');
  host.controller.wait();

  // When market rows and script-owned controls mutate before the native header mounts.
  host.document.getElementById('market').innerHTML = '<button>Market menu</button><span>81.5</span>';
  host.document.getElementById('owned-panel').innerHTML = '<button>New order control</button>';
  host.document.getElementById('owned-panel').append(host.document.createElement('div'));
  await Promise.resolve();

  // Then unrelated and script-owned changes neither query the native form nor read layout.
  assert.equal(host.ready, 0);
  assert.equal(host.insertionQueries, 0);

  // When the native header arrives as one committed subtree.
  host.document.body.insertAdjacentHTML('beforeend', form);
  await Promise.resolve();

  // Then the real structural contract produces one ready signal.
  assert.equal(host.ready, 1);
});

test('user waits for the complete native insertion contract including its leading controls and mode labels', async t => {
  // Given the native header lacks both its leading controls and a recognized close label.
  const host = createHost(t, form);
  host.document.getElementById('quick').remove();
  const closeTab = host.document.querySelector('[role="tab"]:last-child');
  closeTab.textContent = 'Loading';
  host.controller.wait();

  // When the native mode label settles while the leading controls remain absent.
  closeTab.textContent = 'Close';
  await Promise.resolve();

  // Then an incomplete header still cannot schedule placement.
  assert.equal(host.ready, 0);

  // When the host restores the leading controls in the same header.
  host.document.querySelector('header').insertAdjacentHTML('afterbegin', '<div>Leverage</div>');
  await Promise.resolve();

  // Then the complete contract schedules placement exactly once.
  assert.equal(host.ready, 1);
});

function placePanel(host) {
  const point = findTradePanelInsertionPoint(host.document);
  const panel = host.document.createElement('div');
  panel.id = 'owned-panel';
  point.parent.insertBefore(panel, point.before);
  host.controller.watch(panel);
  return panel;
}

test('user gets the panel placed again when React replaces the header around it', async t => {
  // Given the panel sits in the native header and its placement is watched
  const host = createHost(t, form);
  const panel = placePanel(host);

  // When React unmounts the whole form, taking the panel with it
  host.document.getElementById('native-form').remove();
  await Promise.resolve();

  // Then one render is requested to put the panel back
  assert.equal(panel.isConnected, false);
  assert.equal(host.ready, 1);
});

test('user gets the panel placed again when React replaces the mode row it sits before', async t => {
  // Given the panel sits before the native mode row
  const host = createHost(t, form);
  placePanel(host);

  // When React swaps the row for a new one in the same header
  const row = host.document.getElementById('mode-row');
  row.replaceWith(row.cloneNode(true));
  await Promise.resolve();

  // Then one render is requested to move the panel before the new row
  assert.equal(host.ready, 1);
});

test('user page does no placement work for form updates, tooltips or updates inside the panel', async t => {
  // Given the panel is placed and watched
  const host = createHost(t, form);
  const panel = placePanel(host);
  const queriesAfterPlacement = host.insertionQueries;

  // When the form updates inside its rows, the page adds a tooltip to <body>, the panel rebuilds its
  // content, and the header adds a row after the mode row
  host.document.getElementById('position-direction').append(host.document.createElement('div'));
  host.document.body.insertAdjacentHTML('beforeend', '<div role="tooltip">Tip</div>');
  panel.innerHTML = '<button>Long</button>';
  host.document.querySelector('header').append(host.document.createElement('div'));
  await Promise.resolve();

  // Then the panel stays in place and no render is requested, without reading layout or the form
  assert.equal(host.ready, 0);
  assert.equal(host.insertionQueries, queriesAfterPlacement);
});

test('user page stops watching a placed panel on cleanup', async t => {
  // Given a watched panel
  const host = createHost(t, form);
  placePanel(host);

  // When cleanup runs before React replaces the form
  host.controller.stop();
  host.document.getElementById('native-form').remove();
  await Promise.resolve();

  // Then no render is requested
  assert.equal(host.ready, 0);
});

test('user receives no placement work after cleanup and can wait again in a later visible lifecycle', async t => {
  // Given placement observation is waiting for the first native header.
  const host = createHost(t);
  host.controller.wait();

  // When cleanup precedes a late native mount.
  host.controller.stop();
  host.document.body.insertAdjacentHTML('beforeend', form);
  await Promise.resolve();

  // Then the stopped observer cannot publish work into the inactive lifecycle.
  assert.equal(host.ready, 0);

  // When a later lifecycle waits for another missing header and the host commits it.
  host.document.getElementById('native-form').remove();
  host.controller.wait();
  host.document.body.insertAdjacentHTML('beforeend', form);
  await Promise.resolve();

  // Then only the new lifecycle receives one placement signal.
  assert.equal(host.ready, 1);
});

test('user sees placement when React settles the mode label text in place', async t => {
  // Given the native header is mounted but its close tab still shows a loading label.
  const host = createHost(t, form);
  const closeLabel = host.document.querySelector('[role="tab"]:last-child').firstChild;
  closeLabel.data = 'Loading';
  host.controller.wait();
  await Promise.resolve();
  const queriesBefore = host.insertionQueries;

  // When market text elsewhere updates and React then writes the label's text node.
  host.document.body.insertAdjacentHTML('afterbegin', '<span id="price">81.5</span>');
  await Promise.resolve();
  host.document.getElementById('price').firstChild.data = '81.6';
  await Promise.resolve();
  assert.equal(host.insertionQueries, queriesBefore);
  closeLabel.data = 'Close';
  await Promise.resolve();

  // Then only the mode-label text change completes the contract and schedules placement.
  assert.equal(host.ready, 1);
});

test('user page stops document observation after the wait limit and resumes only in a new lifecycle', async t => {
  // Given a page whose native form never satisfies the placement contract, such as one-way mode.
  const host = createHost(t);
  host.controller.wait();
  assert.equal(host.timers.size, 1);
  assert.equal([...host.timers.values()][0].delay, 15000);

  // When the wait limit elapses and later failed renders ask to wait again.
  host.expireWait();
  host.controller.wait();
  host.document.body.insertAdjacentHTML('beforeend', form);
  await Promise.resolve();

  // Then the expired episode neither re-arms observation nor reacts to the late form.
  assert.equal(host.ready, 0);
  assert.equal(host.timers.size, 0);

  // When the page is hidden and shown again, starting a new placement lifecycle.
  host.controller.stop();
  host.document.getElementById('native-form').remove();
  host.controller.wait();
  host.document.body.insertAdjacentHTML('beforeend', form);
  await Promise.resolve();

  // Then the new lifecycle observes the native mount within its own limit.
  assert.equal(host.ready, 1);
  assert.equal(host.timers.size, 1);
});

test('user releases the wait limit timer once placement succeeds', async t => {
  // Given a pending placement episode.
  const host = createHost(t, form);
  host.controller.wait();

  // When the panel is positioned.
  placePanel(host);

  // Then no expiry remains scheduled for the finished episode.
  assert.equal(host.timers.size, 0);
});
