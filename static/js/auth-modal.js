(() => {
    document.addEventListener("DOMContentLoaded", () => {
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
                title: "СТАНЬ ЧАСТЬЮ АРКАНА",
                description:
                    "Особый доступ. Эксклюзивные предложения."
            }
        };

        const errorMessages = {
            name: {
                field: "first_name",
                message: "Введи своё имя."
            },
            phone: {
                field: "phone",
                message: "Введи корректный белорусский номер телефона."
            },
            phone_exists: {
                field: "phone",
                message: "Аккаунт с таким номером уже существует."
            },
            password_mismatch: {
                field: "password_confirm",
                message: "Пароли не совпадают. Проверь оба поля."
            },
            weak_password: {
                field: "password",
                message:
                    "Пароль слишком простой. Используй более сложный пароль."
            },
            terms: {
                field: "terms",
                message: "Необходимо согласиться с условиями использования."
            },
            registration_failed: {
                field: null,
                message:
                    "Не удалось создать аккаунт. Попробуй ещё раз."
            },
            invalid: {
                field: "password",
                message: "Неверный номер телефона или пароль."
            }
        };

        let previousFocus = null;

        function clearErrors(form) {
            if (!form) return;

            form.querySelectorAll(".auth-field input").forEach((input) => {
                input.classList.remove("is-invalid");
                input.removeAttribute("aria-invalid");
                input.removeAttribute("aria-describedby");
            });

            form.querySelectorAll(".auth-checkbox input").forEach((input) => {
                input.classList.remove("is-invalid");
                input.removeAttribute("aria-invalid");
                input.removeAttribute("aria-describedby");
            });

            form.querySelectorAll("[data-field-error]").forEach((error) => {
                error.remove();
            });

            const generalMessage = form.querySelector("[data-auth-message]");

            if (generalMessage) {
                generalMessage.textContent = "";
                generalMessage.hidden = true;
            }
        }

        function showError(form, errorCode) {
            const error = errorMessages[errorCode];

            if (!error || !form) return;

            const generalMessage = form.querySelector("[data-auth-message]");

            if (!error.field) {
                if (generalMessage) {
                    generalMessage.textContent = error.message;
                    generalMessage.hidden = false;
                }
                return;
            }

            const input = form.querySelector(
                `[name="${error.field}"]`
            );

            if (!input) {
                if (generalMessage) {
                    generalMessage.textContent = error.message;
                    generalMessage.hidden = false;
                }
                return;
            }

            input.classList.add("is-invalid");
            input.setAttribute("aria-invalid", "true");

            const errorElement = document.createElement("span");
            errorElement.className = "auth-field__error";
            errorElement.dataset.fieldError = "";
            errorElement.id = `auth-error-${error.field}`;
            errorElement.setAttribute("role", "alert");
            errorElement.textContent = error.message;

            input.setAttribute("aria-describedby", errorElement.id);

            if (input.type === "checkbox") {
                const label = input.closest(".auth-checkbox");
                label?.insertAdjacentElement("afterend", errorElement);
            } else {
                const label = input.closest(".auth-field");
                label?.appendChild(errorElement);
            }
        }

        function showForm(type) {
            const selectedType =
                type === "register" ? "register" : "login";

            forms.forEach((form) => {
                form.hidden = form.dataset.authForm !== selectedType;
            });

            const content = visualContent[selectedType];

            if (visualTitle) {
                visualTitle.textContent = content.title;
            }

            if (visualDescription) {
                visualDescription.textContent = content.description;
            }

            modal.dataset.activeForm = selectedType;
        }

        function openModal(type = "login", errorCode = null) {
            previousFocus = document.activeElement;

            const selectedType =
                type === "register" ? "register" : "login";

            showForm(selectedType);

            modal.classList.add("is-open");
            modal.setAttribute("aria-hidden", "false");
            document.body.style.overflow = "hidden";

            const activeForm = modal.querySelector(
                `[data-auth-form="${selectedType}"]`
            );

            if (errorCode) {
                showError(activeForm, errorCode);

                const error = errorMessages[errorCode];
                const errorInput = error?.field
                    ? activeForm?.querySelector(`[name="${error.field}"]`)
                    : null;

                requestAnimationFrame(() => {
                    if (errorInput) {
                        errorInput.focus();
                    } else {
                        activeForm
                            ?.querySelector("[data-auth-message]")
                            ?.focus();
                    }
                });
            } else {
                const firstInput = activeForm?.querySelector(
                    'input:not([type="checkbox"]):not([type="hidden"])'
                );

                if (firstInput) {
                    requestAnimationFrame(() => firstInput.focus());
                }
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
            const target = event.target;

            if (!(target instanceof Element)) return;

            const openButton = target.closest("[data-auth-open]");

            if (openButton) {
                event.preventDefault();
                openModal(openButton.dataset.authOpen);
                return;
            }

            const closeButton = target.closest("[data-auth-close]");

            if (closeButton && modal.contains(closeButton)) {
                event.preventDefault();
                closeModal();
                return;
            }

            const switchButton = target.closest("[data-auth-switch]");

            if (switchButton && modal.contains(switchButton)) {
                event.preventDefault();

                forms.forEach(clearErrors);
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
                input.classList.remove("is-invalid");
                input.removeAttribute("aria-invalid");

                const label = input.closest(".auth-field");
                label?.querySelector("[data-field-error]")?.remove();
            });

            input.addEventListener("focus", () => {
                if (!input.value) {
                    input.value = "+375 ";
                }
            });
        });

        forms.forEach((form) => {
            form.querySelectorAll("input").forEach((input) => {
                input.addEventListener("input", () => {
                    input.classList.remove("is-invalid");
                    input.removeAttribute("aria-invalid");

                    const label = input.closest(".auth-field");
                    label?.querySelector("[data-field-error]")?.remove();

                    const checkboxLabel = input.closest(".auth-checkbox");

                    if (checkboxLabel) {
                        checkboxLabel.parentElement
                            ?.querySelector("[data-field-error]")
                            ?.remove();
                    }

                    const message = form.querySelector("[data-auth-message]");

                    if (message) {
                        message.textContent = "";
                        message.hidden = true;
                    }
                });
            });
        });

        const params = new URLSearchParams(window.location.search);
        const authType = params.get("auth");
        const authError = params.get("auth_error");

        if (authType === "login" || authType === "register") {
            openModal(authType, authError);
        }
    });
})();
const authStorageKey = "arcana_auth_form_data";

