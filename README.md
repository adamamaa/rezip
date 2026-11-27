# RE:ZIP AI · 리집

> 비어 있는 집을, 지역에 필요한 공간으로.

대구 빈집과 생활 인프라 데이터를 분석해, **예산 안에서 가장 많은 부족 주민에게 닿는 빈집 정비 조합**을 찾고 그 근거를 행정 문서로 제시하는 의사결정 지원 도구입니다. (대구 지역문제 공모전 팀 프로젝트)

- 기획 문서: [`docs/REZIP_AI_PRD_v0.2.docx`](docs/REZIP_AI_PRD_v0.2.docx) (v0.1 원본도 같은 폴더)
- 핵심 원칙: **판단은 최적화 엔진이, 설명은 생성형 AI가**

## 무엇을 보여주나

같은 예산, 같은 후보로 세 방식을 비교합니다.

| 방식 | 하는 일 |
|---|---|
| ⓐ 비용 낮은 순 | 싼 빈집부터 예산이 찰 때까지 담기 |
| ⓑ 단순 합산 최대화 | 빈집별 점수를 더한 값이 최대가 되게 고르기 (같은 주민을 여러 번 셈) |
| **RE:ZIP 커버리지 최적화** | 같은 주민은 한 번만 세는 실제 편익을 최대화 (예산 제약 최대 커버링 입지 문제) |

PRD 13장 예시 (예산 1억원, 가상 후보 6개소):

| 방식 | 조합 | 계산상 점수 | 실제 편익 |
|---|---|---|---|
| ⓐ 비용 낮은 순 | C+F+B+A | 269 | 237 |
| ⓑ 단순 합산 | A+B+E+F | 297 | 210 |
| **RE:ZIP** | A+B+C+D | 276 | **276** |

## 폴더 구조

```
docs/      기획 문서 (PRD)
engine/    Python 최적화 엔진 (OR-Tools CP-SAT) + CLI + 테스트
  rezip/model.py      데이터 모델, 편익 계산 (PRD 11장)
  rezip/optimize.py   커버리지 최적화와 비교 기준 ⓐⓑ (PRD 12장)
  rezip/scenarios.py  PRD 13장 예시, 가상 격자 시나리오
  rezip/explain.py    근거 설명 (기본 설명 + Claude 설명 + 숫자 검증)
web/       브라우저 데모 (빌드 없음, index.html 을 바로 열면 됨)
```

## 실행

### 웹 데모

`web/index.html` 을 브라우저로 열면 됩니다. 서버나 설치가 필요 없습니다.

- 예산, 시설 유형 가중치, 발굴/선정 모드를 바꾸면 즉시 다시 계산합니다.
- 비교표의 행을 누르면 그 방식의 선택 결과와 도보권이 지도에 표시됩니다.
- 브라우저 안의 엔진(`web/solver.js`)은 Python 엔진과 같은 정의의 정확해 탐색이며, 결과가 일치하는지 확인했습니다.

### Python 엔진

```bash
cd engine
pip install -r requirements.txt
```

```bash
python -m rezip toy                              # PRD 13장 예시 재현
```

```bash
python -m rezip grid --budget 10000              # 가상 격자 시나리오
```

```bash
python -m rezip grid --consent-only              # 선정 모드 (동의 빈집만)
```

```bash
python -m rezip grid --weights shelter=1.5,parking=0.8
```

```bash
python -m rezip grid --llm                       # Claude로 근거 설명 생성
```

```bash
python -m rezip export-web                       # 시나리오를 바꿨으면 web/data.js 다시 생성
```

```bash
python -m pytest -q                              # 테스트
```

`--llm` 은 `ANTHROPIC_API_KEY` 환경변수(또는 `ant auth login`)가 필요합니다. 인증 정보가 없거나 호출이 실패하면 기본 설명으로 자동 대체됩니다. Claude가 쓴 설명에 엔진 결과에 없는 숫자가 하나라도 있으면 그 설명은 폐기됩니다 (환각 방지 장치, PRD 14장).

## 데이터에 대해

**현재 모든 데이터는 가상입니다.** 격자 시나리오는 2km × 2km 가상 지역(100m 격자)이며 인구·시설·빈집·비용 모두 만든 값입니다. 실제 지역이나 주택을 나타내지 않습니다.

실제 데이터로 바꿀 때 교체할 부분:

| 가상 데이터 | 실제 데이터 후보 (PRD 17장) |
|---|---|
| 격자 인구·고령 인구 | SGIS 집계구·격자 인구 |
| 기존 시설 위치 | 공영주차장·복지시설·공원 공공데이터 |
| 직선 거리 | OSMnx 도보 네트워크 거리 |
| 빈집 후보 | 남구 동별 빈집 (data.go.kr 15114199), 개별 정보는 협의 필요 |
| 정비 비용 | 남구청 정비사업 실적 |

도보권 반경 기본값 (`engine/rezip/scenarios.py`): 주차장 300m, 쉼터 500m, 텃밭 400m, 공동작업장 800m. PRD 11장 표와 다를 수 있으며, 팀 합의 후 맞춥니다.

## 팀 작업 방식

1. `main` 에 직접 올리지 않고 브랜치를 만들어 작업합니다. 예: `feat/osm-distance`, `data/namgu-vacancy`, `docs/prd-v0.3`
2. 작업이 끝나면 Pull Request를 열고 한 명 이상 확인 후 합칩니다.
3. 엔진을 고쳤다면 `python -m pytest -q` 가 통과해야 합니다. 시나리오를 바꿨다면 `python -m rezip export-web` 으로 `web/data.js` 도 함께 올립니다.
4. 원본 공공데이터 파일은 `data/raw/` 에 둡니다 (용량이 큰 파일은 올리지 말고 받는 방법을 `data/README.md` 에 적습니다).

| 역할 (PRD 21장) | 주로 맡는 폴더 |
|---|---|
| PM·기획 | `docs/` |
| 데이터 | `data/`, `engine/rezip/scenarios.py` |
| AI·백엔드 | `engine/` |
| UI/UX·프론트 | `web/` |

## 다음 할 일

- [ ] 남구청 확인으로 주력 모드(발굴/선정) 확정 (PRD 22장)
- [ ] 남구 빈집 원본 데이터로 동 단위 시나리오 만들기
- [ ] 직선 거리를 OSMnx 도보 거리로 교체
- [ ] 조례 원문 RAG 연결
- [ ] 대명2동 사례 대조 검증
