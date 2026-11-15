from django.urls import path
from . import views

app_name = "accounts"
urlpatterns = [
    path("", views.acc, name="acc"),
    path("", views.acc, name="accounts"),
    path("online-call/<int:booking_id>/", views.online_call, name="online_call"),
    path("register/", views.auth_register, name="auth_register"),
    path("login/", views.auth_login, name="auth_login"),
    path("logout/", views.auth_logout, name="auth_logout"),
]