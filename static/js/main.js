
document.addEventListener("DOMContentLoaded", () => {
    /* =====================================================
       МОБИЛЬНОЕ МЕНЮ
       ===================================================== */

    const menuToggle = document.querySelector("[data-menu-toggle]");
    const navigation = document.querySelector("[data-navigation]");

    if (menuToggle && navigation) {
        const closeMenu = () => {
            menuToggle.setAttribute("aria-expanded", "false");
            menuToggle.setAttribute("aria-label", "Открыть меню");
            navigation.classList.remove("is-open");
        };

        menuToggle.addEventListener("click", () => {
            const isOpen =
                menuToggle.getAttribute("aria-expanded") === "true";

            menuToggle.setAttribute("aria-expanded", String(!isOpen));
            menuToggle.setAttribute(
                "aria-label",
                isOpen ? "Открыть меню" : "Закрыть меню"
            );

            navigation.classList.toggle("is-open", !isOpen);
        });

        navigation.querySelectorAll("a").forEach((link) => {
            link.addEventListener("click", closeMenu);
        });

        window.addEventListener("resize", () => {
            if (window.innerWidth > 1024) {
                closeMenu();
            }
        });
    }

    /* =====================================================
       ПОИСК
       ===================================================== */

    const searchToggle = document.querySelector("[data-search-toggle]");
    const searchPanel = document.querySelector("[data-search-panel]");
    const searchInput = document.querySelector("[data-search-input]");

    if (searchToggle && searchPanel && searchInput) {
        const closeSearch = (restoreFocus = false) => {
            searchPanel.hidden = true;
            searchToggle.setAttribute("aria-expanded", "false");
            searchToggle.setAttribute("aria-label", "Открыть поиск");

            if (restoreFocus) {
                searchToggle.focus();
            }
        };

        const openSearch = () => {
            searchPanel.hidden = false;
            searchToggle.setAttribute("aria-expanded", "true");
            searchToggle.setAttribute("aria-label", "Закрыть поиск");

            requestAnimationFrame(() => {
                searchInput.focus();
            });
        };

        searchToggle.addEventListener("click", () => {
            const isOpen =
                searchToggle.getAttribute("aria-expanded") === "true";

            if (isOpen) {
                closeSearch();
            } else {
                closeProfileMenu();
                openSearch();
            }
        });

        searchPanel.addEventListener("click", (event) => {
            event.stopPropagation();
        });

        /* =================================================
           МЕНЮ ПРОФИЛЯ
           ================================================= */

        const accountMenu = document.querySelector("[data-account-menu]");
        const profileToggle = document.querySelector("[data-profile-toggle]");
        const profileDropdown = document.querySelector(
            "[data-profile-dropdown]"
        );

        const closeProfileMenu = (restoreFocus = false) => {
            if (!profileToggle || !profileDropdown) return;

            profileDropdown.hidden = true;
            profileToggle.setAttribute("aria-expanded", "false");

            if (restoreFocus) {
                profileToggle.focus();
            }
        };

        if (profileToggle && profileDropdown && accountMenu) {
            profileToggle.addEventListener("click", () => {
                const isOpen =
                    profileToggle.getAttribute("aria-expanded") === "true";

                if (isOpen) {
                    closeProfileMenu();
                } else {
                    closeSearch();
                    profileDropdown.hidden = false;
                    profileToggle.setAttribute("aria-expanded", "true");
                }
            });

            profileDropdown.addEventListener("click", (event) => {
                event.stopPropagation();
            });
        }

        document.addEventListener("click", (event) => {
            const target = event.target;

            if (!(target instanceof Node)) return;

            if (
                !searchPanel.contains(target) &&
                !searchToggle.contains(target)
            ) {
                closeSearch();
            }

            if (
                accountMenu &&
                !accountMenu.contains(target)
            ) {
                closeProfileMenu();
            }
        });

        document.addEventListener("keydown", (event) => {
            if (event.key !== "Escape") return;

            if (!searchPanel.hidden) {
                closeSearch(true);
            }

            if (
                profileDropdown &&
                !profileDropdown.hidden
            ) {
                closeProfileMenu(true);
            }
        });
    }

    /* =====================================================
       ПЕРЕДАЧА NEXT В ФОРМЫ АВТОРИЗАЦИИ
       ===================================================== */

    const authNextInputs = document.querySelectorAll("[data-auth-next]");
    const currentParams = new URLSearchParams(window.location.search);
    const requestedNext = currentParams.get("next");

    if (requestedNext) {
        authNextInputs.forEach((input) => {
            input.value = requestedNext;
        });
    }
});
