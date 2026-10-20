document.addEventListener('DOMContentLoaded', () => {
  const filterPanel = document.querySelector('#masters-filters');
  const filterToggle = document.querySelector('.masters-mobile-filter');
  if (filterPanel && filterToggle) {
    filterToggle.addEventListener('click', () => {
      const isOpen = filterPanel.classList.toggle('is-open');
      filterToggle.setAttribute('aria-expanded', String(isOpen));
      filterToggle.textContent = isOpen ? 'Скрыть фильтры' : 'Фильтры';
    });
  }

  document.querySelectorAll('.master-card__favorite').forEach((button) => {
    button.addEventListener('click', () => {
      const isFavorite = button.getAttribute('aria-pressed') === 'true';
      button.setAttribute('aria-pressed', String(!isFavorite));
      button.querySelector('span').textContent = isFavorite ? '♡' : '♥';
      button.setAttribute('aria-label', isFavorite ? 'Добавить в избранное' : 'Убрать из избранного');
    });
  });

  const filterForm = document.querySelector('#masters-filter-form');
  if (filterForm) {
    filterForm.querySelectorAll('input[type="radio"]').forEach((input) => {
      input.addEventListener('change', () => filterForm.requestSubmit());
    });
  }
});
