
from django.db import models
from django.conf import settings
from .presence import is_online


class TarotReader(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="tarot_reader",
    )

    description = models.TextField(
        blank=True,
        verbose_name="О себе",
    )

    phone = models.CharField(max_length=30, blank=True)
    experience_years = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    image = models.ImageField(
        upload_to="readers/",
        blank=True,
        null=True,
    )

    specializations = models.ManyToManyField(
        "Specialization",
        through="TarotReaderSpecialization",
        related_name="readers",
        blank=True,
    )

    languages = models.ManyToManyField(
        "Language",
        through="TarotReaderLanguage",
        related_name="readers",
        blank=True,
    )

    class Meta:
        db_table = "tarot_readers"
        verbose_name = "Таролог"
        verbose_name_plural = "Тарологи"

    def __str__(self):
        full_name = self.user.get_full_name().strip()
        return full_name or self.user.username

    last_seen = models.DateTimeField(null=True, blank=True)

    @property
    def is_online(self):
        return is_online(self.last_seen)

    @property
    def photo_url(self):
        """URL фото, только если файл реально лежит на диске."""
        if self.image:
            try:
                if self.image.storage.exists(self.image.name):
                    return self.image.url
            except Exception:
                pass

        return ""


class Specialization(models.Model):
    name = models.CharField(max_length=100, unique=True)
    description = models.TextField(blank=True)

    class Meta:
        db_table = "specializations"
        ordering = ["name"]
        verbose_name = "Специализация"
        verbose_name_plural = "Специализации"

    def __str__(self):
        return self.name


class TarotReaderSpecialization(models.Model):
    tarot_reader = models.ForeignKey(
        TarotReader,
        on_delete=models.CASCADE,
    )
    specialization = models.ForeignKey(
        Specialization,
        on_delete=models.CASCADE,
    )

    class Meta:
        db_table = "tarot_reader_specializations"
        constraints = [
            models.UniqueConstraint(
                fields=["tarot_reader", "specialization"],
                name="unique_reader_specialization",
            ),
        ]


class Language(models.Model):
    name = models.CharField(max_length=100, unique=True)

    class Meta:
        db_table = "languages"
        ordering = ["name"]
        verbose_name = "Язык"
        verbose_name_plural = "Языки"

    def __str__(self):
        return self.name


class TarotReaderLanguage(models.Model):
    tarot_reader = models.ForeignKey(
        TarotReader,
        on_delete=models.CASCADE,
    )
    language = models.ForeignKey(
        Language,
        on_delete=models.CASCADE,
    )

    class Meta:
        db_table = "tarot_reader_languages"
        constraints = [
            models.UniqueConstraint(
                fields=["tarot_reader", "language"],
                name="unique_reader_language",
            ),
        ]


class ConsultationFormat(models.Model):
    name = models.CharField(max_length=100, unique=True)

    class Meta:
        db_table = "consultation_formats"
        verbose_name = "Формат консультации"
        verbose_name_plural = "Форматы консультаций"

    def __str__(self):
        return self.name


class Service(models.Model):
    tarot_reader = models.ForeignKey(
        TarotReader,
        on_delete=models.CASCADE,
        related_name="services",
    )
    name = models.CharField(max_length=150)
    description = models.TextField(
        blank=True,
        verbose_name="Описание услуги",
    )
    duration_minutes = models.PositiveSmallIntegerField()
    price = models.DecimalField(max_digits=10, decimal_places=2)
    created_at = models.DateTimeField(auto_now_add=True)

    formats = models.ManyToManyField(
        ConsultationFormat,
        through="ServiceFormat",
        related_name="services",
        blank=True,
    )

    class Meta:
        db_table = "services"
        ordering = ["price"]
        verbose_name = "Услуга"
        verbose_name_plural = "Услуги"

    def __str__(self):
        return f"{self.name} — {self.price}"


class ServiceFormat(models.Model):
    service = models.ForeignKey(
        Service,
        on_delete=models.CASCADE,
    )
    format = models.ForeignKey(
        ConsultationFormat,
        on_delete=models.CASCADE,
    )

    class Meta:
        db_table = "service_formats"
        constraints = [
            models.UniqueConstraint(
                fields=["service", "format"],
                name="unique_service_format",
            ),
        ]


