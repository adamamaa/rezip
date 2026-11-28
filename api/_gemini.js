// api/explain.js · api/chat.js 공용: 같은 사이트 요청 확인, IP별 요청 제한, Gemini 호출.
// 파일 이름이 _로 시작하면 Vercel이 서버 함수(주소)로 만들지 않는다.
const buckets = new Map();

// 막았으면 true를 돌려주고 응답까지 보낸다.
function guard(req, res, { name, max, windowMs = 10 * 60 * 1000 }) {
  const origin = req.headers.origin;
  if (origin) {
    let ok = false;
    try { ok = new URL(origin).host === req.headers.host; } catch (e) { ok = false; }
    if (!ok) { res.status(403).json({ error: "허용되지 않은 요청입니다" }); return true; }
  }
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  const k = name + "|" + ip, now = Date.now();
  const list = (buckets.get(k) || []).filter((t) => now - t < windowMs);
  list.push(now); buckets.set(k, list);
  if (list.length > max) { res.status(429).json({ error: "요청이 많습니다. 잠시 후 다시 시도해 주세요.", code: "rate_limited" }); return true; }
  return false;
}

function readBody(req) {
  if (typeof req.body === "string") { try { return JSON.parse(req.body); } catch (e) { return {}; } }
  return req.body || {};
}

// 성공: { text, truncated } · 실패: throw { status, code, message }
async function generate({ key, system, contents, maxOutputTokens = 8192, temperature = 0.3 }) {
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash";
  // 생각(thinking)하는 모델은 생각에 쓴 토큰도 출력 한도에서 빠진다. 한도를 넉넉히 두고 생각은 짧게 시킨다.
  // 모델이 thinkingConfig를 모르면(400) 그 설정만 빼고 한 번 더 보낸다.
  const call = async (thinking) => {
    const body = { contents, generationConfig: { maxOutputTokens, temperature } };
    if (thinking) body.generationConfig.thinkingConfig = thinking;
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(body),
    });
    return { r, j: await r.json().catch(() => ({})) };
  };
  let r, j;
  try {
    ({ r, j } = await call({ thinkingLevel: "low" }));
    if (r.status === 400) ({ r, j } = await call({ thinkingBudget: 512 }));
    if (r.status === 400) ({ r, j } = await call(null));
  } catch (e) {
    console.error("Gemini request failed", e && e.message);
    throw { status: 502, code: "server", message: "AI 서버에 연결하지 못했습니다" };
  }
  if (!r.ok) {
    console.error("Gemini error", r.status, j && j.error && j.error.message);
    if (r.status === 429) throw { status: 429, code: "rate_limited", message: "AI 요청 한도를 넘었습니다. 잠시 후 다시 시도해 주세요." };
    throw { status: 502, code: "server", message: "AI 서버 응답 오류" };
  }
  if (j.promptFeedback && j.promptFeedback.blockReason) throw { status: 422, code: "server", message: "AI가 응답을 거절했습니다" };
  const cand = (j.candidates || [])[0] || {};
  const text = ((cand.content && cand.content.parts) || []).filter((p) => !p.thought).map((p) => p.text || "").join("").trim();
  if (!text) throw { status: 502, code: "server", message: "AI 응답이 비어 있습니다" };
  return { text, truncated: cand.finishReason === "MAX_TOKENS" };
}

module.exports = { guard, readBody, generate };
