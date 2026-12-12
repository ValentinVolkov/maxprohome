# МаксРемонт

Официальный сайт портфолио ремонтно-строительных работ: https://valentinvolkov.github.io/maxprohome/

## GitHub CMS — рабочая модель редактирования без сервера

**Панель:** https://valentinvolkov.github.io/maxprohome/admin.html

Прайс, услуги и тексты сайта хранятся прямо в [`assets/js/site-content.js`](assets/js/site-content.js). Админ-панель изменяет этот файл через GitHub Contents API, а [GitHub Pages](.github/workflows/pages.yml) автоматически публикует коммит на сайте.

- [Админ-панель](admin.html)
- [Данные прайса, услуг и текстов](assets/js/site-content.js)
- [Автоматическая публикация сайта](.github/workflows/pages.yml)
- [Проверка синтаксиса CMS и данных](.github/workflows/check-admin.yml)
- [Автоматическая синхронизация фотографий](.github/workflows/sync-drive.yml)
