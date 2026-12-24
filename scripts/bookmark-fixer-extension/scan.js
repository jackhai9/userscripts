/* scan.js — scan flow controller: reads bookmarks, runs checker, shows progress */

const $ = (sel) => document.querySelector(sel);

const stats = { alive: 0, dead: 0, uncertain: 0, skipped: 0 };
let scanStartTime = 0;
let cancelled = false;

(async () => {
  await initI18n();

  // 1. Read all bookmarks and persistent ignore list
  $('h1 span').textContent = t('scan.reading');
  const [tree, stored] = await Promise.all([
    chrome.bookmarks.getTree(),
    chrome.storage.local.get('ignored_bookmarks').catch(() => ({})),
  ]);
  const folderPaths = buildFolderPaths(tree);
  const nodes = flattenToCheckable(tree, folderPaths);

  $('#stat-total').textContent = nodes.length;
  $('h1 span').textContent = t('scan.scanning', { count: nodes.length });

  if (nodes.length === 0) {
    $('h1 span').textContent = t('scan.no_bookmarks');
    return;
  }

  const rawIgnored = stored.ignored_bookmarks && typeof stored.ignored_bookmarks === 'object'
    ? stored.ignored_bookmarks
    : {};
  const liveById = new Map(nodes.map((n) => [n.bookmarkId, n]));
  const cleanedIgnored = {};
  let ignoredPruned = false;
  for (const [id, entry] of Object.entries(rawIgnored)) {
    const live = liveById.get(id);
    if (live && entry && entry.url === live.url) {
      cleanedIgnored[id] = entry;
    } else {
      ignoredPruned = true;
    }
  }
  if (ignoredPruned) {
    await chrome.storage.local.set({ ignored_bookmarks: cleanedIgnored }).catch(() => {});
  }

  const ignoredNodes = [];
  const toScanNodes = [];
  for (const node of nodes) {
    if (cleanedIgnored[node.bookmarkId] && cleanedIgnored[node.bookmarkId].url === node.url) {
      ignoredNodes.push(node);
    } else {
      toScanNodes.push(node);
    }
  }

  // 2. Set up cancellation
  const abortController = new AbortController();
  $('#btn-cancel').addEventListener('click', () => {
    cancelled = true;
    abortController.abort();
    $('#btn-cancel').disabled = true;
    $('#btn-cancel').textContent = t('common.cancelling');
  });

  // 3. Run scan (skipping ignored nodes with zero network requests)
  scanStartTime = Date.now();
  let skippedSoFar = 0;
  for (const node of ignoredNodes) {
    skippedSoFar++;
    onProgress(skippedSoFar, nodes.length, {
      ...node,
      status: 'ignored',
      classification: 'skipped',
      reason: 'ignored',
      final_url: '',
      https_status: '',
      https_upgradable: false,
      https_url: '',
      https_final_url: '',
      recommendation: 'keep',
    });
  }

  const checkedResults = toScanNodes.length > 0
    ? await scanBookmarks(
      toScanNodes,
      (done, _subTotal, result) => onProgress(ignoredNodes.length + done, nodes.length, result),
      abortController.signal,
    )
    : [];

  // 4. Done
  $('#btn-cancel').style.display = 'none';
  const summaryEl = $('#summary');
  summaryEl.style.display = '';
  const elapsed = formatTime(Date.now() - scanStartTime);

  if (cancelled) {
    $('h1 span').textContent = t('scan.cancelled');
    const actualResults = checkedResults.filter((r) => r.classification !== 'skipped' || !r.reason || r.reason !== 'cancelled');
    if (actualResults.length > 0) {
      summaryEl.className = 'summary partial';
      summaryEl.textContent = t('scan.partial', { done: actualResults.length, total: toScanNodes.length, time: elapsed });
      showReviewButton(actualResults);
    } else {
      summaryEl.textContent = t('scan.cancelled_no_results', { time: elapsed });
    }
  } else {
    $('h1 span').textContent = t('scan.complete');
    const actionable = checkedResults.filter((r) => r.recommendation !== 'keep');
    const upgradable = checkedResults.filter((r) => r.recommendation === 'upgrade_https').length;
    if (toScanNodes.length === 0) {
      summaryEl.textContent = t('scan.all_ignored', { ignored: ignoredNodes.length });
    } else if (ignoredNodes.length > 0) {
      summaryEl.textContent = t('scan.summary_with_ignored', {
        checked: checkedResults.length, ignored: ignoredNodes.length, time: elapsed,
        actionable: actionable.length, dead: stats.dead, uncertain: stats.uncertain, upgradable,
      });
    } else {
      summaryEl.textContent = t('scan.summary', {
        total: checkedResults.length, time: elapsed, actionable: actionable.length,
        dead: stats.dead, uncertain: stats.uncertain, upgradable,
      });
    }
    showReviewButton(checkedResults, toScanNodes.length === 0 ? 'ignored' : '');
  }
})();