class Schedule(models.Model):
    tarot_reader = models.ForeignKey(
        TarotReader,
        on_delete=models.CASCADE,
        related_name="schedules",
    )
    date = models.DateField()
    start_time = models.TimeField()
    end_time = models.TimeField()
    max_bookings = models.PositiveSmallIntegerField(default=1)
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = "schedules"
        ordering = ["date", "start_time"]
        verbose_name = "Расписание"
        verbose_name_plural = "Расписание"

    def __str__(self):
        return f"{self.tarot_reader} — {self.date}"


class ScheduleException(models.Model):
    tarot_reader = models.ForeignKey(
        TarotReader,
        on_delete=models.CASCADE,
        related_name="schedule_exceptions",
    )
    exception_date = models.DateField()
    start_time = models.TimeField(blank=True, null=True)
    end_time = models.TimeField(blank=True, null=True)
    is_available = models.BooleanField(default=False)
    reason = models.CharField(max_length=255, blank=True)

    class Meta:
        db_table = "schedule_exceptions"
        ordering = ["exception_date"]
        verbose_name = "Исключение расписания"
        verbose_name_plural = "Исключения расписания"

    def __str__(self):
        return f"{self.tarot_reader} — {self.exception_date}"


class Booking(models.Model):
    STATUS_PENDING = "pending"
    STATUS_CONFIRMED = "confirmed"
    STATUS_COMPLETED = "completed"
    STATUS_CANCELLED = "cancelled"

    STATUS_CHOICES = [
        (STATUS_PENDING, "Ожидает подтверждения"),
        (STATUS_CONFIRMED, "Подтверждена"),
        (STATUS_COMPLETED, "Завершена"),
        (STATUS_CANCELLED, "Отменена"),
    ]

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="bookings",
    )
    tarot_reader = models.ForeignKey(
        TarotReader,
        on_delete=models.CASCADE,
        related_name="bookings",
    )
    service = models.ForeignKey(
        Service,
        on_delete=models.PROTECT,
        related_name="bookings",
    )
    booking_date = models.DateField()
    start_time = models.TimeField()
    end_time = models.TimeField()
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default=STATUS_PENDING,
    )
    cancel_reason = models.TextField(
        blank=True,
        verbose_name="Причина отмены",
    )
    cancelled_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="cancelled_bookings",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "bookings"
        ordering = ["-booking_date", "start_time"]
        verbose_name = "Бронирование"
        verbose_name_plural = "Бронирования"

    def __str__(self):
        return f"Запись #{self.pk} — {self.booking_date}"


class Chat(models.Model):
    booking = models.OneToOneField(
        Booking,
        on_delete=models.CASCADE,
        related_name="chat",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "chats"
        verbose_name = "Чат"
        verbose_name_plural = "Чаты"

    def __str__(self):
        return f"Чат по записи #{self.booking_id}"


class Message(models.Model):
    chat = models.ForeignKey(
        Chat,
        on_delete=models.CASCADE,
        related_name="messages",
    )
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="tarot_messages",
    )
    content = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "messages"
        ordering = ["created_at"]
        verbose_name = "Сообщение"
        verbose_name_plural = "Сообщения"

    def __str__(self):
        return f"Сообщение #{self.pk}"


class Review(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="tarot_reviews",
    )
    tarot_reader = models.ForeignKey(
        TarotReader,
        on_delete=models.CASCADE,
        related_name="reviews",
    )
    booking = models.OneToOneField(
        Booking,
        on_delete=models.CASCADE,
        related_name="review",
    )
    rating = models.PositiveSmallIntegerField()
    comment = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "reviews"
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(rating__gte=1, rating__lte=5),
                name="review_rating_between_1_and_5",
            ),
        ]
        verbose_name = "Отзыв"
        verbose_name_plural = "Отзывы"

    def __str__(self):
        return f"Отзыв {self.rating}/5 — {self.tarot_reader}"


class Favorite(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="favorites",
    )
    tarot_reader = models.ForeignKey(
        TarotReader,
        on_delete=models.CASCADE,
        related_name="favorited_by",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "favorites"
        constraints = [
            models.UniqueConstraint(
                fields=["user", "tarot_reader"],
                name="unique_user_favorite_reader",
            ),
        ]
        verbose_name = "Избранное"
        verbose_name_plural = "Избранное"

    def __str__(self):
        return f"{self.user} → {self.tarot_reader}"
