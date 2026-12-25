#!/bin/bash
# Код подключения: двойной клик или  bash get-code-mac.command TA-2023
cd "$(dirname "$0")" || exit 1
id="$1"
[ -z "$id" ] && read -r -p "ID ученика (например TA-2023) или list: " id
npm run --silent link-code -- "$id"
