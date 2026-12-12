# МаксРемонт — защищённая панель через Google Cloud Run

## Быстрый запуск для проекта MaxRemont

Project ID `maxremont`, номер `1041139105265`, OIDC provider `github-pool/github` и Google OAuth Client ID уже внесены в GitHub workflow. **Переменные GitHub теперь создавать не нужно.**

На стороне Вашей сессии Google Cloud Shell остался один запуск команд:

```bash
curl -fsSLo /tmp/maxremont-setup.sh https://raw.githubusercontent.com/ValentinVolkov/maxprohome/main/cloud-run-api/setup-gcloud.sh && bash /tmp/maxremont-setup.sh
```

Скрипт проверяет пул, провайдера, сервисные аккаунты, включает нужные API и назначает точечные права WIF, развёртывания и сборки. Скрипт не деплоит Cloud Run и не размещает секретные ключи. Для назначения IAM-ролей аккаунту `studia182@gmail.com` потребуются соответствующие полномочия.

После успеха запускайте вручную [Deploy MaxRemont Admin API to Google Cloud Run](https://github.com/ValentinVolkov/maxprohome/actions/workflows/deploy-cloudrun.yml) → **Run workflow**. Первый запуск сделан ручным преднамеренно, чтобы избежать ошибок до настройки IAM.

Адрес Cloud Run из лога `Show Cloud Run address` нужно вписать в `assets/js/admin-config.js`, параметр `apiBase`. Google OAuth Client ID уже заполнен.

**Примечание по безопасности:** лист «МаксРемонт» должен быть доступен runtime-аккаунту `maxremont-editor@maxremont.iam.gserviceaccount.com` как Редактор; аккаунт развёртывания `maxremont-deploy@maxremont.iam.gserviceaccount.com` не нуждается в доступе к содержимому таблицы.

---


## Автоматическое развёртывание из GitHub Actions

Официальные Actions **уже подключены** в репозитории в файле
[`.github/workflows/deploy-cloudrun.yml`](../.github/workflows/deploy-cloudrun.yml):

- `google-github-actions/auth@v3` — безключевая аутентификация в Google Cloud через Workload Identity Federation.
- `google-github-actions/deploy-cloudrun@v3` — развёртывание API из каталога `cloud-run-api`.

Workflow запускается автоматически при изменениях в `cloud-run-api/**` либо вручную через **Actions → Deploy MaxRemont Admin API to Google Cloud Run → Run workflow**.

Пока не указаны необходимые переменные, workflow безопасно пропустит развёртывание (проверка конфигурации завершится без ошибки). Основной сайт и синхронизация фотографий продолжат работать.

### Переменные GitHub репозитория

Откройте **GitHub → Settings → Secrets and variables → Actions → Variables** и создайте:

| Variable | Пример / значение |
| --- | --- |
| `GCP_PROJECT_ID` | `your-google-cloud-project-id` |
| `GCP_WIF_PROVIDER` | `projects/123456789/locations/global/workloadIdentityPools/github/providers/github` |
| `GCP_DEPLOYER_SERVICE_ACCOUNT` | `maxremont-deploy@PROJECT_ID.iam.gserviceaccount.com` |
| `GCP_RUNTIME_SERVICE_ACCOUNT` | `maxremont-editor@PROJECT_ID.iam.gserviceaccount.com` |
| `GOOGLE_OAUTH_CLIENT_ID` | `123456789-xxx.apps.googleusercontent.com` |

Нужно один раз создать Workload Identity Pool и OIDC provider для `https://token.actions.githubusercontent.com`, ограничить доверие именно `ValentinVolkov/maxprohome`, разрешить указанному GitHub principal использование сервисного аккаунта развёртывания (роль `roles/iam.workloadIdentityUser`), и выдать аккаунту развёртывания необходимые роли Cloud Run/сборки (`roles/run.admin`, `roles/iam.serviceAccountUser` на runtime identity, а также полномочия для Cloud Build/Artifact Registry при сборке из исходников). Конкретные дополнительные роли зависят от конфигурации проекта Google Cloud.

Аккаунту `GCP_RUNTIME_SERVICE_ACCOUNT` предоставьте роль **Редактор** именно на Google Таблицу, а не на весь Google Cloud проект. Не выдавайте секретные JSON-ключи в GitHub.

Для browser-based Google Sign-In Cloud Run API вызывается без Cloud Run IAM identity token, поэтому при **первом развёртывании** настройте разрешение публичного вызова Cloud Run на уровне IAM/Invoker (в зависимости от политик организации: например, разрешить вызовы `allUsers`). Это не даёт прав редактора: серверные `/api/*` требуют проверенный ID-токен Google Sign-In и адрес из allowlist. Workflow умышленно не меняет публичность Cloud Run при каждом деплое.

После первого успешного деплоя вставьте в `assets/js/admin-config.js` выданный URL Cloud Run и `GOOGLE_OAUTH_CLIENT_ID`. Эти значения **не секреты**. Никаких JSON-ключей или OAuth Client Secret в этом файле быть не должно.

---

## Что уже находится в GitHub

- `/admin.html` — собственный интерфейс без iframe, с **Google Sign-In**.
- `/assets/js/admin-config.js` — публичный Google OAuth Client ID и URL Cloud Run API. Значения пока пустые.
- `/cloud-run-api/main.py` — серверный API на Flask: проверка подлинности Google ID-токена, разрешённых адресов почты и права доступа к конкретной Google Таблице.
- `/cloud-run-api/Dockerfile` и `requirements.txt` — развёртывание в Cloud Run.
- Существующие `sync-drive.yml`, `pages.yml` и фотографии не изменены.

**Не пытайтесь включить Google Apps Script в iframe.** Новая панель обращается к Cloud Run через HTTPS.

## Как устроена защита

Браузер Google Sign-In получает короткоживущий Google ID-токен только для выбранного OAuth Web Client ID. Каждое чтение и изменение информации отправляет токен в заголовке `Authorization: Bearer ...`. Cloud Run проверяет криптографическую подпись, срок, получателя (`aud`), издателя (`iss`), подтверждение email и allowlist. Email из JSON запроса не принимается.

Публичный `admin.html` не имеет возможности обращаться к Google Sheets напрямую. Бэкенд использует собственную **runtime service identity** (Application Default Credentials), а не JSON-ключ в браузере.

*Cloud Run endpoint вызываем публично (Allow unauthenticated invocations), потому что браузер использует Google Sign-In ID-токен приложения, а не Cloud Run IAM-токен. Это НЕ означает открытое редактирование: все маршруты `/api/` отклоняют запрос без проверенного Google ID-токена, а затем проверяют allowlist.*

Проверка `Origin` и CORS — дополнительная защита браузера, но не способ авторизации; основной барьер — токен + allowlist. Токен хранится только в памяти вкладки, не в localStorage.

## Подготовка Google Cloud

Выполните из Google Cloud Shell в проекте, владельцем которого Вы являетесь.

1. Создайте/выберите проект Google Cloud; подключите биллинг, если требуется для Cloud Run.
2. Запомните **Project ID** в панели Cloud Console. Обозначим его `PROJECT_ID`.
3. Включите API:

```bash
gcloud config set project PROJECT_ID
gcloud services enable run.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com sheets.googleapis.com
```

4. Создайте отдельный сервисный аккаунт без ключа:

```bash
gcloud iam service-accounts create maxremont-editor \
  --display-name="MaxRemont content editor Cloud Run"
```

Его email: `maxremont-editor@PROJECT_ID.iam.gserviceaccount.com`.

5. Откройте Google Таблицу:

https://docs.google.com/spreadsheets/d/1_RFf3ZEq-bwRL70iwf2LhhESl4kZIYefNgPDa9KzPo0/edit

Нажмите **Настройки доступа / Поделиться**, добавьте `maxremont-editor@PROJECT_ID.iam.gserviceaccount.com` с ролью **Редактор**. Это доступ только к указанной таблице, не ко всему Google Drive. Существующий аккаунт синхронизации фотографий оставьте с правами чтения.

6. В <https://console.cloud.google.com/auth/overview> настройте экран согласия OAuth (Google Auth Platform / Branding & Audience). Для внешнего приложения в режиме Testing внесите **оба нужных аккаунта** в Test users.
7. Создайте OAuth Client ID типа **Web application** в <https://console.cloud.google.com/auth/clients>. В **Authorized JavaScript origins** укажите ТОЧНО:

```text
https://valentinvolkov.github.io
```

Путь `/maxprohome/` в Origin вводить не нужно. Для Google Identity Services с кнопкой Sign-In и callback в JS Redirect URI обычно не нужен. Скопируйте Client ID вида `XXXXXXXX.apps.googleusercontent.com`.

## Развёртывание Cloud Run

В Cloud Shell клонируйте публичный репозиторий:

```bash
git clone https://github.com/ValentinVolkov/maxprohome.git
cd maxprohome
```

Создайте настройки **локально** (`cloud-run-api/env.yaml` исключён из Git командой ниже: не коммитьте файл):

```bash
cat > cloud-run-api/env.yaml <<'YAML'
SHEET_ID: "1_RFf3ZEq-bwRL70iwf2LhhESl4kZIYefNgPDa9KzPo0"
OAUTH_CLIENT_ID: "REPLACE_WITH_GOOGLE_WEB_CLIENT_ID.apps.googleusercontent.com"
EDITOR_EMAILS: "studia182@gmail.com,max_5425@mail.ru"
ALLOWED_ORIGINS: "https://valentinvolkov.github.io"
YAML
```

Подставьте реальный Client ID и Project ID:

```bash
gcloud run deploy maxremont-admin-api \
  --source cloud-run-api \
  --region europe-west3 \
  --platform managed \
  --service-account maxremont-editor@PROJECT_ID.iam.gserviceaccount.com \
  --allow-unauthenticated \
  --max-instances 1 \
  --concurrency 1 \
  --env-vars-file cloud-run-api/env.yaml
```

`--max-instances 1 --concurrency 1` уменьшают риск параллельной перезаписи строк; редактор также использует ревизии для защиты от типовых конфликтов. **Это не полноценная транзакционная блокировка Google Sheets**, поэтому массовые правки непосредственно в таблице одновременно с API лучше не делать.

В выводе команды будет `Service URL` вида `https://maxremont-admin-api-....europe-west3.run.app`. Проверьте:

```bash
curl https://YOUR_RUN_URL/health
```

Ожидается `{"status":"ok","configured":true}`.

## Связать GitHub Pages с API

Отредактируйте **только публичные настройки** в `assets/js/admin-config.js`:

```javascript
window.MAX_ADMIN_CONFIG = {
  apiBase: "https://YOUR_RUN_URL",
  googleClientId: "YOUR_GOOGLE_WEB_CLIENT_ID.apps.googleusercontent.com"
};
```

Запишите файл в `main`. GitHub Pages опубликует обновление автоматически.

Админка: https://valentinvolkov.github.io/maxprohome/admin.html

Нажмите «Войти через Google», выберите `studia182@gmail.com` или `max_5425@mail.ru`. После входа увидите прайс, услуги и тексты, сможете добавлять строки и изменять существующие.

## Проверки безопасности после запуска

1. Без входа API `/api/prices` должен возвращать **401**.
2. С Google-аккаунтом, которого нет в `EDITOR_EMAILS`, должен возвращать **403**.
3. С разрешённым аккаунтом чтение и запись должны работать.
4. После изменения одной тестовой позиции проверьте саму Google Таблицу.
5. Через GitHub Actions `Sync Google Drive photos and site content` проверьте публикацию на сайте.
6. Проверьте Cloud Run Logs: операции записываются с email редактора, но **без токенов**.

## Необходимая ручная настройка

У подключённого GitHub API нет полномочий создавать Google Cloud проекты, OAuth Clients или разворачивать Cloud Run в Вашем аккаунте. Поэтому файлы уже готовы, но развёртывание возможно только после выполнения команд в проекте Google Cloud с Вашими правами.

## Важные ограничения

- Google Sheets API должен быть включён **в том проекте, где работает Cloud Run**, и сервисный аккаунт должен иметь права **Редактор** на таблицу.
- Cloud Run, Cloud Build и Artifact Registry могут приводить к расходам: ознакомьтесь с тарифами и бюджетными уведомлениями Google Cloud.
- Публичные данные сайта по определению остаются открытыми для чтения; скрыта и защищена **возможность внесения изменений**.
- Google OAuth Client ID и Cloud Run URL публичны по назначению. **Нельзя публиковать** Client Secret или приватные ключи.
- Для владельца/редакторов достаточно знать ссылку `admin.html`; старый Apps Script можно отключить отдельно после успешной проверки новой схемы.
