/* Simple SMP — dropdown menu in the top banner.
   Opens from the Menu button; closes on Escape, on choosing a link, on
   clicking elsewhere, or when keyboard focus leaves it. */
(function () {
  'use strict';

  const FOCUS_STEPS = { ArrowDown: 1, ArrowUp: -1 };
  const SPACE_KEYS = new Set([' ', 'Spacebar']);
  const SIDE_KEYS = new Set(['ArrowLeft', 'ArrowRight']);
  const TAP_CLICK_WINDOW_MS = 700;
  const STAGE = '.hero__stage';

  function initMenu() {
    const menu = document.querySelector('.menu');
    const button = menu && menu.querySelector('.menu__button');
    const panel = menu && menu.querySelector('.menu__panel');
    if (!button || !panel) return;

    const banner = menu.closest('.menu-bar');
    const links = Array.from(panel.querySelectorAll('a'));
    const isOpen = () => button.getAttribute('aria-expanded') === 'true';

    function setOpen(shouldOpen) {
      button.setAttribute('aria-expanded', String(shouldOpen));
      menu.classList.toggle('is-open', shouldOpen);
      if (banner) banner.classList.toggle('is-menu-open', shouldOpen);
    }

    function focusLink(index) {
      const wrapped = (index + links.length) % links.length;
      links[wrapped].focus();
    }

    button.addEventListener('click', () => setOpen(!isOpen()));
    links.forEach((link) => link.addEventListener('click', () => setOpen(false)));

    // Capture phase: while the menu is open it gets first say on keys, so the
    // arrows move through the links instead of setting off the hero explosion.
    document.addEventListener('keydown', (event) => {
      if (!isOpen() || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target : null;

      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        button.focus();
      } else if (event.key in FOCUS_STEPS) {
        event.preventDefault();
        const current = links.indexOf(document.activeElement);
        const step = FOCUS_STEPS[event.key];
        focusLink(current === -1 ? (step > 0 ? 0 : -1) : current + step);
      } else if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        focusLink(event.key === 'Home' ? 0 : -1);
      } else if (SIDE_KEYS.has(event.key)) {
        event.preventDefault(); // keep the photo still while the menu is open
      } else if (SPACE_KEYS.has(event.key) && !(target && target.closest('a, button'))) {
        event.preventDefault(); // not on a control: do nothing rather than blow up the photo
      }
    }, true);

    // Pressing anywhere else closes the menu. On the photo it only closes the
    // menu: the press is swallowed so it does not also change the photo.
    let swallowStageClickUntil = 0;
    const isOutside = (target) => !(target instanceof Element && menu.contains(target));
    const isOnStage = (target) => target instanceof Element && Boolean(target.closest(STAGE));

    document.addEventListener('click', (event) => {
      const isTapAfterClose = performance.now() < swallowStageClickUntil;
      swallowStageClickUntil = 0;
      if (isOpen() && isOutside(event.target)) {
        setOpen(false);
        if (isOnStage(event.target)) event.stopPropagation();
      } else if (isTapAfterClose && isOnStage(event.target)) {
        event.stopPropagation();
      }
    }, true);

    // Touch: a tap or swipe on the photo ends here, before the hero sees it.
    document.addEventListener('touchend', (event) => {
      if (!isOpen() || !isOnStage(event.target)) return;
      setOpen(false);
      event.stopPropagation();
      swallowStageClickUntil = performance.now() + TAP_CLICK_WINDOW_MS;
    }, true);

    // iOS does not send clicks for taps on plain areas such as the banner or ticker.
    document.addEventListener('pointerdown', (event) => {
      if (isOpen() && isOutside(event.target) && !isOnStage(event.target)) setOpen(false);
    }, true);

    menu.addEventListener('focusout', (event) => {
      const next = event.relatedTarget;
      if (isOpen() && next instanceof Element && !menu.contains(next)) setOpen(false);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initMenu, { once: true });
  } else {
    initMenu();
  }
})();
