/* review.js — review persisted scan/TSV results, recheck in place, execute per-tab safely, restore */

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

const TAG_CLASS = {
  delete: 'tag-delete',
  upgrade_https: 'tag-upgrade',
  review: 'tag-review',
  keep: 'tag-keep',
  ignored: 'tag-ignored',
};
const TAB_ORDER = ['upgrade_https', 'delete', 'review', 'keep', 'ignored'];
const TAB_LABELS = {
  upgrade_https: 'review.tab_upgrade',
  delete: 'review.tab_delete',
  review: 'review.tab_review',
  keep: 'review.tab_keep',
  ignored: 'review.tab_ignored',
};
const ACTIONABLE = new Set(['upgrade_https', 'delete', 'review']);
const VALID_RESTORE_ACTIONS = new Set(['upgrade', 'delete']);
const RECHECK_CONCURRENCY = 10;

let allItems = [];
let ignoredItems = [];
let unmatched = [];
let currentTab = '';
let requestedTab = '';
let currentReasonFilter = '';
let executing = false;
let rechecking = false;
let batchId = '';
let dataSource = '';
let sessionCreatedAt = 0;
let persistTimer = null;

// ── Init ──

(async () => {
  await initI18n();
  const params = new URLSearchParams(location.search);
  batchId = params.get('batch') || '';
  dataSource = params.get('source') || '';
  requestedTab = params.get('tab') || '';
  if (params.get('mode') === 'restore') {
    await initRestore();
  } else if (dataSource === 'tsv') {
    await initReviewFromTsv();
  } else {
    await initReviewFromSession();
  }
})();

function defaultSelectedFor(recommendation, isManaged, isSyncing) {
  // Only lossless HTTPS upgrades are pre-selected. Delete and Uncertain require explicit opt-in
  // after viewing that tab, preventing accidental deletion while viewing another tab.
  return !isManaged && isSyncing && recommendation === 'upgrade_https';
}

function serializeIgnoredMap() {
  const map = {};
  for (const item of ignoredItems) {
    map[item.bookmark.id] = {
      ...item.tsv,
      bookmarkId: item.bookmark.id,
      url: item.bookmark.url,
      title: item.bookmark.title,
      folderPath: item.folderPath,
      recommendation: item.previousRecommendation || 'keep',
      ignoredAt: item.ignoredAt || Date.now(),
    };
  }
  return map;
}

async function saveIgnoredBookmarksNow() {
  const map = serializeIgnoredMap();
  try {
    if (Object.keys(map).length === 0) {
      await chrome.storage.local.remove('ignored_bookmarks');
    } else {
      await chrome.storage.local.set({ ignored_bookmarks: map });
    }
  } catch (e) {
    console.error('Failed to persist ignored bookmarks:', e);
  }
}

async function loadAndReconcileIgnored(liveById, folderPaths, rawIgnored) {
  ignoredItems = [];
  const source = rawIgnored && typeof rawIgnored === 'object' ? rawIgnored : {};
  const cleanedMap = {};
  let pruned = false;

  for (const [id, entry] of Object.entries(source)) {
    const live = liveById.get(id);
    if (!live || !entry || live.url !== entry.url) {
      pruned = true;
      continue;
    }
    cleanedMap[id] = entry;
    const isManaged = live.unmodifiable === 'managed';
    ignoredItems.push({
      bookmark: live,
      tsv: entry,
      folderPath: folderPaths.get(live.parentId) || entry.folderPath || '',
      recommendation: 'ignored',
      previousRecommendation: entry.recommendation && entry.recommendation !== 'ignored' ? entry.recommendation : 'keep',
      ignoredAt: entry.ignoredAt || 0,
      selected: false,
      managed: isManaged,
      syncing: live.syncing,
    });
  }

  ignoredItems.sort((a, b) => (b.ignoredAt || 0) - (a.ignoredAt || 0));
  if (pruned) {
    await saveIgnoredBookmarksNow();
  }
  return cleanedMap;
}

function serializeSessionItems() {
  return allItems.map((item) => ({
    ...item.tsv,
    bookmarkId: item.bookmark.id,
    parentId: item.bookmark.parentId,
    index: item.bookmark.index,
    title: item.bookmark.title,
    url: item.bookmark.url,
    folderPath: item.folderPath,
    syncing: item.syncing,
    unmodifiable: item.bookmark.unmodifiable,
    recommendation: item.recommendation,
    selected: Boolean(item.selected),
  }));
}

async function saveReviewSessionNow() {
  clearTimeout(persistTimer);
  persistTimer = null;
  const session = {
    batchId: batchId || `session-${Date.now()}`,
    source: dataSource || 'scan',
    createdAt: sessionCreatedAt || Date.now(),
    items: serializeSessionItems(),
  };
  try {
    if (session.items.length === 0) {
      await chrome.storage.local.remove('latest_review_session');
    } else {
      await chrome.storage.local.set({ latest_review_session: session });
    }
  } catch (e) {
    console.error('Failed to persist review session:', e);
  }
}

function scheduleSaveReviewSession() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => { saveReviewSessionNow(); }, 250);
}

// ── Review from TSV import (persists matched result as latest_review_session) ──

