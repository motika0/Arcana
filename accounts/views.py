import re
from datetime import datetime, timedelta
from tarot.models import Reading
from django.contrib import messages
from django.contrib.auth import (
    get_user_model,
    authenticate,
    login,
    logout,
    update_session_auth_hash,
)
from django.contrib.auth.decorators import login_required
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import PermissionDenied, ValidationError
from django.core.validators import validate_email
from django.db import transaction
from django.db.models import Avg
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils import timezone
from django.utils.http import url_has_allowed_host_and_scheme
from django.views.decorators.http import require_POST
from readers.presence import mark_offline
from urllib.parse import urlencode

from readers.models import Booking, Favorite, Review
from readers.views import (
    build_rating_stars,
    get_format_icon,
    get_reader_name,
    get_reader_slug,
)

from .models import Profile

MAX_PHOTO_SIZE = 5 * 1024 * 1024


def _aware(date_value, time_value):
    return timezone.make_aware(datetime.combine(date_value, time_value))


def build_booking_item(booking, user, now):
    """Данные одной записи для личного кабинета клиента."""
    start = _aware(booking.booking_date, booking.start_time)
    end = _aware(booking.booking_date, booking.end_time)
    cancelled = booking.status == Booking.STATUS_CANCELLED

    if not cancelled and end <= now:
        return None

    reader = booking.tarot_reader
    reader_url = reverse(
        "readers:profile",
        kwargs={
            "reader_id": reader.id,
            "reader_slug": get_reader_slug(reader),
        },
    ) + "#services"

    join_url = ""
    reason = ""

    if cancelled:
        by_reader = (
            booking.cancelled_by_id
            and booking.cancelled_by_id != user.id
        )
        label = "Отменена тарологом" if by_reader else "Отменена"
        kind = "cancelled"
        reason = booking.cancel_reason
    else:
        minutes = (start - now).total_seconds() / 60

        if start <= now <= end:
            label, kind = "Идёт сейчас", "live"
            join_url = reverse("accounts:online_call", args=[booking.pk])
        elif minutes <= 5:
            label, kind = "Вот-вот начнётся", "live"
            join_url = reverse("accounts:online_call", args=[booking.pk])
        elif start.date() == now.date():
            label, kind = "Сегодня", "soon"
        elif start.date() == (now + timedelta(days=1)).date():
            label, kind = "Завтра", "soon"
        else:
            label, kind = "Запланирована", "planned"

    formats = list(booking.service.formats.all())
    format_name = formats[0].name if formats else "Видеозвонок"
    format_icon = get_format_icon(format_name) or "video"

    return {
        "booking": booking,
        "reader_name": get_reader_name(reader),
        "reader_url": reader_url,
        "format_name": format_name,
        "format_icon": format_icon,
        "label": label,
        "kind": kind,
        "join_url": join_url,
        "reason": reason,
    }


def acc(request):
    if not request.user.is_authenticated:
        return redirect("/?auth=login")

    user = request.user
    user_profile, _ = Profile.objects.get_or_create(user=user)

    if user_profile.role == Profile.ROLE_READER:
        return redirect("readers:cabinet")

    now = timezone.localtime()
    today = now.date()
    readings = Reading.objects.filter(user=user).select_related("spread")

    # Избранные тарологи
    favorites = (
        Favorite.objects
        .filter(user=user)
        .select_related("tarot_reader__user")
        .annotate(average_rating=Avg("tarot_reader__reviews__rating"))
        .order_by("-created_at")
    )

    favorite_readers = []

    for favorite in favorites:
        reader = favorite.tarot_reader
        average = favorite.average_rating or 0

        favorite_readers.append(
            {
                "reader_id": reader.id,
                "name": get_reader_name(reader),
                "url": reverse(
                    "readers:profile",
                    kwargs={
                        "reader_id": reader.id,
                        "reader_slug": get_reader_slug(reader),
                    },
                ),
                "photo": reader.photo_url,
                "rating": f"{float(average):.1f}" if average else "—",
                "stars": build_rating_stars(average),
                "toggle_url": reverse(
                    "readers:toggle_favorite", args=[reader.id]
                ),
            }
        )

    # Предстоящие записи (и отменённые на будущие даты)
    bookings = (
        Booking.objects
        .filter(
            user=user,
            booking_date__gte=today,
            status__in=[
                Booking.STATUS_PENDING,
                Booking.STATUS_CONFIRMED,
                Booking.STATUS_CANCELLED,
            ],
        )
        .select_related("tarot_reader__user", "service")
        .prefetch_related("service__formats")
        .order_by("booking_date", "start_time")
    )

    upcoming_bookings = []

    for booking in bookings:
        item = build_booking_item(booking, user, now)

        if item:
            upcoming_bookings.append(item)

    upcoming_count = sum(
        1 for item in upcoming_bookings if item["kind"] != "cancelled"
    )

    photo = getattr(user_profile, "photo", None)

    return render(
        request,
        "accounts/user-cabinet.html",
        {
            "phone_value": getattr(user_profile, "phone", "") or user.username,
            "photo_url": photo.url if photo else "",
            "favorite_readers": favorite_readers,
            "favorites_count": len(favorite_readers),
            "upcoming_bookings": upcoming_bookings,
            "upcoming_bookings_count": upcoming_count,
            "reviews_count": Review.objects.filter(user=user).count(),
            "readings_count": readings.count(),
            "recent_readings": list(readings[:30]),
        },
    )


