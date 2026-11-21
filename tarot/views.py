import secrets
from django.contrib.staticfiles import finders
from django.http import Http404, JsonResponse
from django.templatetags.static import static
from django.urls import reverse
from django.views.decorators.http import require_POST
from django.db import transaction
from django.shortcuts import get_object_or_404, redirect, render

from .cards import CARDS, describe_cards, image_by_name
from .interpretation import build_interpretation
from .models import (
    Reading,
    ReadingCard,
    Spread,
    SpreadPosition,
    TarotCard,
)
from .spreads import SPREADS, get_spread, get_spread_by_title

QUESTION_MAX = 150
_random = secrets.SystemRandom()


def draw_cards(count):
    """Случайные неповторяющиеся карты; каждая прямая или перевёрнутая."""
    indexes = _random.sample(range(len(CARDS)), count)

    return [
        {"index": index, "reversed": _random.random() < 0.5}
        for index in indexes
    ]


def ensure_spread(spread_def):
    """Расклад и его позиции создаются в БД при первом использовании."""
    spread = Spread.objects.filter(name=spread_def["title"]).first()

    if spread is None:
        spread = Spread.objects.create(
            name=spread_def["title"],
            description=spread_def["summary"],
            positions_count=spread_def["count"],
        )

    for number, name in enumerate(spread_def["positions"], start=1):
        SpreadPosition.objects.get_or_create(
            spread=spread,
            position_number=number,
            defaults={"name": name},
        )

    return spread


def ensure_card(card):
    obj, _ = TarotCard.objects.get_or_create(
        name=card["name"],
        defaults={
            "arcana_type": card["arcana"],
            "description": card["upright"],
        },
    )
    return obj


@transaction.atomic
def create_reading(user, spread_def, question):
    spread = ensure_spread(spread_def)
    positions = list(
        spread.positions
        .filter(position_number__lte=spread_def["count"])
        .order_by("position_number")
    )

    raw_cards = draw_cards(len(positions))
    described = describe_cards(spread_def, raw_cards)

    created = Reading.objects.create(
        user=user,
        spread=spread,
        question=question,
        interpretation=build_interpretation(question, spread_def, described),
    )

    for position, raw, info in zip(positions, raw_cards, described):
        ReadingCard.objects.create(
            reading=created,
            card=ensure_card(CARDS[raw["index"]]),
            position=position,
            is_reversed=info["reversed"],
            interpretation=info["meaning"],
        )

    return created


def reading(request):
    """Этап 1 — выбор расклада, этап 2 — ввод вопроса."""
    spread = get_spread(request.POST.get("spread") or request.GET.get("spread", ""))

    if spread is None:
        return render(
            request,
            "tarot/reading.html",
            {"stage": "choose", "spreads": list(SPREADS.values())},
        )

    question = ""
    error = ""

    if request.method == "POST":
        question = " ".join(request.POST.get("question", "").split())

        if not question:
            error = "Напишите вопрос, чтобы обратиться к картам."
        elif len(question) > QUESTION_MAX:
            error = f"Вопрос должен быть не длиннее {QUESTION_MAX} символов."
        elif not request.user.is_authenticated:
            error = "Войдите в аккаунт, чтобы обратиться к картам."
        else:
            created = create_reading(request.user, spread, question)
            return redirect("tarot:draw", reading_id=created.pk)

    return render(
        request,
        "tarot/reading.html",
        {
            "stage": "question",
            "spread": spread,
            "question": question,
            "error": error,
            "question_max": QUESTION_MAX,
        },
    )


def reading_result(request, reading_id):
    """Сохранённый результат гадания — при каждом открытии один и тот же."""
    if not request.user.is_authenticated:
        return redirect("/?auth=login")

    item = get_object_or_404(
        Reading.objects.select_related("spread"),
        pk=reading_id,
        user=request.user,
    )

    reading_cards = (
        item.reading_cards
        .select_related("card", "position")
        .order_by("position__position_number")
    )

    cards = [
        {
            "position": rc.position.name,
            "name": rc.card.name,
            "image": image_by_name(rc.card.name),
            "reversed": rc.is_reversed,
            "orientation": "Перевёрнутая" if rc.is_reversed else "Прямая",
            "meaning": rc.interpretation,
        }
        for rc in reading_cards
    ]

    if not cards:
        raise Http404

    return render(
        request,
        "tarot/reading_result.html",
        {
            "reading": item,
            "spread_title": item.spread.name,
            "cards": cards,
        },
    )
def _static_if_exists(path):
    return static(path) if finders.find(path) else ""


def serialize_cards(item):
    rows = (
        item.reading_cards
        .select_related("card", "position")
        .order_by("position__position_number")
    )

    return [
        {
            "position": row.position.name,
            "name": row.card.name,
            "image": static(image_by_name(row.card.name)),
            "reversed": row.is_reversed,
            "meaning": row.interpretation,
        }
        for row in rows
    ]


def reading_draw(request, reading_id):
    """Интерактивное гадание: колода → шар → выбор карт → переворот."""
    if not request.user.is_authenticated:
        return redirect("/?auth=login")

    item = get_object_or_404(
        Reading.objects.select_related("spread"),
        pk=reading_id,
        user=request.user,
    )

    count = item.reading_cards.count()

    if not count:
        raise Http404

    return render(
        request,
        "tarot/reading_draw.html",
        {
            "reading": item,
            "spread_title": item.spread.name,
            "draw_config": {
                "count": count,
                "total": len(CARDS),
                "backImage": _static_if_exists("img/cards/card-back.jpg"),
                "cardModel": _static_if_exists("models/card.glb"),
                "revealUrl": reverse("tarot:reveal", args=[item.pk]),
            },
        },
    )


@require_POST
def reading_reveal(request, reading_id):
    """Карты отдаются только после того, как все они выбраны в шаре."""
    if not request.user.is_authenticated:
        return JsonResponse({"ok": False}, status=401)

    item = get_object_or_404(Reading, pk=reading_id, user=request.user)

    return JsonResponse({"ok": True, "cards": serialize_cards(item)})
