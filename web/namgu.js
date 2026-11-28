{
  "use strict";
  const N = window.NAMGU;
  const T = N.types;
  const COLOR = { parking: "#4A7BB7", shelter: "#3E9B5F" };
  const DEFAULT_BUDGET = { parking: 12000, shelter: 8000 };
  const ROLES = {
    admin: "행정 담당자 · 정비 위치와 소유자 접촉 우선순위",
    owner: "빈집 소유자 · 우리 동의 정비 필요성과 지원 제도",
    resident: "지역 주민 · 우리 집 주변 시설",
  };
  const state = { role: null, type: "shelter", bi: {}, metric: "out", phase: "after", view: 2, ownerDong: N.dongTable[0].dong, home: null };
  for (const t in T) state.bi[t] = Math.max(0, N.budgets[t].indexOf(DEFAULT_BUDGET[t]));

  const $ = (id) => document.getElementById(id);
  const ko = (v) => Math.round(v).toLocaleString("ko-KR");
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---------------- 좌표 ----------------
  const all = N.dongs.flatMap((d) => (d.geometry.type === "Polygon" ? [d.geometry.coordinates] : d.geometry.coordinates).flatMap((p) => p[0]));
  const lon0 = Math.min(...all.map((p) => p[0])), lon1 = Math.max(...all.map((p) => p[0]));
  const lat0 = Math.min(...all.map((p) => p[1])), lat1 = Math.max(...all.map((p) => p[1]));
  const kx = 111320 * Math.cos((lat0 + lat1) / 2 * Math.PI / 180), ky = 110540;
  const W = 600, H = 560, PAD = 12;
  const scale = Math.min((W - 2 * PAD) / ((lon1 - lon0) * kx), (H - 2 * PAD) / ((lat1 - lat0) * ky)); // px per m
  const offX = (W - (lon1 - lon0) * kx * scale) / 2, offY = (H - (lat1 - lat0) * ky * scale) / 2;
  const P = ([lon, lat]) => [offX + (lon - lon0) * kx * scale, H - offY - (lat - lat0) * ky * scale];
  const unP = (x, y) => [lon0 + (x - offX) / scale / kx, lat0 + (H - offY - y) / scale / ky];
  const distM = (a, b) => Math.hypot((a[0] - b[0]) * kx, (a[1] - b[1]) * ky);
  const path = (geom) => (geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates)
    .map((poly) => poly.map((ring) => "M" + ring.map((p) => P(p).map((v) => v.toFixed(1)).join(",")).join("L") + "Z").join("")).join("");
  const centroid = (geom) => {
    const ring = (geom.type === "Polygon" ? geom.coordinates : geom.coordinates[0])[0];
    return [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
  };
  const dongRow = (name) => N.dongTable.find((r) => r.dong === name);

  // ---------------- 사용자 유형 ----------------
  function setRole(role) {
    state.role = role;
    document.body.dataset.role = role;
    document.body.classList.remove("choosing");
    $("roleSub").textContent = ROLES[role];
    if (!window.FIXED_ROLE) { try { history.replaceState(null, "", "#" + role); } catch (e) { /* 일부 뷰어는 주소 변경을 막는다 */ } }
    render();
  }
  document.querySelectorAll("#chooser [data-role]").forEach((b) => b.addEventListener("click", () => setRole(b.dataset.role)));
  if ($("switchRole")) $("switchRole").addEventListener("click", () => document.body.classList.add("choosing"));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && state.role) document.body.classList.remove("choosing"); });
  window.addEventListener("hashchange", () => { const r = location.hash.slice(1); if (ROLES[r] && r !== state.role) setRole(r); });

  // ---------------- 입력 ----------------
  $("type").innerHTML = Object.entries(T).map(([t, s]) => `<button data-v="${t}" class="${t === state.type ? "on" : ""}">${s.label}</button>`).join("");
  $("type").addEventListener("click", (e) => {
    const v = e.target.dataset.v; if (!v) return;
    state.type = v; [...$("type").children].forEach((b) => b.classList.toggle("on", b === e.target)); render();
  });
  const METRICS = { out: "이용권 밖 인구", vacant: "빈집 수", pop: "인구" };
  $("metric").innerHTML = Object.entries(METRICS).map(([k, v]) => `<button data-v="${k}" class="${k === state.metric ? "on" : ""}">${v}</button>`).join("");
  if ($("phase")) $("phase").addEventListener("click", (e) => {
    const v = e.target.dataset.v; if (!v) return;
    state.phase = v; [...$("phase").children].forEach((b) => b.classList.toggle("on", b === e.target)); draw();
  });
  // 선택한 정비 위치들의 이용권(직선 반경)에 들어가는 격자
  // Python 엔진과 똑같이 100m 정수 격자 좌표로 판정한다 (경계선 격자 판정 차이 방지)
  const coveredBy = (picks, r) => {
    const r2 = (r / N.cell_m) ** 2 + 1e-9;
    const centers = picks.map((p) => N.cells[p.ci]);
    return N.cells.map((c) => centers.some((o) => (c.ix - o.ix) ** 2 + (c.iy - o.iy) ** 2 <= r2));
  };
  const isOut = (c, t) => (c.o ? c.o[t] === 1 : c.g[t] > 0.5); // 지금 이용권 밖인 격자
  $("metric").addEventListener("click", (e) => {
    const v = e.target.dataset.v; if (!v) return;
    state.metric = v; [...$("metric").children].forEach((b) => b.classList.toggle("on", b === e.target)); draw();
  });
  $("budget").addEventListener("input", (e) => { state.bi[state.type] = +e.target.value; render(); });
  $("ownerDong").innerHTML = N.dongTable.map((r) => `<option>${esc(r.dong)}</option>`).join("");
  $("ownerDong").addEventListener("change", (e) => { state.ownerDong = e.target.value; render(); });
  $("map").addEventListener("click", (e) => {
    const svg = $("map"), r = svg.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * W, y = (e.clientY - r.top) / r.height * H;
    if (state.role === "resident") {
      state.home = unP(x, y); render();
      const panel = $("residentPanel"), top = panel.getBoundingClientRect().top;
      if (matchMedia("(max-width:900px)").matches && top > innerHeight * 0.55) {
        scrollBy({ top: top - innerHeight * 0.35, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      }
    }
    if (state.role === "owner") {
      const ll = unP(x, y);
      const near = N.cells.reduce((b, c) => (distM(c.lonlat, ll) < distM(b.lonlat, ll) ? c : b));
      state.ownerDong = near.dong; $("ownerDong").value = near.dong; render();
    }
  });

  const budget = () => N.budgets[state.type][state.bi[state.type]];
  const runs = () => N.runs[state.type][budget()];

  // ---------------- 화면 ----------------
  function render() {
    if (!state.role) return;
    const s = T[state.type];
    $("typeHint").textContent = `이용권: 직선 ${s.radius}m · 수요: ${s.target_label} · 1곳 정비비 ${ko(s.cost)}만원(가정)`;
    $("budget").max = N.budgets[state.type].length - 1;
    $("budget").value = state.bi[state.type];
    $("budgetV").textContent = ko(budget()) + "만원";
    $("budgetHint").textContent = `${Math.floor(budget() / s.cost)}곳까지 정비할 수 있는 예산입니다.`;
    $("assumption").textContent = "거리는 직선 거리입니다. 정비비는 가정값이며, 개별 빈집 위치가 아니라 '이 구역에 빈집이 있으면 정비 효과가 큰 곳'을 찾습니다.";
    if (state.role === "admin") { renderTable(); renderAdmin(); }
    if (state.role === "owner") renderOwner();
    if (state.role === "resident") renderResident();
    draw();
  }

  function renderTable() {
    const rs = runs();
    $("rows").innerHTML = rs.map((r, i) => {
      const dongs = Object.entries(r.picks.reduce((m, p) => ((m[p.dong] = (m[p.dong] || 0) + 1), m), {}))
        .map(([d, n]) => `${esc(d)}${n > 1 ? " ×" + n : ""}`).join(", ");
      return `<tr data-i="${i}" class="${i === 2 ? "best" : ""} ${i === state.view ? "sel" : ""}">
        <td class="title">${esc(r.method)}</td><td data-l="정비 위치 (동)" data-wide>${dongs || "-"}</td>
        <td class="num" data-l="실제 편익"><b>${ko(r.actual)}</b></td><td class="num" data-l="새로 이용권에 들어온 인구">${ko(r.newly)}명</td>
        <td class="num" data-l="비용">${ko(r.cost)}만원</td><td class="num" data-l="계산상 점수">${ko(r.naive)}</td></tr>`;
    }).join("");
    [...$("rows").children].forEach((tr) => tr.addEventListener("click", () => { state.view = +tr.dataset.i; renderTable(); renderAdmin(); draw(); }));
  }

  function renderAdmin() {
    const rs = runs(), [a, b, c] = rs, sel = rs[state.view];   // sel: 비교표에서 고른 방식 (지도와 같은 것)
    const s = T[state.type];
    const pct = (x, y) => (y > 0 ? Math.round((x / y - 1) * 100) : 0);
    const byDong = sel.picks.reduce((m, p) => ((m[p.dong] = (m[p.dong] || 0) + 1), m), {});
    const order = Object.entries(byDong).sort((x, y) => y[1] - x[1]);
    const head = state.view === 2
      ? [`[지도: ${c.method}] ${s.label} 예산 ${ko(budget())}만원으로 ${c.picks.length}곳을 정비하면, 지금 직선 ${s.radius}m 안에 ${s.label}이(가) 없던 ${s.target_label} ${ko(c.newly)}명이 새로 이용권(직선 ${s.radius}m)에 들어옵니다.`,
         `빈집이 많은 동부터 정비할 때(${ko(a.newly)}명)보다 ${ko(c.newly - a.newly)}명 많고, 편익은 ${pct(c.actual, a.actual)}% 높습니다.`,
         b.naive > b.actual ? `위치별 점수만 더하면 ${esc(b.picks[0] ? b.picks[0].dong : "")} 등에 몰려 같은 주민을 여러 번 세게 됩니다 (계산상 ${ko(b.naive)} → 실제 ${ko(b.actual)}).` : ""]
      : [`[지도: ${sel.method}] 같은 예산으로 ${sel.picks.length}곳을 정비하면 ${s.target_label} ${ko(sel.newly)}명이 새로 이용권(직선 ${s.radius}m)에 들어오고, 편익은 ${ko(sel.actual)}입니다.`,
         `같은 예산의 RE:ZIP 커버리지 최적화(${ko(c.newly)}명, 편익 ${ko(c.actual)})보다 ${ko(c.newly - sel.newly)}명 적고, 편익은 ${pct(sel.actual, c.actual)}%입니다.`,
         sel.naive > sel.actual ? `이 방식은 같은 주민을 여러 번 세기 때문에 계산상 점수(${ko(sel.naive)})가 실제 편익(${ko(sel.actual)})보다 큽니다.` : ""];
    const lines = [
      ...head,
      "",
      (state.view === 2 ? "[먼저 접촉할 동] " : "[이 방식대로라면 접촉할 동] ") + order.map(([d, n]) => { const r = dongRow(d); return `${d} (우선 조사 후보구역 ${n}곳, 동 전체 빈집 ${r.vacant}호)`; }).join(", "),
      "표시된 후보구역은 실제 빈집 위치가 아니라 정비 효과가 큰 구역입니다. 구역 근처 빈집을 현장 확인한 뒤 소유자에게 정비 참여(철거 후 1년 이상 공공용지 제공)를 안내합니다.",
      "",
      "[근거] 대구광역시 빈집 및 소규모주택 정비 조례 제31조제1항제7호 (2026.10.30 시행본)",
    ].filter((l, i, arr) => l !== "" || (arr[i - 1] !== "" && i > 0));
    $("explain").textContent = lines.join("\n");
    renderBeforeAfter();
    renderCurve();
    renderGoals();

    const key = state.type + "_out_pop";
    const rows = [...N.dongTable].sort((x, y) => y[key] - x[key]);
    const max = Math.max(...rows.map((r) => r[key])) || 1;
    $("dongRows").innerHTML = rows.map((r) => `<tr data-d="${esc(r.dong)}">
      <td>${esc(r.dong)}</td><td class="num">${r.vacant}<div class="gbar" title="1등급 ${r.g1} · 2등급 ${r.g2} · 3등급 ${r.g3}"><i style="width:${(r.g1 / r.vacant * 100).toFixed(0)}%;background:#7FB685"></i><i style="width:${(r.g2 / r.vacant * 100).toFixed(0)}%;background:#E3B04B"></i><i style="width:${(r.g3 / r.vacant * 100).toFixed(0)}%;background:#C8553D"></i></div><span class="hint" style="font-size:11px">${r.g1}·${r.g2}·${r.g3}</span></td><td class="num">${ko(r.pop)}</td>
      <td><span class="val">${ko(r[key])}명</span> <span class="hint">(${Math.round(r[state.type + "_out"] * 100)}%)</span>
        <div class="bar"><i style="width:${(r[key] / max * 100).toFixed(1)}%"></i></div></td>
      <td class="num">${byDong[r.dong] ? `<span class="tag ok">${byDong[r.dong]}곳</span>` : ""}</td></tr>`).join("");
  }

  function renderBeforeAfter() {
    const box = $("beforeAfter"); if (!box) return;
    const t = state.type, s = T[t], tgt = s.target, sel = runs()[state.view];
    const cov = coveredBy(sel.picks, s.radius);
    const by = {};
    N.cells.forEach((c, i) => {
      if (!isOut(c, t)) return;                        // 지금 이용권 밖인 격자만
      const d = (by[c.dong] = by[c.dong] || { before: 0, after: 0 });
      d.before += c[tgt]; if (!cov[i]) d.after += c[tgt];
    });
    const rows = Object.entries(by).map(([dong, v]) => ({ dong, before: Math.round(v.before), after: Math.round(v.after) }))
      .filter((r) => r.before >= 1).sort((a, b) => b.before - a.before);
    const max = Math.max(...rows.map((r) => r.before)) || 1;
    const tb = Object.values(by).reduce((x, v) => x + v.before, 0);
    const ta = tb - sel.newly;   // 감소분은 엔진의 공식 값(비교표의 '새로 이용권에 들어온 인구')과 항상 같게
    const pctTxt = (b, a) => (b ? `−${Math.round((1 - a / b) * 100)}%` : "");
    $("baTitle").textContent = `${s.label} · ${sel.method}`;
    $("baTotal").textContent = `남구 전체: 이용권 밖 ${s.target_label} ${ko(tb)}명 → ${ko(ta)}명 (${ko(tb - ta)}명 감소, ${pctTxt(tb, ta)}). 동별 값은 반올림해 합계와 1~2명 다를 수 있습니다.`;
    box.innerHTML = rows.map((r) => `<div class="ba" title="${esc(r.dong)}: 정비 전 ${ko(r.before)}명 → 정비 후 ${ko(r.after)}명">
      <span class="ba-name">${esc(r.dong)}</span>
      <span class="ba-bars"><i class="b" style="width:${(r.before / max * 100).toFixed(1)}%"></i><i class="a" style="width:${(r.after / max * 100).toFixed(1)}%"></i></span>
      <span class="ba-val">${ko(r.before)} → <b>${ko(r.after)}</b>${r.after < r.before ? ` <span class="ba-cut">${pctTxt(r.before, r.after)}</span>` : ""}</span></div>`).join("");
  }


  // ---------------- 예산-효과 곡선 (예산별 '새로 이용권에 들어온 인구') ----------------
  const SERIES = [   // 색은 시각화 검증(색각 이상 포함)을 통과한 조합. 2·3번은 대비가 낮아 선 끝에 이름을 직접 붙인다
    { i: 2, name: "RE:ZIP", color: "#257de0", w: 3 },
    { i: 0, name: "ⓐ 빈집 많은 동부터", color: "#f47230", w: 2 },
    { i: 1, name: "ⓑ 단순 합산", color: "#00b894", w: 2 },
  ];
  function renderCurve() {
    const svg = $("curve"); if (!svg) return;
    const t = state.type, s = T[t], bs = N.budgets[t];
    const val = (b, i) => N.runs[t][b][i].newly;
    const W = svg.clientWidth || 600, H = svg.clientHeight || 260, narrow = W < 520;
    const m = { l: narrow ? 44 : 56, r: narrow ? 70 : 128, t: 10, b: 30 };
    const xmax = bs[bs.length - 1], ymax = Math.max(...bs.map((b) => val(b, 2))) * 1.08;
    const X = (b) => m.l + (b / xmax) * (W - m.l - m.r), Y = (v) => H - m.b - (v / ymax) * (H - m.t - m.b);
    const raw = ymax / 4, mag = 10 ** Math.floor(Math.log10(raw));               // 1·2·5 단위의 고른 눈금
    const step = [1, 2, 5, 10].map((k) => k * mag).find((v) => v >= raw);
    const ticks = Array.from({ length: Math.floor(ymax / step) + 1 }, (_, k) => k * step);
    let g = ticks.map((v) => `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#E6EBF1"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="#5B6878">${ko(v)}</text>`).join("");
    const xt = narrow ? [bs[0], bs[Math.floor(bs.length / 2)], xmax] : bs.filter((_, k) => k % 2 === 1 || k === 0);
    g += xt.map((b) => `<text x="${X(b)}" y="${H - m.b + 18}" text-anchor="middle" font-size="11" fill="#5B6878">${b >= 10000 ? (b / 10000).toLocaleString("ko-KR") + "억" : ko(b / 1000) + "천만"}</text>`).join("");
    const cur = budget();
    g += `<line x1="${X(cur)}" x2="${X(cur)}" y1="${m.t}" y2="${H - m.b}" stroke="#253344" stroke-dasharray="3 4"/><text x="${X(cur) + 4}" y="${m.t + 10}" font-size="11" fill="#253344">현재 예산</text>`;
    const labels = [];
    for (const sr of SERIES) {
      const pts = bs.map((b) => [X(b), Y(val(b, sr.i))]);
      g += `<polyline points="${pts.map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ")}" fill="none" stroke="${sr.color}" stroke-width="${sr.w}" stroke-linejoin="round" stroke-linecap="round"/>`;
      g += pts.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="${sr.color}" stroke="#fff" stroke-width="2"/>`).join("");
      labels.push({ y: pts[pts.length - 1][1], sr });
    }
    labels.sort((a, b) => a.y - b.y);                      // 선 끝 이름이 겹치지 않게 최소 간격 14px
    for (let k = 1; k < labels.length; k++) if (labels[k].y - labels[k - 1].y < 14) labels[k].y = labels[k - 1].y + 14;
    g += labels.map(({ y, sr }) => `<text x="${W - m.r + 8}" y="${(y + 4).toFixed(1)}" font-size="11" fill="#253344">${narrow ? sr.name.replace(/ .*/, "") : sr.name}</text>`).join("");
    g += `<rect id="curveHit" x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}" fill="transparent"/><line id="curveCross" y1="${m.t}" y2="${H - m.b}" stroke="#8A97A6" visibility="hidden"/>`;
    svg.innerHTML = g;
    const tip = $("curveTip");
    const hit = $("curveHit"), cross = $("curveCross");
    const show = (ev) => {
      const r = svg.getBoundingClientRect(), x = ev.clientX - r.left;
      const k = bs.reduce((best, b, idx) => (Math.abs(X(b) - x) < Math.abs(X(bs[best]) - x) ? idx : best), 0), b = bs[k];
      cross.setAttribute("x1", X(b)); cross.setAttribute("x2", X(b)); cross.setAttribute("visibility", "visible");
      const prev = k > 0 ? bs[k - 1] : null;
      tip.innerHTML = `<div>예산 <b>${ko(b)}만원</b> (${Math.floor(b / s.cost)}곳)</div>` + SERIES.map((sr) => {
        const v = val(b, sr.i), d = prev ? v - val(prev, sr.i) : null;
        return `<div><span style="display:inline-block;width:10px;height:3px;background:${sr.color};margin-right:6px;vertical-align:middle"></span>${sr.name} <b>${ko(v)}명</b>${d !== null ? ` <span style="color:#5B6878">(직전 +${ko(d)})</span>` : ""}</div>`;
      }).join("");
      tip.hidden = false;
      const tx = Math.min(X(b) + 12, W - tip.offsetWidth - 4);
      tip.style.left = Math.max(0, tx) + "px"; tip.style.top = "8px";
    };
    hit.addEventListener("pointermove", show); hit.addEventListener("pointerdown", show);
    hit.addEventListener("pointerleave", () => { tip.hidden = true; cross.setAttribute("visibility", "hidden"); });

    $("curveSub").textContent = `${s.label} · 새로 이용권(직선 ${s.radius}m)에 들어온 ${s.target_label}`;
    $("curveLegend").innerHTML = SERIES.map((sr) => `<span><i style="background:${sr.color}"></i>${sr.name}</span>`).join("");
    // 한계 효과: 1천만원당 늘어나는 인구 (RE:ZIP)
    const per = bs.slice(1).map((b, k) => (val(b, 2) - val(bs[k], 2)) / ((b - bs[k]) / 1000));
    const first = per[0], last = per[per.length - 1];
    const half = per.findIndex((v) => v < first / 2);
    $("curveNote").textContent = `RE:ZIP 기준 예산 1천만원당 늘어나는 인구: 처음 구간 약 ${ko(first)}명 → 마지막 구간 약 ${ko(last)}명.`
      + (half >= 0 ? ` ${ko(bs[half + 1])}만원부터 처음 효과의 절반 아래로 떨어집니다(효과 체감).` : "")
      + (() => {
        const geq = bs.every((b) => val(b, 2) >= Math.max(val(b, 0), val(b, 1)));
        const eq = bs.filter((b) => val(b, 2) === Math.max(val(b, 0), val(b, 1))).map((b) => ko(b) + "만원");
        return geq ? ` 모든 예산에서 RE:ZIP이 두 비교 방식과 같거나 높습니다${eq.length ? ` (같은 예산: ${eq.join(", ")})` : ""}.` : "";
      })();
  }
  new ResizeObserver(() => { if (state.role === "admin") renderCurve(); }).observe($("curveFig") || document.body);


  // ---------------- 목표 달성형: 이용권 밖 주민의 X%를 넣는 최소 정비 곳수 ----------------
  function renderGoals() {
    const box = $("goalRows"); if (!box || !N.goals) return;
    const t = state.type, s = T[t], G = N.goals[t], b = budget();
    $("goalSub").textContent = `${s.label} · 지금 이용권(직선 ${s.radius}m) 밖 ${s.target_label} ${ko(G.total_out)}명 중`;
    box.innerHTML = G.goals.map((g) => g.feasible
      ? `<tr class="${g.cost <= b && (!G.goals.find((h) => h.feasible && h.frac > g.frac && h.cost <= b)) ? "goal-hit" : ""}"><td>${Math.round(g.frac * 100)}% 이상</td><td class="num">${g.sites}곳</td><td class="num">${ko(g.cost)}만원</td><td class="num">${ko(g.newly)}명</td></tr>`
      : `<tr><td>${Math.round(g.frac * 100)}% 이상</td><td class="num" colspan="3">후보구역만으로는 불가능</td></tr>`).join("");
    const reach = G.goals.filter((g) => g.feasible && g.cost <= b).pop();
    $("goalNote").textContent = `후보구역을 모두 정비해도 최대 ${Math.round(G.max_frac * 100)}%(${ko(G.max_reachable)}명)까지만 닿습니다. `
      + (reach ? `현재 예산 ${ko(b)}만원으로는 ${Math.round(reach.frac * 100)}% 목표까지 달성할 수 있습니다(노란 줄).` : `현재 예산으로는 ${Math.round(G.goals[0].frac * 100)}% 목표도 어렵습니다.`)
      + ` 이 표는 '새로 이용권에 들어오는 인구'를 기준으로 최소 곳수를 계산한 부분 커버링 모형입니다.`;
  }

  function renderOwner() {
    const r = dongRow(state.ownerDong);
    const [, , c] = N.runs[state.type][DEFAULT_BUDGET[state.type]] ? [0, 0, N.runs[state.type][DEFAULT_BUDGET[state.type]][2]] : runs();
    const n = c.picks.filter((p) => p.dong === r.dong).length;
    const s = T[state.type];
    const rank = [...N.dongTable].sort((x, y) => y[state.type + "_out_pop"] - x[state.type + "_out_pop"]).findIndex((x) => x.dong === r.dong) + 1;
    $("ownerPanel").innerHTML = `
      <h2>${esc(r.dong)}의 ${s.label} 정비 필요성</h2>
      <p class="big">${esc(r.dong)}에는 직선 ${s.radius}m 안에 ${s.label}이(가) 없는 ${s.target_label}이 <b>${ko(r[state.type + "_out_pop"])}명</b> 있습니다. 남구 13개 동 중 <b>${rank}번째</b>로 많습니다.</p>
      ${n ? `<span class="tag ok">구청 추천 정비 위치 ${n}곳 포함 (예산 ${ko(DEFAULT_BUDGET[state.type])}만원 기준)</span>
             <p class="hint">지도에 점선 원으로 표시된 구역 근처에 빈집이 있다면 정비 효과가 큰 자리입니다.</p>`
          : `<span class="tag">이번 예산의 추천 위치에는 없음</span><p class="hint">예산이 늘거나 다른 시설 유형이면 달라질 수 있습니다.</p>`}
      <div class="kpis" style="margin-top:14px">
        <div class="kpi"><div class="k">동 빈집</div><div class="v">${r.vacant}호</div></div>
        <div class="kpi"><div class="k">동 인구</div><div class="v">${ko(r.pop)}명</div></div>
        <div class="kpi"><div class="k">65세 이상(추정)</div><div class="v">${ko(r.pop65)}명</div></div>
        <div class="kpi"><div class="k">기존 ${s.label}</div><div class="v">${r[state.type + "_n"]}곳</div></div>
      </div>
      <h2 style="margin-top:18px">소유자 지원 제도 (대구광역시 조례 원문 기준)</h2>
      <ul class="info">
        <li>빈집 철거 후 <b>1년 이상</b> 공용주차장·쉼터·운동시설·공용텃밭·녹지공간 등 공공용지로 제공하기로 동의하면 정비비용 일부 보조 (제31조제1항제7호)</li>
        <li>수리·리모델링 후 주변 시세의 반값으로 <b>3년 이상</b> 주거·창작공간·공동이용시설 등으로 임대하기로 동의하면 개량비용 일부 보조 (제31조제1항제8호)</li>
        <li>지원 금액·기준은 시장이 따로 정합니다 (제31조제5항). 남구청 빈집 담당 부서에 확인하세요.</li>
      </ul>`;
  }

  function renderResident() {
    if (!state.home) {
      $("residentPanel").innerHTML = `<h2>우리 집 주변 시설</h2><p class="big">지도에서 우리 집과 가까운 곳을 눌러 주세요.</p><p class="hint">남구 실제 주차장 ${N.supply.parking.length}곳, 도시공원 ${N.supply.shelter.length}곳 위치로 계산합니다.</p>`;
      return;
    }
    const near = N.cells.reduce((b, c) => (distM(c.lonlat, state.home) < distM(b.lonlat, state.home) ? c : b));
    const items = Object.entries(T).map(([t, s]) => {
      const ex = N.supply[t].map((f) => ({ f, d: distM(f.lonlat, state.home) })).sort((x, y) => x.d - y.d)[0];
      const plan = N.runs[t][DEFAULT_BUDGET[t]][2].picks.map((p) => ({ p, d: distM(p.lonlat, state.home) })).sort((x, y) => x.d - y.d)[0];
      const m10 = (d) => ko(Math.round(d / 10) * 10) + "m";
      const now = ex.d <= s.radius ? `지금도 직선 ${s.radius}m 이내에 있습니다: ${esc(ex.f.name)} (약 ${m10(ex.d)})` : `가장 가까운 곳: ${esc(ex.f.name)} (약 ${m10(ex.d)}, 직선 ${s.radius}m 밖)`;
      const after = plan && plan.d <= s.radius && ex.d > s.radius ? `<br><span class="after">정비 후: ${esc(plan.p.dong)}에 새로 생기면 약 ${m10(plan.d)}</span>` : "";
      return `<div class="item"><span class="sw" style="background:${COLOR[t]}"></span> <b>${s.label}</b><br><span class="hint" style="font-size:13px">${now}</span>${after}</div>`;
    }).join("");
    $("residentPanel").innerHTML = `<h2>우리 집 주변 시설 · ${esc(near.dong)}</h2>${items}
      <p class="hint" style="margin-top:10px">정비 후 시설은 구청 추천 조합(주차장 ${ko(DEFAULT_BUDGET.parking)}만원, 쉼터 ${ko(DEFAULT_BUDGET.shelter)}만원 예산 기준)으로 계산한 예시입니다. 거리는 직선 거리입니다.</p>`;
  }

  // ---------------- 지도 ----------------
  function draw() {
    if (!state.role) return;
    const t = state.type, s = T[t];
    const z = Math.max(1, Math.min(2, 600 / Math.max(1, $("map").clientWidth || 600))); // 좁은 화면에서 글자·표시를 키운다
    let fill = () => "#EEF3F8", label = "";
    if (state.role === "admin" && state.metric !== "out") {
      const key = state.metric === "vacant" ? "vacant" : "pop";
      const max = Math.max(...N.dongTable.map((r) => r[key]));
      fill = (name) => `rgba(49,87,125,${(0.08 + 0.6 * dongRow(name)[key] / max).toFixed(2)})`;
      label = METRICS[state.metric];
    }
    let cellsSvg = "";
    if (!(state.role === "admin" && state.metric !== "out")) {
      const tgt = s.target, max = Math.max(...N.cells.map((c) => c.g[t] * c[tgt])) || 1;
      const half = N.cell_m * scale / 2;
      const after = state.role === "admin" && state.phase === "after";
      const cov = after ? coveredBy(runs()[state.view].picks, s.radius) : null;
      cellsSvg = N.cells.map((c, i) => {
        const [x, y] = P(c.lonlat);
        if (c.pop < 3) return `<rect x="${(x - half).toFixed(1)}" y="${(y - half).toFixed(1)}" width="${(2 * half).toFixed(1)}" height="${(2 * half).toFixed(1)}" fill="#DCE8DA"/>`; // 1ha당 3명 미만: 산지 등
        if (cov && cov[i]) return isOut(c, t)   // 정비 후: 이용권 밖이던 곳이 새로 들어옴
          ? `<rect x="${(x - half).toFixed(1)}" y="${(y - half).toFixed(1)}" width="${(2 * half).toFixed(1)}" height="${(2 * half).toFixed(1)}" fill="#2F6DB5" fill-opacity="${(0.25 + 0.5 * Math.min(1, c[tgt] / 150)).toFixed(2)}"/>` : "";
        const v = c.g[t] * c[tgt] / max; if (v < 0.02) return "";
        return `<rect x="${(x - half).toFixed(1)}" y="${(y - half).toFixed(1)}" width="${(2 * half).toFixed(1)}" height="${(2 * half).toFixed(1)}" fill="#D9822B" fill-opacity="${(0.12 + 0.7 * Math.sqrt(v)).toFixed(2)}"/>`;
      }).join("");
      label = `${s.label} 부족 수요`;
    }
    const half2 = N.cell_m * scale / 2;
    const cand = state.role === "admin" ? N.cells.filter((c) => c.cand).map((c) => { const [x, y] = P(c.lonlat);
      return `<rect x="${(x - half2).toFixed(1)}" y="${(y - half2).toFixed(1)}" width="${(2 * half2).toFixed(1)}" height="${(2 * half2).toFixed(1)}" fill="none" stroke="#253344" stroke-opacity=".35" stroke-width="${0.8 * z}"/>`; }).join("") : "";
    const dongs = N.dongs.map((d) => `<path d="${path(d.geometry)}" fill="${fill(d.name)}" stroke="#fff" stroke-width="2"/>`).join("");
    const outline = N.dongs.map((d) => `<path d="${path(d.geometry)}" fill="none" stroke="#31577D" stroke-opacity=".55" stroke-width="1"/>`).join("");
    const names = N.dongs.map((d) => { const [x, y] = P(centroid(d.geometry)); return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" font-size="${(11 * z).toFixed(1)}" fill="#253344" stroke="#fff" stroke-width="${(3 * z).toFixed(1)}" paint-order="stroke">${esc(d.name)}</text>`; }).join("");
    const sup = N.supply[t].map((f) => { const [x, y] = P(f.lonlat); return t === "parking"
      ? `<rect x="${x - 4 * z}" y="${y - 4 * z}" width="${8 * z}" height="${8 * z}" fill="#fff" stroke="${COLOR[t]}" stroke-width="${2.5 * z}"><title>${esc(f.name)}</title></rect>`
      : `<circle cx="${x}" cy="${y}" r="${4.5 * z}" fill="#fff" stroke="${COLOR[t]}" stroke-width="${2.5 * z}"><title>${esc(f.name)}</title></circle>`; }).join("");
    let picks = [];
    if (state.role === "admin") picks = state.phase === "before" ? [] : runs()[state.view].picks;
    else picks = N.runs[t][DEFAULT_BUDGET[t]][2].picks;
    const rad = s.radius * scale;
    const pk = picks.map((p) => { const [x, y] = P(p.lonlat);
      const mine = state.role === "owner" && p.dong === state.ownerDong;
      return `<circle cx="${x}" cy="${y}" r="${rad.toFixed(1)}" fill="${COLOR[t]}" fill-opacity=".12" stroke="${COLOR[t]}" stroke-width="${mine ? 3 : 2}" ${state.role === "owner" ? 'stroke-dasharray="6 5"' : ""}/>
        <circle cx="${x}" cy="${y}" r="${6 * z}" fill="${COLOR[t]}" stroke="#fff" stroke-width="${2 * z}"/>`; }).join("");
    const sel = state.role === "owner" ? (() => { const d = N.dongs.find((x) => x.name === state.ownerDong); return `<path d="${path(d.geometry)}" fill="none" stroke="#253344" stroke-width="3"/>`; })() : "";
    let home = "";
    if (state.role === "resident" && state.home) {
      const [x, y] = P(state.home);
      const k = z;
      home = `<circle cx="${x}" cy="${y}" r="${(500 * scale).toFixed(1)}" fill="none" stroke="#253344" stroke-dasharray="4 5"/><path d="M${x},${y - 11 * k} L${x + 10 * k},${y} L${x + 7 * k},${y} L${x + 7 * k},${y + 9 * k} L${x - 7 * k},${y + 9 * k} L${x - 7 * k},${y} L${x - 10 * k},${y} Z" fill="#E0453A" stroke="#fff" stroke-width="${2 * k}"/>`;
    }
    $("map").innerHTML = dongs + cellsSvg + cand + outline + pk + sup + sel + home + names;
    const viewName = state.role === "admin" ? runs()[state.view].method : "구청 추천 조합";
    const phaseName = state.role === "admin" && state.metric === "out" ? (state.phase === "before" ? " · 정비 전" : " · 정비 후") : "";
    $("mapTitle").textContent = `대구 남구 · ${viewName}${phaseName} · 색: ${label}`;
    $("legend").innerHTML = `
      <span><span class="sw" style="background:#D9822B;opacity:.7"></span>${s.label}이(가) 멀어 불편한 ${s.target_label}${state.role === "admin" && state.phase === "after" ? " (정비 후에도 남는 곳)" : ""}</span>
      ${state.role === "admin" && state.phase === "after" && state.metric === "out" ? `<span><span class="sw" style="background:#2F6DB5;opacity:.6"></span>정비 후 새로 이용권(직선 ${s.radius}m)에 들어온 곳</span>` : ""}
      <span><span class="sw" style="background:#DCE8DA"></span>인구 희박 (1ha당 3명 미만, 앞산 일대)</span>
      <span><span class="sw" style="background:#fff;border:2px solid ${COLOR[t]};${t === "shelter" ? "border-radius:50%" : ""}"></span>기존 ${s.label}</span>
      <span><span class="sw" style="background:${COLOR[t]};border-radius:50%"></span>우선 조사 후보구역 (원: 직선 ${s.radius}m)</span>
      ${state.role === "admin" ? '<span><span class="sw" style="border:1px solid rgba(37,51,68,.5)"></span>후보 격자 (단독주택 비율로 추정한 빈집 0.3호 이상 · 검증 안 된 가정)</span>' : ""}`;
  }

  const sheetObs = new ResizeObserver(() => {
    const c = $("controls");
    const fixed = getComputedStyle(c).position === "fixed";
    document.documentElement.style.setProperty("--sheet-h", fixed ? c.offsetHeight + "px" : "0px");
  });
  sheetObs.observe($("controls"));
  let lastW = 0;
  const mapObs = new ResizeObserver(() => { const w = $("map").clientWidth; if (Math.abs(w - lastW) > 20) { lastW = w; draw(); } });
  mapObs.observe($("map"));

  // ---------------- Claude (판단은 엔진, 설명은 AI) ----------------
  const ORDINANCE = [
    "대구광역시 빈집 및 소규모주택 정비 조례(2026.10.30 시행) 제31조제1항제7호: 빈집 철거 후 1년 이상 공공용지(공용주차장·쉼터·운동시설·공용텃밭·녹지공간 등)로 제공하기로 소유자가 동의서를 제출한 빈집 정비비용을 예산의 범위에서 보조할 수 있다.",
    "같은 조 제1항제8호: 빈집을 수리 또는 리모델링하여 주변지역 시세의 반값에 최초 임대계약일부터 3년 이상 주거공간·공동이용시설 등으로 임대하도록 소유자가 동의한 빈집의 개량비용을 보조할 수 있다.",
    "같은 조 제5항: 지원기준·지원방법·지원절차 등은 시장이 따로 정한다.",
    "같은 조 제4항: 정비된 빈집의 소유자가 동의한 내용을 이행하지 않으면 지원금의 전부 또는 일부를 환수하여야 한다.",
  ];
  function payload() {
    const [a, b, c] = runs(), s = T[state.type];
    const byDong = {};
    for (const p of c.picks) { byDong[p.dong] = byDong[p.dong] || { 정비위치수: 0, 위치주변추정빈집: 0 }; byDong[p.dong].정비위치수++; byDong[p.dong].위치주변추정빈집 = +(byDong[p.dong].위치주변추정빈집 + p.vac).toFixed(1); }
    const key = state.type + "_out_pop";
    return {
      지역: "대구광역시 남구", 시설유형: s.label, 이용반경_직선_m: s.radius, 수요: s.target_label, 정비1곳_가정비용_만원: s.cost, 예산_만원: budget(),
      방식비교: [a, b, c].map((r) => ({ 방식: r.method, 정비위치수: r.picks.length, 비용_만원: r.cost, 실제편익: r.actual, 계산상점수: r.naive, 새로이용권에들어온인구: r.newly })),
      RE_ZIP_추천_동별: byDong,
      RE_ZIP_개선율_빈집많은동부터대비_퍼센트: a.actual > 0 ? Math.round((c.actual / a.actual - 1) * 100) : 0,
      RE_ZIP_추가인구_빈집많은동부터대비: c.newly - a.newly,
      동별현황: N.dongTable.map((r) => ({ 동: r.dong, 빈집: r.vacant, 인구: r.pop, 고령인구_추정: r.pop65, 이용권밖수요인구: r[key], 기존시설수: r[state.type + "_n"] })),
      한계: ["거리는 직선 거리", "정비비는 가정값", "구역별 빈집 수는 동 빈집 수를 단독주택 분포로 나눈 추정치", "65세 이상 인구는 부양비로 계산한 추정치"],
      조례근거: ORDINANCE,
    };
  }
  // AI 호출은 ai-client.js (claude.ai: Claude / 배포 서버: Gemini). 숫자 검증도 그쪽에서.
  let aiBusy = false;
  async function ask(kind) {
    const AI = window.RezipAI;
    if (!AI || aiBusy) return;
    aiBusy = true; $("aiReview").disabled = $("aiLetter").disabled = true; $("aiCopy").hidden = true;
    const data = payload(), out = $("aiOut");
    out.hidden = false; out.textContent = ""; $("aiStatus").textContent = "AI가 작성하는 중입니다…";
    try {
      const res = await AI.ask("plan." + kind, data, ({ text }) => { out.textContent = text; });
      const bad = AI.unsupported(res.text, data);
      if (bad.length) {
        out.textContent = ""; out.hidden = true;
        $("aiStatus").innerHTML = `<span class="ai-bad">근거 없는 숫자(${bad.slice(0, 5).map(esc).join(", ")})가 있어 폐기했습니다.</span> 다시 시도해 주세요.`;
      } else {
        out.textContent = res.text;
        $("aiStatus").innerHTML = `<span class="ai-ok">숫자 검증 통과</span> · 작성: ${esc(res.by)} · 모든 숫자가 엔진 결과와 일치합니다${res.truncated ? " (길이 제한으로 일부 잘림)" : ""}.`;
        $("aiCopy").hidden = false;
      }
    } catch (e) {
      out.hidden = !out.textContent;
      $("aiStatus").textContent = (e && e.code === "rate_limited") ? "요청이 많습니다. 잠시 후 다시 시도해 주세요." : (e && e.message) || "AI 응답을 받지 못했습니다.";
      if (e && e.code === "not_granted") { $("aiBox").hidden = true; $("aiOff").hidden = false; }
    } finally {
      aiBusy = false; $("aiReview").disabled = $("aiLetter").disabled = false;
    }
  }
  if ($("aiReview")) {
    $("aiReview").addEventListener("click", () => ask("review"));
    $("aiLetter").addEventListener("click", () => ask("letter"));
    $("aiCopy").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText($("aiOut").textContent); $("aiCopy").textContent = "복사됨"; setTimeout(() => ($("aiCopy").textContent = "복사"), 1500); }
      catch (e) { $("aiCopy").textContent = "복사 안 됨"; }
    });
    if (window.RezipAI) window.RezipAI.ready.then((mode) => { if (mode) { $("aiBox").hidden = false; $("aiOff").hidden = true; } });
  }

  $("sources").innerHTML = "출처: " + N.sources.map(esc).join(" · ");
  const initial = window.FIXED_ROLE || location.hash.slice(1);
  if (ROLES[initial]) setRole(initial);
}