async function initReviewFromTsv() {
  let tsvRows = null;
  if (batchId) {
    const storageKey = `tsv_data_${batchId}`;
    const stored = await chrome.storage.local.get(storageKey);
    tsvRows = stored[storageKey] || null;
    if (tsvRows) await chrome.storage.local.remove(storageKey).catch(() => {});
  }
  if (!tsvRows || tsvRows.length === 0) {
    // Refreshing an already-imported TSV review page falls back to the persisted session.
    return initReviewFromSession();
  }

  $('h1 span').textContent = t('review.matching', { count: tsvRows.length });

  const [tree, ignoredStored] = await Promise.all([
    chrome.bookmarks.getTree(),
    chrome.storage.local.get('ignored_bookmarks').catch(() => ({})),
  ]);
  const flatBookmarks = flattenTree(tree);
  const liveById = new Map(flatBookmarks.map((bm) => [bm.id, bm]));
  const urlMap = new Map();
  for (const bm of flatBookmarks) {
    if (!bm.url) continue;
    if (!urlMap.has(bm.url)) urlMap.set(bm.url, []);
    urlMap.get(bm.url).push(bm);
  }
  const folderPaths = buildFolderPaths(tree);
  const ignoredMap = await loadAndReconcileIgnored(liveById, folderPaths, ignoredStored.ignored_bookmarks);
  const seenBookmarkIds = new Set();

  for (const row of tsvRows) {
    const url = row.url;
    if (!url) continue;
    const bookmarks = urlMap.get(url);
    if (!bookmarks || bookmarks.length === 0) {
      unmatched.push(row);
      continue;
    }
    for (const bm of bookmarks) {
      if (seenBookmarkIds.has(bm.id)) continue;
      seenBookmarkIds.add(bm.id);
      if (ignoredMap[bm.id] && ignoredMap[bm.id].url === bm.url) continue;
      const rec = row.recommendation || 'keep';
      const isManaged = bm.unmodifiable === 'managed';
      const isSyncing = bm.syncing === true;
      allItems.push({
        bookmark: bm,
        tsv: row,
        folderPath: folderPaths.get(bm.parentId) || '',
        recommendation: rec,
        selected: defaultSelectedFor(rec, isManaged, isSyncing),
        managed: isManaged,
        syncing: bm.syncing,
      });
    }
  }

  sessionCreatedAt = Date.now();
  await saveReviewSessionNow();

  if (unmatched.length > 0) {
    const box = $('#unmatched-box');
    box.style.display = '';
    $('#unmatched-count').textContent = unmatched.length;
    $('#unmatched-list').innerHTML = unmatched.map((r) => `<div>${escapeHTML(r.url)}</div>`).join('');
    box.addEventListener('click', () => box.classList.toggle('expanded'));
  }

  $('h1 span').textContent = t('review.matched', { matched: allItems.length, unmatched: unmatched.length });
  finishReviewInit();
}

// ── Review from persisted scan/review session (survives page refresh & tab reopen) ──

async function initReviewFromSession() {
  const keys = ['latest_review_session', 'ignored_bookmarks'];
  const legacyKey = batchId ? `scan_data_${batchId}` : null;
  if (legacyKey) keys.push(legacyKey);

  const [stored, tree] = await Promise.all([
    chrome.storage.local.get(keys),
    chrome.bookmarks.getTree(),
  ]);
  const liveById = new Map(flattenTree(tree).map((bm) => [bm.id, bm]));
  const folderPaths = buildFolderPaths(tree);
  const ignoredMap = await loadAndReconcileIgnored(liveById, folderPaths, stored.ignored_bookmarks);

  let session = stored.latest_review_session || null;

  // Migrate legacy one-shot scan_data_<batch> if present and newer/matching.
  if (legacyKey && Array.isArray(stored[legacyKey]) && stored[legacyKey].length > 0) {
    session = {
      batchId,
      source: 'scan',
      createdAt: Date.now(),
      items: stored[legacyKey],
    };
    await chrome.storage.local.remove(legacyKey).catch(() => {});
  }

  const hasSessionItems = Boolean(session && Array.isArray(session.items) && session.items.length > 0);
  if (!hasSessionItems && ignoredItems.length === 0) {
    $('h1 span').textContent = dataSource === 'tsv' ? t('review.no_tsv') : t('review.no_scan_data');
    return;
  }

  if (hasSessionItems) {
    batchId = session.batchId || batchId;
    dataSource = session.source || dataSource || 'scan';
    sessionCreatedAt = session.createdAt || Date.now();
    $('h1 span').textContent = t('review.loading_scan', { count: session.items.length });

    let reconciledAway = 0;
    for (const item of session.items) {
      if (item.classification === 'skipped') continue;
      const live = item.bookmarkId ? liveById.get(item.bookmarkId) : null;
      if (!live || live.url !== item.url) {
        reconciledAway++;
        continue;
      }
      if (ignoredMap[live.id] && ignoredMap[live.id].url === live.url) {
        reconciledAway++;
        continue;
      }
      const rec = item.recommendation || 'keep';
      const isManaged = live.unmodifiable === 'managed';
      const isSyncing = live.syncing === true;
      const hasSavedSelection = typeof item.selected === 'boolean';
      const selected = isManaged
        ? false
        : hasSavedSelection
          ? item.selected
          : defaultSelectedFor(rec, isManaged, isSyncing);

      allItems.push({
        bookmark: live,
        tsv: item,
        folderPath: folderPaths.get(live.parentId) || item.folderPath || '',
        recommendation: rec,
        selected,
        managed: isManaged,
        syncing: live.syncing,
      });
    }

    if (reconciledAway > 0 || (legacyKey && stored[legacyKey])) {
      await saveReviewSessionNow();
    }
  }

  $('h1 span').textContent = t('review.bookmarks_to_review', { count: allItems.length });
  finishReviewInit();
}

function finishReviewInit() {
  buildTabs();
  const hasTab = (key) => (key === 'ignored' ? ignoredItems.length > 0 : allItems.some((i) => i.recommendation === key));
  const initialTab = (requestedTab && TAB_ORDER.includes(requestedTab) && hasTab(requestedTab))
    ? requestedTab
    : TAB_ORDER.find(hasTab);
  if (initialTab) switchTab(initialTab);
  else {
    renderReasonFilter();
    renderTable();
    updateSelectedCount();
  }
  bindControls();
}

// ── Restore mode ──

