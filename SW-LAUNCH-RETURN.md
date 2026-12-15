# Sytewise ⇄ connectION: launch and return

What the **Sytewise Admin** has to build so it can receive a saved wiring plan from the connectION planner (v1.4.2).

The planner side is finished and lives in `js/sytewise.js`. This document is the contract from Sytewise's side. The short version is in README.md §"Sytewise launch and return". If the two disagree, the code in `js/sytewise.js` is correct.

| | Local dev | Production |
|---|---|---|
| Planner origin | `https://swgrid:8890` | `https://cthornapp.github.io` (page at `/dvled-wiring/`) |
| Sytewise origin | `https://admin.sytewise:8890` | your live admin host (add it to `IVS_CONFIG.SYTEWISE.ALLOWED_HOSTS` in `js/config.js` first) |
| Return endpoint | `https://admin.sytewise:8890/lm/fixture_wiring_save.php` | same path on the live host |

---

## 1. The round trip

```
 Sytewise (lm/fix.php)          Browser tab               connectION planner            Sytewise (fixture_wiring_save.php)
 ─────────────────────          ───────────               ──────────────────            ──────────────────────────────────
 [ION Builder] link ──────────► GET planner?lmid&fixid&new&returnUrl[&config][&token]
                                                          gate passes → user designs wall
                                                          clicks "Save to Fixture"
                                                          ① POST multipart ───────────────────► stage files + payload
                                                            (cross-site, NO session cookie)     reply {ok:true, pending:"<id>"}
                                                          ◄──────────────────────────────────── + CORS header
                                                          ② location.href =
                                  top-level GET  ◄─────────  returnUrl?pending=<id>
                                  (session cookie IS sent) ──────────────────────────────────► check $_SESSION lmid == staged lmid
                                                                                               commit: DB row, Cloudinary upload
                                  ◄──────────────────────────────────────────────────────────── 302 → lm/fix.php?xid=<fixid>
```

There are two steps because the POST in ① is a cross-site `fetch`. The browser does not attach the Sytewise session cookie: `fetch` defaults to `credentials: "same-origin"`, and the cookie's SameSite setting would block it anyway. So ① cannot tell who the user is. ① only **stages** the save. The commit happens in ②, a normal top-level navigation that does carry the session cookie, so Sytewise can confirm the logged-in account owns the staged save.

---

## 2. Launch (Sytewise → planner)

The launch already exists in `lm/fix.php`:

```php
$wire_return_url = urlencode('https://admin.sytewise:8890/lm/fixture_wiring_save.php');
$wiring_url = 'https://swgrid:8890/?lmid='.LMID.'&fixid='.$xid.'&new=1&returnUrl='.$wire_return_url;
```

Full set of parameters:

| Param | Required | Value |
|---|---|---|
| `lmid` | yes | Sytewise account id, integer > 0 |
| `fixid` | yes | Fixture id, integer > 0 |
| `returnUrl` | yes | URL-encoded **https** URL. Its `host:port` must be in the planner's `ALLOWED_HOSTS`. |
| `new` | no | `1`/`true`: start from defaults and ignore `config`. `0` or absent: use `config` if given. |
| `config` | no | The saved configuration, so the user can re-open and edit a fixture's existing plan. See §2.1. |
| `token` | no | Opaque string. The planner echoes it back unchanged in the POST. See §7. |

If any gate check fails, the planner opens as the plain public app with no Save button. The browser console shows `[connectION→Sytewise] launch ignored: <reason>`.

### 2.1 Re-opening a saved plan (`new=0` + `config`)

Store `payload.config` from the save (§4.2). To re-open, send it back:

```php
$cfg = json_decode($row['config_json'], true);          // the payload.config you stored
$q = http_build_query([
  'lmid'      => LMID,
  'fixid'     => $xid,
  'new'       => 0,
  'returnUrl' => 'https://admin.sytewise:8890/lm/fixture_wiring_save.php',
  'config'    => json_encode($cfg),                       // http_build_query URL-encodes it
  // 'token'  => $token,                                  // see §7
]);
$wiring_url = 'https://swgrid:8890/?'.$q;
```

