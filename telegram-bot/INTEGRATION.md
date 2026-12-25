# Подключение бота к сайту TUMO Qadam

Бот работает через интерфейс `DataProvider` (`src/providers/types.ts`). `LocalDataProvider` читает CSV и работает без сайта, `ApiDataProvider` берёт всё с сайта. Экраны в обоих режимах одинаковы.

> Маршруты ниже работают на сайте: `server/bot/`. Проще всего запускать вместе: `npm run dev:all` в корне проекта сам передаёт боту адрес и ключ. Образец сервера для тестов бота: `scripts/mock-api.ts`.

## Переключение

В `.env` бота:

```
DATA_PROVIDER=api
API_BASE_URL=https://адрес-сайта
API_SERVICE_KEY=длинный-случайный-ключ
```

Тот же ключ — в переменных окружения сайта. Создать: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. По `http://` бот подключается только к localhost.

## Как связываются аккаунты

1. Ученик входит на сайт и нажимает «Подключить Telegram».
2. Сайт создаёт код `ABCD-EFGH` для ученика **из текущей сессии** и показывает его и отдельную ссылку `https://t.me/<бот>?start=<токен из 43 символов>`. Код и ссылка гасятся вместе.
3. Бот спрашивает сайт, чей это профиль (`POST /links/peek`), показывает имя и ждёт «Да, это мой профиль». Только потом отправляет `POST /links/consume`.
4. Сайт гасит код и возвращает случайный `subject`. Бот хранит его вместо ID ученика и передаёт в каждом запросе.
5. Ученик отключает бота на сайте или в Telegram. После отзыва сайт отвечает `410`, и бот сразу закрывает доступ.

**Требования к коду.** 8 символов из `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, криптографический генератор, 5 минут по реальному времени, одно использование (одним атомарным UPDATE), в базе только хеш. Новый код отменяет прежний.

## Маршруты

Префикс `/api/bot/v1`. Заголовки:

```
Authorization: Bearer <API_SERVICE_KEY>
X-Qadam-Subject: <subject>        только для /me/* и /links/current
```

| Метод и путь | Ответ | Метод DataProvider |
|---|---|---|
| `PUT /bot` `{username}`, необязательно | 204, бот раз в минуту сообщает своё имя для ссылки | — |
| `POST /links/peek` `{code, telegramUserId}` | `{name, replaces}`, код не гасится | — |
| `POST /links/consume` `{code, telegramUserId}` | `{subject, target}`; `target` — раздел, с которого пришёл ученик, или `null` | — |
| `GET /me/notifications`, `PUT /me/notifications` `{категория: true\|false}` | включённые категории | — |
| `GET /outbox` | `[{id, subjectHash}]`, карточки «Взять с собой»; `subjectHash` = sha256(subject) | — |
| `POST /outbox/:id` `{ok}` | 204, только после ответа Telegram | — |
| `DELETE /links/current` | 204 | — |
| `GET /me/profile` | `Profile` | `getProfile`, `getAcademicToday` |
| `GET /me/coach` | `Coach` или 204 | `getCoach` |
| `GET /me/attendance` | `Attendance` | `getAttendance` |
| `GET /me/freeze-risk` | `FreezeRisk` | `getFreezeRisk` |
| `GET /me/workshops/current` | `Workshop` или 204 | `getCurrentWorkshop` |
| `GET /me/workshops/next` | `Workshop` или 204 | `getNextWorkshop` |
| `GET /me/activities` | `Activity[]` | `getActivities` |
| `GET /me/prerequisites?target=current\|next` | `Prerequisites` или 204 | `getPrerequisites` |
| `GET /me/schedule?from=ГГГГ-ММ-ДД&to=ГГГГ-ММ-ДД` | `Session[]` | `getSchedule` |
| `GET /me/next-session` | `Session` или 204 | `getNextSession` |
| `GET /me/recommendations` | `Recommendations` | `getRecommendations` |
| `GET /me/achievements` | `Achievements` | `getAchievements` |
| `GET /rooms` | `Room[]` | `getRooms`, `getRoom` |

Точные типы — в `src/providers/types.ts`. Полные примеры ответов для TA-2023 — в `docs/api-examples.json`.

| Код | Когда | Что сделает бот |
|---|---|---|
| 204 | записи нет | покажет пустое состояние |
| 400, 404, 409 на `/links/consume` | код неверный, истёк или использован | засчитает неудачную попытку |
| 401 | неверный служебный ключ | «Не получилось загрузить данные», привязка останется |
| **410** | привязка отозвана | удалит привязку и предложит подключиться заново |
| 5xx, нет ответа 8 секунд | сбой | предложит повторить |

## Правила для сервера

- Определять ученика **только** по `subject`. Не принимать ID ученика ни в пути, ни в параметрах.
- Сравнивать служебный ключ за постоянное время, не писать ключ, коды и `subject` в логи.
- Отвечать с `Cache-Control: no-store`. CORS для этих маршрутов не включать.
- Ограничить частоту `POST /links/consume`.
- Не отдавать логин и пароль.

## Единые расчёты

Сайт и бот должны показывать одинаковые числа. Два варианта:

- **Проще:** сервер сайта импортирует функции из `src/calculations` бота. Они чистые и не зависят от Telegram.
- **Если на сайте уже есть расчёты:** отдавать их результат в форме типов бота. Сверка — `npm run check-data`.

`getRecommendations` должен возвращать `step.kind` в порядке: `frozen` → `freeze-risk` → `locked` → требования следующего воркшопа (`rejected`, `prerequisite`, `pending`) → `prepare` → требования текущего → `session` → `none`. Это порядок `actions` из `server/domain/dashboard.ts` сайта.

## Проверка без сайта

```
npm run mock-api -- TA-2023
```

Команда поднимет образец на `http://127.0.0.1:8787`, напечатает строки для `.env` и готовый код. Тест `tests/api.test.ts` подтверждает, что экраны в режимах `local` и `api` одинаковы.

## Когда сайт готов

- [ ] `DATA_PROVIDER=api`, ключ одинаковый с двух сторон
- [ ] код из кабинета подключает нужного ученика, второй раз не срабатывает
- [ ] отзыв на сайте закрывает бота при следующем нажатии
- [ ] главная бота и сайта совпадают у TA-2018, TA-2005, TA-2020, TA-2046
- [ ] `ACADEMIC_DATA=live` в `.env` бота, когда учебные данные начнут обновляться
