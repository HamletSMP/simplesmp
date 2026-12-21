/* Simple SMP — blocky firework bursts, shown when the server address is copied.
   Drawn at low resolution on a full-screen canvas and scaled up with hard
   pixels. Every spark is a plain coloured square generated here; nothing is
   loaded from image files. */
(function (ns) {
  'use strict';

  const PIXEL = 4; // CSS px per canvas pixel
  const MAX_FRAME_SECONDS = 0.05;

  const COLOURS = ['#FF4D4D', '#FF9F1C', '#FFE14D', '#7CFF6B', '#4DE8FF', '#5B8CFF', '#C56BFF', '#FF6BD0'];
  const FLASH_COLOUR = '#FFFFFF';

  const BURSTS = 3;
  const BURST_GAP_MS = 190;
  const SPARKS_PER_BURST = 80;
  const BURST_REACH = 0.2; // burst radius, as a fraction of the screen's shorter side
  const DRAG = 3.1; // per second: how quickly sparks slow down
  const GRAVITY = 26; // canvas px / s²
  const LIFE_SECONDS = [0.9, 1.5];
  const FLASH_SECONDS = 0.09;
  const FLASH_SIZE = 5; // canvas px
  const SECOND_COLOUR_AT = 0.5; // fraction of a spark's life
  const TWINKLE_FROM = 0.6;
  const TWINKLE_HZ = 22;
  const TRAIL_POINTS = 4;
  const TRAIL_STEP_SECONDS = 0.035;
  const TRAIL_ALPHA = [0.55, 0.38, 0.24, 0.12];

  // Where bursts may appear, as fractions of the screen.
  const AREA = { left: 0.14, right: 0.86, top: 0.2, bottom: 0.56 };

  const rand = (min, max) => min + Math.random() * (max - min);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  function createSpark(x, y, reach, colours) {
    // Even spread of directions; speeds bunched near the top so the burst reads as a ball with a rim.
    const angle = rand(0, Math.PI * 2);
    const speed = reach * DRAG * (0.35 + 0.65 * Math.sqrt(Math.random()));
    return {
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      age: 0,
      life: rand(LIFE_SECONDS[0], LIFE_SECONDS[1]),
      colours,
      seed: Math.random() * 10,
      trail: [],
      trailClock: 0
    };
  }

  function createBurst(x, y, reach) {
    const first = pick(COLOURS);
    const second = pick(COLOURS.filter((colour) => colour !== first));
    return {
      x,
      y,
      age: 0,
      sparks: Array.from({ length: SPARKS_PER_BURST }, () => createSpark(x, y, reach, [first, second]))
    };
  }

  /** Moves one spark forward in time; returns a new spark. */
  function stepSpark(spark, dt) {
    const slow = Math.exp(-DRAG * dt);
    const trailClock = spark.trailClock + dt;
    const shouldDrop = trailClock >= TRAIL_STEP_SECONDS;
    return {
      ...spark,
      x: spark.x + spark.vx * dt,
      y: spark.y + spark.vy * dt,
      vx: spark.vx * slow,
      vy: spark.vy * slow + GRAVITY * dt,
      age: spark.age + dt,
      trail: shouldDrop ? [{ x: spark.x, y: spark.y }, ...spark.trail].slice(0, TRAIL_POINTS) : spark.trail,
      trailClock: shouldDrop ? 0 : trailClock
    };
  }

  function drawSpark(ctx, spark) {
    const progress = spark.age / spark.life;
    // Near the end, sparks blink on and off instead of fading smoothly.
    const isBlinkedOff = progress > TWINKLE_FROM && Math.floor(spark.age * TWINKLE_HZ + spark.seed) % 3 === 0;
    if (isBlinkedOff) return;

    ctx.fillStyle = spark.colours[progress < SECOND_COLOUR_AT ? 0 : 1];
    spark.trail.forEach((point, index) => {
      ctx.globalAlpha = TRAIL_ALPHA[index] * (1 - progress);
      ctx.fillRect(Math.round(point.x), Math.round(point.y), 1, 1);
    });
    ctx.globalAlpha = 1;
    ctx.fillRect(Math.round(spark.x), Math.round(spark.y), 1, 1);
  }

  function drawFlash(ctx, burst) {
    if (burst.age > FLASH_SECONDS) return;
    const size = burst.age < FLASH_SECONDS / 2 ? FLASH_SIZE : FLASH_SIZE - 2;
    const half = Math.floor(size / 2);
    ctx.globalAlpha = 1;
    ctx.fillStyle = FLASH_COLOUR;
    ctx.fillRect(Math.round(burst.x) - half, Math.round(burst.y) - half, size, size);
  }

  /**
   * @param {HTMLCanvasElement} canvas a full-screen canvas above the page
   * @returns {{ celebrate: (anchor?: DOMRect) => void, cancel: () => void }}
   */
  ns.createFireworkFx = function createFireworkFx(canvas) {
    const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
    if (!ctx) return { celebrate: () => undefined, cancel: () => undefined };

    let bursts = [];
    let timers = [];
    let frameId = 0;
    let lastTime = 0;

    function fitCanvas() {
      const width = Math.max(1, Math.ceil(window.innerWidth / PIXEL));
      const height = Math.max(1, Math.ceil(window.innerHeight / PIXEL));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
    }

    function frame(now) {
      const dt = Math.min(MAX_FRAME_SECONDS, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      bursts = bursts
        .map((burst) => ({
          ...burst,
          age: burst.age + dt,
          sparks: burst.sparks.map((spark) => stepSpark(spark, dt)).filter((spark) => spark.age < spark.life)
        }))
        .filter((burst) => burst.sparks.length > 0);

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      bursts.forEach((burst) => {
        burst.sparks.forEach((spark) => drawSpark(ctx, spark));
        drawFlash(ctx, burst);
      });
      ctx.globalAlpha = 1;

      frameId = bursts.length || timers.length ? requestAnimationFrame(frame) : 0;
    }

    function startLoop() {
      if (frameId) return;
      lastTime = performance.now();
      frameId = requestAnimationFrame(frame);
    }

    function addBurst(cssX, cssY) {
      const reach = (Math.min(window.innerWidth, window.innerHeight) * BURST_REACH) / PIXEL;
      bursts = [...bursts, createBurst(cssX / PIXEL, cssY / PIXEL, reach)];
      startLoop();
    }

    function cancel() {
      timers.forEach(clearTimeout);
      timers = [];
      bursts = [];
      if (frameId) cancelAnimationFrame(frameId);
      frameId = 0;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    /** A few bursts in different colours; the first goes off just below-right of `anchor`. */
    function celebrate(anchor) {
      fitCanvas();
      const width = window.innerWidth;
      const height = window.innerHeight;
      const clampX = (x) => Math.min(width * AREA.right, Math.max(width * AREA.left, x));
      const clampY = (y) => Math.min(height * AREA.bottom, Math.max(height * AREA.top, y));
      const randomSpot = () => ({ x: rand(width * AREA.left, width * AREA.right), y: rand(height * AREA.top, height * AREA.bottom) });

      const spots = Array.from({ length: BURSTS }, (unused, index) => (
        index === 0 && anchor
          ? { x: clampX(anchor.right + width * 0.06), y: clampY(anchor.bottom + height * 0.12) }
          : randomSpot()
      ));

      spots.forEach((spot, index) => {
        if (index === 0) {
          addBurst(spot.x, spot.y);
          return;
        }
        const timer = setTimeout(() => {
          timers = timers.filter((entry) => entry !== timer);
          addBurst(spot.x, spot.y);
        }, index * BURST_GAP_MS);
        timers = [...timers, timer];
      });
    }

    return { celebrate, cancel };
  };
})(window.SimpleSMP = window.SimpleSMP || {});
