// 조례 조문 검색 (RAG의 '검색' 단계). 브라우저(web/chat.js)와 Vercel 서버 함수(api/chat.js)가 함께 쓴다.
// 한국어는 띄어쓰기·조사 때문에 단어 일치가 약해서, 글자 2개 묶음(bigram)으로 BM25 점수를 매긴다.
(function () {
  "use strict";
  // 질문에 자주 나오는 말 → 조례에 쓰인 말
  const SYNONYMS = [
    [/주차장|주차/, " 공용주차장 공공용지 "], [/쉼터|공원|녹지|운동/, " 쉼터 녹지공간 운동시설 공공용지 "], [/텃밭/, " 공용텃밭 공공용지 "],
    [/지원금|보조금|돈|비용|지원/, " 보조 비용 지원 사업비 "], [/돌려|반환|환수|토해/, " 환수 이행 "], [/철거|부수/, " 철거 빈집정비사업 "],
    [/리모델링|수리|고치|개조/, " 수리 리모델링 개량 "], [/임대|세놓|세입자|월세|전세/, " 임대 반값 임대계약 "],
    [/다시 쓰|되돌려|돌려받|기간|몇 년|언제까지|의무/, " 1년 이상 3년 이상 공공용지 제공 동의서 "],
    [/땅|토지|내 집|우리 집|집주인|주인|소유자/, " 소유자 동의 "], [/신청|어디에|접수|절차/, " 구청장 신청 지원절차 "],
    [/작업장|회의실|공동이용|마을/, " 공동이용시설 공동작업방 공동회의실 "], [/세금|재산세|감면/, " 조세 감면 "],
    [/위험|붕괴|안전/, " 안전조치 철거명령 "], [/조사|실태/, " 실태조사 "],
  ];
  const NUM = /\d[\d,]*(?:\.\d+)?/g;
  const normNum = (n) => Math.round(parseFloat(String(n).replace(/,/g, "")) * 10) / 10;
  const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ");
  const grams = (s) => {
    const out = [];
    for (const w of norm(s).split(" ")) { if (!w) continue; if (w.length === 1) out.push(w); for (let i = 0; i < w.length - 1; i++) out.push(w.slice(i, i + 2)); }
    return out;
  };
  const cache = new WeakMap();
  function index(chunks) {
    if (cache.has(chunks)) return cache.get(chunks);
    const docs = chunks.map((c) => {
      const tf = new Map();
      for (const g of grams(c.title + " " + c.title + " " + c.text)) tf.set(g, (tf.get(g) || 0) + 1);   // 제목은 두 번 넣어 가중
      let len = 0; tf.forEach((v) => (len += v));
      return { tf, len };
    });
    const df = new Map(); docs.forEach((d) => d.tf.forEach((_, g) => df.set(g, (df.get(g) || 0) + 1)));
    const idx = { docs, df, avg: docs.reduce((s, d) => s + d.len, 0) / docs.length, n: docs.length };
    cache.set(chunks, idx); return idx;
  }
  const idf = (idx, g) => { const n = idx.df.get(g) || 0; return Math.log(1 + (idx.n - n + 0.5) / (n + 0.5)); };

  // 조문을 항(①②…)·호(1. 2. …) 단위로 나눠, 질문과 가장 가까운 부분을 발췌한다.
  function segments(text) {
    return text.replace(/<[^<>]*(개정|신설|삭제)[^<>]*>(\s*,\s*)?/g, " ").replace(/\[[^\]]*개정[^\]]*\]/g, " ")
      .split(/(?=[①-⑳])|(?<=[가-힣)」]|다\.)\s*(?=\d{1,2}\.\s*[가-힣「])/)
      .map((s) => s.replace(/\s+/g, " ").trim()).filter((s) => s.length > 4);
  }
  function snippet(text, qg, idx, max = 230) {
    let best = "", bs = -1;
    for (const seg of segments(text).slice(1).concat(segments(text).slice(0, 1))) {   // 조 제목 줄은 마지막 순위
      const sg = new Set(grams(seg)); let s = 0;
      for (const g of qg) if (sg.has(g)) s += idf(idx, g);
      if (s > bs) { bs = s; best = seg; }
    }
    return best.length > max ? best.slice(0, max - 1) + "…" : best;
  }

  function search(question, chunks, k = 4) {
    let q = String(question);
    for (const [re, add] of SYNONYMS) if (re.test(q)) q += add;
    const idx = index(chunks), qg = [...new Set(grams(q))], k1 = 1.4, b = 0.75;
    const no = (String(question).match(/제\s*(\d+)\s*조(?:\s*의\s*(\d+))?/) || []);
    const scored = idx.docs.map((d, i) => {
      let s = 0;
      for (const g of qg) {
        const f = d.tf.get(g); if (!f) continue;
        s += idf(idx, g) * (f * (k1 + 1)) / (f + k1 * (1 - b + b * d.len / idx.avg));
      }
      if (no[1] && chunks[i].no === `제${no[1]}조${no[2] ? "의" + no[2] : ""}`) s += 100;   // "제31조"처럼 직접 물으면 맨 위로
      return { i, s };
    }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, k);
    return scored.map(({ i, s }) => ({ ...chunks[i], score: Math.round(s * 10) / 10, snippet: snippet(chunks[i].text, qg, idx) }));
  }

  // AI 답변 속 숫자가 근거(조문·질문)에 없으면 돌려준다. 하나라도 있으면 답변을 쓰지 않는다.
  function unsupportedNumbers(answer, sources) {
    const ok = new Set();
    for (const s of sources) (String(s).match(NUM) || []).forEach((n) => ok.add(normNum(n)));
    return (String(answer).match(NUM) || []).filter((n) => !ok.has(normNum(n)));
  }

  globalThis.REZIP_LAW_SEARCH = search;
  globalThis.REZIP_LAW_CHECK = unsupportedNumbers;
})();
