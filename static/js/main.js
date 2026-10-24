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

    // Раскрытие поиска
    const searchToggle = document.querySelector("[data-search-toggle]");
    const searchForm = document.querySelector("[data-search-form]");
    const searchInput = document.querySelector("[data-search-input]");

    if (searchToggle && searchForm && searchInput) {
        searchToggle.addEventListener("click", () => {
            const isOpen =
                searchToggle.getAttribute("aria-expanded") === "true";

            searchToggle.setAttribute("aria-expanded", String(!isOpen));
            searchToggle.setAttribute(
                "aria-label",
                isOpen ? "Открыть поиск" : "Закрыть поиск"
            );

            searchForm.hidden = isOpen;

            if (!isOpen) {
                searchInput.focus();
            } else {
                searchInput.value = "";
            }
        });

        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape" && !searchForm.hidden) {
                searchForm.hidden = true;
                searchToggle.setAttribute("aria-expanded", "false");
                searchToggle.setAttribute("aria-label", "Открыть поиск");
                searchInput.value = "";
                searchToggle.focus();
            }
        });
    }
});