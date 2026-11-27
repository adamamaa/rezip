"""남구 노인복지시설 주소를 OSM Nominatim으로 좌표 변환 (1초에 1번, 키 불필요).

  python data/scripts/geocode_elderly.py

결과: data/facilities/namgu_elderly_welfare_geocoded.csv (lat, lon, match = 찾은 대상 종류)
주소 정확도가 건물 단위가 아닐 수 있어(도로·지역 중심) 주거지 범위를 대략 잡는 용도로 쓴다.
데이터 © OpenStreetMap contributors (ODbL).
"""
import csv, json, re, time, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
UA = {"User-Agent": "rezip-prototype/0.1"}


def variants(addr):
    a = re.sub(r"\s*\(.*?\)", "", addr).split(",")[0].strip()
    m = re.match(r"(대구광역시 남구 \S+(?: \d+길)?\s*\d+(?:-\d+)?)", a)
    base = m.group(1) if m else a
    out = [base, re.sub(r"(\S+) (\d+길)", r"\1\2", base)]
    return list(dict.fromkeys(out))


def search(q):
    url = "https://nominatim.openstreetmap.org/search?" + urllib.parse.urlencode(
        {"q": q, "format": "jsonv2", "limit": 1, "countrycodes": "kr"})
    for i in range(3):
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30))
        except Exception:
            time.sleep(3)
    return []


def main():
    src = ROOT / "data" / "facilities" / "namgu_elderly_welfare.csv"
    rows = list(csv.DictReader(src.open(encoding="utf-8")))
    cache = {}
    for r in rows:
        r["lat"] = r["lon"] = r["match"] = ""
        for q in variants(r["주소"]):
            if q not in cache:
                cache[q] = search(q)
                time.sleep(1.1)
            res = cache[q]
            if res and "남구" in res[0].get("display_name", "") and "대구" in res[0].get("display_name", ""):
                r["lat"], r["lon"], r["match"] = res[0]["lat"], res[0]["lon"], res[0].get("addresstype", "")
                break
    out = ROOT / "data" / "facilities" / "namgu_elderly_welfare_geocoded.csv"
    with out.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["구분", "시설명", "주소", "lat", "lon", "match"], extrasaction="ignore")
        w.writeheader(); w.writerows(rows)
    hit = sum(1 for r in rows if r["lat"])
    print(f"{out.relative_to(ROOT)}: {hit}/{len(rows)}곳 좌표 변환")


if __name__ == "__main__":
    main()
