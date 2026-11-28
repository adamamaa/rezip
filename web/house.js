{
  "use strict";
  // 빈집 용도 추천: 빈집 위치 하나 → 용도별로 새로 걸어서 이용할 수 있게 되는 주민 수
  const N = window.NAMGU, T = N.types;
  const USES = ["parking", "shelter"];            // 실제 공급 데이터가 있어 효과를 계산하는 용도
  const COLOR = { parking: "#4A7BB7", shelter: "#3E9B5F" };
  const DEFAULT_BUDGET = { parking: 12000, shelter: 8000 }; // 구 정비 계획(RE:ZIP 추천)과 겹침을 볼 때 쓰는 예산
  const LOW = 20;                                 // 이보다 적으면 공공용지 효과가 작다고 본다
  const ORD = {
    public: "대구광역시 빈집 및 소규모주택 정비 조례 제31조제1항제7호: 빈집 철거 후 1년 이상 공공용지(공용주차장·쉼터·운동시설·공용텃밭·녹지공간 등)로 제공하기로 소유자가 동의서를 제출한 빈집 정비비용을 보조할 수 있다.",
    remodel: "같은 조 제1항제8호: 빈집을 수리·리모델링하여 주변 시세의 반값에 3년 이상 주거공간·창작공간·공동이용시설 등으로 임대하도록 소유자가 동의한 빈집의 개량비용을 보조할 수 있다.",
    rule: "같은 조 제4항: 동의 내용을 이행하지 않으면 지원금을 환수한다. 제5항: 지원기준·방법은 시장이 따로 정한다.",
  };
  const $ = (id) => document.getElementById(id);
  const ko = (v) => Math.round(v).toLocaleString("ko-KR");
  const m10 = (d) => ko(Math.round(d / 10) * 10) + "m";
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---------------- 좌표 ----------------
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

  const state = { dong: null, pin: null, vb: { x: 0, y: 0, w: W, h: H }, res: null };

  // ---------------- 계산 ----------------
  function evaluate(ll) {
    const out = {};
    for (const t of USES) {
      const s = T[t], r = s.radius, dem = s.target;
      const planned = N.runs[t][DEFAULT_BUDGET[t]][2].picks;
      let newly = 0, overlap = 0;
      for (const c of N.cells) {
        if (distM(c.lonlat, ll) > r || !(c.o ? c.o[t] === 1 : c.g[t] > 0.5)) continue; // 지금 이용권 밖인 격자만
        newly += c[dem];
        if (planned.some((p) => distM(p.lonlat, c.lonlat) <= r)) overlap += c[dem]; // 구 계획 위치와 겹치는 주민
      }
      const near = N.supply[t].map((f) => ({ name: f.name, d: distM(f.lonlat, ll) })).sort((a, b) => a.d - b.d)[0];
      const plan = planned.map((p) => ({ dong: p.dong, d: distM(p.lonlat, ll) })).sort((a, b) => a.d - b.d)[0];
      out[t] = { newly: Math.round(newly), overlap: Math.round(overlap), net: Math.round(newly - overlap), near, plan, already: near && near.d <= r };
    }
    const around = (r, f) => N.cells.filter((c) => distM(c.lonlat, ll) <= r).reduce((s, c) => s + f(c), 0);
    const nearest = N.cells.reduce((b, c) => (distM(c.lonlat, ll) < distM(b.lonlat, ll) ? c : b));
    const pop500 = around(500, (c) => c.pop), old500 = around(500, (c) => c.pop65);
    return {
      uses: out, dong: nearest.dong, inside: distM(nearest.lonlat, ll) < 90,
      pop300: Math.round(around(300, (c) => c.pop)), oldShare: pop500 ? Math.round(old500 / pop500 * 100) : 0,
      vac300: Math.round(around(300, (c) => c.vac) * 10) / 10,
    };
  }

  // ---------------- 결과 ----------------
  function render() {
    const R = state.res;
    if (!R) return;
    if (!R.inside) { $("result").innerHTML = `<h2>추천 결과</h2><p class="big">남구 밖입니다. 남구 안을 눌러 주세요.</p>`; return; }
    const ranked = USES.map((t) => ({ t, ...R.uses[t] })).sort((a, b) => b.net - a.net);
    const best = ranked[0];
    const low = best.net < LOW;
    const head = low
      ? `<p class="big">이 자리는 주변에 주차장·공원이 이미 가까워, 공공용지로 바꿔도 새로 혜택을 보는 주민이 많지 않습니다.</p>
         <p class="hint">리모델링 후 주거·창작공간·공동이용시설로 임대하는 방식(조례 제31조제1항제8호)을 검토해 보세요.</p>`
      : `<p class="big">이 빈집은 <b>${T[best.t].label}</b>(으)로 바꾸면 가장 도움이 됩니다. 직선 ${T[best.t].radius}m 안에 ${T[best.t].label}이(가) 없던 ${T[best.t].target_label} <b>${ko(best.net)}명</b>이 새로 이용할 수 있게 됩니다.</p>`;
    const cards = ranked.map((u, i) => {
      const s = T[u.t];
      const lines = [
        u.near ? `이 자리에서 가장 가까운 기존 ${s.label}: ${esc(u.near.name)} (약 ${m10(u.near.d)})` : `동네에 기존 ${s.label}이(가) 없습니다`,
        u.net > 0 ? `빈집 주변 ${s.radius}m 안에 살지만 지금은 ${s.label}이(가) 직선 ${s.radius}m 밖인 ${s.target_label} 수` : `빈집 주변 주민은 이미 직선 ${s.radius}m 안에 ${s.label}이(가) 있습니다`,
        u.overlap > 0 ? `<span class="warn">구 정비 계획 위치(${esc(u.plan.dong)}, 약 ${m10(u.plan.d)})와 이용권이 겹쳐 ${ko(u.overlap)}명은 중복입니다. 위 숫자는 중복을 뺀 값입니다.</span>` : "",
        `예상 정비비 ${ko(s.cost)}만원 (가정) · 철거 후 1년 이상 공공용지로 제공 (조례 제31조제1항제7호)`,
      ].filter(Boolean);
      return `<div class="use ${i === 0 && !low ? "rec" : ""}">
        <div class="top"><b><span class="sw" style="background:${COLOR[u.t]}"></span> ${s.label}${i === 0 && !low ? '<span class="tag ok">추천</span>' : ""}</b>
          <span class="n">${ko(u.net)}<span class="unit">명 새로 이용</span></span></div>
        <div class="hint" style="margin-top:2px">대상: ${s.target_label} · 직선 ${s.radius}m 이내</div>
        <ul>${lines.map((l) => `<li>${l}</li>`).join("")}</ul></div>`;
    }).join("");
    $("result").innerHTML = `
      <h2>추천 결과 · ${esc(R.dong)}</h2>
      ${head}
      <div class="kpis">
        <div class="kpi"><div class="k">반경 300m 인구</div><div class="v">${ko(R.pop300)}명</div></div>
        <div class="kpi"><div class="k">반경 500m 65세 이상</div><div class="v">${R.oldShare}%</div></div>
        <div class="kpi"><div class="k">반경 300m 추정 빈집</div><div class="v">${R.vac300}호</div></div>
      </div>
      <div class="uses">${cards}</div>
      <div class="ref"><b>그 밖에 가능한 용도</b> <span class="hint">(시설 위치 데이터가 없어 효과는 계산하지 않음)</span>
        <ul><li>운동시설·공용텃밭·녹지공간: 철거 후 1년 이상 공공용지 (제31조제1항제7호)</li>
            <li>주거·창작공간·공동이용시설(공동작업방·공동회의실 등): 리모델링 후 반값 임대 3년 이상 (제31조제1항제8호, 제29조)</li></ul>
        <div class="hint">지원 금액·기준은 시장이 따로 정합니다 (제31조제5항). 동의 내용을 지키지 않으면 지원금을 돌려줘야 합니다 (제4항).</div>
      </div>
      ${(() => { const g = N.dongTable.find((x) => x.dong === R.dong); if (!g) return ""; return `<div class="ref"><b>${esc(R.dong)} 빈집 등급</b> <span class="hint">(남구 동별 빈집 현황 2025.6.1, 1등급 상태 양호 → 3등급 불량)</span>
        <div class="gbar" style="height:10px;margin-top:6px"><i style="width:${(g.g1 / g.vacant * 100).toFixed(0)}%;background:#7FB685"></i><i style="width:${(g.g2 / g.vacant * 100).toFixed(0)}%;background:#E3B04B"></i><i style="width:${(g.g3 / g.vacant * 100).toFixed(0)}%;background:#C8553D"></i></div>
        <div class="hint">1등급 ${g.g1}호 · 2등급 ${g.g2}호 · 3등급 ${g.g3}호 (총 ${g.vacant}호). 내 빈집의 등급은 남구청 실태조사 결과로 확인하세요. 3등급(불량)은 철거 후 공공용지, 1·2등급은 리모델링 활용도 검토할 수 있습니다.</div></div>`; })()}
      <div class="lawref"><b>근거 조례 원문</b>
        <a href="https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq=2181447" target="_blank" rel="noopener">대구광역시 빈집 및 소규모주택 정비 조례</a> (2026.10.30 시행본, 제31조)
        · <a href="https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq=1578305" target="_blank" rel="noopener">남구 빈집 정비 및 활용에 관한 조례</a> (2021.3.10 시행)</div>
      <div class="ai" id="aiBox" hidden>
        <h2 style="margin-top:16px">AI 설명 <span class="hint" style="font-weight:normal">위 계산 결과와 조례 원문만 근거로 씁니다</span></h2>
        <div class="ai-actions"><button class="btn primary" id="aiExplain">AI 활용 설명</button><button class="btn primary" id="aiLetter">소유자 안내문 초안</button></div>
        <div id="aiStatus" class="hint" role="status"></div>
        <div id="aiOut" class="ai-out" hidden></div>
        <button class="btn" id="aiCopy" hidden style="margin-top:8px">복사</button>
      </div>
      <p class="hint" id="aiOff">AI 설명은 claude.ai에서 열거나, 배포 서버에 AI 키가 설정되어 있으면 나타납니다.</p>`;
    bindAI();
  }

  // ---------------- 지도 ----------------
  function draw() {
    const vb = state.vb, k = vb.w / W;                       // 확대해도 표시 크기가 일정하도록
    const z = Math.max(1, Math.min(2, 600 / Math.max(1, $("map").clientWidth || 600))) * k;
    const half = N.cell_m * scale / 2;
    const maxPop = Math.max(...N.cells.map((c) => c.pop));
    const cells = N.cells.map((c) => { if (c.pop < 3) return ""; const [x, y] = P(c.lonlat);
      return `<rect x="${(x - half).toFixed(1)}" y="${(y - half).toFixed(1)}" width="${(2 * half).toFixed(1)}" height="${(2 * half).toFixed(1)}" fill="#31577D" fill-opacity="${(0.05 + 0.35 * Math.sqrt(c.pop / maxPop)).toFixed(2)}"/>`; }).join("");
    const dongs = N.dongs.map((d) => `<path d="${path(d.geometry)}" fill="${d.name === state.dong ? "#FFFFFF" : "#EEF3F8"}" stroke="#fff" stroke-width="${2 * k}"/>`).join("");
    const outline = N.dongs.map((d) => `<path d="${path(d.geometry)}" fill="none" stroke="#31577D" stroke-opacity="${d.name === state.dong ? 0.9 : 0.4}" stroke-width="${(d.name === state.dong ? 2 : 1) * k}"/>`).join("");
    const names = N.dongs.map((d) => { const r = rings(d.geometry)[0][0]; const [x, y] = P([r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length]);
      return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" font-size="${(11 * z).toFixed(1)}" fill="#253344" stroke="#fff" stroke-width="${(3 * z).toFixed(1)}" paint-order="stroke">${esc(d.name)}</text>`; }).join("");
    const plan = USES.flatMap((t) => N.runs[t][DEFAULT_BUDGET[t]][2].picks).map((p) => { const [x, y] = P(p.lonlat); return `<circle cx="${x}" cy="${y}" r="${4 * z}" fill="#8A97A6" stroke="#fff" stroke-width="${1.5 * z}"/>`; }).join("");
    const sup = N.supply.parking.map((f) => { const [x, y] = P(f.lonlat); return `<rect x="${x - 4 * z}" y="${y - 4 * z}" width="${8 * z}" height="${8 * z}" fill="#fff" stroke="#4A7BB7" stroke-width="${2.5 * z}"><title>${esc(f.name)}</title></rect>`; }).join("")
      + N.supply.shelter.map((f) => { const [x, y] = P(f.lonlat); return `<circle cx="${x}" cy="${y}" r="${4.5 * z}" fill="#fff" stroke="#3E9B5F" stroke-width="${2.5 * z}"><title>${esc(f.name)}</title></circle>`; }).join("");
    let pin = "";
    if (state.pin) {
      const [x, y] = P(state.pin);
      const best = state.res && state.res.inside ? USES.map((t) => ({ t, ...state.res.uses[t] })).sort((a, b) => b.net - a.net)[0] : null;
      if (best && best.net >= LOW) pin += `<circle cx="${x}" cy="${y}" r="${(T[best.t].radius * scale).toFixed(1)}" fill="${COLOR[best.t]}" fill-opacity=".12" stroke="${COLOR[best.t]}" stroke-width="${2 * k}" stroke-dasharray="${6 * k} ${5 * k}"/>`;
      const s = 10 * z;
      pin += `<path d="M${x},${y - s * 1.1} L${x + s},${y} L${x + s * .7},${y} L${x + s * .7},${y + s * .9} L${x - s * .7},${y + s * .9} L${x - s * .7},${y} L${x - s},${y} Z" fill="#E0453A" stroke="#fff" stroke-width="${2 * z}"/>`;
    }
    const svg = $("map");
    svg.setAttribute("viewBox", `${vb.x.toFixed(1)} ${vb.y.toFixed(1)} ${vb.w.toFixed(1)} ${vb.h.toFixed(1)}`);
    svg.innerHTML = dongs + cells + outline + plan + sup + pin + names;
    $("mapTitle").textContent = state.dong ? "확대해서 보는 중" : "대구 남구";
  }

  function zoomTo(name) {
    state.dong = name || null;
    if (!name) { state.vb = { x: 0, y: 0, w: W, h: H }; draw(); return; }
    const d = N.dongs.find((x) => x.name === name);
    const pts = rings(d.geometry).flatMap((p) => p[0]).map(P);
    let x0 = Math.min(...pts.map((p) => p[0])), x1 = Math.max(...pts.map((p) => p[0]));
    let y0 = Math.min(...pts.map((p) => p[1])), y1 = Math.max(...pts.map((p) => p[1]));
    const pad = 30; x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
    let w = x1 - x0, h = y1 - y0;                             // 화면 비율(600:560)에 맞춘다
    if (w / h > W / H) { const nh = w * H / W; y0 -= (nh - h) / 2; h = nh; } else { const nw = h * W / H; x0 -= (nw - w) / 2; w = nw; }
    state.vb = { x: x0, y: y0, w, h };
    draw();
  }

  function setPin(ll) {
    state.pin = ll;
    state.res = evaluate(ll);
    if (state.res.inside && state.res.dong !== state.dong) { $("dong").value = state.res.dong; zoomTo(state.res.dong); } else draw();
    render();
    if (matchMedia("(max-width:760px)").matches) {
      const top = $("result").getBoundingClientRect().top;
      if (top > innerHeight * 0.6) scrollBy({ top: top - innerHeight * 0.3, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
  }

  // ---------------- 입력 ----------------
  $("dong").innerHTML = `<option value="">동 선택 (남구 전체)</option>` + N.dongs.map((d) => `<option>${esc(d.name)}</option>`).join("");
  $("dong").addEventListener("change", (e) => zoomTo(e.target.value));
  $("map").addEventListener("click", (e) => {
    const svg = $("map"), pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    setPin(unP(p.x, p.y));
  });
  async function search() {
    const q = $("addr").value.trim(); if (!q) return;
    $("addrMsg").textContent = "찾는 중…";
    try {
      const url = "https://nominatim.openstreetmap.org/search?" + new URLSearchParams({
        q: q.includes("대구") ? q : "대구 남구 " + q, format: "jsonv2", limit: "1", countrycodes: "kr",
        viewbox: `${lon0},${lat1},${lon1},${lat0}`, bounded: "1" });
      const r = await fetch(url, { headers: { "Accept-Language": "ko" } });
      const js = await r.json();
      if (!js.length) { $("addrMsg").textContent = "찾지 못했습니다. 지도에서 위치를 눌러 주세요."; return; }
      $("addrMsg").textContent = "찾은 위치: " + js[0].display_name.split(",").slice(0, 3).join(",");
      setPin([+js[0].lon, +js[0].lat]);
    } catch (e) {
      $("addrMsg").textContent = "이 화면에서는 주소 검색을 쓸 수 없습니다. 동을 고른 뒤 지도에서 위치를 눌러 주세요.";
    }
  }
  $("addrBtn").addEventListener("click", search);
  $("addr").addEventListener("keydown", (e) => { if (e.key === "Enter") search(); });
  let lastW = 0;
  new ResizeObserver(() => { const w = $("map").clientWidth; if (Math.abs(w - lastW) > 20) { lastW = w; draw(); } }).observe($("map"));

  // ---------------- AI (ai-client.js: claude.ai는 Claude, 배포 서버는 Gemini) ----------------
  function payload() {
    const R = state.res;
    return {
      빈집위치: { 지역: "대구광역시 남구", 동: R.dong },
      주변: { 반경300m인구: R.pop300, 반경500m_65세이상비율_퍼센트: R.oldShare, 반경300m추정빈집: R.vac300 },
      용도별효과: USES.map((t) => { const u = R.uses[t], s = T[t]; return {
        용도: s.label, 대상: s.target_label, 이용반경_직선_m: s.radius, 새로이용가능인구_중복제외: u.net, 구정비계획과겹치는인구: u.overlap,
        가장가까운기존시설: u.near ? { 이름: u.near.name, 거리_m: Math.round(u.near.d / 10) * 10, 이미이용권안: u.already } : null,
        예상정비비_만원_가정: s.cost }; }),
      공공용지효과가작은기준_명: LOW,
      계산하지않은용도: ["운동시설·공용텃밭·녹지공간 (공공용지)", "주거·창작공간·공동이용시설 (리모델링 후 반값 임대)"],
      한계: ["거리는 직선 거리", "정비비는 가정값", "65세 이상 인구와 구역별 빈집은 추정치"],
      조례근거: [ORD.public, ORD.remodel, ORD.rule],
    };
  }  let aiMode = null, busy = false;
  if (window.RezipAI) window.RezipAI.ready.then((m) => { aiMode = m; bindAI(); });
  function bindAI() {
    const box = $("aiBox"); if (!box) return;
    box.hidden = !aiMode; $("aiOff").hidden = !!aiMode;
    if (!aiMode || box.dataset.bound) return;
    box.dataset.bound = "1";
    $("aiExplain").addEventListener("click", () => ask("explain"));
    $("aiLetter").addEventListener("click", () => ask("letter"));
    $("aiCopy").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText($("aiOut").textContent); $("aiCopy").textContent = "복사됨"; setTimeout(() => ($("aiCopy").textContent = "복사"), 1500); }
      catch (e) { $("aiCopy").textContent = "복사 안 됨"; }
    });
  }
  async function ask(kind) {
    const AI = window.RezipAI;
    if (!AI || !aiMode || busy || !state.res) return;
    busy = true; $("aiExplain").disabled = $("aiLetter").disabled = true; $("aiCopy").hidden = true;
    const data = payload(), out = $("aiOut");
    out.hidden = false; out.textContent = ""; $("aiStatus").textContent = "AI가 작성하는 중입니다…";
    try {
      const res = await AI.ask("house." + kind, data, ({ text }) => { out.textContent = text; });
      const bad = AI.unsupported(res.text, data);
      if (bad.length) { out.textContent = ""; out.hidden = true; $("aiStatus").innerHTML = `<span class="ai-bad">근거 없는 숫자(${bad.slice(0, 5).map(esc).join(", ")})가 있어 폐기했습니다.</span> 다시 시도해 주세요.`; }
      else { out.textContent = res.text; $("aiStatus").innerHTML = `<span class="ai-ok">숫자 검증 통과</span> · 작성: ${esc(res.by)} · 모든 숫자가 계산 결과와 일치합니다${res.truncated ? " (일부 잘림)" : ""}.`; $("aiCopy").hidden = false; }
    } catch (e) {
      out.hidden = !out.textContent;
      $("aiStatus").textContent = (e && e.code === "rate_limited") ? "요청이 많습니다. 잠시 후 다시 시도해 주세요." : (e && e.message) || "AI 응답을 받지 못했습니다.";
      if (e && e.code === "not_granted") { aiMode = null; bindAI(); }
    } finally { busy = false; if ($("aiExplain")) $("aiExplain").disabled = $("aiLetter").disabled = false; }
  }

  $("sources").innerHTML = "출처: " + N.sources.map(esc).join(" · ");
  draw();
}
