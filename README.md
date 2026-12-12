# МаксРемонт

Официальный сайт портфолио ремонтно-строительных работ: https://valentinvolkov.github.io/maxprohome/

## Заявки и вложения через Cloudflare

Форма `#contact` работает через отдельный Cloudflare Worker `maxremont-leads` с Email Service и Turnstile. Публичный сайт не содержит адреса получателя, отправителя или секретных ключей.

- [Worker и проверка файлов](cloudflare-leads/src/index.js)
- [Настройка Cloudflare Email Service](cloudflare-leads/README.md)
- [Автоматическое развёртывание](.github/workflows/deploy-cloudflare-leads.yml)

**Важно:** для фактической отправки нужно указать три приватные настройки `LEAD_RECIPIENT`, `LEAD_SENDER`, `TURNSTILE_SECRET` в Cloudflare, подтвердить адрес получателя, настроить отправляющий домен и внести публичный Turnstile Site Key в `assets/js/lead-config.js`. Пока это не сделано, форма не отправляет личные данные.
