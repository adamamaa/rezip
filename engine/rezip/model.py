"""RE:ZIP 데이터 모델과 편익 계산 (PRD v0.2 11장).

편익은 '수요 단위(demand unit)'의 합으로 정의한다.
  - 수요 단위 u: (시설 유형 t, 값 v_u). 격자 시나리오에서는 v_u = 부족도 g × 대상 인구.
  - 선택지 o: 빈집 j를 용도 t로 정비하는 안. 비용과 도보권에 포함되는 수요 단위 집합을 가진다.
  - 조합 S의 편익 = Σ_t w_t × Σ_{u: S 안의 t 시설 하나 이상이 u를 덮음} v_u − λ × 유지비(S)

핵심은 '하나 이상'이다. 같은 수요 단위를 두 시설이 덮어도 한 번만 센다.
"""
from __future__ import annotations

from dataclasses import dataclass, field

FACILITY_LABELS = {
    "parking": "주차장",
    "shelter": "쉼터",
    "garden": "텃밭",
    "workshop": "공동작업장",
}


@dataclass(frozen=True)
class DemandUnit:
    id: str
    type: str          # 시설 유형
    value: float       # 가중치 적용 전 값 (부족도 × 대상 인구)
    population: float = 0.0  # 전후 비교용 대상 인구 (가중치·부족도 미적용)


@dataclass(frozen=True)
class Option:
    """빈집 하나를 특정 용도로 정비하는 선택지."""
    candidate: str     # 빈집(후보지) ID
    type: str          # 용도
    cost: int          # 만원
    covers: frozenset[str]  # 도보권에 포함되는 수요 단위 ID
    maintenance: int = 0    # 연 유지비 (만원)

    @property
    def key(self) -> str:
        return f"{self.candidate}:{self.type}"


@dataclass
class Candidate:
    id: str
    label: str = ""
    consent: bool = False   # 소유자 동의 확보 여부
    x: float | None = None  # 지도 좌표 (격자 시나리오)
    y: float | None = None


@dataclass
class Scenario:
    name: str
    units: dict[str, DemandUnit]
    candidates: dict[str, Candidate]
    options: list[Option]
    note: str = ""
    extra: dict = field(default_factory=dict)  # 웹 데모용 부가 정보 (격자, 기존 시설 등)

    def options_of(self, candidate_id: str) -> list[Option]:
        return [o for o in self.options if o.candidate == candidate_id]


@dataclass
class Params:
    budget: int                                   # 만원
    weights: dict[str, float] = field(default_factory=dict)  # 시설 유형 가중치 w_t (기본 1.0)
    maintenance_lambda: float = 0.0               # λ
    consent_only: bool = False                    # 선정 모드: 동의 빈집만 허용
    max_per_type: dict[str, int] = field(default_factory=dict)  # 다양성 제약 (선택)

    def w(self, t: str) -> float:
        return self.weights.get(t, 1.0)


def benefit(scn: Scenario, picks: list[Option], params: Params) -> float:
    """중복 수혜를 한 번만 세는 실제 편익."""
    covered: set[str] = set()
    for o in picks:
        covered |= o.covers
    total = sum(params.w(scn.units[u].type) * scn.units[u].value for u in covered)
    total -= params.maintenance_lambda * sum(o.maintenance for o in picks)
    return total


def standalone(scn: Scenario, o: Option, params: Params) -> float:
    """선택지 하나만 정비했을 때의 편익 (개별 점수)."""
    return benefit(scn, [o], params)


def naive_score(scn: Scenario, picks: list[Option], params: Params) -> float:
    """개별 점수를 단순 합산한 '계산상 점수' (중복을 여러 번 셈)."""
    return sum(standalone(scn, o, params) for o in picks)


def newly_covered_population(scn: Scenario, picks: list[Option]) -> dict[str, float]:
    """정비 후 도보권에 새로 들어오는 부족 인구 (유형별, 중복 제거)."""
    covered: set[str] = set()
    for o in picks:
        covered |= o.covers
    out: dict[str, float] = {}
    for u in covered:
        du = scn.units[u]
        if du.value > 0:
            out[du.type] = out.get(du.type, 0.0) + du.population
    return out
