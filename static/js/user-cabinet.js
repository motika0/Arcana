document.addEventListener("DOMContentLoaded", () => {
    const csrfToken = () =>
        document.querySelector('input[name="csrfmiddlewaretoken"]')?.value || "";

    async function postForm(url, body) {
        try {
            const response = await fetch(url, {
                method: "POST",
                body,
                credentials: "same-origin",
                headers: {
                    "X-CSRFToken": csrfToken(),
                    "X-Requested-With": "XMLHttpRequest"
                }
            });
            const data = await response.json().catch(() => ({}));

            return { ok: response.ok && data.ok !== false, data };
        } catch (error) {
            return {
                ok: false,
                data: { error: "Ошибка соединения. Попробуйте ещё раз." }
            };
        }
    }

    function showStatus(element, text, isError = false) {
        if (!element) return;
        element.textContent = text || "";
        element.classList.toggle("is-error", Boolean(isError));
    }

    // ------------------------------------------------------
    // Навигация слева
    // ------------------------------------------------------

    document.querySelectorAll(".user-sidebar__link").forEach((link) => {
        link.addEventListener("click", () => {
            document.querySelectorAll(".user-sidebar__link").forEach((item) => {
                item.classList.remove("is-active");
            });

            link.classList.add("is-active");
        });
    });

    // ------------------------------------------------------
    // Профиль: редактирование прямо в полях
    // ------------------------------------------------------

    const profileSection = document.querySelector(".user-profile");
    const profileForm = document.querySelector("[data-profile-form]");
    const editButton = document.querySelector("[data-edit-profile]");
    const editLabel = document.querySelector("[data-edit-label]");
    const photoInput = document.querySelector("#user-photo");
    const photoImage = document.querySelector(".user-profile__photo");
    const profileStatus = document.querySelector("[data-profile-status]");

    if (profileSection && profileForm && editButton) {
        const fields = [...profileForm.querySelectorAll("[data-profile-field]")];
        const initialValues = new Map(fields.map((field) => [field, field.value]));
        const initialPhoto = photoImage ? photoImage.getAttribute("src") : "";

        let editing = false;
        let photoChanged = false;

        const isDirty = () =>
            photoChanged ||
            fields.some((field) => field.value !== initialValues.get(field));

        function updateButton() {
            const dirty = isDirty();

            editButton.classList.toggle("is-save", dirty);

            if (dirty) {
                editLabel.textContent = "Сохранить";
            } else {
                editLabel.textContent = editing ? "Отменить" : "Редактировать профиль";
            }
        }

        function setEditing(next) {
            editing = next;
            profileSection.classList.toggle("is-editing", editing);
            fields.forEach((field) => {
                field.readOnly = !editing;
            });

            if (!editing) {
                fields.forEach((field) => {
                    field.value = initialValues.get(field);
                });

                if (photoInput) photoInput.value = "";
                if (photoImage) photoImage.setAttribute("src", initialPhoto);
                photoChanged = false;
                showStatus(profileStatus, "");
            } else {
                fields[0]?.focus();
            }

            updateButton();
        }

        fields.forEach((field) => {
            field.addEventListener("input", updateButton);
        });

        photoInput?.addEventListener("change", () => {
            const file = photoInput.files && photoInput.files[0];
            if (!file) return;

            if (!file.type.startsWith("image/")) {
                showStatus(profileStatus, "Выберите файл изображения.", true);
                photoInput.value = "";
                return;
            }

            if (file.size > 5 * 1024 * 1024) {
                showStatus(profileStatus, "Фото должно быть не больше 5 МБ.", true);
                photoInput.value = "";
                return;
            }

            if (photoImage) photoImage.src = URL.createObjectURL(file);
            photoChanged = true;

            if (!editing) {
                editing = true;
                profileSection.classList.add("is-editing");
                fields.forEach((field) => {
                    field.readOnly = false;
                });
            }

            showStatus(profileStatus, "");
            updateButton();
        });

        async function saveProfile() {
            editButton.disabled = true;
            showStatus(profileStatus, "Сохраняем…");

            const { ok, data } = await postForm(
                profileForm.action,
                new FormData(profileForm)
            );

            if (ok) {
                showStatus(profileStatus, "Изменения сохранены.");
                setTimeout(() => window.location.reload(), 500);
                return;
            }

            showStatus(profileStatus, data.error || "Не удалось сохранить.", true);
            editButton.disabled = false;
        }

        editButton.addEventListener("click", () => {
            if (isDirty()) {
                saveProfile();
            } else {
                setEditing(!editing);
            }
        });

        profileForm.addEventListener("submit", (event) => {
            event.preventDefault();
            if (isDirty()) saveProfile();
        });
    }

    // ------------------------------------------------------
    // Списки: «Все избранные» / «Все записи»
    // ------------------------------------------------------

    const VISIBLE_LIMIT = 3;

    function refreshList(name) {
        const list = document.querySelector(`[data-list="${name}"]`);
        const toggle = document.querySelector(`[data-list-toggle="${name}"]`);
        const empty = document.querySelector(`[data-list-empty="${name}"]`);
        if (!list) return;

        const count = list.querySelectorAll("[data-list-item]").length;

        if (toggle) {
            toggle.hidden = count <= VISIBLE_LIMIT;

            if (count <= VISIBLE_LIMIT && list.classList.contains("is-expanded")) {
                list.classList.remove("is-expanded");
                toggle.setAttribute("aria-expanded", "false");
                const label = toggle.querySelector("[data-toggle-label]");
                if (label) label.textContent = toggle.dataset.collapsedLabel;
            }
        }

        if (empty) empty.hidden = count > 0;
    }

    document.querySelectorAll("[data-list-toggle]").forEach((button) => {
        const name = button.dataset.listToggle;
        const list = document.querySelector(`[data-list="${name}"]`);
        const label = button.querySelector("[data-toggle-label]");
        if (!list) return;

        button.addEventListener("click", () => {
            const expanded = list.classList.toggle("is-expanded");

            button.setAttribute("aria-expanded", String(expanded));
            if (label) {
                label.textContent = expanded
                    ? button.dataset.expandedLabel
                    : button.dataset.collapsedLabel;
            }
        });
    });

    // ------------------------------------------------------
    // Избранное: убрать таролога из списка
    // ------------------------------------------------------

    const favoritesList = document.querySelector('[data-list="favorites"]');
    const favoritesStatus = document.querySelector("[data-favorites-status]");
    const favoritesCount = document.querySelector("[data-favorites-count]");

    favoritesList?.addEventListener("click", async (event) => {
        const button = event.target.closest("[data-favorite-remove]");
        if (!button) return;

        const card = button.closest("[data-list-item]");
        if (!card) return;

        button.disabled = true;
        showStatus(favoritesStatus, "");

        const body = new FormData();
        body.append("state", "off");

        const { ok, data } = await postForm(card.dataset.removeUrl, body);

        if (!ok) {
            button.disabled = false;
            showStatus(
                favoritesStatus,
                data.error || "Не удалось убрать из избранного.",
                true
            );
            return;
        }

        card.remove();

        if (favoritesCount) {
            favoritesCount.textContent = String(
                typeof data.count === "number"
                    ? data.count
                    : favoritesList.querySelectorAll("[data-list-item]").length
            );
        }

        refreshList("favorites");
    });

    // ------------------------------------------------------
    // Настройки аккаунта: пароль и удаление
    // ------------------------------------------------------

    const settings = document.querySelector("[data-settings]");

    if (settings) {
        let mode = null;

        function setMode(next) {
            mode = mode === next ? null : next;

            settings.querySelectorAll("[data-settings-mode]").forEach((button) => {
                const active = button.dataset.settingsMode === mode;

                button.classList.toggle("is-active", active);
                button.classList.toggle("is-dimmed", mode !== null && !active);
                button.setAttribute("aria-expanded", String(active));
            });

            settings.querySelectorAll("[data-settings-panel]").forEach((panel) => {
                panel.hidden = panel.dataset.settingsPanel !== mode;
            });
        }

        // Делегирование: работает, даже если кнопки перерисуются
        settings.addEventListener("click", (event) => {
            const button = event.target.closest("[data-settings-mode]");
            if (!button || !settings.contains(button)) return;

            event.preventDefault();
            setMode(button.dataset.settingsMode);
        });

        settings.querySelectorAll("[data-settings-form]").forEach((form) => {
            const status = form.querySelector("[data-form-status]");
            const submit = form.querySelector('button[type="submit"]');

            form.addEventListener("submit", async (event) => {
                event.preventDefault();

                if (form.dataset.confirmFields) {
                    const [first, second] = form.dataset.confirmFields.split(",");

                    if (form.elements[first].value !== form.elements[second].value) {
                        showStatus(status, "Пароли не совпадают.", true);
                        return;
                    }
                }

                if (submit) submit.disabled = true;
                showStatus(status, "Отправляем…");

                const { ok, data } = await postForm(form.action, new FormData(form));

                if (ok) {
                    if (data.redirect) {
                        window.location.href = data.redirect;
                        return;
                    }

                    form.reset();
                    showStatus(status, data.message || "Готово.");
                } else {
                    showStatus(status, data.error || "Не удалось выполнить действие.", true);
                }

                if (submit) submit.disabled = false;
            });
        });
    }
});