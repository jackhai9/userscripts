import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const EXT_DIR = new URL('../../scripts/bookmark-fixer-extension/', import.meta.url);
const CHECKER_URL = new URL('./checker.js', EXT_DIR);
const I18N_URL = new URL('./i18n.js', EXT_DIR);
const CHECKER_SOURCE = await readFile(CHECKER_URL, 'utf8');
const I18N_SOURCE = await readFile(I18N_URL, 'utf8');

function makeHtmlResponse({ status = 200, url, body = '', contentType = 'text/html; charset=utf-8' }) {
  const bytes = new TextEncoder().encode(body);
  let sent = false;
  return {
    status,
    url,
    headers: new Headers({ 'content-type': contentType }),
    body: {
      getReader() {
        return {
          async read() {
            if (sent) return { done: true, value: undefined };
            sent = true;
            return { done: false, value: bytes };
          },
          async cancel() {},
        };
      },
    },
  };
}

function loadChecker(responsesByUrl) {
  const context = {
    URL,
    AbortController,
    TextDecoder,
    Headers,
    setTimeout,
    clearTimeout,
    async fetch(url) {
      const handler = responsesByUrl[url];
      if (!handler) throw new Error(`Unexpected fetch URL in test: ${url}`);
      return typeof handler === 'function' ? handler(url) : handler;
    },
  };
  vm.runInNewContext(CHECKER_SOURCE, context, { filename: fileURLToPath(CHECKER_URL) });
  return context;
}

test('user sees a GitHub Pages SPA 404 page with a client-side redirect downgraded to review instead of dead', async () => {
  // Given a 404 HTML response over 10KB (inline CSS before head script) that redirects via location.replace.
  const url = 'https://beatai.org/rust-course/about-book';
  const paddingCss = '/* pad */'.repeat(1600);
  const spa404Html = `<!doctype html><html><head><style>${paddingCss}</style><script>window.location.replace('/');</script></head><body>404</body></html>`;
  const { checkUrl } = loadChecker({
    [url]: makeHtmlResponse({ status: 404, url, body: spa404Html }),
  });

  // When the bookmark checker evaluates the SPA sub-route.
  const result = await checkUrl(url);

  // Then it is marked uncertain for human review rather than confirmed dead.
  assert.equal(result.classification, 'uncertain');
  assert.equal(result.recommendation, 'review');
  assert.equal(result.reason, 'http_404_client_redirect');
});

test('user sees a 404 HTML page with meta refresh downgraded to review while a plain 404 remains dead', async () => {
  // Given one 404 page with meta refresh and one plain static 404 page whose prose mentions location.replace outside script tags.
  const metaUrl = 'https://example.org/old-spa-route';
  const plainUrl = 'https://example.org/truly-missing';
  const goneUrl = 'https://example.org/gone-page';
  const { checkUrl } = loadChecker({
    [metaUrl]: makeHtmlResponse({
      status: 404,
      url: metaUrl,
      body: '<html><head><meta http-equiv="refresh" content="0;url=/"></head></html>',
    }),
    [plainUrl]: makeHtmlResponse({
      status: 404,
      url: plainUrl,
      body: '<html><body><h1>404 Not Found</h1><p>Do not call location.replace() on missing docs.</p></body></html>',
    }),
    [goneUrl]: makeHtmlResponse({ status: 410, url: goneUrl, body: '<html><body>410 Gone</body></html>' }),
  });

  // When all three URLs are checked.
  const [metaResult, plainResult, goneResult] = await Promise.all([
    checkUrl(metaUrl),
    checkUrl(plainUrl),
    checkUrl(goneUrl),
  ]);

  // Then only the client-redirecting 404 is downgraded while plain 404 and 410 stay confirmed dead.
  assert.equal(metaResult.classification, 'uncertain');
  assert.equal(metaResult.recommendation, 'review');
  assert.equal(metaResult.reason, 'http_404_client_redirect');
  assert.equal(plainResult.classification, 'dead');
  assert.equal(plainResult.recommendation, 'delete');
  assert.equal(plainResult.reason, 'http_404');
  assert.equal(goneResult.classification, 'dead');
  assert.equal(goneResult.recommendation, 'delete');
  assert.equal(goneResult.reason, 'http_410');
});

