from django.urls import path

from . import views

app_name = "tarot"

urlpatterns = [
    path("", views.reading, name="reading"),
    path("result/<int:reading_id>/", views.reading_result, name="result"),
    path("draw/<int:reading_id>/", views.reading_draw, name="draw"),
    path("draw/<int:reading_id>/reveal/", views.reading_reveal, name="reveal"),
]