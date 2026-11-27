"""설명 레이어 (PRD v0.2 14장).

원칙: 판단은 최적화 엔진이, 설명은 생성형 AI가.
  1) build_payload : 엔진 결과를 JSON으로 정리 (LLM이 인용할 수 있는 유일한 수치 출처)
  2) template_explanation : LLM 없이 만드는 기본 설명
  3) llm_explanation : Claude가 쓴 설명. 문장 속 숫자가 payload에 없으면 폐기하고 기본 설명으로 대체
"""
from __future__ import annotations

import json
import re

from .model import FACILITY_LABELS, Params, Scenario, newly_covered_population
from .optimize import Result, marginal_contributions

SUPPORT_CAP = 3000  # 철거 지원 개소당 최대 3천만원 (보도 기준, 조례 원문 대조 필요)


def _f(v: float) -> str:
    """276.0 → '276', 22597.6 → '22,597.6'"""
    return f"{v:,.0f}" if float(v).is_integer() else f"{v:,.1f}"


def _pct(a: float, b: float) -> float:
    return round((a / b - 1) * 100, 1) if b > 0 else 0.0


def build_payload(scn: Scenario, params: Params, results: list[Result]) -> dict:
    best = results[-1]
    marg = marginal_contributions(scn, best.picks, params)
    newly = newly_covered_population(scn, best.picks)
    return {
        "scenario": scn.name,
        "budget_manwon": params.budget,
        "consent_only": params.consent_only,
        "weights": {FACILITY_LABELS[t]: params.w(t) for t in FACILITY_LABELS},
        "methods": [{
            "method": r.method,
            "picks": [f"{scn.candidates[o.candidate].label}({FACILITY_LABELS[o.type]})" for o in r.picks],
            "cost_manwon": r.cost,
            "naive_score": round(r.naive, 1),
            "actual_benefit": round(r.actual, 1),
            "remaining_manwon": r.remaining,
        } for r in results],
        "recommended": {
            "picks": [{
                "site": scn.candidates[o.candidate].label,
                "use": FACILITY_LABELS[o.type],
                "cost_manwon": o.cost,
                "marginal_benefit": round(marg[o.key], 1),
                "over_support_cap": o.cost > SUPPORT_CAP,
            } for o in best.picks],
            "improvement_vs_cheapest_pct": _pct(best.actual, results[0].actual),
            "improvement_vs_naive_pct": _pct(best.actual, results[1].actual),
            "newly_covered_population": {FACILITY_LABELS[t]: round(v) for t, v in newly.items()},
        },
        "policy_refs": [
            "대구시 빈집 철거 터 공공 활용 의무기간 1년 (2026.7.6 개정 조례 시행, 보도 기준)",
            f"철거 지원 개소당 최대 {SUPPORT_CAP:,}만원 (보도 기준)",
        ],
    }


def template_explanation(p: dict) -> str:
    rec, m = p["recommended"], p["methods"]
    lines = [f"[추천 조합] 예산 {p['budget_manwon']:,}만원 기준, "
             + ", ".join(f"{x['site']}({x['use']}, {x['cost_manwon']:,}만원)" for x in rec["picks"])
             + f"을(를) 추천합니다. 총 {m[-1]['cost_manwon']:,}만원, 잔액 {m[-1]['remaining_manwon']:,}만원입니다."]
    lines.append(f"[편익 비교] 실제 편익(중복 제거) {_f(m[-1]['actual_benefit'])}. "
                 f"단순 합산 방식({_f(m[1]['actual_benefit'])})보다 {_f(rec['improvement_vs_naive_pct'])}%, "
                 f"비용 낮은 순({_f(m[0]['actual_benefit'])})보다 {_f(rec['improvement_vs_cheapest_pct'])}% 높습니다.")
    if m[1]["naive_score"] > m[1]["actual_benefit"]:
        lines.append(f"[중복 수혜] 단순 합산 방식은 점수표상 {_f(m[1]['naive_score'])}점이지만 같은 주민을 여러 번 세고 있어 "
                     f"실제 편익은 {_f(m[1]['actual_benefit'])}에 그칩니다.")
    top = sorted(rec["picks"], key=lambda x: -x["marginal_benefit"])
    lines.append("[선정 근거] 각 빈집을 조합에서 뺄 때 줄어드는 편익: "
                 + ", ".join(f"{x['site']} {_f(x['marginal_benefit'])}" for x in top) + ".")
    if rec["newly_covered_population"]:
        lines.append("[전후 비교] 도보권에 새로 들어오는 부족 인구: "
                     + ", ".join(f"{k} {v:,}명" for k, v in rec["newly_covered_population"].items()) + ".")
    over = [x["site"] for x in rec["picks"] if x["over_support_cap"]]
    if over:
        lines.append(f"[정책 검토] {', '.join(over)}은(는) 철거 지원 상한({SUPPORT_CAP:,}만원)을 넘으므로 "
                     "초과분 재원 또는 다른 지원 유형을 검토해야 합니다.")
    lines.append("[근거 자료] " + " / ".join(p["policy_refs"]))
    return "\n".join(lines)


