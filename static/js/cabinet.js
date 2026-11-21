document.addEventListener("DOMContentLoaded", () => {
  /* ================= Услуги ================= */

  const serviceList = document.querySelector("[data-service-list]");
  const serviceTemplate = document.querySelector("#service-row-template");

  document.querySelector("[data-add-service]")?.addEventListener("click", () => {
    if (serviceList && serviceTemplate) serviceList.append(serviceTemplate.content.cloneNode(true));
  });

  serviceList?.addEventListener("click", (event) => {
    const remove = event.target.closest("[data-remove-service]");
    if (!remove) return;
    const rows = serviceList.querySelectorAll(".service-row");
    if (rows.length > 1) remove.closest(".service-row").remove();
  });

  /* ================= Расписание ================= */

  const configElement = document.getElementById("schedule-config");
  const monthLabel = document.querySelector("[data-month-label]");
  const calendarGrid = document.querySelector("[data-calendar-grid]");
  const selectedDateLabel = document.querySelector("[data-selected-date-label]");
  const timeList = document.querySelector("[data-time-list]");
  const timeEmpty = document.querySelector("[data-time-empty]");
  const addTimeButton = document.querySelector("[data-add-time]");
  const popup = document.querySelector("[data-booking-popup]");
  const scheduleInput = document.querySelector("[data-schedule-json]");
  const prevButton = document.querySelector("[data-month-prev]");
  const nextButton = document.querySelector("[data-month-next]");

  if (!configElement || !calendarGrid || !timeList || !monthLabel) return;

  const form = scheduleInput ? scheduleInput.closest("form") : null;
  const csrfInput = document.querySelector('input[name="csrfmiddlewaretoken"]');
  const timeBlock = timeList.closest(".time-slots");
  const config = JSON.parse(configElement.textContent);

  const JOIN_MINUTES = 30;   // кнопка «Создать сеанс»
  const CANCEL_MINUTES = 60; // отмена — не позднее чем за час

  // Часы сервера: не зависим от часов компьютера пользователя
  const clockOffset = config.now ? Date.parse(config.now) - Date.now() : 0;
  const nowMs = () => Date.now() + clockOffset;
  const minutesTo = (isoString) => (Date.parse(isoString) - nowMs()) / 60000;

  const monthNames = ["ЯНВАРЬ","ФЕВРАЛЬ","МАРТ","АПРЕЛЬ","МАЙ","ИЮНЬ","ИЮЛЬ","АВГУСТ","СЕНТЯБРЬ","ОКТЯБРЬ","НОЯБРЬ","ДЕКАБРЬ"];
  const pad = (n) => String(n).padStart(2, "0");
  const iso = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const parseIso = (value) => {
    const [y, m, d] = value.split("-").map(Number);
    return new Date(y, m - 1, d);
  };
  const dateString = (date) => `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`;
  const clone = (value) => JSON.parse(JSON.stringify(value));

  const today = parseIso(config.today);
  const todayIso = iso(today);
  const initialSchedule = config.schedule || {};

  // Показываем текущий месяц и дальше, а также один месяц назад
  const minMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);

  let schedule = clone(initialSchedule);
  let shownMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  let selectedDate = new Date(today);
  let editing = null; // { key, index }
  let popupButton = null;

  // Прошедшие дни можно только смотреть
  const isEditable = (key) => key >= todayIso;

  const slotsOf = (key) => schedule[key] || [];
  const activeBookings = (slot) => (slot.bookings || []).filter((booking) => !booking.cancelled);
  const hasTimes = (key) => slotsOf(key).some((slot) => slot.time);
  const hasBookings = (key) => slotsOf(key).some((slot) => activeBookings(slot).length);

  function sortSlots(key) {
    slotsOf(key).sort((a, b) => a.time.localeCompare(b.time));
  }

  function dropEmptyNewSlots() {
    Object.keys(schedule).forEach((key) => {
      schedule[key] = schedule[key].filter((slot) => !slot.isNew || slot.time);
      if (!schedule[key].length) delete schedule[key];
    });
  }

  /* ---------- Календарь ---------- */

  function renderCalendar() {
    monthLabel.textContent = `${monthNames[shownMonth.getMonth()]} ${shownMonth.getFullYear()}`;
    calendarGrid.replaceChildren();

    const offset = (new Date(shownMonth.getFullYear(), shownMonth.getMonth(), 1).getDay() + 6) % 7;
    const days = new Date(shownMonth.getFullYear(), shownMonth.getMonth() + 1, 0).getDate();

    for (let i = 0; i < offset; i++) {
      const blank = document.createElement("span");
      blank.className = "calendar-day is-empty";
      blank.setAttribute("aria-hidden", "true");
      calendarGrid.append(blank);
    }

    for (let day = 1; day <= days; day++) {
      const date = new Date(shownMonth.getFullYear(), shownMonth.getMonth(), day);
      const key = iso(date);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "calendar-day";
      button.textContent = day;
      button.setAttribute("aria-label", dateString(date));

      if (!hasTimes(key)) button.classList.add("is-no-schedule");
      if (hasBookings(key)) button.classList.add("has-booking");
      if (key === iso(selectedDate)) button.classList.add("is-selected");

      button.addEventListener("click", () => {
        editing = null;
        dropEmptyNewSlots();
        closePopup();
        selectedDate = date;
        renderAll();
      });

      calendarGrid.append(button);
    }

    if (prevButton) prevButton.disabled = shownMonth.getTime() <= minMonth.getTime();
  }

  /* ---------- Время ---------- */

  function renderTimes() {
    const key = iso(selectedDate);
    const editable = isEditable(key);
    const slots = slotsOf(key);

    if (selectedDateLabel) selectedDateLabel.textContent = dateString(selectedDate);
    timeList.replaceChildren();

    let inputToFocus = null;

    slots.forEach((slot, index) => {
      const booked = activeBookings(slot).length > 0;
      const hasInfo = (slot.bookings || []).length > 0;
      const cell = document.createElement("div");
      cell.className = "time-slot";
      if (booked) cell.classList.add("is-booked");
      if (!editable) cell.classList.add("is-readonly");

      if (hasInfo) {
        const info = document.createElement("button");
        info.type = "button";
        info.className = "time-slot__info";
        info.textContent = "?";
        info.setAttribute("aria-label", "Информация о записи");
        info.dataset.info = String(index);
        cell.append(info);
      }

      if (editing && editing.key === key && editing.index === index) {
        const input = document.createElement("input");
        input.type = "time";
        input.step = "60";
        input.className = "time-slot__input";
        input.value = slot.time;
        input.setAttribute("aria-label", "Время");
        input.addEventListener("keydown", (event) => {
          if (event.key === "Enter") { event.preventDefault(); commitEdit(input.value); }
          if (event.key === "Escape") { event.preventDefault(); cancelEdit(); }
        });
        input.addEventListener("blur", () => commitEdit(input.value));
        cell.append(input);
        inputToFocus = input;
      } else {
        const time = document.createElement("button");
        time.type = "button";
        time.className = "time-slot__time";
        time.textContent = slot.time;
        time.dataset.edit = String(index);
        time.disabled = !editable || booked;
        cell.append(time);
      }

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "time-slot__remove";
      remove.textContent = "×";
      remove.setAttribute("aria-label", "Удалить время");
      remove.dataset.remove = String(index);
      remove.disabled = !editable || booked;
      cell.append(remove);

      timeList.append(cell);
    });

    if (timeEmpty) timeEmpty.hidden = slots.length > 0;
    if (addTimeButton) addTimeButton.disabled = !editable;

    if (inputToFocus) requestAnimationFrame(() => inputToFocus.focus());
  }

  function commitEdit(value) {
    if (!editing) return;
    const { key, index } = editing;
    editing = null;

    const slots = slotsOf(key);
    const slot = slots[index];

    if (slot) {
      const time = (value || "").trim();
      const duplicate = time && slots.some((other, i) => i !== index && other.time === time);

      if (!time || duplicate) {
        if (slot.isNew || !slot.time) slots.splice(index, 1);
      } else {
        slot.time = time;
        delete slot.isNew;
      }

      sortSlots(key);
      if (!slots.length) delete schedule[key];
    }

    renderAll();
  }

  function cancelEdit() {
    editing = null;
    dropEmptyNewSlots();
    renderAll();
  }

  /* ---------- Окошко с информацией о записи ---------- */

  function closePopup() {
    if (!popup) return;
    popup.hidden = true;
    popup.replaceChildren();
    popupButton = null;
  }

  function addRow(container, label, value) {
    const row = document.createElement("p");
    row.className = "booking-popup__row";
    const labelEl = document.createElement("span");
    labelEl.textContent = `${label}: `;
    row.append(labelEl, document.createTextNode(value));
    container.append(row);
  }

  // Отменённая запись помечается во всех копиях расписания,
  // чтобы кнопка «Сбросить изменения» не возвращала её обратно
  function markCancelled(id, reason) {
    [schedule, initialSchedule].forEach((source) => {
      Object.values(source).forEach((slots) => {
        slots.forEach((slot) => {
          (slot.bookings || []).forEach((booking) => {
            if (booking.id === id) {
              booking.cancelled = true;
              booking.status = "cancelled";
              booking.reason = reason;
            }
          });
        });
      });
    });
  }

  function renderCancelForm(item, booking) {
    item.replaceChildren();

    const cancelForm = document.createElement("form");
    cancelForm.className = "booking-popup__form";

    const label = document.createElement("label");
    label.textContent = "Причина отмены";

    const textarea = document.createElement("textarea");
    textarea.name = "reason";
    textarea.rows = 3;
    textarea.maxLength = 1000;
    textarea.required = true;
    textarea.placeholder = "Укажите причину — клиент её увидит";
    label.append(textarea);

    const error = document.createElement("p");
    error.className = "booking-popup__error";
    error.setAttribute("role", "alert");

    const actions = document.createElement("div");
    actions.className = "booking-popup__actions";

    const back = document.createElement("button");
    back.type = "button";
    back.className = "booking-popup__button";
    back.textContent = "Назад";
    back.addEventListener("click", () => renderBookingItem(item, booking));

    const submit = document.createElement("button");
    submit.type = "submit";
    submit.className = "booking-popup__button booking-popup__button--primary";
    submit.textContent = "Отменить запись";

    actions.append(back, submit);
    cancelForm.append(label, error, actions);

    cancelForm.addEventListener("submit", async (event) => {
      event.preventDefault();

      const reason = textarea.value.trim();
      if (!reason) {
        error.textContent = "Укажите причину отмены.";
        return;
      }

      submit.disabled = true;
      error.textContent = "";

      const body = new FormData();
      body.append("reason", reason);

      try {
        const response = await fetch(booking.cancel_url, {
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
          markCancelled(booking.id, reason);
          const fresh = findBooking(booking.id) || booking;
          renderBookingItem(item, fresh);
          renderAll();
        } else {
          error.textContent = result.error || "Не удалось отменить запись.";
          submit.disabled = false;
        }
      } catch (err) {
        error.textContent = "Ошибка соединения. Попробуйте ещё раз.";
        submit.disabled = false;
      }
    });

    item.append(cancelForm);
    textarea.focus();
  }

  function findBooking(id) {
    for (const slots of Object.values(schedule)) {
      for (const slot of slots) {
        const found = (slot.bookings || []).find((booking) => booking.id === id);
        if (found) return found;
      }
    }
    return null;
  }

  function renderBookingItem(item, booking) {
    item.replaceChildren();

    addRow(item, "Клиент", booking.name);
    addRow(item, "Услуга", booking.service);
    addRow(item, "Цена", booking.price);

    if (booking.cancelled) {
      addRow(item, "Статус", "Запись отменена");
      if (booking.reason) addRow(item, "Причина", booking.reason);
      return;
    }

    if (!["pending", "confirmed"].includes(booking.status)) return;

    const actions = document.createElement("div");
    actions.className = "booking-popup__actions";

    const untilStart = minutesTo(booking.start);
    const untilEnd = minutesTo(booking.end);

    // За 30 минут до начала появляется кнопка создания сеанса
    if (untilStart <= JOIN_MINUTES && untilEnd > 0) {
      const join = document.createElement("a");
      join.className = "booking-popup__button booking-popup__button--primary";
      join.href = booking.room_url;
      join.textContent = "Создать сеанс";
      actions.append(join);
    }

    // Отменить можно не позднее чем за час
    if (untilStart >= CANCEL_MINUTES) {
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "booking-popup__button";
      cancel.textContent = "Отменить запись";
      cancel.addEventListener("click", () => renderCancelForm(item, booking));
      actions.append(cancel);
    }

    if (actions.children.length) item.append(actions);

    if (untilStart < CANCEL_MINUTES && untilStart > 0) {
      const note = document.createElement("p");
      note.className = "booking-popup__note";
      note.textContent = "Отмена недоступна менее чем за час до сеанса.";
      item.append(note);
    }
  }

  function openPopup(button, slot) {
    if (!popup || !timeBlock) return;
    popup.replaceChildren();

    (slot.bookings || []).forEach((booking) => {
      const item = document.createElement("div");
      item.className = "booking-popup__item";
      renderBookingItem(item, booking);
      popup.append(item);
    });

    popup.hidden = false;
    popupButton = button;

    const blockRect = timeBlock.getBoundingClientRect();
    const buttonRect = button.getBoundingClientRect();
    const maxLeft = Math.max(0, timeBlock.clientWidth - popup.offsetWidth);
    const left = Math.max(0, Math.min(buttonRect.left - blockRect.left, maxLeft));

    popup.style.left = `${left}px`;
    popup.style.top = `${buttonRect.bottom - blockRect.top + 6}px`;
  }

  /* ---------- События ---------- */

  timeList.addEventListener("click", (event) => {
    const key = iso(selectedDate);

    const info = event.target.closest("[data-info]");
    if (info) {
      if (popupButton === info) { closePopup(); return; }
      const slot = slotsOf(key)[Number(info.dataset.info)];
      if (slot) openPopup(info, slot);
      return;
    }

    if (!isEditable(key)) return;

    const edit = event.target.closest("[data-edit]");
    if (edit && !edit.disabled) {
      closePopup();
      editing = { key, index: Number(edit.dataset.edit) };
      renderTimes();
      return;
    }

    const remove = event.target.closest("[data-remove]");
    if (remove && !remove.disabled) {
      closePopup();
      const slots = slotsOf(key);
      slots.splice(Number(remove.dataset.remove), 1);
      if (!slots.length) delete schedule[key];
      renderAll();
    }
  });

  addTimeButton?.addEventListener("click", () => {
    const key = iso(selectedDate);
    if (!isEditable(key)) return;
    closePopup();
    if (!schedule[key]) schedule[key] = [];
    schedule[key].push({ time: "", bookings: [], isNew: true });
    editing = { key, index: schedule[key].length - 1 };
    renderTimes();
  });

  document.addEventListener("click", (event) => {
    if (!popup || popup.hidden) return;
    if (popup.contains(event.target) || event.target.closest("[data-info]")) return;
    closePopup();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closePopup();
  });

  prevButton?.addEventListener("click", () => {
    const previous = new Date(shownMonth.getFullYear(), shownMonth.getMonth() - 1, 1);
    if (previous.getTime() < minMonth.getTime()) return;
    shownMonth = previous;
    renderCalendar();
  });

  nextButton?.addEventListener("click", () => {
    shownMonth = new Date(shownMonth.getFullYear(), shownMonth.getMonth() + 1, 1);
    renderCalendar();
  });

  if (form && scheduleInput) {
    form.addEventListener("submit", () => {
      if (editing) {
        const input = timeList.querySelector(".time-slot__input");
        commitEdit(input ? input.value : "");
      }
      dropEmptyNewSlots();

      const payload = {};
      new Set([...Object.keys(initialSchedule), ...Object.keys(schedule)]).forEach((key) => {
        if (!isEditable(key)) return;
        payload[key] = slotsOf(key).filter((slot) => slot.time).map((slot) => slot.time);
      });

      scheduleInput.value = JSON.stringify(payload);
    });

    form.addEventListener("reset", () => {
      setTimeout(() => {
        schedule = clone(initialSchedule);
        editing = null;
        closePopup();
        renderAll();
      }, 0);
    });
  }

  function renderAll() {
    renderCalendar();
    renderTimes();
  }

  renderAll();
});
document.addEventListener("DOMContentLoaded", () => {
    const photoInput = document.querySelector("#profile-photo");
    const photoPreview = document.querySelector(".specialist-card__photo");

    if (!photoInput || !photoPreview) return;

    photoInput.addEventListener("change", () => {
        const file = photoInput.files[0];

        if (!file) return;

        if (!file.type.startsWith("image/")) {
            alert("Выберите файл изображения.");
            photoInput.value = "";
            return;
        }

        const imageUrl = URL.createObjectURL(file);

        photoPreview.src = imageUrl;
        photoPreview.onload = () => URL.revokeObjectURL(imageUrl);
    });
});