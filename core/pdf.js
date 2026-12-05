/* connectION core — vector wiring PDF builder (pdf-lib, standard Helvetica only, no font files, no images).
 * Pure ESM: no DOM, no Node APIs (no fs / Buffer / process). Returns a Uint8Array, so the same builder runs in
 * Cloudflare Workers, Node, and any modern browser (Chrome, Edge, Firefox, Safari incl. iOS).
 * Diagrams are the app's own SVG (js/render.js buildSvg, light theme) translated element-by-element into PDF
 * vector operators, so the PDF shows exactly what the app's Data / Power views draw. */
import { PDFDocument, StandardFonts } from "pdf-lib";

const PW = 792, PH = 612, M = 30; // US Letter landscape, points
const K = 0.5522847498; // bezier circle constant

/* WinAnsi-safe text for the standard fonts. */
const MAP = { "▶": ">", "■": "", "▣": "", "→": "->", "←": "<-", "≤": "<=", "≥": ">=", "²": "2", "÷": "/", "✓": "OK", "≈": "~", "Ω": "ohm", "×": "x", "\u00a0": " " };
export function pdfText(s) {
  return String(s == null ? "" : s).replace(/[^\x20-\x7E\u00A1-\u00FF—–‘’“”•…·]/g, (ch) => (MAP[ch] != null ? MAP[ch] : "")).trim();
}
/* en-US number format without Intl (toLocaleString is slow in V8 and dominated the profile). */
const fmt = (n, d = 0) => {
  if (n == null || !isFinite(n)) return "-";
  const neg = n < 0, s = Math.abs(Number(n)).toFixed(d), dot = s.indexOf("."), ip = dot < 0 ? s : s.slice(0, dot);
  let out = ""; for (let i = 0; i < ip.length; i++) { if (i && (ip.length - i) % 3 === 0) out += ","; out += ip[i]; }
  return (neg && +s !== 0 ? "-" : "") + out + (dot < 0 ? "" : s.slice(dot));
};
const hex = (h) => { h = String(h || "#000"); if (h.length === 4) h = "#" + h[1] + h[1] + h[2] + h[2] + h[3] + h[3]; return [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255]; };

/* ---------- minimal vector canvas: writes raw PDF content-stream text (top-left origin, y down) ----------
 * Raw operator strings instead of pdf-lib operator objects: ~10x less CPU on big walls (no per-number objects). */
