"""RE:ZIP 프로토타입 CLI.

  python -m rezip toy                     # PRD 13장 예시 재현
  python -m rezip grid --budget 10000     # 가상 격자 시나리오
  python -m rezip grid --consent-only     # 선정 모드 (동의 빈집만)
  python -m rezip grid --weights shelter=1.5,parking=0.8
  python -m rezip grid --llm              # Claude로 근거 설명 생성 (숫자 검증 포함)
  python -m rezip export-web              # 웹 데모용 web/data.js 생성
  python -m rezip namgu-export            # 대구 남구 실데이터 MVP용 web/namgu_data.js 생성
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from .explain import build_payload, llm_explanation, template_explanation
from .model import FACILITY_LABELS, Params
from .optimize import compare
from .scenarios import synthetic_grid, toy_example


def _weights(s: str | None) -> dict[str, float]:
    if not s:
        return {}
    out = {}
    for part in s.split(","):
        k, v = part.split("=")
        if k.strip() not in FACILITY_LABELS:
            raise SystemExit(f"알 수 없는 시설 유형: {k} (가능: {', '.join(FACILITY_LABELS)})")
        out[k.strip()] = float(v)
    return out


def _print_table(scn, results):
    print(f"\n{'방식':<22}{'비용(만원)':>10}{'계산상 점수':>12}{'실제 편익':>12}   조합")
    for r in results:
        picks = " + ".join(f"{o.candidate}({FACILITY_LABELS[o.type]})" for o in r.picks)
        print(f"{r.method:<22}{r.cost:>10,}{r.naive:>12,.1f}{r.actual:>12,.1f}   {picks}")


def run(scn, params: Params, use_llm: bool):
    print(f"== {scn.name} ==\n{scn.note}\n예산 {params.budget:,}만원"
          + (" · 선정 모드(동의 빈집만)" if params.consent_only else ""))
    results = compare(scn, params)
    _print_table(scn, results)
    payload = build_payload(scn, params, results)
    if use_llm:
        text, meta = llm_explanation(payload)
        print(f"\n[설명 출처: {meta['source']}]" + (f" {meta.get('error', '')}" if meta.get("error") else ""))
        if meta.get("unsupported"):
            print(f"  폐기된 숫자: {meta['unsupported']}")
    else:
        text = template_explanation(payload)
    print("\n" + text)


def export_web(path: Path):
    scn = synthetic_grid()
    data = {
        "name": scn.name, "note": scn.note, **scn.extra,
        "labels": FACILITY_LABELS,
        "candidates": [{"id": c.id, "label": c.label, "consent": c.consent, "x": c.x, "y": c.y}
                       for c in scn.candidates.values()],
        "options": [{"candidate": o.candidate, "type": o.type, "cost": o.cost, "maintenance": o.maintenance,
                     "covers": sorted(int(u.split("@")[1]) for u in o.covers)} for o in scn.options],
        # 유형별 격자 값 (부족도 × 대상 인구)과 대상 인구
        "values": {t: [round(scn.units[f"{t}@{i}"].value, 2) for i in range(len(scn.extra["cells"]))]
                   for t in FACILITY_LABELS},
        "targetPop": {t: [scn.units[f"{t}@{i}"].population for i in range(len(scn.extra["cells"]))]
                      for t in FACILITY_LABELS},
    }
    path.write_text("// python -m rezip export-web 으로 생성됨. 직접 수정하지 마세요.\nwindow.REZIP_DATA = "
                    + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    print(f"written {path} ({path.stat().st_size:,} bytes)")


def main():
    ap = argparse.ArgumentParser(prog="rezip", description="RE:ZIP AI 프로토타입")
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("toy", "grid"):
        p = sub.add_parser(name)
        p.add_argument("--budget", type=int, default=10000, help="예산 (만원)")
        p.add_argument("--weights", help="시설 유형 가중치, 예: shelter=1.5,parking=0.8")
        p.add_argument("--consent-only", action="store_true", help="선정 모드: 동의 빈집만")
        p.add_argument("--maintenance", type=float, default=0.0, help="유지비 반영 계수 λ")
        p.add_argument("--llm", action="store_true", help="Claude로 근거 설명 생성")
    sub.add_parser("namgu-export", help="대구 남구 실데이터 MVP용 web/namgu_data.js 생성")
    w = sub.add_parser("export-web")
    w.add_argument("--out", default=str(Path(__file__).resolve().parent.parent.parent / "web" / "data.js"))
    a = ap.parse_args()

    if a.cmd == "namgu-export":
        from .namgu import export_web as namgu_export
        namgu_export(Path(__file__).resolve().parent.parent.parent / "web" / "namgu_data.js")
        return
    if a.cmd == "export-web":
        export_web(Path(a.out))
        return
    scn = toy_example() if a.cmd == "toy" else synthetic_grid()
    params = Params(budget=a.budget, weights=_weights(a.weights),
                    maintenance_lambda=a.maintenance, consent_only=a.consent_only)
    run(scn, params, a.llm)


if __name__ == "__main__":
    main()
