from django.urls import path
from .views import create_lead, csrf_init, download_attachment

urlpatterns = [
    path("csrf/", csrf_init, name="lead-csrf"),
    path("internal/files/<int:pk>/", download_attachment, name="lead-file-download"),
    path("leads/", create_lead, name="lead-create"),
]
