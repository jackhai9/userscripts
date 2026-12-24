/* checker.js — URL checking engine for bookmark scanner */

const CHECK_TIMEOUT = 10000;
const MAX_CONCURRENCY = 20;
const MAX_PER_HOST = 3;
const RETRY_DELAY = 2000;
const RETRY_TIMEOUTS = false;
const HOST_TIMEOUT_BREAKER_THRESHOLD = 2;
// Only these status codes are confirmed dead — everything else goes to review
const CONFIRMED_DEAD_CODES = new Set([404, 410]);

// Parking detection — known domain parking services
const PARKING_DOMAINS = new Set([
  'hugedomains.com', 'sedoparking.com', 'sedo.com', 'afternic.com', 'bodis.com',
  'above.com', 'parkingcrew.net', 'domainmarket.com', 'dan.com',
  'undeveloped.com', 'epik.com', 'atom.com', 'squadhelp.com', 'sav.com',
]);

// Parking content patterns — regex for parked/expired domain pages
const PARKING_CONTENT_RE = /domain\s+(?:has\s+)?expir(?:ed|es|y)|this\s+domain\s+is\s+for\s+sale|(?:premium\s+)?domain\s+for\s+sale|buy\s+this\s+domain|domain\s+(?:is\s+)?parked|is\s+this\s+your\s+domain\?\s*renew|domain\s+name\s+(?:is\s+)?for\s+sale|this\s+(?:web\s*)?page\s+is\s+parked|parked\s+(?:domain|page|free)|the\s+owner\s+of\s+this\s+domain\s+has\s+not/i;

const PARKING_BODY_LIMIT = 102400; // read up to 100KB for 2xx parking detection (past large inline telemetry scripts)
const NOT_FOUND_BODY_LIMIT = 65536; // read up to 64KB for 404 SPA/client-redirect detection

// Platforms that intentionally return HTTP 404 to unauthenticated requests (credentials:'omit')
// to prevent resource enumeration of private repos, docs, issues, or workspaces.
const AUTH_404_DOMAINS = new Set([
  'github.com', 'gist.github.com', 'gitlab.com', 'bitbucket.org',
  'notion.so', 'notion.site', 'linear.app', 'figma.com',
  'slack.com', 'atlassian.net', 'vercel.com',
  'docs.google.com', 'drive.google.com', 'mail.google.com',
  'x.com', 'twitter.com',
  'feishu.cn', 'larksuite.com', 'yuque.com', 'wolai.com',
]);