@login_required
def online_call(request, booking_id):
    """
    Онлайн-звонок по конкретной записи.
    Таролог заходит за 30 минут до начала, клиент — за 5.
    """
    booking = get_object_or_404(
        Booking.objects.select_related(
            "user",
            "tarot_reader__user",
            "service",
        ),
        pk=booking_id,
    )

    is_reader = booking.tarot_reader.user_id == request.user.id
    is_client = booking.user_id == request.user.id

    if not (is_reader or is_client):
        raise PermissionDenied

    leave_url = reverse("accounts:acc")

    if is_reader:
        leave_url = reverse("readers:cabinet")

    fallback = redirect(leave_url)

    if booking.status not in (
        Booking.STATUS_PENDING,
        Booking.STATUS_CONFIRMED,
    ):
        messages.error(request, "Эта запись неактивна.")
        return fallback

    start = _aware(booking.booking_date, booking.start_time)
    end = _aware(booking.booking_date, booking.end_time)
    opens_at = start - timedelta(minutes=30 if is_reader else 5)
    now = timezone.now()

    if now > end:
        messages.error(request, "Сеанс уже завершился.")
        return fallback

    if now < opens_at:
        messages.error(
            request,
            "Страница сеанса откроется "
            f"{timezone.localtime(opens_at):%d.%m в %H:%M}.",
        )
        return fallback

    partner = booking.user if is_reader else booking.tarot_reader.user

    return render(
        request,
        "consultations/online-call.html",
        {
            "booking": booking,
            "is_reader": is_reader,
            "partner_name": (
                partner.get_full_name().strip() or partner.username
            ),
            "service_name": booking.service.name,
            "session_start": start.isoformat(),
            "leave_url": leave_url,
        },
    )


def csrf_failure(request, reason=""):
    """
    Если токен формы устарел (например, вернулись кнопкой «Назад»
    после входа/выхода), возвращаем на главную с окном входа.
    """
    return redirect("/?auth=login&auth_error=csrf")


def normalize_phone(value):
    digits = re.sub(r"\D", "", value or "")

    if digits.startswith("80") and len(digits) == 11:
        digits = "375" + digits[2:]
    elif digits.startswith("0") and len(digits) == 10:
        digits = "375" + digits[1:]

    if len(digits) != 12 or not digits.startswith("375"):
        return None

    return "+" + digits





def auth_redirect(form_type, error=None, next_url=""):
    params = {"auth": form_type}

    if error:
        params["auth_error"] = error

    if next_url:
        params["next"] = next_url

    return redirect("/?" + urlencode(params))



def json_error(message, status=400):
    return JsonResponse({"ok": False, "error": message}, status=status)


# ---------------------------------------------------------------
# Действия в личном кабинете клиента
# ---------------------------------------------------------------

@require_POST
def profile_update(request):
    if not request.user.is_authenticated:
        return json_error("Войдите в аккаунт.", 401)

    user = request.user
    user_profile, _ = Profile.objects.get_or_create(user=user)

    first_name = request.POST.get("first_name", "").strip()[:150]
    email = request.POST.get("email", "").strip()
    phone = normalize_phone(request.POST.get("phone", ""))
    photo = request.FILES.get("photo")

    if not first_name:
        return json_error("Укажите имя.")

    if not phone:
        return json_error("Введите телефон в формате +375XXXXXXXXX.")

    if email:
        try:
            validate_email(email)
        except ValidationError:
            return json_error("Введите корректный email.")

    User = get_user_model()

    if (
        User.objects
        .filter(username=phone)
        .exclude(pk=user.pk)
        .exists()
    ):
        return json_error("Этот номер телефона уже используется.")

    if photo:
        if not (photo.content_type or "").startswith("image/"):
            return json_error("Выберите файл изображения.")

        if photo.size > MAX_PHOTO_SIZE:
            return json_error("Фото должно быть не больше 5 МБ.")

        if not hasattr(user_profile, "photo"):
            return json_error(
                "Загрузка фото не настроена: добавьте поле photo в Profile."
            )

    with transaction.atomic():
        user.first_name = first_name
        user.email = email
        user.username = phone
        user.save(update_fields=["first_name", "email", "username"])

        profile_fields = []

        if hasattr(user_profile, "phone"):
            user_profile.phone = phone
            profile_fields.append("phone")

        if photo:
            user_profile.photo = photo
            profile_fields.append("photo")

        if profile_fields:
            user_profile.save(update_fields=profile_fields)

    return JsonResponse({"ok": True})


