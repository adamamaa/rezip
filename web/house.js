// 빈집 용도 추천: 빈집 위치 하나 → 용도별로 새로 직선 반경 안에 시설이 생기는 주민 수
// 화면: 위치 찾기 → 대표 숫자 → 지금/바꾼 뒤 밀어서 비교 지도 → 용도 비교 카드 → 자리 리포트·지원 제도·AI
(function () {
  "use strict";
  const M = window.RezipMap, N = M.N, T = N.types, { P, unP, distM, ko, esc, m10, C, COLOR } = M;
  const USES = ["parking", "shelter"];            // 실제 공급 데이터가 있어 효과를 계산하는 용도
  const DEFAULT_BUDGET = { parking: 12000, shelter: 8000 }; // 구 정비 계획(RE:ZIP 추천)과 겹침을 볼 때 쓰는 예산
  const LOW = 20;                                 // 이보다 적으면 공공용지 효과가 작다고 본다
  const ORD = {
    public: "대구광역시 빈집 및 소규모주택 정비 조례 제31조제1항제7호: 빈집 철거 후 1년 이상 공공용지(공용주차장·쉼터·운동시설·공용텃밭·녹지공간 등)로 제공하기로 소유자가 동의서를 제출한 빈집 정비비용을 보조할 수 있다.",
    gu: "대구광역시 남구 빈집 정비 및 활용에 관한 조례 제5조제1항제3호: 빈집 철거 후 3년 이상 공공용지로 제공하기로 소유자가 동의서를 제출한 경우 구청장이 빈집정비 비용의 전부 또는 일부를 지원할 수 있다.",
    remodel: "대구광역시 조례 제31조제1항제8호: 빈집을 수리·리모델링하여 주변 시세의 반값에 3년 이상 주거공간·창작공간·공동이용시설 등으로 임대하도록 소유자가 동의한 빈집의 개량비용을 보조할 수 있다.",
    rule: "대구광역시 조례 제31조제4항: 동의 내용을 이행하지 않으면 지원금을 환수한다. 제5항: 지원기준·방법은 시장이 따로 정한다.",
  };
  const $ = (id) => document.getElementById(id);
  const state = { dong: null, pin: null, res: null, use: null, swipe: 0.5, vb: M.boxOf(null) };

  // ── 계산 ──
  function evaluate(ll) {
    const out = {};
    for (const t of USES) {
      const s = T[t], r = s.radius, dem = s.target;
      // 이 자리가 바로 구 전체 추천 위치라면 그 위치는 겹침 계산에서 뺀다 (자기 자신과 겹치는 것으로 세지 않도록)
      const planned = N.runs[t][DEFAULT_BUDGET[t]][2].picks.filter((p) => distM(p.lonlat, ll) > 60);
      let newly = 0, overlap = 0;
      for (const c of N.cells) {
        if (distM(c.lonlat, ll) > r || !M.isOut(c, t)) continue;          // 지금 이용권 밖인 격자만
        newly += c[dem];
        if (planned.some((p) => distM(p.lonlat, c.lonlat) <= r)) overlap += c[dem]; // 구 계획 위치와 겹치는 주민
      }
      const near = N.supply[t].map((f) => ({ name: f.name, d: distM(f.lonlat, ll) })).sort((a, b) => a.d - b.d)[0];
      const plan = planned.map((p) => ({ dong: p.dong, d: distM(p.lonlat, ll) })).sort((a, b) => a.d - b.d)[0];
      out[t] = { t, newly: Math.round(newly), overlap: Math.round(overlap), net: Math.round(newly - overlap), near, plan, already: near && near.d <= r };
    }
    const around = (r, f) => N.cells.filter((c) => distM(c.lonlat, ll) <= r).reduce((s, c) => s + f(c), 0);
    const nearest = N.cells.reduce((b, c) => (distM(c.lonlat, ll) < distM(b.lonlat, ll) ? c : b));
    const pop500 = around(500, (c) => c.pop), old500 = around(500, (c) => c.pop65);
    return {
      uses: out, ranked: USES.map((t) => out[t]).sort((a, b) => b.net - a.net),
      dong: nearest.dong, inside: distM(nearest.lonlat, ll) < 90,
      pop300: Math.round(around(300, (c) => c.pop)), oldShare: pop500 ? Math.round(old500 / pop500 * 100) : 0,
      vac300: Math.round(around(300, (c) => c.vac) * 10) / 10,
    };
  }
  const ready = () => state.res && state.res.inside;
  const low = () => ready() && state.res.ranked[0].net < LOW;

  // ── 대표 숫자 ──
  function renderHero() {
    const R = state.res, h = $("hero");
    if (!state.pin) {
      h.innerHTML = `<div><div class="eyebrow">빈집 용도 추천</div>
        <div style="font-size:24px;font-weight:700;margin:4px 0">빈집 위치를 누르면, 무엇으로 바꿀 때 주민에게 가장 도움이 되는지 바로 계산합니다</div>
        <div class="steps"><span><b>1</b>동 고르기</span><span><b>2</b>지도에서 빈집 위치 누르기</span><span><b>3</b>용도별 효과 비교</span></div></div>
        <div class="hero-kpis"><div class="kpi"><div class="k">남구 빈집 (2025.6)</div><div class="v">${ko(N.dongTable.reduce((s, r) => s + r.vacant, 0))}<small>호</small></div></div>
          <div class="kpi"><div class="k">기존 주차장 · 공원</div><div class="v">${N.supply.parking.length}<small>곳</small> · ${N.supply.shelter.length}<small>곳</small></div></div></div>`;
      return;
    }
    if (!R.inside) { h.innerHTML = `<div><div class="eyebrow">남구 밖입니다</div><div style="font-size:22px;font-weight:700">남구 안을 눌러 주세요.</div></div>`; return; }
    const u = R.uses[state.use], s = T[state.use], best = R.ranked[0];
    if (low()) {
      h.innerHTML = `<div><div class="eyebrow">${esc(R.dong)} · 이 빈집 자리</div>
        <div class="bignum" style="color:var(--warn);font-size:34px">공공용지 효과가 작은 자리</div>
        <p class="hero-line">주변에 주차장·공원이 이미 가까워, 공공용지로 바꿔도 새로 혜택을 보는 주민이 많아야 ${ko(best.net)}명입니다. <b>리모델링 후 임대</b>를 먼저 검토해 보세요.</p></div>
        <div class="hero-kpis">${USES.map((t) => `<div class="kpi"><div class="k">${T[t].label}로 바꾸면</div><div class="v">${ko(R.uses[t].net)}<small>명</small></div></div>`).join("")}</div>`;
      return;
    }
    h.innerHTML = `<div><div class="eyebrow">${esc(R.dong)} · 이 빈집을 <b>${esc(s.label)}</b>(으)로 바꾸면 ${state.use === best.t ? '<span class="pill">추천</span>' : `<span class="pill gray">추천은 ${esc(T[best.t].label)}</span>`} ${window.RezipInfo ? RezipInfo.button("house") : ""}</div>
      <div class="bignum">${ko(u.net)}<small>명</small></div>
      <p class="hero-line">지금은 직선 ${s.radius}m 안에 ${esc(s.label)}이(가) 없는 ${esc(s.target_label)}이 새로 이용할 수 있게 됩니다.${u.overlap > 0 ? ` <span class="hint">구 전체 추천 위치(RE:ZIP)와 겹치는 ${ko(u.overlap)}명은 뺀 값</span>` : ""}</p></div>
      <div class="hero-kpis">
        <div class="kpi"><div class="k">예상 정비비 (가정) ${window.RezipInfo ? RezipInfo.button("cost", "정비비 기준 보기") : ""}</div><div class="v">${ko(s.cost)}<small>만원</small></div></div>
        <div class="kpi"><div class="k">가장 가까운 기존 ${esc(s.label)}</div><div class="v">${u.near ? m10(u.near.d) : "없음"}</div></div>
      </div>`;
  }

  // ── 용도 비교 카드 (누르면 지도·숫자가 그 용도로) ──
  function renderUses() {
    const R = state.res;
    if (!ready()) {
      $("uses").innerHTML = USES.map((t) => `<button type="button" class="ocard" disabled><span class="oh"><span class="on2"><i class="sw" style="background:${COLOR[t]}"></i>${T[t].label}</span><span class="ov"><small>위치를 누르면 계산</small></span></span>
        <span class="od">직선 ${T[t].radius}m · 대상 ${T[t].target_label}</span></button>`).join("");
      return;
    }
    const max = Math.max(1, ...USES.map((t) => R.uses[t].net)), best = R.ranked[0].t;
    $("uses").innerHTML = R.ranked.map((u) => { const s = T[u.t], on = u.t === state.use;
      return `<button type="button" class="ocard${on ? " on" : ""}" data-t="${u.t}" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}">
        <span class="oh"><span class="on2"><i class="sw" style="background:${COLOR[u.t]}"></i>${s.label}${u.t === best && !low() ? ' <span class="pill">추천</span>' : ""}</span><span class="ov">${ko(u.net)}<small>명</small></span></span>
        <span class="obar"><i style="width:${(u.net / max * 100).toFixed(1)}%;background:${COLOR[u.t]}"></i></span>
        ${on ? `<span class="od">직선 ${s.radius}m 안에 새로 생기는 ${s.target_label} · 정비비 ${ko(s.cost)}만원(가정)</span>` : ""}
        ${u.overlap > 0 ? `<span class="od warn">구 전체 추천 위치(${esc(u.plan.dong)}, 약 ${m10(u.plan.d)})와 ${ko(u.overlap)}명 겹침 → 뺀 값</span>` : ""}
        ${on && u.already ? `<span class="od">기존 ${s.label}이(가) 이미 ${m10(u.near.d)} 거리에 있음</span>` : ""}</button>`; }).join("");
  }
  $("uses").addEventListener("click", (e) => { const b = e.target.closest("[data-t]"); if (b) { state.use = b.dataset.t; renderAll(); } });
  $("uses").addEventListener("keydown", (e) => {
    if (!["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(e.key) || !ready()) return;
    e.preventDefault(); state.use = USES.find((t) => t !== state.use); renderAll(); $("uses").querySelector(`[data-t="${state.use}"]`).focus();
  });

  // ── 자리 리포트 ──
  function renderReport() {
    const R = state.res;
    if (!ready()) { $("report").innerHTML = `<h2>이 자리 리포트</h2><p class="hint" style="margin:0">빈집 위치를 누르면 주변 인구·시설·빈집과 동 비교가 나옵니다.</p>`; return; }
    const g = M.dongRow(R.dong);
    const cmp = USES.map((t) => {
      const s = T[t], dongIn = 1 - g[t + "_out"], guIn = 1 - M.OUT[t] / M.TOTAL[t];
      return `<span>${s.label}</span><span class="track"><i style="width:${(dongIn * 100).toFixed(1)}%;background:${COLOR[t]}"></i><span class="mark" style="left:${(guIn * 100).toFixed(1)}%" title="남구 평균 ${Math.round(guIn * 100)}%"></span></span><span class="num">${Math.round(dongIn * 100)}%</span>`;
    }).join("");
    $("report").innerHTML = `
      <div class="report-head"><h2>이 자리 주변</h2><span class="rank">${esc(R.dong)}</span></div>
      <ul class="list" style="margin-top:8px">${USES.map((t) => { const u = R.uses[t], s = T[t]; return `<li><i class="sw" style="background:${COLOR[t]}"></i> <b>${s.label}</b> ${u.already ? `<span class="pill">직선 ${s.radius}m 안</span>` : `<span class="pill warn">직선 ${s.radius}m 밖</span>`}<div class="hint">${u.near ? `가장 가까운 곳: ${esc(u.near.name)} · 약 ${m10(u.near.d)}` : "없음"}</div></li>`; }).join("")}</ul>
      <details class="more"><summary>주변 인구·빈집, 동 비교 더 보기</summary>
      <div class="grid2" style="margin-top:8px">
        <div class="kpi"><div class="k">반경 300m 인구</div><div class="v">${ko(R.pop300)}<small>명</small></div></div>
        <div class="kpi"><div class="k">반경 500m 65세 이상</div><div class="v">${R.oldShare}<small>%</small></div></div>
        <div class="kpi"><div class="k">반경 300m 추정 빈집</div><div class="v">${R.vac300}<small>호</small></div></div>
        <div class="kpi"><div class="k">동 빈집 (2025.6)</div><div class="v">${g.vacant}<small>호</small></div>${M.grades(g)}<div class="hint">등급 1·2·3: ${g.g1}·${g.g2}·${g.g3}</div></div>
      </div>
      <h3>${esc(R.dong)} 수요 인구 중 시설이 이용권 안인 비율 <span class="hint" style="font-weight:400">세로선: 남구 평균</span></h3>
      <div class="cmp">${cmp}</div></details>`;
  }
  function renderSupport() {
    const pub = `<li><b>철거 후 공공용지로 제공</b> (주차장·쉼터·운동시설·텃밭·녹지): 정비비용 일부 지원</li>`;
    const rem = `<li><b>리모델링 후 임대</b>: 주변 시세의 반값으로 3년 이상 주거·창작공간·공동이용시설 등으로 임대하면 개량비용 일부 지원 (대구시 제31조1항8호, 남구 제5조1항4호)</li>`;
    $("support").innerHTML = `<h2>소유자 지원 제도</h2>
      <div class="cmpbox"><div><span class="pill gray">대구시 지원</span><div style="margin:4px 0 2px"><b>1년 이상</b> 공공용지 제공</div><div class="hint">제31조1항7호 · 1곳 최대 3천만원 (<a href="https://www.segye.com/newsView/20260707510760" target="_blank" rel="noopener">보도</a>)</div></div>
        <div><span class="pill warn">남구 지원</span><div style="margin:4px 0 2px"><b>3년 이상</b> 공공용지 제공</div><div class="hint">제5조1항3호 · 2021년 시행본</div></div></div>
      <details class="more"><summary>지원 조건 자세히</summary>
      <ul class="info" style="margin-top:6px">${low() ? rem + pub : pub + rem}
      <li>동의한 내용을 지키지 않으면 지원금을 돌려줘야 합니다 (대구시 제31조4항, 남구 제5조2항).</li>
      <li>어느 지원을 받는지, 지원 금액·기준은 남구청에 확인하세요.</li></ul>
      <div class="note"><b>남구 사례</b> · 대명2동: 남구청과 남부경찰서가 방치된 빈집 3곳을 철거하고 태양광 조명·비상벨을 단 <b>안심 주차장</b>을 만들었습니다 (2026.10, <a href="https://www.kbmaeil.com/article/20261025500003" target="_blank" rel="noopener" style="color:var(--head)">보도</a>).</div>
      <div class="lawref" style="margin-top:10px">원문: <a href="https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq=2181447" target="_blank" rel="noopener">대구광역시 빈집 및 소규모주택 정비 조례</a> (2026.10.30 시행) · <a href="https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq=1578305" target="_blank" rel="noopener">남구 빈집 정비 및 활용에 관한 조례</a> (2021.3.10 시행)</div></details>`;
  }

  // ── 지도 ──
  function draw() {
    const vb = state.vb, k = vb.w / M.W, svg = $("map");
    const z = Math.max(1, Math.min(2, 600 / Math.max(1, svg.clientWidth || 600))) * k;
    const half = N.cell_m * M.scale / 2, sq = (x, y) => `x="${(x - half).toFixed(1)}" y="${(y - half).toFixed(1)}" width="${(2 * half).toFixed(1)}" height="${(2 * half).toFixed(1)}"`;
    const swipe = ready() && !low();
    $("mapfig").classList.toggle("single", !swipe);
    const base = N.dongs.map((d) => `<path d="${M.DPATH[d.name]}" fill="${d.name === state.dong ? "#FFFFFF" : "#EEF3F8"}" stroke="#fff" stroke-width="${2 * k}"/>`).join("");
    let layers = "";
    if (swipe) {
      const t = state.use, s = T[t], tg = s.target, max = Math.max(...N.cells.map((c) => c.g[t] * c[tg])) || 1;
      const outCell = (c, x, y) => { const v = c.g[t] * c[tg] / max; return v < 0.02 ? "" : `<rect ${sq(x, y)} fill="${C.out}" fill-opacity="${(0.12 + 0.7 * Math.sqrt(v)).toFixed(2)}"/>`; };
      let before = "", after = "";
      for (const c of N.cells) {
        const [x, y] = P(c.lonlat);
        if (c.pop < 3) { const g = `<rect ${sq(x, y)} fill="${C.sparse}"/>`; before += g; after += g; continue; }
        before += outCell(c, x, y);
        if (distM(c.lonlat, state.pin) <= s.radius) { if (M.isOut(c, t)) after += `<rect ${sq(x, y)} fill="${C.new}" fill-opacity="${(0.3 + 0.5 * Math.min(1, c[tg] / 150)).toFixed(2)}"/>`; }
        else after += outCell(c, x, y);
      }
      const [px, py] = P(state.pin);
      after += `<circle cx="${px}" cy="${py}" r="${(s.radius * M.scale).toFixed(1)}" fill="none" stroke="${COLOR[t]}" stroke-width="${2 * k}" stroke-dasharray="${6 * k} ${5 * k}"/>`;
      const cx = vb.x + state.swipe * vb.w;
      layers = `<defs><clipPath id="clipAfter"><rect id="clipRect" x="${cx.toFixed(1)}" y="${vb.y - 10}" width="${vb.w * 2}" height="${vb.h + 20}"/></clipPath></defs>`
        + `<g>${before}</g><g clip-path="url(#clipAfter)">${base}${after}</g>`;
      $("afterTag").textContent = `${s.label}(으)로 바꾼 뒤`;
    } else {
      const maxPop = Math.max(...N.cells.map((c) => c.pop));
      layers = N.cells.map((c) => { if (c.pop < 3) return ""; const [x, y] = P(c.lonlat); return `<rect ${sq(x, y)} fill="#31577D" fill-opacity="${(0.05 + 0.35 * Math.sqrt(c.pop / maxPop)).toFixed(2)}"/>`; }).join("");
    }
    const outline = N.dongs.map((d) => `<path d="${M.DPATH[d.name]}" fill="none" stroke="#31577D" stroke-opacity="${d.name === state.dong ? 0.9 : 0.4}" stroke-width="${(d.name === state.dong ? 2 : 1) * k}"/>`).join("");
    const names = N.dongs.map((d) => { const [x, y] = M.centroid(d.name); return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" font-size="${(11 * z).toFixed(1)}" fill="#253344" stroke="#fff" stroke-width="${(3 * z).toFixed(1)}" paint-order="stroke">${esc(d.name)}</text>`; }).join("");
    const plan = USES.flatMap((t) => N.runs[t][DEFAULT_BUDGET[t]][2].picks).map((p) => { const [x, y] = P(p.lonlat); return `<circle cx="${x}" cy="${y}" r="${4 * z}" fill="#8A97A6" stroke="#fff" stroke-width="${1.5 * z}"/>`; }).join("");
    const dim = (t) => (swipe && t !== state.use ? ' opacity=".35"' : "");
    const sup = N.supply.parking.map((f) => { const [x, y] = P(f.lonlat); return `<rect x="${x - 4 * z}" y="${y - 4 * z}" width="${8 * z}" height="${8 * z}" fill="#fff" stroke="${COLOR.parking}" stroke-width="${2.5 * z}"${dim("parking")}/>`; }).join("")
      + N.supply.shelter.map((f) => { const [x, y] = P(f.lonlat); return `<circle cx="${x}" cy="${y}" r="${4.5 * z}" fill="#fff" stroke="${COLOR.shelter}" stroke-width="${2.5 * z}"${dim("shelter")}/>`; }).join("");
    const pin = state.pin ? M.HOUSE(...P(state.pin), 10 * z, "#E0453A", 2 * z) : "";
    svg.setAttribute("viewBox", `${vb.x.toFixed(1)} ${vb.y.toFixed(1)} ${vb.w.toFixed(1)} ${vb.h.toFixed(1)}`);
    svg.innerHTML = base + layers + `<g pointer-events="none">${outline}${plan}${sup}${pin}${names}</g>`;
    placeSwipe();
    const s = state.use ? T[state.use] : null;
    $("viewTitle").textContent = !state.pin ? (state.dong ? `${state.dong} · 빈집 위치를 눌러 주세요` : "대구 남구 · 동을 고르거나 빈집 위치를 눌러 주세요")
      : !ready() ? "남구 안을 눌러 주세요" : swipe ? `가운데 막대를 끌어 지금과 ${s.label}(으)로 바꾼 뒤를 비교하세요` : `${state.res.dong} · 이 자리는 이미 시설이 가까운 곳입니다`;
    $("legend").innerHTML = (swipe ? `
      <span><i class="sw" style="background:${C.out};opacity:.75"></i>${s.label}이(가) 멀어 불편한 ${s.target_label}</span>
      <span><i class="sw" style="background:${C.new};opacity:.7"></i>바꾼 뒤 새로 직선 ${s.radius}m 안에 들어오는 곳</span>`
      : `<span><i class="sw" style="background:#31577D;opacity:.35"></i>인구가 많은 곳</span>`) + `
      <span><i class="sw" style="background:#E0453A"></i>내 빈집</span>
      <span><i class="sw" style="background:#fff;border:2px solid ${COLOR.parking}"></i>기존 주차장</span>
      <span><i class="sw" style="background:#fff;border:2px solid ${COLOR.shelter};border-radius:50%"></i>기존 공원</span>
      <span><i class="sw" style="background:#8A97A6;border-radius:50%"></i>구 전체 추천 위치 (RE:ZIP)</span>`;
  }
  function placeSwipe() {
    const sw = $("swipe"), v = state.swipe;
    sw.style.left = (v * 100).toFixed(2) + "%"; $("mapfig").style.setProperty("--sw", (v * 100).toFixed(2) + "%");
    sw.setAttribute("aria-valuenow", Math.round(v * 100));
    const rc = $("clipRect"); if (rc) rc.setAttribute("x", (state.vb.x + v * state.vb.w).toFixed(1));
  }
  $("swipe").innerHTML = M.KNOB;
  if ($("toolSwipe")) $("toolSwipe").addEventListener("click", () => { state.swipe = 0.5; placeSwipe(); });
  M.bindSwipe($("swipe"), $("map"), () => state.swipe, (v) => { state.swipe = v; placeSwipe(); });

  function renderAll() { renderHero(); renderUses(); renderReport(); renderSupport(); draw(); bindAI(); share(); }
  const share = () => M.writeHash(state.pin ? { ll: state.pin.map((v) => v.toFixed(5)).join(","), use: state.use } : { dong: state.dong });

  function zoomTo(name) { state.dong = name || null; state.vb = M.boxOf(state.dong); $("dong").value = state.dong || ""; draw(); share(); }
  function setPin(ll, use) {
    state.pin = ll; state.res = evaluate(ll);
    if (ready()) { state.use = use && USES.includes(use) ? use : state.res.ranked[0].t; if (state.res.dong !== state.dong) { state.dong = state.res.dong; state.vb = M.boxOf(state.dong); $("dong").value = state.dong; } }
    state.swipe = 0.5; renderAll();
    if (window.RezipShell && ready()) { RezipShell.step(2); document.querySelector(".btn-analyze")?.classList.add("pulse"); }
    if (matchMedia("(max-width:900px)").matches) {
      const top = $("hero").getBoundingClientRect().top;
      if (top < 0 || top > innerHeight * 0.6) scrollBy({ top: top - 12, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
  }

  // ── 입력 ──
  $("dong").innerHTML = `<option value="">전체 동</option>` + N.dongs.map((d) => `<option>${esc(d.name)}</option>`).join("");
  $("dong").addEventListener("change", (e) => zoomTo(e.target.value));
  $("map").addEventListener("click", (e) => { const p = M.svgPoint($("map"), e); setPin(unP(p.x, p.y)); });
  async function search() {
    const q = $("addr").value.trim(); if (!q) return;
    $("addrMsg").textContent = "찾는 중…";
    const b = M.bounds;
    try {
      const url = "https://nominatim.openstreetmap.org/search?" + new URLSearchParams({ q: q.includes("대구") ? q : "대구 남구 " + q, format: "jsonv2", limit: "1", countrycodes: "kr", viewbox: `${b.lon0},${b.lat1},${b.lon1},${b.lat0}`, bounded: "1" });
      const js = await (await fetch(url, { headers: { "Accept-Language": "ko" } })).json();
      if (!js.length) { $("addrMsg").textContent = "찾지 못했습니다. 지도에서 위치를 눌러 주세요."; return; }
      $("addrMsg").textContent = "찾은 위치: " + js[0].display_name.split(",").slice(0, 3).join(",");
      setPin([+js[0].lon, +js[0].lat]);
    } catch (e) { $("addrMsg").textContent = "주소 검색을 쓸 수 없습니다. 동을 고른 뒤 지도에서 위치를 눌러 주세요."; }
  }
  $("addrBtn").addEventListener("click", search);
  $("addr").addEventListener("keydown", (e) => { if (e.key === "Enter") search(); });
  $("copyLink").addEventListener("click", () => M.copyLink($("copyLink"), "이 화면 링크 복사"));
  let lastW = 0;
  new ResizeObserver(() => { const w = $("map").clientWidth; if (Math.abs(w - lastW) > 20) { lastW = w; draw(); } }).observe($("map"));

  // ── AI (ai-client.js: 배포 서버는 Gemini) ──
  function payload() {
    const R = state.res;
    return {
      빈집위치: { 지역: "대구광역시 남구", 동: R.dong },
      주변: { 반경300m인구: R.pop300, 반경500m_65세이상비율_퍼센트: R.oldShare, 반경300m추정빈집: R.vac300 },
      용도별효과: USES.map((t) => { const u = R.uses[t], s = T[t]; return {
        용도: s.label, 대상: s.target_label, 이용반경_직선_m: s.radius, 새로이용가능인구_중복제외: u.net, 구전체추천위치와겹치는인구: u.overlap,
        가장가까운기존시설: u.near ? { 이름: u.near.name, 거리_m: Math.round(u.near.d / 10) * 10, 이미이용권안: u.already } : null,
        예상정비비_만원_가정: s.cost }; }),
      공공용지효과가작은기준_명: LOW,
      계산하지않은용도: ["운동시설·공용텃밭·녹지공간 (공공용지)", "주거·창작공간·공동이용시설 (리모델링 후 반값 임대)"],
      한계: ["거리는 직선 거리", "정비비는 가정값", "65세 이상 인구와 구역별 빈집은 추정치"],
      조례근거: [ORD.public, ORD.gu, ORD.remodel, ORD.rule],
    };
  }
  let aiMode = null, busy = false;
  if (window.RezipAI) window.RezipAI.ready.then((m) => { aiMode = m; bindAI(); });
  function bindAI() {
    $("aiBox").hidden = !aiMode; $("aiOff").hidden = !!aiMode;
    $("aiExplain").disabled = $("aiLetter").disabled = busy || !ready();
    if (aiMode && !ready()) $("aiStatus").textContent = "빈집 위치를 누르면 쓸 수 있습니다.";
    else if (aiMode && $("aiStatus").textContent === "빈집 위치를 누르면 쓸 수 있습니다.") $("aiStatus").textContent = "";
  }
  $("aiExplain").addEventListener("click", () => ask("explain"));
  $("aiLetter").addEventListener("click", () => ask("letter"));
  $("aiCopy").addEventListener("click", async () => { try { await navigator.clipboard.writeText($("aiOut").textContent); $("aiCopy").textContent = "복사됨"; } catch (e) { $("aiCopy").textContent = "복사 안 됨"; } setTimeout(() => ($("aiCopy").textContent = "복사"), 1500); });
  async function ask(kind) {
    const AI = window.RezipAI;
    if (!AI || !aiMode || busy || !ready()) return;
    busy = true; bindAI(); $("aiCopy").hidden = true;
    const data = payload(), out = $("aiOut");
    out.hidden = false; out.textContent = ""; $("aiStatus").textContent = "AI가 작성하는 중입니다…";
    try {
      const res = await AI.ask("house." + kind, data, ({ text }) => { out.textContent = text; });
      const bad = AI.unsupported(res.text, data);
      if (bad.length) { out.textContent = ""; out.hidden = true; $("aiStatus").innerHTML = `<span class="ai-bad">근거 없는 숫자(${bad.slice(0, 5).map(esc).join(", ")})가 있어 폐기했습니다.</span> 다시 시도해 주세요.`; }
      else { out.textContent = res.text; $("aiStatus").innerHTML = `<span class="ai-ok">숫자 검증 통과</span> · 작성: ${esc(res.by)}${res.truncated ? " (일부 잘림)" : ""}`; $("aiCopy").hidden = false; }
    } catch (e) {
      out.hidden = !out.textContent;
      $("aiStatus").textContent = (e && e.code === "rate_limited") ? "요청이 많습니다. 잠시 후 다시 시도해 주세요." : (e && e.message) || "AI 응답을 받지 못했습니다.";
      if (e && e.code === "not_granted") aiMode = null;
    } finally { busy = false; bindAI(); }
  }

  $("sources").innerHTML = "출처: " + N.sources.map(esc).join(" · ");
  const q = M.readHash();
  const ll = (q.get("ll") || "").split(",").map(Number);
  if (ll.length === 2 && ll.every(isFinite)) { setPin(ll, q.get("use")); }
  else { if (q.get("dong") && N.dongs.some((d) => d.name === q.get("dong"))) { state.dong = q.get("dong"); state.vb = M.boxOf(state.dong); $("dong").value = state.dong; } renderAll(); }
})();
