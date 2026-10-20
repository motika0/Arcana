document.addEventListener("DOMContentLoaded", () => {
  // Мобильное меню
  const menuToggle = document.querySelector("[data-menu-toggle]");
  const navigation = document.querySelector("[data-navigation]");
  if (menuToggle && navigation) {
    const closeMenu = () => {
      menuToggle.setAttribute("aria-expanded", "false");
      menuToggle.setAttribute("aria-label", "Открыть меню");
      navigation.classList.remove("is-open");
    };
    menuToggle.addEventListener("click", () => {
      const expanded = menuToggle.getAttribute("aria-expanded") === "true";
      menuToggle.setAttribute("aria-expanded", String(!expanded));
      menuToggle.setAttribute(
        "aria-label",
        expanded ? "Открыть меню" : "Закрыть меню",
      );
      navigation.classList.toggle("is-open", !expanded);
    });
    navigation
      .querySelectorAll("a")
      .forEach((link) => link.addEventListener("click", closeMenu));
    window.addEventListener("resize", () => {
      if (window.innerWidth > 1024) closeMenu();
    });
  }

  // Аккордеон преимуществ и смена иконок глаз
  const accordion = document.querySelector("[data-accordion]");
  if (accordion) {
    const items = [...accordion.querySelectorAll(".advantage")];
    const setItemState = (item, open) => {
      const button = item.querySelector(".advantage__toggle");
      const body = item.querySelector(".advantage__body");
      const eye = button?.querySelector("img");
      if (!button || !body) return;
      button.setAttribute("aria-expanded", String(open));
      body.hidden = !open;
      item.classList.toggle("is-open", open);
      if (eye)
        eye.src = open
          ? eye.src.replace("eye-closed.png", "eye-open.png")
          : eye.src.replace("eye-open.png", "eye-closed.png");
    };
    items.forEach((item) => {
      const button = item.querySelector(".advantage__toggle");
      setItemState(item, button?.getAttribute("aria-expanded") === "true");
    });
    accordion.querySelectorAll(".advantage__toggle").forEach((button) => {
      button.addEventListener("click", () => {
        const item = button.closest(".advantage");
        if (!item) return;
        const wasOpen = button.getAttribute("aria-expanded") === "true";
        items.forEach((entry) => setItemState(entry, false));
        if (!wasOpen) setItemState(item, true);
      });
    });
  }

  // Избранное
  document.querySelectorAll("[data-favorite]").forEach((button) => {
    button.addEventListener("click", () => {
      const active = button.classList.toggle("is-active");
      button.setAttribute("aria-pressed", String(active));
      button.setAttribute(
        "aria-label",
        active ? "Убрать из избранного" : "Добавить в избранное",
      );
    });
  });

  // Прокрутка карточек мастеров
  const track = document.querySelector("[data-carousel-track]");
  const prev = document.querySelector("[data-carousel-prev]");
  const next = document.querySelector("[data-carousel-next]");
  if (track && prev && next) {
    const distance = () => {
      const card = track.querySelector(".reader-card");
      if (!card) return track.clientWidth * 0.8;
      const styles = getComputedStyle(track);
      return (
        card.getBoundingClientRect().width +
        (parseFloat(styles.columnGap || styles.gap) || 16)
      );
    };
    prev.addEventListener("click", () =>
      track.scrollBy({ left: -distance(), behavior: "smooth" }),
    );
    next.addEventListener("click", () =>
      track.scrollBy({ left: distance(), behavior: "smooth" }),
    );
  }
});