const META_REFRESH_RE = /<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/i;
const SCRIPT_BLOCK_RE = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
const JS_REDIRECT_RE = /(?:\b(?:window|self|top|document)\.)?location\s*(?:\.\s*(?:replace|assign)\s*\(|\.\s*href\s*=|\s*=)/i;
const SPA_MOUNT_EMPTY_RE = /(?:<div\b[^>]*\bid\s*=\s*["'](?:app|root|__next|__nuxt|svelte|app-root)["'][^>]*>\s*<\/div>|<app-root\b[^>]*>\s*<\/app-root>)/i;
const EXTERNAL_SCRIPT_RE = /<script\b[^>]*\bsrc\s*=/i;
const AUTH_PATH_RE = /(?:^|\/)(?:login|signin|sign-in|auth|oauth|sso|captcha|challenge|verify)(?:\/|$)/i;

/**
 * Check a single bookmark URL.
 * @param {string} url
 * @param {AbortSignal} signal — shared abort signal for cancellation
 * @returns {Promise<object>} check result
 */
async function checkUrl(url, signal) {
  // Scheme filter
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { status: 'invalid_url', classification: 'skipped', reason: 'invalid_url', final_url: '', https_status: '', https_upgradable: false, https_url: '', https_final_url: '', recommendation: 'review' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { status: 'skipped', classification: 'skipped', reason: `unsupported_scheme:${parsed.protocol}`, final_url: '', https_status: '', https_upgradable: false, https_url: '', https_final_url: '', recommendation: 'keep' };
  }

  // Check cancellation before starting
  if (signal && signal.aborted) {
    return { status: 'cancelled', classification: 'skipped', reason: 'cancelled', final_url: '', https_status: '', https_upgradable: false, https_url: '', https_final_url: '', recommendation: 'keep' };
  }

  // Primary check
  let result = await fetchWithRetry(url, signal);

  // Redirect analysis
  if (result.ok && result.finalUrl) {
    try {
      const origHost = new URL(url).host;
      const finalHost = new URL(result.finalUrl).host;
      if (origHost !== finalHost) {
        result.redirectDomain = true;
      }
    } catch { /* ignore parse errors on final URL */ }
  }

  // Classify
  const classified = classify(url, result);

  // HTTPS upgrade probe (only for public http:// URLs that are alive or uncertain)
  if (
    parsed.protocol === 'http:'
    && !isPrivateHost(parsed.hostname)
    && (classified.classification === 'alive' || classified.classification === 'uncertain')
  ) {
    // Check cancellation before HTTPS probe
    if (signal && signal.aborted) return classified;

    const httpsUrl = url.replace(/^http:/, 'https:');
    const httpsResult = await fetchWithRetry(httpsUrl, signal);
    if (httpsResult.ok && httpsResult.status >= 200 && httpsResult.status < 400) {
      classified.https_status = httpsResult.status;
      classified.https_url = httpsUrl;
      classified.https_final_url = httpsResult.finalUrl || httpsUrl;

      // Check if HTTPS response itself redirected to a different host
      let httpsRedirectDomain = false;
      if (httpsResult.finalUrl) {
        try {
          const httpsOrigHost = new URL(httpsUrl).host;
          const httpsFinalHost = new URL(httpsResult.finalUrl).host;
          if (httpsOrigHost !== httpsFinalHost) httpsRedirectDomain = true;
        } catch { /* ignore */ }
      }

      const httpsParked = Boolean(
        (httpsResult.finalUrl && isParkedDomain(httpsResult.finalUrl))
        || (httpsResult.bodySnippet && PARKING_CONTENT_RE.test(httpsResult.bodySnippet)),
      );
      const httpsDroppedPath = didHttpsDropDeepPath(url, result.finalUrl, httpsResult.finalUrl);

      if (!classified.redirectDomain && !httpsRedirectDomain && !httpsParked && !httpsDroppedPath) {
        classified.https_upgradable = true;
        classified.recommendation = 'upgrade_https';
        // If HTTP was uncertain but HTTPS works, promote to alive
        if (classified.classification === 'uncertain') {
          classified.classification = 'alive';
          classified.reason = 'https_ok_http_' + classified.reason;
        }
      } else {
        // HTTPS redirected across hosts, landed on a parked page, or dropped a deep path — not safe to auto-upgrade
        classified.https_upgradable = false;
        if (classified.reason === 'ok') {
          classified.reason = httpsParked
            ? 'https_parked'
            : httpsDroppedPath
              ? 'https_dropped_path'
              : 'https_redirect_domain';
        }
      }
    } else {
      classified.https_status = httpsResult.status;
      classified.https_upgradable = false;
      if (classified.reason === 'ok' && httpsResult.status !== 'cancelled') {
        classified.reason = 'http_only';
      }
    }
  }

  return classified;
}

/**
 * Fetch with timeout, retry on transport error.
 * credentials:'omit' — don't send cookies to avoid triggering side effects on
 * logout/unsubscribe/admin URLs. Some 401/403 results are acceptable trade-off.
 */
async function fetchWithRetry(url, signal, attempt = 0) {
  // Check cancellation before starting
  if (signal && signal.aborted) {
    return { ok: false, status: 'cancelled', finalUrl: '' };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CHECK_TIMEOUT);

  // Link to parent signal for cancellation
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timeout);
      return { ok: false, status: 'cancelled', finalUrl: '' };
    }
    signal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    const resp = await fetch(url, {
      redirect: 'follow',
      credentials: 'omit',
      cache: 'no-store',
      signal: controller.signal,
    });
    clearTimeout(timeout);
    // Keep signal listener active during body reading — only remove after body is done

    // Read body snippet for 2xx HTML (parking detection) and 404 HTML (SPA/client-redirect detection).
    // Separate timeout to prevent slow streams from stalling the scan.
    let bodySnippet = '';
    const is2xx = resp.status >= 200 && resp.status < 300;
    const is404 = resp.status === 404;
    if ((is2xx || is404) && resp.body) {
      const ct = resp.headers.get('content-type') || '';
      if (ct.includes('text/html') || ct.includes('application/xhtml')) {
        const limit = is404 ? NOT_FOUND_BODY_LIMIT : PARKING_BODY_LIMIT;
        try {
          const bodyTimeout = setTimeout(() => controller.abort(), 3000);
          const reader = resp.body.getReader();
          const decoder = new TextDecoder();
          let collected = '';
          let done = false;
          while (!done && collected.length < limit) {
            const chunk = await reader.read();
            done = chunk.done;
            if (chunk.value) collected += decoder.decode(chunk.value, { stream: !done });
          }
          clearTimeout(bodyTimeout);
          reader.cancel();
          bodySnippet = collected.slice(0, limit);
        } catch { /* best-effort: timeout or read error → skip HTML inspection */ }
      }
    }

    // Now safe to remove signal listener — body reading is done
    if (signal) signal.removeEventListener('abort', onAbort);

    return {
      ok: true,
      status: resp.status,
      finalUrl: resp.url,
      bodySnippet,
    };
  } catch (e) {
    clearTimeout(timeout);
    if (signal) signal.removeEventListener('abort', onAbort);

    if (signal && signal.aborted) {
      return { ok: false, status: 'cancelled', finalUrl: '' };
    }
    if (e.name === 'AbortError') {
      // Timeout is already classified as uncertain/review, so don't spend
      // another full timeout budget retrying unless explicitly enabled.
      if (attempt === 0 && RETRY_TIMEOUTS) {
        await abortableSleep(RETRY_DELAY, signal);
        if (signal && signal.aborted) return { ok: false, status: 'cancelled', finalUrl: '' };
        return fetchWithRetry(url, signal, 1);
      }
      return { ok: false, status: 'timeout', finalUrl: '' };
    }
    // Network/DNS/cert error — retry once
    if (attempt === 0) {
      await abortableSleep(RETRY_DELAY, signal);
      if (signal && signal.aborted) return { ok: false, status: 'cancelled', finalUrl: '' };
      return fetchWithRetry(url, signal, 1);
    }
    return { ok: false, status: `error:${e.message}`, finalUrl: '' };
  }
}

