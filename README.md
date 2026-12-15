# connectION — dvLED Wiring Planner (Absen + Samsung)

By Ion Visual Solutions. Live: https://cthornapp.github.io/dvled-wiring/ · v1.4.3

This is a static, mobile-first PWA for Ion Visual Solutions install crews. Pick an Absen cabinet, a NovaStar controller and a matrix size, and it draws front-view **DATA** and **POWER** (120 VAC / 20 A) daisy-chain diagrams. It routes vertically, starting at the bottom left. The diagrams show START (home run) and END markers, controller/port and circuit/run labels, and cabinet-level inspection. You can also export PNG and PDF documentation, and use a camera/photo "X-Ray" overlay.

Add `#nosplash` to the link to skip the start screen (for testing). The splash shows the app and catalog versions and checks for updates on every start.

There's no build step: GitHub Pages serves this folder as is.

## Files
- `index.html`, `css/app.css`: the UI. On phones, the controls slide in as a drawer, the diagram is height-capped so the Summary / Legend / Manuals tabs stay on screen, and a single-finger swipe at 1× zoom scrolls the page (pinch-zoom still works). In landscape on a phone, the diagram fills the screen.
- `js/calc.js`: the Absen/NovaStar calculation engine (port and controller allocation, power runs and circuit grouping). Unchanged in v1.3.0.
- `js/samsung.js`: the isolated Samsung engine (S-Box → copper/fiber trunk → I/G card → OCM chain → OCM return; Samsung daisy-chain and 20 A circuit rules from the Samsung Display Configurator and manuals). No Absen PF factor and no NovaStar rules.
- `js/engine.js`: brand dispatcher. Gives each engine a brand-only view of the catalog and refuses cross-brand controller/cabinet pairs.
- `js/app-samsung.js`: Samsung summary, legend, BOM, inspector and the I/G card modal (SKU, trunk, port/block, DIP switch table or "No DIP switches").
- `js/render.js`: the SVG renderer.
- `js/export.js`: PNG (canvas) and PDF export (`vendor/jspdf.umd.min.js` 2.5.2, bundled for offline use). `pdf(app, { deliver: false })` returns the PDF Blob without downloading or sharing it (used by the Sytewise save).
- `js/sytewise.js`: Sytewise launch-and-return (`IVSSytewise`). It parses the launch link, applies the gate, scopes state per fixture, builds the payload and runs Save to Fixture. See [Sytewise launch and return](#sytewise-launch-and-return-v142).
- `assets/`: the Ion TM logo flattened onto a solid white background (`ion-logo-tm.png`, `ion-logo-tm-sm.png`) and the connectION lockup (`connection-lockup.png`, `connection-lockup-sm.png`) used on the white splash screen. The Ion TM logo also appears in the header and in exports.
- `version.json`: the app version the startup update check compares against. **Each release:** bump `version.json`, `APP_VERSION` in `js/config.js`, `VERSION` in `sw.js`, and the version at the top of this README so installed home-screen apps swap caches cleanly. See `AGENTS.md` for the checklist.
- `js/overlay.js`: the live rear camera (`getUserMedia`, environment facing) or photo upload. It adds a 4-corner perspective fit, an opacity slider, a scale control and a snapshot PNG.
- `data/catalog.json` (+ `catalog.schema.json`): **all** cabinet, controller and manual data. It's versioned with `version` and `updatedAt`.
- `js/config.js`: `CATALOG_URL`, a one-line change. You can also override it at runtime with `?catalog=<url>`. The app saves the last good catalog in `localStorage` for offline use, and `sw.js` caches the app shell.
- `SPECS.md`: the verified spec table with provenance.
- `tests/` (local only, git-ignored): `calc.test.js`, `regression.test.js` (Absen zero-regression vs the v1.2.1 baseline), `samsung.test.js` (configurator golden walls) — `node --test tests/*.test.js`; `smoke-browser.js` headless Chromium smoke test.

## Mixed cabinet sizes (v1.4.0)
Turn on **Mixed cabinet sizes** in Setup and enter the full cabinet count, one grid column or row per cabinet (Absen NX 8.5x6 -> 10x6; Samsung 5.75x4 with -F -> 8x4). Select columns or rows, **Change selected...**, pick a same-series substitute (a changed column must keep the neighbours' height, a changed row their width), then **DONE**. **Edit cabinets** reopens the editor; choosing the original full-size cabinet resets a column or row. Link form: `#cab=NX1.8&ctrl=VX400PRO&c=10&r=6&mx=1&mc=9~NX1.8-240x540,10~NX1.8-240x540` (`mr=` for rows).
- `js/mixed-layout.js` (grid model, compatibility, dispatcher), `js/mixed-absen.js` (Absen/NovaStar only, uses calc.js helpers), `js/mixed-samsung.js` (Samsung only, uses samsung.js helpers), `js/mixed-ui.js` (editor UI). With the switch off the stock engines run unchanged (`node tests/mixed/check-switch-off.js`).
- Absen mixed walls chain power by the full-size cabinet count; circuit load uses each cabinet's share of a full cabinet.
- Substitute cabinets are catalog entries with `mixOnly: true` and a `mixGroup` shared with their full-size cabinet (catalog 2026.12.09-1). If the hosted catalog predates them, the app borrows only those entries and tags from the bundled `data/catalog.json`.

## Hosting the catalog
The live app loads the catalog from `https://chasthornhill.com/_connection/catalog.json` (CORS allows `https://cthornapp.github.io`; the path is marked `noindex`). A bundled copy stays in `data/catalog.json` as a fallback if the hosted file is unreachable and no cached copy exists yet.

To update cabinets or controllers, replace `catalog.json` on the host (and optionally in `data/`), bump `version` and `updatedAt` in the JSON, and clients pick up the change on their next online load — no app release required. You can also override the URL at runtime with `?catalog=<url>`.

## Sytewise launch and return (v1.4.2)
The planner stays on its own host. Sytewise, which hosts LED display fixtures, sends the user here with a link and takes the result back. The planner has no server-side code: GitHub Pages can't read a POST body, so launch data arrives in the query string, and the save is a browser `fetch` followed by a GET navigation.

**Launch link** (built by Sytewise):
```
https://cthornapp.github.io/dvled-wiring/?lmid=<account>&fixid=<fixture>&new=0|1&returnUrl=<url-encoded https URL>[&config=<url-encoded JSON or base64url JSON>][&token=<opaque>]
```
- `lmid`, `fixid`: positive integers (Sytewise account and fixture).
- `new`: `1`/`true` starts from the built-in defaults and ignores `config`.
- `config`: the saved configuration, with keys `cabId, ctrlId, cols, rows, bitDepth, fillMode, absenFactor, circuitBasis, volts, breakerAmps, proj, cust, by, mode`, plus optional `mix` (mixed cabinet sizes: `{"on":true,"cols":{"9":"<cabId>"},"rows":{}}`, with 1-based column/row indexes). Unknown keys are dropped, and values are cleaned the same way as the URL hash (64 × 40 limit, 120/208 V, and so on). Build it in PHP with `rawurlencode(json_encode($cfg))`.
- `token`: optional. It is passed back unchanged on save, for later signed-token hardening.

**Gate:** a launch activates only if all of these hold. Otherwise the app runs normally, and `IVSSytewise.ctx.reason` / the console say why.
- `returnUrl` is **https**.
- Its host (`hostname:port`) is in `IVS_CONFIG.SYTEWISE.ALLOWED_HOSTS` in `js/config.js` (currently `admin.sytewise:8890`).
- `lmid > 0` and `fixid > 0`.
- Any non-empty `document.referrer` has the same origin as `returnUrl` (or the planner's own origin).

**When active:**
- The start screen is skipped.
- State loads in this order: defaults → `config` (unless `new`) → this tab's edits → URL hash.
- State is saved only to `sessionStorage["ivs.state.sw.<host>.<lmid>.<fixid>"]`. The global `localStorage["ivs.state"]` is never read or written, so one fixture can't leak into another.
- **Save to Fixture**, the fixture/account line and a "Payload (debug)" box appear under `#basisNote`.
- The payload is logged to the console as `[connectION→Sytewise] payload` on every change. You can also call `IVSApp.sytewisePayload()`.

**Payload** (JSON): `source, appVersion, catalogVersion, savedAt, lmid, fixid, origin, token, brand, config` (state + `mode`). It also carries:
- `cabinet` and `controller`: the full catalog entries.
- `mixCabinets`: full catalog entries for any substitute cabinets in use (empty when mixed sizes are off).
- `summary`: the PDF's wall-spec lines, keyed by label.
- `totals`: the engine summary.
- `power { volts, breakerA, circuits, runs, capCircuit, runCap, loadPer, basisLabel }`.
- `data { controllers, chains, portPx, perPort, igCount, igSku }`.
- `bom` (Samsung) and `warnings`.

**Save:**
1. The planner sends a `multipart/form-data` POST to `returnUrl`, with no custom headers, so there is no CORS preflight. Fields: `lmid, fixid, token, origin, payload` (JSON string). Files: `pdf` (`<base>_WIRING.pdf`), `svg_data` (`<base>_DATA.svg`) and `svg_power` (`<base>_POWER.svg`). The SVGs are light-theme.
2. Sytewise must answer with `Access-Control-Allow-Origin: <planner origin>` and `{"ok":true,"pending":"<id>"}`. It may also return `"next":"<same-origin url>"`. An error reply such as `{"ok":false,"error":"…"}` is shown as a toast.
3. The planner then navigates the tab to `next`, or else to `returnUrl?pending=<id>`. That top-level GET carries the Sytewise session cookie (a cross-site POST usually doesn't, because of SameSite). Sytewise then checks `$_SESSION` lmid against the pending save, commits it, uploads the PDF to Cloudinary and redirects to the fixture.

**Local development:** the planner runs at `https://swgrid:8890` (MAMP Pro), and Sytewise is `https://admin.sytewise:8890`. Both must be https with certificates the browser trusts, because an http `returnUrl` is blocked as mixed content. The service worker serves the shell cache-first. Either bump `VERSION` or turn on DevTools "Bypass for network" / "Disable Caches", or edits won't show. Example (new fixture):
```
https://swgrid:8890/?lmid=30&fixid=3141&new=1&returnUrl=https%3A%2F%2Fadmin.sytewise%3A8890%2Flm%2Ffixture_wiring_save.php
```

## Deploy to GitHub Pages
Push this folder to a repo, then go to Settings → Pages → Deploy from branch `main` / root. HTTPS is required for the camera, and GitHub Pages provides it.

## Caveats
Values tagged DERIVED (the 110 V run caps for NX1.8, NX2.5 and CL V3) are conservative estimates, because Absen publishes no figure for them. Confirm them with Absen. Final circuit design belongs to the electrician of record.

## Samsung (v1.3.0)
Catalog schema v2 adds `brand`, `manufacturers.samsung` (electrical basis, I/G card types with `sku`, `igNotes`, `dipSwitches`) and Samsung cabinets / S-Boxes. Edit an I/G SKU or DIP switch table in `manufacturers.samsung.igTypes` (and the S-Box `igCardSku`/`igNotes`) without a rebuild. A `dipSwitches` object of the form `{"switches":[{"n":1,"label":"…","on":"…","off":"…","default":"off"}]}` renders a switch diagram + table in the I/G modal; `null` shows "No DIP switches".
Samsung chain rule caveat: the IEA manual lists 3/6 cabinets per daisy chain, the configurator 2/4 — the planner uses the configurator value and shows a warning. App circuit counts can exceed the configurator minimum because of the 4-runs-per-circuit cap; both are shown.

### OCM routing (v1.3.1)
OCM cables are ≈ 1.5 m, so `js/samsung.js` routes each I/G block exactly like the Samsung Display Configurator data-flow pages (rules and transcriptions: `samsung-wiring-research/routing-study/LEAPFROG-RULES.md`):
- 1-wide or 1-high sections use **leapfrog**: number the cabinets 1…n from the I/G; odd n → 1,3,5…n then …4,2; even n → 1,2,4…n then …5,3. Each hop is adjacent or skips one cabinet, and the last cabinet sits beside (or one cabinet from) the I/G.
- W×H blocks: I/G bottom-right → bottom row right→left → up column 1 → column serpentine downward over the rest; with an even number of remaining columns the last two run as a row serpentine from the top, so the chain ends on row 2 above or diagonal to the I/G.
- Diagram: adjacent OCM hops are straight center-to-center lines; only a hop that skips a cabinet is a 2-segment V-chevron (outbound above/left, return below/right), matching the Samsung Display Configurator. A small grey port hub sits at each cabinet's wiring point on Samsung data diagrams (the wire passes through when it connects, and goes around the hub when it leapfrogs). The dotted line is the short OCM return to the I/G.
