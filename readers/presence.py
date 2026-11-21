from datetime import timedelta

from django.utils import timezone

ONLINE_WINDOW = timedelta(minutes=5) 
PING_INTERVAL = 60        


def is_online(last_seen):
    return bool(last_seen) and timezone.now() - last_seen <= ONLINE_WINDOW


def mark_offline(user):
    """Сразу показываем «не в сети» при выходе из аккаунта."""
    if user is not None and user.is_authenticated:
        from .models import TarotReader

        TarotReader.objects.filter(user_id=user.pk).update(last_seen=None)