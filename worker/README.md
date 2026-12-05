# connectION wiring API (Cloudflare Worker)

Same engines as the app (`js/samsung.js`, `js/calc.js` via `js/engine.js`), wrapped by `core/plan.js` (`planWall`) and
`core/pdf.js` (vector PDF, pdf-lib, standard Helvetica, no font files). The phone app on GitHub Pages is unchanged.

## Endpoints
| Method | Path | Auth | Returns |
|---|---|---|---|
| GET | `/v1/health` | none | `{ ok, version, catalogVersion }` |
| GET | `/v1/models` | `X-API-Key` | manufacturers → models → valid controllers, voltages, limits |
| POST | `/v1/wiring` | `X-API-Key` | `application/pdf` (default) or the plan JSON with `?format=json` |

Request body (`Content-Type: application/json`):
```json
{ "manufacturer": "Samsung", "model": "IE015R", "cols": 8, "rows": 6, "voltage": 208, "reference": "Quote 26640 - Lobby wall" }
```
- `voltage`: 120 or 208. `breakerAmps`: 20 (default); 30 accepted only when the request sets it.
- Optional: `controller` (S-Box / NovaStar id from `/v1/models`; default = Samsung configurator default S-Box, Absen Auto-rec),
  `circuitBasis` (`nec` 80% default, `max` 100%), Absen-only `bitDepth` (8|10) and `fillMode` (`column`|`serpentine`).
- Bad input → HTTP 400 JSON `{ "error", "field", "valid" }`. Bad/missing key → 401.

```bash
curl -X POST https://<worker-host>/v1/wiring -H "X-API-Key: $KEY" -H "Content-Type: application/json" \
  -d '{"manufacturer":"Absen","model":"KLCOB1.2V2","cols":8,"rows":6,"voltage":208}' -o wall.pdf
```

## Config (`wrangler.toml` [vars])
- `CATALOG_URL` (hosted catalog; memoized per isolate + Cache API, `CATALOG_TTL_SECONDS`, default 600; stale copy served if the fetch fails)
- `ALLOWED_ORIGINS` — CORS: `*` (default) or comma-separated origins. Preflight `OPTIONS` allows `Content-Type, X-API-Key`.
- `PDF_COMPRESS` — `native` (CompressionStream; smaller PDFs) or `false` (≈35–45% less CPU, ≈5× larger PDFs).
- Secret `API_KEY` (never in the repo). Local dev reads it from `worker/.dev.vars` (git-ignored).

## Local
```bash
npm install            # repo root
cd worker && npx wrangler dev      # http://127.0.0.1:8787, no Cloudflare login needed
node --test worker/test/*.test.mjs # API + parity tests
node tools/bench-pdf.mjs 30        # CPU proxy per config
node tools/browser-matrix.mjs      # Chromium / Firefox / WebKit app + in-page PDF check
```

## Deploy (not done yet)
```bash
cd worker
npx wrangler login                 # browser OAuth as chas@ion-visual.com
npx wrangler secret put API_KEY    # paste a long random key; share it with Sytewise only
npx wrangler deploy                # → https://connection-wiring-api.<account-subdomain>.workers.dev
```
Custom domain `api.chasthornhill.com` needs the chasthornhill.com DNS zone on this Cloudflare account (nameservers moved
from GoDaddy), then uncomment `routes` in `wrangler.toml`. Otherwise use the free `*.workers.dev` URL.
