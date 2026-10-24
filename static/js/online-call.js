document.addEventListener("DOMContentLoaded", () => {
  const timer = document.querySelector("[data-call-timer]");

  if (timer) {
    const startedAt = Date.now();

    const updateTimer = () => {
      const totalSeconds = Math.floor((Date.now() - startedAt) / 1000);

      const hours = Math.floor(totalSeconds / 3600);
      const minutes = Math.floor((totalSeconds % 3600) / 60);
      const seconds = totalSeconds % 60;

      timer.textContent = [
        String(hours).padStart(2, "0"),
        String(minutes).padStart(2, "0"),
        String(seconds).padStart(2, "0"),
      ].join(":");
    };

    updateTimer();
    setInterval(updateTimer, 1000);
  }

  const videoToggle = document.querySelector("[data-video-toggle]");
  const videoIcon = document.querySelector("[data-video-icon]");
  const selfVideo = document.querySelector("[data-self-video]");

  if (videoToggle && videoIcon && selfVideo) {
    videoToggle.addEventListener("click", () => {
      const isOff = videoToggle.getAttribute("aria-pressed") !== "true";

      videoToggle.setAttribute("aria-pressed", String(isOff));
      videoToggle.setAttribute(
        "aria-label",
        isOff ? "Включить камеру" : "Выключить камеру",
      );

      videoIcon.src = isOff
        ? "/static/img/icons/video_off.png"
        : "/static/img/icons/video_on.png";

      selfVideo.hidden = isOff;
    });
  }

  const microToggle = document.querySelector("[data-micro-toggle]");
  const microIcon = document.querySelector("[data-micro-icon]");

  if (microToggle && microIcon) {
    microToggle.addEventListener("click", () => {
      const isOff = microToggle.getAttribute("aria-pressed") !== "true";

      microToggle.setAttribute("aria-pressed", String(isOff));
      microToggle.setAttribute(
        "aria-label",
        isOff ? "Включить микрофон" : "Выключить микрофон",
      );

      microIcon.src = isOff
        ? "/static/img/icons/micro_off.png"
        : "/static/img/icons/micro_on.png";
    });
  }

  const chatToggle = document.querySelector("[data-chat-toggle]");
  const chatPanel = document.querySelector("[data-chat-panel]");

  if (chatToggle && chatPanel) {
    chatToggle.addEventListener("click", () => {
      chatPanel.hidden = !chatPanel.hidden;
      chatToggle.setAttribute("aria-expanded", String(!chatPanel.hidden));
    });
  }
});
