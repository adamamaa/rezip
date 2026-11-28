// 앱 화면 공통 동작: 단계 상자, 왼쪽 패널 접기, 분석 결과 서랍, 첫 방문 안내창, 사용법 둘러보기.
// 페이지마다 <body data-intro-key="..." data-intro-title="..." data-intro-text="..."> 로 안내 내용을 정한다.
(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // 단계 상자: 누르면 그 단계 내용만 보인다
  function step(n) {
    $$(".stepper [data-step]").forEach((b) => { const on = b.dataset.step === String(n); b.classList.toggle("on", on); b.setAttribute("aria-selected", String(on)); if (+b.dataset.step < +n) b.classList.add("done"); });
    $$(".step-body[data-step]").forEach((s) => s.classList.toggle("on", s.dataset.step === String(n)));
  }
  $$(".stepper [data-step]").forEach((b) => b.addEventListener("click", () => step(b.dataset.step)));
  $$("[data-next]").forEach((b) => b.addEventListener("click", () => step(b.dataset.next)));
  if ($(".stepper [data-step]")) step($(".stepper [data-step]").dataset.step);

  // 왼쪽 패널 접기
  const tog = $(".lnb-toggle");
  if (tog) tog.addEventListener("click", () => {
    document.body.classList.toggle("lnb-off");
    tog.setAttribute("aria-expanded", String(!document.body.classList.contains("lnb-off")));
    setTimeout(() => dispatchEvent(new Event("resize")), 400);
  });

  // 분석 결과 서랍
  const drawer = $("#drawer"), dim = $("#dim");
  function openDrawer() {
    if (!drawer) return;
    drawer.classList.add("open"); drawer.setAttribute("aria-hidden", "false"); document.body.classList.add("drawer-on");
    if (dim && matchMedia("(max-width:900px)").matches) dim.classList.add("on");
    $$("[data-open-drawer]").forEach((b) => b.classList.remove("pulse"));
    setTimeout(() => dispatchEvent(new Event("resize")), 420);
  }
  function closeDrawer() { if (!drawer) return; drawer.classList.remove("open"); document.body.classList.remove("drawer-on"); drawer.setAttribute("aria-hidden", "true"); if (dim) dim.classList.remove("on"); }
  $$("[data-open-drawer]").forEach((b) => b.addEventListener("click", openDrawer));
  if (drawer) { const x = $(".drawer-head .x", drawer); if (x) x.addEventListener("click", closeDrawer); }
  if (dim) dim.addEventListener("click", closeDrawer);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$(".modal-back") && !$(".tour-tip")) closeDrawer(); });

  // 사용법 둘러보기: data-tour="순서" data-tour-title data-tour-text 가 붙은 요소를 차례로 비춘다
  function tour() {
    const items = $$("[data-tour]").filter((el) => el.offsetParent !== null).sort((a, b) => a.dataset.tour - b.dataset.tour);
    if (!items.length) return;
    let k = 0;
    const spot = document.createElement("div"); spot.className = "tour-spot";
    const tip = document.createElement("div"); tip.className = "tour-tip"; tip.setAttribute("role", "dialog");
    document.body.append(spot, tip);
    const end = () => { spot.remove(); tip.remove(); document.removeEventListener("keydown", key); };
    const key = (e) => { if (e.key === "Escape") end(); if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); };
    document.addEventListener("keydown", key);
    function show() {
      const el = items[k]; el.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
      const r = el.getBoundingClientRect(), pad = 6;
      Object.assign(spot.style, { left: r.left - pad + "px", top: r.top - pad + "px", width: r.width + pad * 2 + "px", height: r.height + pad * 2 + "px" });
      tip.innerHTML = `<b>${el.dataset.tourTitle || ""}</b>${el.dataset.tourText || ""}<div class="acts"><span>${k + 1} / ${items.length}</span>${k ? '<button type="button" data-a="-1">이전</button>' : ""}<button type="button" class="blue" data-a="1">${k === items.length - 1 ? "시작하기" : "다음"}</button></div>`;
      const tw = 280, th = tip.offsetHeight || 150;
      let left = r.right + 14, top = r.top;
      if (left + tw > innerWidth - 8) left = Math.max(8, r.left - tw - 14);
      if (left < 8 || (r.width > innerWidth * 0.5)) { left = Math.min(Math.max(8, r.left), innerWidth - tw - 8); top = r.bottom + 12; }
      if (top + th > innerHeight - 8) top = Math.max(8, r.top - th - 12);
      Object.assign(tip.style, { left: left + "px", top: top + "px" });
      tip.querySelectorAll("[data-a]").forEach((b) => b.addEventListener("click", () => go(+b.dataset.a)));
      tip.querySelector(".blue").focus();
    }
    function go(d) { k += d; if (k >= items.length) return end(); if (k < 0) k = 0; show(); }
    show();
  }

  // 첫 방문 안내창
  function intro(force) {
    const b = document.body, key = "rezip_intro_" + (b.dataset.introKey || "page");
    if (!force) { try { if (localStorage.getItem(key)) return; } catch (e) { /* 저장소를 못 쓰면 매번 보인다 */ } }
    if (!b.dataset.introTitle) return;
    const back = document.createElement("div"); back.className = "modal-back";
    back.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="introT"><h2 id="introT">${b.dataset.introTitle}</h2><p>${b.dataset.introText}</p>
      <div class="acts"><button type="button" class="gray">닫기</button><button type="button" class="blue">사용법 둘러보기</button></div>
      <label><input type="checkbox"> 다시 보지 않기</label></div>`;
    document.body.appendChild(back);
    const done = () => { if (back.querySelector("input").checked) { try { localStorage.setItem(key, "1"); } catch (e) { /* 무시 */ } } back.remove(); };
    back.querySelector(".gray").addEventListener("click", done);
    back.querySelector(".blue").addEventListener("click", () => { done(); setTimeout(tour, 150); });
    back.addEventListener("click", (e) => { if (e.target === back) done(); });
    back.querySelector(".blue").focus();
  }
  $$("[data-intro-open]").forEach((b) => b.addEventListener("click", () => intro(true)));
  $$("[data-tour-open]").forEach((b) => b.addEventListener("click", tour));
  if (!/[?&]nointro/.test(location.search)) setTimeout(() => intro(false), 300);

  window.RezipShell = { openDrawer, closeDrawer, step, tour, intro };
})();
