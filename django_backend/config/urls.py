from django.contrib import admin
from django.urls import include, path
from django.http import JsonResponse
from django.views.decorators.http import require_GET

@require_GET
def health(_request):
    return JsonResponse({"service": "maxremont-django", "status": "ok"})

urlpatterns = [
    path("api/health/", health, name="health"),
    path("api/", include("leads.urls")),
    path("admin/", admin.site.urls),
]
