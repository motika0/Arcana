from django.shortcuts import render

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
    readers = DEMO_READERS
    search = request.GET.get("search", "").strip()
    specialty = request.GET.get("specialty", "")
    price_range = request.GET.get("price", "")
    rating = request.GET.get("rating", "")
    experience = request.GET.get("experience", "")
    formats = request.GET.getlist("format")
    languages = request.GET.getlist("language")
    availability = request.GET.get("availability", "")
    sort = request.GET.get("sort", "popular")

    if search:
        readers = [r for r in readers if search.casefold() in r["name"].casefold()]
    if specialty:
        readers = [r for r in readers if specialty in r["specialties"]]
    if price_range == "0-50":
        readers = [r for r in readers if r["price"] <= 50]
    elif price_range == "50-100":
        readers = [r for r in readers if 50 < r["price"] <= 100]
    elif price_range == "100-150":
        readers = [r for r in readers if 100 < r["price"] <= 150]
    elif price_range == "150+":
        readers = [r for r in readers if r["price"] > 150]
    if rating == "5":
        readers = [r for r in readers if r["rating"] >= 5]
    elif rating == "4.5":
        readers = [r for r in readers if r["rating"] >= 4.5]
    elif rating == "4":
        readers = [r for r in readers if r["rating"] >= 4]
    if experience == "0-1":
        readers = [r for r in readers if r["experience"] <= 1]
    elif experience == "1-3":
        readers = [r for r in readers if 1 < r["experience"] <= 3]
    elif experience == "3-5":
        readers = [r for r in readers if 3 < r["experience"] <= 5]
    elif experience == "5+":
        readers = [r for r in readers if r["experience"] > 5]
    if availability in ("now", "today", "week"):
        readers = [r for r in readers if r["available"]]
    if sort == "price-low":
        readers = sorted(readers, key=lambda r: r["price"])
    elif sort == "price-high":
        readers = sorted(readers, key=lambda r: r["price"], reverse=True)
    elif sort == "rating":
        readers = sorted(readers, key=lambda r: r["rating"], reverse=True)

    return render(request, "readers/catalog.html", {
        "readers": readers,
        "found_count": len(readers),
        "search": search,
        "selected_specialty": specialty,
        "selected_price": price_range,
        "selected_rating": rating,
        "selected_experience": experience,
        "selected_formats": formats,
        "selected_languages": languages,
        "selected_availability": availability,
        "selected_sort": sort,
    })
