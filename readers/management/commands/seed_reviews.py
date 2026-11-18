import random
from datetime import datetime, time, timedelta

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from accounts.models import Profile
from readers.models import Booking, Review, Service, TarotReader

DEMO_PREFIX = "demo_client_"
DEMO_USERS = 40

FIRST_NAMES = [
    "Анна", "Мария", "Елена", "Ольга", "Наталья", "Ирина", "Светлана", "Татьяна",
    "Екатерина", "Юлия", "Алексей", "Дмитрий", "Сергей", "Андрей", "Михаил",
    "Павел", "Игорь", "Максим", "Никита", "Владимир",
]
LAST_NAMES = [
    "Иванов", "Петров", "Сидоров", "Кузнецов", "Смирнов", "Попов", "Лебедев",
    "Козлов", "Новиков", "Морозов", "Волков", "Соколов", "Орлов", "Макаров",
    "Зайцев", "Павлов", "Фёдоров", "Михайлов", "Беляев", "Тарасов",
]

# (оценка, текст)
REVIEWS = [
    (5, "Очень бережно провела меня через сложный выбор. В её словах не было давления, только точность и поддержка."),
    (5, "Расклад попал в самую суть. Многое из сказанного подтвердилось уже через неделю."),
    (5, "Спокойная, внимательная, говорит по делу. Ушла с ясным планом, что делать дальше."),
    (5, "Впервые на консультации у тарога и ни капли не пожалела. Всё объяснено простым языком."),
    (5, "Благодарю за честный разговор. Карты и интуиция специалиста сработали вместе."),
    (5, "Консультация длилась ровно столько, сколько нужно. Ответила на все мои вопросы."),
    (5, "Очень тёплая атмосфера. Было ощущение, что меня действительно слышат."),
    (5, "Вопрос про работу казался безнадёжным, после разбора появилась ясность и план."),
    (5, "Рекомендую всем, кто ищет не предсказания, а взгляд со стороны. Помогло расставить мысли."),
    (5, "Приятно удивлена профессионализмом. Всё чётко, без воды и лишней мистики."),
    (5, "Подробный разбор отношений. Особенно ценно, что не навязывала готовых решений."),
    (5, "Записалась по совету подруги и теперь понимаю почему. Обязательно приду ещё."),
    (5, "Лучший расклад из всех, что у меня были. Точно, мягко и по делу."),
    (5, "Спасибо за поддержку в трудный период. После разговора стало заметно спокойнее."),
    (5, "Отличная подача материала. Каждую карту связала с моей ситуацией."),
    (5, "Быстро ответила, всё объяснила, дала понятные рекомендации."),
    (4, "Хорошая консультация, хотелось бы чуть больше времени на вопросы в конце."),
    (4, "Всё понравилось, немного волновалась в начале, но потом разговор стал очень лёгким."),
    (4, "Полезный разбор, многое заставило задуматься. Вернусь с новым вопросом."),
    (4, "Грамотный подход и приятное общение. Были небольшие задержки со связью."),
    (4, "Интересный расклад, часть трактовок сразу откликнулась, часть буду проверять временем."),
    (4, "Приятный специалист, внятные объяснения. Хотелось бы больше конкретики по срокам."),
    (4, "Хорошо структурировала разговор. Остались приятные впечатления."),
    (4, "Консультация помогла взглянуть на ситуацию по-новому. Спасибо."),
    (4, "Всё по делу, без лишних слов. Для первого раза очень достойно."),
    (3, "Нормальная консультация, но ожидала более глубокого разбора моего вопроса."),
    (3, "Было интересно, хотя часть ответов показалась общими."),
    (3, "Неплохо, но в начале пришлось ждать подключения несколько минут."),
    (3, "В целом полезно. Хотелось бы больше примеров из жизни по каждой карте."),
    (3, "Приятное общение, ответы показались мне слишком обтекаемыми."),
]


class Command(BaseCommand):
    help = "Создаёт демо-отзывы тарологам (с завершёнными бронями демо-клиентов)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--count", type=int, default=20,
            help="Сколько отзывов должно быть у каждого таролога (по умолчанию 20).",
        )
        parser.add_argument(
            "--reset", action="store_true",
            help="Удалить всех демо-клиентов вместе с их бронями и отзывами и выйти.",
        )

    def handle(self, *args, **options):
        User = get_user_model()

        if options["reset"]:
            deleted, _ = User.objects.filter(username__startswith=DEMO_PREFIX).delete()
            self.stdout.write(self.style.SUCCESS(f"Удалено объектов: {deleted}"))
            return

        target = max(1, min(options["count"], DEMO_USERS))
        demo_users = self.ensure_demo_users(User)
        today = timezone.localdate()
        total = 0

        for reader in TarotReader.objects.select_related("user"):
            need = target - reader.reviews.count()

            if need <= 0:
                continue

            service = reader.services.first() or Service.objects.create(
                tarot_reader=reader,
                name="Индивидуальная консультация",
                duration_minutes=60,
                price=40,
            )

            clients = random.sample(demo_users, need)
            texts = random.sample(REVIEWS, min(need, len(REVIEWS)))

            while len(texts) < need:
                texts.append(random.choice(REVIEWS))

            with transaction.atomic():
                for client, (rating, comment) in zip(clients, texts):
                    day = today - timedelta(days=random.randint(3, 300))
                    start = time(hour=random.randint(10, 19))
                    end = time(hour=start.hour + 1)

                    booking = Booking.objects.create(
                        user=client,
                        tarot_reader=reader,
                        service=service,
                        booking_date=day,
                        start_time=start,
                        end_time=end,
                        status=Booking.STATUS_COMPLETED,
                    )
                    review = Review.objects.create(
                        user=client,
                        tarot_reader=reader,
                        booking=booking,
                        rating=rating,
                        comment=comment,
                    )

                    # created_at — auto_now_add, поэтому ставим дату в обход
                    posted = timezone.make_aware(
                        datetime.combine(day, end) + timedelta(hours=random.randint(1, 40))
                    )
                    Review.objects.filter(pk=review.pk).update(created_at=posted)
                    Booking.objects.filter(pk=booking.pk).update(created_at=posted)

            total += need
            self.stdout.write(f"{reader}: +{need}")

        self.stdout.write(self.style.SUCCESS(f"Готово. Создано отзывов: {total}"))

    def ensure_demo_users(self, User):
        users = []

        for number in range(1, DEMO_USERS + 1):
            username = f"{DEMO_PREFIX}{number:02d}"
            user, created = User.objects.get_or_create(
                username=username,
                defaults={
                    "first_name": random.choice(FIRST_NAMES),
                    "last_name": random.choice(LAST_NAMES),
                },
            )

            if created:
                user.set_unusable_password()
                user.save(update_fields=["password"])

            Profile.objects.get_or_create(
                user=user,
                defaults={"role": Profile.ROLE_USER},
            )
            users.append(user)

        return users