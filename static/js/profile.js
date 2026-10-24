document.addEventListener("DOMContentLoaded", () => {
    const page = document.querySelector(".profile-page");
    if (!page) return;

    // ------------------------------------------------------
    // Избранное — пока только визуальное состояние
    // ------------------------------------------------------

    const favoriteButton = page.querySelector(".profile-favorite");
    const favoriteIcon = page.querySelector(".profile-favorite__icon");
    const favoriteLabel = page.querySelector(".profile-favorite__label");

    favoriteButton?.addEventListener("click", () => {
        const active = favoriteButton.getAttribute("aria-pressed") === "true";
        const nextActive = !active;

        favoriteButton.setAttribute("aria-pressed", String(nextActive));

        if (favoriteIcon) {
            favoriteIcon.textContent = nextActive ? "♥" : "♡";
        }

        if (favoriteLabel) {
            favoriteLabel.textContent = nextActive
                ? "Добавлено в избранное"
                : "Добавить в избранное";
        }
    });

    // ------------------------------------------------------
    // Выбор услуги и обновление итоговой карточки
    // ------------------------------------------------------

    const serviceRadios = [
        ...page.querySelectorAll('input[name="booking-service"]')
    ];

    const summaryService = page.querySelector("#summary-service");
    const summaryPrice = page.querySelector("#summary-price");
    const scheduleSubtitle = page.querySelector("#schedule-subtitle");

    function selectService(name, price, duration = "") {
        if (summaryService) {
            summaryService.textContent = name;
        }

        if (summaryPrice) {
            summaryPrice.textContent = price;
        }

        if (scheduleSubtitle) {
            scheduleSubtitle.textContent =
                `${name} · ${price} BYN${duration ? ` · ${duration}` : ""}`;
        }

        serviceRadios.forEach((radio) => {
            radio.checked = radio.dataset.service === name;
        });
    }

    serviceRadios.forEach((radio) => {
        radio.addEventListener("change", () => {
            if (!radio.checked) return;

            selectService(
                radio.dataset.service,
                radio.value,
                radio.dataset.duration
            );
        });
    });

    // Кнопки «Забронировать» в карточках услуг
    page.querySelectorAll(".service-book").forEach((button) => {
        button.addEventListener("click", () => {
            const name = button.dataset.serviceName;
            const price = button.dataset.servicePrice;

            const matchingRadio = serviceRadios.find(
                (radio) => radio.value === price
            );

            if (matchingRadio) {
                matchingRadio.checked = true;

                selectService(
                    matchingRadio.dataset.service,
                    matchingRadio.value,
                    matchingRadio.dataset.duration
                );
            } else {
                selectService(name, price);
            }

            page.querySelector("#schedule")?.scrollIntoView({
                behavior: "smooth",
                block: "start"
            });
        });
    });

    // ------------------------------------------------------
    // Календарь
    // ------------------------------------------------------

    const monthLabel = page.querySelector("#calendar-month");
    const daysContainer = page.querySelector("#calendar-days");
    const selectedDateLabel = page.querySelector("#selected-date-label");
    const summaryDateTime = page.querySelector("#summary-datetime");
    const timeSlots = page.querySelector("#time-slots");

    const prevButton = page.querySelector("#calendar-prev");
    const nextButton = page.querySelector("#calendar-next");

    const monthNames = [
        "Январь",
        "Февраль",
        "Март",
        "Апрель",
        "Май",
        "Июнь",
        "Июль",
        "Август",
        "Сентябрь",
        "Октябрь",
        "Ноябрь",
        "Декабрь"
    ];

    const weekdays = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

    let displayedMonth = new Date(2027, 2, 1);
    let selectedDate = new Date(2027, 2, 20);
    let selectedTime = "15:00";

    function formatDate(date) {
        return `${date.getDate()} ${monthNames[date.getMonth()].toLowerCase()}`;
    }

    function updateSummary() {
        if (selectedDateLabel) {
            selectedDateLabel.textContent = formatDate(selectedDate);
        }

        if (summaryDateTime) {
            summaryDateTime.textContent =
                `${formatDate(selectedDate)} · ${selectedTime}`;
        }
    }

    function renderCalendar() {
        if (!monthLabel || !daysContainer) return;

        const year = displayedMonth.getFullYear();
        const month = displayedMonth.getMonth();
        const daysInMonth = new Date(year, month + 1, 0).getDate();

        monthLabel.textContent = `${monthNames[month]} ${year}`;
        daysContainer.replaceChildren();

        // Первый день месяца: понедельник = 0.
        const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;

        // Заполняем свободные ячейки перед первым числом.
        const previousMonthDays = new Date(year, month, 0).getDate();

        for (let i = 0; i < firstWeekday; i++) {
            const day = previousMonthDays - firstWeekday + i + 1;
            const placeholder = document.createElement("span");

            placeholder.className = "calendar-day is-muted";
            placeholder.setAttribute("aria-hidden", "true");
            placeholder.textContent = String(day);

            daysContainer.append(placeholder);
        }

        for (let day = 1; day <= daysInMonth; day++) {
            const date = new Date(year, month, day);
            const button = document.createElement("button");

            button.type = "button";
            button.className = "calendar-day";

            if (date.toDateString() === selectedDate.toDateString()) {
                button.classList.add("is-selected");
                button.setAttribute("aria-pressed", "true");
            } else {
                button.setAttribute("aria-pressed", "false");
            }

            const number = document.createElement("b");
            number.textContent = String(day);

            button.append(number);

            button.addEventListener("click", () => {
                selectedDate = new Date(year, month, day);
                renderCalendar();
                updateSummary();
            });

            daysContainer.append(button);
        }

        // После последнего числа оставляем сетку кратной семи.
        const totalCells = firstWeekday + daysInMonth;
        const trailingCells = (7 - (totalCells % 7)) % 7;

        for (let i = 1; i <= trailingCells; i++) {
            const placeholder = document.createElement("span");

            placeholder.className = "calendar-day is-muted";
            placeholder.setAttribute("aria-hidden", "true");
            placeholder.textContent = String(i);

            daysContainer.append(placeholder);
        }
    }

    prevButton?.addEventListener("click", () => {
        displayedMonth = new Date(
            displayedMonth.getFullYear(),
            displayedMonth.getMonth() - 1,
            1
        );

        renderCalendar();
    });

    nextButton?.addEventListener("click", () => {
        displayedMonth = new Date(
            displayedMonth.getFullYear(),
            displayedMonth.getMonth() + 1,
            1
        );

        renderCalendar();
    });


    function selectTime(time) {
        selectedTime = time;

        timeSlots?.querySelectorAll(".time-slot").forEach((button) => {
            const active = button.textContent.trim() === time;

            button.classList.toggle("is-selected", active);
            button.setAttribute("aria-pressed", String(active));
        });

        updateSummary();
    }

    timeSlots?.querySelectorAll(".time-slot").forEach((button) => {
        button.addEventListener("click", () => {
            selectTime(button.textContent.trim());
        });
    });


    const tabs = [...page.querySelectorAll(".profile-tabs a")];

    tabs.forEach((tab) => {
        tab.addEventListener("click", () => {
            tabs.forEach((item) => item.classList.remove("is-active"));

            if (
                tab.getAttribute("href") === "#services" ||
                tab.getAttribute("href") === "#reviews" ||
                tab.getAttribute("href") === "#schedule"
            ) {
                tab.classList.add("is-active");
            }
        });
    });


    renderCalendar();
    selectTime(selectedTime);
});