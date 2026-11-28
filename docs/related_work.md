# 선행 사례·연구 정리 (related work)

조사일: 2026.11.28 · GitHub 저장소 검색과 웹 검색 기준. 이후 새로 공개된 자료는 포함되지 않았을 수 있습니다.

## 요약

- **빈집 + 커버리지 최적화(MCLP)를 결합한 공개 사례·연구는 이번 조사에서 찾지 못했습니다.** 다만 "찾지 못했다"는 뜻이지 "없다"는 뜻이 아니므로 **"국내 최초" 같은 표현은 쓰지 않습니다.**
- MCLP로 공공시설 입지를 찾는 공모전 프로젝트와 국내 학술 연구는 이미 있습니다. 방법론 자체는 검증된 표준 기법입니다.
- 빈집을 주제로 한 다른 팀 프로젝트(군위·부산·영주·세종)는 대부분 **현황 분석·취약지역 도출·거래**가 중심이고, RE:ZIP처럼 **정비 위치와 용도를 예산 안에서 중복 없이 비교**하는 구조는 확인되지 않았습니다.

**RE:ZIP의 차별점 표현 (권장):** "빈집이 있을 법한 구역을 후보지로 쓰는 커버리지 최적화 + 조례 지원 조건 연결 + 중복 수혜를 제거한 방식 비교"

---

## 1. 주제가 겹치는 GitHub 프로젝트 (빈집)

