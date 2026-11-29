// RE:ZIP 정비 계획 (행정 담당자). 계산은 Python 엔진이 미리 끝낸 결과(namgu_data.js)를 보여 준다.
// 화면 구성: 계산기(예산·방식) → 대표 숫자 → 지도/예산-효과/동별 표 탭 → 동 리포트·접촉 순서·AI
(function () {
  "use strict";
  const N = window.NAMGU, T = N.types;
  const COLOR = { parking: "#4A7BB7", shelter: "#3E9B5F" };
  const C = { out: "#D9822B", new: "#2F6DB5", in: "#B8C6D5", sparse: "#DCE8DA" };
  const DEFAULT_BUDGET = { parking: 12000, shelter: 8000 };
  const METHODS = [   // 엔진 결과 배열의 순서: 0 ⓐ, 1 ⓑ, 2 RE:ZIP
    { i: 2, name: "RE:ZIP 커버리지 최적화", short: "RE:ZIP", color: "#257de0" },
    { i: 0, name: "ⓐ 빈집 많은 동부터", short: "ⓐ 빈집 많은 동부터", color: "#f47230" },
    { i: 1, name: "ⓑ 위치별 점수 단순 합산", short: "ⓑ 단순 합산", color: "#00b894" },
  ];
  const state = { type: "shelter", bi: {}, view: 2, tab: "map", metric: "out", swipe: 0.5, dong: null, cand: false, sort: { key: "before", dir: -1 } };
  for (const t in T) state.bi[t] = Math.max(0, N.budgets[t].indexOf(DEFAULT_BUDGET[t]));

  const $ = (id) => document.getElementById(id);
  const ko = (v) => Math.round(v).toLocaleString("ko-KR");
  const pct1 = (v) => (Math.round(v * 1000) / 10).toFixed(1) + "%";
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ── 주소(#)에 화면 상태를 담아 링크로 공유 (OWID식) ──
  (function readHash() {
    const q = new URLSearchParams(location.hash.slice(1));
    if (T[q.get("type")]) state.type = q.get("type");
    const b = +q.get("budget"), k = N.budgets[state.type].indexOf(b); if (k >= 0) state.bi[state.type] = k;
    const m = +q.get("method"); if ([0, 1, 2].includes(m) && q.has("method")) state.view = m;
    if (["map", "chart", "table"].includes(q.get("tab"))) state.tab = q.get("tab");
    if (q.get("dong") && N.dongTable.some((r) => r.dong === q.get("dong"))) state.dong = q.get("dong");
  })();
  const shareURL = () => {
    const q = new URLSearchParams({ type: state.type, budget: budget(), method: state.view, tab: state.tab });
    if (state.dong) q.set("dong", state.dong);
    return location.href.split("#")[0] + "#" + q.toString();
  };
  const writeHash = () => { try { history.replaceState(null, "", shareURL()); } catch (e) { /* 주소 변경이 막힌 뷰어 */ } };

  // ── 좌표 ──
  const all = N.dongs.flatMap((d) => (d.geometry.type === "Polygon" ? [d.geometry.coordinates] : d.geometry.coordinates).flatMap((p) => p[0]));
  const lon0 = Math.min(...all.map((p) => p[0])), lon1 = Math.max(...all.map((p) => p[0]));
  const lat0 = Math.min(...all.map((p) => p[1])), lat1 = Math.max(...all.map((p) => p[1]));
  const kx = 111320 * Math.cos((lat0 + lat1) / 2 * Math.PI / 180), ky = 110540;
  const W = 600, H = 560, PAD = 12;
  const scale = Math.min((W - 2 * PAD) / ((lon1 - lon0) * kx), (H - 2 * PAD) / ((lat1 - lat0) * ky));
  const offX = (W - (lon1 - lon0) * kx * scale) / 2, offY = (H - (lat1 - lat0) * ky * scale) / 2;
  const P = ([lon, lat]) => [offX + (lon - lon0) * kx * scale, H - offY - (lat - lat0) * ky * scale];
  const path = (geom) => (geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates)
    .map((poly) => poly.map((ring) => "M" + ring.map((p) => P(p).map((v) => v.toFixed(1)).join(",")).join("L") + "Z").join("")).join("");
  const centroid = (geom) => {
    const ring = (geom.type === "Polygon" ? geom.coordinates : geom.coordinates[0])[0];
    return [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
  };
  const DPATH = Object.fromEntries(N.dongs.map((d) => [d.name, path(d.geometry)]));
  const dongRow = (name) => N.dongTable.find((r) => r.dong === name);

  // ── 계산 도우미 ──
  const budget = () => N.budgets[state.type][state.bi[state.type]];
  const runs = () => N.runs[state.type][budget()];
  const sel = () => runs()[state.view];
  const isOut = (c, t) => (c.o ? c.o[t] === 1 : c.g[t] > 0.5);
  // Python 엔진과 같은 100m 정수 격자로 이용권 판정
  const coveredBy = (picks, r) => {
    const r2 = (r / N.cell_m) ** 2 + 1e-9, centers = picks.map((p) => N.cells[p.ci]);
    return N.cells.map((c) => centers.some((o) => (c.ix - o.ix) ** 2 + (c.iy - o.iy) ** 2 <= r2));
  };
  const TOTAL = {}; const OUT = {};
  for (const t in T) {
    const tg = T[t].target; TOTAL[t] = 0; OUT[t] = 0;
    for (const c of N.cells) { TOTAL[t] += c[tg]; if (isOut(c, t)) OUT[t] += c[tg]; }
  }
  // 동별 이용권 밖 수요: 정비 전 → 정비 후 (선택한 방식)
  function perDong() {
    const t = state.type, s = T[t], cov = coveredBy(sel().picks, s.radius), by = {};
    N.dongTable.forEach((r) => (by[r.dong] = { before: 0, after: 0 }));
    N.cells.forEach((c, i) => {
      if (!isOut(c, t) || !by[c.dong]) return;
      by[c.dong].before += c[s.target]; if (!cov[i]) by[c.dong].after += c[s.target];
    });
    return { by, cov };
  }
  const picksByDong = () => sel().picks.reduce((m, p) => ((m[p.dong] = m[p.dong] || { n: 0, vac: 0 }), m[p.dong].n++, (m[p.dong].vac += p.vac), m), {});

  // ── 입력 ──
  $("type").innerHTML = Object.entries(T).map(([t, s]) => `<button type="button" data-v="${t}" aria-pressed="${t === state.type}">${s.label}</button>`).join("");
  $("type").addEventListener("click", (e) => { const v = e.target.closest("button")?.dataset.v; if (v && v !== state.type) { state.type = v; render(); } });
  $("budget").addEventListener("input", (e) => { state.bi[state.type] = +e.target.value; render(); });
  const setBudgetFrom = (raw) => {   // 입력한 금액에서 가장 가까운 계산된 예산으로 맞춘다
    const v = parseInt(String(raw).replace(/[^\d]/g, ""), 10); const bs = N.budgets[state.type];
    if (!isFinite(v)) { render(); return; }
    let k = 0; bs.forEach((b, i) => { if (Math.abs(b - v) < Math.abs(bs[k] - v)) k = i; });
    state.bi[state.type] = k; render();
  };
  $("budgetIn").addEventListener("change", (e) => setBudgetFrom(e.target.value));
  $("budgetIn").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); setBudgetFrom(e.target.value); }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); const bs = N.budgets[state.type]; state.bi[state.type] = Math.max(0, Math.min(bs.length - 1, state.bi[state.type] + (e.key === "ArrowUp" ? 1 : -1))); render(); }
  });
  $("methods").addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (b) { state.view = +b.dataset.i; render(); } });
  $("methods").addEventListener("keydown", (e) => {
    if (!["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault(); const order = METHODS.map((m) => m.i), k = order.indexOf(state.view);
    state.view = order[(k + (e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : order.length - 1)) % order.length]; render();
    $("methods").querySelector(`[data-i="${state.view}"]`).focus();
  });
  document.querySelectorAll(".tabs [data-tab]").forEach((b) => b.addEventListener("click", () => { state.tab = b.dataset.tab; render(); }));
  document.querySelector(".tabs").addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const tabs = ["map", "chart", "table"], k = tabs.indexOf(state.tab);
    state.tab = tabs[(k + (e.key === "ArrowRight" ? 1 : 2)) % 3]; render(); $("t-" + state.tab).focus();
  });
  $("metric").addEventListener("change", (e) => { state.metric = e.target.value; drawMap(); });
  $("showCand").addEventListener("change", (e) => { state.cand = e.target.checked; drawMap(); });
  const pickDong = (d, open = true) => { state.dong = d; renderReport(); renderTable(); drawMap(); writeHash();
    if (open && window.RezipShell) { if (state.tab !== "map") { state.tab = "map"; renderView(); } RezipShell.openDrawer(); } };

  // ── 지도 도구 (오른쪽 세로 막대) · 지도 위 동 선택 ──
  document.querySelectorAll(".tools [data-metric]").forEach((b) => b.addEventListener("click", () => {
    state.metric = b.dataset.metric; $("metric").value = state.metric;
    document.querySelectorAll(".tools [data-metric]").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); });
    drawMap();
  }));
  if ($("toolCand")) $("toolCand").addEventListener("click", () => { state.cand = !state.cand; $("showCand").checked = state.cand; $("toolCand").classList.toggle("on", state.cand); $("toolCand").setAttribute("aria-pressed", String(state.cand)); drawMap(); });
  if ($("toolSwipe")) $("toolSwipe").addEventListener("click", () => { state.swipe = 0.5; placeSwipe(); });
  if ($("mapDong")) {
    $("mapDong").innerHTML = [...N.dongTable].map((r) => r.dong).sort((a, b) => a.localeCompare(b, "ko")).map((d) => `<option>${esc(d)}</option>`).join("");
    $("mapDong").addEventListener("change", (e) => pickDong(e.target.value));
  }

  // ── 전체 그리기 ──
  function render() {
    const t = state.type, s = T[t], bs = N.budgets[t], b = budget();
    [...$("type").children].forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.v === t)));
    $("type").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x.dataset.v === t));
    $("typeHint").textContent = `직선 ${s.radius}m · ${s.target_label} · 1곳 ${ko(s.cost)}만원(가정)`;
    const r = $("budget"); r.max = bs.length - 1; r.value = state.bi[t];
    r.style.setProperty("--p", (state.bi[t] / (bs.length - 1) * 100) + "%");
    r.setAttribute("aria-valuetext", ko(b) + "만원");
    if (document.activeElement !== $("budgetIn")) $("budgetIn").value = ko(b);
    $("budgetSites").textContent = `${Math.floor(b / s.cost)}곳까지`;
    $("bMin").textContent = ko(bs[0]) + "만"; $("bMax").textContent = ko(bs[bs.length - 1]) + "만";
    if (!state.dong || !dongRow(state.dong)) state.dong = defaultDong();
    renderMethods(); renderHero(); renderView(); renderReport(); renderContacts(); writeHash();
    const sv = (id, v) => { const e = $(id); if (e) e.textContent = v; };
    sv("s1v", s.label); sv("s2v", ko(b) + "만원"); sv("s3v", METHODS.find((m) => m.i === state.view).short);
  }
  function defaultDong() {
    const pb = picksByDong(); const top = Object.entries(pb).sort((a, b) => b[1].n - a[1].n)[0];
    return top ? top[0] : [...N.dongTable].sort((a, b) => b[state.type + "_out_pop"] - a[state.type + "_out_pop"])[0].dong;
  }

  function renderMethods() {
    const rs = runs(), best = rs[2].newly, max = Math.max(...rs.map((x) => x.newly)) || 1, s = T[state.type];
    $("methods").innerHTML = METHODS.map((m) => {
      const r = rs[m.i], on = m.i === state.view, diff = r.newly - best;
      const detail = m.i === 2 ? `<span class="pill">추천</span> 같은 주민을 한 번만 세고, 새로 들어오는 주민이 가장 많은 조합`
        : m.i === 0 ? `RE:ZIP보다 <b class="neg">${ko(-diff)}명</b> 적음 · 빈집 수가 많은 동부터 1곳씩`
        : `RE:ZIP보다 <b class="neg">${ko(-diff)}명</b> 적음 · 위치별 합계 ${ko(r.naive)}명은 같은 주민을 여러 번 센 값`;
      return `<button type="button" class="mcard${on ? " on" : ""}" data-i="${m.i}" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}">
        <span class="mh"><span class="mn">${m.name}</span><span class="mv">${ko(r.newly)}명</span></span>
        <span class="mbar"><i style="width:${(r.newly / max * 100).toFixed(1)}%;${m.i === 2 ? "" : "background:#8FA3B8"}"></i></span>
        ${on ? `<span class="md">${m.i === 2 || diff < 0 ? detail : "RE:ZIP과 같음"} · ${r.picks.length}곳 ${ko(r.cost)}만원</span>` : ""}</button>`;
    }).join("");
    $("methods").setAttribute("aria-label", `방식 (${s.label}, 예산 ${ko(budget())}만원)`);
  }

  function renderHero() {
    const t = state.type, s = T[t], r = sel(), tot = TOTAL[t], out = OUT[t];
    const before = 1 - out / tot, after = 1 - (out - r.newly) / tot;
    $("heroQ").innerHTML = `남구 ${esc(s.target_label)} 중 ${esc(s.label)}이(가) 직선 ${s.radius}m 안에 있는 사람 ${window.RezipInfo ? RezipInfo.button("coverage") : ""}`;
    $("hFrom").textContent = pct1(before); $("hTo").textContent = pct1(after);
    $("hDelta").textContent = `+${(Math.round((after - before) * 1000) / 10).toFixed(1)}%p`;
    const segs = [tot - out, r.newly, out - r.newly];
    [...$("hBar").children].forEach((el, k) => (el.style.width = (segs[k] / tot * 100).toFixed(2) + "%"));
    $("hBar").setAttribute("aria-label", `이미 이용권 안 ${ko(segs[0])}명, 새로 들어옴 ${ko(segs[1])}명, 여전히 밖 ${ko(segs[2])}명`);
    $("hLegend").innerHTML = [["in", "이미 이용권 안", segs[0]], ["new", "정비로 새로 들어옴", segs[1]], ["out", "여전히 밖", segs[2]]]
      .map(([k, l, v]) => `<span><i class="sw" style="background:${C[k]}"></i>${l} <b>${ko(v)}명</b></span>`).join("");
    $("hKpis").innerHTML = `<div class="kpi"><div class="k">정비 ${window.RezipInfo ? RezipInfo.button("cost", "정비비 기준 보기") : ""}</div><div class="v">${r.picks.length}<small>곳</small> · ${ko(r.cost)}<small>만원</small></div></div>`;
  }

  // ── 탭 ──
  function renderView() {
    const t = state.type, s = T[t], r = sel(), m = METHODS.find((x) => x.i === state.view);
    for (const k of ["map", "chart", "table"]) { $("t-" + k).setAttribute("aria-selected", String(k === state.tab)); $("t-" + k).tabIndex = k === state.tab ? 0 : -1; $("p-" + k).hidden = k !== state.tab; }
    const titles = {
      map: `${m.short}로 ${r.picks.length}곳을 정비하면 ${s.target_label} ${ko(r.newly)}명이 새로 직선 ${s.radius}m 안에 들어옵니다`,
      chart: `예산별로 새로 직선 ${s.radius}m 안에 들어오는 ${s.target_label}`,
      table: `동별 이용권 밖 ${s.target_label}: 정비 전 → 정비 후 (${m.short})`,
    };
    const subs = {
      map: `${s.label} · 예산 ${ko(budget())}만원`,
      chart: `${s.label} · 그래프를 누르면 그 예산으로`,
      table: `${s.label} · 예산 ${ko(budget())}만원 · 열 제목으로 정렬`,
    };
    $("viewTitle").textContent = titles[state.tab]; $("viewSub").textContent = subs[state.tab];
    drawMap();
    if (state.tab === "chart") { renderCurve(); renderGoals(); }
    if (state.tab === "table") renderTable();
  }

  // ── 지도: 정비 전·후 밀어서 비교 ──
  function drawMap() {
    if ($("mapPop")) $("mapPop").hidden = true;
    const t = state.type, s = T[t], tg = s.target, r = sel();
    const z = Math.max(1, Math.min(2, 600 / Math.max(1, $("map").clientWidth || 600)));
    const half = N.cell_m * scale / 2, sq = (x, y) => `x="${(x - half).toFixed(1)}" y="${(y - half).toFixed(1)}" width="${(2 * half).toFixed(1)}" height="${(2 * half).toFixed(1)}"`;
    const swipe = state.metric === "out";
    $("mapfig").classList.toggle("single", !swipe);
    $("swipeHint").textContent = swipe ? "막대를 끌어 전·후 비교 · 동을 누르면 리포트" : "동을 누르면 리포트";
    let fill = () => "#EEF3F8";
    if (!swipe) {
      const key = state.metric === "vacant" ? "vacant" : "pop", max = Math.max(...N.dongTable.map((x) => x[key]));
      fill = (name) => `rgba(49,87,125,${(0.08 + 0.6 * dongRow(name)[key] / max).toFixed(2)})`;
    }
    const base = N.dongs.map((d) => `<path d="${DPATH[d.name]}" data-dong="${esc(d.name)}" fill="${fill(d.name)}" stroke="#fff" stroke-width="2"><title>${esc(d.name)}</title></path>`).join("");
    let before = "", after = "";
    if (swipe) {
      const max = Math.max(...N.cells.map((c) => c.g[t] * c[tg])) || 1, cov = coveredBy(r.picks, s.radius);
      const outCell = (c, x, y) => { const v = c.g[t] * c[tg] / max; return v < 0.02 ? "" : `<rect ${sq(x, y)} fill="${C.out}" fill-opacity="${(0.12 + 0.7 * Math.sqrt(v)).toFixed(2)}"/>`; };
      N.cells.forEach((c, i) => {
        const [x, y] = P(c.lonlat);
        if (c.pop < 3) { const g = `<rect ${sq(x, y)} fill="${C.sparse}"/>`; before += g; after += g; return; }
        before += outCell(c, x, y);
        if (cov[i]) { if (isOut(c, t)) after += `<rect ${sq(x, y)} fill="${C.new}" fill-opacity="${(0.3 + 0.5 * Math.min(1, c[tg] / 150)).toFixed(2)}"/>`; }
        else after += outCell(c, x, y);
      });
      const rad = s.radius * scale;
      after += r.picks.map((p) => { const [x, y] = P(p.lonlat); return `<circle cx="${x}" cy="${y}" r="${rad.toFixed(1)}" fill="none" stroke="${COLOR[t]}" stroke-width="2"/><circle cx="${x}" cy="${y}" r="${6 * z}" fill="${COLOR[t]}" stroke="#fff" stroke-width="${2 * z}"/>`; }).join("");
    }
    const cand = state.cand ? N.cells.filter((c) => c.cand).map((c) => { const [x, y] = P(c.lonlat); return `<rect ${sq(x, y)} fill="none" stroke="#253344" stroke-opacity=".4" stroke-width="${0.8 * z}"/>`; }).join("") : "";
    const outline = N.dongs.map((d) => `<path d="${DPATH[d.name]}" fill="none" stroke="#31577D" stroke-opacity=".55" stroke-width="1"/>`).join("");
    const selD = state.dong ? `<path d="${DPATH[state.dong]}" fill="none" stroke="#253344" stroke-width="${3 * z}"/>` : "";
    const sup = N.supply[t].map((f) => { const [x, y] = P(f.lonlat); return t === "parking"
      ? `<rect x="${x - 4 * z}" y="${y - 4 * z}" width="${8 * z}" height="${8 * z}" fill="#fff" stroke="${COLOR[t]}" stroke-width="${2.5 * z}"/>`
      : `<circle cx="${x}" cy="${y}" r="${4.5 * z}" fill="#fff" stroke="${COLOR[t]}" stroke-width="${2.5 * z}"/>`; }).join("");
    const names = N.dongs.map((d) => { const [x, y] = P(centroid(d.geometry)); return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" font-size="${(11 * z).toFixed(1)}" fill="#253344" stroke="#fff" stroke-width="${(3 * z).toFixed(1)}" paint-order="stroke" ${d.name === state.dong ? 'font-weight="700"' : ""}>${esc(d.name)}</text>`; }).join("");
    const cx = (state.swipe * W).toFixed(1);
    $("map").innerHTML = `<defs><clipPath id="clipAfter"><rect id="clipRect" x="${cx}" y="0" width="${W}" height="${H}"/></clipPath></defs>`
      + base + (swipe ? `<g pointer-events="none">${before}</g><g clip-path="url(#clipAfter)">${base}<g pointer-events="none">${after}</g></g>` : "")
      + `<g pointer-events="none">${cand}${outline}${sup}${selD}${names}</g>`
      + `<g>${N.supply[t].map((f, i) => { const [x, y] = P(f.lonlat); return `<circle class="hit" data-fac="${i}" cx="${x}" cy="${y}" r="${9 * z}" fill="transparent"><title>${esc(f.name)}</title></circle>`; }).join("")}`
      + `${swipe ? r.picks.map((p, i) => { const [x, y] = P(p.lonlat); return `<circle class="hit" data-pick="${i}" cx="${x}" cy="${y}" r="${12 * z}" fill="transparent"/>`; }).join("") : ""}</g>`;
    placeSwipe();
    $("legend").innerHTML = (swipe ? `
      <span><i class="sw" style="background:${C.out};opacity:.75"></i>${s.label}이(가) 멀어 불편한 ${s.target_label}</span>
      <span><i class="sw" style="background:${C.new};opacity:.7"></i>정비 후 새로 이용권(직선 ${s.radius}m)에 들어온 곳</span>
      <span><i class="sw" style="background:${COLOR[t]};border-radius:50%"></i>우선 조사 후보구역 (원: 직선 ${s.radius}m, 눌러서 자세히) ${window.RezipInfo ? RezipInfo.button("candidate", "후보구역이란") : ""}</span>`
      : `<span><i class="sw" style="background:rgba(49,87,125,.6)"></i>${state.metric === "vacant" ? "빈집" : "인구"}이 많을수록 진하게</span>`) + `
      <span><i class="sw" style="background:#fff;border:2px solid ${COLOR[t]};${t === "shelter" ? "border-radius:50%" : ""}"></i>기존 ${s.label}</span>
      <span><i class="sw" style="background:${C.sparse}"></i>인구 희박 (앞산 일대)</span>
      ${state.cand ? '<span><i class="sw" style="border:1px solid rgba(37,51,68,.5)"></i>후보 격자 (단독주택 비율로 추정한 빈집 0.3호 이상 · 검증 안 된 가정)</span>' : ""}`;
  }
  function placeSwipe() {
    const sw = $("swipe"), v = state.swipe;
    sw.style.left = (v * 100).toFixed(2) + "%";
    $("mapfig").style.setProperty("--sw", (v * 100).toFixed(2) + "%");
    sw.setAttribute("aria-valuenow", Math.round(v * 100)); sw.setAttribute("aria-valuetext", `왼쪽 ${Math.round(v * 100)}% 정비 전, 오른쪽 정비 후`);
    const rc = $("clipRect"); if (rc) rc.setAttribute("x", (v * W).toFixed(1));
  }
  (function swipeEvents() {
    const sw = $("swipe"); let drag = false;
    const move = (e) => { const r = $("map").getBoundingClientRect(); state.swipe = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); placeSwipe(); };
    sw.addEventListener("pointerdown", (e) => { drag = true; sw.setPointerCapture(e.pointerId); move(e); e.preventDefault(); });
    sw.addEventListener("pointermove", (e) => { if (drag) move(e); });
    sw.addEventListener("pointerup", () => (drag = false)); sw.addEventListener("pointercancel", () => (drag = false));
    sw.addEventListener("keydown", (e) => {
      const d = { ArrowLeft: -0.05, ArrowRight: 0.05, Home: -1, End: 1 }[e.key]; if (d === undefined) return;
      e.preventDefault(); state.swipe = Math.max(0, Math.min(1, state.swipe + d)); placeSwipe();
    });
  })();
  // ── 지도 요소를 누르면 자세히 (후보구역·기존 시설) ──
  const distM = (a, b) => Math.hypot((a[0] - b[0]) * kx, (a[1] - b[1]) * ky);
  const newlyOf = (picks) => { const t = state.type, s = T[t], cov = coveredBy(picks, s.radius); let n = 0; N.cells.forEach((c, i) => { if (cov[i] && isOut(c, t)) n += c[s.target]; }); return n; };
  function showPop(html, e) {
    const pop = $("mapPop"), fr = $("mapfig").getBoundingClientRect();
    pop.innerHTML = `<button type="button" class="x" aria-label="닫기">×</button>` + html; pop.hidden = false;
    const x = e.clientX - fr.left, y = e.clientY - fr.top;
    pop.style.left = Math.max(4, Math.min(x + 14, fr.width - pop.offsetWidth - 4)) + "px";
    pop.style.top = Math.max(4, Math.min(y + 14, fr.height - pop.offsetHeight - 4)) + "px";
    pop.querySelector(".x").addEventListener("click", () => (pop.hidden = true));
    pop.querySelectorAll("[data-goto-dong]").forEach((b) => b.addEventListener("click", () => { pop.hidden = true; pickDong(b.dataset.gotoDong); }));
    pop.querySelector(".x").focus();
  }
  function pickPop(i, e) {
    const t = state.type, s = T[t], picks = sel().picks, p = picks[i];
    const marg = newlyOf(picks) - newlyOf(picks.filter((_, k) => k !== i));
    const near = N.supply[t].map((f) => ({ f, d: distM(f.lonlat, p.lonlat) })).sort((a, b) => a.d - b.d)[0];
    showPop(`<h4>후보구역 · ${esc(p.dong)}</h4>
      <dl><dt>이 구역만 정비하면</dt><dd>새로 ${ko(p.solo)}명</dd>
        <dt>이 조합에서 기여</dt><dd>${ko(marg)}명</dd>
        <dt>주변 추정 빈집</dt><dd>${p.vac.toFixed(1)}호</dd>
        <dt>가장 가까운 기존 ${esc(s.label)}</dt><dd>${near ? `약 ${ko(Math.round(near.d / 10) * 10)}m` : "없음"}</dd></dl>
      <div class="hint">'기여'는 이 구역을 조합에서 빼면 줄어드는 ${esc(s.target_label)} 수입니다. 실제 빈집 위치가 아니라 우선 조사 구역입니다. ${window.RezipInfo ? RezipInfo.button("candidate", "후보구역이란") : ""}</div>
      <div class="acts"><a class="btn sm primary" href="house.html#ll=${p.lonlat[0].toFixed(5)},${p.lonlat[1].toFixed(5)}&use=${t}">이 자리 용도 추천 보기</a><button type="button" class="btn sm" data-goto-dong="${esc(p.dong)}">${esc(p.dong)} 리포트</button></div>`, e);
  }
  function facPop(i, e) {
    const t = state.type, s = T[t], f = N.supply[t][i];
    let n = 0; N.cells.forEach((c) => { if (distM(c.lonlat, f.lonlat) <= s.radius) n += c[s.target]; });
    showPop(`<h4>기존 ${esc(s.label)}</h4><div style="font-weight:600">${esc(f.name)}</div>
      <dl><dt>직선 ${s.radius}m 안 ${esc(s.target_label)}</dt><dd>약 ${ko(n)}명</dd></dl>
      <div class="hint">출처: ${t === "parking" ? "전국주차장정보표준데이터" : "전국도시공원정보표준데이터"}. 다른 시설과 겹치는 주민도 포함한 값입니다.</div>`, e);
  }
  $("map").addEventListener("click", (e) => {
    const pk = e.target.closest("[data-pick]"), fc = e.target.closest("[data-fac]");
    if (pk) return pickPop(+pk.dataset.pick, e);
    if (fc) return facPop(+fc.dataset.fac, e);
    $("mapPop").hidden = true;
    const p = e.target.closest("[data-dong]"); if (p) pickDong(p.dataset.dong);
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") $("mapPop").hidden = true; });
  $("map").addEventListener("pointermove", (e) => {
    const p = e.target.closest("[data-dong]"), pk = e.target.closest("[data-pick]"), fc = e.target.closest("[data-fac]"), tip = $("mapTip");
    if ((!p && !pk && !fc) || e.pointerType === "touch") { tip.hidden = true; return; }
    const fr = $("mapfig").getBoundingClientRect();
    if (pk) tip.innerHTML = `<b>후보구역 · ${esc(sel().picks[+pk.dataset.pick].dong)}</b> · 눌러서 자세히`;
    else if (fc) tip.innerHTML = `<b>${esc(N.supply[state.type][+fc.dataset.fac].name)}</b> · 눌러서 자세히`;
    else { const d = dongRow(p.dataset.dong), k = state.type + "_out_pop"; tip.innerHTML = `<b>${esc(d.dong)}</b> · 이용권 밖 ${esc(T[state.type].target_label)} ${ko(d[k])}명 · 빈집 ${d.vacant}호 · 눌러서 리포트`; }
    tip.hidden = false;
    tip.style.left = Math.min(e.clientX - fr.left + 12, fr.width - tip.offsetWidth - 4) + "px"; tip.style.top = (e.clientY - fr.top + 14) + "px";
  });
  $("map").addEventListener("pointerleave", () => ($("mapTip").hidden = true));

  // ── 예산-효과 곡선 (누르면 그 예산으로) ──
  function renderCurve() {
    const svg = $("curve"), t = state.type, s = T[t], bs = N.budgets[t];
    const val = (b, i) => N.runs[t][b][i].newly;
    const Wc = svg.clientWidth || 600, Hc = svg.clientHeight || 300, narrow = Wc < 520;
    const m = { l: narrow ? 44 : 56, r: narrow ? 70 : 128, t: 12, b: 30 };
    const xmax = bs[bs.length - 1], ymax = Math.max(...bs.map((b) => val(b, 2))) * 1.08;
    const X = (b) => m.l + (b / xmax) * (Wc - m.l - m.r), Y = (v) => Hc - m.b - (v / ymax) * (Hc - m.t - m.b);
    const raw = ymax / 4, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map((k) => k * mag).find((v) => v >= raw);
    let g = Array.from({ length: Math.floor(ymax / step) + 1 }, (_, k) => k * step).map((v) => `<line x1="${m.l}" x2="${Wc - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#E6EBF1"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="#5B6878">${ko(v)}</text>`).join("");
    const xt = narrow ? [bs[0], bs[Math.floor(bs.length / 2)], xmax] : bs.filter((_, k) => k % 2 === 1 || k === 0);
    g += xt.map((b) => `<text x="${X(b)}" y="${Hc - m.b + 18}" text-anchor="middle" font-size="11" fill="#5B6878">${b >= 10000 ? (b / 10000).toLocaleString("ko-KR") + "억" : ko(b / 1000) + "천만"}</text>`).join("");
    const cur = budget();
    g += `<line x1="${X(cur)}" x2="${X(cur)}" y1="${m.t}" y2="${Hc - m.b}" stroke="#253344" stroke-dasharray="3 4"/><text x="${X(cur) + 4}" y="${m.t + 10}" font-size="11" fill="#253344">현재 예산</text>`;
    const labels = [];
    for (const sr of METHODS) {
      const pts = bs.map((b) => [X(b), Y(val(b, sr.i))]);
      g += `<polyline points="${pts.map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ")}" fill="none" stroke="${sr.color}" stroke-width="${sr.i === 2 ? 3 : 2}" stroke-linejoin="round" stroke-linecap="round" opacity="${sr.i === state.view || sr.i === 2 ? 1 : 0.75}"/>`;
      g += pts.map(([x, y], k) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${bs[k] === cur && sr.i === state.view ? 6 : 4}" fill="${sr.color}" stroke="#fff" stroke-width="2"/>`).join("");
      labels.push({ y: pts[pts.length - 1][1], sr });
    }
    labels.sort((a, b) => a.y - b.y);
    for (let k = 1; k < labels.length; k++) if (labels[k].y - labels[k - 1].y < 14) labels[k].y = labels[k - 1].y + 14;
    g += labels.map(({ y, sr }) => `<text x="${Wc - m.r + 8}" y="${(y + 4).toFixed(1)}" font-size="11" fill="#253344">${narrow ? sr.short.replace(/ .*/, "") : sr.short}</text>`).join("");
    g += `<rect id="curveHit" x="${m.l}" y="${m.t}" width="${Wc - m.l - m.r}" height="${Hc - m.t - m.b}" fill="transparent" style="cursor:pointer"/><line id="curveCross" y1="${m.t}" y2="${Hc - m.b}" stroke="#8A97A6" visibility="hidden" pointer-events="none"/>`;
    svg.innerHTML = g;
    const tip = $("curveTip"), hit = $("curveHit"), cross = $("curveCross");
    const nearest = (ev) => { const r = svg.getBoundingClientRect(), x = ev.clientX - r.left; return bs.reduce((best, b, idx) => (Math.abs(X(b) - x) < Math.abs(X(bs[best]) - x) ? idx : best), 0); };
    const show = (ev) => {
      const k = nearest(ev), b = bs[k], prev = k > 0 ? bs[k - 1] : null;
      cross.setAttribute("x1", X(b)); cross.setAttribute("x2", X(b)); cross.setAttribute("visibility", "visible");
      tip.innerHTML = `<div>예산 <b>${ko(b)}만원</b> (${Math.floor(b / s.cost)}곳) · 누르면 이 예산으로</div>` + METHODS.map((sr) => {
        const v = val(b, sr.i), d = prev ? v - val(prev, sr.i) : null;
        return `<div><span style="display:inline-block;width:10px;height:3px;background:${sr.color};margin-right:6px;vertical-align:middle"></span>${sr.short} <b>${ko(v)}명</b>${d !== null ? ` <span style="color:#5B6878">(직전 +${ko(d)})</span>` : ""}</div>`;
      }).join("");
      tip.hidden = false; tip.style.left = Math.max(0, Math.min(X(b) + 12, Wc - tip.offsetWidth - 4)) + "px"; tip.style.top = "8px";
    };
    hit.addEventListener("pointermove", show);
    hit.addEventListener("pointerleave", () => { tip.hidden = true; cross.setAttribute("visibility", "hidden"); });
    hit.addEventListener("click", (ev) => { state.bi[t] = nearest(ev); render(); });
    $("curveLegend").innerHTML = METHODS.map((sr) => `<span><i style="background:${sr.color}"></i>${sr.short}</span>`).join("");
    const per = bs.slice(1).map((b, k) => (val(b, 2) - val(bs[k], 2)) / ((b - bs[k]) / 1000));
    const first = per[0], last = per[per.length - 1], halfAt = per.findIndex((v) => v < first / 2);
    const geq = bs.every((b) => val(b, 2) >= Math.max(val(b, 0), val(b, 1)));
    $("curveNote").textContent = `RE:ZIP 기준 예산 1천만원당 늘어나는 인구: 처음 구간 약 ${ko(first)}명 → 마지막 구간 약 ${ko(last)}명.`
      + (halfAt >= 0 ? ` ${ko(bs[halfAt + 1])}만원부터 처음 효과의 절반 아래로 떨어집니다(효과 체감).` : "")
      + (geq ? " 모든 예산에서 RE:ZIP이 두 비교 방식과 같거나 높습니다." : "");
  }
  new ResizeObserver(() => { if (state.tab === "chart") renderCurve(); }).observe($("curveFig"));

  // ── 목표 달성형 (누르면 그 목표를 이루는 예산으로) ──
  function renderGoals() {
    const box = $("goalRows"); if (!N.goals) return;
    const t = state.type, s = T[t], G = N.goals[t], b = budget();
    $("goalSub").textContent = `지금 이용권 밖 ${s.target_label} ${ko(G.total_out)}명 중 몇 %를 넣으려면?`;
    const hit = G.goals.filter((g) => g.feasible && g.cost <= b).pop();
    box.innerHTML = G.goals.map((g) => g.feasible
      ? `<tr data-cost="${g.cost}" class="${hit && g.frac === hit.frac ? "goal-hit" : ""}" tabindex="0"><td>${Math.round(g.frac * 100)}% 이상</td><td class="num">${g.sites}곳</td><td class="num">${ko(g.cost)}만원</td><td class="num">${ko(g.newly)}명</td></tr>`
      : `<tr><td>${Math.round(g.frac * 100)}% 이상</td><td class="num" colspan="3">후보구역만으로는 불가능</td></tr>`).join("");
    const go = (tr) => { const c = +tr.dataset.cost; if (!c) return; const k = N.budgets[t].findIndex((x) => x >= c); if (k >= 0) { state.bi[t] = k; render(); } };
    box.querySelectorAll("tr[data-cost]").forEach((tr) => { tr.addEventListener("click", () => go(tr)); tr.addEventListener("keydown", (e) => { if (e.key === "Enter") go(tr); }); });
    $("goalNote").textContent = `후보구역을 모두 정비해도 최대 ${Math.round(G.max_frac * 100)}%(${ko(G.max_reachable)}명)까지 닿습니다. `
      + (hit ? `현재 예산 ${ko(b)}만원으로 ${Math.round(hit.frac * 100)}% 목표까지 가능합니다(노란 줄). ` : "")
      + "행을 누르면 그 목표를 이루는 예산으로 바뀝니다.";
  }

  // ── 동별 표 (정렬 가능, 정비 전후 포함) ──
  const COLS = [
    { key: "dong", label: "동", num: false },
    { key: "vacant", label: "빈집 (등급)", num: true },
    { key: "target", label: "수요 인구", num: true },
    { key: "before", label: "이용권 밖 · 정비 전", num: true },
    { key: "after", label: "정비 후", num: true },
    { key: "cut", label: "감소", num: true },
    { key: "picks", label: "추천 정비", num: true },
  ];
  function tableRows() {
    const t = state.type, s = T[t], { by } = perDong(), pb = picksByDong();
    return N.dongTable.map((r) => {
      const b = by[r.dong].before, a = by[r.dong].after;
      return { r, dong: r.dong, vacant: r.vacant, target: s.target === "pop" ? r.pop : r.pop65, before: b, after: a, cut: b - a, picks: pb[r.dong] ? pb[r.dong].n : 0 };
    });
  }
  function renderTable() {
    if (state.tab !== "table") return;
    const s = T[state.type], rows = tableRows(), { key, dir } = state.sort;
    rows.sort((x, y) => (typeof x[key] === "string" ? x[key].localeCompare(y[key], "ko") : x[key] - y[key]) * dir);
    const max = Math.max(...rows.map((x) => x.before)) || 1;
    $("dongHead").innerHTML = `<tr>${COLS.map((c) => `<th class="${c.num ? "num" : ""}" aria-sort="${c.key === key ? (dir > 0 ? "ascending" : "descending") : "none"}"><button type="button" data-k="${c.key}">${c.key === "target" ? esc(s.target_label) : c.label} <span class="ar">${c.key === key ? (dir > 0 ? "▲" : "▼") : ""}</span></button></th>`).join("")}<th class="plain" style="min-width:110px">전 → 후</th></tr>`;
    $("dongHead").querySelectorAll("[data-k]").forEach((b) => b.addEventListener("click", () => {
      const k = b.dataset.k; state.sort = { key: k, dir: state.sort.key === k ? -state.sort.dir : (k === "dong" ? 1 : -1) }; renderTable();
    }));
    $("dongRows").innerHTML = rows.map((x) => { const r = x.r; return `<tr data-d="${esc(x.dong)}" class="${x.dong === state.dong ? "sel" : ""}" tabindex="0">
      <td class="title">${esc(x.dong)}</td>
      <td class="num" data-l="빈집 (1·2·3등급)">${r.vacant}호<div class="gbar" title="1등급 ${r.g1} · 2등급 ${r.g2} · 3등급 ${r.g3}"><i style="width:${(r.g1 / r.vacant * 100).toFixed(0)}%;background:#7FB685"></i><i style="width:${(r.g2 / r.vacant * 100).toFixed(0)}%;background:#E3B04B"></i><i style="width:${(r.g3 / r.vacant * 100).toFixed(0)}%;background:#C8553D"></i></div></td>
      <td class="num" data-l="${esc(s.target_label)}">${ko(x.target)}</td>
      <td class="num" data-l="이용권 밖 · 정비 전">${ko(x.before)}</td>
      <td class="num" data-l="정비 후"><b>${ko(x.after)}</b></td>
      <td class="num" data-l="감소">${x.cut >= 0.5 ? `<span class="cut">−${ko(x.cut)} (${Math.round(x.cut / x.before * 100)}%)</span>` : "-"}</td>
      <td class="num" data-l="추천 정비">${x.picks ? `<span class="pill">${x.picks}곳</span>` : "-"}</td>
      <td data-l="전 → 후" data-wide><div class="babar" aria-hidden="true"><i class="b" style="width:${(x.before / max * 100).toFixed(1)}%"></i><i class="a" style="width:${(x.after / max * 100).toFixed(1)}%"></i></div></td></tr>`; }).join("");
    $("dongRows").querySelectorAll("tr").forEach((tr) => { tr.addEventListener("click", () => pickDong(tr.dataset.d)); tr.addEventListener("keydown", (e) => { if (e.key === "Enter") pickDong(tr.dataset.d); }); });
    const tb = rows.reduce((a, x) => a + x.before, 0);
    $("tableNote").textContent = `남구 전체: 이용권 밖 ${s.target_label} ${ko(tb)}명 → ${ko(tb - sel().newly)}명. 막대의 연한 부분은 정비 전, 진한 부분은 정비 후. 동별 값은 반올림해 합계와 1~2명 다를 수 있습니다.`;
  }

  // ── 동 리포트 ──
  function renderReport() {
    const t = state.type, s = T[t], d = state.dong, r = dongRow(d), { by } = perDong(), pb = picksByDong()[d];
    const key = t + "_out_pop", order = [...N.dongTable].sort((a, b) => b[key] - a[key]), rank = order.findIndex((x) => x.dong === d) + 1;
    const b = by[d].before, a = by[d].after, max = Math.max(b, 1);
    $("report").innerHTML = `
      <div class="report-head"><h2>${esc(d)} 리포트</h2><span class="rank">이용권 밖 ${esc(s.target_label)} 13개 동 중 ${rank}위</span></div>
      <p class="report-big">직선 ${s.radius}m 안에 ${esc(s.label)}이(가) 없는 ${esc(s.target_label)} <b>${ko(b)}명</b> <span class="hint">(동 ${esc(s.target_label)}의 ${Math.round(r[t + "_out"] * 100)}%)</span></p>
      <div class="ba2">
        <span class="hint">정비 전</span><span class="track"><i style="width:100%;background:#F1C9A3"></i></span><span class="num">${ko(b)}명</span>
        <span class="hint">정비 후</span><span class="track"><i style="width:${(a / max * 100).toFixed(1)}%;background:${C.out}"></i></span><span class="num"><b>${ko(a)}명</b></span>
      </div>
      <p class="hint" style="margin:6px 0 0">${pb ? `<span class="pill">추천 정비 ${pb.n}곳</span>` : "이번 조합에는 이 동의 정비 위치가 없습니다"}</p>
      <details class="more"><summary>동 정보 더 보기</summary><div class="grid4">
        <div class="kpi"><div class="k">빈집 (2025.6)</div><div class="v">${r.vacant}호</div><div class="gbar" style="margin-left:0;width:100%" title="1등급 ${r.g1} · 2등급 ${r.g2} · 3등급 ${r.g3}"><i style="width:${(r.g1 / r.vacant * 100).toFixed(0)}%;background:#7FB685"></i><i style="width:${(r.g2 / r.vacant * 100).toFixed(0)}%;background:#E3B04B"></i><i style="width:${(r.g3 / r.vacant * 100).toFixed(0)}%;background:#C8553D"></i></div><div class="hint">등급 1·2·3: ${r.g1}·${r.g2}·${r.g3}</div></div>
        <div class="kpi"><div class="k">인구 (2024)</div><div class="v">${ko(r.pop)}명</div><div class="hint">평균 연령 ${r.avg_age}세</div></div>
        <div class="kpi"><div class="k">65세 이상 (추정)</div><div class="v">${ko(r.pop65)}명</div><div class="hint">${Math.round(r.pop65 / r.pop * 100)}%</div></div>
        <div class="kpi"><div class="k">기존 ${esc(s.label)}</div><div class="v">${r[t + "_n"]}곳</div></div>
      </div></details>
      <select class="dongsel" id="dongSel" aria-label="다른 동 보기">${order.map((x) => `<option ${x.dong === d ? "selected" : ""}>${esc(x.dong)}</option>`).join("")}</select>`;
    $("dongSel").addEventListener("change", (e) => pickDong(e.target.value));
    if ($("mapDong")) $("mapDong").value = d;
  }

  // ── 먼저 접촉할 동 ──
  function renderContacts() {
    const s = T[state.type], pb = picksByDong();
    const order = Object.entries(pb).sort((a, b) => b[1].n - a[1].n || b[1].vac - a[1].vac);
    const { by } = perDong();
    $("contacts").innerHTML = order.length ? order.map(([d, v], k) => `<li><button type="button" data-d="${esc(d)}"><span class="n">${k + 1}</span><span><b>${esc(d)}</b><span class="rank-sub">후보구역 ${v.n}곳 · 동 빈집 ${dongRow(d).vacant}호</span></span><span class="v">−${ko(by[d].before - by[d].after)}명</span></button></li>`).join("")
      : `<li class="hint" style="padding:8px">이 예산으로는 정비 위치가 없습니다.</li>`;
    $("contacts").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => pickDong(b.dataset.d)));
    $("contactNote").innerHTML = `후보구역은 실제 빈집 위치가 아니라 <b>빈집이 있으면 정비 효과가 큰 구역</b>입니다. 현장에서 빈집과 소유자를 확인한 뒤 ${esc(s.label)} 등 공공용지 제공을 안내합니다.<br>
      공공용지 제공 기간: <b>대구시 조례 1년 이상</b>(제31조1항7호), <b>남구 조례 3년 이상</b>(제5조1항3호). 어느 지원을 적용할지 남구청 확인이 필요합니다.`;
  }

  // ── CSV · 링크 ──
  $("dlCsv").addEventListener("click", () => {
    const s = T[state.type], m = METHODS.find((x) => x.i === state.view);
    const rows = tableRows().sort((a, b) => b.before - a.before);
    const head = ["동", "빈집", "1등급", "2등급", "3등급", s.target_label, "이용권 밖(정비 전)", "이용권 밖(정비 후)", "추천 정비 곳수"];
    const lines = [`# RE:ZIP 남구 정비 계획 · ${s.label} · 예산 ${budget()}만원 · ${m.name} · 이용권 직선 ${s.radius}m · 정비비 가정값`, head.join(",")]
      .concat(rows.map((x) => [x.dong, x.r.vacant, x.r.g1, x.r.g2, x.r.g3, Math.round(x.target), Math.round(x.before), Math.round(x.after), x.picks].join(",")));
    const blob = new Blob(["﻿" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `rezip_namgu_${state.type}_${budget()}.csv`;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  });
  $("copyLink").addEventListener("click", async () => {
    const b = $("copyLink");
    const lab = b.querySelector(".lab") || b;
    try { await navigator.clipboard.writeText(shareURL()); lab.textContent = "복사됨"; } catch (e) { lab.textContent = "복사 안 됨"; }
    setTimeout(() => (lab.textContent = "링크 복사"), 1500);
  });

  // ── 휴대폰: 아래 고정 계산기 높이 ──
  new ResizeObserver(() => {
    const c = $("controls"), fixed = getComputedStyle(c).position === "fixed";
    document.documentElement.style.setProperty("--sheet-h", fixed ? c.offsetHeight + "px" : "0px");
  }).observe($("controls"));
  let lastW = 0;
  new ResizeObserver(() => { const w = $("map").clientWidth; if (Math.abs(w - lastW) > 20) { lastW = w; drawMap(); } }).observe($("map"));

  // ── AI (판단은 엔진, 설명은 AI) ──
  const ORDINANCE = [
    "대구광역시 빈집 및 소규모주택 정비 조례(2026.10.30 시행) 제31조제1항제7호: 빈집 철거 후 1년 이상 공공용지(공용주차장·쉼터·운동시설·공용텃밭·녹지공간 등)로 제공하기로 소유자가 동의서를 제출한 빈집 정비비용을 예산의 범위에서 보조할 수 있다.",
    "대구광역시 빈집 및 소규모주택 정비 조례 제31조제1항제8호: 빈집을 수리 또는 리모델링하여 주변지역 시세의 반값에 최초 임대계약일부터 3년 이상 주거공간·공동이용시설 등으로 임대하도록 소유자가 동의한 빈집의 개량비용을 보조할 수 있다.",
    "대구광역시 빈집 및 소규모주택 정비 조례 제31조제5항: 지원기준·지원방법·지원절차 등은 시장이 따로 정한다.",
    "대구광역시 빈집 및 소규모주택 정비 조례 제31조제4항: 정비된 빈집의 소유자가 동의한 내용을 이행하지 않으면 지원금의 전부 또는 일부를 환수하여야 한다.",
    "대구광역시 남구 빈집 정비 및 활용에 관한 조례(2021.3.10 시행) 제5조제1항제3호: 빈집 철거 후 3년 이상 공공용지로 제공하기로 소유자가 동의서를 제출한 경우 구청장이 빈집정비 비용의 전부 또는 일부를 예산의 범위에서 지원할 수 있다.",
  ];
  function payload() {
    const [a, b, c] = runs(), s = T[state.type], byDong = {};
    for (const p of c.picks) { byDong[p.dong] = byDong[p.dong] || { 정비위치수: 0, 위치주변추정빈집: 0 }; byDong[p.dong].정비위치수++; byDong[p.dong].위치주변추정빈집 = +(byDong[p.dong].위치주변추정빈집 + p.vac).toFixed(1); }
    const key = state.type + "_out_pop";
    return {
      지역: "대구광역시 남구", 시설유형: s.label, 이용반경_직선_m: s.radius, 수요: s.target_label, 정비1곳_가정비용_만원: s.cost, 예산_만원: budget(),
      방식비교: [a, b, c].map((r) => ({ 방식: r.method, 정비위치수: r.picks.length, 비용_만원: r.cost, 위치별단순합계_중복포함: r.naive, 새로이용권에들어온인구: r.newly })),
      RE_ZIP_추천_동별: byDong,
      RE_ZIP_개선율_빈집많은동부터대비_퍼센트: a.actual > 0 ? Math.round((c.actual / a.actual - 1) * 1000) / 10 : 0,
      RE_ZIP_추가인구_빈집많은동부터대비: c.newly - a.newly,
      동별현황: N.dongTable.map((r) => ({ 동: r.dong, 빈집: r.vacant, 인구: r.pop, 고령인구_추정: r.pop65, 이용권밖수요인구: r[key], 기존시설수: r[state.type + "_n"] })),
      한계: ["거리는 직선 거리", "정비비는 가정값", "구역별 빈집 수는 동 빈집 수를 단독주택 분포로 나눈 추정치", "65세 이상 인구는 부양비로 계산한 추정치"],
      조례근거: ORDINANCE,
    };
  }
  let aiBusy = false;
  async function ask(kind) {
    const AI = window.RezipAI; if (!AI || aiBusy) return;
    aiBusy = true; $("aiReview").disabled = $("aiLetter").disabled = true; $("aiCopy").hidden = true;
    const data = payload(), out = $("aiOut");
    out.hidden = false; out.textContent = ""; $("aiStatus").textContent = "AI가 작성하는 중입니다…";
    try {
      const res = await AI.ask("plan." + kind, data, ({ text }) => { out.textContent = text; });
      const bad = AI.unsupported(res.text, data);
      if (bad.length) { out.textContent = ""; out.hidden = true; $("aiStatus").innerHTML = `<span class="ai-bad">근거 없는 숫자(${bad.slice(0, 5).map(esc).join(", ")})가 있어 폐기했습니다.</span> 다시 시도해 주세요.`; }
      else { out.textContent = res.text; $("aiStatus").innerHTML = `<span class="ai-ok">숫자 검증 통과</span> · 작성: ${esc(res.by)}${res.truncated ? " (길이 제한으로 일부 잘림)" : ""}`; $("aiCopy").hidden = false; }
    } catch (e) {
      out.hidden = !out.textContent;
      $("aiStatus").textContent = (e && e.code === "rate_limited") ? "요청이 많습니다. 잠시 후 다시 시도해 주세요." : (e && e.message) || "AI 응답을 받지 못했습니다.";
      if (e && e.code === "not_granted") { $("aiBox").hidden = true; $("aiOff").hidden = false; }
    } finally { aiBusy = false; $("aiReview").disabled = $("aiLetter").disabled = false; }
  }
  $("aiReview").addEventListener("click", () => ask("review"));
  $("aiLetter").addEventListener("click", () => ask("letter"));
  $("aiCopy").addEventListener("click", async () => { try { await navigator.clipboard.writeText($("aiOut").textContent); $("aiCopy").textContent = "복사됨"; } catch (e) { $("aiCopy").textContent = "복사 안 됨"; } setTimeout(() => ($("aiCopy").textContent = "복사"), 1500); });
  if (window.RezipAI) window.RezipAI.ready.then((mode) => { if (mode) { $("aiBox").hidden = false; $("aiOff").hidden = true; } });

  $("sources").innerHTML = "출처: " + N.sources.map(esc).join(" · ");
  render();
  if (reduced) document.documentElement.style.scrollBehavior = "auto";
})();
