// Parity: core planWall() returns exactly what the app's engines compute for the same settings. Run: node --test worker/test/
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { planWall, Engine, Calc, Samsung, Render } from "../../core/index.js";

const cat = JSON.parse(fs.readFileSync(new URL("../../data/catalog.json", import.meta.url), "utf8"));
/* App state for the same wall (js/app.js defaults: 8-bit, column fill, Absen PF factor on, NEC 80%). */
const appCfg = (cabId, ctrlId, cols, rows, volts, breakerAmps = 20) => ({ cabId, ctrlId, cols, rows, bitDepth: 8, fillMode: "column", absenFactor: true, circuitBasis: "nec", volts, breakerAmps, proj: "", cust: "", by: "" });
const pick = (r) => JSON.parse(JSON.stringify({ cab: r.cab.id, ctrl: r.ctrl.id, derived: r.derived, data: r.data, power: r.power, summary: r.summary, bom: r.bom || null, warnings: r.warnings || [] }));

const CASES = [
  ["Samsung", "IE015R", 4, 4], ["Samsung", "IE015R", 12, 8], ["Samsung", "IW012A", 24, 12], ["Samsung", "IF025R", 6, 6], ["Samsung", "IE015A", 6, 6],
  ["Samsung", "IE020A-F", 14, 4], ["Samsung", "IW008C", 4, 4], ["Samsung", "ME015J", 8, 8],
  ["Absen", "KLCOB1.2V2", 8, 6], ["Absen", "NX1.5", 20, 10], ["Absen", "NX2.5", 8, 8], ["Absen", "KLCOB0.9V2", 12, 6], ["Absen", "CL1.2V3", 5, 5]
];

for (const [m, model, cols, rows] of CASES) for (const volts of [120, 208]) {
  test(`parity ${m} ${model} ${cols}x${rows} @${volts} V`, () => {
    const plan = planWall({ manufacturer: m, model, cols, rows, voltage: volts }, cat);
    const cab = cat.cabinets.find((c) => c.id === model);
    // controller the app would land on: Samsung → configurator default S-Box; Absen → Auto-rec best for this wall
    const expectCtrl = m === "Samsung" ? cab.defaultSbox : Engine.recommendController(cat, appCfg(model, "VX400PRO", cols, rows, volts))[0].ctrl.id;
    assert.equal(plan.input.controller, expectCtrl);
    const app = Engine.computeWall(cat, appCfg(model, expectCtrl, cols, rows, volts));
    assert.deepEqual(pick(plan.res), pick(app), "engine result identical");
    assert.deepEqual({ data: plan.data, power: plan.power, summary: plan.summary }, JSON.parse(JSON.stringify({ data: app.data, power: app.power, summary: app.summary })), "JSON projection identical");
    for (const mode of ["data", "power"]) assert.equal(Render.buildSvg(plan.res, mode, { theme: "light" }), Render.buildSvg(app, mode, { theme: "light" }), mode + " diagram identical");
    // electrical basis
    assert.equal(plan.power.volts, volts); assert.equal(plan.power.breakerA, 20);
    assert.equal(plan.power.circuitLimit, Math.round(volts * 20 * 0.8));
    if (m === "Samsung") assert.equal(plan.power.runCap, Math.min(plan.power.runCap, cab[volts >= 200 ? "chain220" : "chain110"]));
    else if (cab.run220 != null && volts === 208) assert.ok(plan.derived.runCap <= Math.max(1, Math.floor(cab.run220 * 208 / 220)));
  });
}

test("explicit controller matches the app with that controller (Absen VX400 Pro, app default state)", () => {
  for (const volts of [120, 208]) {
    const plan = planWall({ manufacturer: "absen", model: "klcob1.2 v2", cols: 8, rows: 6, voltage: volts, controller: "VX400PRO" }, cat);
    assert.equal(plan.input.model, "KLCOB1.2V2");
    assert.deepEqual(pick(plan.res), pick(Engine.computeWall(cat, appCfg("KLCOB1.2V2", "VX400PRO", 8, 6, volts))));
  }
});

test("30 A only when requested; same as app &a=30", () => {
  const p20 = planWall({ manufacturer: "Samsung", model: "IE015R", cols: 12, rows: 8, voltage: 208 }, cat);
  const p30 = planWall({ manufacturer: "Samsung", model: "IE015R", cols: 12, rows: 8, voltage: 208, breakerAmps: 30 }, cat);
  assert.equal(p20.power.breakerA, 20); assert.equal(p30.power.breakerA, 30); assert.equal(p30.power.circuitLimit, 4992);
  assert.deepEqual(pick(p30.res), pick(Engine.computeWall(cat, appCfg("IE015R", "SBB-SNOWJMU", 12, 8, 208, 30))));
});

test("engines stay isolated: core re-exports the same module objects the app uses", () => {
  assert.equal(typeof Calc.computeWall, "function"); assert.equal(typeof Samsung.compute, "function");
  assert.notEqual(Calc, Samsung);
  assert.ok(!("compute" in Calc) || Calc.compute !== Samsung.compute);
});
