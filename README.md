# connectION — dvLED Wiring Planner (Absen)

By Ion Visual Solutions. Live: https://cthornapp.github.io/dvled-wiring/ · v1.2.1

This is a static, mobile-first PWA for Ion Visual Solutions install crews. Pick an Absen cabinet, a NovaStar controller and a matrix size, and it draws front-view **DATA** and **POWER** (120 VAC / 20 A) daisy-chain diagrams. It routes vertically, starting at the bottom left. The diagrams show START (home run) and END markers, controller/port and circuit/run labels, and cabinet-level inspection. You can also export PNG and PDF documentation, and use a camera/photo "X-Ray" overlay.

Add `#nosplash` to the link to skip the start screen (for testing). The splash shows the app and catalog versions and checks for updates on every start.

There's no build step: GitHub Pages serves this folder as is.

## Files
- `index.html`, `css/app.css`: the UI. On phones, the controls slide in as a drawer. In landscape on a phone, the diagram fills the screen.
- `js/calc.js`: the pure calculation engine (port and controller allocation, power runs and circuit grouping).
- `js/render.js`: the SVG renderer.
- `js/export.js`: PNG (canvas) and PDF export (`vendor/jspdf.umd.min.js` 2.5.2, bundled for offline use).
- `assets/`: the Ion TM logo flattened onto a solid white background (`ion-logo-tm.png`, `ion-logo-tm-sm.png`) and the connectION lockup (`connection-lockup.png`, `connection-lockup-sm.png`) used on the white splash screen. The Ion TM logo also appears in the header and in exports.
- `version.json`: the app version the startup update check compares against. **Each release:** bump `version.json`, `APP_VERSION` in `js/config.js`, and `VERSION` in `sw.js` so installed home-screen apps swap caches cleanly.
- `js/overlay.js`: the live rear camera (`getUserMedia`, environment facing) or photo upload. It adds a 4-corner perspective fit, an opacity slider, a scale control and a snapshot PNG.
- `data/catalog.json` (+ `catalog.schema.json`): **all** cabinet, controller and manual data. It's versioned with `version` and `updatedAt`.
- `js/config.js`: `CATALOG_URL`, a one-line change. You can also override it at runtime with `?catalog=<url>`. The app saves the last good catalog in `localStorage` for offline use, and `sw.js` caches the app shell.
- `SPECS.md`: the verified spec table with provenance.
- `tests/calc.test.js`: run with `node --test tests/calc.test.js`.

## Hosting the catalog
The live app loads the catalog from `https://chasthornhill.com/_connection/catalog.json` (CORS allows `https://cthornapp.github.io`; the path is marked `noindex`). A bundled copy stays in `data/catalog.json` as a fallback if the hosted file is unreachable and no cached copy exists yet.

To update cabinets or controllers, replace `catalog.json` on the host (and optionally in `data/`), bump `version` and `updatedAt` in the JSON, and clients pick up the change on their next online load — no app release required. You can also override the URL at runtime with `?catalog=<url>`.

## Deploy to GitHub Pages
Push this folder to a repo, then go to Settings → Pages → Deploy from branch `main` / root. HTTPS is required for the camera, and GitHub Pages provides it.

## Caveats
Values tagged DERIVED (the 110 V run caps for NX1.8, NX2.5 and CL V3) are conservative estimates, because Absen publishes no figure for them. Confirm them with Absen. Final circuit design belongs to the electrician of record.
