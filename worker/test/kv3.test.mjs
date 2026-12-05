// K V3 (1250x250) — new Absen models at 120 V and 208 V: caps, invariants, plan + PDF path. Run: node --test worker/test/kv3.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { planWall, planPdf } from "../../core/index.js";

const require = createRequire(import.meta.url);
const cat = JSON.parse(fs.readFileSync(new URL("../../data/catalog.json", import.meta.url), "utf8"));
const Calc = require("../../js/calc.js");
// id → [pxW, pxH, run110, run220, run208 expected, conflicting-manual higher 220 V figure]
const KV3 = { "K1.8V3-1250": [660, 132, 3, 6, 5, 20], "K2.5V3-1250": [500, 100, 3, 6, 5, 22], "K3.9V3-1250": [320, 64, 4, 8, 7, 26] };

test("K V3 catalog entries: conservative caps, provenance, sources, 1250×250", () => {
  for (const [id, [pxW, pxH, r110, r220]] of Object.entries(KV3)) {
    const c = cat.cabinets.find((x) => x.id === id); assert.ok(c, id);
    assert.equal(c.brand, undefined); assert.equal(c.series, "K V3 (Commercial SMD)");
    assert.deepEqual([c.wMm, c.hMm, c.dMm, c.pxW, c.pxH, c.kg], [1250, 250, 39.5, pxW, pxH, 7.9]);
    assert.equal(c.run110, r110); assert.equal(c.run220, r220); assert.equal(c.run110Src, "manual"); assert.equal(c.run220Src, "manual");
    assert.equal(c.runConfirm, "conservative pending Absen confirmation");
    assert.match(c.runNote, /CONSERVATIVE PENDING ABSEN CONFIRMATION/); assert.match(c.run220Note, /Conservative pending Absen confirmation/);
    for (const s of c.sources) assert.ok(cat.sources[s], s);
    assert.equal(c.prov.power, "manual");
  }
});

for (const [id, [, , r110, r220, r208, hi220]] of Object.entries(KV3)) for (const volts of [120, 208]) {
  test(`${id} @ ${volts} V: run cap, data/power invariants, plan + PDF`, async () => {
    const d = Calc.cabinetDerived(cat.cabinets.find((x) => x.id === id), cat, volts);
    assert.equal(d.run110, r110); assert.equal(d.run220, r220); assert.equal(d.run208, r208);
    assert.equal(d.runCap, volts === 208 ? r208 : r110); assert.equal(d.runSrc, "manual");
    assert.ok(d.runCap < (volts === 208 ? Math.floor(hi220 * 208 / 220) : hi220 / 2), "lower than the other manual revision");
    for (const [cols, rows] of [[1, 1], [2, 5], [4, 8], [3, 24]]) {
      const plan = planWall({ manufacturer: "Absen", model: id, cols, rows, voltage: volts, reference: "KV3 test" }, cat);
      const res = plan.res, n = cols * rows;
      assert.equal(plan.brand, "absen");
      for (const [name, chains] of [["data", res.data.chains], ["power", res.power.runs]]) {
        const seen = new Set();
        for (const ch of chains) ch.cells.forEach(([c, r], i) => {
          const k = c + "," + r; assert.ok(!seen.has(k), `${name} ${k} twice`); seen.add(k);
          if (i) { const [pc, pr] = ch.cells[i - 1]; assert.equal(Math.abs(pc - c) + Math.abs(pr - r), 1); }
        });
        assert.equal(seen.size, n, `${name}: every cabinet once (${cols}x${rows})`);
      }
      assert.ok(res.power.runs.every((r) => r.cells.length <= res.power.runCap));
      assert.ok(res.power.runCap <= (volts === 208 ? r208 : r110));
      assert.ok(res.power.circuits.every((k) => k.load <= res.power.circuitLimit + 1e-6 && k.runs.length <= 4));
      assert.ok(res.data.chains.every((ch) => ch.px <= res.data.portPx));
    }
    const plan = planWall({ manufacturer: "Absen", model: id, cols: 4, rows: 8, voltage: volts }, cat);
    const pdf = await planPdf(plan);
    assert.ok(pdf.length > 5000 && Buffer.from(pdf.slice(0, 5)).toString() === "%PDF-");
  });
}

test("K V3 data per port never exceeds the pixel rule (manual table: 7 / 13 / 31 cabinets per port)", () => {
  for (const [id, max] of [["K1.8V3-1250", 7], ["K2.5V3-1250", 13], ["K3.9V3-1250", 31]]) {
    const ch = planWall({ manufacturer: "Absen", model: id, cols: 1, rows: 40, voltage: 208 }, cat).res.data.chains;
    assert.ok(Math.max(...ch.map((c) => c.cells.length)) <= max, id);
    assert.equal(ch.reduce((a, c) => a + c.cells.length, 0), 40);
  }
});
