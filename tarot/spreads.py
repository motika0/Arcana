SPREADS = {
    "one": {
        "key": "one",
        "title": "Одна карта",
        "summary": "Суть момента и прямой совет карт",
        "count": 1,
        "positions": ["Суть момента"],
        "image": "img/cards/one_card.png",
    },
    "three": {
        "key": "three",
        "title": "Три карты",
        "summary": "Прошлое, настоящее и вероятное будущее",
        "count": 3,
        "positions": ["Прошлое", "Настоящее", "Вероятное будущее"],
        "image": "img/cards/three_card.png",
    },
    "four": {
        "key": "four",
        "title": "Четыре карты",
        "summary": "Полная картина, влияние и перспектива",
        "count": 4,
        "positions": ["Ситуация", "Влияние", "Препятствие", "Перспектива"],
        "image": "img/cards/four_card.png",
    },
}


def get_spread(key):
    return SPREADS.get(key)


def get_spread_by_title(title):
    for spread in SPREADS.values():
        if spread["title"] == title:
            return spread
    return None