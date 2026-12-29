# Django backend для Отделки нет — otdelki.net

Реализован первый этап миграции: защищённое API заявок с вложениями, форма по адресу `/request/`, Django Admin, PostgreSQL и SMTP. **Этот backend ещё не развернут на Timeweb и не подключён к живому сайту.** Текущий сайт и Telegram-бот оставлены без изменений, чтобы избежать простоя.

## Структура

- `/api/health/` — проверка работоспособности.
- `/request/` — самостоятельная форма заявки в стилистике сайта.
- `POST /api/leads/` — приём заявки с CSRF + Turnstile и до 3 файлов / 10 МиБ.
- `/admin/` — закрытый Django Admin (только разрешённым администраторам). Заявки, статусы, сведения о файлах, повторная отправка письма.

Имя, номер телефона, email клиента, задача и вложения сохраняются в приватном хранилище PostgreSQL/диске. После сохранения Django пытается отправить письмо с вложениями. Если SMTP недоступен, заявка не теряется: статус ответа 202, `email_sent=false`, ошибка доступна администратору. В браузер не передаются адрес получателя, SMTP-логин или пароль. Папка `PRIVATE_UPLOAD_ROOT` должна быть вне публичного `public_html` и не раздаваться Nginx.

## Локальная проверка

```bash
cd django_backend
python3 -m venv .venv
. .venv/bin/activate
pip3 install -r requirements.txt
DJANGO_DEBUG=true DJANGO_SSL_REDIRECT=false python3 manage.py migrate
DJANGO_DEBUG=true DJANGO_SSL_REDIRECT=false python3 manage.py test
DJANGO_DEBUG=true DJANGO_SSL_REDIRECT=false python3 manage.py runserver
```

Django CI автоматически выполняет проверку миграций, системную проверку и unit-тесты при изменениях.

## Развёртывание на Timeweb VPS (после предоставления доступа)

1. Создать VPS с Docker Engine, Compose и Nginx, DNS `otdelki.net` оставить на текущем Timeweb до готовности; сделать резервную копию.
2. Создать приватный `django_backend/.env` по образцу `.env.example`. `DJANGO_SECRET_KEY` сгенерировать внутри VPS, `POSTGRES_PASSWORD` хранить только там. Установить SMTP_HOST/USER/PASSWORD/FROM, `LEAD_RECIPIENT` и `TURNSTILE_SECRET`. Реальный email получателя **никогда не коммитить**.
3. Создать виджет Turnstile в Cloudflare, разрешив домен `otdelki.net`; положить публичный `TURNSTILE_SITE_KEY` в env, секрет — `TURNSTILE_SECRET`.
4. Развернуть:
   ```bash
   cd django_backend
   docker compose up -d --build
   docker compose exec django python3 manage.py migrate
   docker compose exec django python3 manage.py collectstatic --noinput
   docker compose exec django python3 manage.py createsuperuser
   ```
5. В Nginx проксировать `/api/`, `/request/` и `/admin/` на `127.0.0.1:8000`; остальные URL пока обслуживает существующий сайт. Настроить HTTPS и реальный IP, закрыть прямой доступ к порту API. Пример маршрутов — `deploy/nginx-locations.conf`.
6. Выполнить контрольную заявку с PDF и изображением, проверить письмо **и фактическое наличие вложений**. После этого включать новую форму на основном сайте вместо временной заглушки.
7. Только после проверки переносить авторизацию, галерею, календарь и Telegram-бот на общую базу. Не удалять старые данные и хостинг до миграции и тестового восстановления.

**Важно:** Docker Compose предназначен для VPS, а не для обычного виртуального тарифа Timeweb, где может не быть фонового Python-процесса. URL `otdelki.net` на GitHub Pages **не переключать**: домен используется Timeweb. Файл `CNAME`, ранее указывавший на `as4.ru`, удалён из GitHub.

## Предусмотренные меры безопасности

CSRF, HTTPS, серверная проверка Turnstile с hostname, проверка типов файлов по сигнатурам, приватное хранилище вне веб-корня, лимит загрузки, ограничение повторных заявок, Django-admin с аутентификацией, отказ раскрывать email получателя в публичном HTML/JSON.

На текущем этапе нет общей клиентской авторизации, планировщика или синхронизации с Telegram. Для промышленной эксплуатации понадобится Redis для общего кэша лимитов, резервное копирование БД и файлов, SMTP с подтверждённым доменом отправителя, антивирусная проверка вложений и полноценная проверка в браузере.

Домен проекта: **только otdelki.net**.
