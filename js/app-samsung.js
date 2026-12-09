/* connectION — Samsung UI panels (summary, legend/BOM, manuals, inspector, I/G card detail).
 * Only used when a Samsung cabinet is selected. No Absen/NovaStar rules or text here. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const fmt = (n, d = 0) => (n == null || !isFinite(n)) ? "—" : Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[m]));
  const tag = (src) => `<span class="tag ${src}">${{ manual: "MANUAL", datasheet: "DATASHEET", estimated: "ESTIMATED", calc: "CALC", nec: "NEC CALC", configurator: "CONFIGURATOR" }[src] || esc(src)}</span>`;
  const cr = (p) => `C${p[0]}-R${p[1]}`;
  const trunkTxt = (sb) => sb.trunk === "fiber" ? "Fiber (ONE CONNECT optical)" : "Copper HDBT (Cat6 STP, 15–100 m)";

  function summary(App) {
    const r = App.res, S = r.summary, P = r.power, D = r.data, cab = r.cab;
    const C = P.configurator;
    const items = [
      ["Cabinets", `${S.cabinets} (${S.cols}×${S.rows})`], ["Wall size", `${fmt(S.wFt, 2)} × ${fmt(S.hFt, 2)} ft`], ["Wall size (mm)", `${fmt(S.wMm, 1)} × ${fmt(S.hMm, 1)}`],
      ["Diagonal", `${fmt(S.diagIn, 1)} in`], ["Resolution", `${S.resW} × ${S.resH}`], ["Total pixels", fmt(S.px)],
      ["Weight (cabinets)", `${fmt(S.lbs, 0)} lb / ${fmt(S.kg, 1)} kg`], ["Max power", `${fmt(S.maxW)} W`], ["Typical power", S.avgW != null ? `${fmt(S.avgW)} W` : "—"],
      [`Max amps @${P.volts}V`, `${fmt(S.maxA, 1)} A`], ["Heat max", `${fmt(S.btuMax)} BTU/h`],
      ["S-Box", S.ctrlLabel + ` (${r.ctrl.trunk === "fiber" ? "fiber" : "copper"})`], ["I/G cards", `${D.ig.count} (${D.ig.included} supplied${D.ig.addOn ? ` · ${D.ig.addOn.qty}× ${D.ig.addOn.sku}` : ""})`],
      ["I/G block max", `${D.blockMax[0]}×${D.blockMax[1]} cabinets (${fmt(D.portPx)} px)`], ["Data trunks", `${S.dataRuns} × ${r.ctrl.trunk === "fiber" ? "fiber" : "HDBT Cat6 STP"}`],
      [`${P.breakerA} A circuits @${P.volts}V`, fmt(S.circuits)], ["Power daisy chains", fmt(S.powerRuns)],
      ["Cabinets / daisy chain", `${P.runCap} — ${P.limitedBy}`], ["Circuit limit", `${fmt(P.circuitLimit)} W (${r.cfg.circuitBasis === "max" ? "100%" : "NEC 80%"} of ${P.volts} V × ${P.breakerA} A)`],
      ["Configurator min circuits (ref.)", `110 V: ${C.v110.circuits} · 208 V: ${C.v208.circuits} · 230 V 13 A: ${C.v230x13.circuits} · 16 A: ${C.v230x16.circuits}`]
    ];
    return `<div class="kv">${items.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join("")}</div>
      ${r.warnings.length ? `<h3>Notes &amp; warnings</h3><ul>${r.warnings.map((w) => `<li class="warn">${esc(w)}</li>`).join("")}</ul>` : ""}
      <h3>Samsung bill of materials (cabling)</h3>${bomTable(r)}
      <h3>S-Box options for this wall</h3><table><tr><th>S-Box</th><th>Trunk</th><th>Qty</th><th>I/G used</th></tr>${App.recommend.map((x, i) => `<tr><td>${i === 0 ? "★ " : ""}Samsung ${esc(x.ctrl.name)}</td><td>${x.ctrl.trunk}</td><td>${x.count}</td><td>${x.ports} of ${x.count * x.ctrl.ports} ports</td></tr>`).join("")}</table>`;
  }
  function bomTable(r) { return `<table><tr><th>Item</th><th>Qty</th><th>Note</th></tr>${r.bom.map((b) => `<tr><td>${esc(b.item)}</td><td>${fmt(b.qty)}</td><td><small>${esc(b.note)}</small></td></tr>`).join("")}</table>`; }

  function legend(App) {
    const r = App.res, P = window.IVSRender.PALETTE, D = r.data;
    if (App.mode === "data") {
      const sb = D.controllers.map((k) => `<tr><td>S-Box ${k.index}</td><td>Samsung ${esc(r.ctrl.name)}</td><td>${k.ports.length} / ${r.ctrl.ports}</td><td>${fmt(k.px)}</td><td>${k.regionW}×${k.regionH}</td></tr>`).join("");
      const rows = D.chains.map((ch) => { const s = ch.cells[0], e = ch.cells[ch.cells.length - 1];
        return `<tr data-igrow="${ch.id}" style="cursor:pointer"><td><span class="sw" style="background:${P[ch.id % P.length]}"></span><b>${ch.igLabel}</b></td><td>${ch.label}</td><td>${ch.block.w}×${ch.block.h}</td><td>${ch.cells.length}</td><td>${cr(s)} → ${cr(e)}${ch.ret ? " → IG" : ""}${ch.leaps ? ` · leapfrog ×${ch.leaps}` : ""}</td><td>${fmt(ch.px)}</td><td>${fmt(ch.pct * 100, 0)}%</td></tr>`; }).join("");
      return `<h3>Signal chain</h3><div class="igchain"><span>S-Box</span>→<span class="${r.ctrl.trunk === "fiber" ? "fi" : "cu"}">${r.ctrl.trunk === "fiber" ? "fiber trunk" : r.ctrl.noIG ? "Cat7 Ethernet" : "HDBT Cat6"}</span>→${r.ctrl.noIG ? "" : `<span class="ig">I/G card</span>→`}<span>${r.ctrl.noIG ? "data chain → cabinets" : "OCM → cabinets"}</span>→<span>${r.ctrl.noIG ? "return → S-Box" : "OCM return → I/G"}</span></div>
        <h3>S-Boxes</h3><table><tr><th>Unit</th><th>Model</th><th>Ports used</th><th>Pixels</th><th>Region px</th></tr>${sb}</table>
        <h3>I/G cards &amp; OCM chains (tap a row for card details)</h3><table><tr><th>${r.ctrl.noIG ? "Port" : "I/G"}</th><th>S-Box port</th><th>Block</th><th>Cabinets</th><th>${r.ctrl.noIG ? "Port" : "I/G"} → chain → return</th><th>Pixels</th><th>% of ${r.ctrl.noIG ? "port cap" : "FHD"}</th></tr>${rows}</table>`;
    }
    const rows = r.power.circuits.map((k) => { const runs = k.runs.map((id) => r.power.runs[id]);
      return runs.map((ru, i) => { const s = ru.cells[0], e = ru.cells[ru.cells.length - 1];
        return `<tr>${i === 0 ? `<td rowspan="${runs.length}"><span class="sw" style="background:${P[(k.index - 1) % P.length]}"></span><b>CKT ${k.index}</b><br><small>${k.receptacle} · ${fmt(k.maxW)} W · ${fmt(k.amps, 1)} A · ${fmt(k.pctBreaker * 100, 0)}% of ${r.power.breakerA} A @${r.power.volts}V</small></td>` : ""}<td><b>${ru.label}</b></td><td>${ru.cells.length}</td><td>${cr(s)} → ${cr(e)}</td><td>${fmt(ru.maxW)} W</td><td>${fmt(ru.load / r.power.volts, 2)} A</td></tr>`; }).join(""); }).join("");
    return `<p class="tiny">Samsung daisy chain: power input at the LOWEST cabinet of each chain, POWER OUT → POWER IN upward; never use POWER OUT of the last cabinet. Amps use Samsung max W per cabinet at ${r.power.volts} V (no power-factor adder).</p>
      <table><tr><th>Circuit</th><th>Chain</th><th>Cabinets</th><th>Start → End</th><th>Max W</th><th>A</th></tr>${rows}</table>`;
  }
  function bindLegend(App) { document.querySelectorAll("[data-igrow]").forEach((tr) => tr.onclick = () => openIg(App, +tr.dataset.igrow)); }

  function inspector(App, key) {
    const res = App.res, cell = res.cells[key], d = (res.mixed && cell.d) || res.derived, cab = (res.mixed && cell.cab) || res.cab; // mixed walls: per-cell cabinet on mixed walls
    const ch = res.data.chains[cell.dChain], pr = res.power.runs[cell.pRun];
    const isIg = cell.ig != null;
    return `<div><b>${cr([cell.c, cell.r])}</b> · Samsung ${esc(cab.name)} · ${cab.wMm}×${cab.hMm} mm · ${cab.pxW}×${cab.pxH} px · ${fmt(d.maxW)} W max</div>
      <button class="iconbtn x" aria-label="Close">✕</button>
      ${cell.dChain2 != null ? `<div>Shared cabinet — two DATA connectors: <b>${res.data.chains[cell.dChain].igLabel}</b> (left half, step ${cell.dStep}) and <b>${res.data.chains[cell.dChain2].igLabel}</b> (right half, step ${cell.dStep2})</div>` : ""}
      <div>DATA: <b>${ch.igLabel}</b> (${ch.label}) · OCM step <b>${cell.dStep}</b> of ${ch.cells.length}${cell.dStep === 1 ? " · DATA IN from I/G Forward" : ""}${cell.dStep === ch.cells.length && ch.ret ? " · DATA OUT → I/G Reverse (return)" : ""}</div>
      <div>POWER: Circuit <b>${pr.circuit}</b> / Chain <b>${pr.letter}</b> / Step <b>${cell.pStep}</b> of ${pr.cells.length}${cell.pStep === 1 ? " · power feed IN" : ""}${cell.pStep === pr.cells.length ? " · last (POWER OUT unused)" : ""}</div>
      <div><button class="pill igbtn" data-ig="${ch.id}">${isIg ? "▣ I/G card here — " : ""}${ch.igLabel} card details</button></div>`;
  }

  function dipHtml(ig) {
    const D = ig.dipSwitches;
    if (!D || !D.switches || !D.switches.length) return `<div class="nodip">No DIP switches on this I/G card — the Samsung manual shows only connection ports (no switch settings). ${tag("manual")}</div>`;
    return `<div class="dip">${D.switches.map((s) => `<div title="${esc(s.label)}"><div class="sw ${s.default === "on" ? "on" : "off"}"><i></i></div><small>${esc(s.n)}</small></div>`).join("")}</div>
      <table><tr><th>Switch</th><th>Function</th><th>ON</th><th>OFF</th><th>Set</th></tr>${D.switches.map((s) => `<tr><td>${esc(s.n)}</td><td>${esc(s.label)}</td><td>${esc(s.on || "")}</td><td>${esc(s.off || "")}</td><td><b>${esc((s.default || "").toUpperCase())}</b></td></tr>`).join("")}</table>${D.source ? `<p class="tiny">${esc(D.source)}</p>` : ""}`;
  }

  const RETTXT = { adjacent: "adjacent cabinet", diagonal: "diagonal neighbour", leap: "one-cabinet leap" };
  function igCardHtml(App, id) {
    const r = App.res, ch = r.data.chains[id], sb = r.ctrl, ig = r.data.ig.type, cat = App.cat;
    const s = ch.cells[0], e = ch.cells[ch.cells.length - 1];
    const src = (k) => cat.sources[k] ? `<li><a href="${esc(cat.sources[k].url)}" target="_blank" rel="noopener">${esc(cat.sources[k].title)}</a></li>` : "";
    return `<button class="iconbtn close" aria-label="Close">✕</button><h2>${ch.igLabel} · ${esc(ig.name)}</h2>
      <table>
        <tr><td>Model / SKU</td><td><b>${esc(ig.sku)}</b>${ig.addOnSku ? `<br><small>Add-on pack: ${esc(ig.addOnSku)} (${ig.addOnQty} I/G per pack)</small>` : ""}</td><td>${tag(ig.skuSrc || "manual")}</td></tr>
        <tr><td>S-Box / port</td><td>S-Box ${ch.ctrl} (Samsung ${esc(sb.name)}) · port ${ch.port} → ${ch.label}</td><td></td></tr>
        <tr><td>Trunk in</td><td>${trunkTxt(sb)}</td><td>${tag("manual")}</td></tr>
        <tr><td>Mounted at</td><td>${cr(ch.igCell)} (block entry, bottom-${ch.igCell[0] === ch.block.c1 ? "right" : "left"} of block)</td><td>${tag("configurator")}</td></tr>
        <tr><td>Block</td><td>C${ch.block.c0}–C${ch.block.c1} × R${ch.block.r0}–R${ch.block.r1} · ${ch.block.w}×${ch.block.h} = ${ch.fracs ? ch.block.n + " cabinet-equivalents (" + ch.cells.length + " cabinet connections; shared cabinets feed two ports)" : ch.cells.length + " cabinets"} · ${fmt(ch.px)} px (${fmt(ch.pct * 100, 0)}% of ${r.data.blockMax[0]}×${r.data.blockMax[1]} max)</td><td>${tag("manual")}</td></tr>
        <tr><td>OCM Forward</td><td>I/G DATA OUT (Forward) → ${cr(s)} DATA IN</td><td></td></tr>
        <tr><td>OCM Reverse</td><td>${ch.ret ? `${cr(e)} DATA OUT → I/G DATA IN (Reverse) — redundancy return (${ch.retHop ? RETTXT[ch.retHop.kind] || ch.retHop.kind : ""})` : ch.cells.length > 1 ? "No return cable (Samsung configurator draws a straight chain)" : "Single cabinet — no return cable"}</td><td>${tag("configurator")}</td></tr>
        <tr><td>OCM routing</td><td>${ch.leaps ? `LEAPFROG (1-wide section): ${ch.leaps} hop${ch.leaps > 1 ? "s" : ""} skip one cabinet so the chain ends beside the I/G — OCM ≈ 1.5 m` : "Adjacent cabinets only; chain ends on the row above / beside the I/G"} · order ${ch.cells.map(cr).join(" → ")}</td><td>${tag("configurator")}</td></tr>
        <tr><td>Card ports</td><td>${(ig.ports || []).map(esc).join(" · ")}</td><td>${tag("manual")}</td></tr>
      </table>
      <div class="igchain"><span>S-Box ${ch.ctrl} P${ch.port}</span>→<span class="${sb.trunk === "fiber" ? "fi" : "cu"}">${sb.trunk === "fiber" ? "fiber" : "HDBT"}</span>→<span class="ig">${ch.igLabel}</span>→<span>${cr(s)}</span>→…→<span>${cr(e)}</span>${ch.ret ? "→<span class=\"ig\">" + ch.igLabel + " Reverse</span>" : ""}</div>
      <h3>DIP switches</h3>${dipHtml(ig)}
      <h3>Notes</h3><p>${esc(ig.igNotes)}</p>
      <h3>Sources</h3><ul>${(ig.sources || []).map(src).join("")}</ul>`;
  }
  function openIg(App, id) {
    if (!App.res || !App.res.data.chains[id]) return;
    const m = $("igModal"), c = $("igCard");
    c.innerHTML = igCardHtml(App, id); m.classList.remove("hidden");
    const close = () => m.classList.add("hidden");
    c.querySelector(".close").onclick = close; m.onclick = (e) => { if (e.target === m) close(); };
  }

  function manuals(App) {
    const r = App.res, cab = r.cab, sb = r.ctrl, src = App.cat.sources, d = r.derived, ig = r.data.ig.type;
    const pv = (k) => (cab.prov && cab.prov[k]) || "datasheet";
    const link = (k) => src[k] ? `<li><a href="${esc(src[k].url)}" target="_blank" rel="noopener">${esc(src[k].title)}</a></li>` : "";
    const C = r.power.configurator;
    return `<h3>Samsung ${esc(cab.name)} — official documents</h3><ul>${cab.sources.map(link).join("")}</ul>
      <h3>Samsung ${esc(sb.name)} (S-Box)</h3><ul>${link(sb.source)}</ul><p class="tiny">${esc(sb.notes)} ${tag(sb.prov || "manual")}</p>
      <h3>I/G card</h3><p><b>${esc(ig.name)}</b> — ${esc(ig.sku)} ${tag(ig.skuSrc || "manual")}</p><p class="tiny">${esc(ig.igNotes)}</p>
      <h3>Cabinet spec (per cabinet)</h3>
      <table>
      <tr><td>Model</td><td>${esc(cab.model || "—")} · ${esc(cab.family)}</td><td></td></tr>
      <tr><td>Dimensions</td><td>${cab.wMm}×${cab.hMm}×${cab.dMm} mm (${fmt(cab.wMm / 25.4, 2)}×${fmt(cab.hMm / 25.4, 2)} in)</td><td>${tag(pv("dims"))}</td></tr>
      <tr><td>Pixels / pitch</td><td>${cab.pxW}×${cab.pxH} px · ${cab.pitch} mm</td><td>${tag(pv("pixels"))}</td></tr>
      <tr><td>Weight</td><td>${cab.kg} kg / ${cab.lbs} lb</td><td>${tag(pv("weight"))}</td></tr>
      <tr><td>Power max / typ</td><td>${fmt(cab.wMax)} W / ${cab.wTyp != null ? fmt(cab.wTyp) + " W" : "—"}</td><td>${tag(pv("power"))}</td></tr>
      <tr><td>Daisy chain @110 V / 220 V</td><td>${cab.chain110} / ${cab.chain220} cabinets</td><td>${tag(pv("chain"))}</td></tr>
      <tr><td>Daisy chain used @${r.power.volts} V</td><td>${r.power.chainLimit} cabinets (${r.power.volts >= 200 ? "220 V" : "110 V"} column)</td><td>${tag(pv("chain"))}</td></tr>
      <tr><td>Cabinets per ${r.power.breakerA} A circuit @${r.power.volts}V</td><td>${r.power.capCircuit} (${fmt(r.power.loadPer)} W each vs ${fmt(r.power.circuitLimit)} W)</td><td>${tag("nec")}</td></tr>
      <tr><td>Configurator cabinets / circuit</td><td>110 V ${C.v110.perCircuit} · 208 V ${C.v208.perCircuit} · 230 V/13 A ${C.v230x13.perCircuit} · 230 V/16 A ${C.v230x16.perCircuit}</td><td>${tag("configurator")}</td></tr>
      <tr><td>I/G block</td><td>≤ ${d.blockPxW}×${d.blockPxH} px = ${r.data.blockMax[0]}×${r.data.blockMax[1]} cabinets per I/G</td><td>${tag("manual")}</td></tr>
      </table>
      <h3>Power daisy-chain rule</h3><p>${esc(cab.runNote)}</p>
      <h3>Data rule</h3><p>${esc(cab.dataNote)}</p>
      <h3>Field wiring notes</h3><ul>${cab.wiringNotes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
      <h3>Electrical basis (Samsung)</h3><ul>
        <li>${esc(r.power.basisLabel)} branch circuits (${r.power.volts} V uses the Samsung ${r.power.volts >= 200 ? "220 V" : "110 V"} daisy-chain column); load ≤ ${r.cfg.circuitBasis === "max" ? "100%" : "80% (NEC continuous)"} of breaker = <b>${fmt(r.power.circuitLimit)} W</b>.</li>
        <li>Load per cabinet = Samsung published max W (no power-factor adder). Samsung configurator min circuits = floor(V × A × 0.8 ÷ max W) cabinets per circuit.</li>
        <li>Final circuit design must be confirmed by the electrician of record.</li></ul>
      <p class="tiny">Tags: ${tag("datasheet")} spec sheet · ${tag("manual")} Samsung manual · ${tag("configurator")} Samsung Display Configurator output · ${tag("estimated")} not published · ${tag("calc")} arithmetic · ${tag("nec")} code calculation.</p>`;
  }

  window.IVSSamUI = { summary, legend, bindLegend, inspector, openIg, manuals, bomTable, igCardHtml };
})();