async function initRestore() {
  if (!batchId) {
    $('h1 span').textContent = t('review.no_batch');
    return;
  }
  const storageKey = `restore_log_${batchId}`;
  const stored = await chrome.storage.local.get(storageKey);
  const log = stored[storageKey];
  if (!log || log.length === 0) {
    $('h1 span').textContent = t('review.no_restore_log');
    return;
  }

  const validEntries = [];
  const invalidCount = { missing: 0, badAction: 0 };
  for (const entry of log) {
    if (entry.status !== 'ok') continue;
    if (!entry.id || !entry.oldUrl || !entry.action) { invalidCount.missing++; continue; }
    if (!VALID_RESTORE_ACTIONS.has(entry.action)) { invalidCount.badAction++; continue; }
    if (entry.action === 'upgrade' && !entry.newUrl) { invalidCount.missing++; continue; }
    if (entry.action === 'delete' && !entry.parentId) { invalidCount.missing++; continue; }
    try {
      const oldParsed = new URL(entry.oldUrl);
      if (oldParsed.protocol !== 'http:' && oldParsed.protocol !== 'https:') { invalidCount.badAction++; continue; }
      if (entry.newUrl) {
        const newParsed = new URL(entry.newUrl);
        if (newParsed.protocol !== 'http:' && newParsed.protocol !== 'https:') { invalidCount.badAction++; continue; }
      }
    } catch { invalidCount.missing++; continue; }
    validEntries.push(entry);
  }

  const restoreBox = $('#restore-box');
  restoreBox.style.display = '';
  let info = t('review.restore_mode', { count: validEntries.length });
  if (invalidCount.missing > 0 || invalidCount.badAction > 0) {
    info += ' ' + t('review.restore_skipped', { missing: invalidCount.missing, badAction: invalidCount.badAction });
  }
  restoreBox.textContent = info;

  if (validEntries.length === 0) {
    $('h1 span').textContent = t('review.no_valid_entries');
    return;
  }

  $('h1 span').textContent = t('review.restore_title');
  $('#toolbar').style.display = 'none';
  $('#tabs').style.display = 'none';

  const tbody = $('#tbody');
  tbody.innerHTML = '';
  for (const entry of validEntries) {
    const tr = document.createElement('tr');
    const tdCb = document.createElement('td');
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.checked = true;
    tdCb.appendChild(cb);
    const tdTitle = document.createElement('td'); tdTitle.textContent = entry.title || '';
    const tdUrl = document.createElement('td'); tdUrl.className = 'url-cell'; tdUrl.title = entry.oldUrl || '';
    tdUrl.appendChild(createUrlDisplayNode(entry.oldUrl || ''));
    const tdAction = document.createElement('td'); tdAction.className = 'folder-cell'; tdAction.textContent = entry.action;
    const tdId = document.createElement('td'); tdId.textContent = entry.id;
    const tdTag = document.createElement('td');
    const span = document.createElement('span');
    span.className = `tag tag-${entry.action === 'delete' ? 'delete' : 'upgrade'}`;
    span.textContent = t('review.undo_label', { action: entry.action });
    tdTag.appendChild(span);
    tr.append(tdCb, tdTitle, tdUrl, tdAction, tdId, tdTag);
    tbody.appendChild(tr);
  }

  $('#btn-exec').textContent = t('review.restore_btn');
  $('#btn-exec').disabled = false;
  $('#btn-exec').addEventListener('click', () => executeRestore(validEntries, storageKey));
}

async function executeRestore(entries, restoreStorageKey) {
  if (executing) return;

  const lockCheck = await chrome.storage.local.get(['pending_changelog', 'pending_restore_journal', 'executing_batch']);
  if (lockCheck.pending_changelog || lockCheck.pending_restore_journal || lockCheck.executing_batch) {
    alert(t('review.lock_error'));
    return;
  }

  executing = true;
  const btn = $('#btn-exec'); btn.disabled = true;
  const bar = $('#progress-bar');
  const summary = $('#summary');
  summary.textContent = t('review.restoring');

  const checkboxes = $$('#tbody input[type="checkbox"]');
  const selected = entries.filter((_, i) => checkboxes[i] && checkboxes[i].checked);
  const deletes = selected.filter((e) => e.action === 'delete').sort((a, b) => (a.index || 0) - (b.index || 0));
  const upgrades = selected.filter((e) => e.action === 'upgrade');
  const ops = [...upgrades, ...deletes];

  const restoreJournal = ops.map((entry) => ({ ...entry, restoreStatus: 'pending', restoreError: null }));

  try {
    await chrome.storage.local.set({ pending_restore_journal: restoreJournal, executing_batch: { batchId: batchId || 'restore', since: Date.now() } });
  } catch (e) {
    summary.textContent = t('review.restore_journal_error', { message: e.message });
    summary.className = 'summary error'; btn.disabled = false; executing = false; return;
  }

  let done = 0, ok = 0, fail = 0, journalStale = false;

  for (const jEntry of restoreJournal) {
    try {
      if (jEntry.action === 'upgrade') {
        const current = await chrome.bookmarks.get(jEntry.id);
        if (!current || current.length === 0) {
          jEntry.restoreStatus = 'skipped'; jEntry.restoreError = 'bookmark no longer exists';
          done++; bar.style.width = `${(done / ops.length) * 100}%`;
          journalStale = !(await persistJournal('pending_restore_journal', restoreJournal)) || journalStale; continue;
        }
        if (current[0].url !== jEntry.newUrl) {
          jEntry.restoreStatus = 'skipped'; jEntry.restoreError = `URL already changed`;
          done++; bar.style.width = `${(done / ops.length) * 100}%`;
          journalStale = !(await persistJournal('pending_restore_journal', restoreJournal)) || journalStale; continue;
        }
        await chrome.bookmarks.update(jEntry.id, { url: jEntry.oldUrl });
      } else if (jEntry.action === 'delete') {
        const existing = await chrome.bookmarks.search({ url: jEntry.oldUrl });
        const alreadyRestored = existing.some((b) => b.parentId === jEntry.parentId && b.title === jEntry.title);
        if (alreadyRestored) {
          jEntry.restoreStatus = 'skipped'; jEntry.restoreError = 'bookmark already exists';
          done++; bar.style.width = `${(done / ops.length) * 100}%`;
          journalStale = !(await persistJournal('pending_restore_journal', restoreJournal)) || journalStale; continue;
        }
        await chrome.bookmarks.create({ parentId: jEntry.parentId, index: jEntry.index, title: jEntry.title, url: jEntry.oldUrl });
      }
      jEntry.restoreStatus = 'ok'; ok++;
    } catch (e) {
      jEntry.restoreStatus = 'error'; jEntry.restoreError = e.message; fail++;
      console.error('Restore failed:', jEntry, e);
    }
    done++; bar.style.width = `${(done / ops.length) * 100}%`;
    journalStale = !(await persistJournal('pending_restore_journal', restoreJournal)) || journalStale;
    if (done % 10 === 0) await yieldUI();
  }

  const keysToRemove = ['pending_restore_journal', 'executing_batch'];
  if (restoreStorageKey && fail === 0) keysToRemove.push(restoreStorageKey);
  await chrome.storage.local.remove(keysToRemove).catch(() => {});
  let msg = t('review.restore_complete', { ok, fail, skipped: ops.length - ok - fail });
  if (journalStale) msg += t('review.restore_journal_warning');
  summary.textContent = msg;
  summary.className = (fail > 0 || journalStale) ? 'summary error' : 'summary';
  executing = false;
}

