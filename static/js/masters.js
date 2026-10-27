document.addEventListener('DOMContentLoaded', () => {
  // Мобильная панель фильтров
  const filterPanel = document.querySelector('#masters-filters');
  const filterToggle = document.querySelector('.masters-mobile-filter');

  if (filterPanel && filterToggle) {
    filterToggle.addEventListener('click', () => {
      const isOpen = filterPanel.classList.toggle('is-open');

      filterToggle.setAttribute('aria-expanded', String(isOpen));
      filterToggle.textContent = isOpen ? 'Скрыть фильтры' : 'Фильтры';
    });
  }
  

  // Избранное
  document.querySelectorAll('.master-card__favorite').forEach((button) => {
    button.addEventListener('click', () => {
      const isFavorite = button.getAttribute('aria-pressed') === 'true';

      button.setAttribute('aria-pressed', String(!isFavorite));

      const icon = button.querySelector('span');
      if (icon) {
        icon.textContent = isFavorite ? '♡' : '♥';
      }

      button.setAttribute(
        'aria-label',
        isFavorite ? 'Добавить в избранное' : 'Убрать из избранного'
      );
    });
  });

  const filterForm = document.querySelector('#masters-filter-form');

  if (filterForm) {
    const desktopQuery = window.matchMedia('(min-width: 769px)');
    let submitTimer;

    // На ПК применяем изменения автоматически.
    filterForm.querySelectorAll('input[type="checkbox"], input[type="radio"]')
      .forEach((input) => {
        input.addEventListener('change', () => {
          if (!desktopQuery.matches) return;

          clearTimeout(submitTimer);

          submitTimer = setTimeout(() => {
            filterForm.requestSubmit();
          }, 700);
        });
      });

    const sortSelect = document.querySelector(
  '.masters-sort__control select[name="sort"]'
);

    if (sortSelect) {
      sortSelect.addEventListener('change', () => {
        filterForm.requestSubmit();
      });
    }
  }

  // Иконка глаза сортировки
  const sortSelect = document.querySelector(
    '.masters-sort__control select[name="sort"]'
  );
  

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
