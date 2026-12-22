/* Simple SMP — hero controller: photo cycle, the word, input, Copy IP (button and ticker), sound toggle. */
(function (ns) {
  'use strict';

  const TRANSITION_MS = 800;
  const SHAKE_MS = 300;
  const WORD_OUT_MS = 280;
  const CROSSFADE_MS = 220;
  const COPIED_MS = 1800;
  const COPY_FAILED_MS = 5000;
  const TICKER_COPIED_MS = 1200;
  const IP_SHINE_MS = 1000; // matches ip-shine in css/pages.css
  const IP_BUBBLES = 8; // each one is placed in css/pages.css
  const TICKER_CHECK_MS = 250;
  const TICKER_ITEM = '.ticker__group > span';
  const SWIPE_MIN_PX = 24;
  const FONT_WAIT_MS = 2500;
  const ANNOUNCE_DELAY_MS = 60;
  const WORD_FONT = '800 48px "Red Hat Display"';
  const rand = (min, max) => min + Math.random() * (max - min);

  /**
   * Reads order and word from a photo's filename, so "1-Explore.webp" and
   * "Explore-1.webp" both give { order: 1, word: "Explore" }.
   * @param {HTMLImageElement} img
   * @returns {{ img: HTMLImageElement, order: number, word: string }}
   */
  function describeSlide(img) {
    const file = decodeURIComponent(img.getAttribute('src') || '').split('/').pop() || '';
    const name = file.replace(/\.[a-z0-9]+$/i, '');
    const number = parseInt((name.match(/\d+/) || [''])[0], 10);
    const letters = name.replace(/[^a-z]/gi, '');
    return {
      img,
      order: Number.isFinite(number) ? number : Number.MAX_SAFE_INTEGER,
      word: letters.charAt(0).toUpperCase() + letters.slice(1).toLowerCase()
    };
  }

  /** Resolves once the image can be painted without a decode hitch. */
  function whenImageReady(img) {
    const loaded = img.complete && img.naturalWidth > 0
      ? Promise.resolve()
      : new Promise((resolve, reject) => {
        img.addEventListener('load', resolve, { once: true });
        img.addEventListener('error', () => reject(new Error(`Could not load ${img.getAttribute('src')}`)), { once: true });
      });
    // decode() can reject for an image that still displays fine; loading is what matters.
    return loaded.then(() => (img.decode ? img.decode().catch(() => undefined) : undefined));
  }

  function whenWordFontReady() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    const timeout = new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS));
    return Promise.race([document.fonts.load(WORD_FONT).catch(() => undefined), timeout]);
  }

  /** The word colours listed in css/hero.css (--word-colors), in order. */
  function readWordColors() {
    return getComputedStyle(document.documentElement)
      .getPropertyValue('--word-colors')
      .split(',')
      .map((color) => color.trim())
      .filter(Boolean);
  }

  /** One span per letter, so the explosion can throw each letter its own way. */
  function buildWord(text, color, shouldFadeIn) {
    const word = document.createElement('div');
    word.className = shouldFadeIn ? 'word is-in' : 'word';
    if (color) word.style.setProperty('color', color);
    Array.from(text).forEach((character) => {
      const letter = document.createElement('span');
      letter.className = 'letter';
      letter.textContent = character;
      word.append(letter);
    });
    return word;
  }

  /** Throws each letter of the current word away from the blast point. */
  function blastWord(word, originClientX, originClientY, reach) {
    Array.from(word.children).forEach((letter) => {
      const box = letter.getBoundingClientRect();
      const dx = box.left + box.width / 2 - originClientX;
      const dy = box.top + box.height / 2 - originClientY;
      const length = Math.hypot(dx, dy) || 1;
      const throwDistance = reach * rand(0.35, 0.6);
      letter.style.setProperty('--blast-x', `${Math.round((dx / length) * throwDistance)}px`);
      letter.style.setProperty('--blast-y', `${Math.round((dy / length) * throwDistance - reach * 0.12)}px`);
      letter.style.setProperty('--blast-rot', `${Math.round(rand(-80, 80))}deg`);
    });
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

  /** @param {() => void} [onCopied] runs after each successful copy */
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
      if (didCopy && onCopied) onCopied();
      announce(didCopy ? `Server IP copied: ${address}` : `Could not copy. The server IP is ${address}`);
      resetTimer = setTimeout(() => {
        button.classList.remove('is-copied');
        label.textContent = idleText;
      }, didCopy ? COPIED_MS : COPY_FAILED_MS);
    });
  }

  /**
   * The addresses inside the How to Join steps: bubbles rise on hover (CSS), and
   * a copied address gets a one-second multicolour shine. It then says "copied!"
   * until a different address is copied.
   * @param {() => void} onCopied runs after each successful copy
   * @returns {(address: string) => void} call when an address is copied elsewhere on the page
   */
  function initIpLinks(buttons, announce, onCopied) {
    const links = buttons.map((button) => ({
      button,
      address: button.dataset.ip || '',
      text: button.querySelector('.ip-link__text'),
      isCopied: false,
      timer: 0
    }));

    const showText = (link) => { link.text.textContent = link.isCopied ? 'copied!' : link.address; };

    /** Only one address can be on the clipboard, so any other link goes back to showing its own. */
    function releaseOthers(address) {
      links.filter((link) => link.isCopied && link.address !== address).forEach((link) => {
        link.isCopied = false;
        clearTimeout(link.timer);
        link.button.classList.remove('is-shining');
        showText(link);
      });
    }

    links.forEach((link) => {
      const { button, address } = link;
      const bubbles = document.createElement('span');
      bubbles.className = 'ip-link__bubbles';
      bubbles.setAttribute('aria-hidden', 'true');
      bubbles.append(...Array.from({ length: IP_BUBBLES }, () => document.createElement('i')));
      button.append(bubbles);

      button.addEventListener('click', async () => {
        const didCopy = await copyText(address);
        clearTimeout(link.timer);
        button.classList.remove('is-shining');
        announce(didCopy ? `Server IP copied: ${address}` : `Could not copy. The server IP is ${address}`);
        if (!didCopy) {
          link.text.textContent = 'not copied';
          link.timer = setTimeout(() => showText(link), COPY_FAILED_MS);
          return;
        }
        releaseOthers(address);
        link.isCopied = true;
        showText(link);
        void button.offsetWidth; // restart the shine if it was still running
        button.classList.add('is-shining');
        link.timer = setTimeout(() => button.classList.remove('is-shining'), IP_SHINE_MS);
        onCopied();
      });
    });

    return releaseOthers;
  }

  /**
   * Clicking any item in the bottom strip copies the address. That item then
   * says "copied!" until it has scrolled off the screen.
   */
  function initTickerCopy(ticker, address, announce, onCopied) {
    const track = ticker.querySelector('.ticker__track');
    let markedPairs = []; // each entry: the clicked item plus its twin in the other copy of the strip
    let checkTimer = 0;

    const isScrolling = () => Boolean(track) && getComputedStyle(track).animationName !== 'none';

    function isOnScreen(item) {
      if (!item.isConnected) return false;
      const box = item.getBoundingClientRect();
      return box.right > 0 && box.left < window.innerWidth;
    }

    /** The same item in the other copy of the strip: it takes this one's place when the loop wraps. */
    function findTwins(item) {
      const index = Array.from(item.parentElement.children).indexOf(item);
      return Array.from(ticker.querySelectorAll('.ticker__group'))
        .filter((group) => group !== item.parentElement)
        .map((group) => group.children[index])
        .filter(Boolean);
    }

    function reserve(item) {
      item.dataset.idleText = item.textContent;
      // Hold the width so the strip does not jump when the text is swapped.
      item.style.setProperty('min-width', `${item.getBoundingClientRect().width}px`);
    }

    function restore(item) {
      if (!item.dataset.idleText) return;
      item.textContent = item.dataset.idleText;
      delete item.dataset.idleText;
      item.classList.remove('is-copied');
      item.style.removeProperty('min-width');
    }

    function releaseScrolledAway() {
      const gone = markedPairs.filter((pair) => !pair.some(isOnScreen));
      gone.forEach((pair) => pair.forEach(restore));
      markedPairs = markedPairs.filter((pair) => !gone.includes(pair));
      if (!markedPairs.length) {
        clearInterval(checkTimer);
        checkTimer = 0;
      }
    }

    ticker.addEventListener('click', async (event) => {
      const item = event.target instanceof Element ? event.target.closest(TICKER_ITEM) : null;
      if (!item) return;

      // Reserve before the copy starts, so a double click cannot mark an item twice.
      const pair = item.dataset.idleText ? [] : [item, ...findTwins(item)];
      pair.forEach(reserve);

      const didCopy = await copyText(address);
      announce(didCopy ? `Server IP copied: ${address}` : `Could not copy. The server IP is ${address}`);
      if (didCopy) onCopied();
      if (!pair.length) return; // already marked: copied again, nothing to change

      pair.forEach((marked) => {
        marked.textContent = didCopy ? 'copied!' : 'not copied';
        marked.classList.toggle('is-copied', didCopy);
      });

      if (!isScrolling()) {
        // Reduced motion: the strip stands still, so put the text back after a moment instead.
        setTimeout(() => pair.forEach(restore), TICKER_COPIED_MS);
        return;
      }
      markedPairs = [...markedPairs, pair];
      if (!checkTimer) checkTimer = setInterval(releaseScrolledAway, TICKER_CHECK_MS);
    });
  }

  function initSoundToggle(button, sound) {
    if (!sound.isSupported) {
      button.hidden = true;
      return;
    }
    button.addEventListener('click', () => {
      const isOn = sound.setEnabled(button.getAttribute('aria-pressed') !== 'true');
      button.setAttribute('aria-pressed', String(isOn));
      button.title = `Explosion sound: ${isOn ? 'on' : 'off'}`;
    });
  }

  function initHero() {
    const stage = document.querySelector('.hero__stage');
    const shaker = stage.querySelector('.hero__shaker');
    const wordStage = stage.querySelector('.word-stage');
    const blastStage = stage.querySelector('.word-stage--blast');
    const status = document.getElementById('hero-status');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    const slides = Array.from(stage.querySelectorAll('.slide'))
      .map(describeSlide)
      .sort((a, b) => a.order - b.order);
    const readySlides = new Set();
    const sound = ns.createBoomSound();
    const fx = ns.createExplosionFx({
      wreckCanvas: stage.querySelector('.hero__wreck'),
      fxCanvas: stage.querySelector('.hero__fx')
    });

    let currentIndex = 0;
    let isBusy = true; // unlocked once the first photo and word are showing
    let currentWord = null;
    const wordColors = readWordColors();
    let wordsShown = 0; // each new word takes the next colour, whichever photo it is on

    const announce = createAnnouncer(status);

    function showSlide(index) {
      slides.forEach((slide, i) => {
        // The outgoing photo stays opaque underneath so a crossfade never dips to the background.
        slide.img.classList.toggle('is-leaving', i === currentIndex && i !== index);
        slide.img.classList.toggle('is-current', i === index);
      });
      const leaving = slides[currentIndex].img;
      setTimeout(() => leaving.classList.remove('is-leaving'), CROSSFADE_MS);
      currentIndex = index;
      announce(`${slides[index].word}. ${slides[index].img.alt}. Photo ${index + 1} of ${slides.length}.`);
    }

    function showWord(index, shouldFadeIn) {
      const color = wordColors.length ? wordColors[wordsShown % wordColors.length] : '';
      wordsShown += 1;
      currentWord = buildWord(slides[index].word, color, shouldFadeIn);
      wordStage.append(currentWord);
    }

    /** Takes the current word off the photo: 'is-out' fades it, 'is-blasted' throws its letters. */
    function retireWord(exitClass, afterMs) {
      const word = currentWord;
      currentWord = null;
      if (!word) return;
      word.classList.remove('is-in');
      word.classList.add(exitClass);
      setTimeout(() => word.remove(), afterMs);
    }

    function crossfadeTo(index) {
      retireWord('is-out', CROSSFADE_MS);
      showSlide(index);
      showWord(index, true);
      setTimeout(() => { isBusy = false; }, CROSSFADE_MS);
    }

    function explodeTo(index, clientX, clientY) {
      const box = shaker.getBoundingClientRect();
      const didStart = fx && fx.play({
        image: slides[currentIndex].img,
        originX: clientX - box.left,
        originY: clientY - box.top,
        duration: TRANSITION_MS
      });
      if (!didStart) {
        crossfadeTo(index);
        return;
      }

      sound.play();
      // The old photo now lives on the canvas, so the new one can go underneath.
      showSlide(index);

      shaker.classList.remove('is-shaking');
      void shaker.offsetWidth; // restart the shake if it was mid-flight
      shaker.classList.add('is-shaking');
      setTimeout(() => shaker.classList.remove('is-shaking'), SHAKE_MS);

      // The old word goes above the smoke and is thrown clear; the new word is
      // already on its photo underneath, and shows as the blocks are knocked out.
      if (currentWord) {
        blastWord(currentWord, clientX, clientY, Math.min(box.width, box.height));
        blastStage.append(currentWord);
      }
      retireWord('is-blasted', WORD_OUT_MS);
      showWord(index, false);
      setTimeout(() => { isBusy = false; }, TRANSITION_MS); // locked until the smoke has cleared
    }

    /** @param {{ x: number, y: number }} [point] viewport position of the blast; defaults to the word. */
    function advance(point) {
      const nextIndex = (currentIndex + 1) % slides.length;
      if (isBusy || !readySlides.has(nextIndex)) return;
      isBusy = true;

      if (reducedMotion.matches) {
        crossfadeTo(nextIndex);
        return;
      }
      const box = stage.getBoundingClientRect();
      const origin = point || { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      explodeTo(nextIndex, origin.x, origin.y);
    }

    stage.addEventListener('click', (event) => {
      advance({ x: event.clientX, y: event.clientY });
    });

    document.addEventListener('keydown', (event) => {
      if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const activate = event.target === stage && ['Enter', ' ', 'Spacebar'].includes(event.key);
      const sideways = ['ArrowRight', 'ArrowLeft'].includes(event.key) &&
        (event.target === stage || event.target === document.body);
      if (!(activate || sideways) || stage.getBoundingClientRect().bottom <= 0) return;
      event.preventDefault();
      advance();
    });

    let touchStart = null;
    stage.addEventListener('touchstart', (event) => {
      const touch = event.changedTouches[0];
      touchStart = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
    }, { passive: true });
    stage.addEventListener('touchend', (event) => {
      if (!touchStart) return;
      const touch = event.changedTouches[0];
      const dx = Math.abs(touch.clientX - touchStart.x);
      const dy = Math.abs(touch.clientY - touchStart.y);
      touchStart = null;
      // Taps arrive as clicks; only real swipes are handled here.
      if (dx >= SWIPE_MIN_PX && dx > dy) advance({ x: touch.clientX, y: touch.clientY });
    }, { passive: true });
    stage.addEventListener('touchcancel', () => { touchStart = null; }, { passive: true });


    const copyButton = document.querySelector('.copy-ip');
    const announceCopy = createAnnouncer(document.getElementById('copy-status'));
    const ticker = document.querySelector('.ticker');
    const fireworks = ns.createFireworkFx(document.querySelector('.firework-fx'));
    const confetti = ns.createConfettiFx();
    const touchScreen = window.matchMedia('(hover: none)'); // phones and tablets: they never see the hover bubbles
    const address = copyButton.dataset.ip || '';
    const releaseIpLinks = initIpLinks(Array.from(document.querySelectorAll('.ip-link')), announceCopy, () => {
      if (touchScreen.matches && !reducedMotion.matches) confetti.drop();
    });
    initCopyButton(copyButton, announceCopy, () => {
      releaseIpLinks(address);
      if (!reducedMotion.matches) fireworks.celebrate(copyButton.getBoundingClientRect());
    });
    if (ticker) initTickerCopy(ticker, address, announceCopy, () => releaseIpLinks(address));

    window.addEventListener('resize', () => {
      if (fx) fx.cancel();
      fireworks.cancel();
    });
    initSoundToggle(document.querySelector('.sound-toggle'), sound);

    // Preload every photo; a photo can only be revealed once it is decoded.
    slides.forEach((slide, index) => {
      whenImageReady(slide.img)
        .then(() => readySlides.add(index))
        .catch((error) => console.error(error.message));
    });

    showSlide(0);
    Promise.all([whenWordFontReady(), whenImageReady(slides[0].img).catch(() => undefined)]).then(() => {
      showWord(0, true);
      setTimeout(() => { isBusy = false; }, CROSSFADE_MS);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initHero, { once: true });
  } else {
    initHero();
  }
})(window.SimpleSMP = window.SimpleSMP || {});
