from django.urls import path

from . import views

app_name = "tarot"

urlpatterns = [
    path("", views.reading, name="reading"),
    path("result/<int:reading_id>/", views.reading_result, name="result"),
]