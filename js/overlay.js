/* IVS dvLED Wiring Planner — "X-Ray" wall overlay: live rear camera or photo + perspective-fit wiring diagram. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const O = { app: null, mode: "data", stream: null, corners: null, diagW: 0, diagH: 0, bg: null, frozen: false };

  /* square→quad homography (Heckbert). Returns [a,b,c,d,e,f,g,h] mapping unit (u,v). */
  function sq2quad(q) {
    const [x0, y0] = q[0], [x1, y1] = q[1], [x2, y2] = q[2], [x3, y3] = q[3];
    const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    if (Math.abs(dx3) < 1e-9 && Math.abs(dy3) < 1e-9) return [x1 - x0, x2 - x1, x0, y1 - y0, y2 - y1, y0, 0, 0];
    const det = dx1 * dy2 - dx2 * dy1, g = (dx3 * dy2 - dx2 * dy3) / det, h = (dx1 * dy3 - dx3 * dy1) / det;
    return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
  }
  function mapUV(H, u, v) { const w = H[6] * u + H[7] * v + 1; return [(H[0] * u + H[1] * v + H[2]) / w, (H[3] * u + H[4] * v + H[5]) / w]; }

  function applyTransform() {
    const H = sq2quad(O.corners), W = O.diagW, Hh = O.diagH;
    const a = H[0] / W, b = H[1] / Hh, c = H[2], d = H[3] / W, e = H[4] / Hh, f = H[5], g = H[6] / W, h = H[7] / Hh;
    $("ovDiagram").style.transform = `matrix3d(${a},${d},0,${g},${b},${e},0,${h},0,0,1,0,${c},${f},0,1)`;
    document.querySelectorAll(".handle").forEach((el, i) => { el.style.left = O.corners[i][0] + "px"; el.style.top = O.corners[i][1] + "px"; });
  }
  function fitCorners() {
    const r = $("ovStage").getBoundingClientRect(); const ar = O.diagW / O.diagH;
    let w = r.width * 0.8, h = w / ar; if (h > r.height * 0.8) { h = r.height * 0.8; w = h * ar; }
    const x = (r.width - w) / 2, y = (r.height - h) / 2;
    O.corners = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]; O.scale = 100; $("ovScale").value = 100; applyTransform();
  }
  function setDiagram() {
    const app = O.app; const svg = window.IVSRender.buildSvg(app.res, O.mode, { bare: true, theme: "dark" });
    const m = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/); const vw = +m[1], vh = +m[2];
    O.diagW = 1600; O.diagH = Math.round(1600 * vh / vw);
    const sized = svg.replace(/width="[\d.]+" height="[\d.]+"/, `width="${O.diagW}" height="${O.diagH}"`);
    const img = $("ovDiagram"); img.style.width = O.diagW + "px"; img.style.height = O.diagH + "px";
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(sized);
    $("ovMode").textContent = O.mode === "data" ? "Show POWER" : "Show DATA";
    if (!O.corners) fitCorners(); else applyTransform();
  }

  async function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { O.app.toast("Camera not available here (needs HTTPS + permission). Use Photo instead.", 4500); return; }
    try {
      stopCamera();
      O.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      const v = $("ovVideo"); v.srcObject = O.stream; v.classList.remove("hidden"); $("ovImg").classList.add("hidden"); await v.play().catch(() => { });
      O.bg = "video"; O.frozen = false; $("ovFreeze").textContent = "Freeze"; $("ovEmpty").classList.add("hidden");
    } catch (e) { O.app.toast("Camera blocked or unavailable (" + (e.name || e.message) + "). Use Photo to upload or take a picture.", 5000); }
  }
  function stopCamera() { if (O.stream) { O.stream.getTracks().forEach((t) => t.stop()); O.stream = null; } }
  function frameCanvas() {
    const v = $("ovVideo"); const c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext("2d").drawImage(v, 0, 0); return c;
  }
  function freeze() {
    if (O.bg !== "video") { O.app.toast("Start the camera first."); return; }
    if (!O.frozen) { const c = frameCanvas(); $("ovImg").src = c.toDataURL("image/jpeg", 0.92); $("ovImg").classList.remove("hidden"); $("ovVideo").classList.add("hidden"); stopCamera(); O.frozen = true; O.bg = "img"; $("ovFreeze").textContent = "Live"; }
  }
  function onFreezeBtn() { if (O.frozen) startCamera(); else freeze(); }

  /* draw image warped by homography using a triangle mesh (canvas has no native perspective). */
  function drawWarped(g, img, sw, sh, quad, N) {
    const H = sq2quad(quad);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const u0 = i / N, u1 = (i + 1) / N, v0 = j / N, v1 = (j + 1) / N;
      const s = [[u0 * sw, v0 * sh], [u1 * sw, v0 * sh], [u1 * sw, v1 * sh], [u0 * sw, v1 * sh]];
      const d = [mapUV(H, u0, v0), mapUV(H, u1, v0), mapUV(H, u1, v1), mapUV(H, u0, v1)];
      tri(g, img, s[0], s[1], s[2], d[0], d[1], d[2]); tri(g, img, s[0], s[2], s[3], d[0], d[2], d[3]);
    }
  }
  function tri(g, img, s0, s1, s2, d0, d1, d2) {
    // expand dest triangle slightly to hide seams
    const cx = (d0[0] + d1[0] + d2[0]) / 3, cy = (d0[1] + d1[1] + d2[1]) / 3;
    const ex = (p) => { const dx = p[0] - cx, dy = p[1] - cy, L = Math.hypot(dx, dy) || 1; return [p[0] + dx / L * 0.7, p[1] + dy / L * 0.7]; };
    const e0 = ex(d0), e1 = ex(d1), e2 = ex(d2);
    g.save(); g.beginPath(); g.moveTo(e0[0], e0[1]); g.lineTo(e1[0], e1[1]); g.lineTo(e2[0], e2[1]); g.closePath(); g.clip();
    const den = s0[0] * (s1[1] - s2[1]) + s1[0] * (s2[1] - s0[1]) + s2[0] * (s0[1] - s1[1]);
    const a = (d0[0] * (s1[1] - s2[1]) + d1[0] * (s2[1] - s0[1]) + d2[0] * (s0[1] - s1[1])) / den;
    const b = (d0[1] * (s1[1] - s2[1]) + d1[1] * (s2[1] - s0[1]) + d2[1] * (s0[1] - s1[1])) / den;
    const c = (d0[0] * (s2[0] - s1[0]) + d1[0] * (s0[0] - s2[0]) + d2[0] * (s1[0] - s0[0])) / den;
    const d = (d0[1] * (s2[0] - s1[0]) + d1[1] * (s0[0] - s2[0]) + d2[1] * (s1[0] - s0[0])) / den;
    const e = (d0[0] * (s1[0] * s2[1] - s2[0] * s1[1]) + d1[0] * (s2[0] * s0[1] - s0[0] * s2[1]) + d2[0] * (s0[0] * s1[1] - s1[0] * s0[1])) / den;
    const f = (d0[1] * (s1[0] * s2[1] - s2[0] * s1[1]) + d1[1] * (s2[0] * s0[1] - s0[0] * s2[1]) + d2[1] * (s0[0] * s1[1] - s1[0] * s0[1])) / den;
    g.setTransform(a, b, c, d, e, f); g.drawImage(img, 0, 0); g.restore();
  }

  async function snapshot() {
    const st = $("ovStage").getBoundingClientRect();
    let bgSrc = null, bw = st.width, bh = st.height;
    if (O.bg === "video" && O.stream) { bgSrc = frameCanvas(); bw = bgSrc.width; bh = bgSrc.height; }
    else if (O.bg === "img" && $("ovImg").naturalWidth) { bgSrc = $("ovImg"); bw = bgSrc.naturalWidth; bh = bgSrc.naturalHeight; }
    const k = Math.min(st.width / bw, st.height / bh), ox = (st.width - bw * k) / 2, oy = (st.height - bh * k) / 2; // object-fit: contain mapping
    const quad = O.corners.map(([x, y]) => [(x - ox) / k, (y - oy) / k]);
    const c = document.createElement("canvas"); c.width = Math.round(bw); c.height = Math.round(bh); const g = c.getContext("2d");
    g.fillStyle = "#000"; g.fillRect(0, 0, c.width, c.height); if (bgSrc) g.drawImage(bgSrc, 0, 0, bw, bh);
    const dimg = $("ovDiagram"); if (!dimg.complete) await new Promise((r) => (dimg.onload = r));
    g.globalAlpha = +$("ovOpacity").value / 100; drawWarped(g, dimg, O.diagW, O.diagH, quad, 14); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
    // caption strip
    const app = O.app, s = app.state, fs = Math.max(16, Math.round(c.width / 70));
    g.fillStyle = "rgba(0,0,0,.72)"; g.fillRect(0, c.height - fs * 2.2, c.width, fs * 2.2);
    g.fillStyle = "#ffb000"; g.font = `bold ${fs}px Helvetica, Arial, sans-serif`;
    g.fillText(`connectION ${O.mode === "data" ? "DATA" : "POWER"} OVERLAY · ${app.res.cab.name} ${app.res.cfg.cols}x${app.res.cfg.rows} · ${app.res.ctrl.name} · ${s.proj || ""} ${s.cust ? "· " + s.cust : ""} · ${new Date().toLocaleString("en-US")}`, fs * 0.6, c.height - fs * 0.75);
    const blob = await new Promise((r) => c.toBlob(r, "image/png"));
    const name = `${app.res.cab.name.replace(/\s+/g, "")}_${app.res.cfg.cols}X${app.res.cfg.rows}_${O.mode.toUpperCase()}_OVERLAY_${Date.now()}.png`;
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    app.toast("Saved overlay snapshot " + name); return blob;
  }

  function bindGestures() {
    const stage = $("ovStage"); const pts = new Map(); let drag = null, last = null;
    const loc = (e) => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const state = () => { const a = [...pts.values()]; if (a.length >= 2) return { m: [(a[0][0] + a[1][0]) / 2, (a[0][1] + a[1][1]) / 2], d: Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]), ang: Math.atan2(a[1][1] - a[0][1], a[1][0] - a[0][0]) }; return a.length ? { m: a[0], d: 0 } : null; };
    stage.addEventListener("pointerdown", (e) => {
      stage.setPointerCapture(e.pointerId); const p = loc(e);
      const h = e.target.closest(".handle"); if (h) { drag = +h.dataset.h; return; }
      pts.set(e.pointerId, p); last = state();
    });
    stage.addEventListener("pointermove", (e) => {
      const p = loc(e);
      if (drag != null) { O.corners[drag] = p; applyTransform(); return; }
      if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, p); const now = state(); if (!now || !last) { last = now; return; }
      const dx = now.m[0] - last.m[0], dy = now.m[1] - last.m[1];
      let k = 1, rot = 0; if (now.d && last.d) { k = now.d / last.d; rot = now.ang - last.ang; }
      const cs = Math.cos(rot), sn = Math.sin(rot);
      O.corners = O.corners.map(([x, y]) => { x += dx; y += dy; const rx = x - now.m[0], ry = y - now.m[1]; return [now.m[0] + k * (rx * cs - ry * sn), now.m[1] + k * (rx * sn + ry * cs)]; });
      applyTransform(); last = now;
    });
    const up = (e) => { drag = null; pts.delete(e.pointerId); last = state(); };
    stage.addEventListener("pointerup", up); stage.addEventListener("pointercancel", up);
    $("ovScale").addEventListener("input", (e) => {
      const nv = +e.target.value, k = nv / (O.scale || 100); O.scale = nv;
      const cx = O.corners.reduce((s, p) => s + p[0], 0) / 4, cy = O.corners.reduce((s, p) => s + p[1], 0) / 4;
      O.corners = O.corners.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k]); applyTransform();
    });
    $("ovOpacity").addEventListener("input", (e) => { $("ovDiagram").style.opacity = e.target.value / 100; });
    window.addEventListener("resize", () => { if (!$("overlay").classList.contains("hidden")) setTimeout(fitCorners, 200); });
  }

  let bound = false;
  function open(app) {
    O.app = app; O.mode = app.mode; O.corners = null;
    $("overlay").classList.remove("hidden"); $("ovDiagram").style.opacity = $("ovOpacity").value / 100;
    if (!bound) {
      bound = true; bindGestures();
      $("ovCam").onclick = startCamera; $("ovFreeze").onclick = onFreezeBtn; $("ovFit").onclick = fitCorners;
      $("ovMode").onclick = () => { O.mode = O.mode === "data" ? "power" : "data"; setDiagram(); };
      $("ovSnap").onclick = () => snapshot().catch((e) => O.app.toast("Snapshot failed: " + e.message, 5000));
      $("ovClose").onclick = close;
      $("ovFile").onchange = (e) => {
        const f = e.target.files && e.target.files[0]; if (!f) return; stopCamera();
        const rd = new FileReader(); rd.onload = () => { $("ovImg").src = rd.result; $("ovImg").classList.remove("hidden"); $("ovVideo").classList.add("hidden"); O.bg = "img"; O.frozen = false; $("ovEmpty").classList.add("hidden"); };
        rd.readAsDataURL(f); e.target.value = "";
      };
    }
    requestAnimationFrame(setDiagram);
  }
  function close() { stopCamera(); $("overlay").classList.add("hidden"); }
  window.IVSOverlay = { open, close, snapshot, sq2quad, mapUV, _state: O };
})();
