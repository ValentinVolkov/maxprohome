# Initial database schema for private customer enquiries.
from django.db import migrations, models
import django.db.models.deletion
import leads.models

class Migration(migrations.Migration):
    initial = True
    dependencies = []
    operations = [
        migrations.CreateModel(
            name="Lead",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("name", models.CharField(max_length=80, verbose_name="Имя")),
                ("phone", models.CharField(max_length=25, verbose_name="Телефон")),
                ("email", models.EmailField(blank=True, max_length=254, verbose_name="Email клиента")),
                ("service", models.CharField(blank=True, max_length=120, verbose_name="Услуга")),
                ("message", models.TextField(max_length=2000, verbose_name="Описание")),
                ("estimate", models.TextField(blank=True, max_length=6000, verbose_name="Расчёт")),
                ("status", models.CharField(
                    choices=[("new","Новая"),("in_progress","В работе"),("done","Закрыта"),("canceled","Отменена")],
                    default="new", max_length=20, verbose_name="Статус"
                )),
                ("email_sent_at", models.DateTimeField(blank=True, null=True, verbose_name="Уведомление отправлено")),
                ("email_error", models.CharField(blank=True, max_length=180, verbose_name="Ошибка уведомления")),
                ("created_at", models.DateTimeField(auto_now_add=True, verbose_name="Создана")),
                ("updated_at", models.DateTimeField(auto_now=True, verbose_name="Изменена")),
            ],
            options={"verbose_name":"Заявка","verbose_name_plural":"Заявки","ordering":["-created_at"]},
        ),
        migrations.CreateModel(
            name="LeadFile",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("file", models.FileField(storage=leads.models.PrivateFileStorage(), upload_to=leads.models.private_upload_path, verbose_name="Файл")),
                ("original_name", models.CharField(max_length=120, verbose_name="Имя файла")),
                ("mime", models.CharField(max_length=100, verbose_name="Тип файла")),
                ("size", models.PositiveIntegerField(verbose_name="Размер, байт")),
                ("lead", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="attachments", to="leads.lead")),
            ],
            options={"verbose_name":"Вложение","verbose_name_plural":"Вложения"},
        ),
    ]
