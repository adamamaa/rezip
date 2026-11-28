// 시작 페이지: 대표 숫자 한 줄 + 남구 현황 카드 3개 (빈집 등급, 시설 접근 비율, 시설에서 먼 주민 상위 동)
(function () {
  "use strict";
  const M = window.RezipMap, N = M.N, T = N.types, { ko, esc } = M;
  const DEFAULT_BUDGET = { parking: 12000, shelter: 8000 };
  const $ = (id) => document.getElementById(id);
  const RUN = Object.fromEntries(Object.keys(T).map((t) => [t, N.runs[t][DEFAULT_BUDGET[t]][2]]));
  const COV = Object.fromEntries(Object.keys(T).map((t) => [t, M.coveredBy(RUN[t].picks, T[t].radius)]));
  const pct = (v) => (Math.round(v * 1000) / 10).toFixed(1);
  const G = ["#0676DD", "#36C5C0", "#F2A93B"];

  // 동별: 수요 인구, 이용권 밖(정비 전), 정비 후
  const AGG = {};
  for (const t in T) {
    const tg = T[t].target, a = (AGG[t] = {});
    N.cells.forEach((c, i) => {
      const d = (a[c.dong] = a[c.dong] || { tot: 0, out: 0, after: 0 });
      d.tot += c[tg]; if (M.isOut(c, t)) { d.out += c[tg]; if (!COV[t][i]) d.after += c[tg]; }
    });
  }
  const all = (t) => Object.values(AGG[t]).reduce((s, d) => ({ tot: s.tot + d.tot, out: s.out + d.out, after: s.after + d.after }), { tot: 0, out: 0, after: 0 });

  // 첫 화면 숫자 한 줄
  (function () {
    const t = "shelter", s = T[t], A = all(t);
    $("stat").innerHTML = `후보구역 ${RUN[t].picks.length}곳 정비 시 ${esc(s.label)}이 직선 ${s.radius}m 안인 65세 이상 <b>${pct(1 - A.out / A.tot)}%</b> → <b class="to">${pct(1 - A.after / A.tot)}%</b> ${window.RezipInfo ? RezipInfo.button("coverage") : ""}`;
  })();

  // 숫자 올라가는 움직임
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function count(el, to, dec = 0, suffix = "") {
    if (reduce) { el.textContent = (dec ? to.toFixed(dec) : ko(to)) + suffix; return; }
    const t0 = performance.now(), from = 0, dur = 900;
    const step = (now) => { const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3), v = from + (to - from) * e;
      el.textContent = (dec ? v.toFixed(dec) : ko(v)) + suffix; if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  const state = { dong: "", type: "shelter" };
  $("fDong").innerHTML = `<option value="">남구 전체</option>` + [...N.dongTable].map((r) => r.dong).sort((a, b) => a.localeCompare(b, "ko")).map((d) => `<option>${esc(d)}</option>`).join("");
  $("fDong").addEventListener("change", (e) => { state.dong = e.target.value; render(true); });
  $("fType").addEventListener("change", (e) => { state.type = e.target.value; render(true); });

  function render(animate) {
    const t = state.type, s = T[t], d = state.dong;
    // ① 빈집 등급
    const rows = d ? [M.dongRow(d)] : N.dongTable;
    const g = [0, 1, 2].map((k) => rows.reduce((a, r) => a + r["g" + (k + 1)], 0)), tot = g[0] + g[1] + g[2];
    let acc = 0; const stops = g.map((v, k) => { const a = acc; acc += v / tot * 100; return `${G[k]} ${a.toFixed(1)}% ${acc.toFixed(1)}%`; });
    $("pie").style.background = `conic-gradient(${stops.join(",")})`;
    $("pie").setAttribute("aria-label", `빈집 ${tot}호: 1등급 ${g[0]}, 2등급 ${g[1]}, 3등급 ${g[2]}`);
    $("pieKv").innerHTML = `<tr><td>${d ? esc(d) : "남구 전체"}</td><td><span data-n="${tot}">${tot}</span> 호</td></tr>`
      + ["1등급 (양호)", "2등급", "3등급 (불량)"].map((l, k) => `<tr><td><span class="dot" style="background:${G[k]}"></span>${l}</td><td>${g[k]} 호</td></tr>`).join("")
      + (d ? `<tr class="sep"><td>남구 전체</td><td>${N.dongTable.reduce((a, r) => a + r.vacant, 0)} 호</td></tr>` : `<tr class="sep"><td>빈집 가장 많은 동</td><td>${esc([...N.dongTable].sort((a, b) => b.vacant - a.vacant)[0].dong)}</td></tr>`);
    // ② 시설 접근 비율 (지금 → 정비 후)
    const A = d ? AGG[t][d] : { ...all(t) }; if (!d) A.after = A.out - RUN[t].newly;   // 남구 전체는 엔진 값과 같게
    const before = 1 - A.out / A.tot, after = 1 - A.after / A.tot;
    $("covTitle").textContent = `${s.label} 접근 비율`;
    $("covSub").textContent = `직선 ${s.radius}m · ${s.target_label}`;
    $("kpi3").innerHTML = `<div class="side">지금<b>${pct(before)}%</b></div>
      <div class="mid">정비 후<b><span id="kAfter">${pct(after)}</span><small>%</small></b></div>
      <div class="side">새로 들어옴<b>+${ko(A.out - A.after)}명</b></div>`;
    $("covKv").innerHTML = `<tr><td>${d ? esc(d) : "남구"} ${esc(s.target_label)}</td><td>${ko(A.tot)} 명</td></tr><tr><td>정비 후에도 먼 주민</td><td>${ko(A.after)} 명</td></tr>`;
    // ③ 시설에서 먼 주민 상위 5개 동
    const top = Object.entries(AGG[t]).map(([dong, v]) => ({ dong, out: v.out })).sort((a, b) => b.out - a.out).slice(0, 5), max = top[0].out || 1;
    $("barTitle").textContent = `${s.label}에서 먼 ${s.target_label}`;
    $("bars").innerHTML = top.map((r) => `<div class="r"><span>${esc(r.dong)}</span><span class="t"><i data-w="${(r.out / max * 100).toFixed(1)}" style="${r.dong === d ? "background:#D3166F" : ""}"></i></span><b>${ko(r.out)}명</b></div>`).join("");
    requestAnimationFrame(() => document.querySelectorAll("#bars i").forEach((i) => (i.style.width = i.dataset.w + "%")));
    if (animate) { count($("kAfter"), after * 100, 1); const n = document.querySelector("[data-n]"); if (n) count(n, tot); }
  }

  // 현황 카드가 화면에 들어오면 떠오르며 나타남
  render(false);
  const cards = document.querySelectorAll(".stat-card");
  if ("IntersectionObserver" in window) {
    let first = true;
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); if (first) { first = false; render(true); } io.unobserve(e.target); } }), { threshold: 0.25 });
    cards.forEach((c) => io.observe(c));
  } else cards.forEach((c) => c.classList.add("in"));

  // 히어로 숫자 올라가기
  setTimeout(() => document.querySelectorAll(".facts [data-count]").forEach((el) => count(el, +el.dataset.count)), 1100);
  $("sources").textContent = "출처: " + N.sources.join(" · ");
})();
