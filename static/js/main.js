
document.addEventListener("DOMContentLoaded", () => {
    // ==========================================
    // МОБИЛЬНОЕ МЕНЮ
    // ==========================================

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


    // ==========================================
    // ПОИСК ПОД ХЕДЕРОМ
    // ==========================================

    const searchToggle = document.querySelector("[data-search-toggle]");
    const searchPanel = document.querySelector("[data-search-panel]");
    const searchInput = document.querySelector("[data-search-input]");

    if (searchToggle && searchPanel && searchInput) {
        const closeSearch = () => {
            searchPanel.hidden = true;
            searchToggle.setAttribute("aria-expanded", "false");
            searchToggle.setAttribute("aria-label", "Открыть поиск");
            searchInput.value = "";
        };

        const openSearch = () => {
            searchPanel.hidden = false;
            searchToggle.setAttribute("aria-expanded", "true");
            searchToggle.setAttribute("aria-label", "Закрыть поиск");

            searchInput.focus();
        };

        searchToggle.addEventListener("click", () => {
            const isOpen =
                searchToggle.getAttribute("aria-expanded") === "true";

            if (isOpen) {
                closeSearch();
            } else {
                openSearch();
            }
        });

        document.addEventListener("click", (event) => {
            if (
                !searchPanel.hidden &&
                !searchPanel.contains(event.target) &&
                !searchToggle.contains(event.target)
            ) {
                closeSearch();
            }
        });

        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape" && !searchPanel.hidden) {
                closeSearch();
                searchToggle.focus();
            }
        });
    }


    // ==========================================
    // ВЫПАДАЮЩЕЕ МЕНЮ ПРОФИЛЯ
    // ==========================================

    const accountMenu = document.querySelector("[data-account-menu]");
    const profileToggle = document.querySelector("[data-profile-toggle]");
    const profileDropdown = document.querySelector("[data-profile-dropdown]");

    if (accountMenu && profileToggle && profileDropdown) {
        const closeProfileMenu = () => {
            profileDropdown.hidden = true;
            profileToggle.setAttribute("aria-expanded", "false");
            accountMenu.classList.remove("is-open");
        };

        const openProfileMenu = () => {
            profileDropdown.hidden = false;
            profileToggle.setAttribute("aria-expanded", "true");
            accountMenu.classList.add("is-open");
        };

        profileToggle.addEventListener("click", () => {
            const isOpen =
                profileToggle.getAttribute("aria-expanded") === "true";

            if (isOpen) {
                closeProfileMenu();
            } else {
                openProfileMenu();
            }
        });

        document.addEventListener("click", (event) => {
            if (!accountMenu.contains(event.target)) {
                closeProfileMenu();
            }
        });

        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape" && !profileDropdown.hidden) {
                closeProfileMenu();
                profileToggle.focus();
            }
        });
    }
});
