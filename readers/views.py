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


def catalog(request):
    search = request.GET.get("search", "").strip()
    specialty = request.GET.get("specialty", "").strip()
    price_range = request.GET.get("price", "").strip()
    rating = request.GET.get("rating", "").strip()
    experience = request.GET.get("experience", "").strip()
    formats = request.GET.getlist("format")
    languages = request.GET.getlist("language")
    availability = request.GET.get("availability", "").strip()
    sort = request.GET.get("sort", "popular").strip()

    today = timezone.localdate()
    now = timezone.localtime().time()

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

    if specialty:
        readers = readers.filter(
            specializations__name=specialty
        ).distinct()

    if price_range == "0-50":
        readers = readers.filter(min_price__lte=50)
    elif price_range == "50-100":
        readers = readers.filter(
            min_price__gt=50,
            min_price__lte=100,
        )
    elif price_range == "100-150":
        readers = readers.filter(
            min_price__gt=100,
            min_price__lte=150,
        )
    elif price_range == "150+":
        readers = readers.filter(min_price__gt=150)

    if rating == "5":
        readers = readers.filter(average_rating__gte=5)
    elif rating == "4.5":
        readers = readers.filter(average_rating__gte=4.5)
    elif rating == "4":
        readers = readers.filter(average_rating__gte=4)

    if experience == "0-1":
        readers = readers.filter(experience_years__lte=1)
    elif experience == "1-3":
        readers = readers.filter(
            experience_years__gt=1,
            experience_years__lte=3,
        )
    elif experience == "3-5":
        readers = readers.filter(
            experience_years__gt=3,
            experience_years__lte=5,
        )
    elif experience == "5+":
        readers = readers.filter(experience_years__gt=5)

    if formats:
        readers = readers.filter(
            services__formats__id__in=formats
        ).distinct()

    if languages:
        readers = readers.filter(
            languages__id__in=languages
        ).distinct()


    if availability in ("now", "today", "week"):
        schedule_query = Schedule.objects.filter(
            tarot_reader_id=OuterRef("pk"),
            is_active=True,
        )

        if availability == "now":
            schedule_query = schedule_query.filter(
                date=today,
                start_time__lte=now,
                end_time__gt=now,
            )
        elif availability == "today":
            schedule_query = schedule_query.filter(date=today)
        elif availability == "week":
            week_end = today + timezone.timedelta(days=7)
            schedule_query = schedule_query.filter(
                date__gte=today,
                date__lte=week_end,
            )

        readers = readers.annotate(
            has_matching_schedule=Exists(schedule_query)
        ).filter(has_matching_schedule=True)

    if sort == "price-low":
        readers = readers.order_by("min_price", "user__first_name")
    elif sort == "price-high":
        readers = readers.order_by("-min_price", "user__first_name")
    elif sort == "rating":
        readers = readers.order_by(
            "-average_rating",
            "-review_count",
            "user__first_name",
        )
    elif sort == "experience":
        readers = readers.order_by("-experience_years", "user__first_name")
    else:
        # Популярность: сначала количество отзывов, затем рейтинг.
        readers = readers.order_by(
            "-review_count",
            "-average_rating",
            "user__first_name",
        )

    specializations = Specialization.objects.order_by("name")
    available_languages = Language.objects.order_by("name")
    consultation_formats = ConsultationFormat.objects.order_by("name")

    return render(
        request,
        "readers/catalog.html",
        {
            "readers": readers,
            "found_count": readers.count(),
            "search": search,
            "selected_specialty": specialty,
            "selected_price": price_range,
            "selected_rating": rating,
            "selected_experience": experience,
            "selected_formats": formats,
            "selected_languages": languages,
            "selected_availability": availability,
            "selected_sort": sort,
            "specializations": specializations,
            "languages": available_languages,
            "consultation_formats": consultation_formats,
        },
    )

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