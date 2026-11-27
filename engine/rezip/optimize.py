"""조합 결정 엔진 (PRD v0.2 12장).

- solve_coverage : 예산 제약 최대 커버링 입지 문제 (OR-Tools CP-SAT)
- solve_naive    : 비교 기준 ⓑ 개별 점수 단순 합산 최대화
- cheapest_first : 비교 기준 ⓐ 비용 낮은 순 선정
- brute_force    : 소규모 검증용 완전 탐색
"""
from __future__ import annotations

from dataclasses import dataclass
from itertools import product

from ortools.sat.python import cp_model

from .model import Option, Params, Scenario, benefit, naive_score, standalone

SCALE = 100  # CP-SAT은 정수만 다루므로 편익을 100배해 반올림한다


@dataclass
class Result:
    method: str
    picks: list[Option]
    cost: int
    naive: float      # 계산상 점수 (단순 합산)
    actual: float     # 실제 편익 (중복 제거)
    remaining: int
    optimal: bool = True


def _allowed(scn: Scenario, params: Params) -> list[Option]:
    opts = []
    for o in scn.options:
        if params.consent_only and not scn.candidates[o.candidate].consent:
            continue
        if params.w(o.type) <= 0:
            continue
        opts.append(o)
    return opts


def _result(method: str, scn: Scenario, picks: list[Option], params: Params, optimal=True) -> Result:
    cost = sum(o.cost for o in picks)
    return Result(method, picks, cost, naive_score(scn, picks, params), benefit(scn, picks, params),
                  params.budget - cost, optimal)


def _base_model(scn: Scenario, opts: list[Option], params: Params):
    m = cp_model.CpModel()
    x = {o.key: m.NewBoolVar(f"x[{o.key}]") for o in opts}
    m.Add(sum(o.cost * x[o.key] for o in opts) <= params.budget)          # 예산 제약
    by_cand: dict[str, list[Option]] = {}
    for o in opts:
        by_cand.setdefault(o.candidate, []).append(o)
    for group in by_cand.values():                                        # 빈집 하나에 용도 하나
        m.Add(sum(x[o.key] for o in group) <= 1)
    for t, cap in params.max_per_type.items():                            # 다양성 제약 (선택)
        m.Add(sum(x[o.key] for o in opts if o.type == t) <= cap)
    return m, x


def _solve(m: cp_model.CpModel, time_limit: float):
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit
    solver.parameters.num_workers = 8
    status = solver.Solve(m)
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        raise RuntimeError("해를 찾지 못했습니다")
    return solver, status == cp_model.OPTIMAL


def solve_coverage(scn: Scenario, params: Params, time_limit: float = 10.0) -> Result:
    opts = _allowed(scn, params)
    m, x = _base_model(scn, opts, params)
    # y[u] = 1 이면 수요 단위 u가 하나 이상의 같은 유형 시설 도보권에 포함됨
    covering: dict[str, list[Option]] = {}
    for o in opts:
        for u in o.covers:
            covering.setdefault(u, []).append(o)
    y = {}
    for u, os_ in covering.items():
        coef = round(params.w(scn.units[u].type) * scn.units[u].value * SCALE)
        if coef <= 0:
            continue
        y[u] = (m.NewBoolVar(f"y[{u}]"), coef)
        m.Add(y[u][0] <= sum(x[o.key] for o in os_))
    maint = [round(params.maintenance_lambda * o.maintenance * SCALE) * x[o.key] for o in opts]
    m.Maximize(sum(coef * var for var, coef in y.values()) - sum(maint))
    solver, optimal = _solve(m, time_limit)
    picks = [o for o in opts if solver.Value(x[o.key])]
    return _result("RE:ZIP 커버리지 최적화", scn, picks, params, optimal)


def solve_naive(scn: Scenario, params: Params, time_limit: float = 10.0) -> Result:
    opts = _allowed(scn, params)
    m, x = _base_model(scn, opts, params)
    m.Maximize(sum(round(standalone(scn, o, params) * SCALE) * x[o.key] for o in opts))
    solver, optimal = _solve(m, time_limit)
    picks = [o for o in opts if solver.Value(x[o.key])]
    return _result("ⓑ 단순 합산 최대화", scn, picks, params, optimal)


def cheapest_first(scn: Scenario, params: Params) -> Result:
    """빈집마다 개별 점수가 가장 높은 용도를 정한 뒤, 비용이 낮은 빈집부터 예산이 허락하는 만큼 선정."""
    opts = _allowed(scn, params)
    best: dict[str, Option] = {}
    for o in opts:
        cur = best.get(o.candidate)
        if cur is None or standalone(scn, o, params) > standalone(scn, cur, params):
            best[o.candidate] = o
    picks, spent = [], 0
    for o in sorted(best.values(), key=lambda o: (o.cost, o.candidate)):
        if spent + o.cost <= params.budget:
            picks.append(o)
            spent += o.cost
    return _result("ⓐ 비용 낮은 순", scn, picks, params)


def brute_force(scn: Scenario, params: Params) -> Result:
    """후보 10개 이하에서 쓰는 완전 탐색. CP-SAT 결과 검증용."""
    opts = _allowed(scn, params)
    cands = sorted({o.candidate for o in opts})
    if len(cands) > 10:
        raise ValueError("완전 탐색은 후보 10개 이하에서만 사용합니다")
    choices = [[None] + [o for o in opts if o.candidate == c] for c in cands]
    best_val, best_picks = float("-inf"), []
    for combo in product(*choices):
        picks = [o for o in combo if o is not None]
        if sum(o.cost for o in picks) > params.budget:
            continue
        if any(sum(1 for o in picks if o.type == t) > cap for t, cap in params.max_per_type.items()):
            continue
        val = benefit(scn, picks, params)
        if val > best_val + 1e-9:
            best_val, best_picks = val, picks
    return _result("완전 탐색", scn, best_picks, params)


def compare(scn: Scenario, params: Params) -> list[Result]:
    """세 방식을 한 번에 실행 (화면의 비교표와 같은 순서)."""
    return [cheapest_first(scn, params), solve_naive(scn, params), solve_coverage(scn, params)]


def marginal_contributions(scn: Scenario, picks: list[Option], params: Params) -> dict[str, float]:
    """조합에서 각 선택지를 뺐을 때 줄어드는 편익 (추천 근거 설명용)."""
    total = benefit(scn, picks, params)
    return {o.key: total - benefit(scn, [p for p in picks if p is not o], params) for o in picks}
