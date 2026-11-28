"""대구 남구 실데이터 MVP: 발굴 모드 (PRD v0.2 9장).

실제 데이터
  - 행정동 경계 13개 (OSM)                        data/osm/namgu_boundaries.geojson
  - 동별 빈집 수·등급 (2025.6.1)                   data/namgu_vacant_by_dong.csv
  - 주차장 40곳, 도시공원 23곳 (좌표)               data/facilities/*.csv
  - 집계구 288개 인구·65세 이상 추정 (SGIS 2024)    data/sgis/namgu_oa.geojson

가정
  - 목적: 지금 이용권(직선 반경) 밖에 사는 수요 인구 중 새로 이용권에 들어오는 인구를 최대화 (중복 1회).
  - 수요: 주차장 = 총인구, 쉼터·소공원 = 65세 이상 인구. 집계구 인구를 그 안의 100m 격자에 고르게 나눈다.
  - 거리: 직선 거리. OSM 도로망이 연결되면 도보 네트워크 거리로 바꾼다.
  - 후보지: 빈집이 있을 법한 격자. 동별 실제 빈집 수를 SGIS 집계구 단독주택 분포대로 나눈 '추정 빈집'이
    0.3호 이상인 곳만 후보로 둔다. 결과는 "이 구역의 빈집 소유자를 먼저 접촉"하는 우선순위로 쓴다.

  python -m rezip namgu-export     # web/namgu_data.js 생성 (예산별 결과 미리 계산)
"""
from __future__ import annotations

import csv
import json
import math
from pathlib import Path

from .model import Candidate, DemandUnit, Option, Params, Scenario, benefit, standalone
from .optimize import Result, _result, solve_coverage, solve_naive

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data"
CELL_M = 100
VAC_MIN = 0.3  # 추정 빈집이 이보다 적은 구역은 후보에서 뺀다 (빈집이 있을 법한 곳만)
TYPES = {  # 실데이터로 공급을 알 수 있는 유형만 사용. target = 수요 인구
    "parking": {"label": "주차장", "radius": 300, "cost": 2700, "target": "pop", "target_label": "주민"},
    "shelter": {"label": "쉼터·소공원", "radius": 500, "cost": 1700, "target": "pop65", "target_label": "65세 이상 주민"},
}
SUPPLY_FILES = {"parking": "namgu_parking.csv", "shelter": "namgu_parks.csv"}


# ---- 좌표 ------------------------------------------------------------------
class Proj:
    """경위도 → 남구 중심 기준 미터 좌표 (작은 지역이라 등장방형 근사로 충분)."""

    def __init__(self, lon0, lat0):
        self.lon0, self.lat0 = lon0, lat0
        self.kx = 111320 * math.cos(math.radians(lat0))
        self.ky = 110540

    def fwd(self, lon, lat):
        return (lon - self.lon0) * self.kx, (lat - self.lat0) * self.ky

    def inv(self, x, y):
        return self.lon0 + x / self.kx, self.lat0 + y / self.ky


def _rings(geom):
    polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
    return polys


def _inside(x, y, poly):
    """poly: [외곽 ring, 구멍 ring...] (미터 좌표). 짝수-홀수 규칙."""
    c = False
    for ring in poly:
        n = len(ring)
        j = n - 1
        for i in range(n):
            xi, yi = ring[i]
            xj, yj = ring[j]
            if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
                c = not c
            j = i
    return c


