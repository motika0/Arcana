
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction

from readers.models import (
    TarotReader,
    Specialization,
    Language,
    ConsultationFormat,
    Service,
    Review,
)


User = get_user_model()


class Command(BaseCommand):
    help = "Создаёт демонстрационные данные для каталога тарологов"

    @transaction.atomic
    def handle(self, *args, **options):
        specialties = {
            name: Specialization.objects.get_or_create(name=name)[0]
            for name in [
                "Самопознание",
                "Будущее",
                "Отношения",
                "Карьера",
                "Финансы",
            ]
        }

        languages = {
            name: Language.objects.get_or_create(name=name)[0]
            for name in ["Русский", "Английский", "Белорусский"]
        }

        formats = {
            name: ConsultationFormat.objects.get_or_create(name=name)[0]
            for name in ["Чат", "Видеозвонок", "Аудиозвонок"]
        }

        demo_readers = [
            {
                "username": "demo_elena",
                "first_name": "Елена",
                "last_name": "Соколиная",
                "experience": 12,
                "price": "100.00",
                "rating": 5,
                "specialties": ["Самопознание", "Будущее", "Отношения"],
                "languages": ["Русский", "Английский"],
                "formats": ["Чат", "Видеозвонок"],
            },
            {
                "username": "demo_maria",
                "first_name": "Мария",
                "last_name": "Лунадева",
                "experience": 7,
                "price": "75.00",
                "rating": 5,
                "specialties": ["Отношения", "Самопознание"],
                "languages": ["Русский", "Белорусский"],
                "formats": ["Чат"],
            },
            {
                "username": "demo_alex",
                "first_name": "Алексей",
                "last_name": "Астрал",
                "experience": 4,
                "price": "45.00",
                "rating": 4,
                "specialties": ["Будущее", "Карьера"],
                "languages": ["Русский"],
                "formats": ["Чат", "Аудиозвонок"],
            },
            {
                "username": "demo_anna",
                "first_name": "Анна",
                "last_name": "Асти",
                "experience": 2,
                "price": "130.00",
                "rating": 5,
                "specialties": ["Финансы", "Карьера"],
                "languages": ["Русский", "Английский"],
                "formats": ["Видеозвонок"],
            },
            {
                "username": "demo_irina",
                "first_name": "Ирина",
                "last_name": "Шейк",
                "experience": 9,
                "price": "160.00",
                "rating": 4,
                "specialties": ["Самопознание", "Финансы"],
                "languages": ["Русский", "Белорусский"],
                "formats": ["Видеозвонок", "Аудиозвонок"],
            },
            {
                "username": "demo_sofia",
                "first_name": "София",
                "last_name": "Сонливая",
                "experience": 1,
                "price": "35.00",
                "rating": 0,
                "specialties": ["Отношения", "Будущее"],
                "languages": ["Русский"],
                "formats": ["Чат"],
            },
        ]

        for item in demo_readers:
            user, created = User.objects.get_or_create(
                username=item["username"],
                defaults={
                    "first_name": item["first_name"],
                    "last_name": item["last_name"],
                    "email": f'{item["username"]}@example.com',
                    "is_active": True,
                },
            )

            if created:
                user.set_unusable_password()
                user.save()

            reader, _ = TarotReader.objects.get_or_create(
                user=user,
                defaults={
                    "experience_years": item["experience"],
                },
            )

            reader.experience_years = item["experience"]
            reader.save(update_fields=["experience_years"])

            reader.specializations.set(
                [specialties[name] for name in item["specialties"]]
            )
            reader.languages.set(
                [languages[name] for name in item["languages"]]
            )

            service, _ = Service.objects.get_or_create(
                tarot_reader=reader,
                name="Индивидуальная консультация",
                defaults={
                    "duration_minutes": 60,
                    "price": Decimal(item["price"]),
                },
            )
            service.price = Decimal(item["price"])
            service.duration_minutes = 60
            service.save()

            service.formats.set(
                [formats[name] for name in item["formats"]]
            )

            if item["rating"] > 0 and not Review.objects.filter(
                tarot_reader=reader
            ).exists():
                for index in range(3):
                    reviewer, reviewer_created = User.objects.get_or_create(
                        username=f'{item["username"]}_reviewer_{index + 1}',
                        defaults={
                            "first_name": f"Клиент {index + 1}",
                            "email": (
                                f'{item["username"]}_reviewer_'
                                f'{index + 1}@example.com'
                            ),
                        },
                    )
                    if reviewer_created:
                        reviewer.set_unusable_password()
                        reviewer.save()

        self.stdout.write(
            self.style.SUCCESS(
                "Демонстрационные тарологи, услуги и справочники созданы."
            )
        )
