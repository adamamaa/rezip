// "?" 버튼을 누르면 그 숫자가 무엇인지, 어떻게 계산했는지 보여 주는 작은 설명 창.
// 사용: <button class="info-btn" data-info="coverage" type="button" aria-label="계산 방법">?</button>
// 동적으로 그린 버튼도 동작하도록 문서 전체에서 클릭을 받는다.
(function () {
  "use strict";
  const INFO = {
    coverage: ["이용권 안 비율", "수요 인구(쉼터: 65세 이상, 주차장: 전체 주민) 중 가장 가까운 기존 시설까지 직선 거리가 이용권(쉼터 500m, 주차장 300m) 안인 사람의 비율입니다. 정비 후는 선택한 방식이 고른 후보구역을 더해 다시 센 값입니다. 인구는 SGIS 2024 집계구 인구를 100m 격자에 고르게 나눈 추정치입니다."],
    newly: ["새로 이용권에 들어온 주민", "지금은 이용권 밖에 살다가, 정비한 후보구역의 직선 반경 안에 새로 들어오는 수요 인구입니다. 여러 후보구역의 반경이 겹쳐도 같은 주민은 한 번만 셉니다."],
    methods: ["세 방식의 차이", "ⓐ 빈집이 많은 동부터 1곳씩 고릅니다. ⓑ 위치마다 효과를 따로 계산해 큰 순서로 고릅니다(겹침 무시). RE:ZIP은 겹치는 주민을 빼고 전체 효과가 가장 큰 조합을 정수계획(Google OR-Tools)으로 계산하며, 표준 도구(pysal/spopt)로 같은 결과를 확인했습니다."],
    candidate: ["우선 조사 후보구역", "실제 빈집 위치가 아닙니다. 동별 빈집 수를 단독주택 분포로 나눠, 빈집이 0.3호 이상 있을 것으로 추정되는 100m 격자입니다. 현장에서 빈집과 소유자를 확인해야 합니다."],
    house: ["새로 이용할 수 있는 주민", "빈집 위치에서 직선 반경 안에 살면서, 지금은 가장 가까운 기존 시설이 반경 밖인 수요 인구입니다. 구 전체 추천 위치(RE:ZIP)와 반경이 겹치는 주민은 뺀 값입니다."],
    cost: ["정비비 (가정값)", "주차장 1곳 2,700만원, 쉼터 1곳 1,700만원은 근거 있는 실적이 아니라 가정값입니다. 보도된 철거 지원 상한(1곳 최대 3천만원) 아래로 정했고, 남구청 실제 사업비로 바꿔야 합니다."],
    town: ["있어요 · 정비하면 생겨요 · 멀어요", "우리 집에서 가장 가까운 기존 시설까지 직선 거리가 반경(주차장 300m, 쉼터 500m) 안이면 '있어요', 밖이지만 RE:ZIP 추천 위치가 반경 안이면 '추천대로 정비하면 생겨요', 둘 다 아니면 '멀어요'입니다. 실제 걷는 거리는 더 깁니다."],
  };
  const css = `.info-btn{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;border:1px solid #9FB3C8;background:#fff;color:#31577D;font:700 12px/1 inherit;font-family:inherit;cursor:pointer;vertical-align:2px;margin-left:4px;padding:0;flex:none}
  .info-btn:hover,.info-btn:focus-visible{background:#31577D;color:#fff;border-color:#31577D;outline:none}
  .info-pop{position:absolute;z-index:40;max-width:320px;background:#fff;border:1px solid #C9D3DE;border-radius:10px;box-shadow:0 10px 28px rgba(37,51,68,.22);padding:12px 14px;font-size:13px;line-height:1.6;color:#253344}
  .info-pop b{display:block;margin-bottom:4px;font-size:14px}
  .info-pop button{position:absolute;top:4px;right:6px;border:0;background:none;font-size:18px;color:#5B6878;cursor:pointer;width:28px;height:28px}`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
  let pop = null, owner = null;
  const close = () => { if (pop) { pop.remove(); pop = null; if (owner) owner.setAttribute("aria-expanded", "false"); owner = null; } };
  function open(btn) {
    const it = INFO[btn.dataset.info]; if (!it) return;
    close(); owner = btn; btn.setAttribute("aria-expanded", "true");
    pop = document.createElement("div"); pop.className = "info-pop"; pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", it[0]);
    pop.innerHTML = `<b>${it[0]}</b>${it[1]}<button type="button" aria-label="닫기">×</button>`;
    document.body.appendChild(pop);
    const r = btn.getBoundingClientRect(), w = Math.min(320, innerWidth - 24);
    pop.style.width = w + "px";
    pop.style.left = Math.max(12, Math.min(r.left + scrollX - 20, scrollX + innerWidth - w - 12)) + "px";
    pop.style.top = (r.bottom + scrollY + 8) + "px";
    pop.querySelector("button").addEventListener("click", () => { const o = owner; close(); o && o.focus(); });
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest(".info-btn");
    if (b) { e.preventDefault(); e.stopPropagation(); if (owner === b) close(); else open(b); return; }
    if (pop && !pop.contains(e.target)) close();
  }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && pop) { const o = owner; close(); o && o.focus(); } });
  window.RezipInfo = { button: (key, label) => `<button type="button" class="info-btn" data-info="${key}" aria-label="${label || "계산 방법 보기"}" aria-expanded="false">?</button>` };
})();
