document.addEventListener("DOMContentLoaded", () => {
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

  const monthLabel = document.querySelector("[data-month-label]");
  const calendarGrid = document.querySelector("[data-calendar-grid]");
  const selectedDateInput = document.querySelector("[data-selected-date]");
  const selectedDateLabel = document.querySelector("[data-selected-date-label]");
  let shownMonth = new Date(2027, 2, 1);
  let selectedDate = new Date(2027, 2, 1);
  const monthNames = ["ЯНВАРЬ","ФЕВРАЛЬ","МАРТ","АПРЕЛЬ","МАЙ","ИЮНЬ","ИЮЛЬ","АВГУСТ","СЕНТЯБРЬ","ОКТЯБРЬ","НОЯБРЬ","ДЕКАБРЬ"];
  const dateString = (date) => `${String(date.getDate()).padStart(2,"0")}.${String(date.getMonth()+1).padStart(2,"0")}.${date.getFullYear()}`;
  function renderCalendar() {
    if (!calendarGrid || !monthLabel) return;
    monthLabel.textContent = `${monthNames[shownMonth.getMonth()]} ${shownMonth.getFullYear()}`;
    calendarGrid.replaceChildren();
    const offset = (new Date(shownMonth.getFullYear(), shownMonth.getMonth(), 1).getDay() + 6) % 7;
    const days = new Date(shownMonth.getFullYear(), shownMonth.getMonth()+1, 0).getDate();
    for (let i=0; i<offset; i++) {
      const blank = document.createElement("span"); blank.className = "calendar-day is-empty"; blank.setAttribute("aria-hidden","true"); calendarGrid.append(blank);
    }
    for (let day=1; day<=days; day++) {
      const date = new Date(shownMonth.getFullYear(), shownMonth.getMonth(), day);
      const button = document.createElement("button");
      button.type = "button"; button.className = "calendar-day"; button.textContent = day;
      button.setAttribute("aria-label", dateString(date));
      if (date.toDateString() === selectedDate.toDateString()) button.classList.add("is-selected");
      if (day === 1) button.classList.add("is-today");
      button.addEventListener("click", () => { selectedDate = date; updateSelectedDate(); renderCalendar(); });
      calendarGrid.append(button);
    }
    selectedDateInput && (selectedDateInput.value = `${selectedDate.getFullYear()}-${String(selectedDate.getMonth()+1).padStart(2,"0")}-${String(selectedDate.getDate()).padStart(2,"0")}`);
  }
  function updateSelectedDate() {
    if (selectedDateLabel) selectedDateLabel.textContent = dateString(selectedDate);
    if (selectedDateInput) selectedDateInput.value = `${selectedDate.getFullYear()}-${String(selectedDate.getMonth()+1).padStart(2,"0")}-${String(selectedDate.getDate()).padStart(2,"0")}`;
  }
  document.querySelector("[data-month-prev]")?.addEventListener("click", () => { shownMonth = new Date(shownMonth.getFullYear(), shownMonth.getMonth()-1, 1); renderCalendar(); });
  document.querySelector("[data-month-next]")?.addEventListener("click", () => { shownMonth = new Date(shownMonth.getFullYear(), shownMonth.getMonth()+1, 1); renderCalendar(); });
  renderCalendar(); updateSelectedDate();

  const timeList = document.querySelector("[data-time-list]");
  document.querySelector("[data-add-time]")?.addEventListener("click", () => {
    const input = document.querySelector("[data-new-time]");
    if (!timeList || !input || !input.value) return;
    const label = document.createElement("label"); label.className = "time-slot";
    const checkbox = document.createElement("input"); checkbox.type = "checkbox"; checkbox.name = "available_times[]"; checkbox.value = input.value; checkbox.checked = true;
    const span = document.createElement("span"); span.textContent = input.value;
    const remove = document.createElement("button"); remove.type = "button"; remove.textContent = "×"; remove.setAttribute("aria-label","Удалить время"); remove.dataset.removeTime = "";
    label.append(checkbox, span, remove); timeList.append(label); input.value = "";
  });
  timeList?.addEventListener("click", (event) => {
    const remove = event.target.closest("[data-remove-time]");
    if (remove) remove.closest(".time-slot")?.remove();
  });
  document.querySelector("[data-time-list]")?.addEventListener("change", (event) => {
    if (event.target.matches('input[type="checkbox"]')) event.target.nextElementSibling?.classList.toggle("is-unavailable", !event.target.checked);
  });
});
