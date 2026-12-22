/* Simple SMP single-page reader and animated preview. */
(function () {
  'use strict';

  function initFlip(icon, overlay) {
    const canvas = icon.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const touch = matchMedia('(hover: none)');
    let visible = false;
    let hover = false;
    let frame = 0;
    // Sample the centre of each original texel, skipping compressed
    // boundaries, then build a crisp 1024 x 896 inventory sprite.
    const source = new Image();
    const texture = document.createElement('canvas');
    texture.width = 1024;
    texture.height = 896;
    const lid = new Path2D('M0 0H92V35H69V40H63V52H46V58H29V52H23V46H17V40H12V35H0Z');
    let ready = false;
    function buildSprite() {
      const grid = document.createElement('canvas');
      grid.width = 16;
      grid.height = 14;
      const pixels = grid.getContext('2d');
      pixels.imageSmoothingEnabled = false;
      pixels.drawImage(source,0,0,16,14);
      const blocks = texture.getContext('2d');
      const spans = [[8,11],[6,12],[4,13],[2,14],[0,15],[0,16],[0,15],
        [0,15],[0,16],[1,16],[2,14],[3,12],[4,10],[5,8]];
      const colors = pixels.getImageData(0,0,16,14).data;
      spans.forEach(([left,right],row) => {
        for (let col = left; col < right; col++) {
          const i = 4*(row*16+col);
          blocks.fillStyle = 'rgb(' + colors.slice(i,i+3).join(',') + ')';
          blocks.fillRect(64*col,64*row,64,64);
        }
      });
      ready = true;
      render();
    }
    let aimX = 0, aimY = 0, lookX = 0, lookY = 0;
    let yaw = 0, pitch = 0, view = 0;
    let direction = 1;
    let target = 0;
    let progress = 0;
    let last = 0;
    let time = 0;
    let pose = 0;
    let angle = 0;
    let height = 0;
    const ease = t => t*t*(3-2*t);
    const mix = (a,b) => a + (b-a)*pose;

    // The spine runs from the far top corner to the left tip.
    // Square it toward the viewer before swinging the right edge left.
    function project([x,y,z]) {
      const u = (x / 265 - .5)*35;
      const v = y / 278*56;
      const restX = 400 + 4.8*(u-v-.5);
      const restY = 240 + 4.8*(u+26*v/56+13) - z;
      const across = x*Math.cos(yaw) - y*Math.sin(yaw);
      const depth = x*Math.sin(yaw) + y*Math.cos(yaw);
      const openX = 400 + 1.15*across;
      const openY = 218 + 1.15*(depth*Math.sin(pitch) - z*Math.cos(pitch));
      return [restX + view*(openX-restX),restY + view*(openY-restY)];
    }

    function polygon(color, points) {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (const point of points) ctx.lineTo(...project(point));
      ctx.closePath();
      ctx.fill();
    }

    // Local x runs out from the binding, z through the paper stack.
    function hinge(x,y,z) {
      return [x*Math.cos(angle) - z*Math.sin(angle), y,
        height + x*Math.sin(angle) + z*Math.cos(angle)];
    }

    function cover(point, alpha, onlyLid) {
      if (!ready || alpha <= 0) return;
      const [x,y] = project(point(0,-139,height));
      const [right,ry] = project(point(265,-139,height));
      const [bottom,by] = project(point(0,139,height));
      const c = (bottom-x + (right-x)*56/35) / 82;
      const d = (by-y + (ry-y)*56/35) / 82;
      const a = (right-x)/35 - c;
      const b = (ry-y)/35 - d;
      ctx.save();
      ctx.transform(a,b,c,d,bottom-23*c,by-23*d);
      ctx.globalAlpha = alpha;
      if (onlyLid) ctx.clip(lid);
      ctx.drawImage(texture,0,0,92,81);
      ctx.restore();
    }

    function page(turn, moving) {
      const point = (u,y) => {
        const bend = moving ? turn - .24 * Math.sin(turn) * u : turn;
        return [215*u*Math.cos(bend), y, height + 215*u*Math.sin(bend)];
      };
      function patch(color,u,v,y,depth) {
        polygon(color,[point(u,y),point(v,y),point(v,y+depth),point(u,y+depth)]);
      }
      patch(moving ? '#fff1ba' : '#f8eaba',0,1,-108,216);
      for (const [u,v,y,d] of [[0,.09,-108,216],[.18,.91,-84,25],[.37,.52,-60,34],[.16,.68,-8,25],[.78,1,-8,25],[.32,.45,16,48],[.18,.9,64,22]]) {
        patch(u === 0 ? '#c5b993' : '#e1d3a3',u,v,y,d);
      }
    }

    function stack(point) {
      for (const [w,d,z,color] of [[265,139,height,'#602728'],[245,123,height-1,'#813638'],[229,115,height-2,'#482125']]) {
        polygon(color,[point(0,-d,z),point(w,-d,z),point(w,d,z),point(0,d,z)]);
      }
      polygon('#eedfb1',[point(215,-108,0),point(215,108,0),point(215,108,height-4),point(215,-108,height-4)]);
      polygon('#d9cc9e',[point(0,108,0),point(215,108,0),point(215,108,height-4),point(0,108,height-4)]);
      for (const x of [26,110,176]) {
        polygon('#f7e9bb',[point(x,108,0),point(x+33,108,0),point(x+33,108,height-4),point(x,108,height-4)]);
      }
    }

    const flat = (x,y,z) => [x,y,height-z];
    const closed = (x,y,z) => [x,y,height+z];
    // Seamless diagonal bands. Vary the intensity in small square steps
    // to preserve the inventory sprite's pixel texture.
    function glintTile(slope, tint) {
      const tile = document.createElement('canvas');
      tile.width = tile.height = 64;
      const brush = tile.getContext('2d');
      brush.fillStyle = tint;
      for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 64; x++) {
          const grain = Math.sin(37*x + 83*y) * .5 + .5;
          const phase = (x + slope*y + 2*Math.sin(y*Math.PI/16)) * Math.PI/64;
          const band = Math.pow(Math.cos(phase), 16);
          const streak = Math.pow(Math.cos(phase + .82), 72);
          brush.globalAlpha = .035 + (.58*band + .28*streak) * (.55 + .45*grain);
          brush.fillRect(x,y,1,1);
        }
      }
      return ctx.createPattern(tile,'repeat');
    }
    const purple = glintTile(1,'#bc60ff');
    const lilac = glintTile(-1,'#aa99ff');
    let glintTime = 0;

    function render() {
      paintBook();
      // Source-atop confines the moving light to the current silhouette,
      // including the edges of the individual turning sheets.
      ctx.save();
      ctx.globalCompositeOperation = 'source-atop';
      ctx.globalAlpha = 1 - .38*pose;
      ctx.scale(8,8);
      const offset = (glintTime / 42) % 64;
      ctx.translate(offset,0);
      ctx.fillStyle = purple;
      ctx.fillRect(-offset,-18,100,78);
      ctx.translate(-offset, (glintTime / 68) % 64);
      ctx.fillStyle = lilac;
      ctx.fillRect(0,-82,100,142);
      ctx.restore();
    }

    function paintBook() {
      ctx.clearRect(0,-140,800,620);
      pose = ease(progress);
      view = ease(Math.min(1,progress/.68));
      yaw = -.09 + .29*lookX;
      pitch = .98 - .20*lookY;
      angle = Math.PI * ease(Math.max(0,(progress-.18)/.82));
      height = mix(53,43);
      if (progress <= .18 && ready) return cover(closed,1,false);

      if (angle > Math.PI/2) {
        polygon("#602728",[[-6,-139,0],[6,-139,0],[6,139,0],[-6,139,0]]);
      }
      stack(flat);
      page(0,false);
      // The viewpoint is oblique. Switch faces when the projected
      // cover is edge-on, not while its outside is still visible.
      const [x,y] = project(hinge(0,0,0));
      const [u,v] = project(hinge(1,0,0));
      const [w,h] = project(hinge(0,1,0));
      const outside = (u-x)*(h-y) > (v-y)*(w-x);
      stack(hinge);
      if (outside) cover(hinge,1,true);
      else page(angle,false);
      // Release the sheets only as the front cover clears the binding.
      const spread = ease(Math.max(0,(progress-.54)/.46));
      if (spread) {
        const turns = [0,.5].map(phase => (time/360 + phase) % 1);
        for (const t of turns.sort((a,b) => b-a)) {
          const sweep = .5 - .5*Math.cos(t*Math.PI);
          page(spread * Math.PI * (direction > 0 ? sweep : 1-sweep),true);
        }
      }
      if (progress < .32) cover(closed,1-ease((progress-.18)/.14),false);
    }

    // Phones hold the book still while the page moves, and draw it at half rate.
    let scrolledAt = -Infinity;
    if (touch.matches) {
      addEventListener('scroll', () => { scrolledAt = performance.now(); }, { passive: true, capture: true }); // capture: on iPhone it is <main> that scrolls
    }

    function draw(now) {
      if (touch.matches) {
        if (now - scrolledAt < 140) last = now;
        if (now - last < 30) {
          frame = visible || target || progress ? requestAnimationFrame(draw) : 0;
          return;
        }
      }
      const dt = Math.max(0, Math.min(40,now-last));
      last = now;
      progress = target ? Math.min(1,progress+dt/460) : Math.max(0,progress-dt/350);
      const follow = 1 - Math.exp(-dt/80);
      lookX += (aimX-lookX)*follow;
      lookY += (aimY-lookY)*follow;
      time += dt;
      glintTime += dt;
      render();
      frame = visible || target || progress ? requestAnimationFrame(draw) : 0;
    }

    function update() {
      target = Number(overlay.hidden && !motion.matches && !document.hidden &&
        (hover || icon.matches(':focus-visible') || (touch.matches && visible)));
      if (!overlay.hidden || motion.matches || document.hidden) {
        cancelAnimationFrame(frame);
        frame = progress = 0;
        render();
      } else if ((visible || target) && !frame) {
        last = performance.now();
        frame = requestAnimationFrame(draw);
      }
    }
    // Phones show the book small, so they draw fewer pixels.
    if (touch.matches) {
      canvas.width = 800;
      canvas.height = 620;
    }
    ctx.scale(canvas.width/800,canvas.width/800);
    ctx.translate(0,140);
    ctx.imageSmoothingEnabled = false;
    source.onload = buildSprite;
    source.src = 'Images/rulebook.png';
    function followCursor(event) {
      if (event.pointerType === 'touch') return;
      const bounds = icon.getBoundingClientRect();
      aimX = 2*(event.clientX-bounds.left)/bounds.width - 1;
      aimY = 2*(event.clientY-bounds.top)/bounds.height - 1;
      // Reverse the page clock without jumping to a different leaf.
      const next = aimX > .15 ? -1 : aimX < -.15 ? 1 : direction;
      if (next !== direction) {
        direction = next;
        time = 360 - (time % 360);
      }
    }
    icon.addEventListener('pointerenter', event => {
      hover = event.pointerType !== 'touch';
      followCursor(event);
      update();
    });
    icon.addEventListener('pointermove', followCursor);
    icon.addEventListener('pointerleave', () => {
      hover = false;
      aimX = aimY = 0;
      update();
    });
    icon.addEventListener('focus', update);
    icon.addEventListener('blur', update);
    motion.addEventListener('change', update);
    document.addEventListener('visibilitychange', update);
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio >= 0.7;
      update();
    }, { threshold: 0.7, rootMargin: '-64px 0px -48px' });
    observer.observe(icon);
    return update;
  }

  function initRulebook() {
    const icon = document.querySelector('.icon-book');
    const overlay = document.querySelector('.mcbook');
    if (!icon || !overlay) return;

    const book = overlay.querySelector('.mcbook__book');
    const pages = Array.from(overlay.querySelectorAll('.mc-page'));
    const previous = overlay.querySelector('.mcbook__arrow--prev');
    const next = overlay.querySelector('.mcbook__arrow--next');
    const close = overlay.querySelector('.mcbook__close');
    const controls = [previous, next, close];
    const updateFlip = initFlip(icon, overlay);
    let first = 0;
    let isOpen = false;


    function show(index) {
      first = Math.max(0, Math.min(pages.length - 1, index));
      paper.scrollTop = 0;
      pages.forEach((page, i) => {
        const isShown = i === first;
        page.classList.toggle('is-shown', isShown);
        page.setAttribute('aria-hidden', String(!isShown));
      });
      previous.disabled = first === 0;
      next.disabled = first + 1 >= pages.length;
    }

    function turn(direction) {
      show(first + direction);
      // A disabled button cannot keep focus; hand it to the next control.
      if (document.activeElement && document.activeElement.disabled) close.focus({ preventScroll: true });
    }

    function open() {
      isOpen = true;
      overlay.hidden = false;
      document.documentElement.classList.add('has-book');
      show(0);
      updateFlip();
      next.focus({ preventScroll: true });
    }

    function shut() {
      isOpen = false;

      overlay.hidden = true;
      document.documentElement.classList.remove('has-book');
      icon.focus({ preventScroll: true });
      updateFlip();
    }

    let start = null;
    const paper = book.querySelector('.mcbook__pages');
    paper.addEventListener('touchstart', event => {
      start = event.touches.length === 1 ? event.touches[0] : null;
    }, { passive: true });
    paper.addEventListener('touchend', event => {
      if (!start) return;
      const end = event.changedTouches[0];
      const dx = end.clientX - start.clientX;
      const dy = end.clientY - start.clientY;
      start = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) turn(dx < 0 ? 1 : -1);
    }, { passive: true });
    paper.addEventListener('touchcancel', () => { start = null; });

    icon.addEventListener('click', open);
    close.addEventListener('click', shut);
    previous.addEventListener('click', () => turn(-1));
    next.addEventListener('click', () => turn(1));
    overlay.addEventListener('click', (event) => {
      if (!book.contains(event.target)) shut();
    });


    document.addEventListener('keydown', (event) => {
      if (!isOpen || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        shut();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        turn(1);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        turn(-1);
      } else if (event.key === 'Tab') {
        // Keep keyboard focus inside the open book.
        const enabled = controls.filter((control) => !control.disabled);
        const index = enabled.indexOf(document.activeElement);
        const target = event.shiftKey
          ? enabled[(index <= 0 ? enabled.length : index) - 1]
          : enabled[(index + 1) % enabled.length];
        event.preventDefault();
        target.focus();
      }
    }, true);

    show(0);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initRulebook, { once: true });
  } else {
    initRulebook();
  }
})();
