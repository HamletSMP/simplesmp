/* Simple SMP — confetti that falls from the top of the screen, shown on touch
   screens when the address in How to Join is tapped (js/hero.js).
   The pieces are plain coloured squares and strips drawn on a canvas. */
(function (ns) {
  'use strict';

  const COLOURS = ['#6BC5FF', '#FF4FB4', '#FFC928', '#3DF07F', '#C56BFF', '#FF7A4D', '#FFFFFF'];
  const PIECES = 110;
  const MAX_PIECES = 330; // several quick taps pile up, but only this far
  const SPAWN_SECONDS = 0.9; // the shower starts over this long
  const FALL_SECONDS = [1.7, 3]; // time to cross the screen
  const MAX_FRAME_SECONDS = 0.05;
  const MAX_PIXEL_RATIO = 2;

  const rand = (min, max) => min + Math.random() * (max - min);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  function createPiece(width, height) {
    const size = rand(6, 11);
    return {
      x: rand(0, width),
      y: -20,
      delay: rand(0, SPAWN_SECONDS),
      fall: height / rand(FALL_SECONDS[0], FALL_SECONDS[1]),
      drift: rand(-25, 25),
      sway: rand(10, 28),
      swaySpeed: rand(2, 4.5),
      phase: rand(0, Math.PI * 2),
      angle: rand(0, Math.PI * 2),
      spin: rand(-5, 5),
      flipSpeed: rand(5, 11),
      width: size,
      height: size * pick([0.5, 1]),
      colour: pick(COLOURS),
      age: 0
    };
  }

  /** @returns {{ drop: () => void, cancel: () => void }} */
  ns.createConfettiFx = function createConfettiFx() {
    const canvas = document.createElement('canvas');
    canvas.className = 'confetti-fx';
    canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d');
    if (!ctx) return { drop: () => undefined, cancel: () => undefined };
    document.body.append(canvas);

    let pieces = [];
    let frameId = 0;
    let lastTime = 0;
    let width = 0;
    let height = 0;
    let ratio = 1;

    function fitCanvas() {
      width = window.innerWidth;
      height = window.innerHeight;
      ratio = Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }

    function clear() {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    function drawPiece(piece) {
      const x = piece.x + Math.sin(piece.age * piece.swaySpeed + piece.phase) * piece.sway;
      // Squashing one side makes a flat piece look as if it is tumbling.
      const flip = Math.cos(piece.age * piece.flipSpeed + piece.phase);
      ctx.setTransform(ratio, 0, 0, ratio, x * ratio, piece.y * ratio);
      ctx.rotate(piece.angle);
      ctx.scale(1, flip);
      ctx.fillStyle = piece.colour;
      ctx.fillRect(-piece.width / 2, -piece.height / 2, piece.width, piece.height);
    }

    function frame(now) {
      const dt = Math.min(MAX_FRAME_SECONDS, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      clear();
      pieces.forEach((piece) => {
        if (piece.delay > 0) {
          piece.delay -= dt;
          return;
        }
        piece.age += dt;
        piece.x += piece.drift * dt;
        piece.y += piece.fall * dt;
        piece.angle += piece.spin * dt;
        drawPiece(piece);
      });
      pieces = pieces.filter((piece) => piece.y < height + 20);
      frameId = pieces.length ? requestAnimationFrame(frame) : 0;
      if (!frameId) clear();
    }

    function drop() {
      if (!frameId) fitCanvas();
      const count = Math.min(PIECES, MAX_PIECES - pieces.length);
      for (let i = 0; i < count; i += 1) pieces.push(createPiece(width, height));
      if (!frameId) {
        lastTime = performance.now();
        frameId = requestAnimationFrame(frame);
      }
    }

    function cancel() {
      cancelAnimationFrame(frameId);
      frameId = 0;
      pieces = [];
      clear();
    }

    // Turning the phone changes the width. Safari's toolbar only changes the height, so ignore that.
    window.addEventListener('resize', () => {
      if (frameId && window.innerWidth !== width) cancel();
    });

    return { drop, cancel };
  };
})(window.SimpleSMP = window.SimpleSMP || {});
