from django.urls import path
from . import views

app_name = "readers"
urlpatterns = [
    path("", views.catalog, name="catalog"),
path("booking/<int:booking_id>/cancel/", views.cancel_booking, name="cancel_booking"),
    path(
        "<int:reader_id>-<slug:reader_slug>/",
        views.profile,
        name="profile",),
    path("cabinet/", views.cabinet, name="cabinet"),
    path("logout/", views.logout_view, name="logout"),
    path("<int:reader_id>/book/", views.book, name="book"),
    path("<int:reader_id>/favorite/", views.toggle_favorite, name="toggle_favorite"),
path("<int:reader_id>/review/", views.review, name="review"),
]
