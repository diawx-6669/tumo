#!/bin/bash
# Архив для сдачи: bash scripts/pack.sh НазваниеКоманды
set -e
cd "$(dirname "$0")/.."
TEAM="${1:?Укажите название команды}"
[ -f data/accounts.csv ] || { echo "Нет data/accounts.csv: скопируйте файл из архива организаторов, без него архив не запустится"; exit 1; }
OUT="${2:-..}/AIandProgramming_Senior_${TEAM}.zip"
npx tsc --noEmit
npx vitest run >/dev/null
node scripts/build.mjs >/dev/null
node scripts/secrets.mjs README.md SECURITY.md start.sh package.json client server shared tests docs scripts dist fixtures telegram-bot/src telegram-bot/scripts telegram-bot/tests .env.example start-all-mac.command start-whatsapp.command start-whatsapp.bat
rm -f "$OUT"
zip -qr "$OUT" README.md SECURITY.md DESIGN.md start.sh package.json package-lock.json tsconfig.json vite.config.ts client server shared data tests fixtures docs scripts dist telegram-bot start-all-mac.command start-whatsapp.command start-whatsapp.bat .env.example -x 'telegram-bot/node_modules/*' 'telegram-bot/dist/*' 'telegram-bot/state/*' 'telegram-bot/.env' '*.DS_Store' 'data/accounts.enc' 'docs/qa/readme-draft.md' 'docs/qa/video.md' 'docs/qa/messages.md'
[ -f demo.mp4 ] && zip -q "$OUT" demo.mp4
if unzip -l "$OUT" | grep -vE '\.env\.example$|/config/env\.ts$' | grep -qE '\.env|\.data/|state\.json|node_modules|\.git/|\.log$'; then echo "В архив попало лишнее"; exit 1; fi
ls -la "$OUT"
grep -nE "НАЗВАНИЕ КОМАНДЫ|Имя Фамилия" README.md && echo "^ README ещё не дописан: перед сдачей заполните эти строки" || true
