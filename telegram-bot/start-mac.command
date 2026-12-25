#!/bin/bash
# Запуск бота на macOS: двойной клик или  bash start-mac.command
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Не найден Node.js. Установите версию LTS с https://nodejs.org и запустите снова."; exit 1
fi
node scripts/check-node.mjs || exit 1
if [ ! -f node_modules/.package-lock.json ]; then
  echo "Первая установка, это займёт около минуты..."
  npm ci --no-audit --no-fund || { echo "Установка не удалась. Проверьте интернет."; exit 1; }
fi
npm run --silent setup -- --if-needed || exit 1
npm run --silent dev
