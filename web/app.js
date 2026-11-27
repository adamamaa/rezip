(function () {
  "use strict";
  const D = window.REZIP_DATA;
  const S = window.RezipSolver;
  const L = D.labels;
  const COLOR = { parking: "#4A7BB7", shelter: "#D9822B", garden: "#3E9B5F", workshop: "#8E5BB5" };
  const SUPPORT_CAP = 3000;
  const DEFAULT_BUDGET = 10000;
  const ROLES = {
    admin: "행정 담당자 · 예산 안에서 빈집 정비 조합 비교",
    owner: "빈집 소유자 · 내 빈집의 활용 가능성과 지원 제도",
    resident: "지역 주민 · 우리 동네에 생길 수 있는 시설",
  };

  const state = { role: null, budget: DEFAULT_BUDGET, weights: { parking: 1, shelter: 1, garden: 1, workshop: 1 },
                  consentOnly: false, layer: "shelter", view: "rezip", results: [],
                  owner: D.candidates[0].id, home: null };

  const $ = (id) => document.getElementById(id);
  const ko = (v) => Math.round(v).toLocaleString("ko-KR");
  const fmt = (v) => (Number.isInteger(Math.round(v * 10) / 10) ? ko(v) : (Math.round(v * 10) / 10).toLocaleString("ko-KR"));
  const pct = (a, b) => (b > 0 ? fmt(((a / b) - 1) * 100) : "0");
  const cand = (id) => D.candidates.find((c) => c.id === id);
  const label = (id) => cand(id).label;
  const distM = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by) * D.cell_m;
  const m10 = (d) => (Math.round(d / 10) * 10).toLocaleString("ko-KR") + "m";  // 10m 단위
  const params = (extra) => ({ budget: state.budget, weights: state.weights, consentOnly: state.consentOnly, ...extra });

  // ---------------- 사용자 유형 ----------------
  function setRole(role) {
    state.role = role;
    document.body.dataset.role = role;
    document.body.classList.remove("choosing");
    $("roleSub").textContent = ROLES[role];
    if (role !== "admin") { state.budget = DEFAULT_BUDGET; state.consentOnly = false; state.view = "rezip"; }
    try { history.replaceState(null, "", "#" + role); } catch (e) { location.hash = role; }
    run();
  }
  document.querySelectorAll("#chooser [data-role]").forEach((b) => b.addEventListener("click", () => setRole(b.dataset.role)));
  $("switchRole").addEventListener("click", () => document.body.classList.add("choosing"));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && state.role && document.body.classList.contains("choosing")) document.body.classList.remove("choosing");
  });
  window.addEventListener("hashchange", () => { const r = location.hash.slice(1); if (ROLES[r] && r !== state.role) setRole(r); });

  // ---------------- 입력 UI ----------------
  $("weights").innerHTML = S.TYPES.map((t) => `
    <div class="row"><span><span class="sw" style="background:${COLOR[t]}"></span> ${L[t]}</span><span class="val" id="w_${t}">1.0</span></div>
    <input type="range" min="0" max="2" step="0.1" value="1" data-t="${t}" aria-label="${L[t]} 가중치">`).join("");
  $("layer").innerHTML = S.TYPES.map((t) => `<button data-v="${t}" class="${t === state.layer ? "on" : ""}">${L[t]}</button>`).join("");
  $("ownerSel").innerHTML = D.candidates.map((c) => `<option value="${c.id}">${c.label}${c.consent ? "" : " (동의 전)"}</option>`).join("");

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
  $("ownerSel").addEventListener("change", (e) => { state.owner = e.target.value; draw(); renderOwner(); });

  // 지도 클릭: 소유자는 빈집 선택, 주민은 집 위치 선택
  $("map").addEventListener("click", (e) => {
    const cv = $("map"), r = cv.getBoundingClientRect();
    const gx = Math.floor((e.clientX - r.left) / r.width * D.grid);
    const gy = Math.floor((e.clientY - r.top) / r.height * D.grid);
    if (state.role === "owner") {
      const hit = D.candidates.find((c) => Math.abs(c.x - gx) <= 0 && Math.abs(c.y - gy) <= 0)
               || D.candidates.find((c) => Math.hypot(c.x - gx, c.y - gy) <= 1);
      if (hit) { state.owner = hit.id; $("ownerSel").value = hit.id; draw(); renderOwner(); }
    } else if (state.role === "resident") {
      state.home = { x: Math.max(0, Math.min(D.grid - 1, gx)), y: Math.max(0, Math.min(D.grid - 1, gy)) };
      draw(); renderResident();
    }
  });

  // ---------------- 계산 ----------------
  function run() {
    if (!state.role) return;
    $("budgetV").textContent = state.budget.toLocaleString("ko-KR") + "만원";
    const consentN = D.candidates.filter((c) => c.consent).length;
    $("modeHint").textContent = state.consentOnly
      ? `소유자 동의를 받은 빈집 ${consentN}곳 중에서 조합을 고릅니다.`
      : `전체 빈집 ${D.candidates.length}곳을 대상으로 계산합니다. 결과는 소유자 접촉 우선순위로 씁니다.`;
    state.results = S.compare(D, params());
    if (state.role === "admin") { renderTable(); renderAdminSide(); }
    if (state.role === "owner") renderOwner();
    if (state.role === "resident") renderResident();
    draw();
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
    [...$("rows").children].forEach((tr) => tr.addEventListener("click", () => { state.view = tr.dataset.k; renderTable(); draw(); renderAdminSide(); }));
  }

  const rezip = () => state.results.find((x) => x.key === "rezip");

  // ---------------- 지도 ----------------
  function draw() {
    if (!state.role) return;
    const cv = $("map"), ctx = cv.getContext("2d");
    const N = D.grid, px = cv.width / N;
    const center = (x) => x * px + px / 2;
    const layer = state.role === "owner" ? null : state.layer;
    ctx.clearRect(0, 0, cv.width, cv.height);
    if (layer) {
      const vals = D.values[layer], vmax = Math.max(...vals) || 1;
      D.cells.forEach((c, i) => {
        ctx.fillStyle = `rgba(49,87,125,${0.05 + 0.75 * Math.pow(vals[i] / vmax, 0.7)})`;
        ctx.fillRect(c.x * px, c.y * px, px - 1, px - 1);
      });
    } else {
      D.cells.forEach((c, i) => {
        ctx.fillStyle = `rgba(49,87,125,${0.05 + 0.35 * Math.min(1, c.pop / 180)})`;
        ctx.fillRect(c.x * px, c.y * px, px - 1, px - 1);
      });
    }
    const circle = (x, y, radiusM, color, dashed) => {
      ctx.beginPath(); ctx.arc(center(x), center(y), radiusM / D.cell_m * px, 0, Math.PI * 2);
      ctx.fillStyle = color + "22"; ctx.fill();
      ctx.setLineDash(dashed ? [14, 10] : []); ctx.lineWidth = 3; ctx.strokeStyle = color; ctx.stroke(); ctx.setLineDash([]);
    };

    let picks = [];
    if (state.role === "admin") picks = (state.results.find((x) => x.key === state.view) || {}).picks || [];
    if (state.role === "resident") picks = rezip().picks;
    for (const o of picks) { const c = cand(o.candidate); circle(c.x, c.y, D.radius_m[o.type], COLOR[o.type]); }
    if (state.role === "owner") {
      const best = ownerBest();
      const c = cand(state.owner);
      if (best) circle(c.x, c.y, D.radius_m[best.o.type], COLOR[best.o.type], true);
    }
    if (state.role === "resident" && state.home) {
      ctx.beginPath(); ctx.arc(center(state.home.x), center(state.home.y), 500 / D.cell_m * px, 0, Math.PI * 2);
      ctx.setLineDash([6, 8]); ctx.lineWidth = 2; ctx.strokeStyle = "#253344"; ctx.stroke(); ctx.setLineDash([]);
    }
    // 기존 시설
    for (const f of D.existing) {
      const s = px * 0.55;
      ctx.fillStyle = "#fff"; ctx.strokeStyle = COLOR[f.type]; ctx.lineWidth = 4;
      ctx.fillRect(center(f.x) - s / 2, center(f.y) - s / 2, s, s);
      ctx.strokeRect(center(f.x) - s / 2, center(f.y) - s / 2, s, s);
    }
    // 빈집
    const picked = new Map(picks.map((o) => [o.candidate, o]));
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = `bold ${px * 0.42}px sans-serif`;
    for (const c of D.candidates) {
      const o = picked.get(c.id);
      const disabled = state.role === "admin" && state.consentOnly && !c.consent;
      const mine = state.role === "owner" && c.id === state.owner;
      ctx.beginPath(); ctx.arc(center(c.x), center(c.y), px * (mine ? 0.48 : 0.38), 0, Math.PI * 2);
      ctx.fillStyle = mine ? "#253344" : o ? COLOR[o.type] : disabled ? "#C9CED6" : "#fff"; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = disabled ? "#9AA3AE" : "#253344"; ctx.stroke();
      ctx.fillStyle = mine || o ? "#fff" : "#253344"; ctx.fillText(c.id, center(c.x), center(c.y) + 1);
    }
    // 우리 집
    if (state.role === "resident" && state.home) {
      const hx = center(state.home.x), hy = center(state.home.y), s = px * 0.5;
      ctx.fillStyle = "#E0453A"; ctx.strokeStyle = "#fff"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(hx, hy - s); ctx.lineTo(hx + s, hy); ctx.lineTo(hx + s * 0.7, hy);
      ctx.lineTo(hx + s * 0.7, hy + s * 0.8); ctx.lineTo(hx - s * 0.7, hy + s * 0.8); ctx.lineTo(hx - s * 0.7, hy);
      ctx.lineTo(hx - s, hy); ctx.closePath(); ctx.fill(); ctx.stroke();
    }

    const titles = {
      admin: () => `지도 · ${(state.results.find((x) => x.key === state.view) || {}).method || ""} · 색: ${L[state.layer]} 부족 수요`,
      owner: () => `지도 · ${label(state.owner)}과 추천 용도의 도보권 (점선)`,
      resident: () => `지도 · 정비 후 시설과 도보권 · 색: ${L[state.layer]} 부족 수요`,
    };
    $("mapTitle").textContent = titles[state.role]();
    const common = `<span><span class="sw" style="background:#fff;border:2px solid #999"></span>기존 시설 (테두리 색 = 유형)</span>
      ${S.TYPES.map((t) => `<span><span class="sw" style="background:${COLOR[t]}"></span>${L[t]}</span>`).join("")}`;
    $("legend").innerHTML = {
      admin: `<span><span class="sw" style="background:#fff;border:2px solid #253344;border-radius:50%"></span>빈집</span>
              <span><span class="sw" style="background:#C9CED6;border-radius:50%"></span>동의 미확보</span>${common}`,
      owner: `<span><span class="sw" style="background:#253344;border-radius:50%"></span>내 빈집</span>
              <span><span class="sw" style="background:#fff;border:2px solid #253344;border-radius:50%"></span>다른 빈집</span>${common}`,
      resident: `<span><span class="sw" style="background:#E0453A"></span>우리 집 (점선: 걸어서 500m)</span>${common}`,
    }[state.role];
  }

  // ---------------- 행정 담당자 ----------------
  function renderAdminSide() {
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
    const marg = S.marginal(D, c.picks, params()).sort((x, y) => y.m - x.m);
    lines.push("[선정 근거] 각 빈집을 조합에서 뺄 때 줄어드는 편익: " + marg.map(({ o, m }) => `${label(o.candidate)} ${fmt(m)}`).join(", ") + ".");
    const over = c.picks.filter((o) => o.cost > SUPPORT_CAP).map((o) => label(o.candidate));
    if (over.length) lines.push(`[정책 검토] ${over.join(", ")}은(는) 철거 지원 상한(${SUPPORT_CAP.toLocaleString("ko-KR")}만원)을 넘으므로 초과분 재원 또는 다른 지원 유형을 검토해야 합니다.`);
    lines.push("[근거 자료] 대구시 빈집 철거 터 공공 활용 의무기간 1년 (2026.7.6 개정 조례 시행, 보도 기준) / 철거 지원 개소당 최대 3,000만원 (보도 기준)");
    $("explain").textContent = lines.join("\n");
  }

  // ---------------- 빈집 소유자 ----------------
  function ownerOptions() {
    return D.options.filter((o) => o.candidate === state.owner)
      .map((o) => ({ o, ev: S.evaluate(D, [o], params()) }))
      .sort((x, y) => y.ev.actual - x.ev.actual);
  }
  function ownerBest() {
    const inRec = rezip().picks.find((o) => o.candidate === state.owner);
    if (inRec) return { o: inRec };
    const opts = ownerOptions();
    return opts.length ? opts[0] : null;
  }

  function renderOwner() {
    const c = cand(state.owner);
    const opts = ownerOptions();
    const inRec = rezip().picks.find((o) => o.candidate === c.id);
    // 동의하면 선정 모드 추천에 들어가는가?
    const withConsent = { ...D, candidates: D.candidates.map((x) => (x.id === c.id ? { ...x, consent: true } : x)) };
    const selPicks = S.compare(withConsent, params({ consentOnly: true }))[2].picks;
    const inSel = selPicks.find((o) => o.candidate === c.id);

    let headline;
    if (inRec) {
      const ev = S.evaluate(D, [inRec], params());
      const people = S.TYPES.reduce((s, t) => s + (ev.newly[t] || 0), 0);
      headline = `<p class="big"><b>${c.label}</b>은(는) 동네에 꼭 필요한 자리입니다. <b>${L[inRec.type]}</b>(으)로 정비하면 걸어서 이용할 수 있는 주민이 약 <b>${ko(people)}명</b> 늘어납니다.</p>
        <span class="tag ok">구청 추천 조합에 포함</span>`;
    } else {
      headline = `<p class="big"><b>${c.label}</b>은(는) 이번 예산(1억원)의 추천 조합에는 들어가지 않았습니다. 주변에 더 급한 자리가 있기 때문이며, 예산이나 정책 우선순위가 바뀌면 달라질 수 있습니다.</p>
        <span class="tag">추천 조합 외</span>`;
    }
    const consentLine = c.consent
      ? `<span class="tag ok">정비 참여 동의 완료</span>`
      : inSel
        ? `<span class="tag warn">동의 전</span><p class="hint">정비 참여에 동의하시면, 동의한 빈집 중에서 고르는 선정 단계에서도 <b>${L[inSel.type]}</b> 용도로 추천에 들어갑니다.</p>`
        : `<span class="tag warn">동의 전</span><p class="hint">동의하셔도 이번 예산에서는 다른 빈집이 먼저 선정됩니다.</p>`;

    const uses = opts.map(({ o, ev }) => {
      const people = S.TYPES.reduce((s, t) => s + (ev.newly[t] || 0), 0);
      const rec = inRec && inRec.type === o.type;
      return `<div class="use ${rec ? "rec" : ""}">
        <span><span class="sw" style="background:${COLOR[o.type]}"></span> <b>${L[o.type]}</b>${rec ? '<span class="tag ok">추천</span>' : ""}</span>
        <span class="n">약 ${ko(people)}명</span>
        <span class="d">도보권 ${D.radius_m[o.type]}m · 예상 정비비 ${o.cost.toLocaleString("ko-KR")}만원${o.cost > SUPPORT_CAP ? " (철거 지원 상한 초과분은 별도 재원 필요)" : ""}</span>
      </div>`;
    }).join("");

    $("ownerPanel").innerHTML = `
      <h2>${c.label} 활용 가능성</h2>
      ${headline} ${consentLine}
      <h2 style="margin-top:18px">용도별로 도움이 되는 주민 수</h2>
      <div class="uses">${uses}</div>
      <div class="hint">새로 걸어서 이용할 수 있게 되는 주민 중, 지금 그 시설이 멀어 불편한 정도를 반영한 수입니다.</div>
      <h2 style="margin-top:18px">소유자 지원 제도 (대구시, 보도 기준)</h2>
      <ul class="info">
        <li>철거 후 터를 주차장·쉼터 등 공공 용지로 쓰면 개소당 최대 3,000만원 지원</li>
        <li>공공 활용 의무기간 1년 (2026.7.6 조례 개정으로 3년에서 단축), 기간 후 다시 소유자가 활용</li>
        <li>수리·리모델링한 빈집은 공동작업장·공동회의장 등 공동이용시설로도 활용 가능</li>
      </ul>
      <div class="hint">정확한 요건은 남구청 빈집 담당 부서에 확인하세요.</div>`;
  }

  // ---------------- 지역 주민 ----------------
  function renderResident() {
    if (!state.home) {
      $("residentPanel").innerHTML = `<h2>우리 동네 시설</h2><p class="big">지도에서 우리 집과 가까운 곳을 눌러 주세요.</p>
        <p class="hint">누른 곳을 기준으로 지금 걸어갈 수 있는 시설과, 빈집 정비 후 새로 생기는 시설을 알려 드립니다.</p>`;
      return;
    }
    const { x, y } = state.home;
    const picks = rezip().picks;
    let gained = 0;
    const rows = S.TYPES.map((t) => {
      const r = D.radius_m[t];
      const ex = D.existing.filter((f) => f.type === t).map((f) => distM(x, y, f.x, f.y));
      const nowD = ex.length ? Math.min(...ex) : Infinity;
      const news = picks.filter((o) => o.type === t).map((o) => ({ o, d: distM(x, y, cand(o.candidate).x, cand(o.candidate).y) }))
        .sort((a, b) => a.d - b.d);
      const near = news.find((n) => n.d <= r);
      const nowTxt = nowD === Infinity ? "지금은 동네에 없습니다"
        : nowD <= r ? `지금도 걸어갈 수 있습니다 (약 ${m10(nowD)})` : `가장 가까운 곳까지 약 ${m10(nowD)} (걸어서 ${r}m 밖)`;
      let after = "";
      if (near && nowD > r) { gained++; after = `<span class="after">정비 후: ${label(near.o.candidate)}에 새로 생겨 약 ${m10(near.d)}</span>`; }
      else if (near) after = `<span class="hint">정비 후: ${label(near.o.candidate)}에 하나 더 생깁니다 (약 ${m10(near.d)})</span>`;
      return `<div class="facility"><span class="sw" style="background:${COLOR[t]}"></span>
        <div><b>${L[t]}</b><br><span class="now">${nowTxt}</span>${after ? "<br>" + after : ""}</div></div>`;
    }).join("");
    $("residentPanel").innerHTML = `
      <h2>우리 동네 시설</h2>
      <p class="big">${gained ? `빈집 정비 후 걸어서 갈 수 있는 시설이 <b>${gained}가지</b> 늘어납니다.` : "이 위치는 이번 정비로 새로 걸어갈 수 있게 되는 시설이 없습니다."}</p>
      ${rows}
      <div class="hint" style="margin-top:10px">걸어서 갈 수 있는 거리: 주차장 300m, 쉼터 500m, 텃밭 400m, 공동작업장 800m (프로토타입 기준). 거리는 직선 거리입니다.</div>`;
  }

  // ---------------- 시작 ----------------
  const initial = location.hash.slice(1);
  if (ROLES[initial]) setRole(initial);
})();
