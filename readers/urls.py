from django.urls import path
from . import views

app_name = "readers"
urlpatterns = [
    path("", views.catalog, name="catalog"),
    path("profile/", views.profile, name="profile"),
    path("cabinet/", views.cabinet, name="cabinet"),
    path("logout/", views.logout_view, name="logout"),
]
