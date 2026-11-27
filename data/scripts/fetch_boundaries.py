"""대구 남구와 13개 행정동 경계를 OpenStreetMap(Nominatim)에서 받아 GeoJSON으로 저장.

  python data/scripts/fetch_boundaries.py            # data/osm/namgu_boundaries.geojson

Nominatim 이용 정책에 따라 1초에 한 번만 요청한다. 키는 필요 없다.
데이터 © OpenStreetMap contributors (ODbL).
"""
import json, sys, time, urllib.parse, urllib.request
DONGS = ["이천동","봉덕1동","봉덕2동","봉덕3동","대명1동","대명2동","대명3동","대명4동","대명5동","대명6동","대명9동","대명10동","대명11동"]
UA = {"User-Agent": "rezip-prototype/0.1"}
def get(q):
    url = "https://nominatim.openstreetmap.org/search?" + urllib.parse.urlencode(
        {"q": q, "format": "jsonv2", "polygon_geojson": 1, "limit": 5, "countrycodes": "kr"})
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
        return json.load(r)
out = {"type": "FeatureCollection", "features": []}
gu = get("대구광역시 남구")[0]
out["features"].append({"type": "Feature", "geometry": gu["geojson"],
    "properties": {"name": "남구", "level": "gu", "osm": f"{gu['osm_type']}/{gu['osm_id']}"}})
for d in DONGS:
    time.sleep(1.2)
    res = [x for x in get(f"{d}, 남구, 대구광역시") if "남구" in x["display_name"] and "대구" in x["display_name"]]
    poly = [x for x in res if x["geojson"]["type"] in ("Polygon", "MultiPolygon")]
    pick = (poly or res or [None])[0]
    if not pick:
        print(f"{d}: 결과 없음"); continue
    print(f"{d}: {pick['osm_type']}/{pick['osm_id']} {pick.get('addresstype')} {pick['geojson']['type']}")
    out["features"].append({"type": "Feature", "geometry": pick["geojson"],
        "properties": {"name": d, "level": "dong", "osm": f"{pick['osm_type']}/{pick['osm_id']}",
                       "addresstype": pick.get("addresstype")}})
json.dump(out, open(sys.argv[1] if len(sys.argv) > 1 else "data/osm/namgu_boundaries.geojson", "w"), ensure_ascii=False)