@require_POST
def password_change(request):
    if not request.user.is_authenticated:
        return json_error("Войдите в аккаунт.", 401)

    user = request.user
    old_password = request.POST.get("old_password", "")
    new_password = request.POST.get("new_password", "")

    if not user.check_password(old_password):
        return json_error("Прошлый пароль введён неверно.")

    if old_password == new_password:
        return json_error("Новый пароль совпадает со старым.")

    try:
        validate_password(new_password, user)
    except ValidationError as error:
        return json_error(error.messages[0])

    user.set_password(new_password)
    user.save(update_fields=["password"])
    update_session_auth_hash(request, user)

    return JsonResponse({"ok": True, "message": "Пароль изменён."})


@require_POST
def account_delete(request):
    if not request.user.is_authenticated:
        return json_error("Войдите в аккаунт.", 401)

    user = request.user
    password = request.POST.get("password", "")
    confirm = request.POST.get("password_confirm", "")

    if password != confirm:
        return json_error("Пароли не совпадают.")

    if not user.check_password(password):
        return json_error("Неверный пароль.")

    logout(request)
    user.delete()

    return JsonResponse({"ok": True, "redirect": "/"})


@require_POST
def auth_register(request):
    phone = normalize_phone(request.POST.get("phone", ""))
    first_name = request.POST.get("first_name", "").strip()
    password = request.POST.get("password", "")
    password_confirm = request.POST.get("password_confirm", "")
    terms = request.POST.get("terms")

    next_url = request.POST.get("next", "").strip()

    if next_url and not url_has_allowed_host_and_scheme(
        next_url,
        allowed_hosts={request.get_host()},
        require_https=request.is_secure(),
    ):
        next_url = ""

    if not first_name:
        return auth_redirect("register", "name", next_url)

    if not phone:
        return auth_redirect("register", "phone", next_url)

    if not terms:
        return auth_redirect("register", "terms", next_url)

    if password != password_confirm:
        return auth_redirect("register", "password_mismatch", next_url)

    User = get_user_model()

    if User.objects.filter(username=phone).exists():
        return auth_redirect("register", "phone_exists", next_url)

    try:
        validate_password(password)
    except ValidationError:
        return auth_redirect("register", "weak_password", next_url)

    try:
        with transaction.atomic():
            user = User.objects.create_user(
                username=phone,
                first_name=first_name,
                password=password,
            )

            Profile.objects.create(
                user=user,
                role=Profile.ROLE_USER,
            )

    except Exception:
        return auth_redirect(
            "register",
            "registration_failed",
            next_url,
        )

    login(request, user)

    if next_url:
        return redirect(next_url)

    return redirect("/")


@require_POST
def auth_login(request):
    phone = normalize_phone(request.POST.get("phone", ""))
    password = request.POST.get("password", "")

    next_url = request.POST.get("next", "").strip()

    if next_url and not url_has_allowed_host_and_scheme(
        next_url,
        allowed_hosts={request.get_host()},
        require_https=request.is_secure(),
    ):
        next_url = ""

    if not phone or not password:
        return auth_redirect("login", "invalid", next_url)

    user = authenticate(
        request,
        username=phone,
        password=password,
    )

    if user is None:
        return auth_redirect("login", "invalid", next_url)

    user_profile, _ = Profile.objects.get_or_create(user=user)

    if user_profile.role == Profile.ROLE_READER:
        try:
            user.tarot_reader
        except AttributeError:
            return auth_redirect(
                "login",
                "reader_profile_missing",
                next_url,
            )

    login(request, user)

    # Если пользователь пришёл с защищённой страницы,
    # возвращаем его туда независимо от роли.
    if next_url:
        return redirect(next_url)

    # Обычный вход таролога — в кабинет таролога.
    if user_profile.role == Profile.ROLE_READER:
        return redirect("readers:cabinet")

    # Обычный пользователь после входа — на главную.
    return redirect("/")


@require_POST
def auth_logout(request):
    mark_offline(request.user)
    logout(request)
    return redirect("/")