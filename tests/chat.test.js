// node --test tests/   (Node 18+)
// 조례 검색 품질, /api/chat · /api/explain 동작(가짜 Gemini 응답)을 확인한다.
const test = require("node:test");
const assert = require("node:assert");
require("../web/law_chunks.js");
require("../web/law-search.js");
const L = globalThis.REZIP_LAW, search = globalThis.REZIP_LAW_SEARCH, check = globalThis.REZIP_LAW_CHECK;

test("조문 데이터: 장 제목·삭제 조문 제외, 출처 링크 포함", () => {
  assert.ok(L.length >= 50);
  for (const a of L) {
    assert.match(a.no, /^제\d+조(의\d+)?$/);
    assert.ok(!/^제\d+조(의\d+)?\s*삭제/.test(a.text));
    assert.match(a.url, /^https:\/\/www\.law\.go\.kr\//);
  }
});

const EXPECT = [
  ["빈집을 주차장으로 내주면 지원받을 수 있나요?", "대구시 조례:제31조"],
  ["리모델링 지원을 받으면 어떤 의무가 있나요?", "대구시 조례:제31조"],
  ["지원금을 돌려줘야 하는 경우는?", "대구시 조례:제31조"],
  ["위험한 빈집은 강제로 철거하나요?", "대구시 조례:제5조"],
  ["남구청장은 빈집에 대해 무엇을 하나요?", "남구 조례:제3조"],
  ["제33조 알려줘", "대구시 조례:제33조"],
];
for (const [q, id] of EXPECT) {
  test(`검색: "${q}" → ${id} (상위 3개 안)`, () => {
    assert.ok(search(q, L, 3).some((a) => a.id === id), JSON.stringify(search(q, L, 3).map((a) => a.id)));
  });
}
test("검색: 환수 질문의 발췌는 제4항", () => {
  assert.match(search("지원금을 돌려줘야 하는 경우는?", L, 1)[0].snippet, /^④.*환수/);
});
test("검색: 관계없는 질문은 결과 없음", () => assert.strictEqual(search("오늘 날씨 어때?", L).length, 0));
test("숫자 검증: 조문에 없는 숫자만 걸러 낸다", () => {
  const src = ["빈집 철거 후 1년 이상 공공용지", "최초 임대계약일부터 3년 이상"];
  assert.deepStrictEqual(check("1년 이상 제공하면 됩니다. 3년 임대.", src), []);
  assert.deepStrictEqual(check("5년 동안 제공해야 하고 1,700만원을 받습니다.", src), ["5", "1,700"]);
});

// ---- 서버 함수 (가짜 req/res, 가짜 Gemini) ----
function call(handler, { method = "POST", body, headers = {} } = {}) {
  return new Promise((resolve) => {
    const res = { code: 200, status(c) { this.code = c; return this; }, json(o) { resolve({ status: this.code, body: o }); return this; } };
    handler({ method, body, headers: { host: "rezip.test", "x-forwarded-for": "10.0.0." + Math.floor(Math.random() * 250), ...headers } }, res);
  });
}
function fakeGemini(answer, status = 200) {
  const calls = [];
  global.fetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body), key: init.headers["x-goog-api-key"] });
    return { ok: status === 200, status, json: async () => (status === 200 ? { candidates: [{ content: { parts: [{ text: answer }] }, finishReason: "STOP" }] } : { error: { message: "x" } }) };
  };
  return calls;
}
const chat = require("../api/chat.js");
const explain = require("../api/explain.js");

test("chat: 키 없으면 GET enabled=false, POST는 조문만", async () => {
  delete process.env.GEMINI_API_KEY;
  assert.deepStrictEqual((await call(chat, { method: "GET" })).body.enabled, false);
  const r = await call(chat, { body: { question: "지원금을 돌려줘야 하는 경우는?" } });
  assert.strictEqual(r.status, 200); assert.strictEqual(r.body.answer, null); assert.strictEqual(r.body.reason, "no_key");
  assert.strictEqual(r.body.articles[0].id, "대구시 조례:제31조");
});

