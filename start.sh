#!/bin/bash
# TUMO Qadam. Запуск одной командой:  bash start.sh
# Если на компьютере нет Node.js, скрипт сам скачает его в папку .runtime рядом с проектом (права администратора не нужны).
#   bash start.sh --reset   вернуть начальные пароли и удалить созданные ссылки
#   bash start.sh --lan     открыть доступ с телефона в той же сети Wi-Fi
cd "$(dirname "${BASH_SOURCE[0]}")" || exit 1

NODE_VERSION="v20.18.1"
MIRROR="${QADAM_NODE_MIRROR:-https://nodejs.org/dist}"

good() { [ -x "$1" ] && [ "$("$1" -p 'Number(process.versions.node.split(".")[0]) >= 18' 2>/dev/null)" = "true" ]; }

find_node() {
  for c in "$PWD/.runtime/node/bin/node" "$(command -v node 2>/dev/null)" /usr/local/bin/node /opt/homebrew/bin/node "$HOME"/.nvm/versions/node/*/bin/node "$HOME/.volta/bin/node"; do
    if good "$c"; then echo "$c"; return 0; fi
  done
  return 1
}

fetch_node() {
  local os arch name
  case "$(uname -s)" in Darwin) os=darwin ;; Linux) os=linux ;; *) echo "Установите Node.js 18 или новее: https://nodejs.org"; return 1 ;; esac
  case "$(uname -m)" in arm64|aarch64) arch=arm64 ;; *) arch=x64 ;; esac
  name="node-$NODE_VERSION-$os-$arch"
  echo "Node.js не найден. Скачиваю $name (около 45 МБ), это нужно один раз..."
  mkdir -p .runtime && rm -rf ".runtime/$name" .runtime/node .runtime/node.tar.gz
  curl -fL --progress-bar --retry 2 -o .runtime/node.tar.gz "$MIRROR/$NODE_VERSION/$name.tar.gz" || { echo "Не удалось скачать Node.js. Проверьте интернет или установите его с https://nodejs.org"; return 1; }
  local want have
  want="$(curl -fsSL "$MIRROR/$NODE_VERSION/SHASUMS256.txt" | grep " $name.tar.gz\$" | cut -d' ' -f1)"
  have="$( (shasum -a 256 .runtime/node.tar.gz 2>/dev/null || sha256sum .runtime/node.tar.gz) | cut -d' ' -f1)"
  if [ -z "$want" ] || [ "$want" != "$have" ]; then echo "Файл Node.js скачался с ошибкой, запустите команду ещё раз."; rm -rf .runtime; return 1; fi
  tar -xzf .runtime/node.tar.gz -C .runtime && mv ".runtime/$name" .runtime/node && rm -f .runtime/node.tar.gz
}

NODE="$(find_node)" || { fetch_node && NODE="$(find_node)"; } || exit 1
exec "$NODE" dist/server.mjs --open "$@"