function classify(url, result) {
  const base = {
    status: result.status,
    final_url: result.finalUrl || '',
    https_status: '',
    https_upgradable: false,
    https_url: '',
    https_final_url: '',
    redirectDomain: result.redirectDomain || false,
  };

  if (!result.ok) {
    const reason = String(result.status);
    if (reason === 'cancelled') {
      return { ...base, classification: 'skipped', reason: 'cancelled', recommendation: 'keep' };
    }
    if (reason === 'timeout') {
      return { ...base, classification: 'uncertain', reason: 'timeout', recommendation: 'review' };
    }
    return { ...base, classification: 'uncertain', reason: `transport_error:${reason}`, recommendation: 'review' };
  }

  const status = result.status;

  if (status >= 200 && status < 400) {
    // Parking domain check (finalUrl landed on a known parking service)
    if (result.finalUrl && isParkedDomain(result.finalUrl)) {
      return { ...base, classification: 'uncertain', reason: 'parked_domain', recommendation: 'review' };
    }
    // Redirect to different host + parking content
    if (result.redirectDomain && result.bodySnippet && PARKING_CONTENT_RE.test(result.bodySnippet)) {
      return { ...base, classification: 'uncertain', reason: 'parked_redirect', recommendation: 'review' };
    }
    // Same host but parking content detected
    if (!result.redirectDomain && result.bodySnippet && PARKING_CONTENT_RE.test(result.bodySnippet)) {
      return { ...base, classification: 'uncertain', reason: 'parked_content', recommendation: 'review' };
    }
    // Redirect to different host (no parking content)
    if (result.redirectDomain) {
      return { ...base, classification: 'alive', reason: 'redirect_domain', recommendation: 'review' };
    }
    return { ...base, classification: 'alive', reason: 'ok', recommendation: 'keep' };
  }

  // White-list approach: only 404/410 are confirmed dead, except known false-positive patterns
  // (private/local hosts, client-side SPA redirects on 404.html, auth-gated 404 platforms,
  // or cross-host/auth redirects that end in 404) which downgrade to uncertain/review.
  if (CONFIRMED_DEAD_CODES.has(status)) {
    if (isPrivateHostUrl(url)) {
      return { ...base, classification: 'uncertain', reason: `private_host_http_${status}`, recommendation: 'review' };
    }
    if (status === 404) {
      if (result.bodySnippet && hasClientRedirect(result.bodySnippet)) {
        return { ...base, classification: 'uncertain', reason: 'http_404_client_redirect', recommendation: 'review' };
      }
      if (result.bodySnippet && isSpaShellHtml(result.bodySnippet)) {
        return { ...base, classification: 'uncertain', reason: 'http_404_spa_shell', recommendation: 'review' };
      }
      if (isAuth404Domain(url) || (result.finalUrl && isAuth404Domain(result.finalUrl))) {
        return { ...base, classification: 'uncertain', reason: 'http_404_auth_possible', recommendation: 'review' };
      }
      if (result.redirectDomain || didRedirectToAuthPath(url, result.finalUrl)) {
        return { ...base, classification: 'uncertain', reason: 'http_404_after_redirect', recommendation: 'review' };
      }
    }
    return { ...base, classification: 'dead', reason: `http_${status}`, recommendation: 'delete' };
  }

  // All other non-2xx/3xx → uncertain, needs human review
  return { ...base, classification: 'uncertain', reason: `http_${status}`, recommendation: 'review' };
}

