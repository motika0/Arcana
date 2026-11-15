import re
from datetime import datetime, timedelta
from django.urls import reverse
from django.contrib import messages
from django.contrib.auth import (
    get_user_model,
    authenticate,
    login,
    logout,
)
from django.contrib.auth.decorators import login_required
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone
from django.utils.http import url_has_allowed_host_and_scheme
from django.views.decorators.http import require_POST

from readers.models import Booking

from .models import Profile


def acc(request):
    if request.user.is_authenticated:
        user_profile, _ = Profile.objects.get_or_create(
            user=request.user
        )

        if user_profile.role == Profile.ROLE_READER:
            return redirect("readers:cabinet")

    return render(request, "accounts/user-cabinet.html")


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

    start = timezone.make_aware(
        datetime.combine(booking.booking_date, booking.start_time)
    )
    end = timezone.make_aware(
        datetime.combine(booking.booking_date, booking.end_time)
    )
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


def auth_redirect(form_type, error=None):
    url = f"/?auth={form_type}"

    if error:
        url += f"&auth_error={error}"

    return redirect(url)


@require_POST
def auth_register(request):
    phone = normalize_phone(request.POST.get("phone", ""))
    first_name = request.POST.get("first_name", "").strip()
    password = request.POST.get("password", "")
    password_confirm = request.POST.get("password_confirm", "")
    terms = request.POST.get("terms")

    if not first_name:
        return auth_redirect("register", "name")

    if not phone:
        return auth_redirect("register", "phone")

    if not terms:
        return auth_redirect("register", "terms")

    if password != password_confirm:
        return auth_redirect("register", "password_mismatch")

    User = get_user_model()

    if User.objects.filter(username=phone).exists():
        return auth_redirect("register", "phone_exists")

    try:
        validate_password(password)
    except ValidationError:
        return auth_redirect("register", "weak_password")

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
        return auth_redirect("register", "registration_failed")

    login(request, user)

    return redirect("/")


@require_POST
def auth_login(request):
    phone = normalize_phone(request.POST.get("phone", ""))
    password = request.POST.get("password", "")

    if not phone or not password:
        return auth_redirect("login", "invalid")

    user = authenticate(
        request,
        username=phone,
        password=password,
    )

    if user is None:
        return auth_redirect("login", "invalid")

    user_profile, _ = Profile.objects.get_or_create(
        user=user
    )

    if user_profile.role == Profile.ROLE_READER:
        # RelatedObjectDoesNotExist наследуется от AttributeError
        try:
            user.tarot_reader
        except AttributeError:
            return auth_redirect(
                "login",
                "reader_profile_missing",
            )

    login(request, user)

    if user_profile.role == Profile.ROLE_READER:
        return redirect("readers:cabinet")

    next_url = request.POST.get("next") or request.GET.get("next", "")

    if next_url and url_has_allowed_host_and_scheme(
        next_url,
        allowed_hosts={request.get_host()},
        require_https=request.is_secure(),
    ):
        return redirect(next_url)

    return redirect("accounts:acc")


@require_POST
def auth_logout(request):
    logout(request)
    return redirect("/")