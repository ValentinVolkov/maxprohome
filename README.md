# МаксРемонт

Официальный сайт портфолио ремонтно-строительных работ.

Статический сайт, адаптивная галерея проектов, прайс и инженерные Hi-Tech эффекты.

## Защищённая админ-панель

- Интерфейс: [`admin.html`](admin.html) (Google Sign-In).
- Новый серверный API: [`cloudflare-worker/`](cloudflare-worker/) — Cloudflare Workers Free.
- [Инструкция по подключению Cloudflare и Google Sheets](cloudflare-worker/README.md).
- [GitHub Action: тестирование и развёртывание Worker](.github/workflows/deploy-cloudflare.yml).
- Публичные настройки: [`assets/js/admin-config.js`](assets/js/admin-config.js).

До подключения Cloudflare Worker панель показывает сообщение о незавершённой настройке и не разрешает редактирование. Приватный ключ сервисного аккаунта хранится **только** в Cloudflare Secrets, не в репозитории и не в HTML.

Существующие GitHub Pages и автоматическая публикация фотографий/прайса продолжают работать независимо от админ-панели. Cloud Run — резервный прежний вариант, для нового решения не требуется.
