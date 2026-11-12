import re
from datetime import timedelta

from django.contrib.auth import logout as auth_logout
from django.db.models import Q, Count, Avg, Min, Exists, OuterRef
from django.shortcuts import render, redirect, get_object_or_404
from django.utils import timezone
from django.utils.text import slugify

from .models import (
    TarotReader,
    Specialization,
    Language,
    ConsultationFormat,
    Schedule,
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
    """Переводит кириллицу в латиницу."""
    result = []

    for char in value.lower():
        result.append(TRANSLIT_MAP.get(char, char))

    return "".join(result)


def get_reader_slug(reader):
    """Создаёт URL-часть из имени и фамилии таролога."""
    full_name = (
        f"{reader.user.first_name} {reader.user.last_name}"
    ).strip()

    if not full_name:
        full_name = reader.user.username

    return slugify(transliterate(full_name))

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

    # Поиск
    if search:
        readers = readers.filter(
            Q(user__username__icontains=search)
            | Q(user__first_name__icontains=search)
            | Q(user__last_name__icontains=search)
            | Q(services__name__icontains=search)
            | Q(specializations__name__icontains=search)
        ).distinct()

    # Специализации
    if selected_specialties:
        readers = readers.filter(
            specializations__name__in=selected_specialties
        ).distinct()

    # Цена
    if selected_price == "0-50":
        readers = readers.filter(min_price__lte=50)
    elif selected_price == "50-100":
        readers = readers.filter(
            min_price__gt=50,
            min_price__lte=100,
        )
    elif selected_price == "100-150":
        readers = readers.filter(
            min_price__gt=100,
            min_price__lte=150,
        )
    elif selected_price == "150+":
        readers = readers.filter(min_price__gt=150)

    # Рейтинг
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

    # Опыт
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

    # Форматы консультаций
    if selected_formats:
        readers = readers.filter(
            services__formats__id__in=selected_formats
        ).distinct()

    # Языки
    if selected_languages:
        readers = readers.filter(
            languages__id__in=selected_languages
        ).distinct()

    # Доступность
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

    # Сортировка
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

    reviews = reader.reviews.all()

    context = {
        "reader": reader,
        "reviews": reviews,
    }

    return render(request, "readers/profile.html", context)

def cabinet(request):
    is_authenticated = request.user.is_authenticated

    display_name = (
        request.user.get_full_name() or request.user.username
        if is_authenticated
        else "Гость"
    )

    profile_object = None

    if is_authenticated:
        profile_object = getattr(request.user, "profile", None)

    return render(
        request,
        "readers/cabinet.html",
        {
            "profile": profile_object,
            "display_name": display_name,
            "specializations": Specialization.objects.order_by("name"),
            "languages": Language.objects.order_by("name"),
            "consultation_formats": ConsultationFormat.objects.order_by("name"),
            "services": [],
        },
    )

def logout_view(request):
    auth_logout(request)
    return redirect("readers:catalog")