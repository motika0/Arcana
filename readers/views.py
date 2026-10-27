from django.shortcuts import render, redirect
from django.contrib.auth import logout as auth_logout
from django.db.models import (
    Q,
    Count,
    Avg,
    Min,
    Exists,
    OuterRef,
)
from django.utils import timezone
from .models import (
    TarotReader,
    Specialization,
    Language,
    ConsultationFormat,
    Schedule,
)

from datetime import timedelta

# Create your views here.
DEMO_READERS = [
    {
        "id": i,
        "name": "Елена Соколова",
        "image": "img/readers/bakc_cat.png",
        "specialties": ["Самопознание", "Будущее", "Отношения"],
        "experience": 12,
        "rating": 4.9,
        "reviews": 207,
        "price": 100,
        "available": False,
        "years_label": "12 лет опыта",
    }
    for i in range(1, 7)
]

from datetime import timedelta

from django.shortcuts import render, redirect
from django.contrib.auth import logout as auth_logout
from django.db.models import Q, Count, Avg, Min, Exists, OuterRef
from django.utils import timezone

from .models import (
    TarotReader,
    Specialization,
    Language,
    ConsultationFormat,
    Schedule,
)


def catalog(request):
    # Получаем все выбранные фильтры.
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

    # Базовый список тарологов с расчётом рейтинга, отзывов и минимальной цены.
    readers = (
        TarotReader.objects
        .select_related("user")
        .prefetch_related("specializations", "languages", "services__formats")
        .annotate(
            review_count=Count("reviews", distinct=True),
            average_rating=Avg("reviews__rating"),
            min_price=Min("services__price"),
        )
    )

    # Поиск по имени, фамилии, логину, услуге и специализации.
    if search:
        readers = readers.filter(
            Q(user__username__icontains=search)
            | Q(user__first_name__icontains=search)
            | Q(user__last_name__icontains=search)
            | Q(services__name__icontains=search)
            | Q(specializations__name__icontains=search)
        ).distinct()

    # Специализация: выбранные значения — названия из твоего HTML.
    if selected_specialties:
        readers = readers.filter(
            specializations__name__in=selected_specialties
        ).distinct()

    # Цена: диапазон применяется к минимальной цене услуги.
    if selected_price == "0-50":
        readers = readers.filter(min_price__lte=50)
    elif selected_price == "50-100":
        readers = readers.filter(min_price__gt=50, min_price__lte=100)
    elif selected_price == "100-150":
        readers = readers.filter(min_price__gt=100, min_price__lte=150)
    elif selected_price == "150+":
        readers = readers.filter(min_price__gt=150)

    # Рейтинг: несколько выбранных значений работают как ИЛИ.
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

    # Опыт: несколько диапазонов тоже объединяются через ИЛИ.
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

    # Формат консультации: формат должен быть у одной из услуг таролога.
    if selected_formats:
        readers = readers.filter(
            services__formats__id__in=selected_formats
        ).distinct()

    # Язык: фильтруем по языкам, связанным с тарологом.
    if selected_languages:
        readers = readers.filter(
            languages__id__in=selected_languages
        ).distinct()

    # Доступность по расписанию.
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

    # Сортировка.
    if selected_sort == "price-low":
        readers = readers.order_by("min_price", "user__first_name")
    elif selected_sort == "price-high":
        readers = readers.order_by("-min_price", "user__first_name")
    elif selected_sort == "rating":
        readers = readers.order_by(
            "-average_rating", "-review_count", "user__first_name"
        )
    elif selected_sort == "experience":
        readers = readers.order_by(
            "-experience_years", "user__first_name"
        )
    else:
        readers = readers.order_by(
            "-review_count", "-average_rating", "user__first_name"
        )

    context = {
        "readers": readers,
        "found_count": readers.count(),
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

def profile(request):
    return render(request, "readers/profile.html", {"reviews": []})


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