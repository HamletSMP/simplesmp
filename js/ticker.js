/* Simple SMP — bottom ticker.
   The HTML holds one "simplesmp.uk" and one Discord logo. This fills a group wider
   than the screen with addresses, drops the logo in at random spots (never fewer
   than two on screen), then duplicates the group. CSS slides the track left by
   exactly one group, so the loop has no seam and no empty space. */
(function () {
  'use strict';

  const SPEED_PX_PER_SECOND = 28;
  const SPARE_ITEMS = 2;
  const MIN_LOGO_SPACING = 2; // slots from one logo to the next: at least one address between
  const MAX_LOGO_SPACING = 6;
  const MIN_LOGOS_ON_SCREEN = 2;
  const LAYOUT_ATTEMPTS = 60;

  const randomInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

  /**
   * Which slots of one group hold a logo. Slots are the same width, and any two
   * logo-to-logo gaps in a row must fit inside the screen, so two logos are always
   * in view. The gaps wrap round, because the group repeats.
   */
  function pickLogoSlots(count, slotsOnScreen) {
    // Two gaps in a row must be shorter than the visible run of slots.
    const pairLimit = Math.max(MIN_LOGO_SPACING * 2, Math.ceil(slotsOnScreen));
    const maxSpacing = Math.min(MAX_LOGO_SPACING, pairLimit - MIN_LOGO_SPACING);

    for (let attempt = 0; attempt < LAYOUT_ATTEMPTS; attempt += 1) {
      const gaps = [];
      let total = 0;
      while (total < count) {
        const gap = randomInt(MIN_LOGO_SPACING, maxSpacing);
        gaps.push(gap);
        total += gap;
      }
      // Trim the last gap so the gaps add up to the group length exactly.
      const overshoot = total - count;
      gaps[gaps.length - 1] -= overshoot;
      const fits = gaps.length >= MIN_LOGOS_ON_SCREEN
        && gaps.every((gap, i) => gap >= MIN_LOGO_SPACING
          && gap + gaps[(i + 1) % gaps.length] <= pairLimit);
      if (fits) {
        let slot = randomInt(0, gaps[0] - 1);
        const slots = new Set();
        gaps.forEach((gap) => {
          slots.add(slot % count);
          slot += gap;
        });
        return slots;
      }
    }

    // A steady every-other-slot pattern always satisfies the rule.
    return new Set(Array.from({ length: Math.floor(count / 2) }, (unused, i) => i * 2));
  }

  function initTicker() {
    const track = document.querySelector('.ticker__track');
    const group = track && track.querySelector('.ticker__group');
    if (!group || !group.firstElementChild) return;
    // Spare copies of the page's own items: the ones in the page get replaced on every fill.
    const textTemplate = group.querySelector('span').cloneNode(true);
    const logoSource = group.querySelector('.ticker__logo');
    const logoTemplate = logoSource ? logoSource.cloneNode(true) : null;

    let filledWidth = 0;
    let designedFor = 0;

    function fill() {
      // Cover the whole screen, not just the current window, so resizing rarely rebuilds.
      const targetWidth = Math.max(window.innerWidth, window.screen ? window.screen.width : 0);
      // Growing is covered already; shrinking can leave too few logos in view, so rebuild.
      if (targetWidth <= filledWidth && window.innerWidth >= designedFor) return;

      group.replaceChildren(textTemplate.cloneNode(true));
      const stride = group.firstElementChild.getBoundingClientRect().width; // spacing is the item's own padding
      if (stride <= 0) return;
      const textWidth = stride - parseFloat(getComputedStyle(group.firstElementChild).paddingLeft) * 2;
      track.style.setProperty('--ticker-logo-w', `${textWidth.toFixed(1)}px`);

      const count = Math.ceil(targetWidth / stride) + SPARE_ITEMS;
      const logoSlots = logoTemplate ? pickLogoSlots(count, window.innerWidth / stride) : new Set();

      group.replaceChildren(...Array.from({ length: count }, (unused, slot) => {
        const item = (logoSlots.has(slot) ? logoTemplate : textTemplate).cloneNode(true);
        // A logo slot is exactly as wide as an address slot, so the gaps stay even.
        if (logoSlots.has(slot)) item.style.setProperty('width', `${stride}px`);
        return item;
      }));
      track.replaceChildren(group, group.cloneNode(true));

      // Same speed on every screen: duration scales with the distance travelled.
      const seconds = group.getBoundingClientRect().width / SPEED_PX_PER_SECOND;
      track.style.setProperty('--ticker-duration', `${seconds.toFixed(2)}s`);
      filledWidth = targetWidth;
      designedFor = window.innerWidth;
    }

    fill();
    window.addEventListener('resize', fill);
    // The web font changes the item width, so measure again once it has loaded.
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        filledWidth = 0;
        fill();
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initTicker, { once: true });
  } else {
    initTicker();
  }
})();
