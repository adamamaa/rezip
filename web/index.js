// 시작 페이지: 남구 대표 숫자(정비 전→후), 사용자별 입구, 남구 한눈에(밀어서 비교 지도 + 동 요약)
(function () {
  "use strict";
  const M = window.RezipMap, N = M.N, T = N.types, { P, ko, esc, C, COLOR } = M;
  const DEFAULT_BUDGET = { parking: 12000, shelter: 8000 };
  const $ = (id) => document.getElementById(id);
  const RUN = Object.fromEntries(Object.keys(T).map((t) => [t, N.runs[t][DEFAULT_BUDGET[t]][2]]));
  const COV = Object.fromEntries(Object.keys(T).map((t) => [t, M.coveredBy(RUN[t].picks, T[t].radius)]));
  const state = { type: "shelter", swipe: 0.5, dong: null };
  const pct = (v) => (Math.round(v * 1000) / 10).toFixed(1) + "%";
  const budgetTxt = (b) => (b >= 10000 ? `${Math.floor(b / 10000)}억${b % 10000 ? ` ${ko((b % 10000) / 1000)}천만원` : "원"}` : `${ko(b / 1000)}천만원`);

  // 동별 이용권 밖 수요 (정비 전 → 후)
  function perDong(t) {
    const tg = T[t].target, by = {};
    N.cells.forEach((c, i) => { if (!M.isOut(c, t)) return; const d = (by[c.dong] = by[c.dong] || { before: 0, after: 0 }); d.before += c[tg]; if (!COV[t][i]) d.after += c[tg]; });
    return by;
  }

  function renderStat() {
    const t = state.type, s = T[t], r = RUN[t], tot = M.TOTAL[t], out = M.OUT[t];
    const a = 1 - out / tot, b = 1 - (out - r.newly) / tot;
    [...$("type").children].forEach((x) => { x.classList.toggle("on", x.dataset.v === t); x.setAttribute("aria-pressed", String(x.dataset.v === t)); });
    $("q").textContent = `남구 ${s.target_label} 중 ${s.label}이(가) 직선 ${s.radius}m 안에 있는 사람`;
    $("from").textContent = pct(a); $("to").textContent = pct(b);
    $("delta").textContent = `+${(Math.round((b - a) * 1000) / 10).toFixed(1)}%p`;
    const segs = [tot - out, r.newly, out - r.newly];
    [...$("bar").children].forEach((el, k) => (el.style.width = (segs[k] / tot * 100).toFixed(2) + "%"));
    $("bar").setAttribute("aria-label", `이미 이용권 안 ${ko(segs[0])}명, 정비로 새로 들어옴 ${ko(segs[1])}명, 여전히 밖 ${ko(segs[2])}명`);
    $("legend").innerHTML = [["in", "이미 안", segs[0]], ["new", "정비로 새로", segs[1]], ["out", "여전히 밖", segs[2]]]
      .map(([k, l, v]) => `<span><i class="sw" style="background:${C[k]}"></i>${l} <b>${ko(v)}명</b></span>`).join("");
    $("foot").innerHTML = `빈집 자리 <b>${r.picks.length}곳</b>을 ${esc(s.label)}(으)로 정비하면(정비비 ${ko(r.cost)}만원, 가정값), ${esc(s.target_label)} <b>${ko(r.newly)}명</b>이 새로 직선 ${s.radius}m 안에 들어옵니다. <a href="plan.html#type=${t}&budget=${DEFAULT_BUDGET[t]}" style="color:var(--head)">계산 보기 →</a>`;
    const a0 = N.runs[t][DEFAULT_BUDGET[t]][0];
    $("pvPlan").innerHTML = `${esc(s.label)} 예산 ${budgetTxt(DEFAULT_BUDGET[t])}이면 <strong>${ko(r.newly)}명</strong> · 빈집 많은 동부터 정비할 때보다 ${ko(r.newly - a0.newly)}명 많음`;
    $("glanceSub").textContent = `${s.label} 기준 · 가운데 막대를 끌어 정비 전·후를 비교하고, 동을 누르면 요약이 나옵니다`;
  }

  function draw() {
    const t = state.type, s = T[t], tg = s.target, svg = $("map");
    const z = Math.max(1, Math.min(2, 600 / Math.max(1, svg.clientWidth || 600)));
    const half = N.cell_m * M.scale / 2, sq = (x, y) => `x="${(x - half).toFixed(1)}" y="${(y - half).toFixed(1)}" width="${(2 * half).toFixed(1)}" height="${(2 * half).toFixed(1)}"`;
    const base = N.dongs.map((d) => `<path d="${M.DPATH[d.name]}" data-dong="${esc(d.name)}" fill="#EEF3F8" stroke="#fff" stroke-width="2" style="cursor:pointer"><title>${esc(d.name)}</title></path>`).join("");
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
    after += RUN[t].picks.map((p) => { const [x, y] = P(p.lonlat); return `<circle cx="${x}" cy="${y}" r="${(s.radius * M.scale).toFixed(1)}" fill="none" stroke="${COLOR[t]}" stroke-width="2"/><circle cx="${x}" cy="${y}" r="${6 * z}" fill="${COLOR[t]}" stroke="#fff" stroke-width="${2 * z}"/>`; }).join("");
    const outline = N.dongs.map((d) => `<path d="${M.DPATH[d.name]}" fill="none" stroke="#31577D" stroke-opacity="${d.name === state.dong ? 0.95 : 0.5}" stroke-width="${d.name === state.dong ? 3 * z : 1}"/>`).join("");
    const names = N.dongs.map((d) => { const [x, y] = M.centroid(d.name); return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" font-size="${(11 * z).toFixed(1)}" fill="#253344" stroke="#fff" stroke-width="${(3 * z).toFixed(1)}" paint-order="stroke" ${d.name === state.dong ? 'font-weight="700"' : ""}>${esc(d.name)}</text>`; }).join("");
    const sup = N.supply[t].map((f) => { const [x, y] = P(f.lonlat); return t === "parking"
      ? `<rect x="${x - 4 * z}" y="${y - 4 * z}" width="${8 * z}" height="${8 * z}" fill="#fff" stroke="${COLOR[t]}" stroke-width="${2.5 * z}"/>`
      : `<circle cx="${x}" cy="${y}" r="${4.5 * z}" fill="#fff" stroke="${COLOR[t]}" stroke-width="${2.5 * z}"/>`; }).join("");
    svg.innerHTML = `<defs><clipPath id="clipAfter"><rect id="clipRect" x="${(state.swipe * M.W).toFixed(1)}" y="0" width="${M.W}" height="${M.H}"/></clipPath></defs>`
      + base + `<g pointer-events="none">${before}</g><g clip-path="url(#clipAfter)">${base}<g pointer-events="none">${after}</g></g><g pointer-events="none">${outline}${sup}${names}</g>`;
    placeSwipe();
    $("mapLegend").innerHTML = `
      <span><i class="sw" style="background:${C.out};opacity:.75"></i>${s.label}이(가) 먼 ${s.target_label}</span>
      <span><i class="sw" style="background:${C.new};opacity:.7"></i>정비 후 새로 직선 ${s.radius}m 안</span>
      <span><i class="sw" style="background:#fff;border:2px solid ${COLOR[t]};${t === "shelter" ? "border-radius:50%" : ""}"></i>기존 ${s.label}</span>
      <span><i class="sw" style="background:${COLOR[t]};border-radius:50%"></i>우선 조사 후보구역</span>`;
  }
  function placeSwipe() {
    const sw = $("swipe"), v = state.swipe;
    sw.style.left = (v * 100).toFixed(2) + "%"; sw.setAttribute("aria-valuenow", Math.round(v * 100));
    const rc = $("clipRect"); if (rc) rc.setAttribute("x", (v * M.W).toFixed(1));
  }
  $("swipe").innerHTML = M.KNOB;
  M.bindSwipe($("swipe"), $("map"), () => state.swipe, (v) => { state.swipe = v; placeSwipe(); });

  function renderDong() {
    const t = state.type, s = T[t], key = t + "_out_pop", order = [...N.dongTable].sort((a, b) => b[key] - a[key]);
    const d = state.dong || order[0].dong, r = M.dongRow(d), by = perDong(t)[d] || { before: 0, after: 0 };
    const rank = order.findIndex((x) => x.dong === d) + 1, n = RUN[t].picks.filter((p) => p.dong === d).length;
    $("dongcard").innerHTML = `
      <div class="report-head"><h2>${esc(d)}</h2><span class="rank">${esc(s.label)} 먼 ${esc(s.target_label)} 13개 동 중 ${rank}위</span></div>
      <p class="big">직선 ${s.radius}m 안에 ${esc(s.label)}이(가) 없는 ${esc(s.target_label)}<br><b>${ko(by.before)}명</b> → 정비 후 <b style="color:var(--new)">${ko(by.after)}명</b></p>
      <div class="grid2">
        <div class="kpi"><div class="k">빈집 (2025.6)</div><div class="v">${r.vacant}<small>호</small></div>${M.grades(r)}</div>
        <div class="kpi"><div class="k">인구 (2024)</div><div class="v">${ko(r.pop)}<small>명</small></div></div>
        <div class="kpi"><div class="k">기존 ${esc(s.label)}</div><div class="v">${r[t + "_n"]}<small>곳</small></div></div>
        <div class="kpi"><div class="k">추천 정비 위치</div><div class="v">${n}<small>곳</small></div></div>
      </div>
      <select class="input" id="dongSel" aria-label="다른 동 보기" style="margin-top:12px">${order.map((x) => `<option ${x.dong === d ? "selected" : ""}>${esc(x.dong)}</option>`).join("")}</select>
      <div class="links"><a class="btn sm primary" href="plan.html#type=${t}&budget=${DEFAULT_BUDGET[t]}&dong=${encodeURIComponent(d)}">정비 계획에서 보기</a><a class="btn sm" href="town.html#type=${t}&dong=${encodeURIComponent(d)}">우리 동네에서 보기</a></div>`;
    $("dongSel").addEventListener("change", (e) => { state.dong = e.target.value; renderDong(); draw(); });
  }

  $("type").innerHTML = Object.entries(T).map(([t, s]) => `<button type="button" data-v="${t}">${s.label}</button>`).join("");
  $("type").addEventListener("click", (e) => { const v = e.target.closest("button")?.dataset.v; if (v) { state.type = v; renderAll(); } });
  $("map").addEventListener("click", (e) => { const p = e.target.closest("[data-dong]"); if (p) { state.dong = p.dataset.dong; renderDong(); draw(); } });
  let lastW = 0;
  new ResizeObserver(() => { const w = $("map").clientWidth; if (Math.abs(w - lastW) > 20) { lastW = w; draw(); } }).observe($("map"));
  function renderAll() { renderStat(); renderDong(); draw(); }
  $("sources").innerHTML = "출처: " + N.sources.map(esc).join(" · ");
  renderAll();
})();
