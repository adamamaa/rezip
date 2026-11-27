"""공공 API 연결 점검.

  python data/scripts/check_apis.py

각 API에 실제로 요청을 보내 결과를 표로 보여준다.
  ✅ 연결 + 데이터 수신   🔑 연결됨, 키 필요(또는 키 오류)   ❌ 연결 불가

키는 환경변수 또는 저장소 루트의 .env 파일에서 읽는다 (.env 는 커밋되지 않음).
  DATA_GO_KR_SERVICE_KEY   공공데이터포털 일반 인증키 (Decoding 키)
  SGIS_CONSUMER_KEY        SGIS 서비스 ID
  SGIS_CONSUMER_SECRET     SGIS 보안 Key
  LAW_OC                   국가법령정보 공동활용 OC (가입 이메일의 @ 앞부분)
"""
from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

UA = {"User-Agent": "rezip-prototype/0.1"}
ROOT = Path(__file__).resolve().parents[2]

# 대구 남구 코드 (건축물대장 조회용). 시군구 27200, 대명동 법정동 10300 (확인 필요 시 법정동코드 목록 참조)
NAMGU_SIGUNGU = "27200"
DAEMYEONG_BJDONG = "10300"


def load_env():
    env = ROOT / ".env"
    if env.exists():
        for line in env.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def fetch(url: str, timeout: int = 30, tries: int = 3) -> tuple[int | None, str]:
    """연결이 끊기면 몇 초 쉬고 다시 시도한다 (공공 API는 가끔 첫 연결을 끊는다)."""
    err = ""
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
                body = r.read().decode("utf-8", errors="replace")
            if body.strip():
                return r.status, body
            err = "빈 응답"  # 공공데이터포털이 가끔 빈 응답을 준다 → 다시 시도
            time.sleep(3 * (i + 1))
            continue
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode("utf-8", errors="replace")
        except Exception as e:  # 연결 자체가 안 되는 경우
            err = f"{type(e).__name__}: {e}"
            time.sleep(3 * (i + 1))
    return None, err


def check_nominatim():
    q = urllib.parse.urlencode({"q": "대구광역시 남구", "format": "jsonv2", "limit": 1})
    code, body = fetch(f"https://nominatim.openstreetmap.org/search?{q}")
    if code == 200 and body.startswith("["):
        return "✅", f"남구 검색 결과 {len(json.loads(body))}건"
    return "❌", body[:80]


def check_building():
    key = os.environ.get("DATA_GO_KR_SERVICE_KEY")
    q = {"sigunguCd": NAMGU_SIGUNGU, "bjdongCd": DAEMYEONG_BJDONG, "numOfRows": 3, "pageNo": 1, "_type": "json"}
    if key:
        q["serviceKey"] = key
    code, body = fetch("https://apis.data.go.kr/1613000/BldRgstHubService/getBrTitleInfo?" + urllib.parse.urlencode(q))
    if code is None:
        return "❌", body[:80]
    if "SERVICE_KEY" in body or "접근거부" in body or "PERMISSION" in body or "등록되지 않은" in body:
        return "🔑", ("키 없음" if not key else "키 오류 또는 활용신청 미승인") + f" ({body.strip()[:60]})"
    try:
        items = json.loads(body)["response"]["body"]
        return "✅", f"대명동 건축물 표제부 총 {items.get('totalCount')}건"
    except Exception:
        return "🔑", body.strip()[:80]


def check_minwon():
    """대구광역시 부서별 민원처리 통계 (data.go.kr 15092066, odcloud). 일반 인증키를 Authorization 헤더로 보낸다."""
    key = os.environ.get("DATA_GO_KR_SERVICE_KEY", "")
    url = ("https://api.odcloud.kr/api/15092066/v1/uddi:bc40b51e-7cca-4a51-b15a-d193a7196a5f"
           "?page=1&perPage=1&returnType=JSON")
    err = ""
    for i in range(3):
        try:
            req = urllib.request.Request(url, headers={**UA, "Authorization": f"Infuser {key}"})
            with urllib.request.urlopen(req, timeout=30) as r:
                d = json.loads(r.read())
            return "✅", f"민원처리 통계 총 {d.get('totalCount'):,}행 (2026.4.30 기준 파일)"
        except urllib.error.HTTPError as e:
            return "🔑", ("키 없음" if not key else f"키 오류 또는 활용신청 미승인 (HTTP {e.code})")
        except Exception as e:
            err = f"{type(e).__name__}: {e}"
            time.sleep(3 * (i + 1))
    return "❌", err


def check_sgis():
    k, s = os.environ.get("SGIS_CONSUMER_KEY"), os.environ.get("SGIS_CONSUMER_SECRET")
    q = urllib.parse.urlencode({"consumer_key": k or "", "consumer_secret": s or ""})
    code, body = fetch(f"https://sgisapi.mods.go.kr/OpenAPI3/auth/authentication.json?{q}")
    if code is None:
        return "❌", body[:80]
    try:
        d = json.loads(body)
        if d.get("errCd") == 0 and d.get("result", {}).get("accessToken"):
            return "✅", "인증 토큰 발급 성공"
        return "🔑", f"{'키 없음' if not k else '키 오류'} ({d.get('errMsg', '')})"
    except json.JSONDecodeError:
        return "🔑", "키 없음 (필수 파라미터 누락)" if not k else body.strip()[:80]


def check_law():
    oc = os.environ.get("LAW_OC", "")
    q = urllib.parse.urlencode({"OC": oc, "target": "ordin", "type": "JSON", "query": "빈집", "display": 5})
    code, body = fetch(f"https://www.law.go.kr/DRF/lawSearch.do?{q}")
    if code is None:
        return "❌", body[:80]
    if "검증에 실패" in body or "필수 입력값" in body or "미신청" in body or "OC" in body[:300]:
        return "🔑", "OC 없음" if not oc else f"OC 오류 또는 미승인 ({body.strip()[:60]})"
    try:
        d = json.loads(body)
        total = next(iter(d.values())).get("totalCnt")
        return "✅", f"'빈집' 자치법규 검색 {total}건"
    except Exception:
        return "🔑", body.strip()[:80]


def check_simple(name, url):
    code, body = fetch(url, timeout=20)
    return ("✅", f"HTTP {code}") if code and code < 500 else ("❌", body[:80])


def main():
    load_env()
    checks = [
        ("OSM Nominatim (경계 검색)", check_nominatim),
        ("공공데이터포털 건축물대장", check_building),
        ("공공데이터포털 대구 민원 통계", check_minwon),
        ("SGIS 인구 통계", check_sgis),
        ("국가법령정보 자치법규", check_law),
        ("OSM Overpass (도로·시설)", lambda: check_simple("overpass", "https://overpass-api.de/api/status")),
        ("Geofabrik (OSM 전체 파일)", lambda: check_simple("geofabrik", "https://download.geofabrik.de/asia/south-korea.html")),
    ]
    width = max(len(n) for n, _ in checks)
    for name, fn in checks:
        mark, msg = fn()
        print(f"{mark} {name.ljust(width)}  {msg}")


if __name__ == "__main__":
    main()
