#!/bin/sh
# Vercel 빌드: web/ 정적 파일을 public/으로 복사한다.
# 프로젝트 Root Directory가 저장소 루트가 아니어도 web/을 찾을 수 있게 한다.
set -e
echo "build cwd: $(pwd)"
ls -a
if [ -d web ]; then SRC=web
elif [ -d ../web ]; then SRC=../web; echo "주의: Root Directory가 저장소 루트가 아닙니다. Vercel 설정에서 Root Directory를 비워 주세요."
elif [ -f index.html ] && [ -f house.html ]; then SRC=.; echo "주의: Root Directory가 web으로 설정돼 있습니다. 비워야 AI 서버 함수(api/)도 배포됩니다."
else echo "web/ 폴더를 찾지 못했습니다"; exit 1; fi
rm -rf public.tmp && mkdir -p public.tmp && cp -R "$SRC"/. public.tmp/ && rm -rf public && mv public.tmp public
echo "public/:"; ls public