function saveAuthFormData(form) {
    const data = {};

    form.querySelectorAll("input").forEach((input) => {
        if (!input.name || input.type === "password" ||
            input.type === "hidden" || input.type === "submit") {
            return;
        }

        data[input.name] = input.type === "checkbox"
            ? input.checked
            : input.value;
    });

    try {
        sessionStorage.setItem(
            authStorageKey,
            JSON.stringify({
                type: form.dataset.authForm,
                data
            })
        );
    } catch (error) {
        // Если хранилище недоступно, форма продолжит работать.
    }
}

function restoreAuthFormData() {
    const params = new URLSearchParams(window.location.search);

    if (!params.has("auth_error")) {
        return;
    }

    try {
        const saved = sessionStorage.getItem(authStorageKey);

        if (!saved) return;

        const parsed = JSON.parse(saved);
        const requestedType = params.get("auth");

        if (parsed.type !== requestedType) return;

        const form = modal.querySelector(
            `[data-auth-form="${requestedType}"]`
        );

        if (!form) return;

        Object.entries(parsed.data).forEach(([name, value]) => {
            const input = form.querySelector(`[name="${name}"]`);

            if (!input) return;

            if (input.type === "checkbox") {
                input.checked = Boolean(value);
            } else {
                input.value = value;
            }
        });

        sessionStorage.removeItem(authStorageKey);
    } catch (error) {
        sessionStorage.removeItem(authStorageKey);
    }
}

forms.forEach((form) => {
    form.addEventListener("submit", () => {
        saveAuthFormData(form);
    });
});

restoreAuthFormData();