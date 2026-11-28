// RE:ZIP 공용 지도 도구 (house.js · town.js): 좌표 변환, 동 경계, 이용권 판정, 정비 전·후 밀어서 비교.
(function () {
  "use strict";
  const N = window.NAMGU;
  const rings = (g) => (g.type === "Polygon" ? [g.coordinates] : g.coordinates);
  const all = N.dongs.flatMap((d) => rings(d.geometry).flatMap((p) => p[0]));
  const lon0 = Math.min(...all.map((p) => p[0])), lon1 = Math.max(...all.map((p) => p[0]));
  const lat0 = Math.min(...all.map((p) => p[1])), lat1 = Math.max(...all.map((p) => p[1]));
  const kx = 111320 * Math.cos((lat0 + lat1) / 2 * Math.PI / 180), ky = 110540;
  const W = 600, H = 560, PAD = 12;
  const scale = Math.min((W - 2 * PAD) / ((lon1 - lon0) * kx), (H - 2 * PAD) / ((lat1 - lat0) * ky));
  const offX = (W - (lon1 - lon0) * kx * scale) / 2, offY = (H - (lat1 - lat0) * ky * scale) / 2;
  const P = ([lon, lat]) => [offX + (lon - lon0) * kx * scale, H - offY - (lat - lat0) * ky * scale];
  const unP = (x, y) => [lon0 + (x - offX) / scale / kx, lat0 + (H - offY - y) / scale / ky];
  const distM = (a, b) => Math.hypot((a[0] - b[0]) * kx, (a[1] - b[1]) * ky);
  const path = (g) => rings(g).map((poly) => poly.map((r) => "M" + r.map((p) => P(p).map((v) => v.toFixed(1)).join(",")).join("L") + "Z").join("")).join("");
  const DPATH = Object.fromEntries(N.dongs.map((d) => [d.name, path(d.geometry)]));
  const centroid = (name) => { const r = rings(N.dongs.find((d) => d.name === name).geometry)[0][0]; return P([r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length]); };
  const isOut = (c, t) => (c.o ? c.o[t] === 1 : c.g[t] > 0.5);
  const dongRow = (name) => N.dongTable.find((r) => r.dong === name);
  // Python 엔진과 같은 100m 정수 격자로 판정
  const coveredBy = (picks, r) => {
    const r2 = (r / N.cell_m) ** 2 + 1e-9, centers = picks.map((p) => N.cells[p.ci]);
    return N.cells.map((c) => centers.some((o) => (c.ix - o.ix) ** 2 + (c.iy - o.iy) ** 2 <= r2));
  };
  // 동 하나가 화면 비율(600:560)에 맞게 보이는 viewBox
  function boxOf(name, pad = 30) {
    if (!name) return { x: 0, y: 0, w: W, h: H };
    const pts = rings(N.dongs.find((d) => d.name === name).geometry).flatMap((p) => p[0]).map(P);
    let x0 = Math.min(...pts.map((p) => p[0])) - pad, x1 = Math.max(...pts.map((p) => p[0])) + pad;
    let y0 = Math.min(...pts.map((p) => p[1])) - pad, y1 = Math.max(...pts.map((p) => p[1])) + pad;
    let w = x1 - x0, h = y1 - y0;
    if (w / h > W / H) { const nh = w * H / W; y0 -= (nh - h) / 2; h = nh; } else { const nw = h * W / H; x0 -= (nw - w) / 2; w = nw; }
    return { x: x0, y: y0, w, h };
  }
  const svgPoint = (svg, e) => { const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; return pt.matrixTransform(svg.getScreenCTM().inverse()); };

  // 밀어서 비교: handle을 끌면 onMove(0~1). 키보드 ←→도 지원.
  function bindSwipe(handle, svg, get, set) {
    let drag = false;
    const move = (e) => { const r = svg.getBoundingClientRect(); set(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))); };
    handle.addEventListener("pointerdown", (e) => { drag = true; handle.setPointerCapture(e.pointerId); move(e); e.preventDefault(); e.stopPropagation(); });
    handle.addEventListener("pointermove", (e) => { if (drag) move(e); });
    handle.addEventListener("pointerup", () => (drag = false)); handle.addEventListener("pointercancel", () => (drag = false));
    handle.addEventListener("click", (e) => e.stopPropagation());
    handle.addEventListener("keydown", (e) => {
      const d = { ArrowLeft: -0.05, ArrowRight: 0.05, Home: -1, End: 1 }[e.key]; if (d === undefined) return;
      e.preventDefault(); set(Math.max(0, Math.min(1, get() + d)));
    });
  }
  const KNOB = '<span class="knob" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 5 2 10l5 5M13 5l5 5-5 5"/></svg></span>';
  const HOUSE = (x, y, s, fill = "#E0453A", sw = 2) => `<path d="M${x},${y - s * 1.1} L${x + s},${y} L${x + s * .7},${y} L${x + s * .7},${y + s * .9} L${x - s * .7},${y + s * .9} L${x - s * .7},${y} L${x - s},${y} Z" fill="${fill}" stroke="#fff" stroke-width="${sw}"/>`;

  // 주소(#)에 상태를 담아 공유
  const readHash = () => new URLSearchParams(location.hash.slice(1));
  const writeHash = (obj) => {
    const q = new URLSearchParams(); Object.entries(obj).forEach(([k, v]) => { if (v !== null && v !== undefined && v !== "") q.set(k, v); });
    const url = location.href.split("#")[0] + (q.toString() ? "#" + q.toString() : "");
    try { history.replaceState(null, "", url); } catch (e) { /* 주소 변경이 막힌 뷰어 */ }
    return url;
  };
  async function copyLink(btn, label) {
    try { await navigator.clipboard.writeText(location.href); btn.textContent = "복사됨"; } catch (e) { btn.textContent = "복사 안 됨"; }
    setTimeout(() => (btn.textContent = label), 1500);
  }
  const ko = (v) => Math.round(v).toLocaleString("ko-KR");
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const m10 = (d) => ko(Math.round(d / 10) * 10) + "m";
  // 남구 전체 기준: 수요 인구 중 지금 이용권 안 비율
  const TOTAL = {}, OUT = {};
  for (const t in N.types) { const tg = N.types[t].target; TOTAL[t] = 0; OUT[t] = 0; for (const c of N.cells) { TOTAL[t] += c[tg]; if (isOut(c, t)) OUT[t] += c[tg]; } }
  const grades = (r) => `<div class="gbar" title="1등급 ${r.g1} · 2등급 ${r.g2} · 3등급 ${r.g3}"><i style="width:${(r.g1 / r.vacant * 100).toFixed(0)}%;background:#7FB685"></i><i style="width:${(r.g2 / r.vacant * 100).toFixed(0)}%;background:#E3B04B"></i><i style="width:${(r.g3 / r.vacant * 100).toFixed(0)}%;background:#C8553D"></i></div>`;

  window.RezipMap = { N, W, H, scale, P, unP, distM, path, DPATH, centroid, isOut, dongRow, coveredBy, boxOf, svgPoint, bindSwipe, KNOB, HOUSE,
    readHash, writeHash, copyLink, ko, esc, m10, TOTAL, OUT, grades, bounds: { lon0, lon1, lat0, lat1 },
    COLOR: { parking: "#4A7BB7", shelter: "#3E9B5F" }, C: { out: "#D9822B", new: "#2F6DB5", in: "#B8C6D5", sparse: "#DCE8DA" } };
})();
