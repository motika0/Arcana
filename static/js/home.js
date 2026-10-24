document.addEventListener("DOMContentLoaded", () => {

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

            if (eye) {
                const src = eye.getAttribute("src");

                if (src) {
                    eye.setAttribute(
                        "src",
                        open
                            ? src.replace("eye-closed.png", "eye-open.png")
                            : src.replace("eye-open.png", "eye-closed.png")
                    );
                }
            }
        };

        items.forEach((item) => {
            const button = item.querySelector(".advantage__toggle");
            setItemState(
                item,
                button?.getAttribute("aria-expanded") === "true"
            );
        });

        accordion.querySelectorAll(".advantage__toggle").forEach((button) => {
            button.addEventListener("click", () => {
                const item = button.closest(".advantage");
                if (!item) return;

                const wasOpen =
                    button.getAttribute("aria-expanded") === "true";

                items.forEach((entry) => setItemState(entry, false));

                if (!wasOpen) {
                    setItemState(item, true);
                }
            });
        });
    }

    document.querySelectorAll("[data-favorite]").forEach((button) => {
        button.addEventListener("click", () => {
            const active = button.classList.toggle("is-active");

            button.setAttribute("aria-pressed", String(active));
            button.setAttribute(
                "aria-label",
                active
                    ? "Убрать из избранного"
                    : "Добавить в избранное"
            );
        });
    });

    const track = document.querySelector("[data-carousel-track]");
    const prev = document.querySelector("[data-carousel-prev]");
    const next = document.querySelector("[data-carousel-next]");

    if (track && prev && next) {
        const getScrollDistance = () => {
            const card = track.querySelector(".reader-card");

            if (!card) {
                return track.clientWidth * 0.8;
            }

            const styles = window.getComputedStyle(track);
            const gap =
                parseFloat(styles.columnGap || styles.gap) || 16;

            return card.getBoundingClientRect().width + gap;
        };

        prev.addEventListener("click", () => {
            track.scrollBy({
                left: -getScrollDistance(),
                behavior: "smooth"
            });
        });

        next.addEventListener("click", () => {
            track.scrollBy({
                left: getScrollDistance(),
                behavior: "smooth"
            });
        });
    }
});