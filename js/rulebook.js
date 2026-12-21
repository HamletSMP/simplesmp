/* Simple SMP — the rulebook on the Rules page.
   Hover the book icon and it opens; click it and the full book appears over the page.
   Turn pages with the arrows (buttons or keys); close with the cross, Escape or a
   click outside the book. On phones the book shows one page at a time. */
(function () {
  'use strict';

  const SINGLE_PAGE_QUERY = '(max-width: 699px)';

  function initRulebook() {
    const icon = document.querySelector('.icon-book');
    const overlay = document.querySelector('.mcbook');
    if (!icon || !overlay) return;

    const book = overlay.querySelector('.mcbook__book');
    const pages = Array.from(overlay.querySelectorAll('.mc-page'));
    const previous = overlay.querySelector('.mcbook__arrow--prev');
    const next = overlay.querySelector('.mcbook__arrow--next');
    const close = overlay.querySelector('.mcbook__close');
    const controls = [previous, next, close];
    const singlePage = window.matchMedia(SINGLE_PAGE_QUERY);

    let first = 0; // index of the first page on show
    let isOpen = false;

    const step = () => (singlePage.matches ? 1 : 2);

    function show(index) {
      // Spreads always start on an even page when two pages are showing.
      first = Math.max(0, Math.min(pages.length - 1, index));
      if (!singlePage.matches) first -= first % 2;

      const visible = singlePage.matches ? [first] : [first, first + 1];
      pages.forEach((page, i) => {
        const isShown = visible.includes(i);
        page.classList.toggle('is-shown', isShown);
        page.setAttribute('aria-hidden', String(!isShown));
      });
      previous.disabled = first === 0;
      next.disabled = first + step() >= pages.length;
    }

    function turn(direction) {
      show(first + direction * step());
      // A disabled button cannot keep focus; hand it to the next control.
      if (document.activeElement && document.activeElement.disabled) close.focus({ preventScroll: true });
    }

    function open() {
      isOpen = true;
      overlay.hidden = false;
      document.documentElement.classList.add('has-book');
      show(0);
      void overlay.offsetWidth; // let the starting state paint so the fade and rise play
      overlay.classList.add('is-open');
      next.focus({ preventScroll: true });
    }

    function shut() {
      isOpen = false;
      overlay.classList.remove('is-open');
      overlay.hidden = true;
      document.documentElement.classList.remove('has-book');
      icon.focus({ preventScroll: true });
    }

    icon.addEventListener('click', open);
    close.addEventListener('click', shut);
    previous.addEventListener('click', () => turn(-1));
    next.addEventListener('click', () => turn(1));
    overlay.addEventListener('click', (event) => {
      if (!book.contains(event.target)) shut();
    });
    singlePage.addEventListener('change', () => show(first));

    document.addEventListener('keydown', (event) => {
      if (!isOpen || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        shut();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        turn(1);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        turn(-1);
      } else if (event.key === 'Tab') {
        // Keep keyboard focus inside the open book.
        const enabled = controls.filter((control) => !control.disabled);
        const index = enabled.indexOf(document.activeElement);
        const target = event.shiftKey
          ? enabled[(index <= 0 ? enabled.length : index) - 1]
          : enabled[(index + 1) % enabled.length];
        event.preventDefault();
        target.focus();
      }
    }, true);

    show(0);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initRulebook, { once: true });
  } else {
    initRulebook();
  }
})();
