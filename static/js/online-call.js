document.addEventListener("DOMContentLoaded", () => {
  const staticUrl = (path) => `/static/${path}`;

  const timer = document.querySelector("[data-call-timer]");
  let timerInterval = null;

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
    timerInterval = window.setInterval(updateTimer, 1000);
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
        ? staticUrl("img/icons/video_off.png")
        : staticUrl("img/icons/video_on.png");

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
        ? staticUrl("img/icons/micro_off.png")
        : staticUrl("img/icons/micro_on.png");
    });
  }

  const chatToggle = document.querySelector("[data-chat-toggle]");
  const chatPanel = document.querySelector("[data-chat-panel]");
  const chatClose = document.querySelector("[data-chat-close]");
  const chatInput = document.querySelector("[data-chat-input]");

  function setChatOpen(isOpen) {
    if (!chatPanel || !chatToggle) return;

    chatPanel.hidden = !isOpen;
    chatPanel.setAttribute("aria-hidden", String(!isOpen));
    chatToggle.setAttribute("aria-expanded", String(isOpen));
    chatToggle.setAttribute(
      "aria-label",
      isOpen ? "Закрыть чат" : "Открыть чат",
    );

    if (isOpen) {
      chatInput?.focus();
    } else {
      chatToggle.focus();
    }
  }

  if (chatToggle && chatPanel) {
    setChatOpen(false);

    chatToggle.addEventListener("click", () => {
      setChatOpen(chatPanel.hidden);
    });

    chatClose?.addEventListener("click", () => {
      setChatOpen(false);
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !chatPanel.hidden) {
        setChatOpen(false);
      }
    });
  }

  const chatForm = document.querySelector("[data-chat-form]");
  const messages = document.querySelector("[data-chat-messages]");

  if (chatForm && chatInput && messages) {
    chatForm.addEventListener("submit", (event) => {
      event.preventDefault();

      const text = chatInput.value.trim();

      if (!text) return;

      const message = document.createElement("div");
      message.className = "online-call__message online-call__message--user";

      const author = document.createElement("span");
      author.className = "online-call__message-author";
      author.textContent = "Вы";

      const paragraph = document.createElement("p");
      paragraph.textContent = text;

      message.append(author, paragraph);
      messages.appendChild(message);

      chatInput.value = "";
      messages.scrollTop = messages.scrollHeight;
      chatInput.focus();
    });
  }

  window.addEventListener("pagehide", () => {
    if (timerInterval !== null) {
      window.clearInterval(timerInterval);
    }
  });
});
