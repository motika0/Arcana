
(() => {
    const modal = document.querySelector("[data-auth-modal]");

    if (!modal) return;

    const forms = modal.querySelectorAll("[data-auth-form]");
    const visualTitle = modal.querySelector("[data-visual-title]");
    const visualDescription = modal.querySelector(
        "[data-visual-description]"
    );

    const visualContent = {
        login: {
            title: "ВОЙДИ В АККАУНТ И ПОГРУЗИСЬ В МИР ТАРО",
            description:
                "Открой для себя мир символов, интуиции и новых возможностей."
        },
        register: {
            title: "СИЛА ЧИСЛА АРКАНА",
            description:
                "Создай аккаунт и начни своё путешествие в мир Таро."
        }
    };

    let previousFocus = null;

    function showForm(type) {
        const selectedType = type === "register" ? "register" : "login";

        forms.forEach((form) => {
            form.hidden = form.dataset.authForm !== selectedType;
        });

        const content = visualContent[selectedType];

        visualTitle.textContent = content.title;
        visualDescription.textContent = content.description;
    }

    function openModal(type) {
        previousFocus = document.activeElement;

        showForm(type);

        modal.classList.add("is-open");
        modal.setAttribute("aria-hidden", "false");
        document.body.style.overflow = "hidden";

        const activeForm = modal.querySelector(
            `[data-auth-form="${type}"]`
        );

        const firstInput = activeForm?.querySelector("input");

        if (firstInput) {
            requestAnimationFrame(() => firstInput.focus());
        }
    }

    function closeModal() {
        modal.classList.remove("is-open");
        modal.setAttribute("aria-hidden", "true");
        document.body.style.overflow = "";

        if (previousFocus instanceof HTMLElement) {
            previousFocus.focus();
        }
    }

    document.addEventListener("click", (event) => {
        const openButton = event.target.closest("[data-auth-open]");

        if (openButton) {
            event.preventDefault();
            openModal(openButton.dataset.authOpen);
            return;
        }

        const closeButton = event.target.closest("[data-auth-close]");

        if (closeButton && modal.contains(closeButton)) {
            closeModal();
            return;
        }

        const switchButton = event.target.closest("[data-auth-switch]");

        if (switchButton && modal.contains(switchButton)) {
            showForm(switchButton.dataset.authSwitch);
        }
    });

    document.addEventListener("keydown", (event) => {
        if (
            event.key === "Escape" &&
            modal.classList.contains("is-open")
        ) {
            closeModal();
        }
    });


    function formatPhone(value) {
        let digits = value.replace(/\D/g, "");

        if (digits.startsWith("375")) {
            digits = digits.slice(3);
        } else if (digits.startsWith("80")) {
            digits = digits.slice(2);
        } else if (digits.startsWith("0")) {
            digits = digits.slice(1);
        }

        digits = digits.slice(0, 9);

        let result = "+375";

        if (digits.length > 0) {
            result += " (" + digits.slice(0, 2);

            if (digits.length >= 2) {
                result += ")";
            }
        }

        if (digits.length > 2) {
            result += " " + digits.slice(2, 5);
        }

        if (digits.length > 5) {
            result += "-" + digits.slice(5, 7);
        }

        if (digits.length > 7) {
            result += "-" + digits.slice(7, 9);
        }

        return result;
    }

    modal.querySelectorAll("[data-phone-input]").forEach((input) => {
        input.addEventListener("input", () => {
            input.value = formatPhone(input.value);
        });

        input.addEventListener("focus", () => {
            if (!input.value) {
                input.value = "+375 ";
            }
        });
    });

    modal.querySelectorAll(".auth-form").forEach((form) => {
        form.addEventListener("submit", (event) => {
            event.preventDefault();
        });
    });

    const params = new URLSearchParams(window.location.search);
    const authType = params.get("auth");

    if (authType === "login" || authType === "register") {
        openModal(authType);
    }
})();
