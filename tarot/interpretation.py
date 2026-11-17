def build_interpretation(question, spread, cards):
    """
    Временное толкование из значений карт.
    Сюда позже подключается ИИ: функция получает вопрос, расклад и вытянутые
    карты и возвращает текст (абзацы разделяются пустой строкой).
    """
    parts = [
        f"Вы спросили: «{question}». "
        f"Расклад «{spread['title']}» отвечает так."
    ]

    for card in cards:
        state = "в перевёрнутом положении" if card["reversed"] else "в прямом положении"
        parts.append(
            f"{card['position']} — {card['name']} ({state}): "
            f"{card['meaning'].rstrip('.')}."
        )

    parts.append(
        "Это предварительное толкование по значениям карт. "
        "Расширенная расшифровка с учётом вашего вопроса появится позже."
    )

    return "\n\n".join(parts)