The planner whitelists and clamps `config` with the same rules it applies to its URL hash. Unknown keys are dropped, so sending back the whole stored `payload.config` is safe. A base64url-encoded JSON string also works if a URL gets awkward.

Example links you could output in `fix.php`:
- No plan saved yet: `new=1` (what it does today).
- A plan is saved: `new=0&config=…`.

---

## 3. Save request (planner → `returnUrl`)

### 3.1 HTTP

```
POST /lm/fixture_wiring_save.php HTTP/1.1
Host: admin.sytewise:8890
Origin: https://swgrid:8890                ← the PLANNER's origin (use it for CORS)
Content-Type: multipart/form-data; boundary=----…
(no Cookie header; no custom headers)
```

- No custom headers and a multipart body make this a CORS "simple request", so **there is no OPTIONS preflight**. You do not need to handle OPTIONS.
- The browser always sends the request, even if your CORS headers are wrong. Only the planner's ability to *read the reply* depends on CORS. So a wrong CORS setup still creates a staged row, but the user sees "Save to Fixture failed". See §5.3.

### 3.2 Form fields

| Field | Type | PHP | Content |
|---|---|---|---|
| `lmid` | text | `$_POST['lmid']` | Same as the launch `lmid` |
| `fixid` | text | `$_POST['fixid']` | Same as the launch `fixid` |
| `token` | text | `$_POST['token']` | Launch `token`, or `""` |
| `origin` | text | `$_POST['origin']` | The **Sytewise** origin taken from `returnUrl`, e.g. `https://admin.sytewise:8890`. This is *not* the planner's origin; read that from `$_SERVER['HTTP_ORIGIN']`. |
| `payload` | text (JSON) | `json_decode($_POST['payload'], true)` | Structured result. See §4. |
| `pdf` | file | `$_FILES['pdf']` | `application/pdf`, named `<base>_WIRING.pdf`. Multi-page plan: DATA and POWER diagrams, legends and spec summary. |
| `svg_data` | file | `$_FILES['svg_data']` | `image/svg+xml`, named `<base>_DATA.svg`. Light theme, front view. |
| `svg_power` | file | `$_FILES['svg_power']` | `image/svg+xml`, named `<base>_POWER.svg`. Light theme. |

`<base>` comes from the planner's export file name (project, cabinet, size) with every character outside `[A-Za-z0-9_-]` replaced by `_`. Don't rely on its format. Name stored files yourself, for example `fix<fixid>_<timestamp>_WIRING.pdf`.

**Sizes:** The SVGs are tens to a few hundred KB. The PDF is usually well under 5 MB, more on very large walls. Set `upload_max_filesize` ≥ 20M and `post_max_size` ≥ 25M for this script. Set them in php.ini, `.user.ini` or the MAMP Pro PHP settings; `ini_set()` can't change them. If `post_max_size` is exceeded, PHP gives you an **empty** `$_POST` and `$_FILES`. Treat a missing `payload` as "too large or malformed".

---

## 4. `payload` JSON

All keys are always present except where a row says otherwise. Keys whose value is `undefined` in the planner are **omitted** from the JSON (see `power.basisLabel`). Treat the shape as an API: the planner will **add** fields over time but won't rename or remove them. Ignore keys you don't know.

### 4.1 Top level

