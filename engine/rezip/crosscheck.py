"""교차 검증: RE:ZIP 엔진(OR-Tools CP-SAT) 결과를 pysal/spopt의 MCLP(PuLP·CBC)로 다시 풀어 비교.

  python -m rezip.crosscheck            # 결과를 표로 출력하고 docs/crosscheck.md 작성

비교 방법
- 같은 입력: 남구 100m 격자 수요(부족도 × 수요 인구), 같은 후보 격자, 같은 직선 반경
- RE:ZIP은 '예산 ≤ B' 제약, spopt MCLP는 '시설 수 = p' 제약이다. 정비비가 유형별로 같으므로
  p = floor(B / 1곳 정비비)이면 같은 문제다 (시설을 더 둬서 편익이 줄지 않으므로 RE:ZIP도 p곳을 고른다).
- 목적함수 값(덮인 수요 가중치 합)이 같으면 두 도구가 같은 최적해 값을 찾은 것이다.
  같은 값을 내는 위치 조합이 여럿일 수 있어, 위치 자체는 다를 수 있다.
"""
from __future__ import annotations

import math
import time
from pathlib import Path

import numpy as np
import pulp
from spopt.locate import MCLP

from .model import Params, benefit
from .namgu import ROOT, TYPES, build_scenario
from .optimize import solve_coverage

BUDGETS = {"parking": [3000, 6000, 9000, 12000, 15000, 30000], "shelter": [2000, 4000, 6000, 8000, 12000, 20000]}


def spopt_mclp(scn, p_sites: int):
    cells, t = scn.extra["cells"], scn.extra["type"]
    r = TYPES[t]["radius"]
    demand = [i for i, c in enumerate(cells) if scn.units[f"{t}@{i}"].value > 0]
    cands = sorted({int(o.candidate[1:]) for o in scn.options})
    dxy = np.array([[cells[i]["x"], cells[i]["y"]] for i in demand])
    cxy = np.array([[cells[j]["x"], cells[j]["y"]] for j in cands])
    cost = np.sqrt(((dxy[:, None, :] - cxy[None, :, :]) ** 2).sum(axis=2))   # 직선 거리 (m)
    weights = np.array([scn.units[f"{t}@{i}"].value for i in demand])
    model = MCLP.from_cost_matrix(cost, weights, service_radius=r + 1e-6, p_facilities=p_sites, name=f"rezip-{t}")
    model = model.solve(pulp.PULP_CBC_CMD(msg=False))
    chosen = [cands[k] for k, v in enumerate(model.fac_vars) if v.value() and v.value() > 0.5]
    # 같은 기준(중복 1회)으로 편익을 다시 계산
    opts = {int(o.candidate[1:]): o for o in scn.options}
    return chosen, benefit(scn, [opts[j] for j in chosen], Params(budget=10**9))


def main():
    rows = []
    for t, budgets in BUDGETS.items():
        scn = build_scenario(t)
        cost1 = TYPES[t]["cost"]
        for b in budgets:
            p = b // cost1
            t0 = time.time(); rz = solve_coverage(scn, Params(budget=b), time_limit=60); t_rz = time.time() - t0
            t0 = time.time(); chosen, sp_val = spopt_mclp(scn, p); t_sp = time.time() - t0
            same_sites = sorted(int(o.candidate[1:]) for o in rz.picks) == sorted(chosen)
            diff = rz.actual - sp_val
            rows.append((TYPES[t]["label"], b, p, round(rz.actual, 1), round(sp_val, 1), round(diff, 2),
                         "같음" if same_sites else "다름", rz.optimal, round(t_rz, 1), round(t_sp, 1)))
            print(rows[-1], flush=True)

    ok = all(abs(r[5]) <= 1.0 for r in rows)
    lines = [
        "# 교차 검증: RE:ZIP 엔진 vs pysal/spopt MCLP",
        "",
        f"실행: `python -m rezip.crosscheck` · 도구: OR-Tools CP-SAT(RE:ZIP) / pysal spopt MCLP + PuLP CBC",
        "",
        "같은 입력(남구 100m 격자 수요, 같은 후보 격자, 같은 직선 반경)을 두 도구로 풀어 목적함수(중복 1회로 센 편익)를 비교했습니다. "
        "정비비가 유형별로 같아 '예산 ≤ B'는 '시설 수 = floor(B/정비비)'와 같은 문제입니다.",
        "",
        "| 시설 | 예산(만원) | 시설 수 | RE:ZIP 편익 | spopt 편익 | 차이 | 선택 위치 | RE:ZIP 최적 증명 | RE:ZIP 시간(초) | spopt 시간(초) |",
        "|---|---:|---:|---:|---:|---:|---|---|---:|---:|",
        *[f"| {r[0]} | {r[1]:,} | {r[2]} | {r[3]:,} | {r[4]:,} | {r[5]} | {r[6]} | {'예' if r[7] else '아니오(시간 제한)'} | {r[8]} | {r[9]} |" for r in rows],
        "",
        "**결론:** " + ("모든 경우 두 도구의 편익 값이 일치(차이 1 이하, 정수 변환 반올림 오차)합니다. RE:ZIP 엔진이 표준 공간최적화 도구와 같은 최적값을 찾습니다."
                       if ok else "일부 경우 값이 다릅니다. 위 표의 차이를 확인하세요."),
        "",
        "선택 위치가 '다름'인 경우는 같은 편익을 내는 위치 조합이 여럿이라 두 도구가 서로 다른 조합을 고른 것입니다(값은 같음).",
        "",
        "한계: 두 도구 모두 같은 가정(직선 거리, 추정 빈집 기반 후보 격자, 부족도 식)을 씁니다. 교차 검증은 '최적화 계산이 맞는지'를 확인할 뿐, 가정 자체를 검증하지는 않습니다.",
    ]
    out = ROOT / "docs" / "crosscheck.md"
    out.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"written {out}")


if __name__ == "__main__":
    main()