// ── Tree utilities ──

function flattenTree(nodes) {
  const result = [];
  function walk(children) {
    for (const node of children) {
      if (node.url) result.push(node);
      if (node.children) walk(node.children);
    }
  }
  for (const root of nodes) { if (root.children) walk(root.children); }
  return result;
}

function buildFolderPaths(tree) {
  const paths = new Map();
  function walk(node, path) {
    const currentPath = node.title ? (path ? `${path}/${node.title}` : node.title) : path;
    paths.set(node.id, currentPath);
    if (node.children) { for (const child of node.children) walk(child, currentPath); }
  }
  for (const root of tree) walk(root, '');
  return paths;
}

// ── Tabs & filtering ──

function getItemsForTab(tab) {
  if (tab === 'ignored') return ignoredItems;
  return allItems.filter((i) => i.recommendation === tab);
}

function buildTabs() {
  const counts = {};
  for (const item of allItems) counts[item.recommendation] = (counts[item.recommendation] || 0) + 1;
  if (ignoredItems.length > 0) counts.ignored = ignoredItems.length;
  const tabsEl = $('#tabs');
  tabsEl.innerHTML = '';
  for (const key of TAB_ORDER) {
    if (!counts[key]) continue;
    const btn = document.createElement('button');
    btn.className = 'tab'; btn.dataset.tab = key;
    btn.innerHTML = `${t(TAB_LABELS[key])} <span class="badge">${counts[key]}</span>`;
    btn.addEventListener('click', () => switchTab(key));
    tabsEl.appendChild(btn);
  }
  if (currentTab && !counts[currentTab]) {
    currentTab = TAB_ORDER.find((key) => counts[key] > 0) || '';
  }
  $$('.tab').forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === currentTab));
}

function switchTab(tab) {
  currentTab = tab;
  currentReasonFilter = '';
  $$('.tab').forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === tab));
  renderReasonFilter();
  renderTable();
  updateSelectedCount();
}

function getReasonKey(item) {
  return String(item.tsv.reason || item.tsv.classification || 'unknown');
}

function renderReasonFilter() {
  const select = $('#reason-filter');
  if (!select) return;
  const tabItems = getItemsForTab(currentTab);
  const counts = new Map();
  for (const item of tabItems) {
    const reason = getReasonKey(item);
    counts.set(reason, (counts.get(reason) || 0) + 1);
  }
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (currentReasonFilter && !counts.has(currentReasonFilter)) currentReasonFilter = '';

  select.innerHTML = '';
  const allOpt = document.createElement('option');
  allOpt.value = '';
  allOpt.textContent = t('review.reason_all', { count: tabItems.length });
  select.appendChild(allOpt);

  for (const [reason, count] of sorted) {
    const opt = document.createElement('option');
    opt.value = reason;
    opt.textContent = `${reason} (${count})`;
    select.appendChild(opt);
  }
  select.value = currentReasonFilter;
}

function getVisibleItems() {
  const filter = ($('#filter').value || '').toLowerCase();
  return getItemsForTab(currentTab).filter((item) => {
    if (currentReasonFilter && getReasonKey(item) !== currentReasonFilter) return false;
    if (filter) {
      const hay = `${item.bookmark.title} ${item.bookmark.url} ${item.folderPath} ${item.tsv.status ?? ''} ${item.tsv.reason || ''}`.toLowerCase();
      if (!hay.includes(filter)) return false;
    }
    return true;
  });
}

// ── Table rendering ──

function createUrlDisplayNode(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      const a = document.createElement('a');
      a.className = 'url-link';
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = url;
      return a;
    }
  } catch { /* fall through to plain text */ }
  return document.createTextNode(url);
}

function formatStatusDetail(item) {
  const status = item.tsv.status;
  const reason = item.tsv.reason || item.tsv.classification || '';
  const hasNumericStatus = typeof status === 'number' || (typeof status === 'string' && /^\d{3}$/.test(status));
  if (hasNumericStatus && reason && reason !== `http_${status}`) {
    return `${status} · ${reason}`;
  }
  if (hasNumericStatus) return String(status);
  return reason || String(status || '');
}