| Key | Type | Notes |
|---|---|---|
| `source` | string | Always `"connectION"` |
| `appVersion` | string | Planner version, e.g. `"1.4.2"` |
| `catalogVersion` | string | Product catalog version, e.g. `"2026.12.09-1"` |
| `savedAt` | string | ISO-8601 UTC, from the **client** clock. Use your own server time for record keeping. |
| `lmid`, `fixid` | int | Must equal the `lmid`/`fixid` form fields. Reject if they differ. |
| `origin` | string | Same as the `origin` form field (Sytewise origin) |
| `token` | string | Same as the `token` form field |
| `brand` | string | `"absen"` or `"samsung"`. Several of the objects below differ by brand. |
| `config` | object | Planner state. **Store this.** It is what you send back to re-open the plan (§2.1). |
| `cabinet` | object\|null | Full catalog entry for the cabinet |
| `controller` | object\|null | Full catalog entry for the controller (Absen: NovaStar processor; Samsung: S-Box) |
| `mixCabinets` | array | Catalog entries for substitute cabinets used by "Mixed cabinet sizes". `[]` when that feature is off. |
| `summary` | object\|null | The PDF's wall-spec lines as `{ "<label>": "<text>" }`. For display. |
| `totals` | object\|null | Numeric wall totals. Use these for fields and calculations. |
| `power` | object | Power summary |
| `data` | object | Data summary |
| `bom` | array\|null | Bill of materials. **Samsung only**; `null` for Absen. |
| `warnings` | string[] | Engineering caveats. Often empty. Worth showing next to the plan. |

### 4.2 `config`

| Key | Type | Values |
|---|---|---|
| `cabId` | string | Catalog cabinet id, e.g. `"NX2.5"`, `"IE015A"` |
| `ctrlId` | string | Catalog controller id, e.g. `"VX400PRO"`, `"SBB-CS4FPGS"` |
| `cols`, `rows` | int | 1–64 columns, 1–40 rows |
| `bitDepth` | int | `8` or `10` |
| `fillMode` | string | `"column"` or `"serpentine"` |
| `absenFactor` | bool | Absen PF/design-factor adder on (`true`) or off |
| `circuitBasis` | string | `"nec"` (80% continuous) or `"max"` (100%) |
| `volts` | int | `120` or `208` |
| `breakerAmps` | int | `20` today |
| `proj`, `cust`, `by` | string | Project/quote, customer, prepared-by (≤ 200 chars each; may be `""`) |
| `mix` | object | `{ "on": bool, "cols": { "<1-based col>": "<cabId>" }, "rows": { "<1-based row>": "<cabId>" } }` |
| `mode` | string | `"data"` or `"power"`: the diagram the user was viewing |

### 4.3 `cabinet` / `controller` / `mixCabinets[]`

These are catalog entries copied as they are, so the set of keys depends on the brand and the product. These keys are reliable:

- **cabinet:** `id`, `name`, `series`, `pitch` (mm), `wMm`, `hMm`, `dMm`, `pxW`, `pxH`, `kg`, `lbs`. Samsung also has `brand: "samsung"`, `family` and `model` (the order code, e.g. `LH015IEACLS`). Absen entries usually have no `brand` key, which means Absen.
- **controller:** `id`, `name`, `family`, `ports`, `maxPx`. Samsung also has `trunk` (`"copper"`/`"fiber"`) and `igType`.

Everything else (`prov`, `sources`, `wiringNotes`, `runNote`, …) is reference material. Store it as part of the JSON blob if you like, but don't build columns on it.

### 4.4 `totals`

| Key | Unit | Notes |
|---|---|---|
| `cabinets`, `cols`, `rows` | count | |
| `wMm`, `hMm` | mm | Wall size |
| `wFt`, `hFt` | ft | Unrounded floats, so round for display |
| `diagIn` | in | Diagonal |
| `areaM2` | m² | |
| `resW`, `resH`, `px` | px | Wall resolution and total pixels |
| `kg`, `lbs` | | Cabinets only |
| `maxW`, `avgW` | W | `avgW` can be `null` (Samsung cabinets with no published typical power) |
| `maxA`, `avgA` | A | At `config.volts`. `avgA` can be `null`. |
| `designVA`, `designA` | VA / A | The circuit-design load |
| `btuMax`, `btuAvg` | BTU/h | `btuAvg` can be `null` |
| `controllers`, `units` | count | Processors/S-Boxes. `null` on an Absen wall the controller can't drive (see `warnings`). |
| `ctrlLabel` | string | e.g. `"10× NovaStar VX400 Pro"`, `"1× Samsung SBB-CS4FPGS"` |
| `dataRuns` | count | Absen: data home runs (ports used). Samsung: I/G blocks. Can be `null`. |
| `igs` | count | **Samsung only:** I/G cards |
| `circuits` | count | Branch circuits |
| `powerRuns` | count | Power home runs (Absen) / daisy chains (Samsung) |

