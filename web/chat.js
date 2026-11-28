// 빈집 조례 도우미: 화면 오른쪽 아래 챗봇.
//  - Vercel(서버에 GEMINI_API_KEY 있음): /api/chat 이 관련 조문을 찾아 그 조문만 근거로 AI가 답한다.
//  - 키가 없거나 API가 없는 곳(정적 서버 등): 브라우저에서 관련 조문만 찾아 보여 준다.
// 페이지에 <script src="chat.js" defer></script> 한 줄이면 된다.
(function () {
  "use strict";
  const BASE = (document.currentScript && document.currentScript.src || location.href).replace(/[^/]*(\?.*)?$/, "");
  const SUGGEST = [
    "빈집을 주차장으로 내주면 지원받을 수 있나요?",
    "리모델링 지원을 받으면 어떤 의무가 있나요?",
    "지원금을 돌려줘야 하는 경우는?",
    "위험한 빈집은 강제로 철거하나요?",
  ];
  const fmtDate = (d) => String(d).replace(/^(\d{4})(\d{2})(\d{2})$/, (_, y, m, dd) => `${y}.${+m}.${+dd}`);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const css = `
  .rzc-btn { position:fixed; right:16px; bottom:calc(var(--sheet-h, 0px) + 16px); z-index:20; display:flex; align-items:center; gap:8px;
    background:#31577D; color:#fff; border:0; border-radius:999px; padding:12px 18px 12px 14px; font:600 15px/1 inherit; font-family:inherit;
    box-shadow:0 6px 18px rgba(37,51,68,.28); cursor:pointer; min-height:48px; }
  .rzc-btn:hover, .rzc-btn:focus-visible { background:#253344; outline:none; box-shadow:0 0 0 3px #fff, 0 0 0 5px #4A7BB7; }
  .rzc-btn svg { width:22px; height:22px; flex:none; }
  .rzc-panel { position:fixed; right:16px; bottom:calc(var(--sheet-h, 0px) + 76px); z-index:21; width:min(400px, calc(100vw - 32px));
    height:min(620px, calc(100vh - var(--sheet-h, 0px) - 100px)); display:none; flex-direction:column; background:#fff; color:#253344;
    border:1px solid #D5DDE6; border-radius:14px; box-shadow:0 12px 36px rgba(37,51,68,.25); overflow:hidden; font-size:14px; line-height:1.6; }
  .rzc-panel.open { display:flex; }
  .rzc-head { background:#31577D; color:#fff; padding:12px 12px 12px 16px; display:flex; align-items:flex-start; gap:8px; }
  .rzc-head b { font-size:16px; display:block; }
  .rzc-head small { opacity:.85; font-size:12px; }
  .rzc-mode { display:inline-block; margin-top:4px; font-size:11px; background:rgba(255,255,255,.18); border-radius:999px; padding:1px 8px; }
  .rzc-x { margin-left:auto; background:transparent; border:0; color:#fff; font-size:22px; line-height:1; width:40px; height:40px; border-radius:8px; cursor:pointer; flex:none; }
  .rzc-x:hover, .rzc-x:focus-visible { background:rgba(255,255,255,.15); outline:none; }
  .rzc-log { flex:1; overflow-y:auto; padding:14px; display:flex; flex-direction:column; gap:10px; background:#F7F9FB; overscroll-behavior:contain; }
  .rzc-msg { max-width:92%; padding:10px 12px; border-radius:12px; word-break:keep-all; overflow-wrap:anywhere; }
  .rzc-user { align-self:flex-end; background:#31577D; color:#fff; border-bottom-right-radius:4px; }
  .rzc-bot { align-self:flex-start; background:#fff; border:1px solid #D5DDE6; border-bottom-left-radius:4px; }
  .rzc-bot p { margin:0 0 6px; } .rzc-bot p:last-child { margin-bottom:0; }
  .rzc-note { color:#5B6878; font-size:12px; }
  .rzc-chips { display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; }
  .rzc-chip { background:#EEF3F8; color:#31577D; border:1px solid #C9D7E6; border-radius:999px; padding:6px 10px; font:inherit; font-size:13px; cursor:pointer; text-align:left; min-height:32px; }
  .rzc-chip:hover, .rzc-chip:focus-visible { border-color:#4A7BB7; outline:none; background:#E2EBF5; }
  .rzc-arts { margin-top:8px; display:flex; flex-direction:column; gap:6px; }
  .rzc-art { border:1px solid #E1E7EE; border-radius:8px; padding:8px 10px; background:#FBFCFD; }
  .rzc-art-h { display:flex; gap:6px; align-items:baseline; flex-wrap:wrap; font-size:13px; }
  .rzc-art-h a { margin-left:auto; color:#31577D; font-size:12px; white-space:nowrap; }
  .rzc-tag { font-size:11px; border-radius:4px; padding:0 5px; background:#E8EEF5; color:#31577D; font-weight:600; }
  .rzc-tag.gu { background:#E7F2EA; color:#2E7D4F; }
  .rzc-snip { margin:4px 0 0; padding-left:8px; border-left:3px solid #C9D7E6; color:#3A4859; font-size:13px; }
  .rzc-art details { margin-top:4px; font-size:12px; color:#5B6878; }
  .rzc-art summary { cursor:pointer; color:#31577D; }
  .rzc-art details div { margin-top:4px; white-space:pre-wrap; max-height:220px; overflow-y:auto; }
  .rzc-typing { color:#5B6878; font-size:13px; }
  .rzc-form { display:flex; gap:8px; padding:10px; border-top:1px solid #D5DDE6; background:#fff; }
  .rzc-form textarea { flex:1; resize:none; border:1px solid #C9D3DE; border-radius:10px; padding:9px 10px; font:inherit; font-size:15px; line-height:1.4; max-height:96px; min-height:42px; color:#253344; }
  .rzc-form textarea:focus { outline:2px solid #4A7BB7; outline-offset:0; border-color:#4A7BB7; }
  .rzc-send { background:#31577D; color:#fff; border:0; border-radius:10px; padding:0 14px; font:inherit; font-weight:600; min-width:56px; min-height:42px; cursor:pointer; }
  .rzc-send:disabled { background:#9AAABB; cursor:default; }
  .rzc-foot { padding:0 12px 8px; font-size:11px; color:#5B6878; background:#fff; }
  @media (max-width:640px) {
    .rzc-form textarea { font-size:16px; }
    .rzc-btn { right:12px; bottom:calc(var(--sheet-h, 0px) + 12px); padding:10px 14px 10px 12px; font-size:14px; min-height:44px; }
    .rzc-panel { left:0; right:0; bottom:0; width:auto; height:min(88dvh, 100%); border-radius:16px 16px 0 0; border:0; z-index:30; }
    .rzc-panel.open ~ .rzc-btn, .rzc-open .rzc-btn { display:none; }
  }`;

  let el = {}, mode = null, ready = null, busy = false;
  const history = [];   // AI 답변 대화만 (서버에 최근 4개까지 전달)

  function build() {
    const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    const btn = document.createElement("button");
    btn.className = "rzc-btn"; btn.type = "button"; btn.setAttribute("aria-haspopup", "dialog"); btn.setAttribute("aria-expanded", "false");
    btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 10.5h7M8.5 13.5h4.5"/></svg><span>조례 질문</span>`;
    const panel = document.createElement("section");
    panel.className = "rzc-panel"; panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "빈집 조례 도우미");
    panel.innerHTML = `
      <div class="rzc-head"><div><b>빈집 조례 도우미</b><small>대구시·남구 빈집 조례 원문에서 찾아 답합니다</small><br><span class="rzc-mode">준비 중…</span></div>
        <button class="rzc-x" type="button" aria-label="닫기">×</button></div>
      <div class="rzc-log" aria-live="polite"></div>
      <form class="rzc-form"><label class="sr" for="rzc-q" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">질문</label>
        <textarea id="rzc-q" rows="1" maxlength="300" placeholder="예: 빈집 철거 지원 조건은?"></textarea>
        <button class="rzc-send" type="submit">보내기</button></form>
      <div class="rzc-foot">조례 원문 안내이며 법률 자문이 아닙니다. 지원 대상·금액은 남구청에 확인하세요.</div>`;
    document.body.appendChild(panel); document.body.appendChild(btn);
    el = { btn, panel, log: panel.querySelector(".rzc-log"), form: panel.querySelector("form"), q: panel.querySelector("textarea"),
           send: panel.querySelector(".rzc-send"), mode: panel.querySelector(".rzc-mode") };
    btn.addEventListener("click", () => toggle(true));
    panel.querySelector(".rzc-x").addEventListener("click", () => toggle(false));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && el.panel.classList.contains("open")) toggle(false); });
    el.form.addEventListener("submit", (e) => { e.preventDefault(); ask(el.q.value); });
    el.q.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask(el.q.value); } });
    el.q.addEventListener("input", () => { el.q.style.height = "auto"; el.q.style.height = Math.min(el.q.scrollHeight, 96) + "px"; });
  }

  function toggle(open) {
    el.panel.classList.toggle("open", open);
    document.documentElement.classList.toggle("rzc-open", open);
    el.btn.setAttribute("aria-expanded", String(open));
    if (open) { start(); setTimeout(() => el.q.focus(), 30); } else el.btn.focus();
  }

  function loadScript(src) {
    return new Promise((ok, fail) => { const s = document.createElement("script"); s.src = BASE + src; s.onload = ok; s.onerror = fail; document.head.appendChild(s); });
  }

  // 처음 열 때: 조문 데이터를 불러오고, 서버 AI를 쓸 수 있는지 확인한다.
  function start() {
    if (ready) return ready;
    ready = (async () => {
      const lawP = (globalThis.REZIP_LAW ? Promise.resolve() : loadScript("law_chunks.js"))
        .then(() => (globalThis.REZIP_LAW_SEARCH ? null : loadScript("law-search.js")));
      let ai = false;
      if (/^https?:$/.test(location.protocol)) {
        try { const r = await fetch("/api/chat", { method: "GET" }); ai = r.ok && (await r.json()).enabled === true; } catch (e) { ai = false; }
      }
      await lawP;
      mode = ai ? "ai" : "search";
      el.mode.textContent = ai ? "AI 답변 · 조례 근거 표시" : "조항 검색 모드";
      const L = globalThis.REZIP_LAW;
      const eff = [...new Map(L.map((a) => [a.law, fmtDate(a.effective)])).entries()].map(([k, v]) => `${k} ${v} 시행본`).join(", ");
      bot(`<p>빈집 정비·활용 지원에 대해 물어보세요. ${esc(eff)}에서 관련 조항을 찾아 ${ai ? "그 조항만 근거로 답하고, 근거 조항을 함께 보여 드립니다." : "보여 드립니다."}</p>
           <div class="rzc-chips">${SUGGEST.map((s) => `<button type="button" class="rzc-chip">${esc(s)}</button>`).join("")}</div>`);
      el.log.querySelectorAll(".rzc-chip").forEach((b) => b.addEventListener("click", () => ask(b.textContent)));
    })().catch(() => {
      mode = "error"; el.mode.textContent = "불러오기 실패";
      bot(`<p>조례 데이터를 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.</p>`);
    });
    return ready;
  }

  function add(cls, html) {
    const d = document.createElement("div"); d.className = "rzc-msg " + cls; d.innerHTML = html;
    el.log.appendChild(d); el.log.scrollTop = el.log.scrollHeight; return d;
  }
  const bot = (html) => add("rzc-bot", html);

  function articlesHTML(arts) {
    if (!arts || !arts.length) return "";
    return `<div class="rzc-arts">${arts.map((a) => `
      <div class="rzc-art">
        <div class="rzc-art-h"><span class="rzc-tag${a.law.startsWith("남구") ? " gu" : ""}">${esc(a.law)}</span><b>${esc(a.no)}</b>${a.title ? `<span>${esc(a.title)}</span>` : ""}
          <a href="${esc(a.url)}" target="_blank" rel="noopener">원문 ↗</a></div>
        ${a.snippet ? `<p class="rzc-snip">${esc(a.snippet)}</p>` : ""}
        <details><summary>조문 전체 보기</summary><div>${esc(a.text)}</div></details>
      </div>`).join("")}</div>`;
  }
  function answerHTML(text) {
    return esc(text).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`).join("");
  }
  const localSearch = (q) => {
    let hits = globalThis.REZIP_LAW_SEARCH(q, globalThis.REZIP_LAW, 3);
    const prev = [...history].reverse().find((h) => h.role === "user");
    if (hits.length && hits[0].score < 6 && prev) hits = globalThis.REZIP_LAW_SEARCH(prev.text + " " + q, globalThis.REZIP_LAW, 3);
    return hits;
  };

  async function ask(raw) {
    const q = String(raw || "").trim().slice(0, 300);
    if (!q || busy) return;
    await start();
    if (mode === "error") return;
    const typed = document.activeElement === el.q || document.activeElement === el.send;
    busy = true; el.send.disabled = true; el.q.value = ""; el.q.style.height = "auto";
    add("rzc-user", esc(q));
    const wait = bot(`<span class="rzc-typing">${mode === "ai" ? "관련 조항을 찾고 답을 쓰는 중…" : "관련 조항을 찾는 중…"}</span>`);
    try {
      if (mode === "ai") {
        let j = {}, r = null;
        try {
          r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: q, history: history.slice(-4) }) });
          j = await r.json().catch(() => ({}));
        } catch (e) { j = { error: "서버에 연결하지 못했습니다" }; }
        if (r && r.ok && j.answer) {
          wait.innerHTML = answerHTML(j.answer) + (j.truncated ? `<p class="rzc-note">답이 길어 중간에 끊겼습니다.</p>` : "")
            + `<p class="rzc-note">AI(${esc(j.by || "Gemini")})가 아래 조항만 근거로 쓴 답입니다.</p>` + articlesHTML(j.articles);
          history.push({ role: "user", text: q }, { role: "model", text: j.answer });
        } else if (r && r.ok && j.reason === "no_match") {
          wait.innerHTML = `<p>빈집 조례에서 관련 조항을 찾지 못했습니다. 빈집 정비·철거·활용·지원에 관해 다른 말로 물어봐 주세요.</p>`;
        } else {
          const arts = (j.articles && j.articles.length) ? j.articles : localSearch(q);
          const why = j.reason === "unsupported_numbers" ? "AI 답에 조항에 없는 숫자가 있어 표시하지 않았습니다."
            : j.error ? `AI 답변을 받지 못했습니다 (${esc(j.error)}).` : "AI 답변을 받지 못했습니다.";
          wait.innerHTML = `<p class="rzc-note">${why} 관련 조항을 직접 확인해 주세요.</p>` + articlesHTML(arts);
        }
      } else {
        const hits = localSearch(q);
        wait.innerHTML = hits.length
          ? `<p>질문과 관련 있는 조항입니다. 표시된 부분과 조문 전체를 확인해 주세요.</p>` + articlesHTML(hits)
          : `<p>빈집 조례에서 관련 조항을 찾지 못했습니다. 빈집 정비·철거·활용·지원에 관해 다른 말로 물어봐 주세요.</p>`;
        if (hits.length) history.push({ role: "user", text: q });
      }
    } finally {
      busy = false; el.send.disabled = false; el.log.scrollTop = el.log.scrollHeight;
      if (typed && el.panel.classList.contains("open")) el.q.focus({ preventScroll: true });   // 이어서 질문할 수 있게
      // 답이 길면 질문이 보이도록 답의 시작으로 스크롤
      if (wait.offsetHeight > el.log.clientHeight * 0.7) el.log.scrollTop = wait.offsetTop - el.log.offsetTop - 60;
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build); else build();
  window.RezipChat = { open: () => toggle(true), ask: (q) => { toggle(true); return ask(q); } };
})();
