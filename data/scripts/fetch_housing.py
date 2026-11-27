"""SGIS 주택 통계에서 대구 남구 집계구별 전체 주택 수와 단독주택 수를 받아 저장.

  python data/scripts/fetch_housing.py [연도, 기본 2024]

결과: data/sgis/namgu_oa_housing.csv (oa_cd, 동, 주택수, 단독주택수)
빈집은 대부분 단독주택이므로, 단독주택이 몰린 집계구를 빈집 후보 구역으로 쓴다.
SGIS는 작은 값을 'N/A'로 가린다 → 빈칸으로 저장하고, 쓰는 쪽에서 작은 값(1)으로 본다.
필요: .env 의 SGIS_CONSUMER_KEY, SGIS_CONSUMER_SECRET
"""
import csv, json, os, sys, time, urllib.parse, urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from check_apis import ROOT, load_env  # noqa: E402
from fetch_population import get, B  # noqa: E402,F401

HOUSE_DETACHED = "01"  # SGIS 주택 유형 코드: 단독주택


def main():
    load_env()
    year = int(sys.argv[1]) if len(sys.argv) > 1 else 2024
    tok = get("auth/authentication.json", consumer_key=os.environ["SGIS_CONSUMER_KEY"],
              consumer_secret=os.environ["SGIS_CONSUMER_SECRET"])["result"]["accessToken"]
    dongs = list(csv.DictReader((ROOT / "data" / "sgis" / "namgu_dong_population.csv").open(encoding="utf-8")))
    rows = []
    for d in dongs:
        total = {r["adm_cd"]: r["house_cnt"] for r in get("stats/house.json", accessToken=tok, year=year,
                                                          adm_cd=d["adm_cd"], low_search=1).get("result") or []}
        det = {r["adm_cd"]: r["house_cnt"] for r in get("stats/house.json", accessToken=tok, year=year, adm_cd=d["adm_cd"],
                                                        low_search=1, house_type=HOUSE_DETACHED).get("result") or []}
        for cd in sorted(set(total) | set(det)):
            clean = lambda v: "" if v in (None, "N/A") else v
            rows.append({"oa_cd": cd, "동": d["동명"], "주택수": clean(total.get(cd)), "단독주택수": clean(det.get(cd, "0"))})
        print(f"  {d['동명']}: 집계구 {len(total)}개, 단독주택 {sum(int(v) for v in det.values() if v not in ('N/A', None)):,}호", flush=True)
    out = ROOT / "data" / "sgis" / "namgu_oa_housing.csv"
    with out.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["oa_cd", "동", "주택수", "단독주택수"])
        w.writeheader(); w.writerows(rows)
    print(f"{out.relative_to(ROOT)}: {len(rows)}개 집계구")


if __name__ == "__main__":
    main()
