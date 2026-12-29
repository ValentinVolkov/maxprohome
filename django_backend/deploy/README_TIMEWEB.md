# Перенос Django в автоматически установленный Timeweb

Выбранный безопасный тестовый сайт Timeweb (ID `9699065`; домен пока не привязан): `/home/e/electromax/otdelkinet_django`.

Это путь **на сервере Timeweb**, не на Windows-компьютере с Desktop Commander.
Перед записью на сервер нужно подключение SFTP/SSH и инвентаризация установленной структуры.

### Проверить на сервере, ничего не меняя

```bash
cd /home/e/electromax/otdelkinet_django
pwd
ls -la
find . -maxdepth 3 -type f \( -name 'manage.py' -o -name 'settings.py' -o -name 'wsgi.py' -o -name '.htaccess' \) -print
python3 --version
```

Не выводите в чат файлы `.env`, конфигурационные пароли или приватные ключи.
Нужно понять, находится ли `public_html` внутри этой папки и где уже создан `venv`.

Timeweb virtual hosting запускает Django через Apache **mod_wsgi**, а не `gunicorn`.
Инструкция: https://timeweb.com/ru/docs/virtualnyj-hosting/prilozheniya-i-frejmvorki/django/

Временный сервер должен оставаться отдельным от **otdelki.net**, пока не подтверждены:
Django, MySQL, SMTP, CSRF, Turnstile, HTTPS, вложения и авторизация администратора.

### Настройки и зависимости

Для общего Timeweb MySQL:
```bash
pip3 install -r requirements-timeweb.txt
```

В защищённой конфигурации сервера задайте значения `MYSQL_DATABASE`,
`MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_HOST`, `DJANGO_SECRET_KEY`,
`DJANGO_ALLOWED_HOSTS`, `LEAD_RECIPIENT`, SMTP и Turnstile.
Ничего из этого не должно находиться в публичной директории.

Два файла в `deploy/` — лишь **шаблоны**: необходимо скорректировать
фактический путь до Python site-packages и включить правильный WSGI.
Заменять исходные файлы автоматической установки без резервной копии нельзя.

Существующие Docker-файлы относятся только к отдельному VPS. Для установки
из Timeweb «Установка CMS» использовать mod_wsgi.

Нельзя хранить файлы клиентов в публичном `public_html`, а файловое хранилище
Django требуется разместить в непубличном каталоге.

В текущем репозитории есть отдельный контактный HTML-шаблон Django по пути
`django_backend/leads/templates/leads/request.html`. До подключения нового
backend на действующем `otdelki.net` форма не активирована.


### Статус доступа (29.12.2026)

- Доступ к Timeweb API подтверждён: основной сайт `otdelki.net` и отдельный `otdelkinet_django` существуют.
- Windows Desktop Commander видит сохранённый FTP-профиль `electromax`, но он **не даёт автоматически** SSH-аутентификацию.
- SSH по `electromax@185.114.245.124:22` отвечает, но вход без пароля / ключа возвращает `Permission denied (publickey,password)`.
- Чтобы не копировать секреты в GitHub или чат, нужен уже авторизованный SSH/SFTP-канал или серверная установка проекта из терминала панели Timeweb.
- `otdelki.net/public_html` не трогать до успешного тестирования.