const WIN = { "—": 0x97, "–": 0x96, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "…": 0x85 };
const n2 = (v) => { const r = Math.round(v * 10) / 10; return r === 0 ? "0" : String(r); }; // 0.1 pt (0.035 mm) precision
const HEXB = Array.from({ length: 256 }, (_, i) => (i < 16 ? "0" : "") + i.toString(16).toUpperCase());
class Pen {
  constructor(doc, fonts, compress) {
    this.doc = doc; this.fonts = fonts; this.compress = compress; this.page = null; this.buf = null; this.streams = [];
    // per-character width tables (1/1000 em) from the standard-font AFM metrics, built once per document
    this.wt = { n: new Float64Array(256).fill(-1), b: new Float64Array(256).fill(-1) };
  }
  addPage() {
    this.flush();
    this.page = this.doc.addPage([PW, PH]); this.buf = []; this.gs = new Map();
    this.fk = { n: this.page.node.newFontDictionary("F", this.fonts.n.ref).toString(), b: this.page.node.newFontDictionary("F", this.fonts.b.ref).toString() };
    return this.page;
  }
  flush() {
    if (!this.page || !this.buf.length) return;
    this.streams.push({ page: this.page, text: this.buf.join("\n") }); this.buf = [];
  }
  /* Attach every page's content stream. compress: "native" (CompressionStream, C++ in Workers/browsers),
   * "pako" (pdf-lib's JS deflate, slow), or false (raw). */
  async finish() {
    this.flush();
    const native = this.compress === "native" && typeof CompressionStream !== "undefined";
    for (const { page, text } of this.streams) {
      const bytes = latin1(text); let stream;
      if (native) stream = this.doc.context.stream(await deflate(bytes), { Filter: "FlateDecode" });
      else if (this.compress === "pako") stream = this.doc.context.flateStream(bytes);
      else stream = this.doc.context.stream(bytes);
      page.node.addContentStream(this.doc.context.register(stream));
    }
    this.streams = [];
  }
  gsName(fa, sa) {
    fa = fa == null ? 1 : Math.round(fa * 100) / 100; sa = sa == null ? 1 : Math.round(sa * 100) / 100; if (fa >= 1 && sa >= 1) return null;
    const k = fa + "/" + sa; let n = this.gs.get(k);
    if (!n) { n = this.page.node.newExtGState("GS", this.doc.context.obj({ Type: "ExtGState", ca: fa, CA: sa })).toString(); this.gs.set(k, n); }
    return n;
  }
  alpha(fa, sa) { const n = this.gsName(fa, sa); if (n) this.buf.push(n + " gs"); }
  path(pts, closed) { let s = n2(pts[0][0]) + " " + n2(PH - pts[0][1]) + " m"; for (let i = 1; i < pts.length; i++) s += " " + n2(pts[i][0]) + " " + n2(PH - pts[i][1]) + " l"; this.buf.push(closed ? s + " h" : s); }
  rrPath(x, y, w, h, rx) {
    rx = Math.max(0, Math.min(rx || 0, w / 2, h / 2));
    if (!rx) { this.buf.push(`${n2(x)} ${n2(PH - y - h)} ${n2(w)} ${n2(h)} re`); return; }
    const k = rx * K, X = n2, Y = (v) => n2(PH - v);
    this.buf.push(`${X(x + rx)} ${Y(y)} m ${X(x + w - rx)} ${Y(y)} l ${X(x + w - rx + k)} ${Y(y)} ${X(x + w)} ${Y(y + rx - k)} ${X(x + w)} ${Y(y + rx)} c ` +
      `${X(x + w)} ${Y(y + h - rx)} l ${X(x + w)} ${Y(y + h - rx + k)} ${X(x + w - rx + k)} ${Y(y + h)} ${X(x + w - rx)} ${Y(y + h)} c ` +
      `${X(x + rx)} ${Y(y + h)} l ${X(x + rx - k)} ${Y(y + h)} ${X(x)} ${Y(y + h - rx + k)} ${X(x)} ${Y(y + h - rx)} c ` +
      `${X(x)} ${Y(y + rx)} l ${X(x)} ${Y(y + rx - k)} ${X(x + rx - k)} ${Y(y)} ${X(x + rx)} ${Y(y)} c h`);
  }
  circlePath(cx, cy, r) {
    const X = n2, Y = (v) => n2(PH - v), k = r * K;
    this.buf.push(`${X(cx + r)} ${Y(cy)} m ${X(cx + r)} ${Y(cy + k)} ${X(cx + k)} ${Y(cy + r)} ${X(cx)} ${Y(cy + r)} c ${X(cx - k)} ${Y(cy + r)} ${X(cx - r)} ${Y(cy + k)} ${X(cx - r)} ${Y(cy)} c ` +
      `${X(cx - r)} ${Y(cy - k)} ${X(cx - k)} ${Y(cy - r)} ${X(cx)} ${Y(cy - r)} c ${X(cx + k)} ${Y(cy - r)} ${X(cx + r)} ${Y(cy - k)} ${X(cx + r)} ${Y(cy)} c h`);
  }
  /* st: { fill, stroke, lw, fo (fill opacity), so (stroke opacity), dash: [..], cap: "round", join: "round"|"miter", rx } */
  paint(st, build) {
    const hasF = st.fill && st.fill !== "none", hasS = st.stroke && st.stroke !== "none" && st.lw > 0;
    if (!hasF && !hasS) return;
    const b = this.buf; b.push("q"); this.alpha(hasF ? st.fo : 1, hasS ? st.so : 1);
    if (hasF) b.push(rgb(st.fill) + " rg");
    if (hasS) { b.push(rgb(st.stroke) + " RG " + n2(st.lw) + " w"); if (st.dash && st.dash.length) b.push("[" + st.dash.map(n2).join(" ") + "] 0 d");
      if (st.cap === "round") b.push("1 J"); if (st.join === "round") b.push("1 j"); }
    build();
    b.push(hasF && hasS ? "B Q" : hasF ? "f Q" : "S Q");
  }
  rect(x, y, w, h, st) { this.paint(st, () => this.rrPath(x, y, w, h, st.rx)); }
  line(pts, st) { if (pts.length > 1) this.paint(Object.assign({}, st, { fill: null }), () => this.path(pts, false)); }
  poly(pts, st) { this.paint(st, () => this.path(pts, true)); }
  circle(cx, cy, r, st) { this.paint(st, () => this.circlePath(cx, cy, r)); }
  width(s, size, bold) {
    const t = bold ? this.wt.b : this.wt.n, f = bold ? this.fonts.b : this.fonts.n; let w = 0;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i) & 0xff; let cw = t[c]; if (cw < 0) { cw = f.widthOfTextAtSize(s[i], 1000); t[c] = cw; } w += cw; }
    return w * size / 1000; // standard-font AFM widths, no kerning
  }
  /* text at baseline y. opts: { size, bold, color, anchor: "start"|"middle"|"end", opacity } */
  text(s, x, y, opts) {
    opts = opts || {}; s = pdfText(s); if (!s) return 0;
    const size = opts.size || 9, bold = !!opts.bold, w = this.width(s, size, bold);
    if (opts.anchor === "middle") x -= w / 2; else if (opts.anchor === "end") x -= w;
    const hx = hexText(s), b = this.buf; b.push("q"); this.alpha(opts.opacity, 1);
    b.push(`${rgb(opts.color || "#111")} rg BT ${bold ? this.fk.b : this.fk.n} ${n2(size)} Tf 1 0 0 1 ${n2(x)} ${n2(PH - y)} Tm <${hx}> Tj ET Q`);
    return w;
  }
  wrap(s, size, maxW, bold) {
    const words = pdfText(s).split(" "), lines = []; let cur = "";
    for (const w of words) { const t = cur ? cur + " " + w : w; if (cur && this.width(t, size, bold) > maxW) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur); return lines;
  }
}
const RGB = new Map();
function rgb(h) { let v = RGB.get(h); if (!v) { v = hex(h).map((c) => n2(c * 1000) / 1000).map((c) => String(Math.round(c * 1000) / 1000)).join(" "); RGB.set(h, v); } return v; }
const ENC = new TextEncoder();
function latin1(str) { return ENC.encode(str); } // content streams are pure ASCII (text is written as <hex>)
async function deflate(bytes) {
  const cs = new CompressionStream("deflate"); const w = cs.writable.getWriter(); w.write(bytes); w.close();
  const chunks = []; let len = 0; const rd = cs.readable.getReader();
  for (;;) { const { value, done } = await rd.read(); if (done) break; chunks.push(value); len += value.length; }
  const out = new Uint8Array(len); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; } return out;
}

