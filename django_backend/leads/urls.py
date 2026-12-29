from django.urls import path
from .views import create_lead, csrf_init

urlpatterns = [
    path("csrf/", csrf_init, name="lead-csrf"),
    path("leads/", create_lead, name="lead-create"),
]