# ---- 시나리오 ----------------------------------------------------------------
def load():
    geo = json.loads((DATA / "osm" / "namgu_boundaries.geojson").read_text(encoding="utf-8"))
    gu = next(f for f in geo["features"] if f["properties"]["level"] == "gu")
    dongs = [f for f in geo["features"] if f["properties"]["level"] == "dong"]
    lons = [p[0] for poly in _rings(gu["geometry"]) for p in poly[0]]
    lats = [p[1] for poly in _rings(gu["geometry"]) for p in poly[0]]
    proj = Proj((min(lons) + max(lons)) / 2, (min(lats) + max(lats)) / 2)
    to_m = lambda geom: [[[proj.fwd(*p) for p in ring] for ring in poly] for poly in _rings(geom)]
    gu_m = to_m(gu["geometry"])
    dong_m = {d["properties"]["name"]: to_m(d["geometry"]) for d in dongs}

    vacant = {r["동명"]: r for r in csv.DictReader((DATA / "namgu_vacant_by_dong.csv").open(encoding="utf-8"))}
    supply = {}
    for t, fn in SUPPLY_FILES.items():
        rows = list(csv.DictReader((DATA / "facilities" / fn).open(encoding="utf-8")))
        supply[t] = [{"name": r.get("prkplceNm") or r.get("parkNm"), "lon": float(r["longitude"]),
                      "lat": float(r["latitude"]), "xy": proj.fwd(float(r["longitude"]), float(r["latitude"]))}
                     for r in rows if r.get("latitude")]

    # 100m 격자, 남구 안에 있는 칸만
    xs = [p[0] for poly in gu_m for p in poly[0]]
    ys = [p[1] for poly in gu_m for p in poly[0]]
    cells = []
    y = math.floor(min(ys) / CELL_M) * CELL_M + CELL_M / 2
    while y < max(ys):
        x = math.floor(min(xs) / CELL_M) * CELL_M + CELL_M / 2
        while x < max(xs):
            if any(_inside(x, y, poly) for poly in gu_m):
                dong = next((n for n, polys in dong_m.items() if any(_inside(x, y, p) for p in polys)), None)
                if dong:
                    cells.append({"x": x, "y": y, "dong": dong})
            x += CELL_M
        y += CELL_M
    # 집계구 인구를 격자에 나눠 담는다 (격자 중심이 하나도 없는 작은 집계구는 가장 가까운 격자에)
    oa = json.loads((DATA / "sgis" / "namgu_oa.geojson").read_text(encoding="utf-8"))["features"]
    housing = {r["oa_cd"]: r for r in csv.DictReader((DATA / "sgis" / "namgu_oa_housing.csv").open(encoding="utf-8"))}
    for c in cells:
        c["pop"] = c["pop65"] = c["det"] = 0.0
    for f in oa:
        pop, pop65 = f["properties"]["pop"] or 0, f["properties"]["pop65"] or 0
        h = housing.get(f["properties"]["oa_cd"], {})
        det = float(h["단독주택수"]) if h.get("단독주택수") else (1.0 if h else 0.0)  # SGIS가 가린 작은 값은 1로
        polys = to_m(f["geometry"])
        inside = [c for c in cells if any(_inside(c["x"], c["y"], p) for p in polys)]
        if not inside:
            pts = [pt for p in polys for pt in p[0]]
            cx, cy = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
            inside = [min(cells, key=lambda c: (c["x"] - cx) ** 2 + (c["y"] - cy) ** 2)]
        for c in inside:
            c["pop"] += pop / len(inside)
            c["pop65"] += pop65 / len(inside)
            c["det"] += det / len(inside)
    # 구역별 추정 빈집 = 동 빈집 수 × (구역 단독주택 / 동 단독주택). 빈집은 대부분 단독주택이라는 가정
    det_by_dong: dict[str, float] = {}
    for c in cells:
        det_by_dong[c["dong"]] = det_by_dong.get(c["dong"], 0) + c["det"]
    for c in cells:
        tot = det_by_dong.get(c["dong"]) or 1
        c["vac"] = int(vacant[c["dong"]]["소계"]) * c["det"] / tot
    return proj, dongs, dong_m, vacant, supply, cells


_CACHE = {}


