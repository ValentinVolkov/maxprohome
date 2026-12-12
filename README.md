# МаксРемонт

Официальный сайт портфолио ремонтно-строительных работ: https://valentinvolkov.github.io/maxprohome/

## GitHub CMS — рабочая модель редактирования без сервера

**Панель:** https://valentinvolkov.github.io/maxprohome/admin.html

Прайс, услуги и тексты сайта хранятся прямо в [`assets/js/site-content.js`](assets/js/site-content.js). Админ-панель изменяет этот файл через GitHub Contents API, а [GitHub Pages](.github/workflows/pages.yml) автоматически публикует коммит на сайте.

Ни Google Cloud Billing, ни Cloudflare Worker, ни Google Apps Script, ни JSON-ключи сервисных аккаунтов **не нужны для редактирования**. Синхронизация фотографий из Google Drive сохранена, но больше не перезаписывает сайт данными из Google Sheets.

### Однократный вход: Fine-grained Personal Access Token

1. В своём GitHub-аккаунте откройте https://github.com/settings/personal-access-tokens/new .
2. Назовите токен `MaxRemont CMS`, выберите владельца `ValentinVolkov` и **Only select repositories** → `maxprohome`.
3. **Repository permissions:** `Contents → Read and write` (Metadata → Read назначается автоматически). Других прав давать не нужно. Укажите срок действия токена. Если GitHub запросит подтверждение организации, одобрите доступ обычным способом.
4. Создайте токен и откройте https://valentinvolkov.github.io/maxprohome/admin.html .
5. Введите токен в поле авторизации; он хранится **только в оперативной памяти вкладки**, не сохраняется в файлах сайта, cookies или localStorage.
6. Редактируйте цены, услуги и тексты. Кнопка **Сохранить** создаёт коммит в `main`; Pages публикует изменения. Список обновляется кнопкой «Обновить».

**Важно:** это *GitHub-token CMS*, а не отдельная Google-авторизация. Не присылайте токен в чат и не сохраняйте его в GitHub Secret для браузерной админки. Утерянный или скомпрометированный токен можно отозвать в https://github.com/settings/personal-access-tokens .

Для безопасности используйте минимальные права и небольшой срок действия токена. На публичной странице админки нет сторонних скриптов и токен не сохраняется между перезагрузками.

Если GitHub отвечает `403`, проверьте правильность прав токена, его срок действия и наличие у учётной записи права записи в `ValentinVolkov/maxprohome`. При `409` или `422` нажмите «Обновить» и повторите изменение — файл успел измениться на GitHub.

Если ветка `main` защищена от прямых записей, GitHub API запретит сохранение. В этом случае потребуется разрешить прямые коммиты для Вашего аккаунта либо перейти к CMS через pull request.

### Технические файлы

- [Админ-панель](admin.html)
- [Данные прайса, услуг и текстов](assets/js/site-content.js)
- [Автоматическая публикация сайта](.github/workflows/pages.yml)
- [Проверка синтаксиса CMS и данных](.github/workflows/check-admin.yml)
- [Автоматическая синхронизация фотографий](.github/workflows/sync-drive.yml)

Старые каталоги `cloud-run-api/`, `cloudflare-worker/`, `apps-script-bridge/` сохранены только для истории и не используются GitHub CMS. Автоматический деплой Cloudflare из GitHub Actions отключён. Ранее опубликованный Worker в аккаунте Cloudflare может оставаться включённым, но админ-панель к нему больше не обращается.
