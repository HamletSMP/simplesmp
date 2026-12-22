// Fade the fixed ticker over the first quarter of the viewport.
(function () {
  'use strict';

  const ticker = document.querySelector('.ticker');

  function update() {
    const progress = Math.min(1, Math.max(0, window.scrollY / (window.innerHeight * 0.25)));
    ticker.style.visibility = progress === 1 ? 'hidden' : 'visible';
    ticker.style.opacity = String(1 - progress);
  }

  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  window.addEventListener('pageshow', update);
  update();

  const top = document.querySelector('#home');
  const bottom = document.querySelector('#rules');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.documentElement;
  // iPhone and iPad scroll natively: CSS scroll snap already moves one section per
  // swipe, and scrolling from here as well made Safari fight itself.
  const nativeBounce = navigator.maxTouchPoints > 0 && CSS.supports('-webkit-touch-callout', 'none');
  if (nativeBounce) return;

  // One vertical gesture selects one adjacent screen. Leave room for
  // normal reading in sections that overflow on small or zoomed screens.
  const panels = Array.from(document.querySelectorAll('main > section'));
  function destination(direction) {
    const panel = panels.find(item => {
      const rect = item.getBoundingClientRect();
      return rect.top <= innerHeight / 2 && rect.bottom > innerHeight / 2;
    });
    if (!panel) return null;
    const rect = panel.getBoundingClientRect();
    if (direction > 0 ? rect.bottom > innerHeight + 2 : rect.top < -2) return null;
    const next = panels[panels.indexOf(panel) + direction];
    if (!next) return null;
    const bounds = next.getBoundingClientRect();
    return scrollY + (direction > 0 ? bounds.top : bounds.bottom - innerHeight);
  }

  let animation = 0;
  function stopSlide() {
    cancelAnimationFrame(animation);
    animation = 0;
    root.classList.remove('sliding');
  }

  function slideTo(end) {
    const start = scrollY;
    const time = performance.now();
    const duration = reduced.matches ? 0 : 220 + 155 * Math.min(1, Math.abs(end - start) / innerHeight);
    root.classList.add('sliding');
    function draw(now) {
      const t = duration ? Math.min(1, Math.max(0, (now - time) / duration)) : 1;
      const progress = 1 - Math.pow(1 - t, 3);
      window.scrollTo(0, start + (end - start) * progress);
      if (t < 1) animation = requestAnimationFrame(draw);
      else stopSlide();
    }
    draw(time);
  }

  // Trackpad momentum and rapid direction changes belong to the native
  // scroll container. Only direct finger drags use the custom slide.
  let swipe;
  window.addEventListener('touchstart', event => {
    if (event.touches.length !== 1 || root.classList.contains('has-book') || animation) return;
    const finger = event.touches[0];
    swipe = { x: finger.clientX, y: finger.clientY, start: scrollY, time: performance.now() };
  }, { passive: true });

  window.addEventListener('touchmove', event => {
    if (!swipe || event.touches.length !== 1 || !event.cancelable) return;
    const finger = event.touches[0];
    const dy = swipe.y - finger.clientY;
    if (!swipe.direction) {
      if (!dy || Math.abs(finger.clientX - swipe.x) >= Math.abs(dy)) {
        swipe = null;
        return;
      }
      const end = destination(Math.sign(dy));
      if (end === null) {
        swipe = null;
        return;
      }
      swipe.direction = Math.sign(dy);
      swipe.end = end;
      root.classList.add('sliding');
    }
    event.preventDefault();
    swipe.distance = Math.max(0, dy * swipe.direction);
    window.scrollTo(0, swipe.start + swipe.direction * Math.min(swipe.distance, Math.abs(swipe.end - swipe.start)));
  }, { passive: false });

  function finishSwipe(event) {
    const drag = swipe;
    swipe = null;
    if (!drag || !drag.direction) return;
    const speed = drag.distance / Math.max(1, performance.now() - drag.time);
    const commit = drag.distance > innerHeight * 0.21 || (drag.distance > 24 && speed > 0.45);
    slideTo(commit && event.type === 'touchend' ? drag.end : drag.start);
  }
  window.addEventListener('touchend', finishSwipe);
  window.addEventListener('touchcancel', finishSwipe);
  document.addEventListener('click', event => {
    if (event.target.closest('a, button')) stopSlide();
  }, true);
  window.addEventListener('resize', () => {
    if (animation) stopSlide();
  });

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
