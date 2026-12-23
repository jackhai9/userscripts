import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const EXT_DIR = new URL('../../scripts/bookmark-fixer-extension/', import.meta.url);
const MANIFEST = JSON.parse(await readFile(new URL('./manifest.json', EXT_DIR), 'utf8'));
const I18N_SOURCE = await readFile(new URL('./i18n.js', EXT_DIR), 'utf8');
const REVIEW_HTML = await readFile(new URL('./review.html', EXT_DIR), 'utf8');
const REVIEW_JS = await readFile(new URL('./review.js', EXT_DIR), 'utf8');
const POPUP_HTML = await readFile(new URL('./popup.html', EXT_DIR), 'utf8');
const POPUP_JS = await readFile(new URL('./popup.js', EXT_DIR), 'utf8');

async function waitUntil(predicate, label) {
  for (let turn = 0; turn < 200; turn += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  throw new Error(`Condition not reached: ${label}`);
}

function createStorage(initial = {}) {
  const store = new Map(Object.entries(structuredClone(initial)));
  return {
    store,
    api: {
      async get(keys) {
        if (keys === null || keys === undefined) {
          return Object.fromEntries([...store.entries()].map(([k, v]) => [k, structuredClone(v)]));
        }
        const list = Array.isArray(keys) ? keys : [keys];
        const out = {};
        for (const key of list) {
          if (store.has(key)) out[key] = structuredClone(store.get(key));
        }
        return out;
      },
      async set(values) {
        for (const [k, v] of Object.entries(values)) store.set(k, structuredClone(v));
      },
      async remove(keys) {
        const list = Array.isArray(keys) ? keys : [keys];
        for (const key of list) store.delete(key);
      },
    },
  };
}

function createBookmarksApi(initialNodes) {
  const byId = new Map(initialNodes.map((n) => [n.id, { ...n }]));
  const updated = [];
  const removed = [];
  return {
    byId,
    updated,
    removed,
    api: {
      async getTree() {
        return [{
          id: '0',
          title: '',
          children: [{
            id: '1',
            title: 'Bookmarks Bar',
            children: [...byId.values()].map((n) => ({ ...n })),
          }],
        }];
      },
      async get(id) {
        return byId.has(id) ? [{ ...byId.get(id) }] : [];
      },
      async update(id, changes) {
        const node = byId.get(id);
        if (!node) throw new Error('missing');
        Object.assign(node, changes);
        updated.push({ id, ...changes });
        return { ...node };
      },
      async remove(id) {
        byId.delete(id);
        removed.push(id);
      },
    },
  };
}

async function mountReview(t, {
  search = '?source=scan&batch=b1',
  storage,
  bookmarks,
  checkUrl = async () => ({ status: 200, classification: 'alive', reason: 'ok', recommendation: 'keep', final_url: '' }),
  confirmAnswers = [true],
}) {
  const dom = new JSDOM(REVIEW_HTML, { url: `chrome-extension://ext-id/review.html${search}` });
  t.after(() => dom.window.close());
  const confirms = [];
  const alerts = [];
  const listeners = new Set();
  const chrome = {
    storage: { local: storage.api },
    bookmarks: bookmarks.api,
    runtime: {
      getManifest: () => MANIFEST,
      getURL: (p) => `chrome-extension://ext-id/${p}`,
    },
    downloads: {
      onChanged: {
        addListener: (fn) => listeners.add(fn),
        removeListener: (fn) => listeners.delete(fn),
      },
      async download() {
        setImmediate(() => {
          for (const fn of listeners) fn({ id: 1, state: { current: 'complete' } });
        });
        return 1;
      },
    },
  };
  const context = {
    window: dom.window,
    document: dom.window.document,
    location: dom.window.location,
    navigator: { language: 'zh-CN' },
    URL,
    URLSearchParams,
    Blob,
    console,
    setTimeout,
    clearTimeout,
    chrome,
    checkUrl,
    confirm(msg) {
      confirms.push(msg);
      return confirmAnswers.length ? confirmAnswers.shift() : true;
    },
    alert(msg) {
      alerts.push(msg);
    },
  };
  context.URL.createObjectURL = () => 'blob:test';
  context.URL.revokeObjectURL = () => {};

  vm.runInNewContext(I18N_SOURCE, context, { filename: fileURLToPath(new URL('./i18n.js', EXT_DIR)) });
  vm.runInNewContext(REVIEW_JS, context, { filename: fileURLToPath(new URL('./review.js', EXT_DIR)) });
  await waitUntil(() => dom.window.document.querySelectorAll('#tabs .tab').length > 0, 'review tabs rendered');
  return { dom, confirms, alerts };
}

test('user keeps review results across refresh, sees clickable URLs and reasons, and never deletes another tab by accident', async (t) => {
  // Given a persisted scan session containing one HTTPS upgrade, one dead 404, one SPA 404 review, and one stale deleted bookmark.
  const bookmarks = createBookmarksApi([
    { id: '10', parentId: '1', index: 0, title: 'Upgrade Me', url: 'http://clean.example/doc', syncing: true },
    { id: '11', parentId: '1', index: 1, title: 'Dead Page', url: 'https://dead.example/404', syncing: true },
    { id: '12', parentId: '1', index: 2, title: 'SPA Doc', url: 'https://spa.example/guide', syncing: true },
  ]);
  const storage = createStorage({
    latest_review_session: {
      batchId: 'b1',
      source: 'scan',
      createdAt: Date.now(),
      items: [
        { bookmarkId: '10', url: 'http://clean.example/doc', https_url: 'https://clean.example/doc', status: 200, classification: 'alive', reason: 'ok', recommendation: 'upgrade_https' },
        { bookmarkId: '11', url: 'https://dead.example/404', status: 404, classification: 'dead', reason: 'http_404', recommendation: 'delete' },
        { bookmarkId: '12', url: 'https://spa.example/guide', status: 404, classification: 'uncertain', reason: 'http_404_spa_shell', recommendation: 'review' },
        { bookmarkId: '99', url: 'https://already-removed.example/', status: 404, classification: 'dead', reason: 'http_404', recommendation: 'delete' },
      ],
    },
  });

  // When the user opens the review page (landing on the HTTPS Upgrade tab) and clicks Execute.
  const view1 = await mountReview(t, { storage, bookmarks });
  const doc1 = view1.dom.window.document;
  const upgradeLink = doc1.querySelector('#tbody a.url-link');
  assert.equal(upgradeLink?.getAttribute('href'), 'http://clean.example/doc');
  assert.equal(upgradeLink?.getAttribute('target'), '_blank');
  assert.match(doc1.querySelector('#btn-exec').textContent, /1/);
  doc1.querySelector('#btn-exec').click();
  await waitUntil(() => bookmarks.updated.length === 1 && doc1.querySelector('#summary').textContent.includes('完成'), 'HTTPS upgrade completed');

  // Then only the active HTTPS Upgrade tab item was updated; the dead link in the Delete tab was NOT deleted.
  assert.deepEqual(bookmarks.updated, [{ id: '10', url: 'https://clean.example/doc' }]);
  assert.deepEqual(bookmarks.removed, []);
  assert.deepEqual(storage.store.get('latest_review_session').items.map((i) => i.bookmarkId), ['11', '12']);

  // When the user refreshes the review page afterwards and inspects the Delete and Uncertain tabs.
  const view2 = await mountReview(t, { storage, bookmarks });
  const doc2 = view2.dom.window.document;

  // Then remaining items survive refresh, Delete tab defaults to unselected (0), and status/reason is shown and filterable.
  assert.equal(doc2.querySelector('[data-tab="delete"]')?.classList.contains('active'), true);
  assert.equal(doc2.querySelector('#tbody input[type="checkbox"]').checked, false);
  assert.equal(doc2.querySelector('#btn-exec').disabled, true);
  assert.equal(doc2.querySelector('#tbody .reason-code').textContent, '404');
  doc2.querySelector('[data-tab="review"]').click();
  assert.equal(doc2.querySelector('#tbody .reason-code').textContent, '404 · http_404_spa_shell');
  assert.deepEqual([...doc2.querySelectorAll('#reason-filter option')].map((o) => o.value), ['', 'http_404_spa_shell']);
});

test('user can recheck a visible uncertain bookmark in place and persist its updated status', async (t) => {
  // Given one timed-out bookmark in the Uncertain tab that now answers HTTP 200 on recheck.
  const bookmarks = createBookmarksApi([
    { id: '20', parentId: '1', index: 0, title: 'Recovered Site', url: 'https://recovered.example/page', syncing: true },
  ]);
  const storage = createStorage({
    latest_review_session: {
      batchId: 'b2',
      source: 'scan',
      createdAt: Date.now(),
      items: [
        { bookmarkId: '20', url: 'https://recovered.example/page', status: 'timeout', classification: 'uncertain', reason: 'timeout', recommendation: 'review' },
      ],
    },
  });
  const view = await mountReview(t, {
    storage,
    bookmarks,
    checkUrl: async (url) => ({
      status: 200, final_url: url, classification: 'alive', reason: 'ok', recommendation: 'keep',
    }),
  });
  const { document } = view.dom.window;
  assert.equal(document.querySelector('#tbody .reason-code').textContent, 'timeout');

  // When the user clicks the row Recheck button.
  document.querySelector('#tbody .row-recheck-btn').click();
  await waitUntil(() => storage.store.get('latest_review_session').items[0].recommendation === 'keep', 'recheck persisted');

  // Then the bookmark moves to Keep and the persisted session records the fresh result.
  assert.equal(document.querySelector('[data-tab="review"]'), null);
  assert.equal(document.querySelector('[data-tab="keep"]')?.classList.contains('active'), true);
  assert.equal(storage.store.get('latest_review_session').items[0].reason, 'ok');
});

test('user sees a resume button in popup when a saved review session exists', async (t) => {
  // Given a saved review session in extension storage with 1 delete and 2 uncertain items.
  const storage = createStorage({
    latest_review_session: {
      batchId: 'b3',
      source: 'scan',
      createdAt: Date.now(),
      items: [
        { bookmarkId: '1', recommendation: 'delete' },
        { bookmarkId: '2', recommendation: 'review' },
        { bookmarkId: '3', recommendation: 'review' },
        { bookmarkId: '4', recommendation: 'keep' },
      ],
    },
  });
  const dom = new JSDOM(POPUP_HTML, { url: 'chrome-extension://ext-id/popup.html' });
  t.after(() => dom.window.close());
  const createdTabs = [];
  const context = {
    window: dom.window,
    document: dom.window.document,
    navigator: { language: 'zh-CN' },
    console,
    setTimeout,
    clearTimeout,
    chrome: {
      storage: { local: storage.api },
      runtime: {
        getManifest: () => MANIFEST,
        getURL: (p) => `chrome-extension://ext-id/${p}`,
      },
      tabs: { create: (opts) => createdTabs.push(opts.url) },
    },
  };

  // When the popup initializes and the user clicks Resume.
  vm.runInNewContext(I18N_SOURCE, context, { filename: fileURLToPath(new URL('./i18n.js', EXT_DIR)) });
  vm.runInNewContext(POPUP_JS, context, { filename: fileURLToPath(new URL('./popup.js', EXT_DIR)) });
  await waitUntil(() => dom.window.document.querySelector('#resume-section').style.display === '', 'resume section shown');
  dom.window.document.querySelector('#btn-resume').click();

  // Then the resume button reports the actionable count and Chrome opens the saved review session tab.
  assert.match(dom.window.document.querySelector('#btn-resume').textContent, /3/);
  assert.deepEqual(createdTabs, ['chrome-extension://ext-id/review.html?source=scan&batch=b3']);
});

test('user can manually delete a single bookmark from the HTTPS Upgrade tab and recheck drops externally deleted bookmarks', async (t) => {
  // Given two bookmarks in the HTTPS Upgrade tab, one of which the user later removes outside the extension.
  const bookmarks = createBookmarksApi([
    { id: '30', parentId: '1', index: 0, title: 'Parked Domain', url: 'http://parked.example/', syncing: true },
    { id: '31', parentId: '1', index: 1, title: 'Externally Deleted', url: 'http://gone-in-chrome.example/', syncing: true },
  ]);
  const storage = createStorage({
    latest_review_session: {
      batchId: 'b4',
      source: 'scan',
      createdAt: Date.now(),
      items: [
        { bookmarkId: '30', url: 'http://parked.example/', https_url: 'https://parked.example/', status: 200, classification: 'alive', reason: 'ok', recommendation: 'upgrade_https' },
        { bookmarkId: '31', url: 'http://gone-in-chrome.example/', https_url: 'https://gone-in-chrome.example/', status: 200, classification: 'alive', reason: 'ok', recommendation: 'upgrade_https' },
      ],
    },
  });
  const view = await mountReview(t, { storage, bookmarks, confirmAnswers: [true] });
  const { document } = view.dom.window;

  // When the user clicks the row Delete button on the first bookmark and confirms.
  document.querySelectorAll('#tbody .row-delete-btn')[0].click();
  await waitUntil(() => bookmarks.removed.includes('30') && document.querySelectorAll('#tbody tr').length === 1, 'single row deleted');

  // Then that bookmark is deleted from Chrome and dropped from the persisted session.
  assert.deepEqual(bookmarks.removed, ['30']);
  assert.deepEqual(storage.store.get('latest_review_session').items.map((i) => i.bookmarkId), ['31']);

  // When the remaining bookmark is removed directly in Chrome and the user clicks Recheck on its row.
  bookmarks.byId.delete('31');
  document.querySelector('#tbody .row-recheck-btn').click();
  await waitUntil(() => document.querySelectorAll('#tbody tr').length === 0, 'externally removed bookmark dropped on recheck');

  // Then recheck clears it from the review list and persisted storage instead of keeping a ghost row.
  assert.equal(storage.store.has('latest_review_session'), false);
  assert.match(document.querySelector('#summary').textContent, /1 条已在 Chrome 中删除/);
});

test('user can reload the unpacked extension directly from the popup button', async (t) => {
  // Given the extension popup with a runtime.reload API.
  const storage = createStorage();
  const dom = new JSDOM(POPUP_HTML, { url: 'chrome-extension://ext-id/popup.html' });
  t.after(() => dom.window.close());
  let reloadCalls = 0;
  const context = {
    window: dom.window,
    document: dom.window.document,
    navigator: { language: 'zh-CN' },
    console,
    setTimeout,
    clearTimeout,
    chrome: {
      storage: { local: storage.api },
      runtime: {
        getManifest: () => MANIFEST,
        getURL: (p) => `chrome-extension://ext-id/${p}`,
        reload() { reloadCalls += 1; },
      },
      tabs: { create() {} },
    },
  };

  // When the popup loads and the user clicks the Reload extension button.
  vm.runInNewContext(I18N_SOURCE, context, { filename: fileURLToPath(new URL('./i18n.js', EXT_DIR)) });
  vm.runInNewContext(POPUP_JS, context, { filename: fileURLToPath(new URL('./popup.js', EXT_DIR)) });
  await waitUntil(() => dom.window.document.querySelector('#btn-reload-ext').textContent === '重载扩展', 'reload button localized');
  dom.window.document.querySelector('#btn-reload-ext').click();

  // Then Chrome runtime.reload is invoked once.
  assert.equal(reloadCalls, 1);
});
