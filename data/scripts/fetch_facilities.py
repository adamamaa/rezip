"""대구 남구의 기존 생활시설(주차장, 도시공원, 노인복지시설)을 공공데이터포털에서 받아 CSV로 저장.

  python data/scripts/fetch_facilities.py

- 주차장: 전국주차장정보표준데이터 (data.go.kr 15012896, api.data.go.kr)
- 도시공원: 전국도시공원정보표준데이터 (api.data.go.kr)
- 노인복지시설: 대구광역시 남구_노인복지시설 현황 (data.go.kr 3072257, api.odcloud.kr). 좌표 없음, 주소만 있음

표준데이터 API는 기관명 필터가 서버 오류를 내므로 전국 데이터를 페이지별로 받아 주소로 남구만 고른다.
필요: .env 의 DATA_GO_KR_SERVICE_KEY (세 데이터 모두 활용신청)
"""
import csv
import json
import os
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from check_apis import ROOT, load_env  # noqa: E402

NAMGU = "대구광역시 남구"
OUT = ROOT / "data" / "facilities"


def get_json(url, headers=None, tries=6):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=headers or {})
            body = urllib.request.urlopen(req, timeout=60).read().decode()
            if body.strip():
                return json.loads(body)
            last = "빈 응답"
        except Exception as e:  # 공공 API는 연결이 자주 끊긴다
            last = repr(e)
        time.sleep(4 * (i + 1))
    raise RuntimeError(f"호출 실패: {last}")


def standard_all(ep, key):
    rows, page = [], 1
    while True:
        q = urllib.parse.urlencode({"serviceKey": key, "type": "json", "pageNo": page, "numOfRows": 1000})
        body = get_json(f"https://api.data.go.kr/openapi/{ep}?{q}")["body"]
        items = body["items"]["item"] if isinstance(body.get("items"), dict) else (body.get("items") or [])
        rows += items
        total = int(body.get("totalCount") or 0)
        print(f"  {ep} {len(rows):,}/{total:,}", flush=True)
        if not items or len(rows) >= total:
            return rows
        page += 1


def in_namgu(r):
    return any(NAMGU in (r.get(k) or "") for k in ("rdnmadr", "lnmadr", "insttNm", "institutionNm"))


def save(name, rows, fields):
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"{name}.csv"
    with path.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)
    print(f"{path.relative_to(ROOT)}: {len(rows)}건")


def main():
    load_env()
    key = os.environ["DATA_GO_KR_SERVICE_KEY"]

    parking = [r for r in standard_all("tn_pubr_prkplce_info_api", key) if in_namgu(r)]
    save("namgu_parking", parking, ["prkplceNo", "prkplceNm", "prkplceSe", "prkplceType", "rdnmadr", "lnmadr",
                                    "prkcmprt", "parkingchrgeInfo", "latitude", "longitude", "referenceDate"])

    parks = [r for r in standard_all("tn_pubr_public_cty_park_info_api", key) if in_namgu(r)]
    save("namgu_parks", parks, ["manageNo", "parkNm", "parkSe", "rdnmadr", "lnmadr", "latitude", "longitude",
                                "parkAr", "mvmFclty", "amsmtFclty", "cnvnncFclty", "referenceDate"])

    url = ("https://api.odcloud.kr/api/3072257/v1/uddi:36a891cb-7752-40b2-84e2-9663d399a474"
           "?page=1&perPage=1000&returnType=JSON")
    elder = get_json(url, {"Authorization": f"Infuser {key}"})["data"]
    save("namgu_elderly_welfare", elder, ["구분", "시설명", "주소", "전화번호", "데이터 기준일자"])


if __name__ == "__main__":
    main()
