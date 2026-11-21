document.addEventListener('DOMContentLoaded', () => {
  // ------------------------------------------------------
  // Мобильная панель фильтров
  // ------------------------------------------------------

  const filterPanel = document.querySelector('#masters-filters');
  const filterToggle = document.querySelector('.masters-mobile-filter');

  if (filterPanel && filterToggle) {
    const toggleLabel = filterToggle.querySelector('span');

    filterToggle.addEventListener('click', () => {
      const isOpen = filterPanel.classList.toggle('is-open');

      filterToggle.setAttribute('aria-expanded', String(isOpen));
      if (toggleLabel) toggleLabel.textContent = isOpen ? 'Скрыть фильтры' : 'Фильтры';
    });
  }

  // ------------------------------------------------------
  // Избранное
  // ------------------------------------------------------

  const page = document.querySelector('.masters-page');
  const isAuthenticated = page && page.dataset.authenticated === 'true';
  const csrfToken =
    (page && page.querySelector('input[name="csrfmiddlewaretoken"]')?.value) || '';

  function renderFavorite(button, active) {
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute(
      'aria-label',
      active ? 'Убрать из избранного' : 'Добавить в избранное'
    );

    const icon = button.querySelector('span');
    if (icon) icon.textContent = active ? '♥' : '♡';
  }

  document.querySelectorAll('.master-card__favorite').forEach((button) => {
    button.addEventListener('click', async () => {
      // Без входа — на регистрацию
      if (!isAuthenticated) {
        window.location.href = '/?auth=register';
        return;
      }

      const url = button.dataset.url;
      if (!url) return;

      const wasActive = button.getAttribute('aria-pressed') === 'true';
      const body = new FormData();
      body.append('state', wasActive ? 'off' : 'on');

      button.disabled = true;

      try {
        const response = await fetch(url, {
          method: 'POST',
          body,
          credentials: 'same-origin',
          headers: {
            'X-CSRFToken': csrfToken,
            'X-Requested-With': 'XMLHttpRequest'
          }
        });

        if (response.status === 401) {
          window.location.href = '/?auth=register';
          return;
        }

        const result = await response.json().catch(() => ({}));

        if (response.ok && result.ok) {
          renderFavorite(button, result.favorited);
        } else {
          alert(result.error || 'Не удалось изменить избранное.');
        }
      } catch (error) {
        alert('Ошибка соединения. Попробуйте ещё раз.');
      } finally {
        button.disabled = false;
      }
    });
  });

  // ------------------------------------------------------
  // Фильтры и сортировка
  // ------------------------------------------------------

  const filterForm = document.querySelector('#masters-filter-form');
  const sortSelect = document.querySelector(
    '.masters-sort__control select[name="sort"]'
  );

  if (filterForm) {
    const desktopQuery = window.matchMedia('(min-width: 769px)');
    let submitTimer;

    // На ПК применяем изменения автоматически
    filterForm
      .querySelectorAll('input[type="checkbox"], input[type="radio"]')
      .forEach((input) => {
        input.addEventListener('change', () => {
          if (!desktopQuery.matches) return;

          clearTimeout(submitTimer);

          submitTimer = setTimeout(() => {
            filterForm.requestSubmit();
          }, 700);
        });
      });

    if (sortSelect) {
      sortSelect.addEventListener('change', () => {
        filterForm.requestSubmit();
      });
    }
  }

  // ------------------------------------------------------
  // Иконка глаза сортировки
  // ------------------------------------------------------

  const sortEye = document.querySelector('.masters-sort__eye');

  if (sortSelect && sortEye) {
    const openImage = sortEye.dataset.eyeOpen;
    const closedImage = sortEye.dataset.eyeClosed;

    sortEye.src = closedImage;

    sortSelect.addEventListener('focus', () => {
      sortEye.src = openImage;
    });

    sortSelect.addEventListener('mousedown', () => {
      sortEye.src = openImage;
    });

    sortSelect.addEventListener('change', () => {
      sortEye.src = closedImage;
    });

    sortSelect.addEventListener('blur', () => {
      sortEye.src = closedImage;
    });

    sortSelect.addEventListener('keydown', (event) => {
      if (
        event.key === 'ArrowDown' ||
        event.key === 'ArrowUp' ||
        event.key === 'Enter' ||
        event.key === ' '
      ) {
        sortEye.src = openImage;
      }

      if (event.key === 'Escape') {
        sortEye.src = closedImage;
      }
    });
  }
});