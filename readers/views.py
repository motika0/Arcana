import json
from collections import defaultdict
from datetime import datetime, timedelta
from decimal import Decimal, InvalidOperation

from django.contrib import messages
from django.contrib.auth import logout as auth_logout
from django.contrib.auth.decorators import login_required
from django.db import transaction
from django.db.models import Q, Count, Avg, Min, Exists, OuterRef
from django.http import JsonResponse
from django.shortcuts import render, redirect, get_object_or_404
from django.urls import reverse
from django.utils import timezone
from django.utils.text import slugify
from django.views.decorators.http import require_POST
from django.core.exceptions import PermissionDenied
from .presence import mark_offline

from accounts.models import Profile

from .models import (
    TarotReader,
    Specialization,
    Language,
    ConsultationFormat,
    Service,
    Schedule,
    Booking,
    Review,
    Favorite,
)


TRANSLIT_MAP = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d",
    "е": "e", "ё": "yo", "ж": "zh", "з": "z", "и": "i",
    "й": "y", "к": "k", "л": "l", "м": "m", "н": "n",
    "о": "o", "п": "p", "р": "r", "с": "s", "т": "t",
    "у": "u", "ф": "f", "х": "kh", "ц": "ts", "ч": "ch",
    "ш": "sh", "щ": "shch", "ъ": "", "ы": "y", "ь": "",
    "э": "e", "ю": "yu", "я": "ya",
}

BLOCKING_STATUSES = [
    Booking.STATUS_PENDING,
    Booking.STATUS_CONFIRMED,
    Booking.STATUS_COMPLETED,
]


def transliterate(value):
    return "".join(
        TRANSLIT_MAP.get(char, char)
        for char in value.lower()
    )


def get_reader_name(reader):
    full_name = reader.user.get_full_name().strip()
    return full_name or reader.user.username


def get_reader_slug(reader):
    reader_slug = slugify(transliterate(get_reader_name(reader)))
    return reader_slug or str(reader.user_id)


def get_name_parts(reader):
    user = reader.user
    first = user.first_name.strip()
    last = user.last_name.strip()

    if not first and not last:
        first = user.username

    return first, last


def build_rating_stars(rating):
    """
    Возвращает список из 5 значений: full / half / empty.
    Дробное значение (4.4, 3.7) даёт одну половинную звезду.
    """
    if not rating:
        return ["empty"] * 5

    value = round(float(rating), 1)
    full = int(value)
    has_half = value - full > 0

    stars = []

    for index in range(5):
        if index < full:
            stars.append("full")
        elif index == full and has_half:
            stars.append("half")
        else:
            stars.append("empty")

    return stars


def build_reviews_label(count):
    if not count:
        return "нет отзывов"

    last_two = count % 100
    last = count % 10

    if 11 <= last_two <= 19:
        word = "отзывов"
    elif last == 1:
        word = "отзыв"
    elif 2 <= last <= 4:
        word = "отзыва"
    else:
        word = "отзывов"

    return f"{count} {word}"


def get_format_icon(name):
    lowered = name.lower()

    for keyword, icon in (
        ("чат", "chat"),
        ("аудио", "audio"),
        ("видео", "video"),
    ):
        if keyword in lowered:
            return icon

    return ""


