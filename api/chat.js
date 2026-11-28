// Vercel 서버 함수: 빈집 조례 도우미 (RAG).
//   GET  /api/chat → { enabled, articles }
//   POST /api/chat { question, history?: [{role:"user"|"model", text}] }
//        → { answer, articles, by, dropped?, truncated? }
// 1) 검색: 질문과 관련된 조문을 대구시 조례·남구 조례에서 찾는다 (web/law-search.js, 브라우저와 같은 코드)
// 2) 답변: 찾은 조문만 근거로 Gemini가 답한다. 답 속 숫자가 조문·질문에 없으면 답을 버리고 조문만 돌려준다.
// AI 키가 없으면 answer 없이 조문만 돌려준다.
require("../web/law_chunks.js");
require("../web/law-search.js");
require("../web/prompts.js");
const { guard, readBody, generate } = require("./_gemini.js");

const LAW = globalThis.REZIP_LAW, search = globalThis.REZIP_LAW_SEARCH, check = globalThis.REZIP_LAW_CHECK;
const P = globalThis.REZIP_PROMPTS;
const MAX_Q = 300, MAX_TURN = 800, MAX_HISTORY = 4;

const pick = (a) => ({ id: a.id, law: a.law, lawFull: a.lawFull, effective: a.effective, no: a.no, title: a.title, url: a.url, text: a.text, snippet: a.snippet });

function retrieve(question, history) {
  let hits = search(question, LAW, 4);
  const prev = [...history].reverse().find((h) => h.role === "user");
  if (hits.length && hits[0].score < 6 && prev) hits = search(prev.text + " " + question, LAW, 4);   // "그럼 기간은요?" 같은 이어지는 질문
  return hits;
}

module.exports = async function handler(req, res) {
  const key = process.env.GEMINI_API_KEY;
  if (req.method === "GET") return res.status(200).json({ enabled: Boolean(key), articles: LAW.length });
  if (req.method !== "POST") return res.status(405).json({ error: "POST만 지원합니다" });
  if (guard(req, res, { name: "chat", max: 20 })) return;        // IP당 10분에 20번

  const body = readBody(req);
  const question = String(body.question || "").trim();
  if (!question || question.length > MAX_Q) return res.status(400).json({ error: `질문은 1~${MAX_Q}자로 써 주세요` });
  const history = (Array.isArray(body.history) ? body.history : [])
    .filter((h) => h && (h.role === "user" || h.role === "model") && typeof h.text === "string")
    .slice(-MAX_HISTORY).map((h) => ({ role: h.role, text: h.text.slice(0, MAX_TURN) }));

  const hits = retrieve(question, history);
  const articles = hits.map(pick);
  if (!hits.length) return res.status(200).json({ answer: null, articles: [], by: null, reason: "no_match" });
  if (!key) return res.status(200).json({ answer: null, articles, by: null, reason: "no_key" });

  const context = hits.map((a) => `<${a.law} ${a.no}(${a.title}) · ${a.lawFull} · 시행 ${a.effective}>\n${a.text}`).join("\n\n");
  const contents = [
    ...history.map((h) => ({ role: h.role, parts: [{ text: h.text }] })),
    { role: "user", parts: [{ text: `[조항]\n${context}\n\n[질문]\n${question}` }] },
  ];
  try {
    const out = await generate({ key, system: P.chat, contents, maxOutputTokens: 4096, temperature: 0.2 });
    const bad = check(out.text, [context, question]);
    if (bad.length) return res.status(200).json({ answer: null, articles, by: "Gemini", dropped: bad, reason: "unsupported_numbers" });
    return res.status(200).json({ answer: out.text, articles, by: "Gemini", truncated: out.truncated });
  } catch (e) {
    return res.status(e.status || 502).json({ error: e.message || "AI 서버 오류", code: e.code || "server", articles });
  }
};