def build_scenario(t: str):
    """유형 t 하나만 담은 시나리오 (주차장과 쉼터는 비용·반경·수요가 달라 따로 최적화한다)."""
    if "base" not in _CACHE:
        _CACHE["base"] = load()
    proj, dongs, dong_m, vacant, supply, cells = _CACHE["base"]
    spec = TYPES[t]
    units: dict[str, DemandUnit] = {}
    gap = []
    for i, c in enumerate(cells):
        d = min((math.hypot(c["x"] - s["xy"][0], c["y"] - s["xy"][1]) for s in supply[t]), default=1e9)
        g = min(1.0, d / (2 * spec["radius"]))  # 부족도: 기존 시설까지 거리 / 기준거리(반경×2)
        gap.append({"g": round(g, 3), "out": d > spec["radius"], "d": d})
        demand = c[spec["target"]]
        # 목적: 지금 이용권(직선 반경) 밖에 사는 수요 인구를 새로 덮는 것 (고전적 MCLP의 '미충족 수요 커버').
        # 이미 이용권 안에 있는 사람은 가치 0 → 최적화 값 = '새로 이용권에 들어온 인구'
        units[f"{t}@{i}"] = DemandUnit(f"{t}@{i}", t, demand if d > spec["radius"] else 0.0, demand)

    index: dict[tuple[int, int], list[int]] = {}
    for i, c in enumerate(cells):
        index.setdefault((int(c["x"] // CELL_M), int(c["y"] // CELL_M)), []).append(i)

    def within(c, r):
        k = int(r // CELL_M) + 1
        cx, cy = int(c["x"] // CELL_M), int(c["y"] // CELL_M)
        for dx in range(-k, k + 1):
            for dy in range(-k, k + 1):
                for j in index.get((cx + dx, cy + dy), []):
                    if math.hypot(cells[j]["x"] - c["x"], cells[j]["y"] - c["y"]) <= r:
                        yield j

    cands, opts = {}, []
    for i, c in enumerate(cells):
        if c["pop"] < 1 or c["vac"] < VAC_MIN:  # 사람이 없거나 단독주택(빈집)이 거의 없는 구역은 후보에서 뺀다
            continue
        cid = f"c{i}"
        cands[cid] = Candidate(cid, label=f"{c['dong']} 구역", consent=True, x=c["x"], y=c["y"])
        cov = frozenset(f"{t}@{j}" for j in within(c, spec["radius"]) if units[f"{t}@{j}"].value > 0)
        if cov:
            opts.append(Option(cid, t, spec["cost"], cov))
    return Scenario(f"대구 남구 실데이터 · {spec['label']}", units, cands, opts,
                    note="동 경계·빈집 수·주차장·공원·집계구 인구는 실제 데이터, 거리는 직선 거리.",
                    extra={"proj": proj, "dongs": dongs, "dong_m": dong_m, "vacant": vacant,
                           "supply": supply, "cells": cells, "gap": gap, "type": t})


def vacant_first(scn: Scenario, params: Params) -> Result:
    """비교 기준: 빈집이 많은 동부터, 동 안에서 개별 효과가 가장 큰 자리를 하나씩 고른다 (흔한 직관적 방식)."""
    vacant, cells = scn.extra["vacant"], scn.extra["cells"]
    order = sorted(vacant, key=lambda d: -int(vacant[d]["소계"]))
    by_dong: dict[str, list[Option]] = {}
    for o in scn.options:
        by_dong.setdefault(cells[int(o.candidate[1:])]["dong"], []).append(o)
    for d in by_dong:
        by_dong[d].sort(key=lambda o: -standalone(scn, o, params))
    picks, spent, used, k = [], 0, set(), 0
    progress = True
    while progress:
        progress = False
        for d in order:
            for o in by_dong.get(d, []):
                if o.candidate in used:
                    continue
                if spent + o.cost <= params.budget:
                    picks.append(o); used.add(o.candidate); spent += o.cost; progress = True
                break
    return _result("ⓐ 빈집 많은 동부터", scn, picks, params)


def dong_table(scns: dict[str, Scenario]):
    """행정동별 요약: 빈집, 인구, 유형별 기존 시설 수와 도보권 밖 인구 비율."""
    any_scn = next(iter(scns.values()))
    cells, vacant = any_scn.extra["cells"], any_scn.extra["vacant"]
    pop = {r["동명"]: r for r in csv.DictReader((DATA / "sgis" / "namgu_dong_population.csv").open(encoding="utf-8"))}
    rows = []
    for d, v in vacant.items():
        idx = [i for i, c in enumerate(cells) if c["dong"] == d]
        row = {"dong": d, "vacant": int(v["소계"]), "g1": int(v["1등급"]), "g2": int(v["2등급"]), "g3": int(v["3등급"]),
               "pop": int(pop[d]["총인구"]), "pop65": int(pop[d]["65세이상_추정"]), "avg_age": float(pop[d]["평균연령"])}
        for t, scn in scns.items():
            target = TYPES[t]["target"]
            tot = sum(cells[i][target] for i in idx) or 1
            out = sum(cells[i][target] for i in idx if scn.extra["gap"][i]["out"])
            row[f"{t}_out"] = round(out / tot, 3)       # 도보권 밖에 사는 수요 인구 비율
            row[f"{t}_out_pop"] = round(out)
            row[f"{t}_n"] = sum(1 for s in scn.extra["supply"][t] if _dong_of(scn, s["xy"]) == d)
        rows.append(row)
    return rows


def _dong_of(scn, xy):
    return next((n for n, polys in scn.extra["dong_m"].items() if any(_inside(xy[0], xy[1], p) for p in polys)), None)


def run_budget(scn: Scenario, budget: int):
    p = Params(budget=budget)
    cells, proj = scn.extra["cells"], scn.extra["proj"]
    res = [vacant_first(scn, p), solve_naive(scn, p, time_limit=20), solve_coverage(scn, p, time_limit=30)]
    out = []
    for r in res:
        picks = []
        for o in r.picks:
            c = cells[int(o.candidate[1:])]
            picks.append({"dong": c["dong"], "cost": o.cost, "solo": round(standalone(scn, o, p)), "vac": round(c["vac"], 1), "ci": int(o.candidate[1:]),
                          "lonlat": [round(v, 6) for v in proj.inv(c["x"], c["y"])]})
        covered = set().union(*[o.covers for o in r.picks]) if r.picks else set()
        gap = scn.extra["gap"]  # 지금 도보권 밖에 살던 사람만 '새로 걸어갈 수 있게 된 인구'로 센다
        newly = sum(scn.units[u].population for u in covered if gap[int(u.split("@")[1])]["out"])
        out.append({"method": r.method, "cost": r.cost, "naive": round(r.naive), "actual": round(r.actual),
                    "newly": round(newly), "optimal": r.optimal, "picks": picks})
    return out


def export_web(path: Path):
    scns = {t: build_scenario(t) for t in TYPES}
    any_scn = scns["parking"]
    proj, cells = any_scn.extra["proj"], any_scn.extra["cells"]
    budgets = {"parking": list(range(3000, 30001, 3000)), "shelter": list(range(2000, 20001, 2000))}
    runs = {}
    for t, scn in scns.items():
        runs[t] = {}
        for b in budgets[t]:
            runs[t][b] = run_budget(scn, b)
            print(f"{TYPES[t]['label']} 예산 {b:,}: " + " | ".join(f"{x['method']} {x['actual']:,}" for x in runs[t][b]), flush=True)
    data = {
        "note": any_scn.note,
        "types": TYPES,
        "cell_m": CELL_M,
        "budgets": budgets,
        "dongs": [{"name": d["properties"]["name"], "geometry": d["geometry"]} for d in any_scn.extra["dongs"]],
        "dongTable": dong_table(scns),
        "supply": {t: [{"name": s["name"], "lonlat": [s["lon"], s["lat"]]} for s in v] for t, v in any_scn.extra["supply"].items()},
        "cells": [{"lonlat": [round(v, 6) for v in proj.inv(c["x"], c["y"])], "dong": c["dong"], "pop": round(c["pop"], 2),
                   "pop65": round(c["pop65"], 2), "vac": round(c["vac"], 2), "cand": c["pop"] >= 1 and c["vac"] >= VAC_MIN,
                   "ix": int(c["x"] // CELL_M), "iy": int(c["y"] // CELL_M),
                   "o": {t: int(scns[t].extra["gap"][i]["out"]) for t in TYPES}, "g": {t: scns[t].extra["gap"][i]["g"] for t in TYPES}} for i, c in enumerate(cells)],
        "runs": runs,
        "goals": {t: goal_analysis(scn) for t, scn in scns.items()},
        "sources": ["행정동 경계 © OpenStreetMap contributors (ODbL)", "남구 동별 빈집 현황 (data.go.kr 15114199, 2025.6.1)",
                    "전국주차장정보표준데이터 (data.go.kr 15012896)", "전국도시공원정보표준데이터 (data.go.kr)",
                    "집계구·행정동 인구, 집계구 단독주택 수 (통계지리정보서비스 SGIS, 2024)"],
    }
    path.write_text("// python -m rezip namgu-export 으로 생성됨. 직접 수정하지 마세요.\nwindow.NAMGU = "
                    + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    print(f"written {path} ({path.stat().st_size:,} bytes)")


# ---- 목표 달성형 (GRI 2022처럼 목표 접근성을 정하고 필요한 공급량을 찾는다) -------------
GOAL_FRACS = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]


def goal_analysis(scn: Scenario, fracs=GOAL_FRACS, time_limit: float = 30):
    """지금 이용권 밖에 사는 수요 인구의 frac 이상을 새로 이용권에 넣는 최소 정비 곳수 (부분 커버링 문제).

    최소화: Σ x_j  /  조건: Σ D_i·y_i ≥ frac·Σ D_i (i: 지금 이용권 밖 격자),  y_i ≤ Σ_{j가 i를 덮음} x_j
    """
    from ortools.sat.python import cp_model
    t, cells, gap = scn.extra["type"], scn.extra["cells"], scn.extra["gap"]
    tgt = TYPES[t]["target"]
    out = [i for i in range(len(cells)) if gap[i]["out"] and cells[i][tgt] > 0]
    total = sum(cells[i][tgt] for i in out)
    covering: dict[int, list] = {}
    for o in scn.options:
        for u in o.covers:
            i = int(u.split("@")[1])
            if gap[i]["out"]:
                covering.setdefault(i, []).append(o)
    reachable = sum(cells[i][tgt] for i in covering)          # 후보를 모두 정비해도 닿는 최대치
    res = {"total_out": round(total), "max_reachable": round(reachable), "max_frac": round(reachable / total, 3) if total else 0, "goals": []}
    for f in fracs:
        need = f * total
        if need > reachable + 1e-6:
            res["goals"].append({"frac": f, "feasible": False})
            continue
        m = cp_model.CpModel()
        x = {o.candidate: m.NewBoolVar(o.candidate) for o in scn.options}
        y = {i: m.NewBoolVar(f"y{i}") for i in covering}
        for i, os_ in covering.items():
            m.Add(y[i] <= sum(x[o.candidate] for o in os_))
        m.Add(sum(round(cells[i][tgt] * 100) * y[i] for i in covering) >= math.ceil(need * 100))
        m.Minimize(sum(x.values()))
        sol = cp_model.CpSolver(); sol.parameters.max_time_in_seconds = time_limit; sol.parameters.num_workers = 8
        st = sol.Solve(m)
        if st not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            res["goals"].append({"frac": f, "feasible": False}); continue
        picks = [o for o in scn.options if sol.Value(x[o.candidate])]
        cov = set().union(*[o.covers for o in picks])
        newly = sum(scn.units[u].population for u in cov if gap[int(u.split("@")[1])]["out"])
        res["goals"].append({"frac": f, "feasible": True, "sites": len(picks), "cost": len(picks) * TYPES[t]["cost"],
                             "newly": round(newly), "optimal": st == cp_model.OPTIMAL,
                             "dongs": sorted({cells[int(o.candidate[1:])]["dong"] for o in picks})})
    return res
