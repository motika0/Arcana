document.addEventListener("DOMContentLoaded", () => {
  const page = document.querySelector(".error-404");
  if (!page) return;

  const sphere = page.querySelector("[data-error-sphere]");
  const stars = Array.from(page.querySelectorAll(".error-404__star--blink"));
  const backButton = page.querySelector("[data-error-back]");

  const revealDelay = 1450;

  const revealTimer = window.setTimeout(() => {
    page.classList.add("is-revealed");
  }, revealDelay);

  const starTimers = [];

  function scheduleStarBlink(star, initialDelay) {
    const timer = window.setTimeout(() => {
      if (!document.body.contains(star)) return;

      const visible = Math.random() > 0.45;
      const duration = 450 + Math.random() * 1000;

      star.style.transition = `opacity ${duration}ms ease-in-out`;
      star.style.opacity = visible ? "1" : "0.08";

      const nextDelay = 500 + Math.random() * 1500;
      scheduleStarBlink(star, nextDelay);
    }, initialDelay);

    starTimers.push(timer);
  }

  stars.forEach((star, index) => {
    star.style.opacity = "0";

    scheduleStarBlink(star, 250 + Math.random() * 1000 + index * 180);
  });

  if (backButton) {
    backButton.addEventListener("click", () => {
      if (window.history.length > 1) {
        window.history.back();
      } else {
        window.location.href = "/";
      }
    });
  }

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  if (reduceMotion.matches) {
    window.clearTimeout(revealTimer);
    page.classList.add("is-revealed");

    stars.forEach((star) => {
      star.style.transition = "none";
      star.style.opacity = "1";
    });
  }

  window.addEventListener(
    "pagehide",
    () => {
      window.clearTimeout(revealTimer);
      starTimers.forEach((timer) => window.clearTimeout(timer));
    },
    { once: true },
  );
});
