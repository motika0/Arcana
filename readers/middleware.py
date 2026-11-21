import time

from django.utils import timezone

from .presence import PING_INTERVAL


class LastSeenMiddleware:
    """Раз в минуту отмечает, что таролог сейчас на сайте."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        user = getattr(request, "user", None)

        if user is not None and user.is_authenticated:
            now = time.time()

            if now - request.session.get("last_seen_ping", 0) >= PING_INTERVAL:
                from .models import TarotReader

                TarotReader.objects.filter(user_id=user.pk).update(
                    last_seen=timezone.now()
                )
                request.session["last_seen_ping"] = now

        return self.get_response(request)