/* ---------- SVG (js/render.js subset) → vector PDF ---------- */
const EL = /<(rect|line|polyline|polygon|path|circle|text)\b([^>]*?)\/?>(?:([^<]*)<\/text>)?/g;
function attrs(s) { // fast attribute scan (render.js always writes name="value")
  const a = {}; let i = 0;
  for (;;) { const eq = s.indexOf('="', i); if (eq < 0) break; let k = eq - 1; while (k >= 0 && s.charCodeAt(k) > 32) k--; const end = s.indexOf('"', eq + 2); a[s.slice(k + 1, eq)] = s.slice(eq + 2, end); i = end + 1; }
  return a;
}
const unesc = (s) => s.indexOf("&") < 0 ? s : s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
/* The SVG's own coordinate strings (already rounded to 0.1 by render.js) are copied verbatim into the content
 * stream under one cm transform (scale + y-flip), so no per-number parse/format work is needed. */
function drawSvg(pen, svg, bx, by, bw, bh) {
  const vb = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg); const vw = +vb[1], vh = +vb[2];
  const s = Math.min(bw / vw, bh / vh), ox = bx + (bw - vw * s) / 2, oy = by;
  const B = pen.buf, sp = (p) => p.trim().replace(/,/g, " ").split(/\s+/);
  const ml = (list, close) => { let o = list[0] + " " + list[1] + " m"; for (let i = 2; i < list.length; i += 2) o += " " + list[i] + " " + list[i + 1] + " l"; return close ? o + " h" : o; };
  B.push(`q ${n4(s)} 0 0 ${n4(-s)} ${n2(ox)} ${n2(PH - oy)} cm`);
  const paint = (a, geom, canFill) => {
    const hasF = canFill && a.fill && a.fill !== "none", hasS = a.stroke && a.stroke !== "none";
    if (!hasF && !hasS) return;
    const op = a.opacity != null ? +a.opacity : 1, fo = (a["fill-opacity"] != null ? +a["fill-opacity"] : 1) * op;
    let o = "q"; const g = pen.gsName(hasF ? fo : 1, hasS ? op : 1); if (g) o += " " + g + " gs";
    if (hasF) o += " " + rgb(a.fill) + " rg";
    if (hasS) { o += " " + rgb(a.stroke) + " RG " + (a["stroke-width"] || "1") + " w"; if (a["stroke-dasharray"]) o += " [" + a["stroke-dasharray"].replace(/,/g, " ") + "] 0 d";
      if (a["stroke-linecap"] === "round") o += " 1 J"; if (a["stroke-linejoin"] === "round") o += " 1 j"; }
    B.push(o + " " + geom + (hasF && hasS ? " B Q" : hasF ? " f Q" : " S Q"));
  };
  let m, first = true; EL.lastIndex = 0;
  while ((m = EL.exec(svg))) {
    const tag = m[1], a = attrs(m[2]);
    if (first && tag === "rect") { first = false; continue; } // full-canvas background (page is already white)
    first = false;
    if (tag === "rect") {
      const w = +a.width, h = +a.height, rx = a.rx ? +a.rx : 0;
      // small corner radii (cabinet outlines) are drawn square; pills/badges keep their rounded shape
      paint(a, rx > 0.12 * Math.min(w, h) ? rrGeom(+a.x, +a.y, w, h, rx) : `${a.x} ${a.y} ${a.width} ${a.height} re`, true);
    } else if (tag === "polyline") paint(a, ml(sp(a.points), false), false);
    else if (tag === "polygon") paint(a, ml(sp(a.points), true), true);
    else if (tag === "path") paint(a, ml(sp(a.d.replace(/[ML]/g, " ")), false), false);
    else if (tag === "line") paint(a, `${a.x1} ${a.y1} m ${a.x2} ${a.y2} l`, false);
    else if (tag === "circle") paint(a, circGeom(+a.cx, +a.cy, +a.r), true);
    else if (tag === "text") {
      const t = pdfText(unesc(m[3] || "")); if (!t) continue;
      const size = +(a["font-size"] || 10), bold = +(a["font-weight"] || 400) >= 600; let x = +a.x;
      if (a["text-anchor"] === "middle" || a["text-anchor"] === "end") { const w = pen.width(t, size, bold); x -= a["text-anchor"] === "middle" ? w / 2 : w; }
      const g = pen.gsName(a["fill-opacity"] != null ? +a["fill-opacity"] : 1, 1);
      B.push(`q${g ? " " + g + " gs" : ""} ${rgb(a.fill || "#111")} rg BT ${bold ? pen.fk.b : pen.fk.n} ${a["font-size"] || 10} Tf 1 0 0 -1 ${n2(x)} ${a.y} Tm <${hexText(t)}> Tj ET Q`);
    }
  }
  B.push("Q");
  return { w: vw * s, h: vh * s };
}
const n4 = (v) => String(Math.round(v * 1e5) / 1e5);
function rrGeom(x, y, w, h, rx) { // rounded rect in SVG (y-down) user space
  rx = Math.min(rx, w / 2, h / 2); const k = rx * K, X = n2;
  return `${X(x + rx)} ${X(y)} m ${X(x + w - rx)} ${X(y)} l ${X(x + w - rx + k)} ${X(y)} ${X(x + w)} ${X(y + rx - k)} ${X(x + w)} ${X(y + rx)} c ${X(x + w)} ${X(y + h - rx)} l ` +
    `${X(x + w)} ${X(y + h - rx + k)} ${X(x + w - rx + k)} ${X(y + h)} ${X(x + w - rx)} ${X(y + h)} c ${X(x + rx)} ${X(y + h)} l ${X(x + rx - k)} ${X(y + h)} ${X(x)} ${X(y + h - rx + k)} ${X(x)} ${X(y + h - rx)} c ` +
    `${X(x)} ${X(y + rx)} l ${X(x)} ${X(y + rx - k)} ${X(x + rx - k)} ${X(y)} ${X(x + rx)} ${X(y)} c h`;
}
function circGeom(cx, cy, r) {
  const k = r * K, X = n2;
  return `${X(cx + r)} ${X(cy)} m ${X(cx + r)} ${X(cy + k)} ${X(cx + k)} ${X(cy + r)} ${X(cx)} ${X(cy + r)} c ${X(cx - k)} ${X(cy + r)} ${X(cx - r)} ${X(cy + k)} ${X(cx - r)} ${X(cy)} c ` +
    `${X(cx - r)} ${X(cy - k)} ${X(cx - k)} ${X(cy - r)} ${X(cx)} ${X(cy - r)} c ${X(cx + k)} ${X(cy - r)} ${X(cx + r)} ${X(cy - k)} ${X(cx + r)} ${X(cy)} c h`;
}
function hexText(s) { let hx = ""; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); hx += HEXB[c < 256 ? c : (WIN[s[i]] || 0x20)]; } return hx; }