Mixed-size walls can add keys. Ignore the ones you don't use.

### 4.5 `power`

| Key | Notes |
|---|---|
| `volts`, `breakerA` | Electrical basis used |
| `circuits`, `runs` | Counts (same values as `totals.circuits` / `totals.powerRuns`) |
| `capCircuit` | Cabinets that fit on one circuit by load |
| `runCap` | Max cabinets per power run/chain actually used |
| `loadPer` | Design W or VA per cabinet |
| `basisLabel` | e.g. `"120 V / 20 A"`. **Samsung only**: the key is absent for Absen. |

### 4.6 `data`

| Key | Notes |
|---|---|
| `controllers` | Absen: controllers or output cards. Samsung: S-Boxes. |
| `chains` | Data chains (Absen ports used / Samsung I/G blocks) |
| `portPx` | Pixel capacity per port (Absen) or per I/G block (Samsung) |
| `perPort` | Max cabinets per port/block |
| `igCount`, `igSku` | Samsung I/G card count and SKU text. `null` for Absen. |

### 4.7 `summary`

An ordered object of `label → text`, matching the spec block in the PDF. **The labels vary**: some contain the volts/amps (`"20 A circuits @120V"`, `"Amps @120V max / typ"`) and Samsung adds rows (`"S-Box"`, `"I/G cards"`, `"I/G blocks"`, `"Configurator min circuits (ref.)"`). Render it as a two-column list. Don't look up keys by exact label; use `totals` for that.

Absen labels: `Cabinets, Wall size, Diagonal, Resolution, Weight, Power max / typ, Amps @<V>V max / typ, Design load, Heat max / typ, Controllers, Data home runs, <A> A circuits @<V>V, Circuit limit`.

### 4.8 `bom` (Samsung) and `warnings`

`bom` is `[{ "item": string, "qty": int, "note": string }, …]`. It lists cabinets, S-Box, I/G cards, trunk cables, OCM cables, power cables, feeds and jig. `note` may be `""`.

`warnings` is an array of plain-language strings, for example estimated cable caps, unverified routing, or a controller that can't drive the wall. Show them with the plan, because whoever installs it should see them.

### 4.9 Example (Samsung, trimmed)

Generated by the real engine for IE015A 6×6 on SBB-CS4FPGS. `cabinet` and `controller` are shortened, and `summary` is omitted.