test('user sees unauthenticated 404s on auth-gated platforms and auth redirects downgraded to review', async () => {
  // Given a private GitHub repo returning 404 without cookies, a cross-host redirect ending in 404, and an auth-path redirect ending in 404.
  const githubUrl = 'https://github.com/org/private-repo/issues/1';
  const crossHostUrl = 'https://app.example.com/report/42';
  const authRedirectUrl = 'https://portal.example.com/dashboard';
  const { checkUrl } = loadChecker({
    [githubUrl]: makeHtmlResponse({ status: 404, url: githubUrl, body: '<html><body>Not Found</body></html>' }),
    [crossHostUrl]: makeHtmlResponse({ status: 404, url: 'https://sso.other.com/error', body: '<html><body>404</body></html>' }),
    [authRedirectUrl]: makeHtmlResponse({ status: 404, url: 'https://portal.example.com/login/callback', body: '<html><body>404</body></html>' }),
  });

  // When each URL is checked without cookies.
  const [githubResult, crossHostResult, authRedirectResult] = await Promise.all([
    checkUrl(githubUrl),
    checkUrl(crossHostUrl),
    checkUrl(authRedirectUrl),
  ]);

  // Then none is auto-marked for deletion.
  assert.equal(githubResult.recommendation, 'review');
  assert.equal(githubResult.reason, 'http_404_auth_possible');
  assert.equal(crossHostResult.recommendation, 'review');
  assert.equal(crossHostResult.reason, 'http_404_after_redirect');
  assert.equal(authRedirectResult.recommendation, 'review');
  assert.equal(authRedirectResult.reason, 'http_404_after_redirect');
});

test('user keeps private-network bookmarks out of automatic deletion and HTTPS upgrade', async () => {
  // Given a local-network 404 bookmark and a localhost HTTP 200 bookmark.
  const lan404 = 'http://192.168.1.10:8080/admin';
  const local200 = 'http://localhost:3000/docs';
  const { checkUrl } = loadChecker({
    [lan404]: makeHtmlResponse({ status: 404, url: lan404, body: '<html><body>Not Found</body></html>' }),
    [local200]: makeHtmlResponse({ status: 200, url: local200, body: '<html><body>Local App</body></html>' }),
  });

  // When both private-network bookmarks are checked.
  const [lanResult, localResult] = await Promise.all([checkUrl(lan404), checkUrl(local200)]);

  // Then the LAN 404 goes to review and localhost is never probed for HTTPS upgrade.
  assert.equal(lanResult.classification, 'uncertain');
  assert.equal(lanResult.recommendation, 'review');
  assert.equal(lanResult.reason, 'private_host_http_404');
  assert.equal(localResult.classification, 'alive');
  assert.equal(localResult.recommendation, 'keep');
  assert.equal(localResult.https_upgradable, false);
});

test('user refuses automatic HTTPS upgrade when HTTPS drops a deep path or serves a parked page', async () => {
  // Given three HTTP deep-path bookmarks whose HTTPS counterparts either drop to root, serve a parked page, or preserve the path.
  const droppedHttp = 'http://docs.example.net/guide/start';
  const droppedHttps = 'https://docs.example.net/guide/start';
  const parkedHttp = 'http://legacy.example.net/article';
  const parkedHttps = 'https://legacy.example.net/article';
  const validHttp = 'http://clean.example.net/post/1';
  const validHttps = 'https://clean.example.net/post/1';
  const { checkUrl } = loadChecker({
    [droppedHttp]: makeHtmlResponse({ status: 200, url: droppedHttp, body: '<html><body>Guide</body></html>' }),
    [droppedHttps]: makeHtmlResponse({ status: 200, url: 'https://docs.example.net/', body: '<html><body>Home</body></html>' }),
    [parkedHttp]: makeHtmlResponse({ status: 200, url: parkedHttp, body: '<html><body>Article</body></html>' }),
    [parkedHttps]: makeHtmlResponse({ status: 200, url: parkedHttps, body: '<html><body>This domain is for sale</body></html>' }),
    [validHttp]: makeHtmlResponse({ status: 200, url: validHttp, body: '<html><body>Post</body></html>' }),
    [validHttps]: makeHtmlResponse({ status: 200, url: validHttps, body: '<html><body>Post</body></html>' }),
  });

  // When all three HTTP bookmarks are evaluated.
  const [droppedResult, parkedResult, validResult] = await Promise.all([
    checkUrl(droppedHttp),
    checkUrl(parkedHttp),
    checkUrl(validHttp),
  ]);

  // Then only the clean same-path HTTPS endpoint is marked upgradable, and refused reasons are preserved for filtering.
  assert.equal(droppedResult.https_upgradable, false);
  assert.equal(droppedResult.recommendation, 'keep');
  assert.equal(droppedResult.reason, 'https_dropped_path');
  assert.equal(parkedResult.https_upgradable, false);
  assert.equal(parkedResult.recommendation, 'keep');
  assert.equal(parkedResult.reason, 'https_parked');
  assert.equal(validResult.https_upgradable, true);
  assert.equal(validResult.recommendation, 'upgrade_https');
});

