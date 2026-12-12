// Мобільне меню барбершопу «Двір»: бургер → діагональна шторка.
(function () {
  const burger = document.querySelector('.burger');
  const menu = document.getElementById('site-menu');
  if (!burger || !menu) return;

  const desktop = window.matchMedia('(min-width: 1025px)');

  const isOpen = () => menu.classList.contains('is-open');

  function setOpen(open) {
    burger.setAttribute('aria-expanded', String(open));
    burger.setAttribute('aria-label', open ? 'Закрити меню' : 'Відкрити меню');
    menu.classList.toggle('is-open', open);
    document.body.classList.toggle('menu-open', open);
    menu.inert = !open;

    if (open) {
      menu.querySelector('a').focus({ preventScroll: true });
    } else if (menu.contains(document.activeElement)) {
      burger.focus({ preventScroll: true });
    }
  }

  burger.addEventListener('click', () => setOpen(!isOpen()));

  // клік по пункту — закриваємо меню, далі браузер сам прокручує до блоку
  menu.addEventListener('click', (e) => {
    if (e.target.closest('a')) setOpen(false);
  });

  document.addEventListener('keydown', (e) => {
    if (!isOpen()) return;

    if (e.key === 'Escape') {
      setOpen(false);
      return;
    }

    // Tab ходить по колу: хрестик → пункти меню → кнопка → хрестик
    if (e.key === 'Tab') {
      const items = [burger, ...menu.querySelectorAll('a')];
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  // повернули планшет або розтягнули вікно до десктопа — закриваємо меню
  desktop.addEventListener('change', (e) => {
    if (e.matches && isOpen()) setOpen(false);
  });
})();