# ---- 숫자 검증 (환각 방지 장치) -------------------------------------------
_NUM = re.compile(r"\d[\d,]*(?:\.\d+)?")


def _numbers_in(obj) -> set[float]:
    found: set[float] = set()
    if isinstance(obj, dict):
        for v in obj.values():
            found |= _numbers_in(v)
    elif isinstance(obj, list):
        for v in obj:
            found |= _numbers_in(v)
    elif isinstance(obj, bool):
        pass
    elif isinstance(obj, (int, float)):
        found.add(round(float(obj), 1))
    elif isinstance(obj, str):
        found |= {round(float(n.replace(",", "")), 1) for n in _NUM.findall(obj)}
    return found


def unsupported_numbers(text: str, payload: dict) -> list[str]:
    """설명문에 있지만 payload에 없는 숫자. 1~20 사이 정수(개수 표현)는 허용."""
    allowed = _numbers_in(payload)
    bad = []
    for n in _NUM.findall(text):
        v = round(float(n.replace(",", "")), 1)
        if v in allowed or (v.is_integer() and 1 <= v <= 20):
            continue
        bad.append(n)
    return bad


SYSTEM_PROMPT = """당신은 구청 빈집 정비 담당 공무원이 사업 검토 문서에 바로 옮겨 쓸 수 있는 추천 근거를 쓰는 보조자입니다.

입력 JSON은 최적화 엔진의 계산 결과입니다. 판단은 이미 엔진이 끝냈고, 당신의 일은 그 결과를 행정 문서 문체로 설명하는 것입니다.

규칙:
- 숫자는 JSON에 있는 값만 그대로 쓰세요. 새로 계산하거나 반올림하거나 추정하지 마세요. 문장 속 숫자는 자동 검증되며, JSON에 없는 숫자가 하나라도 있으면 설명 전체가 폐기됩니다.
- 비율을 말할 때는 improvement_vs_naive_pct, improvement_vs_cheapest_pct 값을 그대로 쓰세요.
- 정책 근거는 policy_refs에 있는 내용만 인용하고, 보도 기준이라는 단서를 유지하세요.
- over_support_cap이 true인 빈집이 있으면 검토가 필요하다고 짚어 주세요.
- 단순 합산 방식의 계산상 점수(naive_score)와 실제 편익(actual_benefit)의 차이가 왜 생기는지(같은 주민을 여러 번 셈) 한 문장으로 설명하세요.
- 5~7문장의 한국어 평문으로 쓰세요. 머리말이나 마크다운 없이 본문만 쓰세요."""


def llm_explanation(payload: dict) -> tuple[str, dict]:
    """Claude로 설명을 생성하고 숫자를 검증한다. (설명문, 메타정보) 반환. 실패 시 기본 설명으로 대체."""
    import anthropic

    meta: dict = {"source": "template"}
    try:
        client = anthropic.Anthropic()
        response = client.beta.messages.create(
            model="claude-opus-5-5",
            max_tokens=16000,
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",          # 안전 분류기가 거절하면 서버가 다른 모델로 재시도
            output_config={"effort": "low"},  # 계산은 엔진이 끝냈으므로 낮은 effort로 충분
            system=SYSTEM_PROMPT,
            messages=[{"role": "user", "content": json.dumps(payload, ensure_ascii=False, indent=2)}],
        )
    except anthropic.AuthenticationError:
        meta["error"] = "API 인증 실패 (ANTHROPIC_API_KEY 또는 ant auth login 확인)"
        return template_explanation(payload), meta
    except anthropic.RateLimitError:
        meta["error"] = "요청 한도 초과, 잠시 후 다시 시도"
        return template_explanation(payload), meta
    except anthropic.APIStatusError as e:
        meta["error"] = f"API 오류 ({e.status_code}): {e.message}"
        return template_explanation(payload), meta
    except anthropic.APIConnectionError:
        meta["error"] = "네트워크 오류"
        return template_explanation(payload), meta
    except TypeError as e:  # 인증 정보가 아예 없을 때 SDK가 요청 전에 던지는 오류
        if "authentication" not in str(e):
            raise
        meta["error"] = "API 인증 정보 없음 (ANTHROPIC_API_KEY 설정 또는 ant auth login 필요)"
        return template_explanation(payload), meta

    if response.stop_reason == "refusal":
        meta["error"] = "모델이 응답을 거절함"
        return template_explanation(payload), meta
    text = "".join(b.text for b in response.content if b.type == "text").strip()
    bad = unsupported_numbers(text, payload)
    if bad:
        meta.update(error="근거 없는 숫자 발견, 기본 설명으로 대체", unsupported=bad, rejected_text=text)
        return template_explanation(payload), meta
    meta = {"source": "llm", "model": response.model}
    return text, meta
