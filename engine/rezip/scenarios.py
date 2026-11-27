"""시나리오 데이터.

- toy_example : PRD v0.2 13장 예시 (가상 후보 6개소, 수요 구역 단위)
- synthetic_grid : 2km × 2km 가상 지역을 100m 격자로 나눈 데모 시나리오

※ 모두 가상 데이터다. 실제 지역·주택을 나타내지 않는다.
"""
from __future__ import annotations

import math
import random

from .model import Candidate, DemandUnit, Option, Scenario


def toy_example() -> Scenario:
    units = {u: DemandUnit(u, t, v, v) for u, t, v in [
        ("P1", "parking", 55), ("P2", "parking", 30), ("P3", "parking", 24),
        ("S1", "shelter", 40), ("S2", "shelter", 32), ("S3", "shelter", 29),
        ("G1", "garden", 51), ("W1", "workshop", 68),
    ]}
    spec = [  # 후보, 용도, 비용(만원), 도보권 수요 구역
        ("A", "parking", 2800, {"P1", "P2"}),
        ("E", "parking", 2900, {"P1", "P3"}),
        ("B", "shelter", 1800, {"S1", "S2"}),
        ("F", "shelter", 1600, {"S2", "S3"}),
        ("C", "garden", 1500, {"G1"}),
        ("D", "workshop", 3200, {"W1"}),
    ]
    cands = {c: Candidate(c, label=f"후보 {c}", consent=True) for c, *_ in spec}
    opts = [Option(c, t, cost, frozenset(cov)) for c, t, cost, cov in spec]
    return Scenario("PRD 13장 예시", units, cands, opts,
                    note="예산 1억원, 가상 후보 6개소. 비용·편익은 방식 비교를 위한 가상 수치.")


# ---- 격자 시나리오 ---------------------------------------------------------
GRID = 20          # 20 × 20 격자
CELL_M = 100       # 격자 한 변 100m
RADIUS_M = {"parking": 300, "shelter": 500, "garden": 400, "workshop": 800}  # 도보권 반경 (프로토타입 기본값, 조정 가능)
COST_RANGE = {"parking": (2400, 3000), "shelter": (1400, 2000), "garden": (1200, 1700), "workshop": (2800, 3500)}
MAINT = {"parking": 80, "shelter": 120, "garden": 150, "workshop": 300}  # 연 유지비 (만원, 가정)


def _dist_m(ax, ay, bx, by) -> float:
    return math.hypot(ax - bx, ay - by) * CELL_M


def synthetic_grid(seed: int = 7) -> Scenario:
    rng = random.Random(seed)

    # 1) 인구: 주거 밀집 블롭 몇 개 + 바탕 인구. 블롭마다 고령 비율이 다르다.
    blobs = [  # (중심 x, 중심 y, 반경(격자), 최대 인구, 고령 비율)
        (5, 5, 3.5, 160, 0.38),   # 노후 주거지 (고령 비율 높음)
        (14, 6, 3.0, 140, 0.22),
        (6, 14, 3.0, 130, 0.30),
        (15, 15, 3.5, 170, 0.15), # 신축 단지 (고령 비율 낮음)
    ]
    cells = []
    for y in range(GRID):
        for x in range(GRID):
            pop, eld = 15.0, 0.0
            for bx, by, r, peak, er in blobs:
                w = math.exp(-((x - bx) ** 2 + (y - by) ** 2) / (2 * r * r))
                pop += peak * w
                eld += peak * w * er
            pop = round(pop * rng.uniform(0.85, 1.15))
            elderly = round(min(pop, eld + 15 * 0.25) * rng.uniform(0.9, 1.1))
            working = round(pop * 0.68)
            cells.append({"x": x, "y": y, "pop": pop, "elderly": elderly, "working": working})

    # 2) 기존 시설 (신축 단지 쪽에 편중 → 노후 주거지가 상대적으로 부족)
    existing = [
        {"type": "parking", "x": 15, "y": 14}, {"type": "parking", "x": 13, "y": 5},
        {"type": "parking", "x": 7, "y": 15},
        {"type": "shelter", "x": 16, "y": 16}, {"type": "shelter", "x": 12, "y": 8},
        {"type": "garden", "x": 17, "y": 13},
        {"type": "workshop", "x": 14, "y": 16},
    ]

    # 3) 수요 단위: (격자, 유형). 값 = 부족도 g × 대상 인구
    target = {"parking": "pop", "shelter": "elderly", "garden": "pop", "workshop": "working"}
    units: dict[str, DemandUnit] = {}
    shortage = {t: [] for t in RADIUS_M}
    for i, c in enumerate(cells):
        for t, r in RADIUS_M.items():
            ds = [_dist_m(c["x"], c["y"], f["x"], f["y"]) for f in existing if f["type"] == t]
            d = min(ds) if ds else float("inf")
            g = min(1.0, d / (2 * r))  # 기존 시설까지 거리 / 기준거리(반경의 2배), 상한 1
            shortage[t].append(round(g, 3))
            pop_t = c[target[t]]
            if t == "garden":
                pop_t = round(pop_t * 0.3)  # 텃밭 이용 의향 인구 (가정)
            units[f"{t}@{i}"] = DemandUnit(f"{t}@{i}", t, g * pop_t, pop_t)

    # 4) 빈집 후보: 노후 주거지에 몰려 있다 (실제로도 빈집은 군집하는 경향)
    spots = [(4, 4), (5, 6), (6, 4), (3, 6), (7, 7), (13, 7), (15, 5), (5, 13), (7, 13), (6, 16), (16, 16), (11, 11)]
    cands: dict[str, Candidate] = {}
    opts: list[Option] = []
    letters = "ABCDEFGHIJKL"
    for k, (sx, sy) in enumerate(spots):
        cid = letters[k]
        large = rng.random() < 0.4  # 면적이 큰 빈집만 공동작업장 가능 (용도 제약)
        cands[cid] = Candidate(cid, label=f"빈집 {cid}", consent=rng.random() < 0.6, x=sx, y=sy)
        for t, r in RADIUS_M.items():
            if t == "workshop" and not large:
                continue
            lo, hi = COST_RANGE[t]
            cost = round(rng.uniform(lo, hi) / 50) * 50
            cov = frozenset(f"{t}@{i}" for i, c in enumerate(cells) if _dist_m(sx, sy, c["x"], c["y"]) <= r)
            opts.append(Option(cid, t, cost, cov, MAINT[t]))

    extra = {
        "grid": GRID, "cell_m": CELL_M, "radius_m": RADIUS_M,
        "cells": cells, "existing": existing, "shortage": shortage,
    }
    return Scenario("가상 지역 격자 시나리오", units, cands, opts,
                    note="2km × 2km 가상 지역, 100m 격자. 인구·시설·빈집 모두 가상 데이터.", extra=extra)
