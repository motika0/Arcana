document.addEventListener("DOMContentLoaded", () => {
    const page = document.querySelector(".profile-page");
    if (!page) return;

    const dataElement = document.getElementById("profile-data");
    const data = dataElement
        ? JSON.parse(dataElement.textContent)
        : { today: "", services: [], slots: {} };

       // ------------------------------------------------------
    // Избранное
    // ------------------------------------------------------

    const favoriteButton = page.querySelector(".profile-favorite");
    const favoriteIcon = page.querySelector(".profile-favorite__icon");
    const favoriteLabel = page.querySelector(".profile-favorite__label");
    const favoriteCsrf = page.querySelector("#booking-csrf input[name='csrfmiddlewaretoken']");

    function renderFavorite(active) {
        if (!favoriteButton) return;
        favoriteButton.setAttribute("aria-pressed", String(active));
        if (favoriteIcon) favoriteIcon.textContent = active ? "♥" : "♡";
        if (favoriteLabel) {
            favoriteLabel.textContent = active
                ? "Добавлено в избранное"
                : "Добавить в избранное";
        }
    }

    renderFavorite(Boolean(data.is_favorite));

    favoriteButton?.addEventListener("click", async () => {
        if (!data.authenticated) {
            window.location.href = "/?auth=login";
            return;
        }

        if (data.is_owner) {
            alert("Нельзя добавить в избранное самого себя.");
            return;
        }

        favoriteButton.disabled = true;

        try {
            const response = await fetch(data.favorite_url, {
                method: "POST",
                credentials: "same-origin",
                headers: {
                    "X-CSRFToken": favoriteCsrf ? favoriteCsrf.value : "",
                    "X-Requested-With": "XMLHttpRequest"
                }
            });
            const result = await response.json().catch(() => ({}));

            if (response.ok && result.ok) {
                renderFavorite(result.favorited);
            } else {
                alert(result.error || "Не удалось изменить избранное.");
            }
        } catch (error) {
            alert("Ошибка соединения. Попробуйте ещё раз.");
        } finally {
            favoriteButton.disabled = false;
        }
    });

    // ------------------------------------------------------
    // Вспомогательные функции для дат
    // ------------------------------------------------------

    const MONTHS_BACK = 1; // 0 — не показывать прошлые месяцы совсем

    const monthNames = [
        "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
        "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"
    ];
    const monthGenitive = [
        "января", "февраля", "марта", "апреля", "мая", "июня",
        "июля", "августа", "сентября", "октября", "ноября", "декабря"
    ];
    const weekdays = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

    const pad = (n) => String(n).padStart(2, "0");
    const iso = (date) =>
        `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    const parseIso = (value) => {
        const [y, m, d] = value.split("-").map(Number);
        return new Date(y, m - 1, d);
    };
    const addDays = (date, days) =>
        new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
    const weekStart = (date) => addDays(date, -((date.getDay() + 6) % 7));
    const formatDay = (date) => `${date.getDate()} ${monthGenitive[date.getMonth()]}`;

    const today = data.today ? parseIso(data.today) : new Date();
    const todayIso = iso(today);
    const minDate = new Date(today.getFullYear(), today.getMonth() - MONTHS_BACK, 1);

    const slots = data.slots || {};
    const slotsOf = (key) => slots[key] || [];

    // ------------------------------------------------------
    // Выбор услуги
    // ------------------------------------------------------

    const serviceRadios = [
        ...page.querySelectorAll('input[name="booking-service"]')
    ];

    const summaryService = page.querySelector("#summary-service");
    const summaryPrice = page.querySelector("#summary-price");
    const scheduleSubtitle = page.querySelector("#schedule-subtitle");

    let selectedService = null;

    function selectService(id) {
        const service = (data.services || []).find(
            (item) => String(item.id) === String(id)
        );
        if (!service) return;

        selectedService = service;

        if (summaryService) summaryService.textContent = service.name;
        if (summaryPrice) summaryPrice.textContent = service.price;
        if (scheduleSubtitle) {
            scheduleSubtitle.textContent = `${service.name} ${service.price} BYN`;
        }

        serviceRadios.forEach((radio) => {
            radio.checked = String(radio.value) === String(service.id);
        });
    }

    serviceRadios.forEach((radio) => {
        radio.addEventListener("change", () => {
            if (radio.checked) selectService(radio.value);
        });
    });

    page.querySelectorAll(".service-book").forEach((button) => {
        button.addEventListener("click", () => {
            selectService(button.dataset.serviceId);
            page.querySelector("#schedule")?.scrollIntoView({
                behavior: "smooth",
                block: "start"
            });
        });
    });

    // ------------------------------------------------------
    // Календарь-неделя и свободное время
    // ------------------------------------------------------

    const monthLabel = page.querySelector("#calendar-month");
    const daysContainer = page.querySelector("#calendar-days");
    const selectedDateLabel = page.querySelector("#selected-date-label");
    const summaryDateTime = page.querySelector("#summary-datetime");
    const timeSlotsContainer = page.querySelector("#time-slots");
    const nextSlotLabel = page.querySelector("#next-slot");
    const prevButton = page.querySelector("#calendar-prev");
    const nextButton = page.querySelector("#calendar-next");

    const firstFreeDay = Object.keys(slots)
        .filter((key) => key >= todayIso && slotsOf(key).length)
        .sort()[0];

    let selectedDate = firstFreeDay ? parseIso(firstFreeDay) : today;
    let selectedTime = null;
    let shownWeek = weekStart(selectedDate);

    function describeNextSlot() {
        if (!nextSlotLabel) return;

        const key = Object.keys(slots)
            .filter((day) => day >= todayIso && slotsOf(day).length)
            .sort()[0];

        if (!key) {
            nextSlotLabel.textContent = "Свободного времени пока нет";
            return;
        }

        const date = parseIso(key);
        const time = [...slotsOf(key)].sort()[0];
        let dayLabel = formatDay(date);

        if (key === todayIso) dayLabel = "Сегодня";
        else if (key === iso(addDays(today, 1))) dayLabel = "Завтра";

        nextSlotLabel.textContent = `${dayLabel}, ${time}`;
    }

    function updateSummary() {
        if (selectedDateLabel) {
            selectedDateLabel.textContent = formatDay(selectedDate);
        }

        if (summaryDateTime) {
            summaryDateTime.textContent = selectedTime
                ? `${formatDay(selectedDate)} · ${selectedTime}`
                : "Дата и время не выбраны";
        }
    }

    function renderTimes() {
        if (!timeSlotsContainer) return;

        const key = iso(selectedDate);
        const times = [...slotsOf(key)].sort();

        timeSlotsContainer.replaceChildren();

        if (!times.length) {
            const empty = document.createElement("p");
            empty.className = "time-slots__empty";
            empty.textContent = "На этот день нет свободного времени.";
            timeSlotsContainer.append(empty);
            return;
        }

        times.forEach((time) => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "time-slot";
            button.textContent = time;

            const active = time === selectedTime;
            button.classList.toggle("is-selected", active);
            button.setAttribute("aria-pressed", String(active));

            button.addEventListener("click", () => {
                selectedTime = time;
                renderTimes();
                updateSummary();
            });

            timeSlotsContainer.append(button);
        });
    }

    function renderCalendar() {
        if (!monthLabel || !daysContainer) return;

        const middle = addDays(shownWeek, 3);
        monthLabel.textContent = `${monthNames[middle.getMonth()]} ${middle.getFullYear()}`;

        daysContainer.replaceChildren();

        for (let i = 0; i < 7; i++) {
            const date = addDays(shownWeek, i);
            const key = iso(date);
            const hasSlots = slotsOf(key).length > 0;

            const button = document.createElement("button");
            button.type = "button";
            button.className = "calendar-day";
            button.setAttribute("aria-label", formatDay(date));

            const weekday = document.createElement("span");
            weekday.className = "calendar-day__weekday";
            weekday.textContent = weekdays[i];

            const number = document.createElement("span");
            number.className = "calendar-day__number";
            number.textContent = String(date.getDate());

            button.append(weekday, number);

            if (hasSlots) button.classList.add("has-slots");
            else button.classList.add("is-empty-day");

            if (key === iso(selectedDate)) {
                button.classList.add("is-selected");
                button.setAttribute("aria-pressed", "true");
            } else {
                button.setAttribute("aria-pressed", "false");
            }

            // Прошедшие дни нельзя выбрать
            if (key < todayIso || date < minDate) {
                button.disabled = true;
                button.classList.add("is-empty-day");
            }

            button.addEventListener("click", () => {
                selectedDate = date;
                selectedTime = null;
                renderAll();
            });

            daysContainer.append(button);
        }

        if (prevButton) {
            prevButton.disabled = addDays(shownWeek, -1) < minDate;
        }
    }

    function renderAll() {
        renderCalendar();
        renderTimes();
        updateSummary();
        describeNextSlot();
    }

    prevButton?.addEventListener("click", () => {
        const previous = addDays(shownWeek, -7);
        if (addDays(previous, 6) < minDate) return;
        shownWeek = previous;
        renderCalendar();
    });

    nextButton?.addEventListener("click", () => {
        shownWeek = addDays(shownWeek, 7);
        renderCalendar();
    });

    // ------------------------------------------------------
    // Подтверждение записи
    // ------------------------------------------------------

    const confirmButton = page.querySelector("#confirm-booking");
    const statusElement = page.querySelector("#booking-status");
    const csrfInput = page.querySelector("#booking-csrf input[name='csrfmiddlewaretoken']");

    const setStatus = (text) => {
        if (statusElement) statusElement.textContent = text;
    };

    if (data.is_owner && confirmButton) {
        confirmButton.disabled = true;
        setStatus("Вы не можете записаться к самому себе.");
    }

    confirmButton?.addEventListener("click", async () => {
        if (data.is_owner) {
            setStatus("Вы не можете записаться к самому себе.");
            return;
        }

        if (!data.authenticated) {
            setStatus("Войдите в аккаунт, чтобы записаться.");
            return;
        }

        if (!selectedService || !selectedTime) {
            setStatus("Выберите услугу, дату и время.");
            return;
        }

        const key = iso(selectedDate);
        const time = selectedTime;
        const body = new FormData();

        body.append("service_id", selectedService.id);
        body.append("date", key);
        body.append("time", time);

        confirmButton.disabled = true;
        setStatus("Оформляем запись…");

        try {
            const response = await fetch(data.book_url, {
                method: "POST",
                body,
                credentials: "same-origin",
                headers: {
                    "X-CSRFToken": csrfInput ? csrfInput.value : "",
                    "X-Requested-With": "XMLHttpRequest"
                }
            });

            const result = await response.json().catch(() => ({}));

            if (response.ok && result.ok) {
                slots[key] = slotsOf(key).filter((item) => item !== time);
                selectedTime = null;
                setStatus(result.message || "Запись создана.");
                renderAll();
            } else {
                if (response.status === 409) {
                    slots[key] = slotsOf(key).filter((item) => item !== time);
                    selectedTime = null;
                    renderAll();
                }
                setStatus(result.error || "Не удалось оформить запись.");
            }
        } catch (error) {
            setStatus("Ошибка соединения. Попробуйте ещё раз.");
        } finally {
            confirmButton.disabled = Boolean(data.is_owner);
        }
    });

    // ------------------------------------------------------
    // Отзывы: карусель и «Смотреть всё»
    // ------------------------------------------------------

    const track = page.querySelector("[data-reviews-track]");
    const reviewsPrev = page.querySelector("[data-reviews-prev]");
    const reviewsNext = page.querySelector("[data-reviews-next]");

    function reviewsStep() {
        const card = track?.querySelector(".review-card");
        if (!card) return 300;
        const gap = parseFloat(getComputedStyle(track).columnGap) || 22;
        return card.getBoundingClientRect().width + gap;
    }

    function updateReviewArrows() {
        if (!track) return;

        const overflow = track.scrollWidth - track.clientWidth > 2;

        [reviewsPrev, reviewsNext].forEach((arrow) => {
            if (arrow) arrow.hidden = !overflow;
        });

        if (reviewsPrev) reviewsPrev.disabled = track.scrollLeft <= 2;
        if (reviewsNext) {
            reviewsNext.disabled =
                track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
        }
    }

    reviewsPrev?.addEventListener("click", () => {
        track.scrollBy({ left: -reviewsStep(), behavior: "smooth" });
    });

    reviewsNext?.addEventListener("click", () => {
        track.scrollBy({ left: reviewsStep(), behavior: "smooth" });
    });

    track?.addEventListener("scroll", updateReviewArrows, { passive: true });

    function updateReviewMoreButtons() {
        page.querySelectorAll(".review-card").forEach((card) => {
            const text = card.querySelector(".review-card__text");
            const more = card.querySelector("[data-review-more]");
            if (!text || !more) return;

            if (text.classList.contains("is-expanded")) return;
            more.hidden = text.scrollHeight <= text.clientHeight + 1;
        });
    }

    page.querySelectorAll("[data-review-more]").forEach((button) => {
        button.addEventListener("click", () => {
            const text = button.closest(".review-card")?.querySelector(".review-card__text");
            if (!text) return;

            const expanded = text.classList.toggle("is-expanded");
            button.textContent = expanded ? "Свернуть" : "Смотреть всё";
        });
    });

    function refreshReviews() {
        updateReviewArrows();
        updateReviewMoreButtons();
    }

    window.addEventListener("resize", refreshReviews);

    if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(refreshReviews);
    }

    // ------------------------------------------------------
    // Окно отзыва
    // ------------------------------------------------------

    const reviewDialog = document.querySelector("[data-review-dialog]");
    const reviewMaster = reviewDialog?.querySelector("[data-review-master]");

    page.querySelectorAll("[data-review-open]").forEach((button) => {
        button.addEventListener("click", () => {
            if (!reviewDialog) return;
            if (reviewMaster && button.dataset.masterName) {
                reviewMaster.textContent = button.dataset.masterName;
            }
            reviewDialog.showModal();
        });
    });

    reviewDialog?.querySelector("[data-review-close]")?.addEventListener("click", () => {
        reviewDialog.close();
    });

    reviewDialog?.addEventListener("click", (event) => {
        if (event.target === reviewDialog) reviewDialog.close();
    });

    // ------------------------------------------------------
    // Вкладки
    // ------------------------------------------------------

    const tabs = [...page.querySelectorAll(".profile-tabs a")];

    tabs.forEach((tab) => {
        tab.addEventListener("click", () => {
            tabs.forEach((item) => item.classList.remove("is-active"));

            if (["#services", "#reviews", "#schedule"].includes(tab.getAttribute("href"))) {
                tab.classList.add("is-active");
            }
        });
    });

    // ------------------------------------------------------
    // Старт
    // ------------------------------------------------------

    if (serviceRadios.length) {
        const checked = serviceRadios.find((radio) => radio.checked) || serviceRadios[0];
        selectService(checked.value);
    }

    renderAll();
    refreshReviews();
});