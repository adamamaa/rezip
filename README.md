# RE:ZIP AI · 리집

> 비어 있는 집을, 지역에 필요한 공간으로.

대구 빈집과 생활 인프라 데이터를 분석해, **예산 안에서 가장 많은 부족 주민에게 닿는 빈집 정비 조합**을 찾고 그 근거를 행정 문서로 제시하는 의사결정 지원 도구입니다. (대구 지역문제 공모전 팀 프로젝트)

- **인수인계 (자료 작성팀용): [`docs/HANDOFF.md`](docs/HANDOFF.md)**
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
api/       Vercel 서버 함수 (explain.js: Gemini로 AI 설명 생성)
engine/    Python 최적화 엔진 (OR-Tools CP-SAT) + CLI + 테스트
  rezip/model.py      데이터 모델, 편익 계산 (PRD 11장)
  rezip/optimize.py   커버리지 최적화와 비교 기준 ⓐⓑ (PRD 12장)
  rezip/scenarios.py  PRD 13장 예시, 가상 격자 시나리오
  rezip/explain.py    근거 설명 (기본 설명 + Claude 설명 + 숫자 검증)
  rezip/namgu.py      대구 남구 실데이터 시나리오 (집계구 인구, 실제 시설, 동별 빈집)
web/       브라우저 데모 (빌드 없음). index.html 시작 → house.html(빈집 용도 추천) · plan.html(정비 계획) · town.html(우리 동네)
```

## 실행

### 웹 데모

빌드 없이 브라우저로 엽니다. `web/index.html` 에서 사용자 유형을 고르면 각자 다른 페이지로 이동합니다.

| 페이지 | 사용자 | 하는 일 |
|---|---|---|
| `index.html` | 모두 | 시작 페이지. 남구 대표 숫자(시설 반경 안 비율 정비 전→후), 사용자별 입구, 정비 전·후 밀어서 비교 지도와 동 요약, 쓰는 데이터 |
| `house.html` | **빈집 소유자** (담당자도 사용) | **빈집 용도 추천.** 빈집 위치를 누르면 주차장·쉼터 중 어느 용도가 새로 이용할 수 있는 주민을 더 늘리는지 큰 숫자와 비교 카드로 보여 주고, 지도에서 지금/바꾼 뒤를 밀어서 비교. 자리 리포트(주변 인구·시설·동 비교), 지원 제도, AI 설명 |
| `plan.html` | 구청·시청 담당자 | **구 전체 정비 계획.** 예산 계산기, 세 방식 비교 카드, 이용권 안 비율 정비 전→후, 지도(밀어서 비교)·예산-효과·동별 표 탭, 동 리포트, 접촉 순서, CSV·링크 공유 |
| `town.html` | 지역 주민 | **우리 동네.** 우리 집에서 주차장·공원이 직선 반경 안에 있는지, 구 정비 계획 후 달라지는 점, 우리 동과 남구 평균 비교 |
| `sim.html` | 설명용 | **방식 설명.** 가상 동네에서 같은 예산으로 세 방식이 고른 조합을 비교. 지도에서 비교 방식 ↔ RE:ZIP을 밀어서 보고, 점수만 더하면 같은 주민을 여러 번 세는 문제를 보여 줌 |

시작·용도 추천·정비 계획·우리 동네 페이지 **오른쪽 아래에는 빈집 조례 도우미(챗봇)** 가 있습니다 (`web/chat.js`). 숫자 옆 **?** 버튼을 누르면 계산 방법이, 정비 계획 지도에서 후보구역·기존 시설을 누르면 상세(단독 효과, 조합 기여, 용도 추천 바로가기)가 나옵니다. 세 페이지 모두 주소(#)에 화면 상태가 담겨 '이 화면 링크 복사'로 같은 화면을 공유할 수 있습니다. 공용 코드: `web/rezip.css`, `web/rezip-map.js` (용도 추천·우리 동네), 정비 계획은 `web/plan.js`. 분석 화면(정비 계획·용도 추천·우리 동네)은 공통 앱 구성(`web/app.css`, `web/shell.js`: 상단 메뉴, 왼쪽 단계 패널, 화면 가득 지도, 오른쪽 지도 도구, 분석 결과 창, 첫 방문 안내와 사용법 둘러보기)을 씁니다.

- 실제 데이터: 행정동 경계 13개(OSM), 동별 빈집 504호(2025.6), 주차장 40곳·도시공원 23곳, 집계구 288개 인구·단독주택(SGIS 2024)
- 효과를 계산하는 용도는 실제 공급 데이터가 있는 **주차장**(수요: 전체 인구, 직선 300m)과 **쉼터·소공원**(수요: 65세 이상, 직선 500m) 두 가지입니다. 운동시설·텃밭·녹지·리모델링 활용은 조례상 가능한 용도로 안내만 합니다(시설 위치 데이터 부족).
- 정비 계획의 후보지는 **빈집이 있을 법한 구역**만 씁니다. 동별 실제 빈집 수를 집계구 단독주택 분포대로 나눈 추정 빈집이 0.3호 이상인 494개 구역(추정 빈집 504호 중 434호 포함)입니다.
- **Claude AI**: `house.html`(활용 설명·소유자 안내문)과 `plan.html`(검토 의견·소유자 안내문). 보는 사람의 Claude로 동작해 API 키가 필요 없고, claude.ai에서 열었을 때만 나타납니다. 계산 결과와 조례 원문(제31조)만 근거로 주고, 글 속 숫자가 계산 결과에 없으면 자동 폐기합니다.
- **빈집 조례 도우미 (RAG)**: 질문과 관련된 조문을 대구시 조례·남구 조례 56개 조문에서 찾고(`web/law-search.js`, 글자 2개 묶음 BM25 검색), 찾은 조문만 근거로 Gemini가 답합니다(`api/chat.js`). 답 끝에 근거 조항을 쓰고, 찾은 조문 발췌와 원문 링크를 함께 보여 줍니다. 답 속 숫자가 조문에 없으면 답을 버리고 조문만 보여 줍니다. AI 키가 없거나 API가 없는 곳에서는 관련 조문 검색만 합니다. 조례를 다시 받았으면 `python data/scripts/build_law_chunks.py` 로 `web/law_chunks.js` 를 다시 만듭니다.
- 한계: 직선 거리, 정비비는 가정값(주차장 2,700만원·쉼터 1,700만원), 65세 이상 인구와 구역별 빈집은 추정치. 주소 검색은 claude.ai 화면에서는 막혀 있어 지도에서 위치를 고릅니다.
- 계산 결과는 `python -m rezip namgu-export` 로 미리 만들어 `web/namgu_data.js` 에 담습니다.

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

웹 조례 검색과 서버 함수(`api/`) 테스트는 저장소 루트에서 Node 18 이상으로 돌립니다 (가짜 Gemini 응답 사용, 키 불필요).

```bash
node --test tests/*.test.js
```

`--llm` 은 `ANTHROPIC_API_KEY` 환경변수(또는 `ant auth login`)가 필요합니다. 인증 정보가 없거나 호출이 실패하면 기본 설명으로 자동 대체됩니다. Claude가 쓴 설명에 엔진 결과에 없는 숫자가 하나라도 있으면 그 설명은 폐기됩니다 (환각 방지 장치, PRD 14장).

## 배포 (Vercel)

저장소 루트의 `vercel.json` 이 배포 방법을 정합니다. `web/` 폴더를 그대로 정적 사이트로 올리고, `api/explain.js`(AI 설명)와 `api/chat.js`(조례 도우미)를 서버 함수로 올립니다. Python 엔진(`engine/`)과 `data/`, `docs/` 는 `.vercelignore` 로 제외합니다. (이게 없으면 Vercel이 Python 앱으로 잘못 인식합니다.)

1. Vercel에서 **Add New → Project → GitHub 저장소 `rezip` Import**
2. Root Directory는 **저장소 루트 그대로** 둡니다 (`engine` 이나 `web` 으로 바꾸지 않음). Framework Preset은 `vercel.json` 이 정하므로 건드리지 않아도 됩니다.
3. **Settings → Environment Variables** 에 추가하고 다시 배포합니다.

| 이름 | 값 | 필수 |
|---|---|---|
| `GEMINI_API_KEY` | Google AI Studio에서 발급한 Gemini API 키 | AI 설명·조례 도우미 AI 답변을 쓰려면 필수 |
| `GEMINI_MODEL` | 기본값 `gemini-3.5-flash`. 다른 모델을 쓸 때만 | 선택 |

- 키가 없어도 사이트는 동작합니다. AI 버튼은 숨겨지고, 조례 도우미는 관련 조항 검색만 합니다.
- 주소: `/` 시작, `/house` 빈집 용도 추천, `/plan` 정비 계획, `/town` 우리 동네, `/sim` 가상 시뮬레이션
- **AI 비용 보호:** 지시문은 서버에 고정되어 있어 배포된 API로 다른 질문을 시킬 수 없고, 다른 사이트에서의 호출은 막습니다. 같은 IP는 10분에 AI 설명 10번, 조례 질문 20번까지입니다(서버 인스턴스별, 최선 노력). 조례와 관계없는 질문은 AI를 부르지 않습니다. 확실한 상한은 Google AI Studio에서 사용 한도를 걸어 두세요.
- claude.ai 링크(artifact)에서 열면 Gemini 대신 보는 사람의 Claude를 씁니다. 두 경우 모두 글 속 숫자가 계산 결과에 없으면 폐기합니다.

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

가상 시나리오의 이용 반경 기본값 (`engine/rezip/scenarios.py`, 직선 거리): 주차장 300m, 쉼터 500m, 텃밭 400m, 공동작업장 800m. PRD 11장 표와 다를 수 있으며, 팀 합의 후 맞춥니다.

## 팀 작업 방식

1. 기본은 `main` 에 바로 커밋하고 푸시합니다. 푸시 전에 꼭 `git pull` 로 다른 팀원이 올린 내용을 먼저 받습니다.
2. 며칠 걸리는 큰 작업이나 다른 사람의 확인이 필요한 변경(예: 편익 산식 수정)은 브랜치를 만들어 작업하고 Pull Request로 합칩니다. 브랜치 이름 예: `feat/osm-distance`, `data/namgu-vacancy`, `docs/prd-v0.3`
3. 엔진을 고쳤다면 `python -m pytest -q` 가 통과해야 합니다. 시나리오를 바꿨다면 `python -m rezip export-web` 으로 `web/data.js` 도 함께 올립니다.
4. 원본 공공데이터 파일은 `data/raw/` 에 둡니다 (용량이 큰 파일은 올리지 말고 받는 방법을 `data/README.md` 에 적습니다).

| 역할 (PRD 21장) | 주로 맡는 폴더 |
|---|---|
| PM·기획 | `docs/` |
| 데이터 | `data/`, `engine/rezip/scenarios.py` |
| AI·백엔드 | `engine/` |
| UI/UX·프론트 | `web/` |

## GitHub 처음 쓰는 팀원을 위한 안내

### 용어 5개만 알면 됩니다

| 용어 | 뜻 | 비유 |
|---|---|---|
| 저장소 (repository) | 프로젝트 파일과 변경 기록 전체를 담은 폴더 | 팀 공유 드라이브 |
| 브랜치 (branch) | `main` 을 건드리지 않고 따로 작업하는 사본 | 원본을 복사한 작업용 사본 |
| 커밋 (commit) | 내 컴퓨터에서 변경 내용을 기록으로 남기는 것 | 저장 + 변경 메모 |
| 푸시 (push) / 풀 (pull) | 내 기록을 GitHub에 올리기 / GitHub의 최신 내용을 내려받기 | 업로드 / 다운로드 |
| PR (Pull Request) → 머지 (merge) | "내 사본을 `main` 에 합쳐도 될까요?" 하고 검토를 요청 → 검토 후 실제로 합치기 | 결재 요청 → 결재 승인 |

**`main` 은 팀의 공식 완성본입니다.** 작은 수정은 `main` 에 바로 올리고, 큰 작업이나 확인이 필요한 변경은 브랜치 → PR → 머지 순서로 반영합니다.

### 방법 1. 웹에서만 하기 (설치 없음, 문서·데이터 작업에 추천)

PRD 수정이나 데이터 파일 올리기처럼 코드를 실행할 필요가 없으면 GitHub 웹사이트만으로 충분합니다.

**파일 수정**
1. 저장소에서 고칠 파일을 열고 오른쪽 위 연필 아이콘(Edit)을 누릅니다.
2. 내용을 고친 뒤 **Commit changes...** 를 누릅니다.
3. 창에서 저장 방법을 고릅니다.
   - 작은 수정: **Commit directly to the `main` branch** → **Commit changes** 를 누르면 끝입니다.
   - 확인이 필요한 수정: **Create a new branch for this commit and start a pull request** 를 고르고 브랜치 이름(예: `docs/prd-v0.3`)을 적은 뒤 **Propose changes** → **Create pull request** 를 누릅니다.

**파일 올리기** (docx, csv 등)
1. 올릴 폴더로 들어가 **Add file → Upload files** 를 누릅니다.
2. 파일을 끌어다 놓고, 위와 같이 저장 방법을 골라 **Commit changes** 를 누릅니다.

### 방법 2. 내 컴퓨터에서 하기 (코드 작업)

**처음 한 번만**
1. GitHub 계정을 만들고, 이 저장소의 초대 메일(또는 GitHub 알림)에서 **Accept invitation** 을 누릅니다.
2. [Git](https://git-scm.com/downloads) 을 설치합니다. 명령어가 부담스러우면 [GitHub Desktop](https://desktop.github.com/) 을 써도 됩니다 (아래 단계와 같은 버튼이 있습니다).
3. 저장소를 내 컴퓨터로 복사합니다.

```bash
git clone https://github.com/adamamaa/rezip.git
```

```bash
cd rezip
```

**작은 수정: `main` 에 바로 올리기**

① 최신 내용을 받습니다.

```bash
git pull
```

② 파일을 고친 뒤 커밋하고 올립니다.

```bash
git add .
```

```bash
git commit -m "남구 빈집 원본 데이터 추가"
```

```bash
git push
```

`git push` 가 거절되면 그사이 다른 팀원이 올린 것입니다. `git pull` 후 다시 `git push` 하면 됩니다.

**큰 작업: 브랜치 → PR → 머지**

① `main` 을 최신으로 맞춥니다. 다른 팀원이 합친 내용을 먼저 받아야 충돌이 줄어듭니다.

```bash
git checkout main
```

```bash
git pull
```

② 작업용 브랜치를 만듭니다. 이름은 `종류/내용` 으로 짓습니다 (`feat/` 기능, `fix/` 수정, `data/` 데이터, `docs/` 문서).

```bash
git checkout -b feat/osm-distance
```

③ 파일을 고칩니다. 엔진을 고쳤다면 테스트를 돌립니다.

```bash
cd engine && python -m pytest -q && cd ..
```

④ 바뀐 파일을 확인하고 커밋합니다. 메시지는 무엇을 왜 바꿨는지 한 줄로 씁니다.

```bash
git status
```

```bash
git add .
```

```bash
git commit -m "도보 거리를 OSMnx 네트워크 거리로 교체"
```

⑤ GitHub에 올립니다. (브랜치를 처음 올릴 때만 `-u origin 브랜치이름` 을 붙입니다.)

```bash
git push -u origin feat/osm-distance
```

⑥ GitHub 저장소 페이지에 노란 줄로 뜨는 **Compare & pull request** 를 누르고, 무엇을 바꿨는지 적어 PR을 엽니다.

⑦ 팀원이 확인하고 **Merge pull request** 를 누르면 끝입니다. 머지된 뒤에는 PR 페이지의 **Delete branch** 로 브랜치를 지우고, 다음 작업은 다시 ① 부터 시작합니다.

### PR 확인하는 사람 (리뷰어)

1. PR 페이지의 **Files changed** 탭에서 바뀐 내용을 봅니다. 줄 옆 **+** 를 누르면 그 줄에 의견을 남길 수 있습니다.
2. 괜찮으면 **Review changes → Approve**, 고칠 게 있으면 **Request changes** 를 고르고 이유를 적습니다.
3. 승인 후 **Merge pull request → Confirm merge** 를 누릅니다.

### 자주 막히는 상황

| 상황 | 해결 |
|---|---|
| `git push` 가 거절됨 (`rejected`, `fetch first`) | 그사이 다른 사람이 같은 브랜치에 올린 것입니다. `git pull` 후 다시 `git push` 합니다. |
| PR에 **This branch has conflicts** 가 뜸 | 같은 파일의 같은 부분을 두 사람이 고친 것입니다. PR 페이지의 **Resolve conflicts** 버튼으로 남길 내용을 고르거나, 해당 파일을 고친 사람과 상의합니다. |
| 실수로 `main` 에서 작업을 시작함 | 커밋 전이라면 `git checkout -b 새브랜치이름` 으로 지금 변경을 그대로 새 브랜치로 옮길 수 있습니다. |
| 커밋 메시지를 잘못 씀 (아직 push 전) | `git commit --amend -m "새 메시지"` |
| 비밀번호를 물어봄 | GitHub는 비밀번호 대신 토큰을 씁니다. GitHub Desktop을 쓰거나 [GitHub CLI](https://cli.github.com/) 로 `gh auth login` 하면 간단합니다. |

**올리면 안 되는 것:** API 키나 비밀번호가 든 파일(`.env` 등), 개인정보가 든 원본 데이터, 수백 MB 이상의 큰 파일. 실수로 올렸다면 지우기 전에 팀에 먼저 알려 주세요 (기록에 남기 때문에 따로 처리해야 합니다).

## 다음 할 일

- [ ] 남구청 확인으로 주력 모드(발굴/선정) 확정 (PRD 22장)
- [ ] 남구 빈집 원본 데이터로 동 단위 시나리오 만들기
- [ ] 직선 거리를 OSMnx 도보 거리로 교체
- [x] 조례 원문 RAG 연결 (오른쪽 아래 조례 도우미)
- [ ] 대명2동 사례 대조 검증
