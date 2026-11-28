// Vercel 서버 함수: RE:ZIP AI 설명 (Gemini).
//   GET  /api/explain  → { enabled }  (GEMINI_API_KEY 설정 여부)
//   POST /api/explain  { kind: "plan.review" | "plan.letter" | "house.explain" | "house.letter", payload: {...} }
//        → { text, truncated, by }
// 지시문은 web/prompts.js에서 서버가 고정한다. 클라이언트는 계산 결과(payload)만 보낸다.
// 환경변수: GEMINI_API_KEY (필수), GEMINI_MODEL (선택, 기본 gemini-3.5-flash)
require("../web/prompts.js");
const { guard, readBody, generate } = require("./_gemini.js");

const P = globalThis.REZIP_PROMPTS;
const KINDS = new Set(["plan.review", "plan.letter", "house.explain", "house.letter"]);
const MAX_PAYLOAD = 20000;            // 계산 결과 JSON 최대 크기 (문자)

module.exports = async function handler(req, res) {
  const key = process.env.GEMINI_API_KEY;
  if (req.method === "GET") return res.status(200).json({ enabled: Boolean(key) });
  if (req.method !== "POST") return res.status(405).json({ error: "POST만 지원합니다" });
  if (!key) return res.status(503).json({ error: "AI 키가 설정되지 않았습니다", code: "not_granted" });
  if (guard(req, res, { name: "explain", max: 10 })) return;     // IP당 10분에 10번 (인스턴스별, 최선 노력)

  const { kind, payload } = readBody(req);
  if (!KINDS.has(kind) || !payload || typeof payload !== "object") return res.status(400).json({ error: "잘못된 요청입니다" });
  const data = JSON.stringify(payload);
  if (data.length > MAX_PAYLOAD) return res.status(413).json({ error: "요청이 너무 큽니다" });

  const [page, k] = kind.split(".");
  try {
    const out = await generate({ key, contents: [{ role: "user", parts: [{ text: P[page][k] + P.rules + data }] }] });
    return res.status(200).json({ text: out.text, truncated: out.truncated, by: "Gemini" });
  } catch (e) {
    return res.status(e.status || 502).json({ error: e.message || "AI 서버 오류", code: e.code || "server" });
  }
};