test("chat: 찾은 조문만 AI에 보내고 답을 돌려준다", async () => {
  process.env.GEMINI_API_KEY = "test-key";
  const calls = fakeGemini("동의한 내용을 지키지 않으면 지원금의 전부 또는 일부를 돌려줘야 합니다.\n근거: 대구시 조례 제31조 제4항");
  const r = await call(chat, { body: { question: "지원금을 돌려줘야 하는 경우는?", history: [{ role: "user", text: "안녕" }, { role: "model", text: "네" }] } });
  assert.strictEqual(r.status, 200); assert.match(r.body.answer, /근거: 대구시 조례 제31조/); assert.strictEqual(r.body.by, "Gemini");
  const sent = calls[0].body;
  assert.strictEqual(calls[0].key, "test-key");
  assert.match(sent.systemInstruction.parts[0].text, /\[조항\]만 근거로/);
  assert.strictEqual(sent.contents.length, 3);                      // 이전 대화 2 + 이번 질문
  assert.match(sent.contents[2].parts[0].text, /\[조항\][\s\S]*제31조[\s\S]*\[질문\]\n지원금을 돌려줘야/);
});

test("chat: 답에 조문에 없는 숫자가 있으면 답을 버린다", async () => {
  process.env.GEMINI_API_KEY = "test-key";
  fakeGemini("5년 안에 1,700만원을 돌려줘야 합니다.");
  const r = await call(chat, { body: { question: "지원금을 돌려줘야 하는 경우는?" } });
  assert.strictEqual(r.body.answer, null); assert.strictEqual(r.body.reason, "unsupported_numbers");
  assert.ok(r.body.articles.length > 0);
});

test("chat: 관계없는 질문은 AI를 부르지 않는다", async () => {
  process.env.GEMINI_API_KEY = "test-key";
  const calls = fakeGemini("x");
  const r = await call(chat, { body: { question: "오늘 날씨 어때?" } });
  assert.strictEqual(r.body.reason, "no_match"); assert.strictEqual(calls.length, 0);
});

test("chat: 다른 사이트 요청 거절, 긴 질문 거절, Gemini 오류 시 조문은 돌려줌", async () => {
  process.env.GEMINI_API_KEY = "test-key";
  assert.strictEqual((await call(chat, { body: { question: "환수" }, headers: { origin: "https://evil.example" } })).status, 403);
  assert.strictEqual((await call(chat, { body: { question: "가".repeat(301) } })).status, 400);
  fakeGemini("", 500);
  const r = await call(chat, { body: { question: "지원금을 돌려줘야 하는 경우는?" } });
  assert.strictEqual(r.status, 502); assert.ok(r.body.articles.length > 0);
});

test("chat: 같은 IP 21번째 요청은 429", async () => {
  delete process.env.GEMINI_API_KEY;
  const headers = { "x-forwarded-for": "10.9.9.9" };
  let last;
  for (let i = 0; i < 21; i++) last = await call(chat, { body: { question: "환수" }, headers });
  assert.strictEqual(last.status, 429);
});

test("explain: 공용 모듈로 바꾼 뒤에도 같은 동작", async () => {
  delete process.env.GEMINI_API_KEY;
  assert.strictEqual((await call(explain, { method: "GET" })).body.enabled, false);
  assert.strictEqual((await call(explain, { body: { kind: "plan.review", payload: { a: 1 } } })).status, 503);
  process.env.GEMINI_API_KEY = "test-key";
  const calls = fakeGemini("설명입니다.");
  const r = await call(explain, { body: { kind: "house.explain", payload: { 인구: 5599 } } });
  assert.strictEqual(r.status, 200); assert.strictEqual(r.body.text, "설명입니다."); assert.strictEqual(r.body.by, "Gemini");
  assert.match(calls[0].body.contents[0].parts[0].text, /5599/);
  assert.strictEqual((await call(explain, { body: { kind: "chat", payload: {} } })).status, 400);
});

test("gemini: 생각 설정을 모르는 모델(400)이면 설정을 바꿔 다시 보낸다", async () => {
  process.env.GEMINI_API_KEY = "test-key";
  const sent = [];
  global.fetch = async (url, init) => {
    const b = JSON.parse(init.body); sent.push(b.generationConfig.thinkingConfig || null);
    if (b.generationConfig.thinkingConfig) return { ok: false, status: 400, json: async () => ({ error: { message: "Unknown field" } }) };
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: "생각", thought: true }, { text: "동의한 내용을 지키지 않으면 돌려줘야 합니다." }] }, finishReason: "STOP" }] }) };
  };
  const r = await call(chat, { body: { question: "지원금을 돌려줘야 하는 경우는?" } });
  assert.strictEqual(r.status, 200); assert.strictEqual(r.body.answer, "동의한 내용을 지키지 않으면 돌려줘야 합니다.");
  assert.deepStrictEqual(sent, [{ thinkingLevel: "low" }, { thinkingBudget: 512 }, null]);
});