```json
{
  "source": "connectION",
  "appVersion": "1.4.2",
  "catalogVersion": "2026.12.09-1",
  "savedAt": "2026-12-11T18:04:12.345Z",
  "lmid": 30,
  "fixid": 3141,
  "origin": "https://admin.sytewise:8890",
  "token": "",
  "brand": "samsung",
  "config": {
    "cabId": "IE015A", "ctrlId": "SBB-CS4FPGS", "cols": 6, "rows": 6,
    "bitDepth": 8, "fillMode": "column", "absenFactor": true, "circuitBasis": "nec",
    "volts": 120, "breakerAmps": 20, "proj": "Q-1042", "cust": "Acme Arena", "by": "JS",
    "mix": { "on": false, "cols": {}, "rows": {} },
    "mode": "power"
  },
  "cabinet":    { "id": "IE015A", "brand": "samsung", "family": "IEA", "name": "IE015A", "model": "LH015IEACLS", "pitch": 1.5, "wMm": 960, "hMm": 540, "pxW": 640, "pxH": 360, "…": "…" },
  "controller": { "id": "SBB-CS4FPGS", "brand": "samsung", "name": "SBB-CS4FPGS", "trunk": "copper", "ports": 4, "maxPx": 8294400, "…": "…" },
  "mixCabinets": [],
  "summary": { "Cabinets": "36 (6 x 6) Samsung IE015A LH015IEACLS", "…": "…" },
  "totals": {
    "cabinets": 36, "cols": 6, "rows": 6, "wMm": 5760, "hMm": 3240,
    "wFt": 18.8976, "hFt": 10.6299, "diagIn": 260.19, "areaM2": 18.66,
    "resW": 3840, "resH": 2160, "px": 8294400, "kg": 424.8, "lbs": 936.36,
    "maxW": 6840, "avgW": 3780, "maxA": 57, "avgA": 31.5, "designVA": 6840, "designA": 57,
    "btuMax": 23338.08, "btuAvg": 12897.36,
    "controllers": 1, "units": 1, "ctrlLabel": "1× Samsung SBB-CS4FPGS",
    "dataRuns": 4, "igs": 4, "circuits": 5, "powerRuns": 18
  },
  "power": { "volts": 120, "breakerA": 20, "circuits": 5, "runs": 18, "capCircuit": 10, "runCap": 2, "loadPer": 190, "basisLabel": "120 V / 20 A" },
  "data":  { "controllers": 1, "chains": 4, "portPx": 2073600, "perPort": 9, "igCount": 4, "igSku": "Supplied with SBB-CS4FPGS (no separate SKU published)" },
  "bom": [
    { "item": "IE015A cabinet (LH015IEACLS)", "qty": 36, "note": "+ spare per Samsung configurator (typically 1)" },
    { "item": "S-Box SBB-CS4FPGS", "qty": 1, "note": "+1 spare (configurator lists one)" },
    { "item": "Power feeds (one per daisy chain)", "qty": 18, "note": "5 × 20 A circuits @ 120 V" }
  ],
  "warnings": [
    "IE015A: Samsung configurator allows 2 per daisy chain at 110 V (4 at 220 V); the IEA manual lists 3 / 6. Planner follows the stricter configurator value."
  ]
}
```

An Absen payload has the same top-level shape with `"brand": "absen"`, `"bom": null`, no `power.basisLabel`, no `totals.igs`, and `data.igCount`/`data.igSku` set to `null`. Example (KLCOB0.7 V2, 8×5, VX400 Pro): `totals.controllers: 10`, `dataRuns: 40`, `circuits: 3`, `powerRuns: 8`; `power: { volts:120, breakerA:20, circuits:3, runs:8, capCircuit:16, runCap:8, loadPer:116.44 }`.

To see the payload live, open the planner from a Sytewise launch and expand **Payload (debug)** under Save to Fixture. You can also run `IVSApp.sytewisePayload()` in the console.

---

## 5. Save response (`returnUrl` → planner)

### 5.1 Headers: on **every** reply, success or error

```
Access-Control-Allow-Origin: https://swgrid:8890      ← echo $_SERVER['HTTP_ORIGIN'] if it is in your planner allow-list
Vary: Origin
Content-Type: application/json
```

- The request carries no credentials, so do **not** send `Access-Control-Allow-Credentials`. You could send `*`, but echoing an allow-listed origin is tighter.
- Allow-list: `https://swgrid:8890` (dev) and `https://cthornapp.github.io` (prod). The origin has no path, so `/dvled-wiring/` does not appear in it.
- If an error reply lacks this header, the planner can't read your error message and shows a generic network/CORS error.

### 5.2 Body

Success (HTTP 200):
```json
{ "ok": true, "pending": "b7f3c2e9a1d84f0c9e2a6b5d" }
```

