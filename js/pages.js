// Fade the fixed ticker over the first quarter of the viewport.
(function () {
  'use strict';

  const ticker = document.querySelector('.ticker');
  const main = document.querySelector('main');
  // iPhone and iPad scroll the sections inside <main> (see css/pages.css) and
  // have their own bounce at the ends. Elsewhere the page itself scrolls.
  const isIos = navigator.maxTouchPoints > 0 && CSS.supports('-webkit-touch-callout', 'none');
  const scrolled = () => (isIos ? main.scrollTop : window.scrollY);

  function update() {
    const progress = Math.min(1, Math.max(0, scrolled() / (window.innerHeight * 0.25)));
    ticker.style.visibility = progress === 1 ? 'hidden' : 'visible';
    ticker.style.opacity = String(1 - progress);
  }

  (isIos ? main : window).addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  window.addEventListener('pageshow', update);
  update();

  const top = document.querySelector('#home');
  const bottom = document.querySelector('#rules');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.documentElement;
  // Swiping is left to the browser: CSS scroll snap moves one section at a time.
  if (isIos) {
    // After opening a link such as /#how-to-join, Safari kept pulling the page
    // back to that section. Scroll there directly instead of following the link.
    document.addEventListener('click', event => {
      const link = event.target instanceof Element && event.target.closest('a[href^="#"]');
      const section = link && document.getElementById(link.hash.slice(1));
      if (!section) return;
      event.preventDefault();
      history.replaceState(null, '', link.hash);
      main.scrollTo({ top: section.offsetTop, behavior: reduced.matches ? 'auto' : 'smooth' });
    });
    return;
  }
  root.classList.add('custom-bounce');

  let edge = null;
  let offset = 0;
  let velocity = 0;
  let frame = 0;
  let lastFrame = 0;
  let lastWheel = 0;
  let dragging = false;

  function reset() {
    cancelAnimationFrame(frame);
    frame = 0;
    dragging = false;
    offset = velocity = 0;
    if (edge) {
      edge.classList.remove('edge-pull');
      edge.style.removeProperty('--pull');
      edge = null;
    }
  }

  function paint() {
    edge.style.setProperty('--pull', offset.toFixed(2) + 'px');
    edge.classList.add('edge-pull');
  }

  function boundary(delta) {
    if (reduced.matches || root.classList.contains('has-book')) return null;
    if (delta < 0 && window.scrollY <= 0) return top;
    if (delta > 0 && window.scrollY + window.innerHeight >= root.scrollHeight - 1) return bottom;
    return null;
  }

  // Exact critically damped spring step. Preserve momentum between wheel
  // events without a timeout or a second bounce after the finger lifts.
  function tick(now) {
    const dt = Math.max(0, Math.min(0.05, (now - lastFrame) / 1000));
    lastFrame = now;
    const rate = 14;
    const decay = Math.exp(-rate * dt);
    const c = velocity + rate * offset;
    offset = (offset + c * dt) * decay;
    velocity = (velocity - rate * c * dt) * decay;
    if (Math.abs(offset) < 0.15 && Math.abs(velocity) < 3) return reset();
    paint();
    frame = requestAnimationFrame(tick);
  }

  function settle() {
    dragging = false;
    if (!edge || frame) return;
    lastFrame = performance.now();
    frame = requestAnimationFrame(tick);
  }

  window.addEventListener('wheel', event => {
    if (event.defaultPrevented || event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1;
    const delta = event.deltaY * unit;
    const target = boundary(delta);
    if (!target || dragging) return;
    if (edge && edge !== target) reset();
    edge = target;
    const now = performance.now();
    const elapsed = now - lastWheel;
    lastWheel = now;
    // Limit a single large wheel impulse and attenuate trackpad inertia.
    const resistance = 1 + 5 * Math.abs(offset) / innerHeight;
    const impulse = Math.min(280, Math.abs(delta)) * 17 / (resistance * resistance);
    const cap = Math.min(4800, innerHeight * 5);
    if (elapsed > 140 && velocity * delta > 0) velocity = 0;
    velocity = Math.max(-cap, Math.min(cap, velocity - Math.sign(delta) * impulse));
    settle();
  }, { passive: true });

  let lastY, lastX, lastMove;
  window.addEventListener('touchstart', event => {
    if (event.touches.length !== 1) return reset();
    const touch = event.touches[0];
    lastY = touch.clientY;
    lastX = touch.clientX;
    lastMove = performance.now();
    if (edge) {
      cancelAnimationFrame(frame);
      frame = velocity = 0;
      dragging = true;
    }
  }, { passive: true });

  window.addEventListener('touchmove', event => {
    if (event.defaultPrevented) return;
    if (event.touches.length !== 1) return reset();
    const { clientX, clientY } = event.touches[0];
    const dy = clientY - lastY;
    const dx = clientX - lastX;
    lastY = clientY;
    lastX = clientX;
    if (!dragging && Math.abs(dx) >= Math.abs(dy)) return;
    const target = dragging ? edge : boundary(-dy);
    if (!target || root.classList.contains('has-book')) return;
    edge = target;
    dragging = true;
    // Invert the resistance curve so reversing the drag retraces the pull.
    const height = innerHeight;
    const distance = offset / Math.max(0.01, 1 - Math.abs(offset) / height) + 0.55 * dy;
    if ((edge === top ? distance : -distance) <= 0) return reset();
    const next = distance / (1 + Math.abs(distance) / height);
    const now = performance.now();
    const speed = (next - offset) * 1000 / Math.max(8, now - lastMove);
    velocity = Math.max(-900, Math.min(900, speed));
    lastMove = now;
    offset = next;
    paint();
  }, { passive: true });

  function endDrag() {
    if (!dragging) return;
    if (performance.now() - lastMove > 55 || offset * velocity < 0) velocity = 0;
    settle();
  }
  window.addEventListener('touchend', endDrag);
  window.addEventListener('touchcancel', endDrag);
  window.addEventListener('scroll', () => {
    if (edge && boundary(edge === top ? -1 : 1) !== edge) reset();
  }, { passive: true });
  reduced.addEventListener('change', reset);
})();
