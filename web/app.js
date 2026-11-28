// 방식 설명 (가상 동네): 같은 예산에서 세 방식이 고른 조합을 비교하고, 지도에서 비교 방식 ↔ RE:ZIP을 밀어서 본다.
(function () {
  "use strict";
  const D = window.REZIP_DATA, S = window.RezipSolver, L = D.labels;
  const COLOR = { parking: "#4A7BB7", shelter: "#D9822B", garden: "#3E9B5F", workshop: "#8E5BB5" };
  const SUPPORT_CAP = 3000;
  const state = { budget: 10000, weights: { parking: 1, shelter: 1, garden: 1, workshop: 1 }, consentOnly: false, layer: "shelter", cmp: "naive", swipe: 0.5, results: [] };
  const $ = (id) => document.getElementById(id);
  const ko = (v) => Math.round(v).toLocaleString("ko-KR");
  const cand = (id) => D.candidates.find((c) => c.id === id);
  const params = (extra) => ({ budget: state.budget, weights: state.weights, consentOnly: state.consentOnly, ...extra });
  const res = (k) => state.results.find((x) => x.key === k);
  const pills = (picks) => picks.length ? picks.map((o) => `<span class="pick" style="background:${COLOR[o.type]}">${o.candidate} ${L[o.type]}</span>`).join("") : '<span class="hint">선택 없음</span>';

  // ── 입력 ──
  $("weights").innerHTML = S.TYPES.map((t) => `<div class="row"><span><i class="sw" style="background:${COLOR[t]}"></i> ${L[t]}</span><b id="w_${t}">1.0</b></div>
    <input type="range" min="0" max="2" step="0.1" value="1" data-t="${t}" aria-label="${L[t]} 가중치">`).join("");
  $("weights").addEventListener("input", (e) => { const t = e.target.dataset.t; if (!t) return; state.weights[t] = +e.target.value; $("w_" + t).textContent = (+e.target.value).toFixed(1); run(); });
  $("budget").addEventListener("input", (e) => { state.budget = +e.target.value; run(); });
  $("mode").addEventListener("click", (e) => { const v = e.target.dataset.v; if (!v) return; state.consentOnly = v === "select"; [...$("mode").children].forEach((b) => b.classList.toggle("on", b === e.target)); run(); });
  $("layer").innerHTML = S.TYPES.map((t) => `<option value="${t}" ${t === state.layer ? "selected" : ""}>색: ${L[t]} 부족</option>`).join("");
  $("layer").addEventListener("change", (e) => { state.layer = e.target.value; draw(); });
  $("methods").addEventListener("click", (e) => { const b = e.target.closest("[data-k]"); if (b && b.dataset.k !== "rezip") { state.cmp = b.dataset.k; render(); } });

  function run() { $("budgetV").textContent = ko(state.budget); state.results = S.compare(D, params()); render(); }
  function render() { renderMethods(); renderHero(); renderWhy(); draw(); }

  function renderMethods() {
    const max = Math.max(1, ...state.results.map((r) => r.actual));
    $("methods").innerHTML = ["rezip", "naive", "cheap"].map((k) => { const r = res(k), on = k === "rezip" || k === state.cmp;
      return `<button type="button" class="ocard${on ? " on" : ""}" data-k="${k}" ${k === "rezip" ? 'aria-disabled="true"' : `role="radio" aria-checked="${k === state.cmp}"`}>
        <span class="oh"><span class="on2">${r.method}${k === "rezip" ? ' <span class="pill">추천</span>' : ""}</span><span class="ov">${ko(r.actual)}<small>점</small></span></span>
        <span class="obar"><i style="width:${(r.actual / max * 100).toFixed(1)}%;background:${k === "rezip" ? "var(--new)" : "#8FA3B8"}"></i></span>
        <span class="od">${pills(r.picks)}</span>
        <span class="od">${ko(r.cost)}만원${k !== "rezip" && r.naive > r.actual + 0.5 ? ` · 점수표 합계 ${ko(r.naive)}점 (같은 주민 중복)` : ""}${k !== "rezip" ? " · 지도 왼쪽에 표시" : " · 지도 오른쪽"}</span></button>`; }).join("");
  }

  function renderHero() {
    const c = res("rezip"), b = res(state.cmp);
    const diff = c.actual - b.actual, p = b.actual > 0 ? Math.round((c.actual / b.actual - 1) * 100) : 0;
    $("hero").innerHTML = `<div><div class="eyebrow">가상 동네 · 예산 ${ko(state.budget)}만원 · 실제 혜택 점수 (같은 주민은 한 번만)</div>
      <div class="bignum">${ko(c.actual)}<small>점</small></div>
      <p class="hero-line">RE:ZIP이 고른 조합의 실제 혜택입니다. <b>${esc(b.method)}</b>(${ko(b.actual)}점)보다 <b>${ko(diff)}점(${p}%)</b> 큽니다.${b.naive > b.actual + 0.5 ? ` ${esc(b.method)}은 점수표로는 ${ko(b.naive)}점이지만 같은 주민을 여러 번 센 값입니다.` : ""}</p></div>
      <div class="hero-kpis"><div class="kpi"><div class="k">RE:ZIP 비용</div><div class="v">${ko(c.cost)}<small>만원</small></div></div><div class="kpi"><div class="k">잔액</div><div class="v">${ko(c.remaining)}<small>만원</small></div></div></div>`;
    $("viewTitle").textContent = `왼쪽: ${b.method} · 오른쪽: RE:ZIP · 막대를 끌어 비교`;
    $("tagL").textContent = b.method;
  }
  const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

  function renderWhy() {
    const c = res("rezip");
    if (!c.picks.length) { $("why").innerHTML = "<li>예산 안에서 정비할 수 있는 빈집이 없습니다. 예산을 늘리거나 '전체 12곳'으로 바꿔 보세요.</li>"; return; }
    const marg = S.marginal(D, c.picks, params()).sort((x, y) => y.m - x.m);
    const over = c.picks.filter((o) => o.cost > SUPPORT_CAP).map((o) => cand(o.candidate).label);
    const items = [
      `조합: ${c.picks.map((o) => `${cand(o.candidate).label} ${L[o.type]}`).join(", ")} (${ko(c.cost)}만원)`,
      `각 빈집을 빼면 줄어드는 혜택: ${marg.map(({ o, m }) => `${o.candidate} ${ko(m)}점`).join(", ")}. 빼면 모두 혜택이 줄어드는, 조합에 기여하는 자리입니다.`,
      ...(over.length ? [`${over.join(", ")}은(는) 철거 지원 상한(보도 기준 ${ko(SUPPORT_CAP)}만원)을 넘어 별도 재원이 필요합니다.`] : []),
      "실제 조례: 공공용지 제공 기간은 대구시 조례 1년 이상, 남구 조례 3년 이상이며, 지원 금액은 시장·구청장이 정합니다.",
    ];
    $("why").innerHTML = items.map((x) => `<li>${esc(x)}</li>`).join("");
  }

  // ── 지도: 왼쪽 비교 방식, 오른쪽 RE:ZIP ──
  const W = 1040, off = { a: document.createElement("canvas"), b: document.createElement("canvas") };
  off.a.width = off.a.height = off.b.width = off.b.height = W;
  function paint(cv, picks) {
    const ctx = cv.getContext("2d"), N = D.grid, px = W / N, center = (x) => x * px + px / 2;
    ctx.clearRect(0, 0, W, W); ctx.fillStyle = "#FBFCFD"; ctx.fillRect(0, 0, W, W);
    const vals = D.values[state.layer], vmax = Math.max(...vals) || 1;
    D.cells.forEach((c, i) => { ctx.fillStyle = `rgba(49,87,125,${0.05 + 0.6 * Math.pow(vals[i] / vmax, 0.7)})`; ctx.fillRect(c.x * px, c.y * px, px - 1, px - 1); });
    for (const o of picks) { const c = cand(o.candidate); ctx.beginPath(); ctx.arc(center(c.x), center(c.y), D.radius_m[o.type] / D.cell_m * px, 0, Math.PI * 2); ctx.fillStyle = COLOR[o.type] + "26"; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = COLOR[o.type]; ctx.stroke(); }
    for (const f of D.existing) { const s = px * 0.55; ctx.fillStyle = "#fff"; ctx.strokeStyle = COLOR[f.type]; ctx.lineWidth = 4; ctx.fillRect(center(f.x) - s / 2, center(f.y) - s / 2, s, s); ctx.strokeRect(center(f.x) - s / 2, center(f.y) - s / 2, s, s); }
    const picked = new Map(picks.map((o) => [o.candidate, o]));
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = `bold ${px * 0.42}px sans-serif`;
    for (const c of D.candidates) {
      const o = picked.get(c.id), off2 = state.consentOnly && !c.consent;
      ctx.beginPath(); ctx.arc(center(c.x), center(c.y), px * 0.4, 0, Math.PI * 2);
      ctx.fillStyle = o ? COLOR[o.type] : off2 ? "#C9CED6" : "#fff"; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = off2 ? "#9AA3AE" : "#253344"; ctx.stroke();
      ctx.fillStyle = o ? "#fff" : "#253344"; ctx.fillText(c.id, center(c.x), center(c.y) + 1);
    }
  }
  function draw() {
    paint(off.a, res(state.cmp).picks); paint(off.b, res("rezip").picks); compose();
    $("legend").innerHTML = `<span><i class="sw" style="background:rgba(49,87,125,.6)"></i>${L[state.layer]}이(가) 부족한 주민이 많을수록 진하게</span>
      <span><i class="sw" style="background:#fff;border:2px solid #253344;border-radius:50%"></i>빈집 (고르면 시설 색)</span>
      ${state.consentOnly ? '<span><i class="sw" style="background:#C9CED6;border-radius:50%"></i>동의 전</span>' : ""}
      <span><i class="sw" style="background:#fff;border:2px solid #999"></i>기존 시설</span>
      ${S.TYPES.map((t) => `<span><i class="sw" style="background:${COLOR[t]}"></i>${L[t]}</span>`).join("")}`;
  }
  function compose() {
    const ctx = $("map").getContext("2d"), x = Math.round(state.swipe * W);
    ctx.clearRect(0, 0, W, W); ctx.drawImage(off.a, 0, 0);
    ctx.save(); ctx.beginPath(); ctx.rect(x, 0, W - x, W); ctx.clip(); ctx.drawImage(off.b, 0, 0); ctx.restore();
    const sw = $("swipe"); sw.style.left = (state.swipe * 100).toFixed(2) + "%"; sw.setAttribute("aria-valuenow", Math.round(state.swipe * 100));
  }
  $("swipe").innerHTML = '<span class="knob" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 5 2 10l5 5M13 5l5 5-5 5"/></svg></span>';
  (function () {
    const sw = $("swipe"); let drag = false;
    const move = (e) => { const r = $("map").getBoundingClientRect(); state.swipe = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); compose(); };
    sw.addEventListener("pointerdown", (e) => { drag = true; sw.setPointerCapture(e.pointerId); move(e); e.preventDefault(); });
    sw.addEventListener("pointermove", (e) => { if (drag) move(e); });
    sw.addEventListener("pointerup", () => (drag = false)); sw.addEventListener("pointercancel", () => (drag = false));
    sw.addEventListener("keydown", (e) => { const d = { ArrowLeft: -0.05, ArrowRight: 0.05 }[e.key]; if (d === undefined) return; e.preventDefault(); state.swipe = Math.max(0, Math.min(1, state.swipe + d)); compose(); });
  })();
  run();
})();
