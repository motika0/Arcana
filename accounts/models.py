from django.db import models
from django.conf import settings

class Profile(models.Model):
    ROLE_USER = "user"
    ROLE_READER = "reader"

    ROLE_CHOICES = [
        (ROLE_USER, "Пользователь"),
        (ROLE_READER, "Таролог"),
    ]

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="profile",
    )
    avatar = models.ImageField(
        upload_to="avatars/",
        blank=True,
        null=True,
    )
    role = models.CharField(
        max_length=20,
        choices=ROLE_CHOICES,
        default=ROLE_USER,
    )
    
    photo = models.ImageField(
        upload_to="users/",
        blank=True,
        null=True,
    )

    class Meta:
        db_table = "profiles"
        verbose_name = "Профиль"
        verbose_name_plural = "Профили"

    def __str__(self):
        return f"Профиль: {self.user}"

