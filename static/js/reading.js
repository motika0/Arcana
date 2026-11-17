document.addEventListener("DOMContentLoaded", () => {
    const form = document.querySelector("[data-question-form]");
    if (!form) return;

    const input = form.querySelector("[data-question-input]");
    const counter = form.querySelector("[data-question-counter]");
    const submit = form.querySelector("[data-question-submit]");
    if (!input) return;

    const max = Number(input.getAttribute("maxlength")) || 150;

    function sync() {
        if (/[\r\n]/.test(input.value)) {
            input.value = input.value.replace(/[\r\n]+/g, " ");
        }

        if (counter) counter.textContent = `${input.value.length}/${max}`;
        if (submit) submit.disabled = input.value.trim().length === 0;

        input.style.height = "auto";
        input.style.height = `${input.scrollHeight}px`;
    }

    input.addEventListener("input", sync);

    input.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            if (input.value.trim()) form.requestSubmit();
        }
    });

    form.addEventListener("submit", () => {
        if (submit) submit.disabled = true;
    });

    sync();
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
});