function onProgress(completed, total, result) {
  if (result.classification in stats) stats[result.classification]++;
  $('#stat-alive').textContent = stats.alive;
  $('#stat-dead').textContent = stats.dead;
  $('#stat-uncertain').textContent = stats.uncertain;
  $('#stat-skipped').textContent = stats.skipped;

  const pct = ((completed / total) * 100).toFixed(1);
  $('#progress-bar').style.width = `${pct}%`;
  $('#progress-count').textContent = `${completed} / ${total}`;

  const elapsed = Date.now() - scanStartTime;
  $('#progress-elapsed').textContent = t('scan.elapsed', { time: formatTime(elapsed) });
  if (completed > 10) {
    const rate = elapsed / completed;
    const remaining = (total - completed) * rate;
    $('#progress-eta').textContent = t('scan.remaining', { time: formatTime(remaining) });
  } else {
    $('#progress-eta').textContent = t('scan.estimating');
  }

  const logEl = $('#log');
  const entry = document.createElement('div');
  entry.className = `log-entry ${result.classification}`;
  const suffix = result.recommendation === 'upgrade_https' ? ' ' + t('scan.https_upgradable') : '';
  entry.textContent = `[${result.classification}] ${result.url} → ${result.reason}${suffix}`;
  logEl.appendChild(entry);
  if (logEl.children.length > 200) logEl.removeChild(logEl.firstChild);
  logEl.scrollTop = logEl.scrollHeight;
}

async function showReviewButton(results, defaultTab = '') {
  const bid = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const session = {
    batchId: bid,
    source: 'scan',
    createdAt: Date.now(),
    items: results,
  };
  try {
    // Clean up legacy per-batch scan/tsv keys so storage stays bounded to the latest session.
    const existing = await chrome.storage.local.get(null);
    const staleKeys = Object.keys(existing).filter((k) => k.startsWith('scan_data_') || k.startsWith('tsv_data_'));
    if (staleKeys.length > 0) await chrome.storage.local.remove(staleKeys).catch(() => {});
    if (results.length > 0) {
      await chrome.storage.local.set({ latest_review_session: session });
    } else {
      await chrome.storage.local.remove('latest_review_session').catch(() => {});
    }
  } catch (e) {
    const summaryEl = $('#summary');
    summaryEl.style.display = '';
    summaryEl.className = 'summary partial';
    summaryEl.textContent = t('scan.save_failed', { message: e.message });
    return;
  }

  const tabParam = defaultTab ? `&tab=${encodeURIComponent(defaultTab)}` : '';
  const reviewUrl = chrome.runtime.getURL(`review.html?source=scan&batch=${bid}${tabParam}`);

  if (!cancelled) {
    window.location.replace(reviewUrl);
  } else {
    const btn = $('#btn-review');
    btn.style.display = '';
    btn.textContent = t('scan.open_review');
    btn.addEventListener('click', () => {
      window.location.replace(reviewUrl);
    });
  }
}

// ── Tree utilities ──

function flattenToCheckable(tree, folderPaths) {
  const nodes = [];
  const seen = new Set();
  function walk(node) {
    if (node.url) {
      if (!seen.has(node.id)) {
        seen.add(node.id);
        nodes.push({
          bookmarkId: node.id,
          parentId: node.parentId,
          index: node.index,
          title: node.title,
          folderPath: folderPaths.get(node.parentId) || '',
          syncing: node.syncing,
          unmodifiable: node.unmodifiable,
          url: node.url,
        });
      }
    }
    if (node.children) {
      for (const child of node.children) walk(child);
    }
  }
  for (const root of tree) walk(root);
  return nodes;
}

function buildFolderPaths(tree) {
  const paths = new Map();
  function walk(node, path) {
    const currentPath = node.title ? (path ? `${path}/${node.title}` : node.title) : path;
    paths.set(node.id, currentPath);
    if (node.children) {
      for (const child of node.children) walk(child, currentPath);
    }
  }
  for (const root of tree) walk(root, '');
  return paths;
}

function formatTime(ms) {
  const s = Math.ceil(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rs = s % 60;
  return `${m}m ${rs}s`;
}
