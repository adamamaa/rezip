(function () {
  "use strict";
  const D = window.REZIP_DATA;
  const S = window.RezipSolver;
  const L = D.labels;
  const COLOR = { parking: "#4A7BB7", shelter: "#D9822B", garden: "#3E9B5F", workshop: "#8E5BB5" };
  const SUPPORT_CAP = 3000;

  const state = { budget: 10000, weights: { parking: 1, shelter: 1, garden: 1, workshop: 1 },
                  consentOnly: false, layer: "shelter", view: "rezip", results: [] };

  const $ = (id) => document.getElementById(id);
  const fmt = (v) => (Number.isInteger(Math.round(v * 10) / 10) ? Math.round(v).toLocaleString("ko-KR")
                                                                  : (Math.round(v * 10) / 10).toLocaleString("ko-KR"));
  const pct = (a, b) => (b > 0 ? fmt(((a / b) - 1) * 100) : "0");
  const label = (id) => D.candidates.find((c) => c.id === id).label;

  // ---- 입력 UI ----
  $("weights").innerHTML = S.TYPES.map((t) => `
    <div class="row"><span><span class="sw" style="background:${COLOR[t]}"></span> ${L[t]}</span><span class="val" id="w_${t}">1.0</span></div>
    <input type="range" min="0" max="2" step="0.1" value="1" data-t="${t}">`).join("");
  $("layer").innerHTML = S.TYPES.map((t) => `<button data-v="${t}" class="${t === state.layer ? "on" : ""}">${L[t]}</button>`).join("");

  $("budget").addEventListener("input", (e) => { state.budget = +e.target.value; run(); });
  $("weights").addEventListener("input", (e) => {
    const t = e.target.dataset.t; if (!t) return;
    state.weights[t] = +e.target.value; $("w_" + t).textContent = (+e.target.value).toFixed(1); run();
  });
  $("mode").addEventListener("click", (e) => {
    const v = e.target.dataset.v; if (!v) return;
    state.consentOnly = v === "select";
    [...$("mode").children].forEach((b) => b.classList.toggle("on", b === e.target)); run();
  });
  $("layer").addEventListener("click", (e) => {
    const v = e.target.dataset.v; if (!v) return;
    state.layer = v; [...$("layer").children].forEach((b) => b.classList.toggle("on", b === e.target)); draw();
  });

  // ---- 계산 ----
  function run() {
    $("budgetV").textContent = state.budget.toLocaleString("ko-KR") + "만원";
    const consentN = D.candidates.filter((c) => c.consent).length;
    $("modeHint").textContent = state.consentOnly
      ? `소유자 동의를 받은 빈집 ${consentN}곳 중에서 조합을 고릅니다.`
      : `전체 빈집 ${D.candidates.length}곳을 대상으로 계산합니다. 결과는 소유자 접촉 우선순위로 씁니다.`;
    state.results = S.compare(D, { budget: state.budget, weights: state.weights, consentOnly: state.consentOnly });
    renderTable(); draw(); renderSide();
  }

  function pills(picks) {
    if (!picks.length) return '<span class="hint">선택 없음</span>';
    return picks.map((o) => `<span class="pill" style="background:${COLOR[o.type]}">${o.candidate} ${L[o.type]}</span>`).join("");
  }

  function renderTable() {
    $("rows").innerHTML = state.results.map((r) => `
      <tr data-k="${r.key}" class="${r.key === "rezip" ? "best" : ""} ${r.key === state.view ? "sel" : ""}">
        <td>${r.method}</td><td>${pills(r.picks)}</td>
        <td class="num">${r.cost.toLocaleString("ko-KR")}</td>
        <td class="num">${fmt(r.naive)}</td>
        <td class="num"><b>${fmt(r.actual)}</b></td>
      </tr>`).join("");
    [...$("rows").children].forEach((tr) => tr.addEventListener("click", () => { state.view = tr.dataset.k; renderTable(); draw(); renderSide(); }));
  }

  // ---- 지도 ----
  function draw() {
    const cv = $("map"), ctx = cv.getContext("2d");
    const N = D.grid, px = cv.width / N;
    const vals = D.values[state.layer];
    const vmax = Math.max(...vals) || 1;
    ctx.clearRect(0, 0, cv.width, cv.height);
    D.cells.forEach((c, i) => {
      const a = Math.pow(vals[i] / vmax, 0.7);
      ctx.fillStyle = `rgba(49,87,125,${0.05 + 0.75 * a})`;
      ctx.fillRect(c.x * px, c.y * px, px - 1, px - 1);
    });
    const r = state.results.find((x) => x.key === state.view);
    const center = (x) => x * px + px / 2;
    // 도보권
    if (r) for (const o of r.picks) {
      const c = D.candidates.find((c) => c.id === o.candidate);
      const rad = D.radius_m[o.type] / D.cell_m * px;
      ctx.beginPath(); ctx.arc(center(c.x), center(c.y), rad, 0, Math.PI * 2);
      ctx.fillStyle = COLOR[o.type] + "22"; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = COLOR[o.type]; ctx.stroke();
    }
    // 기존 시설
    for (const f of D.existing) {
      const s = px * 0.55;
      ctx.fillStyle = "#fff"; ctx.strokeStyle = COLOR[f.type]; ctx.lineWidth = 4;
      ctx.fillRect(center(f.x) - s / 2, center(f.y) - s / 2, s, s);
      ctx.strokeRect(center(f.x) - s / 2, center(f.y) - s / 2, s, s);
    }
    // 빈집 후보
    const picked = new Map((r ? r.picks : []).map((o) => [o.candidate, o]));
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = `bold ${px * 0.42}px sans-serif`;
    for (const c of D.candidates) {
      const o = picked.get(c.id);
      const disabled = state.consentOnly && !c.consent;
      ctx.beginPath(); ctx.arc(center(c.x), center(c.y), px * 0.38, 0, Math.PI * 2);
      ctx.fillStyle = o ? COLOR[o.type] : disabled ? "#C9CED6" : "#fff"; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = disabled ? "#9AA3AE" : "#253344"; ctx.stroke();
      ctx.fillStyle = o ? "#fff" : "#253344"; ctx.fillText(c.id, center(c.x), center(c.y) + 1);
    }
    $("mapTitle").textContent = `지도 · ${r ? r.method : ""} · 색: ${L[state.layer]} 부족 수요`;
    $("legend").innerHTML = `
      <span><span class="sw" style="background:#fff;border:2px solid #253344;border-radius:50%"></span>빈집 후보</span>
      <span><span class="sw" style="background:#C9CED6;border-radius:50%"></span>동의 미확보</span>
      <span><span class="sw" style="background:#fff;border:2px solid #999"></span>기존 시설 (테두리 색 = 유형)</span>
      ${S.TYPES.map((t) => `<span><span class="sw" style="background:${COLOR[t]}"></span>${L[t]}</span>`).join("")}`;
  }

  // ---- 전후 비교와 설명 ----
  function renderSide() {
    const r = state.results.find((x) => x.key === state.view);
    const [a, b, c] = state.results;
    $("kpis").innerHTML = [
      ["실제 편익", fmt(r.actual)],
      ["비용", r.cost.toLocaleString("ko-KR") + "만원"],
      ["잔액", r.remaining.toLocaleString("ko-KR") + "만원"],
      ...S.TYPES.filter((t) => r.newly[t]).map((t) => [`${L[t]} 도보권 신규 인구`, fmt(r.newly[t]) + "명"]),
    ].map(([k, v]) => `<div class="kpi"><div class="k">${k}</div><div class="v">${v}</div></div>`).join("");

    if (!c.picks.length) { $("explain").textContent = "예산 안에서 정비할 수 있는 빈집이 없습니다. 예산을 늘리거나 선정 모드를 해제해 보세요."; return; }
    const lines = [];
    lines.push(`[추천 조합] 예산 ${state.budget.toLocaleString("ko-KR")}만원 기준, ` +
      c.picks.map((o) => `${label(o.candidate)}(${L[o.type]}, ${o.cost.toLocaleString("ko-KR")}만원)`).join(", ") +
      `을(를) 추천합니다. 총 ${c.cost.toLocaleString("ko-KR")}만원, 잔액 ${c.remaining.toLocaleString("ko-KR")}만원입니다.`);
    lines.push(`[편익 비교] 실제 편익(중복 제거) ${fmt(c.actual)}. 단순 합산 방식(${fmt(b.actual)})보다 ${pct(c.actual, b.actual)}%, 비용 낮은 순(${fmt(a.actual)})보다 ${pct(c.actual, a.actual)}% 높습니다.`);
    if (b.naive > b.actual + 0.5)
      lines.push(`[중복 수혜] 단순 합산 방식은 점수표상 ${fmt(b.naive)}점이지만 같은 주민을 여러 번 세고 있어 실제 편익은 ${fmt(b.actual)}에 그칩니다.`);
    const marg = S.marginal(D, c.picks, { budget: state.budget, weights: state.weights, consentOnly: state.consentOnly })
      .sort((x, y) => y.m - x.m);
    lines.push("[선정 근거] 각 빈집을 조합에서 뺄 때 줄어드는 편익: " + marg.map(({ o, m }) => `${label(o.candidate)} ${fmt(m)}`).join(", ") + ".");
    const over = c.picks.filter((o) => o.cost > SUPPORT_CAP).map((o) => label(o.candidate));
    if (over.length) lines.push(`[정책 검토] ${over.join(", ")}은(는) 철거 지원 상한(${SUPPORT_CAP.toLocaleString("ko-KR")}만원)을 넘으므로 초과분 재원 또는 다른 지원 유형을 검토해야 합니다.`);
    lines.push("[근거 자료] 대구시 빈집 철거 터 공공 활용 의무기간 1년 (2026.7.6 개정 조례 시행, 보도 기준) / 철거 지원 개소당 최대 3,000만원 (보도 기준)");
    $("explain").textContent = lines.join("\n");
  }

  run();
})();