Optional, also on success:
```json
{ "ok": true, "pending": "b7f3…", "next": "https://admin.sytewise:8890/lm/fixture_wiring_save.php?pending=b7f3…" }
```
If `next` is present and has the **same origin as `returnUrl`**, the planner navigates to it. It may be relative, in which case it resolves against `returnUrl`. A `next` on another origin is ignored. Without `next`, the planner navigates to `returnUrl` with `pending=<id>` added to its query string.

Error (any status; use 4xx/5xx):
```json
{ "ok": false, "error": "Fixture 3141 not found" }
```
The planner shows `Save to Fixture failed: <error>` as a toast, keeps the user's work on screen and re-enables the button so they can try again.

### 5.3 What the planner treats as failure

The planner treats a reply as failure in any of these cases:
- The status is not 2xx.
- The body is not JSON.
- `ok` is not truthy.
- `ok` is true but there is no `pending` and no usable `next`.
- The request fails at the network level (CORS, TLS certificate, DNS). This shows "(network/CORS/certificate — see console)".

**Don't redirect the POST.** If the include chain sends `Location: settings.php` (for example the `SUDOACTIVE` check, because no session exists on this request), `fetch` follows it and gets HTML without CORS headers, and the save fails. See §8 for why the POST branch must run **before** any session or auth include.

Because a failure after your server has processed the POST is possible (CORS misconfiguration, a lost reply), the same save can be staged more than once. Staged rows must be harmless: they expire and only the one that is opened gets committed.

---

## 6. Commit (`GET returnUrl?pending=<id>`)

This is a normal page load in the user's tab, with the Sytewise session cookie. Handle it like any admin page:

1. Require a logged-in session (the normal include chain and auth redirect are fine here).
2. Load the staged row by `pending`. Reject it if it is missing, expired (suggest 15 minutes), or already used.
3. **Check that `$_SESSION['lmid']` equals the staged `lmid`.** This is the real authorization check. Also confirm that fixture `fixid` belongs to that account.
4. Commit:
   - Save the record against the fixture: `payload` JSON (at least `config`, `totals`, `warnings`, `bom`, `appVersion`, `catalogVersion`), saved by, and server timestamp.
   - Upload the PDF (and the SVGs, if wanted) to Cloudinary or your fixture files, and store the URLs or public_ids.
   - Mark the staged row used and delete its temporary files.
5. Redirect to the fixture page (`lm/fix.php?xid=<fixid>`), ideally with a flash message such as "Wiring plan saved".

If step 3 fails (another account, logged out), don't commit. Show an error page, or the login page followed by a retry of the same `pending` URL while it is still valid.

---

## 7. Security checklist

The POST is unauthenticated by design, so anyone can send one. These checks keep that harmless:

- [ ] **Commit only from the GET with a session check** (§6). The POST alone never writes to a fixture.
- [ ] Reject a POST whose `HTTP_ORIGIN` is not an allow-listed planner origin. This is a light filter, because non-browser clients can fake the header.
- [ ] `$_POST['lmid']` == `payload.lmid`, `$_POST['fixid']` == `payload.fixid`, both integers > 0, and `$_POST['origin']` == your own origin.
- [ ] Files: check `$_FILES[*]['error'] === UPLOAD_ERR_OK` and the size limits. Check the PDF's magic bytes (`%PDF-`) and that each SVG starts with `<?xml` or `<svg`. Store them under names you generate, **outside the web root** until commit.
- [ ] **SVGs can contain script.** The planner's SVGs have none, but a forged POST could. Display them only through `<img src>` (scripts don't run there) or sanitize them before showing them inline, and serve them as `image/svg+xml` from a path that doesn't execute PHP.
- [ ] `pending` ids: random (`bin2hex(random_bytes(16))`), single use, with a short expiry, and old staged rows and files cleaned up.
- [ ] Limit `json_decode` depth and size. Don't trust `savedAt`.
- [ ] **Recommended: a signed `token`.** At launch, set `token = base64url(lmid|fixid|expires|HMAC_SHA256(secret, lmid|fixid|expires))`. On POST, verify the signature, that it matches `lmid`/`fixid`, and that it hasn't expired. This rejects forged POSTs before you store anything. The planner already echoes `token`, so no planner change is needed.

