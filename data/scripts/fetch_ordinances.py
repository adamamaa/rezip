"""대구시·남구 빈집 조례 원문을 국가법령정보 OPEN API로 받아 data/law/ 에 JSON과 Markdown으로 저장 (RAG 지식베이스용).

  python data/scripts/fetch_ordinances.py

필요: .env 의 LAW_OC (open.law.go.kr 에서 신청한 OC)
"""
import json, os, re, sys, time, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(__file__))
from check_apis import load_env  # noqa: E402
load_env()
OUT = sys.argv[1] if len(sys.argv) > 1 else "data/law"
TARGETS = {"daegu_vacant_house_ordinance": "2181447", "namgu_vacant_house_ordinance": "1578305"}
def get(mst):
    url = "https://www.law.go.kr/DRF/lawService.do?" + urllib.parse.urlencode({"OC": os.environ.get("LAW_OC", ""), "target": "ordin", "MST": mst, "type": "JSON"})
    for i in range(4):
        try:
            b = urllib.request.urlopen(url, timeout=30).read().decode()
            if b.strip(): return json.loads(b)
        except Exception as e:
            err = e
        time.sleep(3 * (i + 1))
    raise SystemExit(f"fail {err}")
for name, mst in TARGETS.items():
    d = get(mst)
    json.dump(d, open(f"{OUT}/{name}.json", "w"), ensure_ascii=False, indent=1)
    root = d.get("LawService", d)
    info = root.get("자치법규기본정보", {})
    arts = root.get("조문", {}).get("조", [])
    arts = arts if isinstance(arts, list) else [arts]
    lines = [f"# {info.get('자치법규명')}", f"시행일자 {info.get('시행일자')} · 공포일자 {info.get('공포일자')} · {info.get('지자체기관명')}", ""]
    for a in arts:
        txt = a.get("조내용", "")
        lines.append(txt.strip() if isinstance(txt, str) else json.dumps(txt, ensure_ascii=False))
        lines.append("")
    open(f"{OUT}/{name}.md", "w").write("\n".join(lines))
    print(name, info.get("자치법규명"), info.get("시행일자"), "조문", len(arts), "keys", list(root.keys())[:8])
