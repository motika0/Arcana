from django.urls import path
from . import views

app_name = "accounts"
urlpatterns = [
    path("", views.acc, name="accounts"),
    path("online-call/", views.online_call, name="online_call"),
]