---

## 8. Endpoint sketch: `lm/fixture_wiring_save.php`

One script handles both steps. The **POST branch must come before** `include('_include/data.php')` and the `SUDOACTIVE` redirect, because the POST has no session. Fill in DB access with your own helpers.

```php
<?php
// ---------- ① STAGE: cross-site POST from the planner (no session cookie) ----------
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
  $PLANNER_ORIGINS = ['https://swgrid:8890', 'https://cthornapp.github.io'];
  $SELF_ORIGIN     = 'https://admin.sytewise:8890';
  $STAGE_DIR       = '/path/outside/webroot/wiring_stage';   // TODO

  $o = $_SERVER['HTTP_ORIGIN'] ?? '';
  if (in_array($o, $PLANNER_ORIGINS, true)) { header('Access-Control-Allow-Origin: '.$o); }
  header('Vary: Origin');
  header('Content-Type: application/json');
  $fail = function ($code, $msg) { http_response_code($code); echo json_encode(['ok' => false, 'error' => $msg]); exit; };

  if (!in_array($o, $PLANNER_ORIGINS, true)) $fail(403, 'Origin not allowed');
  if (!isset($_POST['payload']))             $fail(413, 'Upload too large or malformed');

  $lmid  = (int)($_POST['lmid']  ?? 0);
  $fixid = (int)($_POST['fixid'] ?? 0);
  $p     = json_decode($_POST['payload'], true, 64);
  if ($lmid <= 0 || $fixid <= 0 || !is_array($p))                          $fail(400, 'Bad request');
  if ((int)($p['lmid'] ?? 0) !== $lmid || (int)($p['fixid'] ?? 0) !== $fixid) $fail(400, 'lmid/fixid mismatch');
  if (($_POST['origin'] ?? '') !== $SELF_ORIGIN || ($p['source'] ?? '') !== 'connectION') $fail(400, 'Bad source');
  // TODO optional: verify signed $_POST['token'] here (§7)

  foreach (['pdf', 'svg_data', 'svg_power'] as $f) {
    if (($_FILES[$f]['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) $fail(400, "Missing file: $f");
  }
  if (file_get_contents($_FILES['pdf']['tmp_name'], false, null, 0, 5) !== '%PDF-') $fail(400, 'PDF invalid');

  $pending = bin2hex(random_bytes(16));
  $dir = "$STAGE_DIR/$pending";
  mkdir($dir, 0750, true);
  move_uploaded_file($_FILES['pdf']['tmp_name'],       "$dir/wiring.pdf");
  move_uploaded_file($_FILES['svg_data']['tmp_name'],  "$dir/data.svg");
  move_uploaded_file($_FILES['svg_power']['tmp_name'], "$dir/power.svg");

  // TODO insert staging row: pending, lmid, fixid, payload_json, created_at = NOW(), used = 0
  //   e.g. lm_fixture_wiring_pending(pending CHAR(32) PK, lmid INT, fixid INT, payload MEDIUMTEXT, created_at DATETIME, used TINYINT)

  echo json_encode(['ok' => true, 'pending' => $pending]);
  exit;
}

// ---------- ② COMMIT: top-level GET ?pending=<id> (session cookie present) ----------
include('_include/data.php');
include('_include/markup.php');
if (SUDOACTIVE == 0) { header("location:settings.php"); exit; }

$lmid    = intval($_SESSION['lmid']);
$pending = preg_replace('/[^a-f0-9]/', '', $_GET['pending'] ?? '');

// TODO $row = SELECT * FROM lm_fixture_wiring_pending WHERE pending = ? AND used = 0 AND created_at > NOW() - INTERVAL 15 MINUTE
// if (!$row || (int)$row['lmid'] !== $lmid) → show error / back to fixtures; exit
// TODO confirm fixture $row['fixid'] belongs to $lmid
// $p = json_decode($row['payload'], true);
// TODO upload "$STAGE_DIR/$pending/wiring.pdf" to Cloudinary; store url/public_id
// TODO save to fixture: config_json = json_encode($p['config']), totals_json, warnings_json, bom_json,
//      app_version = $p['appVersion'], catalog_version = $p['catalogVersion'], pdf_url, saved_by, saved_at = NOW()
// TODO UPDATE pending SET used = 1; delete the stage dir
header('location:fix.php?xid='.(int)$row['fixid']);
exit;
```

