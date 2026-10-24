document.addEventListener("DOMContentLoaded", () => {
  const modal = document.querySelector("#reviewModal");

  if (!modal) return;

  const form = modal.querySelector("#reviewForm");
  const textarea = modal.querySelector("#reviewText");
  const message = modal.querySelector("#reviewMessage");
  const masterName = modal.querySelector("#reviewMasterName");
  const stars = [...modal.querySelectorAll("[data-rating]")];

  const emptyStar = "/static/img/icons/empty_star.png";
  const filledStar = "/static/img/icons/fill_star.png";

  let selectedRating = 0;
  let previousFocus = null;

  function renderStars(rating) {
    stars.forEach((star, index) => {
      const isSelected = index < rating;

      star.querySelector("img").src = isSelected ? filledStar : emptyStar;

      star.setAttribute("aria-pressed", String(isSelected));
    });
  }

  function openReviewModal(name = "Анна Морозова") {
    previousFocus = document.activeElement;

    masterName.textContent = name;
    modal.classList.add("is-open");
    modal.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");

    textarea.focus();
  }

  function closeReviewModal() {
    modal.classList.remove("is-open");
    modal.setAttribute("aria-hidden", "true");
    document.body.classList.remove("modal-open");

    if (previousFocus) {
      previousFocus.focus();
    }
  }

  document.addEventListener("click", (event) => {
    const trigger = event.target.closest("[data-review-open]");

    if (trigger) {
      event.preventDefault();

      openReviewModal(trigger.dataset.masterName || "Анна Морозова");
    }
  });

  modal.querySelectorAll("[data-review-close]").forEach((element) => {
    element.addEventListener("click", closeReviewModal);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && modal.classList.contains("is-open")) {
      closeReviewModal();
    }
  });

  stars.forEach((star) => {
    star.addEventListener("click", () => {
      selectedRating = Number(star.dataset.rating);
      renderStars(selectedRating);
      message.textContent = "";
    });

    star.addEventListener("mouseenter", () => {
      renderStars(Number(star.dataset.rating));
    });
  });

  const ratingGroup = modal.querySelector(".review-rating");

  ratingGroup.addEventListener("mouseleave", () => {
    renderStars(selectedRating);
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();

    const reviewText = textarea.value.trim();

    if (!reviewText) {
      message.textContent = "Напишите текст отзыва.";
      textarea.focus();
      return;
    }

    if (selectedRating === 0) {
      message.textContent = "Пожалуйста, поставьте оценку мастеру.";
      return;
    }

    message.textContent =
      `Отзыв заполнен. Ваша оценка: ${selectedRating} из 5. ` +
      "Сохранение отзыва пока не подключено.";
  });

  window.openReviewModal = openReviewModal;
  window.closeReviewModal = closeReviewModal;
});
