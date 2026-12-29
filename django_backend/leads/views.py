import logging
import re
import requests
from django.conf import settings
from django.core.cache import cache
from django.core.exceptions import ValidationError
from django.db import transaction
from django.http import JsonResponse, FileResponse, Http404
from django.shortcuts import render, get_object_or_404
from django.contrib.admin.views.decorators import staff_member_required
from django.views.decorators.csrf import ensure_csrf_cookie, csrf_protect
from django.views.decorators.http import require_GET, require_POST
from .models import Lead, LeadFile
from .services import validate_files, send_notification

log = logging.getLogger(__name__)
PHONE_RE = re.compile(r"^[+\d\s()\-]{7,25}$")

@require_GET
@ensure_csrf_cookie
def csrf_init(request):
    return JsonResponse({"csrf": "ok"})

def verify_turnstile(token, ip):
    if not settings.TURNSTILE_SECRET or not token or len(token) > 2048:
        return False
    try:
        response = requests.post(
            "https://challenges.cloudflare.com/turnstile/v0/siteverify",
            data={
                "secret": settings.TURNSTILE_SECRET,
                "response": token,
                "remoteip": ip,
            },
            timeout=8,
        )
        response.raise_for_status()
        payload = response.json()
        return (payload.get("success") is True
                and payload.get("hostname") in settings.TURNSTILE_ALLOWED_HOSTNAMES)
    except (requests.RequestException, ValueError):
        log.warning("Turnstile verification failed")
        return False

@require_POST
@csrf_protect
def create_lead(request):
    # Same-origin, CSRF protected; no API bypass or guest admin access.
    if not settings.TURNSTILE_SECRET:
        return JsonResponse({"ok": False, "error": "Приём заявок пока не настроен."}, status=503)

    name = request.POST.get("name", "").strip()[:80]
    phone = request.POST.get("phone", "").strip()[:25]
    email = request.POST.get("email", "").strip()[:150]
    service = request.POST.get("service", "").strip()[:120]
    message = request.POST.get("message", "").strip()[:2000]
    estimate = request.POST.get("estimate", "").strip()[:6000]
    if request.POST.get("honey"):
        return JsonResponse({"ok": False, "error": "Заявка не прошла проверку."}, status=400)
    if not name or not PHONE_RE.fullmatch(phone) or not message:
        return JsonResponse({"ok": False, "error": "Заполните имя, телефон и описание."}, status=400)
    if email:
        from django.core.validators import validate_email
        try:
            validate_email(email)
        except ValidationError:
            return JsonResponse({"ok": False, "error": "Неверный email клиента."}, status=400)

    uploads = request.FILES.getlist("files")
    try:
        validate_files(uploads)
    except ValidationError as err:
        return JsonResponse({"ok": False, "error": err.messages[0]}, status=400)

    # Remote IP is only read from the reverse proxy's authenticated header,
    # never from client-supplied X-Forwarded-For.
    ip = request.META.get("REMOTE_ADDR", "")
    token = request.POST.get("cf-turnstile-response", "")
    if not verify_turnstile(token, ip):
        return JsonResponse({"ok": False, "error": "Проверка безопасности не пройдена."}, status=403)

    # Simple per-instance throttling; use shared Redis cache for multiple workers.
    key = "lead_rate_" + __import__("hashlib").sha256((ip + "|" + phone).encode()).hexdigest()[:32]
    if not cache.add(key, "1", timeout=15):
        return JsonResponse({"ok": False, "error": "Слишком часто. Повторите позже."}, status=429)

    with transaction.atomic():
        lead = Lead.objects.create(
            name=name, phone=phone, email=email, service=service,
            message=message, estimate=estimate,
        )
        for upload in uploads:
            from pathlib import Path
            extension = Path(upload.name).suffix.lower()
            from .services import SIGNATURES
            item = LeadFile(
                lead=lead, original_name=Path(upload.name).name[:120],
                size=upload.size, mime=SIGNATURES[extension][1],
            )
            item.file.save(item.original_name, upload, save=False)
            item.save()

    notified = send_notification(lead)
    # A saved lead is not lost on mail failure; do not pretend email was delivered.
    return JsonResponse({
        "ok": True, "id": lead.id,
        "message": ("Заявка принята, уведомление отправлено."
                    if notified else
                    "Заявка сохранена. Доставка письма пока не подтверждена."),
        "email_sent": notified,
    }, status=201 if notified else 202)


@require_GET
@ensure_csrf_cookie
def request_page(request):
    return render(request, "leads/request.html", {
        "turnstile_site_key": settings.TURNSTILE_SITE_KEY,
    })

@staff_member_required(login_url="/admin/login/")
@require_GET
def download_attachment(request, pk):
    item = get_object_or_404(LeadFile, pk=pk)
    try:
        item.file.open("rb")
    except FileNotFoundError:
        raise Http404("Файл недоступен")
    result = FileResponse(item.file, as_attachment=True, filename=item.original_name)
    result["Cache-Control"] = "private, no-store"
    return result
