# МаксРемонт — Cloudflare Worker + Google Apps Script (без JSON-ключей)

**Главное:** для работы не нужен Google Cloud Billing и **не нужно создавать ключ сервисного аккаунта**. Политика `iam.disableServiceAccountKeyCreation` остаётся включённой.

- Публичный сайт: https://valentinvolkov.github.io/maxprohome/
- Панель: https://valentinvolkov.github.io/maxprohome/admin.html
- Рабочий Worker: https://maxremont-admin-api.studia182.workers.dev
- Google Таблица: https://docs.google.com/spreadsheets/d/1_RFf3ZEq-bwRL70iwf2LhhESl4kZIYefNgPDa9KzPo0/edit
- Сценарий Google Apps Script: [`apps-script-bridge/Code.gs`](../apps-script-bridge/Code.gs)
- Публикация Worker: [`deploy-cloudflare.yml`](../.github/workflows/deploy-cloudflare.yml)

## Как это работает

Браузер посылает подписанный Google ID-токен в Cloudflare Worker, который проверяет подпись, audience, issuer, expiration, email_verified и список допускаемых администраторов. После успешной проверки Worker создаёт отдельный одноразовый HMAC-подписанный запрос к Google Apps Script (с отметкой времени и nonce). Apps Script проверяет HMAC и защиту от повторной отправки и только затем читает/редактирует Google Sheets **от имени владельца скрипта**.

Google JSON-ключ или OAuth refresh-token ни в Cloudflare, ни в GitHub, ни в браузере не требуется. Вместо него используется случайный общий секрет `BRIDGE_SECRET`, доступный только серверу Cloudflare и Apps Script.

**Важно:** Apps Script развёртывается с доступом «Все» для приёма серверных запросов Worker. Его URL сам по себе не даёт прав на изменение данных: обработчик требует действительную криптографическую подпись. При компрометации общего секрета его нужно заменить на обеих сторонах.

## 1. Создать Google Apps Script

1. Откройте Google Таблицу по ссылке выше с аккаунта **`studia182@gmail.com`** (владельца).
2. Выберите **Расширения → Apps Script**.
3. Откройте файл `Code.gs` и **полностью замените** содержимое кодом из [`apps-script-bridge/Code.gs`](../apps-script-bridge/Code.gs).
4. Сохраните проект (Ctrl+S). Выберите функцию **`setupBridge`** в верхнем меню и нажмите **Run / Выполнить**.
5. Если Google спросит разрешение на доступ к таблице — подтвердите для этого скрипта. После успеха в журнале должно появиться `Bridge setup: OK`.
6. Откройте **Project Settings (шестерёнка) → Script properties**. В списке будет сгенерированный `BRIDGE_SECRET`. Его значение сохраните для шага 3. **Никому не отправляйте значение, не добавляйте его в GitHub и не публикуйте на сайте.**
7. Нажмите **Deploy → New deployment → Type: Web app**.
8. Выберите **Execute as: Me** и **Who has access: Anyone**. Именно `Anyone`, поскольку вызов приходит с сервера Cloudflare без интерактивного входа в Google.
9. Нажмите **Deploy / Развернуть** и скопируйте **Web app URL**, заканчивающийся на `/exec`.

Важно: Google Apps Script веб-приложения с `ContentService` могут перенаправлять запросы на `script.googleusercontent.com`, это штатно. Для нового развёртывания или изменений в Apps Script используйте **Manage deployments → Edit → New version → Deploy**. Изменения кода без новой версии могут не примениться.

## 2. Задать секреты Cloudflare Worker

Войдите в https://dash.cloudflare.com/ → **Workers & Pages → maxremont-admin-api → Settings → Variables and Secrets**.

Создайте два значения **типа Secret**:

| Имя | Значение |
|---|---|
| `GAS_WEB_APP_URL` | Полный адрес веб-приложения Apps Script из шага 1, заканчивается `/exec` |
| `GAS_BRIDGE_SECRET` | **Точное значение** `BRIDGE_SECRET` из Script Properties, без пробелов и переносов строки |

Удалите прежний ненужный секрет `GOOGLE_SERVICE_ACCOUNT_JSON`. **Не меняйте** публичные параметры `SHEET_ID`, `GOOGLE_OAUTH_CLIENT_ID`, `EDITOR_EMAILS`, `ALLOWED_ORIGINS`, заданные в `wrangler.jsonc`.

После сохранения откройте https://maxremont-admin-api.studia182.workers.dev/health. Ожидается:
```json
{"status":"ok","configured":true}
```

Эта проверка подтверждает наличие двух настроек, но не гарантирует работу Google Apps Script. Окончательно проверяем чтение и запись через панель.

## 3. Проверка панелью

Откройте https://valentinvolkov.github.io/maxprohome/admin.html и войдите под `studia182@gmail.com` или `max_5425@mail.ru`.

Проверьте:
- чтение раздела «Прайс»;
- изменение одной тестовой цены и сохранение в Google Sheets;
- обновление главного сайта после работы существующего GitHub Actions для синхронизации;
- вход под посторонним Google-аккаунтом должен приводить к отказу в доступе.

Если появляется «Apps Script вернул некорректный ответ», убедитесь, что URL заканчивается на `/exec`, доступ задан **Anyone**, развёрнута новая версия, а функция `setupBridge` запускалась владельцем таблицы.

Если появляется «Недопустимая подпись», заново скопируйте значение `BRIDGE_SECRET` из Apps Script Script Properties в Cloudflare `GAS_BRIDGE_SECRET`, без лишних пробелов или кавычек.

Если видите ошибку конфликта (HTTP 409), обновите список и повторите изменение — строка была отредактирована параллельно.

## Безопасность

- Google ID-токен проверяется на стороне Cloudflare для каждого `/api/*` запроса.
- Apps Script не доверяет браузеру и принимает только HMAC-SHA256 подписанный серверный запрос с одноразовым nonce.
- Подписи действительны максимум пять минут; повторные nonce блокируются кэшем Apps Script (стандартные ограничения кэша сохраняются).
- Секреты не помещаются в репозиторий, HTML или `admin-config.js`.
- Конфликты при сохранении проверяются повторно в Apps Script под LockService.
- Cloudflare Workers Free и Apps Script имеют квоты/ограничения, поэтому доступ не гарантирован при перегрузках.

Ранее использованный Google Cloud Run и `cloud-run-api/` остаются в репозитории как исторический вариант и не используются. Ни Cloud Run, ни JSON-ключ сервисного аккаунта сейчас не нужны.
