# МаксРемонт — Cloudflare Email Service (без Google и FormSubmit)

**Сайт:** https://valentinvolkov.github.io/maxprohome/  
**Проверка Worker:** https://maxremont-leads.studia182.workers.dev/health  
**Cloudflare:** https://dash.cloudflare.com/61f1ac0846bbfa6c5b45f7ff9e9161e6/home

Этот Worker принимает форму обратной связи через `POST /api/lead`, проверяет Turnstile на сервере и отправляет письмо вместе с файлами через нативную привязку Cloudflare Email Service `EMAIL`. Не требуется Google Cloud Billing, Google Apps Script, сторонний почтовый API или публичное хранение адреса получателя.

**Текущая конфигурация сайта блокирует отправку до настройки Turnstile**. Это намеренная мера: не показывать «отправлено», когда доставка не может работать.

## Один раз настроить Cloudflare

1. Откройте **Cloudflare → Email → Email Service / Email Routing → Destination addresses** и добавьте нужный адрес получателя. **Подтвердите его по ссылке из письма**. Cloudflare позволяет бесплатно отправлять письма на подтверждённые адреса даже на Workers Free. Этот адрес не должен быть в репозитории.
2. Для адреса отправителя понадобится **домен, настроенный в Cloudflare Email Service** (например, любой Ваш домен, управляемый в этой учётной записи). Включите Email Sending / соответствующий домен или использование отправки из домена Email Routing согласно условиям аккаунта. Подготовьте адрес вида `notifications@your-domain.example`. Он тоже хранится только в Cloudflare. Не подставляйте вымышленный домен.
3. Откройте **Workers & Pages → maxremont-leads → Settings → Variables and Secrets** и задайте **Secret**:
    - `LEAD_RECIPIENT` — полный подтверждённый адрес получателя;
    - `LEAD_SENDER` — отправитель на разрешённом домене;
    - `TURNSTILE_SECRET` — приватный Secret Key виджета Turnstile.
4. В **Turnstile → Add widget** создайте виджет для hostname `valentinvolkov.github.io`. Публичный **Site Key** скопируйте в файл `assets/js/lead-config.js`, параметр `turnstileSiteKey`. **Secret Key** в GitHub, HTML и чат не отправляйте.
5. Cloudflare Workers binding `EMAIL` уже описан в `wrangler.jsonc`. При условии включённого Cloudflare Email Service он появляется на Worker после успешного `wrangler deploy`. Если привязка требует подтверждения или включения сервиса — настройте её в Cloudflare, затем перезапустите GitHub Action.
6. В GitHub откройте Actions → **Deploy Cloudflare Leads**; успешное развёртывание использует существующие `CLOUDFLARE_API_TOKEN` (GitHub Actions Secret) и `CLOUDFLARE_ACCOUNT_ID` (GitHub Actions Variable). Если они отсутствуют, нужны разрешения Cloudflare Workers Scripts Edit и Account Read в токене.
7. Откройте `/health`: ответ `{"status":"ok","configured":true}` означает только наличие привязки и трёх параметров, **не подтверждает фактическую доставку почты**. Проверьте тестовую заявку из сайта с файлом PDF/JPG и наличие письма во входящих.

**Данные сайта не содержат email.** `LEAD_RECIPIENT` и `LEAD_SENDER` доступны только в настройках Cloudflare Worker. Site Key и URL Worker являются публичными по конструкции. Старое размещение адреса в истории коммитов GitHub не устраняется новой схемой; при необходимости нужен отдельный пересмотр истории и кэшей.

## Ограничения

До трёх файлов, общий размер 10 МиБ, разрешены JPG/PNG/WebP/PDF/DOC/DOCX/XLS/XLSX. Форматы дополнительно проверяются по сигнатурам. Cloudflare Email Service для **подтверждённых destination addresses** допускает письма до 25 МиБ с учётом MIME-кодирования, поэтому 10 МиБ вложений укладываются с запасом. Без подтверждения адреса действуют более строгие ограничения и может потребоваться настройка отправляющего домена.

Капча Turnstile проверяется сервером через Siteverify: происхождение сайта проверяется как `valentinvolkov.github.io`. Сервису нельзя доверять по одной браузерной проверке. Токен одноразовый, что предотвращает повторный приём одного и того же запроса без новой проверки. Worker не хранит имена, телефоны или содержимое файлов на GitHub/Drive; они передаются в Cloudflare Email Service и далее по электронной почте.

При блокировке Turnstile расширением браузера форма не отправляется. Дополнительные меры защиты от спама (WAF/rate limits) могут потребоваться при повышенном трафике.

Серверный код: [src/index.js](src/index.js). Тесты: [test/lead.test.js](test/lead.test.js). Развёртывание: [../.github/workflows/deploy-cloudflare-leads.yml](../.github/workflows/deploy-cloudflare-leads.yml).
