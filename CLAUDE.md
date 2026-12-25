# TUMO Qadam: правила для всех ИИ в команде

Личный кабинет ученика TUMO Astana. Один проект: React + Vite (client), Express (server), типы в shared/contracts.ts.

| Кто | Ветка | Можно менять |
|---|---|---|
| Claude №1 | main | всё, кроме папок ниже |
| Claude №2 | feat/family | client/family/, tests/family/ |
| Claude №3 | feat/assistant | client/assistant/, tests/assistant/, docs/qa/ |
| Claude №4 | feat/life | client/life/, tests/life/ |
| Claude «Дизайн» | feat/design | client/ui/, client/screens/ (кроме Map.tsx), client/Shell.tsx, client/StairView.tsx, client/show/, все *.css, tests/show/ |
| Claude «Telegram» | feat/telegram-integration | telegram-bot/, client/telegram/, server/bot/, scripts/all.mjs, start-all-mac.command и по одной строке подключения в чужом файле |
| Claude «Новое» | feat/next | client/next/, tests/next/ и по одной строке подключения в чужом файле |

Ветки feat/family, feat/assistant, feat/wow-effects, feat/life, feat/design и feat/next слиты в `main` 25.12. Дальше: `git fetch && git merge origin/main`, работа по-прежнему в своей папке и ветке.

Взять проект: `git clone -b main https://github.com/diawx-6669/tumo.git`. В репозитории нет `data/accounts.csv` и `data/tumo_demo_data.json`: там логины и пароли, а репозиторий публичный. Скопируйте оба файла в `data/` из архива организаторов, без них сервер не запустится. В Git их не добавлять.

Сайт на Vercel (проект `tumo-qadam`) обновляется сам после каждого push в `main`. Вход: `server/vercel.ts`, сборка: `scripts/vercel.mjs`, состояние в закрытом Vercel Blob. `data/accounts.enc` это зашифрованный `accounts.csv`, ключ `ACCOUNTS_KEY` хранится только в настройках Vercel.

- Запуск: `npm install`, затем `npm run dev`, адрес http://127.0.0.1:5173. Нужен Node 20.19+ или 22.12+.
- Проверка: `npm run check` (типы и все тесты).
- Не менять чужие папки, package.json, контракт и общие стили. Новых зависимостей не добавлять. Нужна правка — запиши в отчёт.
- «Сегодня» = dashboard.asOf (2026-12-22). Клиент ничего не пересчитывает и не придумывает. null показываем как «нет данных».
- Все тексты на двух языках: `t('по-русски', 'қазақша')`. Названия воркшопов и активностей, замечания преподавателя не переводим.
- Вид описан в DESIGN.md. Он главнее старых значений в стилях.
- Только `var(--…)` из client/ui/tokens.css и компоненты из client/ui. Без эмодзи, без капса, без градиентов.
- Файлы из data/ никогда не импортировать в client/. Для разработки есть fixtures/.