Suggested storage on the fixture: keep **`config_json`** (needed to re-open, §2.1) and the **PDF URL** as the core. Store the rest of `payload` as one JSON column (`wiring_json`) instead of a column per field, because the planner will keep adding fields.

---

## 9. Testing

**Simulate the POST** (from `grid/`, after creating some test files):

```bash
curl -i https://admin.sytewise:8890/lm/fixture_wiring_save.php \
  -H 'Origin: https://swgrid:8890' \
  --form-string lmid=30 --form-string fixid=3141 --form-string token= \
  --form-string origin=https://admin.sytewise:8890 \
  --form-string 'payload={"source":"connectION","lmid":30,"fixid":3141,"config":{"cabId":"NX2.5","ctrlId":"VX400PRO","cols":8,"rows":8}}' \
  -F 'pdf=@test.pdf;type=application/pdf' \
  -F 'svg_data=@test_DATA.svg;type=image/svg+xml' \
  -F 'svg_power=@test_POWER.svg;type=image/svg+xml'
```
Expect `200`, `Access-Control-Allow-Origin: https://swgrid:8890` and `{"ok":true,"pending":"…"}`. Then open `https://admin.sytewise:8890/lm/fixture_wiring_save.php?pending=<id>` in a browser where you are logged in as account 30.

**End to end:** click **ION Builder** on a fixture, design the wall and click **Save to Fixture**. In the planner tab's DevTools:
- Console: `[connectION→Sytewise] POST …` with the payload. On failure you get `save failed` with the reason.
- Network: the POST should show your JSON reply. A response that is blocked, or an `(failed) net::ERR_…` status, points to CORS or the certificate.

**Common failures**

| Symptom | Cause |
|---|---|
| No "Save to Fixture" button | Gate failed. See the console `launch ignored: …` line (host not allow-listed, http `returnUrl`, `lmid`/`fixid` missing). |
| Toast: "network/CORS/certificate" | Reply has no `Access-Control-Allow-Origin`, or the browser doesn't trust the `admin.sytewise` certificate (open it once in the same browser), or the POST was redirected to a login page. |
| Toast: "Sytewise replied HTTP 413" or "Upload too large…" | Raise `post_max_size` / `upload_max_filesize`. |
| Toast: "Sytewise reply had no pending id" | Reply was `ok:true` but had no `pending` and no same-origin `next`. |
| Commit page says the save isn't yours or has expired | Logged in as another account, or more than 15 minutes passed between save and redirect. |

---

## 10. Change management

- The planner changes only by **adding** payload fields. Check `appVersion` if you ever need to branch on behavior.
- When Sytewise goes live on a new host, add it to `IVS_CONFIG.SYTEWISE.ALLOWED_HOSTS` in `js/config.js` and release the planner (bump `version.json`, `APP_VERSION`, `sw.js` `VERSION` and the top of `README.md`; see `AGENTS.md`). Otherwise the gate rejects the launch.
- When adding planner state keys that Sytewise must round-trip, update `coerceConfig` in `js/sytewise.js`, `buildPayload()`, README.md and this document together.