def format_consultations_count(real_count):
    """
    100 стартовых + реальные консультации, с округлением вверх:
    5 -> 110+, 50 -> 200+.
    """
    if real_count < 50:
        step = 10
    elif real_count < 500:
        step = 100
    else:
        step = 1000

    total = 100 + real_count
    rounded = -(-total // step) * step

    return f"{rounded:,}".replace(",", "\u00a0") + "+"


def price_label(price):
    return format(price.normalize(), "f")


def build_schedule_data(reader, today):
    """
    Расписание таролога начиная с первого дня предыдущего месяца.
    Для каждого времени — список записей клиентов (в том числе отменённых).
    """
    first_visible = (today.replace(day=1) - timedelta(days=1)).replace(day=1)

    schedules = reader.schedules.filter(
        is_active=True,
        date__gte=first_visible,
    ).order_by("date", "start_time")

    bookings = list(
        Booking.objects
        .filter(
            tarot_reader=reader,
            booking_date__gte=first_visible,
            status__in=[
                Booking.STATUS_PENDING,
                Booking.STATUS_CONFIRMED,
                Booking.STATUS_COMPLETED,
                Booking.STATUS_CANCELLED,
            ],
        )
        .select_related("user", "service")
    )

    bookings_by_date = defaultdict(list)

    for booking in bookings:
        bookings_by_date[booking.booking_date].append(booking)

    def booking_payload(booking):
        user = booking.user
        start = timezone.make_aware(
            datetime.combine(booking.booking_date, booking.start_time)
        )
        end = timezone.make_aware(
            datetime.combine(booking.booking_date, booking.end_time)
        )

        return {
            "id": booking.pk,
            "name": user.get_full_name().strip() or user.username,
            "service": booking.service.name,
            "price": f"{format(booking.service.price, '.2f')} BYN",
            "status": booking.status,
            "cancelled": booking.status == Booking.STATUS_CANCELLED,
            "reason": booking.cancel_reason,
            "start": start.isoformat(),
            "end": end.isoformat(),
           "room_url": reverse("accounts:online_call", args=[booking.pk]),
            "cancel_url": reverse("readers:cancel_booking", args=[booking.pk]),
        }

    data = {}
    matched_booking_ids = set()

    for schedule in schedules:
        key = schedule.date.isoformat()
        time_label = schedule.start_time.strftime("%H:%M")

        day_slots = data.setdefault(key, [])

        if any(slot["time"] == time_label for slot in day_slots):
            continue

        slot = {"time": time_label, "bookings": []}

        for booking in bookings_by_date.get(schedule.date, []):
            if (
                booking.start_time < schedule.end_time
                and booking.end_time > schedule.start_time
            ):
                slot["bookings"].append(booking_payload(booking))
                matched_booking_ids.add(booking.pk)

        day_slots.append(slot)

    # Активные записи без ячейки расписания тоже должны быть видны таролог у.
    for booking in bookings:
        if (
            booking.pk in matched_booking_ids
            or booking.status == Booking.STATUS_CANCELLED
        ):
            continue

        key = booking.booking_date.isoformat()
        time_label = booking.start_time.strftime("%H:%M")
        day_slots = data.setdefault(key, [])

        existing = next(
            (slot for slot in day_slots if slot["time"] == time_label),
            None,
        )

        if existing:
            existing["bookings"].append(booking_payload(booking))
        else:
            day_slots.append(
                {
                    "time": time_label,
                    "bookings": [booking_payload(booking)],
                }
            )

    for day_slots in data.values():
        day_slots.sort(key=lambda slot: slot["time"])

    return data


def build_free_slots(reader, today, now):
    """Свободное время таролога: {"2027-03-20": ["10:00", "15:00"]}."""
    schedules = reader.schedules.filter(
        is_active=True,
        date__gte=today,
    ).order_by("date", "start_time")

    bookings_by_date = defaultdict(list)

    for booking in Booking.objects.filter(
        tarot_reader=reader,
        booking_date__gte=today,
        status__in=BLOCKING_STATUSES,
    ):
        bookings_by_date[booking.booking_date].append(booking)

    slots = {}

    for schedule in schedules:
        if schedule.date == today and schedule.start_time <= now:
            continue

        busy = any(
            booking.start_time < schedule.end_time
            and booking.end_time > schedule.start_time
            for booking in bookings_by_date.get(schedule.date, [])
        )

        if busy:
            continue

        day = slots.setdefault(schedule.date.isoformat(), [])
        label = schedule.start_time.strftime("%H:%M")

        if label not in day:
            day.append(label)

    return slots


def get_review_booking(user, reader):
    """
    Бронь, по которой пользователь может оставить отзыв:
    сеанс уже прошёл, отзыва ещё нет, и это не собственный профиль таролога.
    """
    if not user.is_authenticated or reader.user_id == user.id:
        return None

    today = timezone.localdate()
    now = timezone.localtime().time()

    finished = (
        Q(status=Booking.STATUS_COMPLETED)
        | Q(status=Booking.STATUS_CONFIRMED, booking_date__lt=today)
        | Q(
            status=Booking.STATUS_CONFIRMED,
            booking_date=today,
            end_time__lte=now,
        )
    )

    return (
        Booking.objects
        .filter(user=user, tarot_reader=reader)
        .filter(finished)
        .filter(review__isnull=True)
        .order_by("booking_date", "start_time")
        .first()
    )


def sync_day_schedule(reader, date_value, times):
    """
    Приводит расписание дня к списку времён из формы.
    Один слот — один час. Ячейки с активными записями не отключаются.
    """
    selected = {}

    for value in times:
        try:
            start = datetime.strptime(str(value), "%H:%M").time()
        except ValueError:
            continue

        end_dt = datetime.combine(date_value, start) + timedelta(hours=1)

        if end_dt.date() != date_value:
            continue

        selected[start] = end_dt.time()

    existing = list(
        Schedule.objects.filter(
            tarot_reader=reader,
            date=date_value,
        )
    )

    existing_by_start = defaultdict(list)

    for schedule in existing:
        existing_by_start[schedule.start_time].append(schedule)

    for start, end in selected.items():
        rows = existing_by_start.get(start)

        if rows:
            for schedule in rows:
                if not schedule.is_active:
                    schedule.is_active = True
                    schedule.save(update_fields=["is_active"])
        else:
            Schedule.objects.create(
                tarot_reader=reader,
                date=date_value,
                start_time=start,
                end_time=end,
                max_bookings=1,
                is_active=True,
            )

    for schedule in existing:
        if schedule.start_time in selected or not schedule.is_active:
            continue

        has_booking = Booking.objects.filter(
            tarot_reader=reader,
            booking_date=date_value,
            status__in=[
                Booking.STATUS_PENDING,
                Booking.STATUS_CONFIRMED,
            ],
            start_time__lt=schedule.end_time,
            end_time__gt=schedule.start_time,
        ).exists()

        if not has_booking:
            schedule.is_active = False
            schedule.save(update_fields=["is_active"])


def catalog(request):
    search = request.GET.get("search", "").strip()

    selected_specialties = request.GET.getlist("specialty")
    selected_prices = request.GET.getlist("price")
    selected_ratings = request.GET.getlist("rating")
    selected_experiences = request.GET.getlist("experience")
    selected_formats = request.GET.getlist("format")
    selected_languages = request.GET.getlist("language")
    selected_availabilities = request.GET.getlist("availability")

    selected_price = selected_prices[-1] if selected_prices else ""
    selected_sort = request.GET.get("sort", "popular").strip() or "popular"

    readers = (
        TarotReader.objects
        .select_related("user")
        .prefetch_related(
            "specializations",
            "languages",
            "services__formats",
        )
        .annotate(
            review_count=Count("reviews", distinct=True),
            average_rating=Avg("reviews__rating"),
            min_price=Min("services__price"),
        )
    )

    if search:
        readers = readers.filter(
            Q(user__username__icontains=search)
            | Q(user__first_name__icontains=search)
            | Q(user__last_name__icontains=search)
            | Q(services__name__icontains=search)
            | Q(specializations__name__icontains=search)
        ).distinct()

    if selected_specialties:
        readers = readers.filter(
            specializations__name__in=selected_specialties
        ).distinct()

    if selected_price == "0-50":
        readers = readers.filter(min_price__lte=50)
    elif selected_price == "50-100":
        readers = readers.filter(min_price__gt=50, min_price__lte=100)
    elif selected_price == "100-150":
        readers = readers.filter(min_price__gt=100, min_price__lte=150)
    elif selected_price == "150+":
        readers = readers.filter(min_price__gt=150)

    rating_query = Q()

    for value in selected_ratings:
        if value == "5":
            rating_query |= Q(average_rating__gte=5)
        elif value == "4.5":
            rating_query |= Q(average_rating__gte=4.5)
        elif value == "4":
            rating_query |= Q(average_rating__gte=4)

    if selected_ratings:
        readers = readers.filter(rating_query)

    experience_query = Q()

    for value in selected_experiences:
        if value == "0-1":
            experience_query |= Q(experience_years__lte=1)
        elif value == "1-3":
            experience_query |= Q(
                experience_years__gt=1,
                experience_years__lte=3,
            )
        elif value == "3-5":
            experience_query |= Q(
                experience_years__gt=3,
                experience_years__lte=5,
            )
        elif value == "5+":
            experience_query |= Q(experience_years__gt=5)

    if selected_experiences:
        readers = readers.filter(experience_query)

    if selected_formats:
        readers = readers.filter(
            services__formats__id__in=selected_formats
        ).distinct()

    if selected_languages:
        readers = readers.filter(
            languages__id__in=selected_languages
        ).distinct()

    today = timezone.localdate()
    now = timezone.localtime().time()
    availability_query = Q()

    for value in selected_availabilities:
        schedule = Schedule.objects.filter(
            tarot_reader_id=OuterRef("pk"),
            is_active=True,
        )

        if value == "now":
            schedule = schedule.filter(
                date=today,
                start_time__lte=now,
                end_time__gt=now,
            )
        elif value == "today":
            schedule = schedule.filter(date=today)
        elif value == "week":
            schedule = schedule.filter(
                date__gte=today,
                date__lte=today + timedelta(days=7),
            )
        else:
            continue

        annotation_name = f"has_schedule_{value}"

        readers = readers.annotate(
            **{annotation_name: Exists(schedule)}
        )

        availability_query |= Q(**{annotation_name: True})

    if selected_availabilities:
        readers = readers.filter(availability_query)

    if selected_sort == "price-low":
        readers = readers.order_by(
            "min_price",
            "user__first_name",
        )
    elif selected_sort == "price-high":
        readers = readers.order_by(
            "-min_price",
            "user__first_name",
        )
    elif selected_sort == "rating":
        readers = readers.order_by(
            "-average_rating",
            "-review_count",
            "user__first_name",
        )
    elif selected_sort == "experience":
        readers = readers.order_by(
            "-experience_years",
            "user__first_name",
        )
    else:
        readers = readers.order_by(
            "-review_count",
            "-average_rating",
            "user__first_name",
        )

    readers = list(readers)

    favorite_ids = set()

    if request.user.is_authenticated:
        favorite_ids = set(
            Favorite.objects
            .filter(user=request.user)
            .values_list("tarot_reader_id", flat=True)
        )

    for reader in readers:
        reader.profile_slug = get_reader_slug(reader)
        reader.display_name = get_reader_name(reader)
        reader.stars = build_rating_stars(reader.average_rating or 0)
        reader.is_favorite = reader.id in favorite_ids
        reader.is_me = (
            request.user.is_authenticated
            and reader.user_id == request.user.id
        )    

    context = {
        "readers": readers,
        "found_count": len(readers),
        "search": search,
        "specializations": Specialization.objects.order_by("name"),
        "consultation_formats": ConsultationFormat.objects.order_by("name"),
        "languages": Language.objects.order_by("name"),
        "selected_specialties": selected_specialties,
        "selected_price": selected_price,
        "selected_ratings": selected_ratings,
        "selected_experiences": selected_experiences,
        "selected_formats": selected_formats,
        "selected_languages": selected_languages,
        "selected_availabilities": selected_availabilities,
        "selected_sort": selected_sort,
    }

    return render(request, "readers/catalog.html", context)


def profile(request, reader_id, reader_slug):
    reader = get_object_or_404(
        TarotReader.objects
        .select_related("user")
        .prefetch_related(
            "specializations",
            "languages",
            "services__formats",
        )
        .annotate(
            review_count=Count("reviews", distinct=True),
            average_rating=Avg("reviews__rating"),
            min_price=Min("services__price"),
        ),
        pk=reader_id,
    )

    correct_slug = get_reader_slug(reader)

    if reader_slug != correct_slug:
        return redirect(
            "readers:profile",
            reader_id=reader.id,
            reader_slug=correct_slug,
        )

    today = timezone.localdate()
    now = timezone.localtime().time()

    services = list(reader.services.all())

    formats = (
        ConsultationFormat.objects
        .filter(services__tarot_reader=reader)
        .distinct()
        .order_by("name")
    )
    format_items = [
        {"name": item.name, "icon": get_format_icon(item.name)}
        for item in formats
    ]

    real_consultations = Booking.objects.filter(
        tarot_reader=reader,
        status=Booking.STATUS_COMPLETED,
    ).count()

    average_rating = reader.average_rating or 0
    is_owner = (
        request.user.is_authenticated
        and reader.user_id == request.user.id
    )
    review_booking = get_review_booking(request.user, reader)

    if is_owner:
        review_note = "Вы не можете оставить отзыв самому себе."
    elif not request.user.is_authenticated:
        review_note = "Войдите в аккаунт, чтобы оставить отзыв после сеанса."
    elif review_booking is None:
        review_note = "Оставить отзыв можно после проведённого сеанса."
    else:
        review_note = ""

    first_name, last_name = get_name_parts(reader)

    is_favorite = (
        request.user.is_authenticated
        and Favorite.objects.filter(
            user=request.user, tarot_reader=reader
        ).exists()
    )

    profile_data = {
        "today": today.isoformat(),
        "book_url": reverse("readers:book", args=[reader.id]),
        "authenticated": request.user.is_authenticated,
        "is_owner": is_owner,
        "services": [
            {
                "id": service.id,
                "name": service.name,
                "price": price_label(service.price),
                "duration": service.duration_minutes,
            }
            for service in services
        ],
        "slots": build_free_slots(reader, today, now),
        "favorite_url": reverse("readers:toggle_favorite", args=[reader.id]),
        "is_favorite": is_favorite,
    }

    return render(
        request,
        "readers/profile.html",
        {
            "reader": reader,
            "display_name": get_reader_name(reader),
            "first_name_display": first_name,
            "last_name_display": last_name,
            "services": services,
            "formats": format_items,
            "reviews": reader.reviews.select_related("user").all(),
            "rating_stars": build_rating_stars(average_rating),
            "rating_display": f"{float(average_rating):.1f}" if average_rating else "—",
            "consultations_display": format_consultations_count(real_consultations),
            "is_owner": is_owner,
            "can_review": review_booking is not None,
            "review_note": review_note,
            "profile_data": profile_data,
        },
    )


@require_POST
def book(request, reader_id):
    if not request.user.is_authenticated:
        return JsonResponse(
            {"ok": False, "error": "Войдите в аккаунт, чтобы записаться."},
            status=401,
        )

    reader = get_object_or_404(
        TarotReader.objects.select_related("user"),
        pk=reader_id,
    )

    if reader.user_id == request.user.id:
        return JsonResponse(
            {"ok": False, "error": "Нельзя записаться к самому себе."},
            status=403,
        )

    try:
        service = reader.services.filter(
            pk=int(request.POST.get("service_id", ""))
        ).first()
        date_value = datetime.strptime(
            request.POST.get("date", ""), "%Y-%m-%d"
        ).date()
        start_value = datetime.strptime(
            request.POST.get("time", ""), "%H:%M"
        ).time()
    except (TypeError, ValueError):
        return JsonResponse(
            {"ok": False, "error": "Некорректные данные записи."},
            status=400,
        )

    if service is None:
        return JsonResponse(
            {"ok": False, "error": "Услуга не найдена."},
            status=400,
        )

    today = timezone.localdate()
    now = timezone.localtime().time()

    if date_value < today or (date_value == today and start_value <= now):
        return JsonResponse(
            {"ok": False, "error": "Это время уже прошло."},
            status=400,
        )

    with transaction.atomic():
        slot = (
            Schedule.objects
            .select_for_update()
            .filter(
                tarot_reader=reader,
                date=date_value,
                start_time=start_value,
                is_active=True,
            )
            .first()
        )

        if slot is None:
            return JsonResponse(
                {"ok": False, "error": "Это время недоступно."},
                status=400,
            )

        busy = Booking.objects.filter(
            tarot_reader=reader,
            booking_date=date_value,
            status__in=BLOCKING_STATUSES,
            start_time__lt=slot.end_time,
            end_time__gt=slot.start_time,
        ).exists()

        if busy:
            return JsonResponse(
                {"ok": False, "error": "Это время уже занято."},
                status=409,
            )

        Booking.objects.create(
            user=request.user,
            tarot_reader=reader,
            service=service,
            booking_date=date_value,
            start_time=slot.start_time,
            end_time=slot.end_time,
            status=Booking.STATUS_PENDING,
        )

    return JsonResponse(
        {
            "ok": True,
            "message": "Запись создана. Таролог подтвердит её в ближайшее время.",
        }
    )


@require_POST
def review(request, reader_id):
    reader = get_object_or_404(
        TarotReader.objects.select_related("user"),
        pk=reader_id,
    )

    profile_url = reverse(
        "readers:profile",
        kwargs={
            "reader_id": reader.id,
            "reader_slug": get_reader_slug(reader),
        },
    ) + "#reviews"

    if not request.user.is_authenticated:
        messages.error(request, "Войдите в аккаунт, чтобы оставить отзыв.")
        return redirect(profile_url)

    if reader.user_id == request.user.id:
        messages.error(request, "Нельзя оставить отзыв самому себе.")
        return redirect(profile_url)

    booking = get_review_booking(request.user, reader)

    if booking is None:
        messages.error(
            request,
            "Оставить отзыв можно только после проведённого сеанса.",
        )
        return redirect(profile_url)

    try:
        rating = int(request.POST.get("rating", ""))
    except (TypeError, ValueError):
        rating = 0

    if not 1 <= rating <= 5:
        messages.error(request, "Поставьте оценку от 1 до 5.")
        return redirect(profile_url)

    Review.objects.create(
        user=request.user,
        tarot_reader=reader,
        booking=booking,
        rating=rating,
        comment=request.POST.get("comment", "").strip()[:2000],
    )

    messages.success(request, "Спасибо! Ваш отзыв опубликован.")
    return redirect(profile_url)


@login_required
def cabinet(request):
    user_profile, _ = Profile.objects.get_or_create(
        user=request.user
    )

    if user_profile.role != Profile.ROLE_READER:
        messages.error(
            request,
            "У вас нет доступа к кабинету таролога.",
        )
        return redirect("accounts:acc")

    try:
        reader = request.user.tarot_reader
    except TarotReader.DoesNotExist:
        messages.error(
            request,
            "Для вашего аккаунта ещё не создан профиль таролога.",
        )
        return redirect("accounts:acc")

    if request.method == "POST":
        with transaction.atomic():
            # Описание обновляем только если оно пришло из формы,
            # иначе при каждом сохранении оно бы стиралось.
            if "description" in request.POST:
                reader.description = request.POST.get(
                    "description", ""
                ).strip()

            try:
                experience = int(
                    request.POST.get("experience_years") or 0
                )
                reader.experience_years = max(0, experience)
            except (TypeError, ValueError):
                messages.error(
                    request,
                    "Некорректно указано количество лет опыта.",
                )
                return redirect("readers:cabinet")

            if request.FILES.get("photo"):
                reader.image = request.FILES["photo"]

            reader.save()

            # Имя и фамилия / псевдоним хранятся в данных пользователя.
            display_name = request.POST.get("display_name", "").strip()

            if display_name and display_name != get_reader_name(reader):
                name_parts = display_name.split(None, 1)
                request.user.first_name = name_parts[0][:150]
                request.user.last_name = (
                    name_parts[1][:150] if len(name_parts) > 1 else ""
                )
                request.user.save(
                    update_fields=["first_name", "last_name"]
                )

            reader.specializations.set(
                Specialization.objects.filter(
                    id__in=request.POST.getlist("specializations")
                )
            )

            reader.languages.set(
                Language.objects.filter(
                    id__in=request.POST.getlist("languages")
                )
            )

            # Сохраняем услуги.
            service_ids = request.POST.getlist("service_id[]")
            names = request.POST.getlist("service_name[]")
            durations = request.POST.getlist("service_duration[]")
            prices = request.POST.getlist("service_price[]")
            descriptions = request.POST.getlist("service_description[]")

            submitted_service_ids = set()

            for index, (name, duration, price) in enumerate(
                zip(names, durations, prices)
            ):
                name = name.strip()

                if not name:
                    continue

                try:
                    duration_value = int(duration)
                    price_value = Decimal(
                        price.replace(",", ".").strip()
                    )
                except (TypeError, ValueError, InvalidOperation):
                    continue

                if (
                    not price_value.is_finite()
                    or duration_value < 1
                    or price_value < 0
                ):
                    continue

                description = (
                    descriptions[index].strip()
                    if index < len(descriptions)
                    else ""
                )

                service_id = (
                    service_ids[index]
                    if index < len(service_ids)
                    else ""
                )

                if service_id:
                    service = reader.services.filter(
                        pk=service_id
                    ).first()

                    if service is None:
                        continue

                    service.name = name
                    service.description = description
                    service.duration_minutes = duration_value
                    service.price = price_value
                    service.save(
                        update_fields=[
                            "name",
                            "description",
                            "duration_minutes",
                            "price",
                        ]
                    )

                    submitted_service_ids.add(service.pk)
                else:
                    service = Service.objects.create(
                        tarot_reader=reader,
                        name=name,
                        description=description,
                        duration_minutes=duration_value,
                        price=price_value,
                    )

                    submitted_service_ids.add(service.pk)

            # Удаляем услуги, не отправленные формой,
            # только если они не используются в бронированиях.
            if names or service_ids:
                for service in reader.services.exclude(
                    pk__in=submitted_service_ids
                ):
                    if not Booking.objects.filter(
                        service=service
                    ).exists():
                        service.delete()

            # Форматы консультаций принадлежат услугам.
            selected_format_ids = request.POST.getlist(
                "consultation_formats"
            )

            selected_formats = ConsultationFormat.objects.filter(
                pk__in=selected_format_ids
            )

            for service in reader.services.filter(
                pk__in=submitted_service_ids
            ):
                service.formats.set(selected_formats)

            # Сохраняем расписание: JS присылает все изменённые дни сразу.
            # Прошедшие дни не редактируются.
            raw_schedule = request.POST.get("schedule_json", "")

            if raw_schedule:
                try:
                    payload = json.loads(raw_schedule)
                except ValueError:
                    payload = None

                if isinstance(payload, dict):
                    today = timezone.localdate()

                    for date_string, times in list(payload.items())[:400]:
                        try:
                            date_value = datetime.strptime(
                                date_string,
                                "%Y-%m-%d",
                            ).date()
                        except ValueError:
                            continue

                        if date_value < today or not isinstance(times, list):
                            continue

                        sync_day_schedule(reader, date_value, times)

        messages.success(
            request,
            "Изменения профиля сохранены.",
        )

        return redirect("readers:cabinet")

    services = reader.services.prefetch_related(
        "formats"
    ).all()

    selected_format_ids = set()

    for service in services:
        selected_format_ids.update(
            service.formats.values_list("id", flat=True)
        )

    reader = (
        TarotReader.objects
        .select_related("user")
        .annotate(
            review_count=Count("reviews", distinct=True),
            average_rating=Avg("reviews__rating"),
        )
        .get(pk=reader.pk)
    )

    today = timezone.localdate()
    average_rating = reader.average_rating or 0

    context = {
        "profile": reader,
        "reader": reader,
        "display_name": get_reader_name(reader),
        "specializations": Specialization.objects.order_by("name"),
        "languages": Language.objects.order_by("name"),
        "consultation_formats": ConsultationFormat.objects.order_by("name"),
        "selected_format_ids": selected_format_ids,
        "services": services,
        "rating_stars": build_rating_stars(average_rating),
        "rating_display": f"{float(average_rating):.1f}",
        "reviews_label": build_reviews_label(reader.review_count),
        "schedule_config": {
            "today": today.isoformat(),
            "now": timezone.localtime().isoformat(),
            "schedule": build_schedule_data(reader, today),
        },
        "today": today,
    }

    return render(
        request,
        "readers/cabinet.html",
        context,
    )


@login_required
def logout_view(request):
    mark_offline(request.user)
    auth_logout(request)
    return redirect("readers:catalog")
@require_POST
def cancel_booking(request, booking_id):
    """Таролог отменяет запись с указанием причины (не позднее чем за 1 час)."""
    if not request.user.is_authenticated:
        return JsonResponse(
            {"ok": False, "error": "Войдите в аккаунт."},
            status=401,
        )

    booking = get_object_or_404(
        Booking.objects.select_related("tarot_reader__user"),
        pk=booking_id,
    )

    if booking.tarot_reader.user_id != request.user.id:
        return JsonResponse(
            {"ok": False, "error": "Нет доступа к этой записи."},
            status=403,
        )

    if booking.status not in (
        Booking.STATUS_PENDING,
        Booking.STATUS_CONFIRMED,
    ):
        return JsonResponse(
            {"ok": False, "error": "Эта запись уже неактивна."},
            status=400,
        )

    start = timezone.make_aware(
        datetime.combine(booking.booking_date, booking.start_time)
    )

    if start - timezone.now() < timedelta(hours=1):
        return JsonResponse(
            {
                "ok": False,
                "error": "Отменить запись можно не позднее чем за 1 час до начала.",
            },
            status=400,
        )

    reason = request.POST.get("reason", "").strip()[:1000]

    if not reason:
        return JsonResponse(
            {"ok": False, "error": "Укажите причину отмены."},
            status=400,
        )

    booking.status = Booking.STATUS_CANCELLED
    booking.cancel_reason = reason
    booking.cancelled_by = request.user
    booking.save(update_fields=["status", "cancel_reason", "cancelled_by"])

    return JsonResponse({"ok": True})

@require_POST
def toggle_favorite(request, reader_id):
    """
    Добавляет таролога в избранное или убирает.
    POST state=on / state=off — задаёт состояние явно, без параметра — переключает.
    """
    if not request.user.is_authenticated:
        return JsonResponse(
            {"ok": False, "error": "Войдите в аккаунт."},
            status=401,
        )

    reader = get_object_or_404(TarotReader, pk=reader_id)

    if reader.user_id == request.user.id:
        return JsonResponse(
            {"ok": False, "error": "Нельзя добавить в избранное самого себя."},
            status=403,
        )

    favorite = Favorite.objects.filter(
        user=request.user, tarot_reader=reader
    ).first()
    state = request.POST.get("state", "")

    if state == "on":
        want = True
    elif state == "off":
        want = False
    else:
        want = favorite is None

    if want and favorite is None:
        Favorite.objects.create(user=request.user, tarot_reader=reader)
    elif not want and favorite is not None:
        favorite.delete()

    return JsonResponse(
        {
            "ok": True,
            "favorited": want,
            "count": Favorite.objects.filter(user=request.user).count(),
        }
    )
