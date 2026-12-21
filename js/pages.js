/* Simple SMP — behaviour shared by the inner pages (How to Join, World, Rules):
   the Copy IP button, fireworks when it works, and a denser banner once the page scrolls.
   The homepage has its own controller (js/hero.js); this file is not used there. */
(function (ns) {
  'use strict';

  const COPIED_MS = 1800;
  const COPY_FAILED_MS = 5000;
  const ANNOUNCE_DELAY_MS = 60;
  const SCROLLED_AFTER_PX = 8;

  function legacyCopy(text) {
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.className = 'sr-only';
    document.body.append(field);
    field.select();
    field.setSelectionRange(0, field.value.length); // iOS ignores select() on readonly fields
    let didCopy = false;
    try {
      didCopy = document.execCommand('copy');
    } catch (error) {
      didCopy = false;
    }
    field.remove();
    return didCopy;
  }

  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (error) {
        // Permission denied or document not focused: try the older route.
      }
    }
    return legacyCopy(text);
  }

  /** Screen-reader announcements; clearing first makes a repeated message get read again. */
  function createAnnouncer(region) {
    let timer = 0;
    return (message) => {
      clearTimeout(timer);
      region.textContent = '';
      timer = setTimeout(() => { region.textContent = message; }, ANNOUNCE_DELAY_MS);
    };
  }

  function initCopyButton(button, announce, onCopied) {
    const label = button.querySelector('.copy-ip__label');
    const address = button.dataset.ip || '';
    const idleText = label.textContent;
    let resetTimer = 0;
    button.title = address;

    button.addEventListener('click', async () => {
      const didCopy = await copyText(address);
      clearTimeout(resetTimer);
      button.classList.toggle('is-copied', didCopy);
      label.textContent = didCopy ? 'Copied!' : 'Not copied';
      if (didCopy) onCopied();
      announce(didCopy ? `Server IP copied: ${address}` : `Could not copy. The server IP is ${address}`);
      resetTimer = setTimeout(() => {
        button.classList.remove('is-copied');
        label.textContent = idleText;
      }, didCopy ? COPIED_MS : COPY_FAILED_MS);
    });
  }

  function initPage() {
    const banner = document.querySelector('.menu-bar');
    const copyButton = document.querySelector('.copy-ip');
    const status = document.getElementById('copy-status');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const fireworks = ns.createFireworkFx(document.querySelector('.firework-fx'));

    if (copyButton && status) {
      initCopyButton(copyButton, createAnnouncer(status), () => {
        if (!reducedMotion.matches) fireworks.celebrate(copyButton.getBoundingClientRect());
      });
    }

    if (banner) {
      const update = () => banner.classList.toggle('is-scrolled', window.scrollY > SCROLLED_AFTER_PX);
      window.addEventListener('scroll', update, { passive: true });
      update();
    }

    window.addEventListener('resize', () => fireworks.cancel());
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPage, { once: true });
  } else {
    initPage();
  }
})(window.SimpleSMP = window.SimpleSMP || {});
