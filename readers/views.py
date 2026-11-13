import json
from collections import defaultdict
from datetime import datetime, timedelta
from decimal import Decimal, InvalidOperation

from django.contrib import messages
from django.contrib.auth import logout as auth_logout
from django.contrib.auth.decorators import login_required
from django.db import transaction
from django.db.models import Q, Count, Avg, Min, Exists, OuterRef
from django.shortcuts import render, redirect, get_object_or_404
from django.utils import timezone
from django.utils.text import slugify

from accounts.models import Profile

from .models import (
    TarotReader,
    Specialization,
    Language,
    ConsultationFormat,
    Service,
    Schedule,
    Booking,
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


def build_schedule_data(reader, today):
    """
    Расписание таролога начиная с первого дня предыдущего месяца.
    Для каждого времени — список записей клиентов (если они есть).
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
            ],
        )
        .select_related("user", "service")
    )

    profiles = {
        profile.user_id: profile
        for profile in Profile.objects.filter(
            user_id__in={booking.user_id for booking in bookings}
        )
    }

    bookings_by_date = defaultdict(list)

    for booking in bookings:
        bookings_by_date[booking.booking_date].append(booking)

    def booking_payload(booking):
        user = booking.user
        profile = profiles.get(booking.user_id)

        phone = (
            getattr(profile, "phone", "")
            or getattr(user, "phone", "")
            or ""
        )

        return {
            "name": user.get_full_name().strip() or user.username,
            "service": booking.service.name,
            "price": f"{format(booking.service.price, '.2f')} BYN",
            "phone": str(phone),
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

    # Записи, для которых нет активной ячейки расписания,
    # тоже должны быть видны таролог у.
    for booking in bookings:
        if booking.pk in matched_booking_ids:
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

    for reader in readers:
        reader.profile_slug = get_reader_slug(reader)
        reader.display_name = get_reader_name(reader)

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

    return render(
        request,
        "readers/profile.html",
        {
            "reader": reader,
            "reviews": reader.reviews.select_related("user").all(),
            "display_name": get_reader_name(reader),
        },
    )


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
    auth_logout(request)
    return redirect("readers:catalog")