function formatStatusTooltip(item) {
  const parts = [formatStatusDetail(item)];
  if (item.tsv.final_url && item.tsv.final_url !== item.bookmark.url) {
    parts.push(`→ ${item.tsv.final_url}`);
  }
  if (item.tsv.https_url && item.recommendation === 'upgrade_https') {
    parts.push(`HTTPS → ${item.tsv.https_url}`);
  } else if (item.tsv.https_status) {
    parts.push(`HTTPS: ${item.tsv.https_status}`);
  }
  return parts.filter(Boolean).join('\n');
}

function renderTable() {
  const tbody = $('#tbody');
  const items = getVisibleItems();

  tbody.innerHTML = '';
  for (const item of items) {
    const tr = document.createElement('tr');
    if (item.managed) tr.className = 'managed';
    const syncLabel = item.syncing === true ? t('review.sync') : item.syncing === false ? t('review.local') : t('review.unknown');
    const recClass = TAG_CLASS[item.recommendation] || 'tag-keep';
    const statusText = formatStatusDetail(item);
    const statusTitle = formatStatusTooltip(item);

    const isIgnoredTab = currentTab === 'ignored';
    const tdCb = document.createElement('td');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.dataset.id = item.bookmark.id;
    cb.checked = Boolean(item.selected);
    cb.disabled = Boolean(isIgnoredTab || item.managed || executing || rechecking);
    cb.addEventListener('change', () => {
      item.selected = cb.checked;
      updateSelectedCount();
      scheduleSaveReviewSession();
    });
    tdCb.appendChild(cb);

    const tdTitle = document.createElement('td');
    tdTitle.className = 'title-cell';
    tdTitle.title = item.bookmark.title || '';
    tdTitle.textContent = truncate(item.bookmark.title || '', 50);

    const tdUrl = document.createElement('td');
    tdUrl.className = 'url-cell';
    tdUrl.title = item.bookmark.url || '';
    tdUrl.appendChild(createUrlDisplayNode(item.bookmark.url || ''));

    const tdFolder = document.createElement('td');
    tdFolder.className = 'folder-cell';
    tdFolder.title = item.folderPath || '';
    tdFolder.textContent = truncate(item.folderPath || '', 30);

    const tdStatus = document.createElement('td');
    tdStatus.className = 'status-cell';
    tdStatus.title = statusTitle;
    const reasonSpan = document.createElement('span');
    reasonSpan.className = 'reason-code';
    reasonSpan.textContent = statusText;
    const syncSpan = document.createElement('span');
    syncSpan.className = 'sync-pill';
    syncSpan.textContent = syncLabel;
    tdStatus.append(reasonSpan, syncSpan);

    const tdAction = document.createElement('td');
    tdAction.className = 'action-cell';
    const recSpan = document.createElement('span');
    recSpan.className = `tag ${recClass}`;
    recSpan.textContent = item.recommendation;
    const recheckBtn = document.createElement('button');
    recheckBtn.type = 'button';
    recheckBtn.className = 'row-recheck-btn';
    recheckBtn.textContent = t('review.recheck_row');
    recheckBtn.disabled = Boolean(executing || rechecking);
    recheckBtn.addEventListener('click', () => recheckItems([item]));
    const ignoreBtn = document.createElement('button');
    ignoreBtn.type = 'button';
    ignoreBtn.className = 'row-ignore-btn';
    ignoreBtn.textContent = isIgnoredTab ? t('review.unignore_row') : t('review.ignore_row');
    ignoreBtn.disabled = Boolean(executing || rechecking);
    ignoreBtn.addEventListener('click', () => (isIgnoredTab ? unignoreItems([item]) : ignoreItems([item])));
    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'row-delete-btn';
    deleteBtn.textContent = t('review.delete_row');
    deleteBtn.disabled = Boolean(item.managed || executing || rechecking);
    deleteBtn.addEventListener('click', () => deleteSingleItem(item));
    tdAction.append(recSpan, recheckBtn, ignoreBtn, deleteBtn);

    tr.append(tdCb, tdTitle, tdUrl, tdFolder, tdStatus, tdAction);
    tbody.appendChild(tr);
  }
}

function updateExecuteButton(selectedInTab) {
  const btn = $('#btn-exec');
  if (!btn) return;
  if (currentTab === 'upgrade_https') {
    btn.textContent = t('review.exec_upgrade', { count: selectedInTab });
  } else if (currentTab === 'delete') {
    btn.textContent = t('review.exec_delete', { count: selectedInTab });
  } else if (currentTab === 'review') {
    btn.textContent = t('review.exec_review', { count: selectedInTab });
  } else {
    btn.textContent = t('review.exec_keep');
  }
  btn.disabled = Boolean(executing || rechecking || !ACTIONABLE.has(currentTab) || selectedInTab === 0);
}

function updateSelectedCount() {
  const visible = getVisibleItems();
  const tabItems = getItemsForTab(currentTab);
  const selectedInTab = currentTab === 'ignored'
    ? 0
    : tabItems.filter((i) => !i.managed && i.selected).length;
  $('#selected-count').textContent = t('review.selected_count', { count: selectedInTab, total: tabItems.length });
  const selectableVisible = currentTab === 'ignored'
    ? []
    : visible.filter((i) => !i.managed && i.syncing === true && i.recommendation !== 'review');
  $('#select-all').checked = selectableVisible.length > 0 && selectableVisible.every((i) => i.selected);
  $('#select-all').disabled = Boolean(executing || rechecking || !['upgrade_https', 'delete'].includes(currentTab));

  const recheckBtn = $('#btn-recheck');
  if (recheckBtn) {
    recheckBtn.textContent = t('review.recheck_filtered', { count: visible.length });
    recheckBtn.disabled = Boolean(executing || rechecking || visible.length === 0);
  }
  const ignoreFilteredBtn = $('#btn-ignore-filtered');
  if (ignoreFilteredBtn) {
    ignoreFilteredBtn.textContent = currentTab === 'ignored'
      ? t('review.unignore_filtered', { count: visible.length })
      : t('review.ignore_filtered', { count: visible.length });
    ignoreFilteredBtn.disabled = Boolean(executing || rechecking || visible.length === 0);
  }
  updateExecuteButton(selectedInTab);
}

