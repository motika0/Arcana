import re

from django.contrib import messages
from django.contrib.auth import (
    get_user_model,
    authenticate,
    login,
    logout,
)
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import transaction
from django.shortcuts import redirect, render
from django.utils.http import url_has_allowed_host_and_scheme
from django.views.decorators.http import require_POST

from .models import Profile


def acc(request):
    if request.user.is_authenticated:
        user_profile, _ = Profile.objects.get_or_create(
            user=request.user
        )

        if user_profile.role == Profile.ROLE_READER:
            return redirect("readers:cabinet")

    return render(request, "accounts/user-cabinet.html")


def online_call(request):
    return render(request, "consultations/online-call.html")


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