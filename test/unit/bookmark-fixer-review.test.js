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
const SCAN_HTML = await readFile(new URL('./scan.html', EXT_DIR), 'utf8');
const SCAN_JS = await readFile(new URL('./scan.js', EXT_DIR), 'utf8');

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

test('user can ignore filtered http_only bookmarks, see them in the Ignored tab across refresh, and unignore them back', async (t) => {
  // Given two http_only bookmarks and one normal ok bookmark in the Keep tab.
  const bookmarks = createBookmarksApi([
    { id: '40', parentId: '1', index: 0, title: 'Old HTTP 1', url: 'http://laogu.example/', syncing: true },
    { id: '41', parentId: '1', index: 1, title: 'Old HTTP 2', url: 'http://melogin.example/', syncing: true },
    { id: '42', parentId: '1', index: 2, title: 'Normal HTTPS', url: 'https://normal.example/', syncing: true },
  ]);
  const storage = createStorage({
    latest_review_session: {
      batchId: 'b5',
      source: 'scan',
      createdAt: Date.now(),
      items: [
        { bookmarkId: '40', url: 'http://laogu.example/', status: 200, classification: 'alive', reason: 'http_only', recommendation: 'keep' },
        { bookmarkId: '41', url: 'http://melogin.example/', status: 200, classification: 'alive', reason: 'http_only', recommendation: 'keep' },
        { bookmarkId: '42', url: 'https://normal.example/', status: 200, classification: 'alive', reason: 'ok', recommendation: 'keep' },
      ],
    },
  });

  // When the user filters by http_only and clicks Ignore visible (2).
  const view1 = await mountReview(t, { storage, bookmarks });
  const doc1 = view1.dom.window.document;
  const reasonSelect = doc1.querySelector('#reason-filter');
  reasonSelect.value = 'http_only';
  reasonSelect.dispatchEvent(new view1.dom.window.Event('change'));
  assert.match(doc1.querySelector('#btn-ignore-filtered').textContent, /2/);
  doc1.querySelector('#btn-ignore-filtered').click();
  await waitUntil(() => doc1.querySelector('[data-tab="ignored"] .badge')?.textContent === '2', 'ignored tab updated with 2 bookmarks');

  // Then only the normal bookmark stays in Keep, both http_only bookmarks appear in the Ignored tab, and no Chrome bookmark was deleted.
  assert.deepEqual(bookmarks.removed, []);
  assert.deepEqual(Object.keys(storage.store.get('ignored_bookmarks') || {}).sort(), ['40', '41']);
  assert.deepEqual(storage.store.get('latest_review_session').items.map((i) => i.bookmarkId), ['42']);

  // When the user refreshes the page directly into the Ignored tab and unignores one bookmark.
  const view2 = await mountReview(t, { search: '?tab=ignored', storage, bookmarks });
  const doc2 = view2.dom.window.document;
  assert.equal(doc2.querySelector('[data-tab="ignored"]')?.classList.contains('active'), true);
  assert.equal(doc2.querySelectorAll('#tbody tr').length, 2);
  doc2.querySelector('#tbody .row-ignore-btn').click();
  await waitUntil(() => doc2.querySelector('[data-tab="ignored"] .badge')?.textContent === '1', 'one bookmark unignored in UI');

  // Then the unignored bookmark returns to Keep while the other remains ignored.
  assert.equal(Object.keys(storage.store.get('ignored_bookmarks') || {}).length, 1);
  assert.equal(doc2.querySelector('[data-tab="keep"] .badge')?.textContent, '2');
});

