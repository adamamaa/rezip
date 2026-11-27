"""SGIS에서 대구 남구의 행정동·집계구 인구와 집계구 경계를 받아 저장.

  python data/scripts/fetch_population.py [연도, 기본 2024]

결과
  data/sgis/namgu_dong_population.csv   행정동별 총인구·65세 이상(추정)·평균연령 등
  data/sgis/namgu_oa.geojson            집계구 경계(WGS84) + 총인구·65세 이상(추정)

65세 이상 인구는 SGIS가 주는 노년부양비·유소년부양비로 계산한 추정치다.
  65세 이상 = 총인구 × 노년부양비 / (100 + 노년부양비 + 유소년부양비)
필요: .env 의 SGIS_CONSUMER_KEY, SGIS_CONSUMER_SECRET
"""
import csv
import json
import os
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

from pyproj import Transformer

sys.path.insert(0, str(Path(__file__).parent))
from check_apis import ROOT, load_env  # noqa: E402

B = "https://sgisapi.mods.go.kr/OpenAPI3"
NAMGU = "22040"
OUT = ROOT / "data" / "sgis"
TO_WGS = Transformer.from_crs("EPSG:5179", "EPSG:4326", always_xy=True)  # SGIS 좌표계 UTM-K → 경위도


def get(path, **kw):
    url = f"{B}/{path}?" + urllib.parse.urlencode(kw)
    last = None
    for i in range(6):
        try:
            body = urllib.request.urlopen(url, timeout=60).read().decode()
            if body.strip():
                return json.loads(body)
        except Exception as e:
            last = e
        time.sleep(4 * (i + 1))
    raise RuntimeError(f"{path} 호출 실패: {last}")


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def elderly(r):
    tot, old, juv = num(r.get("tot_ppltn")), num(r.get("oldage_suprt_per")), num(r.get("juv_suprt_per"))
    if tot is None or old is None or juv is None:
        return None
    return round(tot * old / (100 + old + juv))


def to_wgs(geom):
    def ring(rg):
        return [[round(c, 6) for c in TO_WGS.transform(x, y)] for x, y in rg]
    if geom["type"] == "Polygon":
        return {"type": "Polygon", "coordinates": [ring(r) for r in geom["coordinates"]]}
    return {"type": "MultiPolygon", "coordinates": [[ring(r) for r in p] for p in geom["coordinates"]]}


def main():
    load_env()
    year = int(sys.argv[1]) if len(sys.argv) > 1 else 2024
    tok = get("auth/authentication.json", consumer_key=os.environ["SGIS_CONSUMER_KEY"],
              consumer_secret=os.environ["SGIS_CONSUMER_SECRET"])["result"]["accessToken"]
    OUT.mkdir(parents=True, exist_ok=True)

    dongs = get("stats/population.json", accessToken=tok, year=year, adm_cd=NAMGU, low_search=1)["result"]
    with (OUT / "namgu_dong_population.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["adm_cd", "동명", "총인구", "65세이상_추정", "평균연령", "노년부양비", "유소년부양비", "가구수", "주택수", "연도"])
        for r in dongs:
            w.writerow([r["adm_cd"], r["adm_nm"], r["tot_ppltn"], elderly(r), r["avg_age"], r["oldage_suprt_per"],
                        r["juv_suprt_per"], r["tot_family"], r["tot_house"], year])
    print(f"행정동 {len(dongs)}개, 총인구 {sum(int(r['tot_ppltn']) for r in dongs):,}명")

    feats, missing = [], 0
    for d in dongs:
        pops = {r["adm_cd"]: r for r in
                get("stats/population.json", accessToken=tok, year=year, adm_cd=d["adm_cd"], low_search=1)["result"]}
        geo = get("boundary/statsarea.geojson", accessToken=tok, year=year, adm_cd=d["adm_cd"])
        for ft in geo["features"]:
            cd = ft["properties"].get("adm_cd")
            r = pops.get(cd, {})
            tot = num(r.get("tot_ppltn"))
            missing += tot is None
            feats.append({"type": "Feature", "geometry": to_wgs(ft["geometry"]),
                          "properties": {"oa_cd": cd, "dong": d["adm_nm"], "pop": tot, "pop65": elderly(r)}})
        print(f"  {d['adm_nm']}: 집계구 {len(geo['features'])}개", flush=True)
    (OUT / "namgu_oa.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": feats},
                                                     ensure_ascii=False), encoding="utf-8")
    print(f"집계구 {len(feats)}개 저장 (인구 비공개·결측 {missing}개)")


if __name__ == "__main__":
    main()
