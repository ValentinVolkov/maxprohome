import logging
import mimetypes
import re
from django.conf import settings
from django.core.mail import EmailMessage
from django.utils import timezone

log = logging.getLogger(__name__)
MAX_FILE_SIZE_TOTAL = 10 * 1024 * 1024
MAX_FILES = 3
SIGNATURES = {
    ".jpg": (b"\xff\xd8\xff", "image/jpeg"),
    ".jpeg": (b"\xff\xd8\xff", "image/jpeg"),
    ".png": (b"\x89PNG\r\n\x1a\n", "image/png"),
    ".pdf": (b"%PDF-", "application/pdf"),
    ".webp": (b"RIFF", "image/webp"),
    ".doc": (b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1", "application/msword"),
    ".xls": (b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1", "application/vnd.ms-excel"),
    ".docx": (b"PK\x03\x04", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    ".xlsx": (b"PK\x03\x04", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
}
def validate_files(files):
    from django.core.exceptions import ValidationError
    from pathlib import Path
    if len(files) > MAX_FILES:
        raise ValidationError("Можно прикрепить не более трёх файлов.")
    total = sum(f.size for f in files)
    if total > MAX_FILE_SIZE_TOTAL:
        raise ValidationError("Общий размер файлов превышает 10 МБ.")
    for f in files:
        extension = Path(f.name).suffix.lower()
        rule = SIGNATURES.get(extension)
        if not rule or f.size == 0:
            raise ValidationError("Недопустимый формат или пустой файл.")
        header = f.read(12)
        f.seek(0)
        if not header.startswith(rule[0]) or (
            extension == ".webp" and header[8:12] != b"WEBP"
        ):
            raise ValidationError("Содержимое файла не соответствует расширению.")
    return files

def send_notification(lead):
    """Return bool. Persist lead even if SMTP is temporarily unavailable."""
    if not settings.LEAD_RECIPIENT or not settings.DEFAULT_FROM_EMAIL or not settings.EMAIL_HOST:
        lead.email_error = "SMTP не настроен"
        lead.save(update_fields=["email_error", "updated_at"])
        return False

    text = "\n".join([
        f"Новая заявка №{lead.pk} с otdelki.net",
        f"Имя: {lead.name}",
        f"Телефон: {lead.phone}",
        f"Email клиента: {lead.email or 'не указан'}",
        f"Вид работ: {lead.service}",
        "", "Описание:", lead.message,
        "", "Смета:", lead.estimate or "не выбрана",
        "", f"Вложений: {lead.attachments.count()}",
    ])
    email = EmailMessage(
        subject=f"Отделки нет — заявка №{lead.pk}",
        body=text,
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=[settings.LEAD_RECIPIENT],
        reply_to=[lead.email] if lead.email else None,
    )
    try:
        for attachment in lead.attachments.all():
            attachment.file.open("rb")
            try:
                email.attach(attachment.original_name, attachment.file.read(), attachment.mime)
            finally:
                attachment.file.close()
        email.send(fail_silently=False)
    except Exception:
        log.exception("Failed to send lead notification for lead id=%s", lead.pk)
        lead.email_error = "Ошибка доставки SMTP — повторите из админ-панели"
        lead.save(update_fields=["email_error", "updated_at"])
        return False
    lead.email_sent_at = timezone.now()
    lead.email_error = ""
    lead.save(update_fields=["email_sent_at", "email_error", "updated_at"])
    return True