test('user sees public HTTP-only sites without working HTTPS labeled http_only for easy filtering', async () => {
  // Given a public HTTP bookmark that returns 200 while its HTTPS endpoint fails TLS/connection.
  const httpUrl = 'http://www.nanzao.example/sc';
  const httpsUrl = 'https://www.nanzao.example/sc';
  const { checkUrl } = loadChecker({
    [httpUrl]: makeHtmlResponse({ status: 200, url: `${httpUrl}/`, body: '<html><body>News</body></html>' }),
    [httpsUrl]: () => Promise.reject(new TypeError('Failed to fetch')),
  });

  // When the bookmark checker probes both HTTP and HTTPS.
  const result = await checkUrl(httpUrl);

  // Then it stays in Keep but carries the explicit http_only reason instead of generic ok.
  assert.equal(result.classification, 'alive');
  assert.equal(result.recommendation, 'keep');
  assert.equal(result.reason, 'http_only');
  assert.equal(result.https_upgradable, false);
});

test('user sees a VitePress SPA shell 404 and a Vercel console 404 downgraded to review instead of dead', async () => {
  // Given a VitePress 404 HTML page with an empty #app mount plus module bundle, and an unauthenticated Vercel 404.
  const spaUrl = 'https://napcat.napneko.icu/guide/napcat';
  const vercelUrl = 'https://vercel.com/example-projects';
  const staticDivUrl = 'https://example.org/missing-with-app-content';
  const { checkUrl } = loadChecker({
    [spaUrl]: makeHtmlResponse({
      status: 404,
      url: spaUrl,
      body: '<!doctype html><html><head><script type="module" src="/assets/app.js"></script></head><body><div id="app"></div></body></html>',
    }),
    [vercelUrl]: makeHtmlResponse({
      status: 404,
      url: vercelUrl,
      body: '<html><body>404 Not Found</body></html>',
    }),
    [staticDivUrl]: makeHtmlResponse({
      status: 404,
      url: staticDivUrl,
      body: '<html><body><div id="app">Page not found</div></body></html>',
    }),
  });

  // When the three URLs are checked.
  const [spaResult, vercelResult, staticResult] = await Promise.all([
    checkUrl(spaUrl),
    checkUrl(vercelUrl),
    checkUrl(staticDivUrl),
  ]);

  // Then the SPA shell and Vercel console downgrade to review, while non-empty static 404 stays dead.
  assert.equal(spaResult.classification, 'uncertain');
  assert.equal(spaResult.recommendation, 'review');
  assert.equal(spaResult.reason, 'http_404_spa_shell');
  assert.equal(vercelResult.classification, 'uncertain');
  assert.equal(vercelResult.recommendation, 'review');
  assert.equal(vercelResult.reason, 'http_404_auth_possible');
  assert.equal(staticResult.classification, 'dead');
  assert.equal(staticResult.recommendation, 'delete');
  assert.equal(staticResult.reason, 'http_404');
});

test('user sees the manifest extension version rendered on popup, scan, and review pages', async () => {
  // Given the extension manifest version and all three HTML pages.
  const manifest = JSON.parse(await readFile(new URL('./manifest.json', EXT_DIR), 'utf8'));
  const pages = ['popup.html', 'scan.html', 'review.html'];
  const rendered = [];

  // When each page runs initI18n with the manifest runtime.
  for (const pageName of pages) {
    const html = await readFile(new URL(`./${pageName}`, EXT_DIR), 'utf8');
    const dom = new JSDOM(html);
    const context = {
      document: dom.window.document,
      navigator: { language: 'zh-CN' },
      chrome: {
        storage: { local: { async get() { return {}; }, async set() {} } },
        runtime: { getManifest: () => manifest },
      },
    };
    vm.runInNewContext(I18N_SOURCE, context, { filename: fileURLToPath(I18N_URL) });
    await context.initI18n();
    const badge = dom.window.document.querySelector('[data-ext-version]');
    rendered.push({ pageName, text: badge?.textContent, tag: badge?.tagName });
    dom.window.close();
  }

  // Then every page displays the exact manifest version in a dedicated non-span badge.
  for (const item of rendered) {
    assert.equal(item.text, `v${manifest.version}`);
    assert.equal(item.tag, 'SMALL');
  }
});