/* ---------- report content (mirrors js/export.js so the API PDF reads like the app's PDF) ---------- */
function summaryRows(res) {
  const S = res.summary, P = res.power, D = res.data;
  if (res.brand === "samsung") {
    const C = P.configurator;
    return [["Cabinets", `${S.cabinets} (${S.cols} x ${S.rows}) Samsung ${res.cab.name}${res.cab.model ? " " + res.cab.model : ""}`],
      ["Wall size", `${fmt(S.wFt, 2)} x ${fmt(S.hFt, 2)} ft (${fmt(S.wMm)} x ${fmt(S.hMm)} mm)`], ["Diagonal", `${fmt(S.diagIn, 1)} in`],
      ["Resolution", `${S.resW} x ${S.resH} (${fmt(S.px)} px)`], ["Weight", `${fmt(S.lbs)} lb / ${fmt(S.kg, 1)} kg (cabinets only)`],
      ["Power max / typ", `${fmt(S.maxW)} W / ${S.avgW != null ? fmt(S.avgW) + " W" : "-"}`], [`Amps @${P.volts}V max`, `${fmt(S.maxA, 1)} A (Samsung max W, no PF adder)`],
      ["Heat max", `${fmt(S.btuMax)} BTU/h`], ["S-Box", `${S.ctrlLabel} - ${res.ctrl.trunk === "fiber" ? "fiber ONE CONNECT" : "copper HDBT Cat6 STP"} trunk`],
      ["I/G cards", `${D.ig.count} x ${D.ig.type.name} (${/\s/.test(D.ig.type.sku) ? "supplied with S-Box" : D.ig.type.sku})${D.ig.addOn ? `; ${D.ig.addOn.qty} x ${D.ig.addOn.sku}` : ""}`],
      ["I/G blocks (data ports)", `${S.dataRuns} (max ${D.blockMax[0]} x ${D.blockMax[1]} cabinets / ${fmt(D.portPx)} px per I/G)`],
      [`${P.breakerA} A circuits @${P.volts}V`, `${S.circuits} (${S.powerRuns} daisy chains, max ${P.runCap} cabinets/chain)`],
      ["Circuit limit", `${fmt(P.circuitLimit)} W per ${P.breakerA} A circuit @${P.volts}V (${res.cfg.circuitBasis === "max" ? "100%" : "NEC 80% continuous"})`],
      ["Configurator min circuits (ref.)", C ? `110V ${C.v110.circuits} / 208V ${C.v208.circuits} / 230V-13A ${C.v230x13.circuits} / 230V-16A ${C.v230x16.circuits}` : "-"]];
  }
  return [["Cabinets", `${S.cabinets} (${S.cols} x ${S.rows}) Absen ${res.cab.name}`], ["Wall size", `${fmt(S.wFt, 2)} x ${fmt(S.hFt, 2)} ft (${fmt(S.wMm)} x ${fmt(S.hMm)} mm)`],
    ["Diagonal", `${fmt(S.diagIn, 1)} in`], ["Resolution", `${S.resW} x ${S.resH} (${fmt(S.px)} px)`], ["Weight", `${fmt(S.lbs)} lb / ${fmt(S.kg, 1)} kg (cabinets only)`],
    ["Power max / typ", `${fmt(S.maxW)} W / ${fmt(S.avgW)} W`], [`Amps @${P.volts}V max / typ`, `${fmt(S.maxA, 1)} A / ${fmt(S.avgA, 1)} A`],
    ["Design load", `${fmt(S.designVA)} ${res.cfg.absenFactor ? "VA (Absen /0.9 PF x 1.15)" : "W"} = ${fmt(S.designA, 1)} A`], ["Heat max / typ", `${fmt(S.btuMax)} / ${fmt(S.btuAvg)} BTU/h`],
    ["Controllers", S.controllers ? `${S.ctrlLabel} (${res.cfg.bitDepth}-bit)` : "-"], ["Data home runs (ports)", `${S.dataRuns} (max ${D.perPort} cabinets / ${fmt(D.portPx)} px per port)`],
    [`${P.breakerA} A circuits @${P.volts}V`, `${S.circuits} (${S.powerRuns} power home runs, max ${P.runCap} cabinets/run - ${P.limitedBy})`],
    ["Circuit limit", `${fmt(P.circuitLimit)} W per ${P.breakerA} A circuit @${P.volts}V (${res.cfg.circuitBasis === "max" ? "100%" : "NEC 80% continuous"})`]];
}
function provenance(res) {
  const d = res.derived, P = res.power, cab = res.cab;
  if (res.brand === "samsung") return [
    `Cabinet: Samsung ${cab.name} ${cab.model || ""} ${cab.wMm}x${cab.hMm}x${cab.dMm} mm, ${cab.pxW}x${cab.pxH} px, ${cab.kg} kg, ${cab.wMax} W max per cabinet.`,
    `Daisy chain: ${cab.chain110} cabinets @110 V / ${cab.chain220} @220 V - ${(cab.chainSrc || "manual").toUpperCase()}. Planner run cap ${P.runCap} at ${P.volts} V (${P.limitedBy}).`,
    `Circuit capacity: ${P.capCircuit} cabinets per ${P.breakerA} A circuit at ${fmt(P.loadPer)} W each (${P.basisLabel || ""}) - NEC CALCULATION. No power-factor adder.`,
    `Data: S-Box ${res.ctrl.name} ${res.ctrl.ports} ports -> ${res.ctrl.trunk === "fiber" ? "fiber" : "HDBT copper"} trunk -> I/G card (${res.data.ig.type.sku}) -> OCM chain -> OCM return to I/G. 1 I/G <= ${fmt(res.data.portPx)} px = ${res.data.blockMax[0]}x${res.data.blockMax[1]} cabinets.`,
    `I/G card: ${res.data.ig.type.igNotes || "-"}`, "Power rule: " + cab.runNote, "Data rule: " + cab.dataNote];
  return [
    `Cabinet: ${cab.name} ${cab.wMm}x${cab.hMm}x${cab.dMm} mm, ${cab.pxW}x${cab.pxH} px, ${cab.kg} kg, ${cab.wM2Max}/${cab.wM2Avg} W/m2 (${fmt(d.maxW, 1)}/${fmt(d.avgW, 1)} W per panel) - DATASHEET.`,
    `Power run cap @${P.volts} V (${d.runLabel} column): ${d.runCap} cabinets per main cable - ${d.runSrc === "manual" ? (P.volts === 208 ? "OFFICIAL MANUAL " + d.run220 + " at 220 V, scaled x 208/220 (floored) so cable amperage stays within Absen's rating" : "OFFICIAL MANUAL") : "ESTIMATED (no published figure; conservative, confirm with Absen)"}.`,
    `Circuit capacity: ${P.capCircuit} cabinets per ${P.breakerA} A circuit at ${fmt(P.loadPer, 1)} ${res.cfg.absenFactor ? "VA" : "W"} each - NEC CALCULATION.`,
    `Data: max ${fmt(res.data.portPx)} px per port (NovaStar ${res.ctrl.name} spec & Absen manual 655,360 px ceiling) = ${res.data.perPort} cabinets per port.`,
    "Power rule: " + cab.runNote, "Data rule: " + cab.dataNote];
}
function legendTable(res, mode, PAL) {
  if (mode === "data" && res.brand === "samsung") return { head: ["I/G", "S-Box port", "Block", "Cabinets", "I/G -> OCM chain -> return", "Pixels", "% FHD"], w: [70, 80, 50, 60, 220, 80, 60],
    rows: res.data.chains.map((ch) => { const s = ch.cells[0], e = ch.cells[ch.cells.length - 1];
      return { color: PAL[ch.id % PAL.length], cells: [ch.igLabel, ch.label, `${ch.block.w}x${ch.block.h}`, ch.cells.length, `C${s[0]}-R${s[1]} -> C${e[0]}-R${e[1]}${ch.ret ? " -> IG" : ""}${ch.leaps ? ` (leapfrog x${ch.leaps})` : ""}`, fmt(ch.px), fmt(ch.pct * 100) + "%"] }; }) };
  if (mode === "data") return { head: ["Chain", "Controller", "Port", "Cabinets", "Start -> End", "Pixels", "% port"], w: [80, 80, 50, 60, 180, 90, 60],
    rows: res.data.chains.map((ch) => { const s = ch.cells[0], e = ch.cells[ch.cells.length - 1];
      return { color: PAL[ch.id % PAL.length], cells: [ch.label, `CTRL ${ch.ctrl}`, `P${ch.port}`, ch.cells.length, `C${s[0]}-R${s[1]} -> C${e[0]}-R${e[1]}`, fmt(ch.px), fmt(ch.pct * 100, 1) + "%"] }; }) };
  return { head: ["Run", "Circuit", "Receptacle", "Cabinets", "Start -> End", "Max W", `Circuit A / % of ${res.power.breakerA} A @${res.power.volts}V`], w: [70, 60, 80, 60, 180, 70, 160],
    rows: res.power.runs.map((ru) => { const k = res.power.circuits[ru.circuit - 1]; const s = ru.cells[0], e = ru.cells[ru.cells.length - 1];
      return { color: PAL[(ru.circuit - 1) % PAL.length], cells: [ru.label, `CKT ${ru.circuit}`, k.receptacle, ru.cells.length, `C${s[0]}-R${s[1]} -> C${e[0]}-R${e[1]}`, fmt(ru.maxW), `${fmt(k.amps, 1)} A / ${fmt(k.pctBreaker * 100)}%`] }; }) };
}

