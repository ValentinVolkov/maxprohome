from django.contrib import admin, messages
from .models import Lead, LeadFile
from .services import send_notification

class LeadFileInline(admin.TabularInline):
    model = LeadFile
    extra = 0
    fields = ("original_name", "mime", "size")
    readonly_fields = ("original_name", "mime", "size")
    can_delete = False
    max_num = 0

@admin.action(description="Повторно отправить уведомление о выбранных заявках")
def resend_mail(modeladmin, request, queryset):
    ok = 0
    for lead in queryset:
        ok += int(send_notification(lead))
    modeladmin.message_user(
        request, f"Отправлено: {ok} из {queryset.count()}",
        level=messages.SUCCESS if ok == queryset.count() else messages.WARNING,
    )

@admin.register(Lead)
class LeadAdmin(admin.ModelAdmin):
    list_display = ("id", "created_at", "name", "phone", "service", "status", "email_sent_at")
    list_filter = ("status", "created_at", "email_sent_at")
    search_fields = ("name", "phone", "email", "message")
    readonly_fields = ("name", "phone", "email", "service", "message",
                       "estimate", "created_at", "email_sent_at", "email_error")
    fields = ("status", "name", "phone", "email", "service", "message",
              "estimate", "created_at", "email_sent_at", "email_error")
    inlines = [LeadFileInline]
    actions = [resend_mail]

    def has_add_permission(self, request):
        return False

@admin.register(LeadFile)
class LeadFileAdmin(admin.ModelAdmin):
    list_display = ("id", "lead", "original_name", "size", "mime")
    readonly_fields = ("lead", "file", "original_name", "size", "mime")
    def has_add_permission(self, request):
        return False
