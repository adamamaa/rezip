// 우리 동네 (지역 주민): 우리 집에서 주차장·공원이 직선 반경 안에 있는지, RE:ZIP 추천대로 정비하면 무엇이 달라지는지.
(function () {
  "use strict";
  const M = window.RezipMap, N = M.N, T = N.types, { P, unP, distM, ko, esc, m10, C, COLOR } = M;
  const DEFAULT_BUDGET = { parking: 12000, shelter: 8000 };
  const $ = (id) => document.getElementById(id);
  const PICKS = Object.fromEntries(Object.keys(T).map((t) => [t, N.runs[t][DEFAULT_BUDGET[t]][2].picks]));
  const NEWLY = Object.fromEntries(Object.keys(T).map((t) => [t, N.runs[t][DEFAULT_BUDGET[t]][2].newly]));
  const COV = Object.fromEntries(Object.keys(T).map((t) => [t, M.coveredBy(PICKS[t], T[t].radius)]));
  const state = { type: "shelter", home: null, dong: null, swipe: 0.5, vb: M.boxOf(null) };
  const pct = (v) => (Math.round(v * 1000) / 10).toFixed(1) + "%";
  const guIn = (t) => 1 - M.OUT[t] / M.TOTAL[t], guAfter = (t) => 1 - (M.OUT[t] - NEWLY[t]) / M.TOTAL[t];

  // 동별: 수요 인구 중 이용권 안 비율 (지금, 정비 후)
  const DONG = {};
  for (const r of N.dongTable) DONG[r.dong] = {};
  for (const t in T) {
    const tg = T[t].target, acc = {};
    N.cells.forEach((c, i) => { const a = (acc[c.dong] = acc[c.dong] || { tot: 0, out: 0, after: 0 }); a.tot += c[tg]; if (M.isOut(c, t)) { a.out += c[tg]; if (!COV[t][i]) a.after += c[tg]; } });
    for (const d in DONG) { const a = acc[d] || { tot: 1, out: 0, after: 0 }; DONG[d][t] = { now: 1 - a.out / a.tot, after: 1 - a.after / a.tot }; }
  }

  function homeInfo() {
    const h = state.home, nearest = N.cells.reduce((b, c) => (distM(c.lonlat, h) < distM(b.lonlat, h) ? c : b));
    const per = {};
    for (const t in T) {
      const r = T[t].radius, ex = N.supply[t].map((f) => ({ f, d: distM(f.lonlat, h) })).sort((a, b) => a.d - b.d)[0];
      const pl = PICKS[t].map((p) => ({ p, d: distM(p.lonlat, h) })).sort((a, b) => a.d - b.d)[0];
      per[t] = { ex, pl, now: ex && ex.d <= r, after: !(ex && ex.d <= r) && pl && pl.d <= r };
    }
    return { dong: nearest.dong, inside: distM(nearest.lonlat, h) < 90, per };
  }

  function renderCity() {
    $("city").innerHTML = Object.entries(T).map(([t, s]) => {
      const a = guIn(t), b = guAfter(t);
      return `<div><div class="row"><span><i class="sw" style="background:${COLOR[t]}"></i> ${s.label} <span class="hint">직선 ${s.radius}m · ${s.target_label}</span></span></div>
        <div class="row"><b class="n">${pct(a)}</b><span class="hint">정비 후 <b style="color:var(--new)">${pct(b)}</b></span></div>
        <div class="stackbar" role="img" aria-label="지금 ${pct(a)}, 정비 후 ${pct(b)}"><i style="width:${(a * 100).toFixed(1)}%;background:var(--in)"></i><i style="width:${((b - a) * 100).toFixed(1)}%;background:var(--new)"></i></div></div>`;
    }).join("");
  }

  function renderHero() {
    const t = state.type, s = T[t];
    if (!state.home) {
      $("hero").innerHTML = `<div><div class="eyebrow">남구 ${esc(s.target_label)} 중 ${window.RezipInfo ? RezipInfo.button("coverage") : ""}</div>
        <div class="bignum">${pct(guIn(t))}</div>
        <p class="hero-line">는 직선 ${s.radius}m 안에 ${esc(s.label)}이(가) 있습니다. 우리 집은 어떤지 <b>지도에서 우리 집을 누르거나 주소를 검색</b>해 보세요.</p></div>
        <div class="hero-kpis"><div class="kpi"><div class="k">남구 주차장</div><div class="v">${N.supply.parking.length}<small>곳</small></div></div><div class="kpi"><div class="k">남구 도시공원</div><div class="v">${N.supply.shelter.length}<small>곳</small></div></div></div>`;
      return;
    }
    const I = homeInfo();
    if (!I.inside) { $("hero").innerHTML = `<div><div class="eyebrow">남구 밖입니다</div><div style="font-size:22px;font-weight:700">남구 안을 눌러 주세요.</div></div>`; return; }
    $("hero").innerHTML = `<div style="grid-column:1/-1"><div class="eyebrow">${esc(I.dong)} · 우리 집에서 직선 거리로 ${window.RezipInfo ? RezipInfo.button("town", "판단 기준 보기") : ""} <span class="hint">· 카드를 누르면 지도에 표시</span></div>
      <div class="status" style="margin-top:8px">${Object.entries(T).map(([k, sp]) => { const u = I.per[k];
        const cls = u.now ? "yes" : u.after ? "new" : "no";
        const v = u.now ? "있어요" : u.after ? "추천대로 정비하면 생겨요" : "멀어요";
        const line = u.now ? `${esc(u.ex.f.name)} · 약 ${m10(u.ex.d)}` : `가장 가까운 곳: ${esc(u.ex.f.name)} · 약 ${m10(u.ex.d)}`;
        const after = u.after ? `<div class="hint" style="color:var(--new)">${esc(u.pl.p.dong)}에 정비되면 약 ${m10(u.pl.d)}</div>` : "";
        return `<div class="st ${cls}${k === state.type ? " cur" : ""}" role="button" tabindex="0" data-type="${k}" aria-pressed="${k === state.type}"><div class="k"><i class="sw" style="background:${COLOR[k]}"></i>${sp.label} · 직선 ${sp.radius}m 안</div><div class="v">${v}</div><div class="hint">${line}</div>${after}</div>`; }).join("")}</div></div>`;
  }

  function renderReport() {
    const d = state.home && homeInfo().inside ? homeInfo().dong : state.dong;
    if (!d) { $("report").innerHTML = `<h2>우리 동 리포트</h2><p class="hint" style="margin:0">우리 집을 누르거나 동을 고르면, 우리 동이 남구 평균과 비교해 어떤지 보여 드립니다.</p>`; return; }
    const r = M.dongRow(d), t = state.type, key = t + "_out_pop";
    const rank = [...N.dongTable].sort((a, b) => b[key] - a[key]).findIndex((x) => x.dong === d) + 1;
    const rows = Object.entries(T).map(([k, s]) => { const v = DONG[d][k];
      return `<span>${s.label}<br><span class="hint">지금 → 후</span></span><span class="track"><i style="width:${(v.after * 100).toFixed(1)}%;background:var(--new);position:absolute;left:0;top:0;bottom:0;opacity:.45"></i><i style="width:${(v.now * 100).toFixed(1)}%;background:${COLOR[k]};position:relative"></i><span class="mark" style="left:${(guIn(k) * 100).toFixed(1)}%" title="남구 평균 ${Math.round(guIn(k) * 100)}%"></span></span><span class="num">${Math.round(v.now * 100)}→${Math.round(v.after * 100)}%</span>`; }).join("");
    $("report").innerHTML = `<div class="report-head"><h2>${esc(d)} 리포트</h2><span class="rank">${esc(T[t].label)} 먼 ${esc(T[t].target_label)} 13개 동 중 ${rank}위</span></div>
      <h3>수요 인구 중 시설이 직선 반경 안인 비율 <span class="hint" style="font-weight:400">세로선: 남구 평균</span></h3>
      <div class="cmp" style="grid-template-columns:80px minmax(0,1fr) 64px">${rows}</div>
      <details class="more"><summary>우리 동 정보 더 보기</summary><div class="grid2" style="margin-top:8px">
        <div class="kpi"><div class="k">인구 (2024)</div><div class="v">${ko(r.pop)}<small>명</small></div></div>
        <div class="kpi"><div class="k">65세 이상 (추정)</div><div class="v">${ko(r.pop65)}<small>명</small></div></div>
        <div class="kpi"><div class="k">기존 주차장 · 공원</div><div class="v">${r.parking_n}<small>곳</small> · ${r.shelter_n}<small>곳</small></div></div>
        <div class="kpi"><div class="k">빈집 (2025.6)</div><div class="v">${r.vacant}<small>호</small></div>${M.grades(r)}</div>
      </div></details>`;
  }

  function draw() {
    const t = state.type, s = T[t], tg = s.target, vb = state.vb, k = vb.w / M.W, svg = $("map");
    const z = Math.max(1, Math.min(2, 600 / Math.max(1, svg.clientWidth || 600))) * k;
    const half = N.cell_m * M.scale / 2, sq = (x, y) => `x="${(x - half).toFixed(1)}" y="${(y - half).toFixed(1)}" width="${(2 * half).toFixed(1)}" height="${(2 * half).toFixed(1)}"`;
    const base = N.dongs.map((d) => `<path d="${M.DPATH[d.name]}" fill="#EEF3F8" stroke="#fff" stroke-width="${2 * k}"/>`).join("");
    const max = Math.max(...N.cells.map((c) => c.g[t] * c[tg])) || 1;
    const outCell = (c, x, y) => { const v = c.g[t] * c[tg] / max; return v < 0.02 ? "" : `<rect ${sq(x, y)} fill="${C.out}" fill-opacity="${(0.12 + 0.7 * Math.sqrt(v)).toFixed(2)}"/>`; };
    let before = "", after = "";
    N.cells.forEach((c, i) => {
      const [x, y] = P(c.lonlat);
      if (c.pop < 3) { const g = `<rect ${sq(x, y)} fill="${C.sparse}"/>`; before += g; after += g; return; }
      before += outCell(c, x, y);
      if (COV[t][i]) { if (M.isOut(c, t)) after += `<rect ${sq(x, y)} fill="${C.new}" fill-opacity="${(0.3 + 0.5 * Math.min(1, c[tg] / 150)).toFixed(2)}"/>`; }
      else after += outCell(c, x, y);
    });
    after += PICKS[t].map((p) => { const [x, y] = P(p.lonlat); return `<circle cx="${x}" cy="${y}" r="${(s.radius * M.scale).toFixed(1)}" fill="none" stroke="${COLOR[t]}" stroke-width="${2 * k}"/><circle cx="${x}" cy="${y}" r="${6 * z}" fill="${COLOR[t]}" stroke="#fff" stroke-width="${2 * z}"/>`; }).join("");
    const cx = vb.x + state.swipe * vb.w;
    const outline = N.dongs.map((d) => `<path d="${M.DPATH[d.name]}" fill="none" stroke="#31577D" stroke-opacity="${d.name === state.dong ? 0.9 : 0.5}" stroke-width="${(d.name === state.dong ? 2.5 : 1) * k}"/>`).join("");
    const names = N.dongs.map((d) => { const [x, y] = M.centroid(d.name); return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" font-size="${(11 * z).toFixed(1)}" fill="#253344" stroke="#fff" stroke-width="${(3 * z).toFixed(1)}" paint-order="stroke">${esc(d.name)}</text>`; }).join("");
    const sup = N.supply[t].map((f) => { const [x, y] = P(f.lonlat); return t === "parking"
      ? `<rect x="${x - 4 * z}" y="${y - 4 * z}" width="${8 * z}" height="${8 * z}" fill="#fff" stroke="${COLOR[t]}" stroke-width="${2.5 * z}"/>`
      : `<circle cx="${x}" cy="${y}" r="${4.5 * z}" fill="#fff" stroke="${COLOR[t]}" stroke-width="${2.5 * z}"/>`; }).join("");
    let home = "";
    if (state.home) {
      const [x, y] = P(state.home), I = homeInfo(), u = I.per[t];
      if (u.ex) { const [fx, fy] = P(u.ex.f.lonlat); home += `<line x1="${x}" y1="${y}" x2="${fx}" y2="${fy}" stroke="#253344" stroke-width="${1.5 * k}" stroke-dasharray="${3 * k} ${3 * k}"/>`; }
      home += `<circle cx="${x}" cy="${y}" r="${(s.radius * M.scale).toFixed(1)}" fill="none" stroke="#253344" stroke-width="${1.5 * k}" stroke-dasharray="${5 * k} ${5 * k}"/>` + M.HOUSE(x, y, 10 * z, "#E0453A", 2 * z);
    }
    svg.setAttribute("viewBox", `${vb.x.toFixed(1)} ${vb.y.toFixed(1)} ${vb.w.toFixed(1)} ${vb.h.toFixed(1)}`);
    svg.innerHTML = `<defs><clipPath id="clipAfter"><rect id="clipRect" x="${cx.toFixed(1)}" y="${vb.y - 10}" width="${vb.w * 2}" height="${vb.h + 20}"/></clipPath></defs>`
      + base + `<g>${before}</g><g clip-path="url(#clipAfter)">${base}${after}</g><g pointer-events="none">${outline}${sup}${home}${names}</g>`;
    placeSwipe();
    $("viewTitle").textContent = state.home ? `우리 집 주변 ${s.label} · 가운데 막대를 끌어 추천 정비 전·후 비교` : `${s.label}이(가) 먼 곳 · 지도에서 우리 집을 눌러 주세요`;
    $("legend").innerHTML = `
      <span><i class="sw" style="background:${C.out};opacity:.75"></i>${s.label}이(가) 직선 ${s.radius}m 밖인 ${s.target_label}</span>
      <span><i class="sw" style="background:${C.new};opacity:.7"></i>정비 후 새로 직선 ${s.radius}m 안</span>
      <span><i class="sw" style="background:#fff;border:2px solid ${COLOR[t]};${t === "shelter" ? "border-radius:50%" : ""}"></i>기존 ${s.label}</span>
      <span><i class="sw" style="background:${COLOR[t]};border-radius:50%"></i>정비 계획 위치</span>
      <span><i class="sw" style="background:#E0453A"></i>우리 집 (점선: 직선 ${s.radius}m)</span>`;
  }
  function placeSwipe() {
    const sw = $("swipe"), v = state.swipe;
    sw.style.left = (v * 100).toFixed(2) + "%"; $("mapfig").style.setProperty("--sw", (v * 100).toFixed(2) + "%"); sw.setAttribute("aria-valuenow", Math.round(v * 100));
    const rc = $("clipRect"); if (rc) rc.setAttribute("x", (state.vb.x + v * state.vb.w).toFixed(1));
  }
  $("swipe").innerHTML = M.KNOB;
  if ($("toolSwipe")) $("toolSwipe").addEventListener("click", () => { state.swipe = 0.5; placeSwipe(); });
  M.bindSwipe($("swipe"), $("map"), () => state.swipe, (v) => { state.swipe = v; placeSwipe(); });

  function renderAll() {
    [...$("type").children].forEach((b) => { b.classList.toggle("on", b.dataset.v === state.type); b.setAttribute("aria-pressed", String(b.dataset.v === state.type)); });
    renderHero(); renderReport(); draw();
    $("hero").querySelectorAll(".st[data-type]").forEach((c) => { const go = () => { if (state.type !== c.dataset.type) { state.type = c.dataset.type; renderAll(); } }; c.addEventListener("click", go); c.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } }); });
    M.writeHash(state.home ? { home: state.home.map((v) => v.toFixed(5)).join(","), type: state.type } : { type: state.type, dong: state.dong });
  }
  function setHome(ll) {
    state.home = ll; const I = homeInfo();
    if (I.inside && I.dong !== state.dong) { state.dong = I.dong; state.vb = M.boxOf(I.dong, 60); $("dong").value = I.dong; }
    renderAll(); document.querySelector(".btn-analyze")?.classList.add("pulse");
    if (matchMedia("(max-width:900px)").matches) { const top = $("hero").getBoundingClientRect().top; if (top < 0 || top > innerHeight * 0.6) scrollBy({ top: top - 12, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }
  }

  $("type").innerHTML = Object.entries(T).map(([t, s]) => `<button type="button" data-v="${t}">${s.label}</button>`).join("");
  $("type").addEventListener("click", (e) => { const v = e.target.closest("button")?.dataset.v; if (v) { state.type = v; renderAll(); } });
  $("dong").innerHTML = `<option value="">남구 전체</option>` + N.dongs.map((d) => `<option>${esc(d.name)}</option>`).join("");
  $("dong").addEventListener("change", (e) => { state.dong = e.target.value || null; state.vb = M.boxOf(state.dong, 60); renderAll(); });
  $("map").addEventListener("click", (e) => { const p = M.svgPoint($("map"), e); setHome(unP(p.x, p.y)); });
  async function search() {
    const q = $("addr").value.trim(); if (!q) return;
    $("addrMsg").textContent = "찾는 중…"; const b = M.bounds;
    try {
      const url = "https://nominatim.openstreetmap.org/search?" + new URLSearchParams({ q: q.includes("대구") ? q : "대구 남구 " + q, format: "jsonv2", limit: "1", countrycodes: "kr", viewbox: `${b.lon0},${b.lat1},${b.lon1},${b.lat0}`, bounded: "1" });
      const js = await (await fetch(url, { headers: { "Accept-Language": "ko" } })).json();
      if (!js.length) { $("addrMsg").textContent = "찾지 못했습니다. 지도에서 위치를 눌러 주세요."; return; }
      $("addrMsg").textContent = "찾은 위치: " + js[0].display_name.split(",").slice(0, 3).join(","); setHome([+js[0].lon, +js[0].lat]);
    } catch (e) { $("addrMsg").textContent = "주소 검색을 쓸 수 없습니다. 지도에서 위치를 눌러 주세요."; }
  }
  $("addrBtn").addEventListener("click", search);
  $("addr").addEventListener("keydown", (e) => { if (e.key === "Enter") search(); });
  $("copyLink").addEventListener("click", () => M.copyLink($("copyLink"), "이 화면 링크 복사"));
  let lastW = 0;
  new ResizeObserver(() => { const w = $("map").clientWidth; if (Math.abs(w - lastW) > 20) { lastW = w; draw(); } }).observe($("map"));

  $("sources").innerHTML = "출처: " + N.sources.map(esc).join(" · ");
  renderCity();
  const q = M.readHash();
  if (T[q.get("type")]) state.type = q.get("type");
  const h = (q.get("home") || "").split(",").map(Number);
  if (h.length === 2 && h.every(isFinite)) setHome(h);
  else { if (q.get("dong") && N.dongs.some((d) => d.name === q.get("dong"))) { state.dong = q.get("dong"); state.vb = M.boxOf(state.dong, 60); $("dong").value = state.dong; } renderAll(); }
})();
