
document.addEventListener("DOMContentLoaded", () => {
    const profile = document.querySelector(".user-profile");
    const editButton = document.querySelector("[data-edit-profile]");
    const photoInput = document.querySelector("#user-photo");
    const photo = document.querySelector(".user-profile__photo");

    if (editButton && profile) {
        editButton.addEventListener("click", () => {
            const editing = profile.classList.toggle("is-editing");
            editButton.querySelector("span:first-child").textContent =
                editing ? "Скрыть редактирование" : "Редактировать профиль";

            profile.querySelectorAll(".user-contact input").forEach((input) => {
                input.readOnly = !editing;
            });
        });
    }

    if (photoInput && photo) {
        photoInput.addEventListener("change", () => {
            const file = photoInput.files && photoInput.files[0];
            if (!file) return;

            if (!file.type.startsWith("image/")) {
                alert("Выберите файл изображения.");
                photoInput.value = "";
                return;
            }

            photo.src = URL.createObjectURL(file);
        });
    }

    document.querySelectorAll(".user-sidebar__link").forEach((link) => {
        link.addEventListener("click", () => {
            document.querySelectorAll(".user-sidebar__link").forEach((item) => {
                item.classList.remove("is-active");
            });

            link.classList.add("is-active");
        });
    });
});
