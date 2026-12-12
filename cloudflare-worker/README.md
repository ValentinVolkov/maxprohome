# МаксРемонт — защищённый редактор на Cloudflare Workers (Free)

## Что подготовлено

- **Сайт:** https://valentinvolkov.github.io/maxprohome/
- **Административная панель:** https://valentinvolkov.github.io/maxprohome/admin.html
- **Google OAuth Client ID:** `1041139105265-r3cq5duul08v4e1u0bc7ns8lbejuvint.apps.googleusercontent.com`
- **Google Таблица:** https://docs.google.com/spreadsheets/d/1_RFf3ZEq-bwRL70iwf2LhhESl4kZIYefNgPDa9KzPo0/edit
- **Backend:** `cloudflare-worker/src/index.js`
- **GitHub Action:** [Deploy Cloudflare Worker](https://github.com/ValentinVolkov/maxprohome/actions/workflows/deploy-cloudflare.yml)

Сайт остаётся на GitHub Pages; Worker заменяет прежний Cloud Run API. Никакого Google Cloud Billing или виртуального сервера для Worker не требуется. **Для этой интеграции Google Sheets API должен быть включён в Google Cloud проекте, которому принадлежит используемый сервисный аккаунт.** API Google Sheets, как правило, доступен без платного Google Cloud Billing, но ограничения организации могут повлиять на выпуск ключей.

### Архитектура

1. Посетитель открывает `admin.html`.
2. Google Identity Services выдаёт браузеру **Google ID-токен** для нашего OAuth Client ID.
3. Браузер посылает токен в `Authorization: Bearer ...` к Worker.
4. Worker проверяет подпись токена по Google JWKS, `iss`, `aud`, срок действия, `email_verified` и allowlist email.
5. Только разрешённым редакторам Worker даёт читать и изменять Google Таблицу от имени **отдельного сервисного аккаунта**.
6. Существующий workflow `Sync Google Drive photos and site content` периодически публикует обновлённый прайс на GitHub Pages.

Пароли и сервисные ключи **не хранятся** ни в `admin.html`, ни в `admin-config.js`, ни в репозитории. Публичный CORS сам по себе не является авторизацией — сервер проверяет токен в каждом запросе.

## Шаг 1. Создать бесплатный аккаунт Cloudflare

Перейдите на https://dash.cloudflare.com/ и зарегистрируйтесь или войдите.

Выберите **Workers & Pages → Create → Worker**. Создайте Worker, если это нужно для инициализации учётной записи Cloudflare, с именем **`maxremont-admin-api`**. Содержимое можно заменить автоматически через GitHub Actions. Cloudflare выдаст бесплатный адрес вида `https://maxremont-admin-api.<ваш-subdomain>.workers.dev`.

**Не включайте платный тариф.** Для небольшой панели достаточно Workers Free.

## Шаг 2. Создать API token Cloudflare для GitHub

В Cloudflare Dashboard откройте **My Profile → API Tokens → Create Token**, используйте шаблон **Edit Cloudflare Workers** и ограничьте его Вашим аккаунтом (Account scope). Не используйте Global API Key.

В GitHub:

- https://github.com/ValentinVolkov/maxprohome/settings/secrets/actions → **New repository secret**:
  `CLOUDFLARE_API_TOKEN` = полученный секретный Cloudflare API Token.
- https://github.com/ValentinVolkov/maxprohome/settings/variables/actions → **New repository variable**:
  `CLOUDFLARE_ACCOUNT_ID` = Account ID из Cloudflare Dashboard (в правой панели Overview или Workers & Pages).

**Не присылайте Cloudflare API token в чат и не сохраняйте его в файлах репозитория.**

## Шаг 3. Развернуть Worker из GitHub

Откройте:

https://github.com/ValentinVolkov/maxprohome/actions/workflows/deploy-cloudflare.yml

Нажмите **Run workflow → Run workflow**.

Workflow запускает Node.js unit-тесты и затем `cloudflare/wrangler-action@v4`. Пока обе настройки GitHub из шага 2 не заполнены, деплой будет **безопасно пропущен** после тестов.

После успешной публикации найдите URL в Cloudflare Workers & Pages или выводе GitHub Action. URL должен быть `https://...workers.dev`. Откройте `<URL>/health` — должен прийти JSON с `"status": "ok"` и `"configured": false` до установки секретного ключа.

## Шаг 4. Разрешить Worker изменять Google Sheets

Для этой схемы используем выделенный **`maxremont-editor@maxremont.iam.gserviceaccount.com`**, которому уже предоставлены права **Редактор** на таблицу.

1. В Google Cloud Console → IAM & Admin → Service Accounts выберите проект `maxremont` и аккаунт `maxremont-editor`.
2. Откройте **Keys → Add key → Create new key → JSON**. Если кнопка заблокирована политикой организации, **не отключайте защитные политики наугад**: используйте другой допустимый способ выпуска учётных данных или альтернативу на Apps Script. Worker требует безопасный способ аутентификации к Sheets; без него чтение/запись не заработают.
3. Google скачает файл JSON. **Не загружайте этот файл в GitHub, ChatGPT, браузерный сайт или общедоступное хранилище.**
4. В Cloudflare Dashboard откройте Worker `maxremont-admin-api` → **Settings → Variables and Secrets → Add**.
5. Добавьте тип **Secret**, имя **`GOOGLE_SERVICE_ACCOUNT_JSON`**, значение — **полный текст скачанного JSON**, включая поля `private_key`, `client_email`, `private_key_id`, `type`. Сохраните и примените к Worker.
6. В <https://console.cloud.google.com/apis/library/sheets.googleapis.com?project=maxremont> убедитесь, что **Google Sheets API включён**. При отсутствии биллинга Google может попросить включить его отдельно; Cloud Run/Cloud Build не нужны.
7. Подтвердите, что аккаунт `maxremont-editor@maxremont.iam.gserviceaccount.com` имеет права **Редактор** именно на указанную таблицу.

Worker использует service-account JWT grant для краткоживущего Google access token. Secret никогда не выводится в ответ API или журнал. Если JSON-ключ будет скомпрометирован, немедленно отзовите его в Google Cloud и замените Cloudflare Secret.

> Постоянные JSON-ключи уступают безключевым механизмам безопасности, но здесь используются только на сервере Cloudflare, с доступом к единственной Google Таблице, и никогда не передаются посетителям.

После установки секрета откройте `<Worker URL>/health`: теперь `configured: true`.

## Шаг 5. Подключить Worker к существующей панели

В GitHub откройте:

https://github.com/ValentinVolkov/maxprohome/blob/main/assets/js/admin-config.js

Установите **только** адрес опубликованного Worker:

```javascript
window.MAX_ADMIN_CONFIG = {
  apiBase: "https://maxremont-admin-api.<ваш-subdomain>.workers.dev",
  googleClientId: "1041139105265-r3cq5duul08v4e1u0bc7ns8lbejuvint.apps.googleusercontent.com"
};
```

Используйте **фактический** URL из Cloudflare Dashboard, не буквальный шаблон `<ваш-subdomain>`. Публикация GitHub Pages обновит панель.

OAuth Client ID уже заполнен. Для Google Identity Services в разрешённых JavaScript origins должен оставаться `https://valentinvolkov.github.io`.

После публикации:

- Откройте https://valentinvolkov.github.io/maxprohome/admin.html
- Войдите под `studia182@gmail.com` или `max_5425@mail.ru`.
- Проверьте разделы **Прайс**, **Услуги**, **Тексты**.
- Измените одну тестовую цену и убедитесь, что она появилась в Google Sheets.
- Проверьте автосинхронизацию GitHub Actions и отображение цены на главном сайте.

## Проверка безопасности

- Без Bearer ID-токена Worker отдаёт `401` для `/api/prices`.
- С корректным Google ID-токеном постороннего аккаунта — `403`.
- У разрешённого аккаунта сервер разрешает чтение и запись в таблицу.
- При изменении строки во время редактирования API возвращает `409` по хешу строки (optimistic concurrency). **Проверка не является атомарной транзакцией**: не редактируйте одни и те же строки одновременно из разных панелей.
- В браузере не сохраняем ID-токены в localStorage.
- Worker ограничивает CORS доменом `https://valentinvolkov.github.io`, но безопасность построена на серверной проверке Google-токена.

## Работа с расходами

Cloudflare Workers Free предоставляет бесплатные лимиты, в частности ограничение запросов в сутки. Если бесплатная квота заканчивается, доступ может временно перестать работать до её обновления. Платёжный аккаунт Google Cloud для Cloud Run больше не требуется, поскольку Cloud Run в этом варианте вообще не используется.

## Откат и старый API

Старый каталог `cloud-run-api/` пока сохранён для истории, но **не используется** новым Worker. Его workflow `deploy-cloudrun.yml` не запускается автоматически. Старый Google Apps Script также можно отключить только после проверки новой панели.

Workflow `pages.yml` для GitHub Pages и `sync-drive.yml` для фотографий и публикации контента нужно сохранить.
