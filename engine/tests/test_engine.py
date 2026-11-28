import random

import pytest

from rezip.explain import build_payload, template_explanation, unsupported_numbers
from rezip.model import Candidate, DemandUnit, Option, Params, Scenario, benefit
from rezip.optimize import brute_force, cheapest_first, compare, solve_coverage, solve_naive
from rezip.scenarios import synthetic_grid, toy_example


def keys(r):
    return sorted(o.candidate for o in r.picks)


def test_toy_matches_prd_section_13():
    scn, p = toy_example(), Params(budget=10000)
    a, b, c = compare(scn, p)
    assert (keys(a), a.cost, a.naive, a.actual) == (["A", "B", "C", "F"], 7700, 269, 237)
    assert (keys(b), b.cost, b.naive, b.actual) == (["A", "B", "E", "F"], 9100, 297, 210)
    assert (keys(c), c.cost, c.actual) == (["A", "B", "C", "D"], 9300, 276)


def test_overlap_counted_once():
    scn, p = toy_example(), Params(budget=10000)
    a = next(o for o in scn.options if o.candidate == "A")
    e = next(o for o in scn.options if o.candidate == "E")
    assert benefit(scn, [a, e], p) == 85 + 79 - 55  # P1(55)은 한 번만


def _random_scenario(seed):
    rng = random.Random(seed)
    types = ["parking", "shelter", "garden"]
    units = {f"u{i}": DemandUnit(f"u{i}", rng.choice(types), rng.randint(1, 50)) for i in range(30)}
    cands, opts = {}, []
    for k in range(8):
        cid = f"c{k}"
        cands[cid] = Candidate(cid, consent=rng.random() < 0.5)
        for t in rng.sample(types, rng.randint(1, 3)):
            pool = [u for u, du in units.items() if du.type == t]
            cov = frozenset(rng.sample(pool, min(len(pool), rng.randint(1, 5))))
            opts.append(Option(cid, t, rng.randint(10, 40) * 100, cov))
    return Scenario("random", units, cands, opts)


@pytest.mark.parametrize("seed", range(15))
def test_cpsat_equals_brute_force(seed):
    scn = _random_scenario(seed)
    p = Params(budget=random.Random(seed).randint(30, 90) * 100,
               weights={"shelter": 1.5}, consent_only=seed % 3 == 0)
    assert solve_coverage(scn, p).actual == pytest.approx(brute_force(scn, p).actual)


@pytest.mark.parametrize("budget", [3000, 8000, 15000, 25000])
def test_grid_constraints_and_dominance(budget):
    scn, p = synthetic_grid(), Params(budget=budget)
    a, b, c = compare(scn, p)
    for r in (a, b, c):
        assert r.cost <= budget
        assert len({o.candidate for o in r.picks}) == len(r.picks)  # 빈집 하나에 용도 하나
    assert c.actual >= a.actual - 1e-6 and c.actual >= b.actual - 1e-6


def test_consent_only():
    scn = synthetic_grid()
    r = solve_coverage(scn, Params(budget=15000, consent_only=True))
    assert r.picks and all(scn.candidates[o.candidate].consent for o in r.picks)


def test_max_per_type():
    scn = synthetic_grid()
    r = solve_coverage(scn, Params(budget=30000, max_per_type={"parking": 1}))
    assert sum(o.type == "parking" for o in r.picks) <= 1


def test_template_numbers_are_all_supported():
    scn, p = synthetic_grid(), Params(budget=10000)
    payload = build_payload(scn, p, compare(scn, p))
    assert unsupported_numbers(template_explanation(payload), payload) == []


def test_number_guard_catches_invented_numbers():
    scn, p = toy_example(), Params(budget=10000)
    payload = build_payload(scn, p, compare(scn, p))
    assert unsupported_numbers("실제 편익은 276이고 단순 합산은 210입니다.", payload) == []
    assert unsupported_numbers("실제 편익은 312로 48% 개선됩니다.", payload) == ["312", "48"]


# ---- 대구 남구 실데이터 ----
from rezip.namgu import build_scenario as namgu_scenario, run_budget  # noqa: E402


def test_namgu_population_preserved():
    scn = namgu_scenario("parking")
    assert round(sum(c["pop"] for c in scn.extra["cells"])) == 136119


@pytest.mark.parametrize("t,budget", [("parking", 12000), ("shelter", 8000)])
def test_namgu_rezip_beats_baselines(t, budget):
    a, b, c = run_budget(namgu_scenario(t), budget)
    assert c["cost"] <= budget and c["actual"] >= a["actual"] and c["actual"] >= b["actual"]
    assert c["newly"] > a["newly"]


def test_crosscheck_with_spopt():
    """pysal/spopt MCLP로 같은 문제를 풀면 RE:ZIP 엔진과 같은 편익이 나와야 한다."""
    pytest.importorskip("spopt")
    from rezip.crosscheck import spopt_mclp
    scn = namgu_scenario("shelter")
    rz = solve_coverage(scn, Params(budget=8000), time_limit=60)
    _, sp_val = spopt_mclp(scn, 8000 // 1700)
    assert rz.actual == pytest.approx(sp_val, abs=1.0)
