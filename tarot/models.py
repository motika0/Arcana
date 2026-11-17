from types import SimpleNamespace

from django.conf import settings
from django.db import models
from django.templatetags.static import static
from django.urls import reverse

from .cards import FALLBACK_IMAGE, image_by_name


class TarotCard(models.Model):
    name = models.CharField(max_length=150, unique=True)
    arcana_type = models.CharField(max_length=30, blank=True)
    description = models.TextField(blank=True)
    image = models.ImageField(
        upload_to="tarot_cards/",
        blank=True,
        null=True,
    )

    class Meta:
        db_table = "tarot_cards"
        ordering = ["name"]
        verbose_name = "Карта Таро"
        verbose_name_plural = "Карты Таро"

    def __str__(self):
        return self.name


class Spread(models.Model):
    name = models.CharField(max_length=150)
    description = models.TextField(blank=True)
    positions_count = models.PositiveSmallIntegerField(default=1)
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = "spreads"
        ordering = ["name"]
        verbose_name = "Расклад"
        verbose_name_plural = "Расклады"

    def __str__(self):
        return self.name


class SpreadPosition(models.Model):
    spread = models.ForeignKey(
        Spread,
        on_delete=models.CASCADE,
        related_name="positions",
    )
    position_number = models.PositiveSmallIntegerField()
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True)

    class Meta:
        db_table = "spread_positions"
        ordering = ["spread", "position_number"]
        constraints = [
            models.UniqueConstraint(
                fields=["spread", "position_number"],
                name="unique_spread_position_number",
            ),
        ]
        verbose_name = "Позиция расклада"
        verbose_name_plural = "Позиции расклада"

    def __str__(self):
        return f"{self.spread}: {self.position_number}. {self.name}"


class Reading(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="tarot_readings",
    )
    spread = models.ForeignKey(
        Spread,
        on_delete=models.PROTECT,
        related_name="readings",
    )
    question = models.TextField(blank=True)
    interpretation = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "readings"
        ordering = ["-created_at"]
        verbose_name = "Гадание"
        verbose_name_plural = "История гаданий"

    def __str__(self):
        return f"Гадание #{self.pk} — {self.user}"

    # Свойства нужны блоку «Ваши гадания» в личном кабинете

    @property
    def title(self):
        text = self.question.strip()
        return text if len(text) <= 40 else text[:39].rstrip() + "…"

    @property
    def image(self):
        """Обложка в списке: первая карта гадания."""
        first = (
            self.reading_cards
            .select_related("card")
            .order_by("position__position_number")
            .first()
        )

        path = image_by_name(first.card.name) if first else FALLBACK_IMAGE
        return SimpleNamespace(url=static(path))

    def get_absolute_url(self):
        return reverse("tarot:result", args=[self.pk])


class ReadingCard(models.Model):
    reading = models.ForeignKey(
        Reading,
        on_delete=models.CASCADE,
        related_name="reading_cards",
    )
    card = models.ForeignKey(
        TarotCard,
        on_delete=models.PROTECT,
        related_name="reading_cards",
    )
    position = models.ForeignKey(
        SpreadPosition,
        on_delete=models.PROTECT,
        related_name="reading_cards",
    )
    is_reversed = models.BooleanField(default=False)
    interpretation = models.TextField(blank=True)

    class Meta:
        db_table = "reading_cards"
        constraints = [
            models.UniqueConstraint(
                fields=["reading", "position"],
                name="unique_position_per_reading",
            ),
        ]
        verbose_name = "Карта в гадании"
        verbose_name_plural = "Карты в гаданиях"

    def __str__(self):
        return f"{self.card} — гадание #{self.reading_id}"