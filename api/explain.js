// Vercel 서버 함수: RE:ZIP AI 설명 (Gemini).
//   GET  /api/explain  → { enabled }  (GEMINI_API_KEY 설정 여부)
//   POST /api/explain  { kind: "plan.review" | "plan.letter" | "house.explain" | "house.letter", payload: {...} }
//        → { text, truncated, by }
// 지시문은 web/prompts.js에서 서버가 고정한다. 클라이언트는 계산 결과(payload)만 보낸다.
// 환경변수: GEMINI_API_KEY (필수), GEMINI_MODEL (선택, 기본 gemini-3.5-flash)
require("../web/prompts.js");

const P = globalThis.REZIP_PROMPTS;
const KINDS = new Set(["plan.review", "plan.letter", "house.explain", "house.letter"]);
const MAX_PAYLOAD = 20000;            // 계산 결과 JSON 최대 크기 (문자)
const RATE = { windowMs: 10 * 60 * 1000, max: 10 }; // IP당 10분에 10번 (인스턴스별, 최선 노력)
const hits = new Map();

function limited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < RATE.windowMs);
  list.push(now);
  hits.set(ip, list);
  return list.length > RATE.max;
}

module.exports = async function handler(req, res) {
  const key = process.env.GEMINI_API_KEY;
  if (req.method === "GET") return res.status(200).json({ enabled: Boolean(key) });
  if (req.method !== "POST") return res.status(405).json({ error: "POST만 지원합니다" });
  if (!key) return res.status(503).json({ error: "AI 키가 설정되지 않았습니다", code: "not_granted" });

  // 다른 사이트에서 이 API를 부르지 못하게 (같은 사이트 요청만 허용)
  const origin = req.headers.origin;
  if (origin) {
    try { if (new URL(origin).host !== req.headers.host) return res.status(403).json({ error: "허용되지 않은 요청입니다" }); }
    catch (e) { return res.status(403).json({ error: "허용되지 않은 요청입니다" }); }
  }
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  if (limited(ip)) return res.status(429).json({ error: "요청이 많습니다. 잠시 후 다시 시도해 주세요.", code: "rate_limited" });

  const body = typeof req.body === "string" ? safeJSON(req.body) : req.body || {};
  const { kind, payload } = body;
  if (!KINDS.has(kind) || !payload || typeof payload !== "object") return res.status(400).json({ error: "잘못된 요청입니다" });
  const data = JSON.stringify(payload);
  if (data.length > MAX_PAYLOAD) return res.status(413).json({ error: "요청이 너무 큽니다" });

  const [page, k] = kind.split(".");
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash";
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: P[page][k] + P.rules + data }] }],
        generationConfig: { maxOutputTokens: 2048, temperature: 0.3 },
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const status = r.status === 429 ? 429 : r.status === 400 || r.status === 403 ? 502 : 502;
      console.error("Gemini error", r.status, j && j.error && j.error.message);
      return res.status(status).json({ error: r.status === 429 ? "AI 요청 한도를 넘었습니다. 잠시 후 다시 시도해 주세요." : "AI 서버 응답 오류",
                                       code: r.status === 429 ? "rate_limited" : "server" });
    }
    if (j.promptFeedback && j.promptFeedback.blockReason) return res.status(422).json({ error: "AI가 응답을 거절했습니다", code: "server" });
    const cand = (j.candidates || [])[0] || {};
    const text = ((cand.content && cand.content.parts) || []).map((p) => p.text || "").join("").trim();
    if (!text) return res.status(502).json({ error: "AI 응답이 비어 있습니다", code: "server" });
    return res.status(200).json({ text, truncated: cand.finishReason === "MAX_TOKENS", by: "Gemini" });
  } catch (e) {
    console.error("Gemini request failed", e && e.message);
    return res.status(502).json({ error: "AI 서버에 연결하지 못했습니다", code: "server" });
  }
};

function safeJSON(s) { try { return JSON.parse(s); } catch (e) { return {}; } }
