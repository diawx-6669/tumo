#!/bin/bash
# Архив для сдачи: bash scripts/pack.sh НазваниеКоманды
set -e
cd "$(dirname "$0")/.."
TEAM="${1:?Укажите название команды}"
OUT="${2:-..}/AIandProgramming_Senior_${TEAM}.zip"
npx tsc --noEmit && npx vitest run >/dev/null && node scripts/build.mjs >/dev/null
rm -f "$OUT"
zip -qr "$OUT" README.md start.sh package.json package-lock.json tsconfig.json vite.config.ts client server shared data tests fixtures docs scripts dist -x '*.DS_Store' 'client/lab/*'
[ -f demo.mp4 ] && zip -q "$OUT" demo.mp4
if unzip -l "$OUT" | grep -qE '\.env|\.data/|state\.json|node_modules|\.git/|\.log$'; then echo "В архив попало лишнее"; exit 1; fi
ls -la "$OUT"
grep -nE "НАЗВАНИЕ КОМАНДЫ|Имя Фамилия|ВПИШИТЕ|УТОЧНИТЕ" README.md && echo "^ README ещё не дописан: перед сдачей заполните эти строки" || true