/**
 * Detect client-side redirects in a 404 HTML page (e.g. GitHub Pages SPA 404.html recovery
 * scripts using location.replace/assign/href, or meta refresh tags).
 */
function hasClientRedirect(html) {
  if (META_REFRESH_RE.test(html)) return true;
  SCRIPT_BLOCK_RE.lastIndex = 0;
  let match;
  while ((match = SCRIPT_BLOCK_RE.exec(html)) !== null) {
    if (JS_REDIRECT_RE.test(match[1])) return true;
  }
  return false;
}

/**
 * Detect SPA app shells returned with HTTP 404 (e.g. VitePress/Vue/React/Next/Nuxt
 * static hosts serving an empty mount container + external app bundle so client routing takes over).
 */
function isSpaShellHtml(html) {
  return SPA_MOUNT_EMPTY_RE.test(html) && EXTERNAL_SCRIPT_RE.test(html);
}

function matchesDomainSet(url, domainSet) {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    for (const domain of domainSet) {
      if (host === domain || host.endsWith('.' + domain)) return true;
    }
  } catch { /* ignore */ }
  return false;
}

function isAuth404Domain(url) {
  return matchesDomainSet(url, AUTH_404_DOMAINS);
}

function isPrivateHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return false;
  if (h === 'localhost' || h === '::1' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!ipv4) return false;
  const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
  return a === 10
    || a === 127
    || (a === 192 && b === 168)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 169 && b === 254);
}

function isPrivateHostUrl(url) {
  try {
    return isPrivateHost(new URL(url).hostname);
  } catch {
    return false;
  }
}

function didRedirectToAuthPath(origUrl, finalUrl) {
  if (!finalUrl) return false;
  try {
    const origPath = new URL(origUrl).pathname;
    const finalPath = new URL(finalUrl).pathname;
    return origPath !== finalPath && AUTH_PATH_RE.test(finalPath);
  } catch {
    return false;
  }
}

function didHttpsDropDeepPath(origHttpUrl, httpFinalUrl, httpsFinalUrl) {
  if (!httpsFinalUrl) return false;
  try {
    const normalizePath = (u) => new URL(u).pathname.replace(/\/+$/, '') || '/';
    const origPath = normalizePath(origHttpUrl);
    if (origPath === '/') return false;
    const httpPath = httpFinalUrl ? normalizePath(httpFinalUrl) : origPath;
    const httpsPath = normalizePath(httpsFinalUrl);
    return httpPath !== '/' && httpsPath === '/';
  } catch {
    return false;
  }
}

