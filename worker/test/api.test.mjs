// Worker API: auth, CORS, validation (400 + valid values), JSON and PDF responses. Run: node --test worker/test/
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { handle, resetCatalogMemo, getCatalog } from "../src/index.js";

const catText = fs.readFileSync(new URL("../../data/catalog.json", import.meta.url), "utf8");
let fetches = 0;
const deps = { fetch: async (url) => { fetches++; return new Response(catText, { headers: { "content-type": "application/json" } }); } };
const env = { API_KEY: "test-key", CATALOG_URL: "https://example.test/catalog.json", CATALOG_TTL_SECONDS: "600", ALLOWED_ORIGINS: "*" };
const call = (method, path, { body, key = "test-key", headers = {}, e = env } = {}) => handle(new Request("https://api.test" + path, {
  method, body: body === undefined ? undefined : (typeof body === "string" ? body : JSON.stringify(body)),
  headers: Object.assign({}, key ? { "X-API-Key": key } : {}, body !== undefined ? { "Content-Type": "application/json" } : {}, headers)
}), e, { waitUntil() {} }, deps);
const ok = { manufacturer: "Samsung", model: "IE015R", cols: 4, rows: 4, voltage: 208, reference: "Quote 26640 - Lobby wall" };

test("auth: missing / wrong key → 401; no API_KEY secret → 500", async () => {
  assert.equal((await call("GET", "/v1/models", { key: null })).status, 401);
  assert.equal((await call("GET", "/v1/models", { key: "nope" })).status, 401);
  assert.equal((await call("POST", "/v1/wiring", { body: ok, key: "test-key-" })).status, 401);
  assert.equal((await call("GET", "/v1/models", { e: Object.assign({}, env, { API_KEY: "" }) })).status, 500);
});

test("CORS: preflight 204 with allowed headers; '*' by default; allow-list echoes only listed origins", async () => {
  const pre = await call("OPTIONS", "/v1/wiring", { key: null, headers: { Origin: "https://app.sytewise.com", "Access-Control-Request-Method": "POST" } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("access-control-allow-origin"), "*");
  assert.match(pre.headers.get("access-control-allow-headers"), /X-API-Key/); assert.match(pre.headers.get("access-control-allow-headers"), /Content-Type/);
  assert.match(pre.headers.get("access-control-allow-methods"), /POST/);
  const list = Object.assign({}, env, { ALLOWED_ORIGINS: "https://app.sytewise.com, https://cthornapp.github.io" });
  const a = await call("OPTIONS", "/v1/wiring", { key: null, e: list, headers: { Origin: "https://cthornapp.github.io" } });
  assert.equal(a.headers.get("access-control-allow-origin"), "https://cthornapp.github.io");
  const b = await call("OPTIONS", "/v1/wiring", { key: null, e: list, headers: { Origin: "https://evil.example" } });
  assert.equal(b.headers.get("access-control-allow-origin"), null);
  const r = await call("GET", "/v1/models", { headers: { Origin: "https://x.example" } });
  assert.equal(r.headers.get("access-control-allow-origin"), "*", "CORS headers on normal responses too");
  const bad = await call("GET", "/v1/models", { key: null });
  assert.equal(bad.headers.get("access-control-allow-origin"), "*", "and on errors");
});

test("GET /v1/models lists manufacturers, models and controllers from the catalog", async () => {
  const r = await call("GET", "/v1/models"); assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.catalogVersion, "2026.12.03-1"); assert.deepEqual(j.voltages, [120, 208]); assert.deepEqual(j.breakerAmps, { default: 20, accepted: [20, 30] });
  const names = j.manufacturers.map((m) => m.manufacturer); assert.deepEqual(names.sort(), ["Absen", "Samsung"]);
  const sam = j.manufacturers.find((m) => m.manufacturer === "Samsung"), abs = j.manufacturers.find((m) => m.manufacturer === "Absen");
  assert.equal(abs.models.length, 13); assert.equal(sam.models.length, JSON.parse(catText).cabinets.filter((c) => c.brand === "samsung").length);
  const ie = sam.models.find((m) => m.model === "IE015R"); assert.equal(ie.defaultController, "SBB-SNOWJMU"); assert.ok(ie.controllers.every((c) => c.startsWith("SBB-")));
  assert.ok(abs.models.every((m) => m.controllers.every((c) => !c.startsWith("SBB-"))), "Absen lists only NovaStar");
  assert.equal((await call("POST", "/v1/models", { body: {} })).status, 405);
});

test("POST /v1/wiring returns a PDF by default", async () => {
  const r = await call("POST", "/v1/wiring", { body: ok });
  assert.equal(r.status, 200); assert.equal(r.headers.get("content-type"), "application/pdf");
  assert.match(r.headers.get("content-disposition"), /Samsung_IE015R_4x4_208V_WIRING\.pdf/);
  const b = new Uint8Array(await r.arrayBuffer());
  assert.equal(new TextDecoder().decode(b.slice(0, 5)), "%PDF-"); assert.ok(b.length > 5000);
  assert.match(new TextDecoder("latin1").decode(b.slice(-64)), /%%EOF/);
});

