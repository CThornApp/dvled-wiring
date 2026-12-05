/* CPU proxy for the Worker: wall-clock of planWall + PDF in Node (single thread, warm JIT).
 * Usage: node tools/bench-pdf.mjs [iterations] [--compress=native|pako|false]  → table of median / p95 ms per config. */
import fs from "node:fs";
import { planWall, planPdf } from "../core/index.js";
const cat = JSON.parse(fs.readFileSync(new URL("../data/catalog.json", import.meta.url), "utf8"));
const N = Number(process.argv[2]) || 40, cArg = (process.argv.find((a) => a.startsWith("--compress=")) || "--compress=native").split("=")[1], compress = cArg === "false" ? false : cArg;
const CONFIGS = [["Samsung", "IE015R", 4, 4], ["Samsung", "IE015R", 12, 8], ["Samsung", "IW012A", 24, 12], ["Absen", "KLCOB1.2V2", 8, 6], ["Absen", "NX1.5", 20, 10], ["Samsung", "IF025R", 64, 40]];
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))]; };
const rows = [];
for (const [m, model, cols, rowsN] of CONFIGS) for (const voltage of [120, 208]) {
  const req = { manufacturer: m, model, cols, rows: rowsN, voltage, reference: "bench" };
  const n = cols * rowsN > 1000 ? Math.max(5, Math.round(N / 4)) : N;
  for (let i = 0; i < 5; i++) await planPdf(planWall(req, cat), { compress }); // warm-up
  const tp = [], tt = [], tc = []; let bytes = 0;
  for (let i = 0; i < n; i++) {
    const u0 = process.cpuUsage(); const a = performance.now(); const plan = planWall(req, cat); const b = performance.now();
    const pdf = await planPdf(plan, { compress }); const c = performance.now(); const u = process.cpuUsage(u0);
    tc.push((u.user + u.system) / 1000);
    tp.push(b - a); tt.push(c - a); bytes = pdf.length;
  }
  rows.push({ config: `${m} ${model} ${cols}x${rowsN}`, volts: voltage, cabinets: cols * rowsN, planMed: q(tp, 0.5), totMed: q(tt, 0.5), totP95: q(tt, 0.95), cpuMed: q(tc, 0.5), cpuP95: q(tc, 0.95), kb: Math.round(bytes / 1024) });
}
const f = (x) => x.toFixed(2).padStart(7);
console.log(`node ${process.version}  iterations=${N}  compress=${compress}`);
console.log("config                        V   cabs  planWall med | wall med    p95  | CPU med    p95  | PDF KB | vs 10 ms (CPU p95)");
for (const r of rows) console.log(`${r.config.padEnd(28)} ${r.volts}  ${String(r.cabinets).padStart(4)}  ${f(r.planMed)}     | ${f(r.totMed)} ${f(r.totP95)} | ${f(r.cpuMed)} ${f(r.cpuP95)} | ${String(r.kb).padStart(5)}  | ${r.cpuP95 <= 10 ? "OK" : r.cpuMed <= 10 ? "borderline" : "OVER"}`);
if (process.argv.includes("--json")) console.log(JSON.stringify(rows));