// ── Controls ──

function bindControls() {
  $('#select-all').addEventListener('change', (e) => {
    const checked = e.target.checked;
    for (const item of getVisibleItems()) {
      if (item.managed) continue;
      if (checked && item.syncing !== true) continue;
      if (checked && item.recommendation === 'review') continue;
      item.selected = checked;
    }
    renderTable();
    updateSelectedCount();
    scheduleSaveReviewSession();
  });

  let filterTimer;
  $('#filter').addEventListener('input', () => {
    clearTimeout(filterTimer);
    filterTimer = setTimeout(() => { renderTable(); updateSelectedCount(); }, 200);
  });

  $('#reason-filter').addEventListener('change', (e) => {
    currentReasonFilter = e.target.value || '';
    renderTable();
    updateSelectedCount();
  });

  $('#btn-recheck').addEventListener('click', () => recheckItems(getVisibleItems()));
  $('#btn-ignore-filtered').addEventListener('click', () => {
    const visible = getVisibleItems();
    if (currentTab === 'ignored') unignoreItems(visible);
    else ignoreItems(visible);
  });
  $('#btn-exec').addEventListener('click', executeSelected);
}

// ── Persistent ignore / unignore (reversible, skipped on future scans) ──

async function ignoreItems(targets) {
  if (executing || rechecking || !targets || targets.length === 0) return;
  const targetIds = new Set(targets.map((i) => i.bookmark.id));
  const existingIgnoredIds = new Set(ignoredItems.map((i) => i.bookmark.id));
  const now = Date.now();
  let added = 0;

  for (const item of targets) {
    if (existingIgnoredIds.has(item.bookmark.id)) continue;
    existingIgnoredIds.add(item.bookmark.id);
    ignoredItems.unshift({
      bookmark: item.bookmark,
      tsv: { ...item.tsv, recommendation: item.recommendation },
      folderPath: item.folderPath,
      recommendation: 'ignored',
      previousRecommendation: item.recommendation,
      ignoredAt: now,
      selected: false,
      managed: item.managed,
      syncing: item.syncing,
    });
    added++;
  }
  allItems = allItems.filter((i) => !targetIds.has(i.bookmark.id));

  await Promise.all([saveIgnoredBookmarksNow(), saveReviewSessionNow()]);
  $('h1 span').textContent = t('review.bookmarks_to_review', { count: allItems.length });
  buildTabs();
  renderReasonFilter();
  renderTable();
  updateSelectedCount();
  $('#summary').className = 'summary';
  $('#summary').textContent = t('review.ignored_added', { count: added });
}

async function unignoreItems(targets) {
  if (executing || rechecking || !targets || targets.length === 0) return;
  const targetIds = new Set(targets.map((i) => i.bookmark.id));
  const existingActiveIds = new Set(allItems.map((i) => i.bookmark.id));
  let restored = 0;

  for (const item of targets) {
    if (!existingActiveIds.has(item.bookmark.id)) {
      existingActiveIds.add(item.bookmark.id);
      const rec = item.previousRecommendation || 'keep';
      allItems.push({
        bookmark: item.bookmark,
        tsv: { ...item.tsv, recommendation: rec },
        folderPath: item.folderPath,
        recommendation: rec,
        selected: defaultSelectedFor(rec, item.managed, item.syncing === true),
        managed: item.managed,
        syncing: item.syncing,
      });
    }
    restored++;
  }
  ignoredItems = ignoredItems.filter((i) => !targetIds.has(i.bookmark.id));

  await Promise.all([saveIgnoredBookmarksNow(), saveReviewSessionNow()]);
  $('h1 span').textContent = t('review.bookmarks_to_review', { count: allItems.length });
  buildTabs();
  renderReasonFilter();
  renderTable();
  updateSelectedCount();
  $('#summary').className = 'summary';
  $('#summary').textContent = t('review.ignored_removed', { count: restored });
}

// ── Single-row manual delete (available from any tab) ──

async function deleteSingleItem(item) {
  if (executing || rechecking || item.managed) return;
  const title = item.bookmark.title || item.bookmark.url || '';
  if (!confirm(t('review.confirm_delete_row', { title, url: item.bookmark.url || '' }))) return;

  executing = true;
  const summary = $('#summary');
  summary.className = 'summary';
  renderTable();
  updateSelectedCount();

  const dropFromState = async () => {
    const wasIgnored = item.recommendation === 'ignored';
    if (wasIgnored) {
      ignoredItems = ignoredItems.filter((i) => i.bookmark.id !== item.bookmark.id);
      await saveIgnoredBookmarksNow();
    } else {
      allItems = allItems.filter((i) => i.bookmark.id !== item.bookmark.id);
      await saveReviewSessionNow();
    }
  };

  try {
    let existing = [];
    try {
      existing = await chrome.bookmarks.get(item.bookmark.id);
    } catch {
      existing = [];
    }
    if (!existing || existing.length === 0) {
      await dropFromState();
      summary.textContent = t('review.row_already_removed');
    } else {
      await chrome.bookmarks.remove(item.bookmark.id);
      await dropFromState();
      summary.textContent = t('review.row_deleted', { title });
    }
  } catch (e) {
    summary.className = 'summary error';
    summary.textContent = t('common.error', { message: e.message });
  } finally {
    executing = false;
    $('h1 span').textContent = t('review.bookmarks_to_review', { count: allItems.length });
    buildTabs();
    renderReasonFilter();
    renderTable();
    updateSelectedCount();
  }
}

