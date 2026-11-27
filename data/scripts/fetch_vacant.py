"""대구 남구 동별 빈집 현황(data.go.kr 15114199, 2025.6.1 기준)을 받아 CSV로 저장하고 동 경계 GeoJSON에 붙인다.

  python data/scripts/fetch_vacant.py

필요: .env 의 DATA_GO_KR_SERVICE_KEY (공공데이터포털 일반 인증키, 해당 데이터 활용신청)
"""
import csv, json, os, sys, time, urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from check_apis import load_env, ROOT  # noqa: E402

URL = "https://api.odcloud.kr/api/15114199/v1/uddi:35767454-5e43-4b7d-9a0d-f044b29717c8?page=1&perPage=100&returnType=JSON"


def main():
    load_env()
    req = urllib.request.Request(URL, headers={"Authorization": f"Infuser {os.environ['DATA_GO_KR_SERVICE_KEY']}"})
    for i in range(4):
        try:
            rows = json.loads(urllib.request.urlopen(req, timeout=30).read())["data"]
            break
        except Exception:
            time.sleep(3 * (i + 1))
    else:
        raise SystemExit("빈집 현황 API 호출 실패")
    out = ROOT / "data" / "namgu_vacant_by_dong.csv"
    with out.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["동명", "1등급", "2등급", "3등급", "소계"])
        for r in rows:
            w.writerow([r["동명"], r["1등급"] or 0, r["2등급"] or 0, r["3등급"] or 0, r["소계"]])
    print(f"{out.relative_to(ROOT)}: {len(rows)}개 동, 합계 {sum(r['소계'] for r in rows)}호")

    geo = ROOT / "data" / "osm" / "namgu_boundaries.geojson"
    if geo.exists():
        g = json.loads(geo.read_text(encoding="utf-8"))
        by = {r["동명"]: r for r in rows}
        for f in g["features"]:
            r = by.get(f["properties"]["name"])
            if r:
                f["properties"].update(vacant_total=r["소계"], vacant_g1=r["1등급"] or 0,
                                       vacant_g2=r["2등급"] or 0, vacant_g3=r["3등급"] or 0)
        geo.write_text(json.dumps(g, ensure_ascii=False), encoding="utf-8")
        print(f"{geo.relative_to(ROOT)}: 동 경계에 빈집 수 추가")


if __name__ == "__main__":
    main()