test('user sees custom PNG icons declared in the extension manifest and present on disk', async () => {
  // Given the extension manifest icon declarations.
  const manifest = JSON.parse(await readFile(new URL('./manifest.json', EXT_DIR), 'utf8'));
  const requiredSizes = ['16', '32', '48', '128'];

  // When each declared icon file is read from disk.
  const files = await Promise.all(requiredSizes.map(async (size) => {
    const manifestPath = manifest.icons?.[size];
    const actionPath = manifest.action?.default_icon?.[size];
    const bytes = await readFile(new URL(`./${manifestPath}`, EXT_DIR));
    return { size, manifestPath, actionPath, pngMagic: bytes.subarray(0, 8).toString('hex') };
  }));

  // Then all four sizes match between icons and action.default_icon and contain valid PNG files.
  for (const file of files) {
    assert.equal(file.manifestPath, `icons/icon-${file.size}.png`);
    assert.equal(file.actionPath, file.manifestPath);
    assert.equal(file.pngMagic, '89504e470d0a1a0a');
  }
});

test('user sees a domain-for-sale parking page past large inline head scripts downgraded to review instead of HTTPS upgrade', async () => {
  // Given an HTTP bookmark whose page embeds 85KB of inline telemetry JS before a "Premium Domain For Sale" title.
  const httpUrl = 'http://www.appance.example/';
  const httpsUrl = 'https://www.appance.example/';
  const paddingScript = `<script>${'x'.repeat(85000)}</script>`;
  const parkedHtml = `<!doctype html><html><head>${paddingScript}<title>Appance.example — Premium Domain For Sale | Atom</title></head><body></body></html>`;
  const { checkUrl } = loadChecker({
    [httpUrl]: makeHtmlResponse({ status: 200, url: httpUrl, body: parkedHtml }),
    [httpsUrl]: makeHtmlResponse({ status: 200, url: httpsUrl, body: parkedHtml }),
  });

  // When the bookmark checker evaluates the URL.
  const result = await checkUrl(httpUrl);

  // Then it is flagged as parked content for review and never recommended for HTTPS upgrade.
  assert.equal(result.classification, 'uncertain');
  assert.equal(result.reason, 'parked_content');
  assert.equal(result.recommendation, 'review');
  assert.equal(result.https_upgradable, false);
});

test('user sees an Angular S3/CloudFront 404 app-root shell downgraded to review instead of dead', async () => {
  // Given an Angular SPA hosted on S3 returning HTTP 404 with <app-root></app-root> and external bundles.
  const angularUrl = 'https://www.window-swap.example/Window';
  const svelteUrl = 'https://app.svelte.example/route';
  const { checkUrl } = loadChecker({
    [angularUrl]: makeHtmlResponse({
      status: 404,
      url: angularUrl,
      body: '<!doctype html><html><head><title>WindowSwap</title></head><body><app-root></app-root><script src="runtime.js" defer></script><script src="main.js" defer></script></body></html>',
    }),
    [svelteUrl]: makeHtmlResponse({
      status: 404,
      url: svelteUrl,
      body: '<!doctype html><html><body><div id="svelte"></div><script type="module" src="/app.js"></script></body></html>',
    }),
  });

  // When both SPA sub-routes are checked.
  const [angularResult, svelteResult] = await Promise.all([
    checkUrl(angularUrl),
    checkUrl(svelteUrl),
  ]);

  // Then both downgrade to uncertain/review as SPA shells instead of dead links.
  assert.equal(angularResult.classification, 'uncertain');
  assert.equal(angularResult.recommendation, 'review');
  assert.equal(angularResult.reason, 'http_404_spa_shell');
  assert.equal(svelteResult.classification, 'uncertain');
  assert.equal(svelteResult.recommendation, 'review');
  assert.equal(svelteResult.reason, 'http_404_spa_shell');
});
