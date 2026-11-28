"""조례 원문(data/law/*.json)을 조문 단위로 잘라 챗봇 검색용 web/law_chunks.js 를 만든다.

  python data/scripts/build_law_chunks.py

브라우저(<script src>)와 Vercel 서버 함수(api/chat.js)가 같은 파일을 쓴다.
"""
import json, re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SOURCES = [("daegu_vacant_house_ordinance.json", "대구시 조례"), ("namgu_vacant_house_ordinance.json", "남구 조례")]

chunks = []
for fn, short in SOURCES:
    d = json.loads((ROOT / "data" / "law" / fn).read_text(encoding="utf-8"))
    root = d.get("LawService", d)
    info = root["자치법규기본정보"]
    arts = root["조문"]["조"]
    arts = arts if isinstance(arts, list) else [arts]
    for a in arts:
        if a.get("조문여부") != "Y":
            continue                                   # '제1장 총칙' 같은 장 제목은 뺀다
        text = re.sub(r"\s+", " ", a.get("조내용", "")).strip()
        if re.match(r"제\d+조(?:의\d+)?\s*삭제", text):
            continue                                   # 삭제된 조문
        m = re.match(r"(제\d+조(?:의\d+)?)", text)
        chunks.append({
            "id": f"{short}:{m.group(1) if m else a['조제목']}",
            "law": short, "lawFull": info["자치법규명"], "effective": info["시행일자"],
            "url": f"https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq={info['자치법규일련번호']}",
            "no": m.group(1) if m else "", "title": a.get("조제목", ""), "text": text,
        })
out = ROOT / "web" / "law_chunks.js"
out.write_text("// python data/scripts/build_law_chunks.py 로 생성. 출처: 국가법령정보 공동활용 OPEN API\n"
               "globalThis.REZIP_LAW = " + json.dumps(chunks, ensure_ascii=False) + ";\n", encoding="utf-8")
print(f"{out.relative_to(ROOT)}: 조문 {len(chunks)}개, {out.stat().st_size:,} bytes")
