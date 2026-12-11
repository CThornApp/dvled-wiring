/* IVS dvLED Wiring Planner — PNG & PDF documentation export (client-side, no server). */
(function () {
  "use strict";
  const pdfSafe = (t) => String(t).replace(/×/g, "x").replace(/²/g, "2").replace(/÷/g, "/").replace(/[—–]/g, "-").replace(/≤/g, "<=").replace(/≥/g, ">=").replace(/[“”]/g, '"').replace(/[’]/g, "'");
  const fmt = (n, d = 0) => (n == null || !isFinite(n)) ? "-" : Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const P = () => window.IVSRender.PALETTE;

  /* Rasterise an SVG string to a canvas of the given pixel width. */
  function svgToCanvas(svgStr, pxW) {
    return new Promise((resolve, reject) => {
      const m = svgStr.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/); const vw = +m[1], vh = +m[2];
      const W = Math.round(pxW), H = Math.round(pxW * vh / vw);
      const sized = svgStr.replace(/width="[\d.]+" height="[\d.]+"/, `width="${W}" height="${H}"`);
      const img = new Image();
      img.onload = () => { const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d"); g.drawImage(img, 0, 0, W, H); resolve(c); };
      img.onerror = () => reject(new Error("Could not rasterise diagram"));
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(sized);
    });
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not rasterise diagram"));
      img.src = src;
    });
  }

  /* PDF drawings stay sharp when zoomed: size the raster so the smallest label is about 11 px.
     Render in tiles under 2048 px so phone browsers are not asked for one huge canvas. */
  function diagramRasterWidth(svgStr) {
    const m = svgStr.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
    const vw = +m[1];
    const sizes = [...svgStr.matchAll(/font-size="([\d.]+)"/g)].map((x) => +x[1]).filter((n) => n > 0);
    const minFs = sizes.length ? Math.min(...sizes) : 0;
    const needed = minFs ? Math.ceil(11 * vw / minFs) : 12000;
    return Math.max(3000, Math.min(needed, 20000));
  }

  async function svgToDiagramTiles(svgStr, pxW, tileMax = 2048) {
    const m = svgStr.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
    const vw = +m[1], vh = +m[2];
    const W = Math.round(pxW), H = Math.max(1, Math.round(pxW * vh / vw));
    const base = svgStr.includes("preserveAspectRatio=") ? svgStr : svgStr.replace("<svg ", '<svg preserveAspectRatio="none" ');
    const list = [];
    for (let y = 0; y < H; y += tileMax) {
      for (let x = 0; x < W; x += tileMax) {
        const tw = Math.min(tileMax, W - x);
        const th = Math.min(tileMax, H - y);
        const sx = (x / W) * vw, sy = (y / H) * vh, sw = (tw / W) * vw, sh = (th / H) * vh;
        let part = base.replace(/viewBox="0 0 [\d.]+ [\d.]+"/, `viewBox="${sx} ${sy} ${sw} ${sh}"`);
        part = part.replace(/width="[\d.]+" height="[\d.]+"/, `width="${tw}" height="${th}"`);
        const img = await loadImage("data:image/svg+xml;charset=utf-8," + encodeURIComponent(part));
        const c = document.createElement("canvas");
        c.width = tw; c.height = th;
        const g = c.getContext("2d");
        if (!g) throw new Error("Could not rasterise diagram");
        g.fillStyle = "#ffffff";
        g.fillRect(0, 0, tw, th);
        g.drawImage(img, 0, 0, tw, th);
        list.push({ x, y, w: tw, h: th, data: c.toDataURL("image/png") });
        c.width = 0; c.height = 0;
      }
    }
    return { W, H, list };
  }

  let _logo = null;
  function loadLogo() {
    if (_logo) return _logo;
    _logo = new Promise((resolve) => {
      const img = new Image(); img.onload = () => resolve(img); img.onerror = () => resolve(null); img.src = "assets/ion-logo-tm-sm.png";
    });
    return _logo;
  }
  function legendLines(app, mode) { return window.IVSRender.lineLegend(app.res, mode); }
  function dashArr(d, k) { return d ? d.split(" ").map((v) => v * k) : []; }

  function fileBase(app) {
    const s = app.state, r = app.res;
    const proj = (s.proj || "").trim().replace(/[^\w\-]+/g, "_");
    return [r.cab.name.replace(/\s+/g, ""), `${r.cfg.cols}X${r.cfg.rows}`, proj].filter(Boolean).join("_");
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = name; a.rel = "noopener";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  async function deliver(blob, name, app) {
    // Mobile: prefer native share sheet ("Save to Files/Photos") when files can be shared; else download.
    try {
      const file = new File([blob], name, { type: blob.type });
      if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) { await navigator.share({ files: [file], title: name }); return; }
    } catch (e) { if (e && e.name === "AbortError") return; }
    download(blob, name); app.toast && app.toast("Saved " + name);
  }


  /* Absen bill of materials. Product names only (NX1.8, KLCOB1.2 V2), no manufacturer part numbers.
     Line shape matches the Samsung BOM: "qty x item - note". */
  function absenBom(app) {
    const r = app.res, S = r.summary, cat = app.cat;
    const items = [];
    const counts = (r.mixed && r.mixed.layout && r.mixed.layout.counts) ? r.mixed.layout.counts : null;
    const ids = counts ? Object.keys(counts) : [r.cab.id];
    ids.forEach((id) => {
      const cab = cat.cabinets.find((c) => c.id === id) || r.cab;
      const qty = counts ? counts[id] : S.cabinets;
      const size = counts && id !== r.cab.id ? ` - ${cab.wMm}x${cab.hMm} mm` : "";
      items.push({ qty, item: `${cab.name} cabinet${size}`, note: "" });
    });
    const ctrl = r.ctrl;
    if (ctrl && S.controllers) {
      const units = S.units != null ? S.units : S.controllers;
      if (ctrl.modular) {
        items.push({ qty: units, item: `NovaStar ${ctrl.unitName || ctrl.name}`, note: "" });
        items.push({ qty: S.controllers, item: `NovaStar ${ctrl.cardName || "output card"}`, note: "" });
      } else {
        items.push({ qty: units, item: `NovaStar ${ctrl.name}`, note: "" });
      }
    }
    const series = String(r.cab.series || "");
    const dataName = /KLCOB/.test(series) ? "KLCOB V2 main data cable 20 m" : "Universal main data cable 20 m";
    if (S.dataRuns != null) items.push({ qty: S.dataRuns, item: dataName, note: "One per data home run" });
    const chains = (r.data && r.data.chains) ? r.data.chains.length : null;
    const cabCount = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : S.cabinets;
    if (chains != null) items.push({ qty: Math.max(0, cabCount - chains), item: "Data cable cabinet to cabinet", note: "Inter-cabinet data jumpers" });
    let pwrName = "Main power cable";
    if (/^NX/.test(series)) pwrName = "A27/NX/CL main power cable";
    else if (/K V3/.test(series) || /KLCOB Pro/.test(series)) pwrName = "Main power cable 5 m";
    if (S.powerRuns != null) items.push({ qty: S.powerRuns, item: pwrName, note: `One per power home run - ${S.circuits} x ${r.power.breakerA} A circuits @ ${r.power.volts} V` });
    const runs = (r.power && r.power.runs) ? r.power.runs.length : null;
    if (runs != null) items.push({ qty: Math.max(0, cabCount - runs), item: "Power extension cable cabinet to cabinet", note: "Inter-cabinet power jumpers" });
    return items;
  }

  /* PDF BOM lines use product names only. Drop Samsung LH model codes and other manufacturer part numbers. */
  function bomItemText(item) {
    return String(item || "")
      .replace(/\s*\((?:LH[0-9A-Z]+|BN[0-9A-Z-]+|CY-[A-Z0-9]+|[ABDF][0-9]{4}-[0-9]-[0-9]{2})\)/g, "")
      .replace(/\s*-\s*BN[0-9A-Z-]+\.?/g, "")
      .replace(/\bBN[0-9A-Z-]+\.?/g, "")
      .replace(/\bCY-[A-Z0-9]+\b/g, "")
      .replace(/\s{2,}/g, " ")
      .replace(/\s+-\s*$/g, "")
      .replace(/\s+\./g, ".")
      .trim();
  }

  function summaryLinesSam(app) {
    const r = app.res, S = r.summary, P = r.power, D = r.data, C = P.configurator;
    return [
      ["Cabinets", `${S.cabinets} (${S.cols} x ${S.rows}) Samsung ${r.cab.name}${r.cab.model ? " " + r.cab.model : ""}`],
      ["Wall size", `${fmt(S.wFt, 2)} x ${fmt(S.hFt, 2)} ft (${fmt(S.wMm, 0)} x ${fmt(S.hMm, 0)} mm)`],
      ["Diagonal", `${fmt(S.diagIn, 1)} in`], ["Resolution", `${S.resW} x ${S.resH} (${fmt(S.px)} px)`],
      ["Weight", `${fmt(S.lbs)} lb / ${fmt(S.kg, 1)} kg (cabinets only)`],
      ["Power max / typ", `${fmt(S.maxW)} W / ${S.avgW != null ? fmt(S.avgW) + " W" : "-"}`], [`Amps @${P.volts}V max`, `${fmt(S.maxA, 1)} A (Samsung max W, no PF adder)`],
      ["Heat max", `${fmt(S.btuMax)} BTU/h`],
      ["S-Box", `${S.ctrlLabel} - ${r.ctrl.trunk === "fiber" ? "fiber ONE CONNECT" : "copper HDBT Cat6 STP"} trunk`],
      ["I/G cards", `${D.ig.count} x ${D.ig.type.name} (${/\s/.test(D.ig.type.sku) ? "supplied with S-Box" : D.ig.type.sku})${D.ig.addOn ? `; ${D.ig.addOn.qty} x ${D.ig.addOn.sku}` : ""}`],
      ["I/G blocks", `${S.dataRuns} (max ${D.blockMax[0]} x ${D.blockMax[1]} cabinets / ${fmt(D.portPx)} px per I/G)`],
      [`${P.breakerA} A circuits @${P.volts}V`, `${S.circuits} (${S.powerRuns} daisy chains, max ${P.runCap} cabinets/chain)`],
      ["Circuit limit", `${fmt(P.circuitLimit)} W per ${P.breakerA} A circuit @${P.volts}V (${r.cfg.circuitBasis === "max" ? "100%" : "NEC 80% continuous"})`],
      ["Configurator min circuits (ref.)", `110V ${C.v110.circuits} / 208V ${C.v208.circuits} / 230V-13A ${C.v230x13.circuits} / 230V-16A ${C.v230x16.circuits}`]
    ].map(([k, v]) => [k, pdfSafe(v)]);
  }
  function summaryLines(app) { // PDF keeps the stock label set and order, including for mixed walls
    const lines = summaryLinesStock(app), r = app.res;
    if (!r.mixed || !r.power) return lines;
    // The circuits value sits on one line. Keep the same shape as the stock line so it does not run off the page.
    const i = lines.findIndex(([k]) => /circuits @/.test(k));
    if (i >= 0 && r.brand !== "samsung") {
      const S = r.summary;
      const why = String(r.power.limitedBy || "").split(";")[0];
      lines[i] = [lines[i][0], pdfSafe(`${S.circuits} (${S.powerRuns} power home runs, max ${r.power.runCap} cabinets/run - ${why})`)];
    }
    return lines;
  }
  function summaryLinesStock(app) {
    const r = app.res, S = r.summary;
    if (r.brand === "samsung") return summaryLinesSam(app);
    return [
      ["Cabinets", `${S.cabinets} (${S.cols} x ${S.rows}) ${r.cab.name}`],
      ["Wall size", `${fmt(S.wFt, 2)} x ${fmt(S.hFt, 2)} ft (${fmt(S.wMm, 0)} x ${fmt(S.hMm, 0)} mm)`],
      ["Diagonal", `${fmt(S.diagIn, 1)} in`], ["Resolution", `${S.resW} x ${S.resH} (${fmt(S.px)} px)`],
      ["Weight", `${fmt(S.lbs)} lb / ${fmt(S.kg, 1)} kg (cabinets only)`],
      ["Power max / typ", `${fmt(S.maxW)} W / ${fmt(S.avgW)} W`], [`Amps @${r.power.volts}V max / typ`, `${fmt(S.maxA, 1)} A / ${fmt(S.avgA, 1)} A`],
      ["Design load", `${fmt(S.designVA)} ${r.cfg.absenFactor ? "VA (Absen /0.9 PF x 1.15)" : "W"} = ${fmt(S.designA, 1)} A`],
      ["Heat max / typ", `${fmt(S.btuMax)} / ${fmt(S.btuAvg)} BTU/h`],
      ["Controllers", S.controllers ? `${S.ctrlLabel.replace(/×/g, "x")} (${r.cfg.bitDepth}-bit)` : "-"],
      ["Data home runs", `${S.dataRuns} (max ${r.data.perPort} cabinets / ${fmt(r.data.portPx)} px per port)`],
      [`${r.power.breakerA} A circuits @${r.power.volts}V`, `${S.circuits} (${S.powerRuns} power home runs, max ${r.power.runCap} cabinets/run - ${r.power.limitedBy})`],
      ["Circuit limit", `${fmt(r.power.circuitLimit)} W per ${r.power.breakerA} A circuit @${r.power.volts}V (${r.cfg.circuitBasis === "max" ? "100%" : "NEC 80% continuous"})`]
    ];
  }
  function legendRows(app, mode) {
    const r = app.res;
    if (mode === "data" && r.brand === "samsung") return { head: ["I/G", "S-Box port", "Block", "Cabinets", "I/G -> OCM chain -> return", "Pixels", "% FHD"],
      rows: r.data.chains.map((ch) => { const s = ch.cells[0], e = ch.cells[ch.cells.length - 1];
        return { color: P()[ch.id % P().length], cells: [ch.igLabel, ch.label, `${ch.block.w}x${ch.block.h}`, ch.cells.length, `C${s[0]}-R${s[1]} -> C${e[0]}-R${e[1]}${ch.ret ? " -> IG" : ""}${ch.leaps ? ` (leapfrog x${ch.leaps})` : ""}`, fmt(ch.px), fmt(ch.pct * 100) + "%"] }; }) };
    if (mode === "data") return { head: ["Chain", "Controller", "Port", "Cabinets", "Start -> End", "Pixels", "% port"],
      rows: (r.data.chains || []).map((ch) => { const s = ch.cells[0], e = ch.cells[ch.cells.length - 1];
        return { color: P()[ch.id % P().length], cells: [ch.label, `CTRL ${ch.ctrl}`, `P${ch.port}`, ch.cells.length, `C${s[0]}-R${s[1]} -> C${e[0]}-R${e[1]}`, fmt(ch.px), fmt(ch.pct * 100, 1) + "%"] }; }) };
    return { head: ["Run", "Circuit", "Receptacle", "Cabinets", "Start -> End", "Max W", `Circuit A / % of ${r.power.breakerA} A @${r.power.volts}V`],
      rows: r.power.runs.map((ru) => { const k = r.power.circuits[ru.circuit - 1]; const s = ru.cells[0], e = ru.cells[ru.cells.length - 1];
        return { color: P()[(ru.circuit - 1) % P().length], cells: [ru.label, `CKT ${ru.circuit}`, k.receptacle, ru.cells.length, `C${s[0]}-R${s[1]} -> C${e[0]}-R${e[1]}`, fmt(ru.maxW), `${fmt(k.amps, 1)} A / ${fmt(k.pctBreaker * 100)}%`] }; }) };
  }
  function headerInfo(app, mode) {
    const s = app.state, r = app.res;
    const h = {
      title: `connectION  |  dvLED WIRING PLAN - ${mode === "data" ? "DATA" : `POWER (${(r.power && r.power.volts) || 120} VAC ${(r.power && r.power.breakerA) || 20} A)`}`,
      l2: `Ion Visual Solutions    Project/Quote: ${s.proj || "-"}    Customer: ${s.cust || "-"}    Prepared by: ${s.by || "-"}    Date: ${new Date().toLocaleDateString("en-US")}`,
      l3: r.brand === "samsung"
        ? `Samsung ${r.cab.name}  ${r.cfg.cols}x${r.cfg.rows}  |  ${r.summary.ctrlLabel} (${r.ctrl.trunk})  |  ${r.data.ig.count} I/G cards  |  FRONT VIEW - looking at display face`
        : `Absen ${r.cab.name}  ${r.cfg.cols}x${r.cfg.rows}  |  NovaStar ${r.ctrl.name}  |  FRONT VIEW - looking at display face  |  vertical routing from bottom-left`
    };
    return h;
  }

  /* ---------------- PNG ---------------- */
  async function png(app) {
    const mode = app.mode, r = app.res;
    const W = 2400, pad = 50;
    const diag = await svgToCanvas(window.IVSRender.buildSvg(r, mode, { theme: "light" }), W - pad * 2);
    const sum = summaryLines(app), leg = legendRows(app, mode);
    const maxLeg = 80, legShown = leg.rows.slice(0, maxLeg);
    const LL = legendLines(app, mode), logo = await loadLogo();
    const llH = 60 + (LL.items.length + LL.notes.length) * 36;
    const headH = 190, sumH = 40 + Math.ceil(sum.length / 2) * 38 + llH, legH = 60 + (legShown.length + 1) * 34 + (leg.rows.length > maxLeg ? 40 : 0);
    const H = headH + diag.height + pad + sumH + legH + 80;
    const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
    const hi = headerInfo(app, mode);
    g.fillStyle = "#0d1117"; g.fillRect(0, 0, W, headH - 20); g.fillStyle = "#ffb000"; g.fillRect(0, headH - 26, W, 6);
    g.fillStyle = "#ffb000"; g.font = "bold 46px Helvetica, Arial, sans-serif"; g.fillText(hi.title, pad, 66);
    g.fillStyle = "#e8edf2"; g.font = "28px Helvetica, Arial, sans-serif"; g.fillText(hi.l2, pad, 112); g.fillText(hi.l3, pad, 150);
    if (logo) { const lh = 130, lw = lh * logo.width / logo.height, px0 = W - pad - lw - 28; g.fillStyle = "#fff"; g.beginPath(); g.roundRect ? g.roundRect(px0, 18, lw + 28, lh + 8, 16) : g.rect(px0, 18, lw + 28, lh + 8); g.fill(); g.drawImage(logo, px0 + 14, 22, lw, lh); }
    g.drawImage(diag, pad, headH); let y = headH + diag.height + pad;
    g.fillStyle = "#111"; g.font = "bold 32px Helvetica, Arial, sans-serif"; g.fillText("WALL SPECS", pad, y); y += 16;
    g.font = "24px Helvetica, Arial, sans-serif";
    sum.forEach(([k, v], i) => { const x = pad + (i % 2) * (W / 2), yy = y + 34 + Math.floor(i / 2) * 38; g.fillStyle = "#666"; g.fillText(k, x, yy); g.fillStyle = "#111"; g.fillText(v, x + 300, yy); });
    y += 40 + Math.ceil(sum.length / 2) * 38 + 10;
    g.fillStyle = "#111"; g.font = "bold 32px Helvetica, Arial, sans-serif"; g.fillText("LINE STYLE LEGEND - SOLID vs. DASHED", pad, y); y += 14;
    g.font = "24px Helvetica, Arial, sans-serif";
    LL.items.forEach((it) => { y += 36; g.save(); g.strokeStyle = "#111"; g.lineWidth = 6; g.lineCap = "round"; g.lineJoin = "miter";
      if (it.zag) { g.beginPath(); g.moveTo(pad, y - 8); g.lineTo(pad + 75, y - 28); g.lineTo(pad + 150, y - 8); g.stroke(); }
      else { g.setLineDash(dashArr(it.dash, 6)); g.beginPath(); g.moveTo(pad, y - 8); g.lineTo(pad + 150, y - 8); g.stroke(); }
      g.restore(); g.fillStyle = "#111"; g.fillText(`${it.name}: ${it.desc}`, pad + 175, y); });
    g.fillStyle = "#555"; g.font = "22px Helvetica, Arial, sans-serif";
    LL.notes.forEach((n) => { y += 36; g.fillText(n, pad, y); });
    y += 40;
    g.fillStyle = "#111"; g.font = "bold 32px Helvetica, Arial, sans-serif"; g.fillText(mode === "data" ? "DATA CHAIN LEGEND" : "POWER CIRCUIT / RUN LEGEND", pad, y); y += 46;
    const colX = [pad, pad + 260, pad + 520, pad + 760, pad + 960, pad + 1460, pad + 1760];
    g.font = "bold 22px Helvetica, Arial, sans-serif"; g.fillStyle = "#666"; leg.head.forEach((h, i) => g.fillText(h, colX[i] + (i === 0 ? 34 : 0), y));
    g.font = "22px Helvetica, Arial, sans-serif";
    legShown.forEach((row) => { y += 34; g.fillStyle = row.color; g.fillRect(colX[0], y - 20, 24, 24); g.fillStyle = "#111"; row.cells.forEach((v, i) => g.fillText(String(v), colX[i] + (i === 0 ? 34 : 0), y)); });
    if (leg.rows.length > maxLeg) { y += 40; g.fillStyle = "#b45309"; g.fillText(`+ ${leg.rows.length - maxLeg} more rows - see PDF export for the full legend.`, pad, y); }
    g.fillStyle = "#666"; g.font = "18px Helvetica, Arial, sans-serif";
    g.fillText(`Catalog v${app.cat.version}. Specs from official ${r.brand === "samsung" ? "Samsung manuals, spec sheets & Display Configurator" : "Absen/NovaStar documents"}; ESTIMATED values flagged in app. Planning aid - verify with manufacturer & electrician of record.`, pad, H - 30);
    const blob = await new Promise((res) => c.toBlob(res, "image/png"));
    await deliver(blob, `${fileBase(app)}_${mode.toUpperCase()}.png`, app);
    return blob;
  }

  /* ---------------- PDF ---------------- */
  /* opts.deliver === false: build and return the Blob without downloading/sharing (Sytewise save path). */
  async function pdf(app, opts) {
    opts = opts || {};
    if (!window.jspdf || !window.jspdf.jsPDF) throw new Error("PDF library not loaded yet");
    const { jsPDF } = window.jspdf; const r = app.res;
    const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "letter" });
    const PW = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight(), M = 30;
    let page = 1; const logo = await loadLogo(); const logoUrl = logo ? (() => { const c = document.createElement("canvas"); c.width = logo.width; c.height = logo.height; c.getContext("2d").drawImage(logo, 0, 0); return c.toDataURL("image/png"); })() : null;
    const head = (mode, sub) => {
      const hi = headerInfo(app, mode);
      doc.setFillColor(13, 17, 23); doc.rect(0, 0, PW, 58, "F"); doc.setFillColor(255, 176, 0); doc.rect(0, 58, PW, 3, "F");
      doc.setTextColor(255, 176, 0); doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.text(sub ? hi.title.replace(/ - .*/, " - " + sub) : hi.title, M, 22);
      doc.setTextColor(232, 237, 242); doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.text(hi.l2, M, 37); doc.text(hi.l3, M, 50);
      doc.setTextColor(110); doc.setFontSize(7); doc.text(`Page ${page}  |  Catalog v${app.cat.version}  |  Planning aid - verify with manufacturer documents and electrician of record.`, M, PH - 14);
      doc.setTextColor(0);
      if (logoUrl) { const lh = 44, lw = lh * logo.width / logo.height; doc.setFillColor(255, 255, 255); doc.roundedRect(PW - M - lw - 10, 7, lw + 10, lh + 2, 4, 4, "F"); doc.addImage(logoUrl, "PNG", PW - M - lw - 5, 8, lw, lh); }
    };
    const newPage = (mode, sub) => { doc.addPage(); page++; head(mode, sub); return 78; };
    const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    const table = (mode, y, t, colW) => {
      const xs = []; let x = M + 14; colW.forEach((w) => { xs.push(x); x += w; });
      const hdr = (yy) => { doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.setTextColor(100); t.head.forEach((h, i) => doc.text(h, xs[i], yy)); doc.setTextColor(0); doc.setFont("helvetica", "normal"); };
      hdr(y); y += 4;
      t.rows.forEach((row) => {
        y += 13; if (y > PH - 30) { y = newPage(mode, mode === "data" ? "DATA LEGEND" : "POWER LEGEND") + 10; hdr(y); y += 17; }
        doc.setFillColor(...hex(row.color)); doc.rect(M, y - 8, 9, 9, "F");
        doc.setFontSize(8); row.cells.forEach((v, i) => doc.text(String(v), xs[i], y));
      });
      return y;
    };
    // Page 1: project header + wall specs
    head(app.mode, "WALL SPECS SUMMARY");
    let y = 84; doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.text("Wall specifications", M, y); y += 8;
    doc.setFontSize(9.5);
    summaryLines(app).forEach(([k, v]) => { y += 16; doc.setFont("helvetica", "bold"); doc.text(k, M, y); doc.setFont("helvetica", "normal"); doc.text(v, M + 150, y); });
    y += 26; doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.text("Cabinet & rule provenance", M, y); doc.setFont("helvetica", "normal"); doc.setFontSize(8.5);
    const d = r.derived;
    const lines = r.brand === "samsung" ? [
      `Cabinet: Samsung ${r.cab.name} ${r.cab.model || ""} ${r.cab.wMm}x${r.cab.hMm}x${r.cab.dMm} mm, ${r.cab.pxW}x${r.cab.pxH} px, ${r.cab.kg} kg, ${r.cab.wMax} W max per cabinet.`,
      `Daisy chain: ${r.cab.chain110} cabinets @110 V / ${r.cab.chain220} @220 V - ${(r.cab.chainSrc || "manual").toUpperCase()}. Planner run cap ${r.power.runCap} at ${r.power.volts} V (${r.power.limitedBy}).`,
      `Circuit capacity: ${r.power.capCircuit} cabinets per ${r.power.breakerA} A circuit at ${fmt(r.power.loadPer)} W each (${r.power.basisLabel}) - NEC CALCULATION. No power-factor adder.`,
      `Data: S-Box ${r.ctrl.name} ${r.ctrl.ports} ports -> ${r.ctrl.trunk === "fiber" ? "fiber" : "HDBT copper"} trunk -> I/G card (${r.data.ig.type.sku}) -> OCM chain -> OCM return to I/G. 1 I/G <= ${fmt(r.data.portPx)} px = ${r.data.blockMax[0]}x${r.data.blockMax[1]} cabinets.`,
      `I/G card: ${r.data.ig.type.igNotes}`,
      ...doc.splitTextToSize("Power rule: " + pdfSafe(r.cab.runNote), PW - 2 * M),
      ...doc.splitTextToSize("Data rule: " + pdfSafe(r.cab.dataNote), PW - 2 * M),
      ...r.warnings.map((w) => "NOTE: " + w)
    ].flatMap((l) => doc.splitTextToSize(pdfSafe(l), PW - 2 * M)).map((l) => l.replace(/[–—]/g, "-").replace(/[^\x20-\x7E]/g, "")) : [
      `Cabinet: ${r.cab.name} ${r.cab.wMm}x${r.cab.hMm}x${r.cab.dMm} mm, ${r.cab.pxW}x${r.cab.pxH} px, ${r.cab.kg} kg, ${r.cab.wM2Max}/${r.cab.wM2Avg} W/m2 (${fmt(d.maxW, 1)}/${fmt(d.avgW, 1)} W per panel) - DATASHEET.`,
      `Power run cap @${r.power.volts} V (${d.runLabel} column): ${d.runCap} cabinets per main cable - ${d.runSrc === "manual" ? (r.power.volts === 208 ? "OFFICIAL MANUAL " + d.run220 + " at 220 V, scaled x 208/220 (floored) so cable amperage stays within Absen's rating" : "OFFICIAL MANUAL") : "ESTIMATED (no published figure; conservative, confirm with Absen)"}.`,
      `Circuit capacity: ${r.power.capCircuit} cabinets per ${r.power.breakerA} A circuit at ${fmt(r.power.loadPer, 1)} ${r.cfg.absenFactor ? "VA" : "W"} each - NEC CALCULATION.`,
      `Data: max ${fmt(r.data.portPx)} px per port (NovaStar ${r.ctrl.name} spec & Absen manual 655,360 px ceiling) = ${r.data.perPort} cabinets per port.`,
      ...doc.splitTextToSize("Power rule: " + pdfSafe(r.cab.runNote), PW - 2 * M),
      ...doc.splitTextToSize("Data rule: " + pdfSafe(r.cab.dataNote), PW - 2 * M),
      ...r.warnings.map((w) => "NOTE: " + w)
    ].map((l) => l.replace(/[–—]/g, "-").replace(/[^\x20-\x7E]/g, ""));
    lines.forEach((l) => { y += 12; if (y > PH - 30) y = newPage(app.mode, "WALL SPECS SUMMARY") + 10; doc.text(l, M, y); });
    y += 18; doc.setFont("helvetica", "bold"); doc.text("Official documents", M, y); doc.setFont("helvetica", "normal");
    {
      // Same BOM page for every manufacturer: page title, line shape, and placement match Samsung.
      const bom = r.brand === "samsung" ? (r.bom || []) : absenBom(app);
      y = newPage(app.mode, "BILL OF MATERIALS") + 10; // BOM is always its own page, for every manufacturer
      doc.setFont("helvetica", "bold"); doc.text(r.brand === "samsung" ? "Samsung cabling bill of materials" : "Absen cabling bill of materials", M, y); doc.setFont("helvetica", "normal");
      bom.forEach((b) => { y += 11; if (y > PH - 30) y = newPage(app.mode, "BILL OF MATERIALS") + 10; doc.text(pdfSafe(`${b.qty} x ${bomItemText(b.item)}${b.note ? "  -  " + bomItemText(b.note) : ""}`).replace(/[^\x20-\x7E]/g, "").slice(0, 170), M, y); });
      y += 8;
    }
    [...r.cab.sources, r.ctrl.source].forEach((k) => { const s = app.cat.sources[k]; if (!s) return; y += 11; if (y > PH - 30) y = newPage(app.mode, "BILL OF MATERIALS") + 10; doc.setTextColor(30, 90, 200); doc.textWithLink(s.title.replace(/[^\x20-\x7E]/g, "-"), M, y, { url: s.url }); doc.setTextColor(0); });
    // Diagrams + legends
    for (const mode of ["data", "power"]) {
      y = newPage(mode, mode === "data" ? "DATA WIRING DIAGRAM" : `POWER WIRING DIAGRAM (${(r.power && r.power.volts) || 120} VAC ${(r.power && r.power.breakerA) || 20} A)`);
      const svg = window.IVSRender.buildSvg(r, mode, { theme: "light" });
      const tiles = await svgToDiagramTiles(svg, diagramRasterWidth(svg));
      const availW = PW - 2 * M, availH = PH - y - 30; const s = Math.min(availW / tiles.W, availH / tiles.H);
      const ox = M + (availW - tiles.W * s) / 2;
      tiles.list.forEach((t) => {
        doc.addImage(t.data, "PNG", ox + t.x * s, y + t.y * s, t.w * s, t.h * s, undefined, "FAST");
      });
      y = newPage(mode, mode === "data" ? "DATA LEGEND" : "POWER LEGEND");
      if (mode === "data" && r.brand === "samsung") {
        doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.text("S-Boxes and I/G cards", M, y); doc.setFont("helvetica", "normal"); doc.setFontSize(8.5);
        r.data.controllers.forEach((k) => { y += 12; doc.text(pdfSafe(`S-Box ${k.index}: Samsung ${r.ctrl.name} - ${k.ports.length}/${r.ctrl.ports} ports -> I/G ${k.ports.map((id) => r.data.chains[id].igLabel).join(", ")} - region ${k.regionW}x${k.regionH}`), M, y); if (y > PH - 40) y = newPage(mode, "DATA LEGEND"); });
        y += 12; doc.text(pdfSafe(`I/G card: ${r.data.ig.type.name} - SKU ${r.data.ig.type.sku}. DIP switches: ${r.data.ig.type.dipSwitches ? "see app" : "none shown in Samsung manual"}.`).replace(/[^\x20-\x7E]/g, ""), M, y);
        y += 22;
      } else if (mode === "data" && r.data.controllers) {
        doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.text("Controllers", M, y); doc.setFont("helvetica", "normal"); doc.setFontSize(8.5);
        r.data.controllers.forEach((k) => { y += 12; doc.text(`${r.ctrl.modular ? "CARD" : "CTRL"} ${k.index}: NovaStar ${r.ctrl.modular ? `${r.ctrl.unitName} ${Math.ceil(k.index / r.ctrl.cardsPerUnit)} / ${r.ctrl.cardName}` : r.ctrl.name} - ${k.ports.length}/${r.ctrl.ports} ports - ${fmt(k.px)} px (${fmt(k.pct * 100, 1)}% of ${fmt(r.ctrl.maxPx)}) - region ${k.regionW}x${k.regionH}`, M, y); if (y > PH - 40) y = newPage(mode, "DATA LEGEND"); });
        y += 22;
      }
      if (mode === "power") {
        doc.setFontSize(8.5); doc.text("Runs on the same circuit share one " + r.power.breakerA + " A (" + r.power.volts + " V) breaker via duplex (2 runs) or quad (3-4 runs) receptacle. Dash style on diagram: A solid, B dashed, C dotted, D dash-dot.", M, y); y += 18;
      }
      { const LL = legendLines(app, mode);
        doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(0); doc.text("Line style legend - solid vs. dashed", M, y); y += 4; doc.setFontSize(8.5);
        LL.items.forEach((it) => { y += 15; doc.setDrawColor(20); doc.setLineWidth(2); doc.setLineDashPattern([], 0);
          if (it.zag) { doc.lines([[25, -7], [25, 7]], M + 2, y - 3); }
          else { doc.setLineDashPattern(dashArr(it.dash, 2.2), 0); doc.line(M + 2, y - 3, M + 52, y - 3); doc.setLineDashPattern([], 0); } doc.setFont("helvetica", "bold"); doc.text(it.name + ":", M + 62, y); doc.setFont("helvetica", "normal"); doc.text(it.desc.replace(/[^\x20-\x7E]/g, "-"), M + 62 + doc.getTextWidth(it.name + ": ") + 2, y); });
        doc.setTextColor(90); LL.notes.forEach((n) => { y += 12; doc.text(n.replace(/[^\x20-\x7E]/g, "-"), M, y); }); doc.setTextColor(0); y += 20; }
      table(mode, y, legendRows(app, mode), mode === "data" ? [80, 80, 50, 60, 160, 90, 60] : [80, 70, 80, 60, 160, 70, 110]);
    }
    const blob = doc.output("blob");
    if (opts.deliver !== false) await deliver(blob, `${fileBase(app)}_WIRING.pdf`, app);
    return blob;
  }

  window.IVSExport = { png, pdf, svgToCanvas, summaryLines, legendRows, fileBase };
})();