/* buildWiringPdf(res, { Render, catalogVersion, reference, date, compress = "native" | "pako" | false }) → Promise<Uint8Array>
 * res = engine result (planWall(...).res). Render = js/render.js API (buildSvg, lineLegend, PALETTE). */
export async function buildWiringPdf(res, opts) {
  opts = opts || {}; const Render = opts.Render; if (!Render) throw new Error("buildWiringPdf: Render (js/render.js) is required");
  const PAL = Render.PALETTE, sam = res.brand === "samsung", P = res.power;
  const doc = await PDFDocument.create({ updateMetadata: false });
  const fonts = { n: await doc.embedFont(StandardFonts.Helvetica), b: await doc.embedFont(StandardFonts.HelveticaBold) };
  const pen = new Pen(doc, fonts, opts.compress == null ? "native" : opts.compress);
  const mfr = sam ? "Samsung" : "Absen", ctrlBrand = sam ? "Samsung S-Box" : "NovaStar";
  const vA = `${P.volts} VAC / ${P.breakerA} A`;
  const date = opts.date || new Date().toISOString().slice(0, 10);
  const ref = opts.reference ? pdfText(opts.reference) : "-";
  let page = 0;
  const head = (sub) => {
    pen.addPage(); page++;
    pen.rect(0, 0, PW, 58, { fill: "#0d1117" }); pen.rect(0, 58, PW, 3, { fill: "#ffb000" });
    pen.text(`connectION  |  dvLED WIRING PLAN - ${sub}`, M, 22, { size: 13, bold: true, color: "#ffb000" });
    pen.text(`Ion Visual Solutions    Reference: ${ref}    Date: ${date}    Catalog v${opts.catalogVersion || "-"}`, M, 37, { size: 8.5, color: "#e8edf2" });
    pen.text(`${mfr} ${res.cab.name}  ${res.cfg.cols}x${res.cfg.rows}  |  ${res.summary.ctrlLabel}${sam ? ` (${res.ctrl.trunk})  |  ${res.data.ig.count} I/G cards` : ""}  |  ${vA}  |  FRONT VIEW - looking at display face`, M, 50, { size: 8.5, color: "#e8edf2" });
    pen.text("ION VISUAL SOLUTIONS", PW - M, 22, { size: 9, bold: true, color: "#e8edf2", anchor: "end" });
    pen.text(`Page ${page}  |  Catalog v${opts.catalogVersion || "-"}  |  Generated by the connectION wiring API  |  Planning aid - verify with manufacturer documents and electrician of record.`, M, PH - 14, { size: 7, color: "#6e6e6e" });
    return 80;
  };
  const table = (y, t, sub) => {
    const xs = []; let x = M + 14; t.w.forEach((w) => { xs.push(x); x += w; });
    const hdr = (yy) => { pen.rect(M - 4, yy - 10, PW - 2 * M + 8, 14, { fill: "#eef1f4" }); t.head.forEach((h, i) => pen.text(h, xs[i], yy, { size: 8, bold: true, color: "#555" })); };
    hdr(y); y += 4;
    t.rows.forEach((row, i) => {
      y += 13; if (y > PH - 30) { y = head(sub + " (cont.)") + 6; hdr(y); y += 17; }
      if (i % 2) pen.rect(M - 4, y - 9.5, PW - 2 * M + 8, 13, { fill: "#f7f8fa" });
      pen.rect(M, y - 8, 9, 9, { fill: row.color });
      row.cells.forEach((v, j) => pen.text(String(v), xs[j], y, { size: 8 }));
    });
    return y;
  };
  const para = (y, lines, size, sub, color) => { for (const l of lines) for (const w of pen.wrap(l, size, PW - 2 * M)) { y += size + 3.5; if (y > PH - 30) y = head(sub + " (cont.)") + 6; pen.text(w, M, y, { size, color }); } return y; };

  // ---- Page 1: title block + summary ----
  let y = head("WALL SPECS SUMMARY");
  const tb = [["Manufacturer", `${mfr} (${ctrlBrand} control)`], ["Model", `${res.cab.name}${res.cab.model && res.cab.model !== res.cab.name ? " / " + res.cab.model : ""}  (${res.cab.id})  ${res.cab.pitch} mm`],
    ["Matrix", `${res.cfg.cols} x ${res.cfg.rows} cabinets (${res.summary.cabinets})`], ["Voltage / breaker", `${P.volts} VAC, ${P.breakerA} A branch circuits, ${res.cfg.circuitBasis === "max" ? "100%" : "NEC 80%"} loading`],
    ["Reference", ref], ["Catalog version", opts.catalogVersion || "-"], ["Date", date]];
  pen.rect(M, y - 4, PW - 2 * M, tb.length * 14 + 12, { fill: "#f4f6f8", stroke: "#c9d0d6", lw: 0.6, rx: 4 });
  tb.forEach(([k, v], i) => { const yy = y + 10 + i * 14; pen.text(k, M + 10, yy, { size: 9, bold: true, color: "#444" }); pen.text(v, M + 130, yy, { size: 9 }); });
  y += tb.length * 14 + 30;
  pen.text("Wall specifications", M, y, { size: 12, bold: true }); y += 6;
  const sr = summaryRows(res); const colW = (PW - 2 * M) / 2;
  sr.forEach(([k, v], i) => { const cx = M + (i % 2) * colW, yy = y + 14 + Math.floor(i / 2) * 15;
    pen.text(k, cx, yy, { size: 8.5, bold: true, color: "#444" }); const lines = pen.wrap(v, 8.5, colW - 145); pen.text(lines[0] + (lines.length > 1 ? " ..." : ""), cx + 140, yy, { size: 8.5 }); });
  y += 14 + Math.ceil(sr.length / 2) * 15 + 10;
  y += 4; pen.text("Cabinet & rule provenance", M, y, { size: 11, bold: true });
  y = para(y + 2, provenance(res), 8, "WALL SPECS");
  const warns = (res.warnings || []).concat(res.data.warnings && res.data.warnings !== res.warnings ? res.data.warnings.filter((w) => !(res.warnings || []).includes(w)) : []);
  if (warns.length) { y += 18; if (y > PH - 50) y = head("NOTES"); pen.text("Notes & warnings", M, y, { size: 11, bold: true, color: "#b45309" }); y = para(y + 2, warns.map((w) => "NOTE: " + w), 8, "NOTES", "#7a3e00"); }
  if (sam && res.bom && res.bom.length) { y += 18; if (y > PH - 60) y = head("BILL OF MATERIALS"); pen.text("Samsung cabling bill of materials", M, y, { size: 11, bold: true }); y = para(y + 2, res.bom.map((b) => `${b.qty} x ${b.item}${b.note ? "  -  " + b.note : ""}`), 8, "BILL OF MATERIALS"); }

  // ---- Diagrams + legends ----
  for (const mode of ["data", "power"]) {
    const sub = mode === "data" ? "DATA WIRING DIAGRAM" : `POWER WIRING DIAGRAM (${vA})`;
    y = head(sub);
    drawSvg(pen, Render.buildSvg(res, mode, { theme: "light" }), M, y, PW - 2 * M, PH - y - 26);
    const lsub = mode === "data" ? "DATA LEGEND" : "POWER LEGEND"; y = head(lsub);
    if (mode === "data") {
      pen.text(sam ? "S-Boxes and I/G cards" : "Controllers", M, y, { size: 10, bold: true });
      const ks = (res.data.controllers || []).map((k) => sam
        ? `S-Box ${k.index}: Samsung ${res.ctrl.name} - ${k.ports.length}/${res.ctrl.ports} ports -> I/G ${k.ports.map((id) => res.data.chains[id].igLabel).join(", ")} - region ${k.regionW}x${k.regionH}`
        : `${res.ctrl.modular ? "CARD" : "CTRL"} ${k.index}: NovaStar ${res.ctrl.modular ? `${res.ctrl.unitName} ${Math.ceil(k.index / res.ctrl.cardsPerUnit)} / ${res.ctrl.cardName}` : res.ctrl.name} - ${k.ports.length}/${res.ctrl.ports} ports - ${fmt(k.px)} px (${fmt(k.pct * 100, 1)}% of ${fmt(res.ctrl.maxPx)}) - region ${k.regionW}x${k.regionH}`);
      if (sam) ks.push(`I/G card: ${res.data.ig.type.name} - SKU ${res.data.ig.type.sku}.`);
      y = para(y, ks, 8.5, lsub) + 10;
    } else {
      pen.text(`Circuits (${P.breakerA} A breakers @ ${P.volts} V, limit ${fmt(P.circuitLimit)} W each)`, M, y, { size: 10, bold: true });
      y = para(y, P.circuits.map((k) => `CKT ${k.index}: ${k.runs.length} run${k.runs.length > 1 ? "s" : ""} (${k.runs.map((id) => P.runs[id].letter).join(", ")}) - ${k.cabs} cabinets - ${fmt(k.load)} ${sam || !res.cfg.absenFactor ? "W" : "VA"} - ${fmt(k.amps, 1)} A (${fmt(k.pctBreaker * 100)}% of breaker) - ${k.receptacle} receptacle`), 8.5, lsub);
      y = para(y, [`Runs on the same circuit share one ${P.breakerA} A (${P.volts} V) breaker via duplex (2 runs) or quad (3-4 runs) receptacle. Dash style on diagram: A solid, B dashed, C dotted, D dash-dot.`], 8.5, lsub, "#444") + 10;
    }
    const LL = Render.lineLegend(res, mode);
    if (y > PH - 80) y = head(lsub + " (cont.)");
    pen.text("Line style legend", M, y, { size: 10, bold: true });
    LL.items.forEach((it) => { y += 15; const st = { stroke: "#141414", lw: 2, cap: "round", dash: it.dash ? it.dash.split(" ").map((v) => v * 2.2) : null };
      if (it.zag) pen.line([[M + 2, y - 3], [M + 27, y - 10], [M + 52, y - 3]], st); else pen.line([[M + 2, y - 3], [M + 52, y - 3]], st);
      const w = pen.text(it.name + ":", M + 62, y, { size: 8.5, bold: true }); const d = pen.wrap(it.desc, 8.5, PW - 2 * M - 70 - w)[0]; pen.text(d, M + 66 + w, y, { size: 8.5 }); });
    y = para(y + 2, LL.notes, 8, lsub, "#5a5a5a") + 16;
    if (y > PH - 60) y = head(lsub + " (cont.)");
    table(y, legendTable(res, mode, PAL), lsub);
  }
  await pen.finish();
  doc.setTitle(`connectION wiring - ${mfr} ${res.cab.name} ${res.cfg.cols}x${res.cfg.rows} @ ${P.volts} V`); doc.setProducer("connectION wiring API (pdf-lib)"); doc.setCreator("connectION");
  return doc.save({ useObjectStreams: false });
}

export { summaryRows, legendTable, drawSvg };
