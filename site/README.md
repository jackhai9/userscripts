# Showcase site — 3535267.xyz

Static showcase for the Binance userscripts, served at <https://3535267.xyz/> and
<https://www.3535267.xyz/> by the Cloudflare Worker `site-3535267` (static assets only).

## Layout

| Path | Role |
| --- | --- |
| `src/index.html` | Bilingual page template (`.zh` / `.en` spans; `{{tokens}}` filled at build) |
| `src/styles.css`, `src/main.js` | Design system, motion and interactions (no framework) |
| `src/assets/shots/` | Orderbook panel screenshots captured by `capture.mjs` |
| `facts.json` | Test counts shown on the page, with their as-of date |
| `build.mjs` | Writes `dist/` (git-ignored) |
| `capture.mjs` | Re-captures the panel screenshots from the offline fixture |

Versions and install URLs are read from `scripts/*.user.js` metadata at build time, so the
page cannot advertise a version the repository does not ship. The data-panel demo
(`/demo/data-panels`) runs the unchanged generated trading-data and CMC artifacts in a
sandboxed frame against labelled example data, through the same offline runtime as the
review preview (`e2e/binance-orderbook/helpers/data-panels-offline.mjs`).

## Update

```bash
source "$NVM_DIR/nvm.sh" && nvm use
node site/capture.mjs   # only when the orderbook panel's look changed
node site/build.mjs
```

Update `facts.json` (counts and `asOf`) together when the test suite grows.

## Deploy

Run Wrangler from an empty directory outside the repository. Wrangler 4's automatic
configuration otherwise writes a `wrangler.jsonc`, adds `deploy`/`preview` scripts and a
`wrangler` dependency to the repository's `package.json`, and rewrites `package-lock.json`
(observed on 2026-12-06). Pages commands now delegate to Workers, so the site deploys as a
Worker with static assets:

```toml
# <scratch dir>/wrangler.toml
name = "site-3535267"
compatibility_date = "2026-12-01"
workers_dev = true
routes = [
  { pattern = "3535267.xyz", custom_domain = true },
  { pattern = "www.3535267.xyz", custom_domain = true },
]

[assets]
directory = "/absolute/path/to/userscripts/site/dist"
```

```bash
npx wrangler@4.171.0 deploy
```

Workers custom domains own the apex and `www` records (managed AAAA). The zone's mail
records (Cloudflare Email Routing MX, SPF, DKIM) and the `*` wildcard A record are separate
and must stay untouched. `_headers` in `dist/` sets the security and cache headers.
