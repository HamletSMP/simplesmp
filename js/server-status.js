/* Simple SMP — live server facts in the World section.
   - The ticker counts up from data-since on .server__uptime (stays hidden while that is empty).
   - The status line asks api.mcstatus.io whether the Java server is online and how many are
     playing. That address must also be allowed under connect-src in index.html. */
(function () {
  'use strict';

  const API = 'https://api.mcstatus.io/v2/status/java/';
  const REFRESH_MS = 60000; // the service itself only looks once a minute
  const TIMEOUT_MS = 10000;

  // Each number goes from green at 0 to red at its highest value.
  const HIGHEST = { days: 365, hours: 23, minutes: 59, seconds: 59 };
  const HEAT = [[31, 214, 85], [255, 196, 0], [255, 122, 0], [245, 40, 45]]; // green, gold, orange, red

  function heatColour(value, highest) {
    const place = Math.min(1, value / highest) * (HEAT.length - 1);
    const from = Math.min(HEAT.length - 2, Math.floor(place));
    const mix = HEAT[from].map((part, i) => Math.round(part + (HEAT[from + 1][i] - part) * (place - from)));
    return `rgb(${mix.join(', ')})`;
  }

  function startTicker(box) {
    const since = Date.parse(box.dataset.since || '');
    if (!Number.isFinite(since)) return;
    const cells = {};
    ['days', 'hours', 'minutes', 'seconds'].forEach((unit) => {
      cells[unit] = box.querySelector(`[data-unit="${unit}"]`);
    });

    function tick() {
      const now = Date.now();
      const total = Math.max(0, Math.floor((now - since) / 1000));
      const values = {
        days: Math.floor(total / 86400),
        hours: Math.floor(total / 3600) % 24,
        minutes: Math.floor(total / 60) % 60,
        seconds: total % 60
      };
      Object.entries(values).forEach(([unit, value]) => {
        cells[unit].textContent = String(value).padStart(unit === 'days' ? 1 : 2, '0');
        cells[unit].style.setProperty('color', heatColour(value, HIGHEST[unit]));
      });
      setTimeout(tick, 1000 - ((now - since) % 1000 + 1000) % 1000 + 5); // land just after the next second
    }
    tick();
    box.hidden = false;
  }

  function startStatus(line, section) {
    const text = line.querySelector('.server__text');
    let lastCheck = -Infinity;
    let isVisible = false;

    function show(state, message) {
      line.dataset.state = state;
      text.textContent = message;
    }

    async function check() {
      if (!isVisible || document.hidden || performance.now() - lastCheck < REFRESH_MS) return;
      lastCheck = performance.now();
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
      try {
        const reply = await fetch(API + encodeURIComponent(line.dataset.server), {
          signal: abort.signal,
          credentials: 'omit',
          referrerPolicy: 'no-referrer'
        });
        if (!reply.ok) throw new Error(`Status ${reply.status}`);
        const data = await reply.json();
        const playing = data.players && Number.isFinite(data.players.online) ? data.players.online : null;
        if (!data.online) show('offline', 'Offline right now');
        else show('online', playing ? `Online now · ${playing} playing` : 'Online now'); // an empty server just says it is online
      } catch (error) {
        // Not knowing is not the same as the server being down.
        show('unknown', 'Status unavailable');
      } finally {
        clearTimeout(timer);
      }
    }

    // Only ask while someone is looking at the section.
    new IntersectionObserver(([entry]) => {
      isVisible = entry.isIntersecting;
      check();
    }).observe(section);
    document.addEventListener('visibilitychange', check);
    setInterval(check, 5000);
  }

  const section = document.querySelector('#world');
  const uptime = section && section.querySelector('.server__uptime');
  const status = section && section.querySelector('.server__status');
  if (uptime) startTicker(uptime);
  if (status) startStatus(status, section);
})();