/**
 * Check if a URL's host is a known parking service.
 */
function isParkedDomain(url) {
  return matchesDomainSet(url, PARKING_DOMAINS);
}

/**
 * Scan a list of bookmark nodes with concurrency control.
 */
async function scanBookmarks(nodes, onProgress, signal) {
  const results = [];
  let completed = 0;
  let nextIndex = 0;
  const hostCounts = new Map();
  const hostState = new Map();

  function getHost(url) {
    try { return new URL(url).host; } catch { return '__unknown__'; }
  }

  function getHostState(host) {
    if (!hostState.has(host)) {
      hostState.set(host, { timeoutCount: 0, shortCircuitReason: '' });
    }
    return hostState.get(host);
  }

  function makeShortCircuitResult(node, host) {
    const state = getHostState(host);
    return {
      ...node,
      status: 'host_short_circuit',
      classification: 'uncertain',
      reason: state.shortCircuitReason || 'host_timeout_short_circuit',
      final_url: '',
      https_status: '',
      https_upgradable: false,
      https_url: '',
      https_final_url: '',
      recommendation: 'review',
    };
  }

  function updateHostState(host, result) {
    const state = getHostState(host);
    if (result.classification === 'uncertain' && result.reason === 'timeout') {
      state.timeoutCount += 1;
      if (state.timeoutCount >= HOST_TIMEOUT_BREAKER_THRESHOLD) {
        state.shortCircuitReason = 'host_timeout_short_circuit';
      }
      return;
    }
    if (result.classification === 'uncertain' && String(result.reason || '').startsWith('transport_error:')) {
      state.timeoutCount += 1;
      if (state.timeoutCount >= HOST_TIMEOUT_BREAKER_THRESHOLD) {
        state.shortCircuitReason = 'host_transport_short_circuit';
      }
      return;
    }
    state.timeoutCount = 0;
    state.shortCircuitReason = '';
  }

  async function acquireHostSlot(host) {
    while ((hostCounts.get(host) || 0) >= MAX_PER_HOST) {
      if (signal && signal.aborted) return false;
      await abortableSleep(50, signal);
    }
    hostCounts.set(host, (hostCounts.get(host) || 0) + 1);
    return true;
  }

  function releaseHostSlot(host) {
    const c = hostCounts.get(host) || 1;
    hostCounts.set(host, c - 1);
  }

  async function processOne() {
    while (nextIndex < nodes.length) {
      if (signal && signal.aborted) return;

      const idx = nextIndex++;
      const node = nodes[idx];
      const host = getHost(node.url);

      if (getHostState(host).shortCircuitReason) {
        const result = makeShortCircuitResult(node, host);
        results.push(result);
        completed++;
        if (onProgress) onProgress(completed, nodes.length, result);
        continue;
      }

      if (!(await acquireHostSlot(host))) return;

      try {
        if (getHostState(host).shortCircuitReason) {
          const result = makeShortCircuitResult(node, host);
          results.push(result);
          completed++;
          if (onProgress) onProgress(completed, nodes.length, result);
          continue;
        }
        const checkResult = await checkUrl(node.url, signal);
        const result = {
          ...node,
          ...checkResult,
        };
        delete result.redirectDomain;
        updateHostState(host, result);
        results.push(result);
        completed++;
        if (onProgress) onProgress(completed, nodes.length, result);
      } finally {
        releaseHostSlot(host);
      }
    }
  }

  const workers = [];
  const workerCount = Math.min(MAX_CONCURRENCY, nodes.length);
  for (let i = 0; i < workerCount; i++) {
    workers.push(processOne());
  }
  await Promise.all(workers);

  return results;
}

/** Sleep that resolves early if signal is aborted */
function abortableSleep(ms, signal) {
  return new Promise((resolve) => {
    if (signal && signal.aborted) { resolve(); return; }
    const timer = setTimeout(resolve, ms);
    if (signal) {
      signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
    }
  });
}
