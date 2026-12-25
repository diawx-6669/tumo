#!/bin/bash
# Сайт и Telegram-бот вместе на macOS: двойной клик или  bash start-all-mac.command
cd "$(dirname "${BASH_SOURCE[0]}")" || exit 1
ok() { [ -x "$1" ] && "$1" -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)' 2>/dev/null; }
for c in "$(command -v node 2>/dev/null)" /usr/local/bin/node /opt/homebrew/bin/node "$HOME"/.nvm/versions/node/*/bin/node "$HOME/.volta/bin/node"; do
  if ok "$c"; then export PATH="$(dirname "$c"):$PATH"; exec "$c" scripts/all.mjs --open; fi
done
echo "Для бота нужен Node.js 22.13 или новее: https://nodejs.org (кнопка LTS). Запускаю сайт без бота."
exec bash start.sh