test('user sees future scans skip ignored nodes without network requests while rescanning URL-changed nodes', async (t) => {
  // Given three live bookmarks: #50 ignored with matching URL, #51 ignored with an old URL (now edited), #52 normal, plus stale #99 in ignore list.
  const bookmarks = createBookmarksApi([
    { id: '50', parentId: '1', index: 0, title: 'Ignored Stable', url: 'http://stable.example/', syncing: true },
    { id: '51', parentId: '1', index: 1, title: 'URL Edited', url: 'https://edited-new.example/', syncing: true },
    { id: '52', parentId: '1', index: 2, title: 'Normal Site', url: 'https://normal.example/', syncing: true },
  ]);
  const storage = createStorage({
    ignored_bookmarks: {
      50: { bookmarkId: '50', url: 'http://stable.example/', reason: 'http_only', ignoredAt: 1000 },
      51: { bookmarkId: '51', url: 'http://old-url.example/', reason: 'http_only', ignoredAt: 1000 },
      99: { bookmarkId: '99', url: 'http://deleted.example/', reason: 'http_only', ignoredAt: 1000 },
    },
  });
  const dom = new JSDOM(SCAN_HTML, { url: 'chrome-extension://ext-id/scan.html' });
  t.after(() => dom.window.close());
  const scannedUrls = [];
  const replacedUrls = [];
  const fakeWindow = new Proxy(dom.window, {
    get(target, prop) {
      if (prop === 'location') return { replace: (u) => replacedUrls.push(u) };
      const value = target[prop];
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const context = {
    window: fakeWindow,
    document: dom.window.document,
    navigator: { language: 'zh-CN' },
    AbortController,
    console,
    setTimeout,
    clearTimeout,
    chrome: {
      storage: { local: storage.api },
      bookmarks: bookmarks.api,
      runtime: {
        getManifest: () => MANIFEST,
        getURL: (p) => `chrome-extension://ext-id/${p}`,
      },
    },
    async scanBookmarks(nodes, onProgress) {
      const out = [];
      for (let i = 0; i < nodes.length; i += 1) {
        scannedUrls.push(nodes[i].url);
        const res = { ...nodes[i], status: 200, classification: 'alive', reason: 'ok', recommendation: 'keep' };
        out.push(res);
        onProgress(i + 1, nodes.length, res);
      }
      return out;
    },
  };

  // When the scan page runs.
  vm.runInNewContext(I18N_SOURCE, context, { filename: fileURLToPath(new URL('./i18n.js', EXT_DIR)) });
  vm.runInNewContext(SCAN_JS, context, { filename: fileURLToPath(new URL('./scan.js', EXT_DIR)) });
  await waitUntil(() => replacedUrls.length === 1, 'scan completed and navigated to review');

  // Then #50 was skipped with zero scan call, #51 (edited URL) and #52 were scanned, and stale entries (#51, #99) were pruned.
  assert.deepEqual(scannedUrls, ['https://edited-new.example/', 'https://normal.example/']);
  assert.deepEqual(Object.keys(storage.store.get('ignored_bookmarks')), ['50']);
  assert.equal(dom.window.document.querySelector('#stat-skipped').textContent, '1');
  assert.deepEqual(storage.store.get('latest_review_session').items.map((i) => i.bookmarkId), ['51', '52']);
});

test('user can open the ignored bookmarks list from popup even when no review cache exists', async (t) => {
  // Given only ignored_bookmarks is stored (no latest_review_session).
  const storage = createStorage({
    ignored_bookmarks: {
      60: { bookmarkId: '60', url: 'http://router.local/', reason: 'http_only', ignoredAt: Date.now() },
      61: { bookmarkId: '61', url: 'http://nas.local/', reason: 'http_only', ignoredAt: Date.now() },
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

  // When the popup initializes and the user clicks Manage ignored bookmarks.
  vm.runInNewContext(I18N_SOURCE, context, { filename: fileURLToPath(new URL('./i18n.js', EXT_DIR)) });
  vm.runInNewContext(POPUP_JS, context, { filename: fileURLToPath(new URL('./popup.js', EXT_DIR)) });
  await waitUntil(() => dom.window.document.querySelector('#ignored-section').style.display === '', 'ignored section shown');
  assert.match(dom.window.document.querySelector('#btn-open-ignored').textContent, /2/);
  dom.window.document.querySelector('#btn-open-ignored').click();

  // Then Chrome opens review.html directly on the Ignored tab.
  assert.deepEqual(createdTabs, ['chrome-extension://ext-id/review.html?tab=ignored']);
});
