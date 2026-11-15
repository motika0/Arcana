from datetime import datetime

from django.db.models import Q
from django.urls import NoReverseMatch, reverse
from django.utils import timezone

from .models import Booking

CLIENT_JOIN_MINUTES = 5
READER_JOIN_MINUTES = 30
SOON_MINUTES = 5


def _aware(date_value, time_value):
    return timezone.make_aware(datetime.combine(date_value, time_value))


def _safe_reverse(name, *args):
    try:
        return reverse(name, args=args)
    except NoReverseMatch:
        return ""


def next_session(request):
    """
    Ближайший сеанс для шапки сайта — и у клиента, и у таролога.
    Даёт в шаблон next_session_text (вторая строка кнопки)
    и next_session_url (ссылка).
    """
    user = getattr(request, "user", None)

    if user is None or not user.is_authenticated:
        return {}

    now = timezone.localtime()

    bookings = (
        Booking.objects
        .filter(
            Q(user=user) | Q(tarot_reader__user=user),
            booking_date__gte=now.date(),
            status__in=[Booking.STATUS_PENDING, Booking.STATUS_CONFIRMED],
        )
        .select_related("tarot_reader__user")
        .order_by("booking_date", "start_time")[:20]
    )

    upcoming = None

    for booking in bookings:
        if _aware(booking.booking_date, booking.end_time) > now:
            upcoming = booking
            break

    if upcoming is None:
        cancelled = (
            Booking.objects
            .filter(
                user=user,
                status=Booking.STATUS_CANCELLED,
                booking_date__gte=now.date(),
                cancelled_by__isnull=False,
            )
            .exclude(cancelled_by=user)
            .exists()
        )

        if cancelled:
            return {
                "next_session_text": "Отменён тарологом",
                "next_session_url": _safe_reverse("accounts:acc"),
            }

        return {}

    start = _aware(upcoming.booking_date, upcoming.start_time)
    minutes = (start - now).total_seconds() / 60
    is_reader = upcoming.tarot_reader.user_id == user.id

    if minutes <= 0:
        text = "Идёт сейчас"
    elif minutes <= SOON_MINUTES:
        text = "Вот-вот начнётся"
    else:
        text = f"{start:%d.%m} в {start:%H:%M}"

    join_minutes = READER_JOIN_MINUTES if is_reader else CLIENT_JOIN_MINUTES

    if minutes <= join_minutes:
        url = _safe_reverse("accounts:online_call", upcoming.pk)
    elif is_reader:
        url = _safe_reverse("readers:cabinet")
    else:
        url = _safe_reverse("accounts:acc")

    return {
        "next_session_text": text,
        "next_session_url": url,
    }