// ── In-place recheck (reconciles live bookmarks first) ──

async function recheckItems(targets) {
  if (executing || rechecking) return;
  if (!targets || targets.length === 0) {
    $('#summary').textContent = t('review.recheck_empty');
    return;
  }

  rechecking = true;
  const fromIgnoredTab = currentTab === 'ignored';
  const bar = $('#progress-bar');
  const summary = $('#summary');
  summary.className = 'summary';
  summary.textContent = t('review.rechecking', { done: 0, total: targets.length });
  bar.style.width = '0%';
  renderTable();
  updateSelectedCount();

  let done = 0;
  let changed = 0;
  let nextIdx = 0;
  const removedIds = new Set();
  const recheckedFromIgnoredIds = new Set();

  async function worker() {
    while (nextIdx < targets.length) {
      const item = targets[nextIdx++];
      let live = null;
      try {
        const found = await chrome.bookmarks.get(item.bookmark.id);
        live = found && found[0] ? found[0] : null;
      } catch {
        live = null;
      }
      if (!live || !live.url) {
        removedIds.add(item.bookmark.id);
        done++;
        bar.style.width = `${(done / targets.length) * 100}%`;
        summary.textContent = t('review.rechecking', { done, total: targets.length });
        continue;
      }
      item.bookmark = live;
      const prevRec = item.recommendation;
      const checked = await checkUrl(live.url);
      item.tsv = { ...item.tsv, ...checked, url: live.url };
      delete item.tsv.redirectDomain;
      item.recommendation = checked.recommendation || 'keep';
      if (fromIgnoredTab) {
        recheckedFromIgnoredIds.add(item.bookmark.id);
        item.selected = defaultSelectedFor(item.recommendation, item.managed, live.syncing === true);
        allItems.push(item);
        changed++;
      } else if (item.recommendation !== prevRec) {
        changed++;
        item.selected = defaultSelectedFor(item.recommendation, item.managed, live.syncing === true);
      }
      done++;
      bar.style.width = `${(done / targets.length) * 100}%`;
      summary.textContent = t('review.rechecking', { done, total: targets.length });
    }
  }

  const workerCount = Math.min(RECHECK_CONCURRENCY, targets.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  if (fromIgnoredTab) {
    ignoredItems = ignoredItems.filter((i) => !removedIds.has(i.bookmark.id) && !recheckedFromIgnoredIds.has(i.bookmark.id));
  } else if (removedIds.size > 0) {
    allItems = allItems.filter((i) => !removedIds.has(i.bookmark.id));
  }

  rechecking = false;
  await Promise.all([
    fromIgnoredTab ? saveIgnoredBookmarksNow() : Promise.resolve(),
    saveReviewSessionNow(),
  ]);
  $('h1 span').textContent = t('review.bookmarks_to_review', { count: allItems.length });
  buildTabs();
  renderReasonFilter();
  renderTable();
  updateSelectedCount();
  summary.textContent = removedIds.size > 0
    ? t('review.recheck_done_removed', { total: targets.length, changed, removed: removedIds.size })
    : t('review.recheck_done', { total: targets.length, changed });
}

// ── Execution engine (scoped strictly to the active tab) ──

async function executeSelected() {
  if (executing || rechecking) return;
  if (!ACTIONABLE.has(currentTab)) {
    alert(t('review.no_actionable'));
    return;
  }

  const selected = allItems.filter((i) => i.recommendation === currentTab && i.selected && !i.managed);
  if (selected.length === 0) {
    alert(t('review.no_actionable'));
    return;
  }

  const upgradeCount = selected.filter((i) => i.recommendation === 'upgrade_https').length;
  const deleteCount = selected.filter((i) => i.recommendation === 'delete').length;
  const reviewCount = selected.filter((i) => i.recommendation === 'review').length;

  let confirmMsg = t('review.confirm_execute', { total: selected.length, upgrade: upgradeCount, delete: deleteCount });
  if (reviewCount > 0) confirmMsg += t('review.confirm_review_count', { count: reviewCount });
  confirmMsg += t('review.confirm_undo');
  if (!confirm(confirmMsg)) return;

  if (reviewCount > 0) {
    if (!confirm(t('review.confirm_review_warning', { count: reviewCount }))) return;
  }

  const lockCheck = await chrome.storage.local.get(['pending_changelog', 'pending_restore_journal', 'executing_batch']);
  if (lockCheck.pending_changelog || lockCheck.pending_restore_journal || lockCheck.executing_batch) {
    alert(t('review.lock_error'));
    return;
  }

  executing = true;
  const btn = $('#btn-exec'); btn.disabled = true;
  const bar = $('#progress-bar');
  const summary = $('#summary');
  summary.className = 'summary';
  summary.textContent = t('review.executing');
  updateSelectedCount();

  const changeLog = selected.map((item) => {
    const action = item.recommendation === 'upgrade_https' ? 'upgrade' : 'delete';
    const newUrl = action === 'upgrade' ? item.tsv.https_url : null;

    if (action === 'upgrade' && newUrl) {
      try {
        const parsed = new URL(newUrl);
        if (parsed.protocol !== 'https:') {
          return { action, id: item.bookmark.id, parentId: item.bookmark.parentId, index: item.bookmark.index, title: item.bookmark.title, oldUrl: item.bookmark.url, newUrl, status: 'skipped', error: `target URL is not https: ${parsed.protocol}` };
        }
      } catch {
        return { action, id: item.bookmark.id, parentId: item.bookmark.parentId, index: item.bookmark.index, title: item.bookmark.title, oldUrl: item.bookmark.url, newUrl, status: 'skipped', error: `invalid target URL: ${newUrl}` };
      }
    }

    return { action, id: item.bookmark.id, parentId: item.bookmark.parentId, index: item.bookmark.index, title: item.bookmark.title, oldUrl: item.bookmark.url, newUrl, status: 'pending', error: null };
  });

  try {
    await chrome.storage.local.set({ pending_changelog: changeLog, executing_batch: { batchId: batchId || 'exec', since: Date.now() } });
  } catch (e) {
    summary.textContent = t('review.changelog_error', { message: e.message });
    summary.className = 'summary error'; executing = false; updateSelectedCount(); return;
  }

  let done = 0, ok = 0, fail = 0, journalStale = false;

  for (const entry of changeLog) {
    if (entry.status !== 'pending') { done++; bar.style.width = `${(done / changeLog.length) * 100}%`; continue; }

    try {
      const current = await chrome.bookmarks.get(entry.id);
      if (!current || current.length === 0) {
        entry.status = 'skipped'; entry.error = 'bookmark no longer exists';
        done++; bar.style.width = `${(done / changeLog.length) * 100}%`;
        journalStale = !(await persistJournal('pending_changelog', changeLog)) || journalStale; continue;
      }
      const bm = current[0];
      if (bm.url !== entry.oldUrl) {
        entry.status = 'skipped'; entry.error = `URL changed since scan`;
        done++; bar.style.width = `${(done / changeLog.length) * 100}%`;
        journalStale = !(await persistJournal('pending_changelog', changeLog)) || journalStale; continue;
      }
      entry.parentId = bm.parentId; entry.index = bm.index; entry.title = bm.title;
    } catch (e) {
      entry.status = 'skipped'; entry.error = `pre-check failed: ${e.message}`;
      done++; bar.style.width = `${(done / changeLog.length) * 100}%`;
      journalStale = !(await persistJournal('pending_changelog', changeLog)) || journalStale; continue;
    }

    try {
      if (entry.action === 'upgrade' && entry.newUrl) { await chrome.bookmarks.update(entry.id, { url: entry.newUrl }); entry.status = 'ok'; }
      else if (entry.action === 'delete') { await chrome.bookmarks.remove(entry.id); entry.status = 'ok'; }
      else { entry.status = 'skipped'; entry.error = 'unsupported action'; }
      if (entry.status === 'ok') ok++;
    } catch (e) { entry.status = 'error'; entry.error = e.message; fail++; }

    done++; bar.style.width = `${(done / changeLog.length) * 100}%`;
    journalStale = !(await persistJournal('pending_changelog', changeLog)) || journalStale;
    if (done % 10 === 0) await yieldUI();
  }

  // Always drop executed items from both UI and persisted review session, even if log download is cancelled.
  const executedIds = new Set(changeLog.filter((e) => e.status === 'ok').map((e) => e.id));
  allItems = allItems.filter((i) => !executedIds.has(i.bookmark.id));
  await saveReviewSessionNow();

  summary.textContent = t('review.saving_log');
  const logBlob = new Blob([JSON.stringify(changeLog, null, 2)], { type: 'application/json' });
  const logUrl = URL.createObjectURL(logBlob);
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const downloadSaved = await waitForDownload(logUrl, `bookmark-changes-${ts}.json`);
  URL.revokeObjectURL(logUrl);

  if (downloadSaved) {
    await chrome.storage.local.remove(['pending_changelog', 'executing_batch']).catch(() => {});
  } else {
    await chrome.storage.local.remove('executing_batch').catch(() => {});
    let msg = t('review.done_download_failed', { ok, fail });
    if (journalStale) msg += t('review.journal_stale_also');
    summary.textContent = msg; summary.className = 'summary error';
    executing = false;
    $('h1 span').textContent = t('review.bookmarks_to_review', { count: allItems.length });
    buildTabs(); renderReasonFilter(); renderTable(); updateSelectedCount();
    return;
  }

  const skipped = changeLog.filter((e) => e.status === 'skipped').length;
  let msg = t('review.done', { ok, fail, skipped });
  if (journalStale) msg += t('review.journal_stale');
  summary.textContent = msg;
  summary.className = (fail > 0 || journalStale) ? 'summary error' : 'summary';

  executing = false;
  $('h1 span').textContent = t('review.bookmarks_to_review', { count: allItems.length });
  buildTabs(); renderReasonFilter(); renderTable(); updateSelectedCount();
}

// ── Journal persistence with heartbeat ──

async function persistJournal(key, data) {
  try {
    await chrome.storage.local.set({ [key]: data, executing_batch: { batchId: batchId || 'active', since: Date.now() } });
    return true;
  } catch (e) { console.error('Journal persist failed:', e); return false; }
}

// ── Download helper ──

function waitForDownload(blobUrl, filename) {
  return new Promise(async (resolve) => {
    let downloadId;
    const timeout = setTimeout(() => { chrome.downloads.onChanged.removeListener(listener); resolve(false); }, 30000);
    function listener(delta) {
      if (delta.id !== downloadId) return;
      if (delta.state) {
        if (delta.state.current === 'complete') { clearTimeout(timeout); chrome.downloads.onChanged.removeListener(listener); resolve(true); }
        else if (delta.state.current === 'interrupted') { clearTimeout(timeout); chrome.downloads.onChanged.removeListener(listener); resolve(false); }
      }
    }
    chrome.downloads.onChanged.addListener(listener);
    try { downloadId = await chrome.downloads.download({ url: blobUrl, filename, saveAs: true }); }
    catch (e) { clearTimeout(timeout); chrome.downloads.onChanged.removeListener(listener); resolve(false); }
  });
}

// ── Helpers ──

function escapeHTML(s) {
  if (!s) return '';
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function truncate(s, len) {
  if (!s) return '';
  return s.length > len ? s.slice(0, len) + '…' : s;
}

function yieldUI() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}