test("POST /v1/wiring?format=json returns the plan", async () => {
  const r = await call("POST", "/v1/wiring?format=json", { body: Object.assign({}, ok, { manufacturer: "absen", model: "NX1.5", cols: 20, rows: 10, voltage: 120 }) });
  assert.equal(r.status, 200); const j = await r.json();
  assert.equal(j.input.model, "NX1.5"); assert.equal(j.input.voltage, 120); assert.equal(j.input.breakerAmps, 20); assert.equal(j.input.reference, "Quote 26640 - Lobby wall");
  assert.equal(j.summary.cabinets, 200); assert.ok(j.data.chains.length > 0 && j.power.circuits.length > 0 && j.power.runs.length > 0);
  assert.equal(j.catalogVersion, "2026.12.03-1"); assert.ok(!("res" in j));
  assert.equal((await call("POST", "/v1/wiring?format=xml", { body: ok })).status, 400);
});

const bad = async (body, field, validCheck) => {
  const r = await call("POST", "/v1/wiring", { body }); assert.equal(r.status, 400, JSON.stringify(body));
  assert.match(r.headers.get("content-type"), /application\/json/); const j = await r.json();
  assert.equal(j.field, field); assert.ok(j.error); if (validCheck) validCheck(j.valid); return j;
};
test("validation: 400 with the field and valid values", async () => {
  await bad(Object.assign({}, ok, { manufacturer: "Neoti" }), "manufacturer", (v) => assert.deepEqual(v.sort(), ["Absen", "Samsung"]));
  await bad(Object.assign({}, ok, { manufacturer: undefined }), "manufacturer");
  await bad(Object.assign({}, ok, { model: "IE999" }), "model", (v) => assert.ok(v.includes("IE015R") && !v.includes("NX1.5")));
  await bad(Object.assign({}, ok, { manufacturer: "Absen", model: "IE015R" }), "model", (v) => assert.ok(v.includes("NX1.5")));
  await bad(Object.assign({}, ok, { voltage: 110 }), "voltage", (v) => assert.deepEqual(v, [120, 208]));
  await bad(Object.assign({}, ok, { voltage: 220 }), "voltage");
  await bad(Object.assign({}, ok, { voltage: undefined }), "voltage");
  await bad(Object.assign({}, ok, { cols: 0 }), "cols", (v) => assert.deepEqual(v, { min: 1, max: 64 }));
  await bad(Object.assign({}, ok, { cols: 65 }), "cols");
  await bad(Object.assign({}, ok, { rows: 41 }), "rows", (v) => assert.deepEqual(v, { min: 1, max: 40 }));
  await bad(Object.assign({}, ok, { rows: 2.5 }), "rows");
  await bad(Object.assign({}, ok, { breakerAmps: 15 }), "breakerAmps", (v) => assert.deepEqual(v, [20, 30]));
  await bad(Object.assign({}, ok, { controller: "VX400PRO" }), "controller", (v) => assert.ok(v.includes("SBB-SNOWJMU")));
  await bad(Object.assign({}, ok, { manufacturer: "Absen", model: "NX1.5", bitDepth: 12 }), "bitDepth");
  await bad(Object.assign({}, ok, { bitDepth: 10 }), "bitDepth"); // Samsung: Absen-only option
  const r1 = await call("POST", "/v1/wiring", { body: "{not json" }); assert.equal(r1.status, 400);
  const r2 = await call("POST", "/v1/wiring", { body: "[1,2]" }); assert.equal(r2.status, 400);
  const r3 = await call("POST", "/v1/wiring", { body: ok, headers: { "Content-Type": "text/plain" } }); assert.equal(r3.status, 415);
  assert.equal((await call("GET", "/v1/wiring")).status, 405);
  assert.equal((await call("GET", "/nope")).status, 404);
});

test("30 A accepted only when the request sets it; string numbers accepted", async () => {
  const j = await (await call("POST", "/v1/wiring?format=json", { body: Object.assign({}, ok, { breakerAmps: 30 }) })).json(); assert.equal(j.power.breakerA, 30);
  const k = await (await call("POST", "/v1/wiring?format=json", { body: Object.assign({}, ok, { cols: "4", rows: "4", voltage: "120" }) })).json(); assert.equal(k.power.breakerA, 20); assert.equal(k.power.volts, 120);
});

test("catalog fetched once and memoized within the TTL; refetched after reset", async () => {
  resetCatalogMemo(); fetches = 0;
  await getCatalog(env, null, deps.fetch); await getCatalog(env, null, deps.fetch); await call("GET", "/v1/models");
  assert.equal(fetches, 1);
  resetCatalogMemo(); await getCatalog(Object.assign({}, env, { CATALOG_TTL_SECONDS: "0.001" }), null, deps.fetch); assert.equal(fetches, 2);
  await new Promise((r) => setTimeout(r, 5)); await getCatalog(Object.assign({}, env, { CATALOG_TTL_SECONDS: "0.001" }), null, deps.fetch); assert.equal(fetches, 3);
});
