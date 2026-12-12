from django.http import JsonResponse
from django.urls import path

from .api import gateway


def health(request):
    return JsonResponse({"status": "ok"})


urlpatterns = [
    path("api/health/", health),
    path("api/<str:service>/", gateway),
]
