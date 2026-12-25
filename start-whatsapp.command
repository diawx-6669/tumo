#!/bin/bash
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Установите Node.js 22 или 24 с https://nodejs.org/"
  exit 1
fi
exec node dist/whatsapp-demo.mjs "$@"
