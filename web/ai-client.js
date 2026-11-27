// RE:ZIP AI 호출 공용 코드.
//  - claude.ai에서 열면: 보는 사람의 Claude(sample 기능)를 쓴다.
//  - Vercel 등 일반 웹에서 열면: 서버 함수 /api/explain (Gemini)을 쓴다. 서버에 키가 없으면 AI를 숨긴다.
// 어느 쪽이든 글 속 숫자가 계산 결과(JSON)에 없으면 폐기한다 (PRD 14장 환각 방지 장치).
(function () {
  "use strict";
  const P = globalThis.REZIP_PROMPTS;
  const NUM = /\d[\d,]*(?:\.\d+)?/g;
  const norm = (n) => Math.round(parseFloat(String(n).replace(/,/g, "")) * 10) / 10;
  function numbersIn(o, set = new Set()) {
    if (Array.isArray(o)) o.forEach((v) => numbersIn(v, set));
    else if (o && typeof o === "object") { Object.keys(o).forEach((k) => numbersIn(k, set)); Object.values(o).forEach((v) => numbersIn(v, set)); }
    else if (typeof o === "number") set.add(Math.round(o * 10) / 10);
    else if (typeof o === "string") (o.match(NUM) || []).forEach((n) => set.add(norm(n)));
    return set;
  }
  function unsupported(text, data) {
    const ok = numbersIn(data);
    return (text.match(NUM) || []).filter((n) => { const v = norm(n); return !(ok.has(v) || (Number.isInteger(v) && v >= 1 && v <= 20)); });
  }

  let mode = null, sample = null;
  const ready = (async () => {
    if (window.claude && typeof window.claude.use === "function") {
      try { sample = await window.claude.use("sample"); } catch (e) { sample = null; }
      if (sample) return (mode = "claude");
    }
    if (/^https?:$/.test(location.protocol)) {
      try {
        const r = await fetch("/api/explain", { method: "GET" });
        if (r.ok && (await r.json()).enabled) return (mode = "server");
      } catch (e) { /* 정적 서버 등: API 없음 */ }
    }
    return (mode = null);
  })();

  async function ask(kind, data, onText) {
    if (mode === "claude") {
      const [page, k] = kind.split(".");
      const res = await sample(P[page][k] + P.rules + JSON.stringify(data), { modelTier: "default", onText });
      return { text: res.text, truncated: !!res.truncated, by: "Claude" };
    }
    if (mode === "server") {
      const r = await fetch("/api/explain", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, payload: data }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { const e = new Error(j.error || "AI 서버 오류"); e.code = j.code || (r.status === 429 ? "rate_limited" : "server"); throw e; }
      if (onText) onText({ text: j.text });
      return { text: j.text, truncated: !!j.truncated, by: j.by || "Gemini" };
    }
    const e = new Error("AI를 쓸 수 없는 환경"); e.code = "not_granted"; throw e;
  }

  window.RezipAI = { ready, ask, unsupported, get mode() { return mode; } };
})();
