import uuid
from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.db import models

def private_upload_path(instance, filename):
    # Avoid exposing original client filenames in the filesystem.
    return f"leads/{instance.lead_id}/{uuid.uuid4().hex}.bin"

class PrivateFileStorage(FileSystemStorage):
    def __init__(self):
        super().__init__(location=None, base_url=None)

    @property
    def base_location(self):
        # Resolve at access time, so production volumes and isolated tests remain private.
        return str(settings.PRIVATE_UPLOAD_ROOT)

class Lead(models.Model):
    class Status(models.TextChoices):
        NEW = "new", "Новая"
        IN_PROGRESS = "in_progress", "В работе"
        DONE = "done", "Закрыта"
        CANCELED = "canceled", "Отменена"

    name = models.CharField("Имя", max_length=80)
    phone = models.CharField("Телефон", max_length=25)
    email = models.EmailField("Email клиента", blank=True)
    service = models.CharField("Услуга", max_length=120, blank=True)
    message = models.TextField("Описание", max_length=2000)
    estimate = models.TextField("Расчёт", max_length=6000, blank=True)
    status = models.CharField("Статус", max_length=20, choices=Status.choices, default=Status.NEW)
    email_sent_at = models.DateTimeField("Уведомление отправлено", null=True, blank=True)
    email_error = models.CharField("Ошибка уведомления", max_length=180, blank=True)
    created_at = models.DateTimeField("Создана", auto_now_add=True)
    updated_at = models.DateTimeField("Изменена", auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Заявка"
        verbose_name_plural = "Заявки"

    def __str__(self):
        return f"Заявка №{self.pk}: {self.name}"

class LeadFile(models.Model):
    lead = models.ForeignKey(Lead, related_name="attachments", on_delete=models.CASCADE)
    file = models.FileField("Файл", upload_to=private_upload_path, storage=PrivateFileStorage())
    original_name = models.CharField("Имя файла", max_length=120)
    mime = models.CharField("Тип файла", max_length=100)
    size = models.PositiveIntegerField("Размер, байт")

    class Meta:
        verbose_name = "Вложение"
        verbose_name_plural = "Вложения"

    def __str__(self):
        return self.original_name