| 저장소 | 내용 | RE:ZIP과의 관계 |
|---|---|---|
| [nahcub/gunwi-housing](https://github.com/nahcub/gunwi-housing) | 대구 군위군 8개 읍·면, 92개 법정리의 빈집·노후주택·인구·생활시설을 지표화해 주거환경 취약지역 분석 (2026.11) | 같은 대구 빈집 주제. 같은 공모전 출품일 수 있음. 중심이 "취약지역 도출"이라 "정비 위치·용도 결정"인 RE:ZIP과 겹치지 않음. 원자료 검증·정제 파이프라인 구성은 참고할 만함 |
| [nomad1jin/SeniorHouse](https://github.com/nomad1jin/SeniorHouse) | 부산 고령화 대응, 빈집 활용 시니어주택 입지 선정 서비스 | "빈집 → 용도·입지" 질문이 가장 비슷함. README가 비어 있어 방법은 미확인 |
| [rlagudwnsdla1114-ctrl/yeongju-vacant-house-ai](https://github.com/rlagudwnsdla1114-ctrl/yeongju-vacant-house-ai) | 영주 빈집 + AI 서비스 (대회·캡스톤) | README 인코딩 문제로 내용 미확인 |
| [urban-jaani/sejong-empty-homes](https://github.com/urban-jaani/sejong-empty-homes) | 세종시 빈집 현황 대시보드 | 현황 시각화 중심 |
| [lslazer/vacancy-detection-water-usage](https://github.com/lslazer/vacancy-detection-water-usage) | 상수도 사용량으로 빈집 탐지 (해외, R) | 빈집애와 같은 "빈집 판정" 영역. RE:ZIP과는 다른 단계 |

## 2. 방법이 같은 프로젝트·도구 (커버리지 최적화, MCLP)

| 저장소 | 내용 | 활용 방안 |
|---|---|---|
| [6unyong/seoul_bigdatacampus_competition](https://github.com/6unyong/seoul_bigdatacampus_competition) | 2023 서울 빅데이터캠퍼스 공모전. 격자 분할 → 수요 가중치(AHP·정규화) → MCLP로 공공시설 최적 입지 | 구조가 RE:ZIP과 거의 같음(격자·수요·MCLP). 빈집이 아니라 일반 시설 입지라는 점이 다름. 선행 공모전 사례로 언급 가능 |
| [pysal/spopt](https://github.com/pysal/spopt) | 공간 최적화 표준 파이썬 라이브러리 (MCLP, P-Median, LSCP 등) | **RE:ZIP 결과 교차 검증용.** 같은 입력을 spopt MCLP로 풀어 결과가 같은지 확인하면 신뢰 근거가 됨 |
| [sfoucher/localalloc](https://github.com/sfoucher/localalloc) | 입지 모형 10종(P-Median, MCLP, LSCP 등)을 정수계획으로 구현 (R) | 모형 정의 참고 |
| [fabiofurini/LocationCovering](https://github.com/fabiofurini/LocationCovering) | MCLP 정확해 알고리즘(Branch-and-Benders-cut) 연구 코드 | 대규모 확장 시 알고리즘 참고 |

## 3. 연구 자료

### 국내
- **김현중·성은영, 「생활SOC 적정입지 탐색 시뮬레이션 모형 개발 및 활용」, GRI연구논총 (2022).** 생활SOC 입지에 최대 커버링 입지 문제를 적용, 부천시 공공도서관·국민체육센터 사례. 한 번 공급된 생활SOC는 유지·운영비가 계속 들어가므로 입지 결정이 중요하다고 강조. → **RE:ZIP 방법론의 국내 학술 근거로 인용 권장.** [PDF](https://grireview.gri.re.kr/xml/37183/37183.pdf)
- **충북 옥천군 빈집 분포와 생활SOC 접근성 연구 (2021).** GIS 네트워크 분석 결과 의료·복지·문화 생활SOC 접근성이 좋을수록 빈집 분포가 낮음. 행정·교육 시설은 뚜렷한 영향 없음. → "시설 부족 지역의 빈집을 생활시설로 활용"하는 논리의 배경 근거. [PDF](https://koreascience.kr/article/JAKO202102539854571.pdf)

### 해외 (방법론)
- **Church & ReVelle (1974), Maximal Covering Location Problem.** MCLP 원전. 제한된 시설 수(또는 예산)로 서비스 거리 안의 수요를 최대화. [UCSB 강의자료](https://legacy.geog.ucsb.edu/~forest/G294download/MAX_COVER_RLC_CSR.pdf) · [GIS&T Body of Knowledge](https://gistbok-ltb.ucgis.org/current/print/concept/AM-05-043)
- **Marianov & Serra, 공공시설 입지 모형 리뷰.** 공공 부문 입지 모형은 대부분 커버링 또는 P-Median 계열. [PDF](https://econ-papers.upf.edu/papers/755.pdf)
- **Gu, Li & Li (2018), 난징 공공임대주택 단지의 고령자 의료시설 배치.** 주거지와 시설 입지를 결합한 사례(빈집 재활용은 아님). [논문](https://equityhealthj.biomedcentral.com/track/pdf/10.1186/s12939-018-0898-6)
- **형평성 반영 MCLP 변형 (Memorial University 학위논문).** 소외 지역을 우선하는 커버링 모형. 향후 가중치 설계 참고. [PDF](https://research.library.mun.ca/8287/1/thesis.pdf)

### 정책 사례
- **서울시 빈집 → 주차장·쌈지공원·마을텃밭 정비 사업.** 소유주가 일정 기간 제공하면 시가 철거·조성비 지원. 최적화 모형은 쓰지 않음. [서울시 미디어허브](https://mediahub.seoul.go.kr/archives/1288785)

---

## 제안서·발표에 쓰는 방법

1. **선행 연구:** GRI(2022)로 "생활SOC 입지에 커버링 모형을 쓰는 것은 검증된 방법"임을 보이고, 옥천(2021)으로 "시설 접근성과 빈집의 관계"를 배경으로 제시
2. **선행 사례와의 차이:** 서울 빅데이터캠퍼스 MCLP 프로젝트는 일반 시설 입지, RE:ZIP은 빈집을 후보지로 쓰고 조례 지원 조건과 소유자 협의까지 연결
3. **표현 주의:** "최초", "유일" 대신 "이번 조사에서 같은 구조의 공개 사례는 확인되지 않았다"
4. **검증 계획(선택):** pysal/spopt로 같은 입력을 풀어 결과 일치를 확인하면 "표준 도구로도 같은 결과"라는 근거 추가 가능

## 추가 조사가 필요한 곳
- 국내 학술 DB(RISS, DBpia, KCI)에서 "빈집 + 최대커버링/MCLP + 생활SOC" 조합 검색
- 공모전 수상작 목록(공공데이터 활용 경진대회, 서울 빅데이터캠퍼스 등)에서 빈집 주제 확인
