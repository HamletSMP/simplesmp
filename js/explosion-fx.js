/* Simple SMP — blocky explosion transition.
   Draws on two canvases stacked over the (already swapped) next photo:
     wreck: the old photo, knocked out block by block from the click point
     fx:    low-resolution smoke puffs, flash and debris, scaled up with hard pixels
   All particle art is generated here; nothing is loaded from image files. */
(function (ns) {
  'use strict';

  const SPRITE_PX = 8;
  const PUFF_FRAMES = 6;
  const PUFF_VARIANTS = 4;
  const PUFF_TINTS = [
    [255, 255, 255],
    [236, 236, 236],
    [212, 212, 212],
    [184, 184, 184],
    [156, 156, 156]
  ];
  const PUFF_SHADES = [1, 0.88, 0.74];
  const PUFF_ROWS = PUFF_VARIANTS * PUFF_TINTS.length;

  const MAX_WRECK_PIXELS = 5000000;
  const MAX_DEVICE_RATIO = 2;
  const MAX_FRAME_SECONDS = 0.05;

  const BURST_PUFFS = 26;
  const DEBRIS_COUNT = 18;
  const DEBRIS_GRAVITY = 2400; // CSS px / s²
  const DEBRIS_SAMPLE_PX = 4;
  const DEBRIS_FALLBACK = [
    [122, 85, 54],
    [142, 142, 142],
    [90, 138, 60],
    [59, 59, 59],
    [184, 147, 95]
  ];
  const FLASH_BLOCK = 5; // fx pixels
  const FLASH_REACH = 0.24; // radius, as a fraction of the stage's shorter side

  // Timeline, as fractions of the total duration.
  const REVEAL_START = 0.05;
  const REVEAL_SPAN = 0.45;
  const REVEAL_JITTER = 0.06;
  const PUFF_LEAD = 0.09;
  const FLASH_SPAN = 0.2;

  const rand = (min, max) => min + Math.random() * (max - min);
  const randInt = (min, max) => Math.floor(rand(min, max + 1));
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

  /* One atlas holds every puff sprite: frames across, variant × tint down.
     Each sprite is an 8×8 blob that thins out frame by frame. */
  function buildPuffAtlas() {
    const atlas = document.createElement('canvas');
    atlas.width = SPRITE_PX * PUFF_FRAMES;
    atlas.height = SPRITE_PX * PUFF_ROWS;
    const ctx = atlas.getContext('2d');
    const centre = (SPRITE_PX - 1) / 2;

    for (let variant = 0; variant < PUFF_VARIANTS; variant++) {
      const cells = [];
      for (let y = 0; y < SPRITE_PX; y++) {
        for (let x = 0; x < SPRITE_PX; x++) {
          const light = (x + y) / (2 * (SPRITE_PX - 1)) + rand(-0.12, 0.12);
          cells.push({
            x,
            y,
            reach: Math.hypot(x - centre, y - centre) / (SPRITE_PX / 2) + rand(-0.11, 0.11),
            lastFrame: randInt(2, PUFF_FRAMES),
            shade: light < 0.38 ? 0 : light < 0.68 ? 1 : 2
          });
        }
      }

      PUFF_TINTS.forEach((tint, tintIndex) => {
        const top = (tintIndex * PUFF_VARIANTS + variant) * SPRITE_PX;
        for (let frame = 0; frame < PUFF_FRAMES; frame++) {
          const radius = 1.02 - frame * 0.11;
          cells.forEach((cell) => {
            if (cell.reach > radius || frame > cell.lastFrame) return;
            const shade = PUFF_SHADES[cell.shade];
            ctx.fillStyle = `rgb(${tint.map((c) => Math.round(c * shade)).join(',')})`;
            ctx.fillRect(frame * SPRITE_PX + cell.x, top + cell.y, 1, 1);
          });
        }
      });
    }
    return atlas;
  }

  /* Same maths as CSS `object-fit: cover; object-position: 50% 50%`. */
  function coverRect(image, width, height) {
    const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    const drawWidth = image.naturalWidth * scale;
    const drawHeight = image.naturalHeight * scale;
    return {
      scale,
      x: (width - drawWidth) / 2,
      y: (height - drawHeight) / 2,
      width: drawWidth,
      height: drawHeight
    };
  }

  /* Debris takes its colours from the photo around the blast point.
     Reading pixels fails when the page is opened straight from disk
     (file://), so fall back to a dirt/stone/grass palette. */
  function sampleDebrisColours(image, layout, originX, originY) {
    try {
      const fit = coverRect(image, layout.width, layout.height);
      const half = 70 / fit.scale;
      const sx = clamp((originX - fit.x) / fit.scale - half, 0, image.naturalWidth - half * 2);
      const sy = clamp((originY - fit.y) / fit.scale - half, 0, image.naturalHeight - half * 2);
      const probe = document.createElement('canvas');
      probe.width = DEBRIS_SAMPLE_PX;
      probe.height = DEBRIS_SAMPLE_PX;
      const ctx = probe.getContext('2d');
      ctx.drawImage(image, sx, sy, half * 2, half * 2, 0, 0, DEBRIS_SAMPLE_PX, DEBRIS_SAMPLE_PX);
      const data = ctx.getImageData(0, 0, DEBRIS_SAMPLE_PX, DEBRIS_SAMPLE_PX).data;
      const colours = [];
      for (let i = 0; i < data.length; i += 4) {
        colours.push([data[i], data[i + 1], data[i + 2]]);
      }
      return colours;
    } catch (error) {
      if (error && error.name !== 'SecurityError') throw error;
      return DEBRIS_FALLBACK;
    }
  }

  function measure(canvas) {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const area = Math.max(1, width * height);
    const ratio = Math.min(
      window.devicePixelRatio || 1,
      MAX_DEVICE_RATIO,
      Math.sqrt(MAX_WRECK_PIXELS / area)
    );
    return {
      width,
      height,
      ratio,
      minSide: Math.min(width, height),
      // CSS pixels per fx-canvas pixel: chunkier on big screens.
      fxScale: Math.min(width, height) < 600 ? 3 : 4
    };
  }

  /* The old photo is split into blocks that vanish in a ring spreading
     from the blast point; each block gets a puff that covers its exit. */
  function buildBlocks(layout, originX, originY, duration) {
    const size = clamp(Math.round(layout.minSide / 12), 40, 80);
    const cols = Math.ceil(layout.width / size);
    const rows = Math.ceil(layout.height / size);
    const farthest = Math.max(
      Math.hypot(originX, originY),
      Math.hypot(layout.width - originX, originY),
      Math.hypot(originX, layout.height - originY),
      Math.hypot(layout.width - originX, layout.height - originY)
    );
    const blocks = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const centreX = (col + 0.5) * size;
        const centreY = (row + 0.5) * size;
        const distance = Math.hypot(centreX - originX, centreY - originY);
        const left = Math.round(col * size * layout.ratio);
        const top = Math.round(row * size * layout.ratio);
        blocks.push({
          centreX,
          centreY,
          distance,
          left,
          top,
          width: Math.round((col + 1) * size * layout.ratio) - left,
          height: Math.round((row + 1) * size * layout.ratio) - top,
          at: duration * (
            REVEAL_START +
            Math.pow(distance / farthest, 0.85) * REVEAL_SPAN +
            Math.random() * REVEAL_JITTER
          )
        });
      }
    }
    blocks.sort((a, b) => a.at - b.at);
    return { size, blocks };
  }

  function buildPuffs(layout, grid, originX, originY, duration) {
    const fx = layout.fxScale;
    const blockScale = Math.max(2, Math.round((grid.size * 1.5) / (fx * SPRITE_PX)));

    const blockPuffs = grid.blocks.map((block) => {
      const away = block.distance || 1;
      const drift = rand(20, 70) / fx;
      return {
        x: (block.centreX + rand(-0.25, 0.25) * grid.size) / fx,
        y: (block.centreY + rand(-0.25, 0.25) * grid.size) / fx,
        vx: ((block.centreX - originX) / away) * drift,
        vy: ((block.centreY - originY) / away) * drift - 24 / fx,
        drag: 2,
        born: block.at - duration * PUFF_LEAD,
        life: duration * rand(0.36, 0.46),
        scaleFrom: blockScale,
        scaleTo: blockScale + 1,
        row: randInt(0, PUFF_ROWS - 1)
      };
    });

    const burstPuffs = Array.from({ length: BURST_PUFFS }, () => {
      const angle = rand(0, Math.PI * 2);
      const speed = (layout.minSide * rand(0.5, 1.7)) / fx;
      return {
        x: originX / fx,
        y: originY / fx,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        drag: 4.5,
        born: duration * rand(0, 0.05),
        life: duration * rand(0.5, 0.78),
        scaleFrom: 2,
        scaleTo: blockScale + 3,
        row: randInt(0, PUFF_ROWS - 1)
      };
    });

    return blockPuffs.concat(burstPuffs);
  }

  function buildDebris(layout, colours, originX, originY, duration) {
    const fx = layout.fxScale;
    return Array.from({ length: DEBRIS_COUNT }, () => {
      // Mostly upwards, fanned out to either side.
      const angle = -Math.PI / 2 + rand(-0.75, 0.75) * Math.PI;
      const speed = rand(350, 900) / fx;
      const colour = colours[randInt(0, colours.length - 1)];
      return {
        x: originX / fx,
        y: originY / fx,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: randInt(1, 3),
        life: duration * rand(0.7, 0.95),
        fill: `rgb(${colour.join(',')})`
      };
    });
  }

  function drawPuffs(ctx, atlas, puffs, time, dt) {
    for (let i = 0; i < puffs.length; i++) {
      const puff = puffs[i];
      const age = (time - puff.born) / puff.life;
      if (age < 0 || age >= 1) continue;

      const slow = Math.exp(-puff.drag * dt);
      puff.vx *= slow;
      puff.vy *= slow;
      puff.x += puff.vx * dt;
      puff.y += puff.vy * dt;

      const frame = Math.min(PUFF_FRAMES - 1, Math.floor(Math.pow(age, 1.3) * PUFF_FRAMES));
      const scale = Math.round(puff.scaleFrom + (puff.scaleTo - puff.scaleFrom) * easeOutCubic(age));
      const size = SPRITE_PX * scale;
      // Fade in four hard steps over the last 40% of the puff's life.
      ctx.globalAlpha = age < 0.6 ? 1 : Math.ceil((1 - (age - 0.6) / 0.4) * 4) / 4;
      ctx.drawImage(
        atlas,
        frame * SPRITE_PX, puff.row * SPRITE_PX, SPRITE_PX, SPRITE_PX,
        Math.round(puff.x - size / 2), Math.round(puff.y - size / 2), size, size
      );
    }
    ctx.globalAlpha = 1;
  }

  /* A chunky white disc that snaps outwards from the blast point. */
  function drawFlash(ctx, run, time) {
    const span = run.duration * FLASH_SPAN;
    if (time >= span) return;
    const progress = time / span;
    const radius = (run.layout.minSide * FLASH_REACH / run.layout.fxScale) * easeOutCubic(Math.min(1, progress / 0.55));
    const originX = run.originX / run.layout.fxScale;
    const originY = run.originY / run.layout.fxScale;
    const firstCol = Math.floor((originX - radius) / FLASH_BLOCK);
    const lastCol = Math.ceil((originX + radius) / FLASH_BLOCK);
    const firstRow = Math.floor((originY - radius) / FLASH_BLOCK);
    const lastRow = Math.ceil((originY + radius) / FLASH_BLOCK);

    ctx.globalAlpha = progress < 0.4 ? 1 : Math.ceil((1 - (progress - 0.4) / 0.6) * 4) / 4;
    ctx.fillStyle = '#fff';
    for (let row = firstRow; row <= lastRow; row++) {
      for (let col = firstCol; col <= lastCol; col++) {
        const dx = (col + 0.5) * FLASH_BLOCK - originX;
        const dy = (row + 0.5) * FLASH_BLOCK - originY;
        if (dx * dx + dy * dy <= radius * radius) {
          ctx.fillRect(col * FLASH_BLOCK, row * FLASH_BLOCK, FLASH_BLOCK, FLASH_BLOCK);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawDebris(ctx, run, time, dt) {
    const gravity = DEBRIS_GRAVITY / run.layout.fxScale;
    for (let i = 0; i < run.debris.length; i++) {
      const bit = run.debris[i];
      const age = time / bit.life;
      if (age >= 1) continue;
      bit.vy += gravity * dt;
      bit.x += bit.vx * dt;
      bit.y += bit.vy * dt;
      ctx.globalAlpha = age < 0.8 ? 1 : 0.5;
      ctx.fillStyle = bit.fill;
      ctx.fillRect(Math.round(bit.x), Math.round(bit.y), bit.size, bit.size);
    }
    ctx.globalAlpha = 1;
  }

  ns.createExplosionFx = function createExplosionFx({ wreckCanvas, fxCanvas }) {
    const wreckCtx = wreckCanvas.getContext('2d');
    const fxCtx = fxCanvas.getContext('2d');
    if (!wreckCtx || !fxCtx) return null;

    const atlas = buildPuffAtlas();
    let run = null;

    function clearAll() {
      wreckCanvas.classList.remove('is-active');
      wreckCtx.clearRect(0, 0, wreckCanvas.width, wreckCanvas.height);
      fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
    }

    function cancel() {
      if (!run) return;
      cancelAnimationFrame(run.frameId);
      run = null;
      clearAll();
    }

    function knockOutBlocks(time) {
      const blocks = run.grid.blocks;
      while (run.nextBlock < blocks.length && blocks[run.nextBlock].at <= time) {
        const block = blocks[run.nextBlock];
        wreckCtx.clearRect(block.left, block.top, block.width, block.height);
        run.nextBlock += 1;
      }
    }

    function frame(now) {
      if (!run) return;
      const time = now - run.startedAt;
      if (time >= run.duration) {
        cancel();
        return;
      }
      const dt = Math.min(Math.max(0, now - run.lastFrameAt) / 1000, MAX_FRAME_SECONDS);
      run.lastFrameAt = now;

      knockOutBlocks(time);
      fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
      drawPuffs(fxCtx, atlas, run.puffs, time, dt);
      drawFlash(fxCtx, run, time);
      drawDebris(fxCtx, run, time, dt);

      run.frameId = requestAnimationFrame(frame);
    }

    /* `image` is the photo being blown away; the next photo must already be
       showing underneath. Origin is in CSS pixels relative to the canvases. */
    function play({ image, originX, originY, duration }) {
      cancel();
      const layout = measure(wreckCanvas);
      if (!layout.width || !layout.height || !image.naturalWidth) return false;

      wreckCanvas.width = Math.round(layout.width * layout.ratio);
      wreckCanvas.height = Math.round(layout.height * layout.ratio);
      fxCanvas.width = Math.ceil(layout.width / layout.fxScale);
      fxCanvas.height = Math.ceil(layout.height / layout.fxScale);
      fxCtx.imageSmoothingEnabled = false;

      const fit = coverRect(image, wreckCanvas.width, wreckCanvas.height);
      wreckCtx.drawImage(image, fit.x, fit.y, fit.width, fit.height);
      wreckCanvas.classList.add('is-active');

      const grid = buildBlocks(layout, originX, originY, duration);
      const now = performance.now();
      run = {
        layout,
        grid,
        originX,
        originY,
        duration,
        nextBlock: 0,
        puffs: buildPuffs(layout, grid, originX, originY, duration),
        debris: buildDebris(layout, sampleDebrisColours(image, layout, originX, originY), originX, originY, duration),
        startedAt: now,
        lastFrameAt: now,
        frameId: 0
      };
      run.frameId = requestAnimationFrame(frame);
      return true;
    }

    return { play, cancel };
  };
})(window.SimpleSMP = window.SimpleSMP || {});
