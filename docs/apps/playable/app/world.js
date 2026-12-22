/**
 * The game's own art spilling out of the phone: a hero standing on the title and a
 * handful of props that fall, bounce off the phone and the type, and can be thrown.
 * Tapping inside the ad makes the hero react and shakes loose more props.
 *
 * Circles against rectangles, structure-of-arrays, no allocation per frame. The loop
 * stops once everything is at rest, so an idle page leaves the CPU to the ad.
 */
(function (global) {
  'use strict';

  const ART = 'assets/worlds/';
  const MAX = 36;
  const GRAVITY = 2100;
  const STEP = 1 / 120;
  const HERO_FPS = 9;
  const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);

  /**
   * hero.sheet: columns, frame size, first/count of the idle and hit loops
   * still: picture for the closed strip
   * props: [art, radius, how many], radius in px at full size
   */
  const WORLDS = {
    camp: {
      still: 'scorpion-still',
      hero: { art: 'scorpion', w: 422, h: 360, cols: 6, idle: [0, 14], hit: [14, 10], foot: 0.36 },
      props: [['crate', 34, 5], ['coin', 23, 9], ['ammo', 36, 2]]
    },
    casino: {
      still: 'glove',
      hero: { art: 'glove', w: 300, h: 272, foot: 0.4, punch: true },
      props: [['chip-red', 27, 6], ['chip-blue', 27, 5], ['chip-green', 27, 5], ['saw', 30, 2]]
    },
    depot: {
      still: 'bus',
      hero: { art: 'bus', w: 441, h: 426, foot: 0.4, drive: true },
      props: [['star-coin', 25, 7], ['ufo', 36, 2], ['magnet', 32, 3], ['horn', 30, 3], ['van', 40, 1]]
    },
    border: {
      props: [['order', 42, 7]],
      pines: true
    }
  };

  /** Seeded, so a game always drops its props the same way. */
  function mulberry32(seed) {
    return function () {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const images = {};
  function load(name) {
    if (!images[name]) {
      const image = new Image();
      image.src = `${ART}${name}.webp`;
      images[name] = image;
    }
    return images[name];
  }

  class World {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.x = new Float32Array(MAX);
      this.y = new Float32Array(MAX);
      this.vx = new Float32Array(MAX);
      this.vy = new Float32Array(MAX);
      this.a = new Float32Array(MAX);
      this.va = new Float32Array(MAX);
      this.r = new Float32Array(MAX);
      this.base = new Float32Array(MAX); // radius before scaling to the room
      this.delay = new Float32Array(MAX);
      this.oldX = new Float32Array(MAX);
      this.oldY = new Float32Array(MAX);
      this.art = new Array(MAX).fill(null);
      this.n = 0;
      this.boxes = new Float32Array(16 * 4); // left, top, right, bottom
      this.boxCount = 0;
      this.width = 0;
      this.height = 0;
      this.region = [0, 0];
      this.hero = { x: 0, y: 0, size: 0, hit: -1, time: 0 };
      this.held = -1;
      this.calm = 0;
      this.active = false;
      this.still = global.matchMedia('(prefers-reduced-motion: reduce)');
      this.random = Math.random;
      this.frame = this.frame.bind(this);
      this.bindPointer();
      document.addEventListener('visibilitychange', () => { if (!document.hidden) this.wake(); });
    }

    /** Switches to a game's world and drops its props in. */
    show(name) {
      this.name = name;
      this.def = WORLDS[name] || null;
      this.n = 0;
      this.held = -1;
      this.hero.hit = -1;
      if (!this.def) return;
      this.random = mulberry32(name.length * 7919);
      this.def.props.forEach(([art, radius, count]) => {
        for (let i = 0; i < count && this.n < MAX; i++) this.add(load(art), radius);
      });
      if (this.def.hero) load(this.def.hero.art);
      this.key = '';
    }

    add(image, radius) {
      const i = this.n++;
      this.art[i] = image;
      this.base[i] = radius;
      this.a[i] = (this.random() - 0.5) * 1.4;
    }

    /**
     * Tells the world where the page's solid parts are, in canvas pixels.
     * @param {number} width
     * @param {number} height
     * @param {Array<number[]>} boxes  [left, top, right, bottom], first the title lines
     * @param {{left:number,right:number,top:number,floor:number,spawn:number}} room
     *   open area the hero and props live in; spawn is the height props fall from
     */
    arrange(width, height, boxes, room) {
      const ratio = Math.min(2, global.devicePixelRatio || 1);
      this.width = width;
      this.height = height;
      this.canvas.width = Math.round(width * ratio);
      this.canvas.height = Math.round(height * ratio);
      this.ratio = ratio;
      this.boxCount = Math.min(16, boxes.length);
      for (let i = 0; i < this.boxCount; i++) this.boxes.set(boxes[i], i * 4);
      this.room = room;

      const open = room.floor - room.top;
      const def = this.def;
      if (!def) return;
      const hero = this.hero;
      if (def.hero) {
        const size = Math.min(open * 1.02, (room.right - room.left) * 0.8, 400);
        hero.size = size < 90 ? 0 : size;
        const w = (hero.size * def.hero.w) / def.hero.h;
        hero.x = Math.min(room.right - w * 0.5, room.left + (room.right - room.left) * 0.68);
        hero.y = room.floor;
      } else {
        hero.size = 0;
      }
      this.crowded = open < 70 || room.right - room.left < 90;
      if (this.crowded) hero.size = 0;
      const unit = clamp(open / 420, 0.5, 1);
      const same = this.key === this.name && Math.abs(unit / this.unit - 1) < 0.12;
      if (same) {
        // The page only shifted (a strip grew under the pointer): carry the props along
        const dx = room.left - this.left;
        const dy = room.floor - this.floor;
        for (let i = 0; i < this.n; i++) {
          this.x[i] += dx;
          if (this.delay[i] <= 0) this.y[i] += dy;
        }
      } else {
        this.key = this.name;
        this.unit = unit;
        for (let i = 0; i < this.n; i++) {
          this.r[i] = this.base[i] * unit;
          this.place(i, 0.25 + i * 0.09);
        }
      }
      this.left = room.left;
      this.floor = room.floor;
      if (this.still.matches) this.settle();
      this.draw(); // resizing cleared the canvas
      this.wake();
    }

    /** Puts a prop above the page, to fall after `delay` seconds. */
    place(i, delay) {
      const { left, right } = this.room;
      const r = this.r[i];
      this.x[i] = left + r + this.random() * Math.max(1, right - left - r * 2);
      this.y[i] = this.room.spawn - r * 2;
      this.vx[i] = (this.random() - 0.5) * 160;
      this.vy[i] = 0;
      this.va[i] = (this.random() - 0.5) * 6;
      this.delay[i] = delay;
    }

    /** Reduced motion: work out where everything lands, then draw that once. */
    settle() {
      for (let i = 0; i < 1400; i++) this.step(STEP);
    }

    setActive(on) {
      this.active = on;
      this.canvas.hidden = !on;
      if (on) this.wake();
    }

    wake() {
      this.calm = 0;
      if (this.running || !this.active || !this.def) return;
      this.running = true;
      this.last = 0;
      requestAnimationFrame(this.frame);
    }

    /** A tap inside the ad, as a fraction of its width and height. */
    tap() {
      if (!this.active || !this.def || this.still.matches) return;
      if (this.hero.hit < 0) this.hero.hit = 0;
      this.shake(420);
    }

    /** Something worth celebrating: everything jumps. */
    cheer() {
      if (this.active && !this.still.matches) this.shake(1150);
    }

    shake(power) {
      for (let i = 0; i < this.n; i++) {
        if (this.delay[i] > 0) continue;
        this.vy[i] -= power * (0.5 + this.random() * 0.8);
        this.vx[i] += (this.random() - 0.5) * power * 0.7;
        this.va[i] += (this.random() - 0.5) * 9;
      }
      this.wake();
    }

    /* ---- Simulation ---- */
    step(dt) {
      if (this.crowded) return;
      const { x, y, vx, vy, a, va, r, delay, boxes, n } = this;
      const hero = this.hero;
      for (let i = 0; i < n; i++) {
        if (delay[i] > 0) { delay[i] -= dt; continue; }
        if (i === this.held) {
          vx[i] = clamp((this.px - x[i]) * 24, -2600, 2600);
          vy[i] = clamp((this.py - y[i]) * 24, -2600, 2600);
        } else {
          vy[i] += GRAVITY * dt;
        }
        x[i] += vx[i] * dt;
        y[i] += vy[i] * dt;
        a[i] += va[i] * dt;

        if (x[i] < r[i]) { x[i] = r[i]; vx[i] = Math.abs(vx[i]) * 0.4; }
        if (x[i] > this.width - r[i]) { x[i] = this.width - r[i]; vx[i] = -Math.abs(vx[i]) * 0.4; }
        // Fell through a gap: come back from the top a little later
        if (y[i] > this.height + r[i] * 2) { this.place(i, 0.6 + this.random() * 2); continue; }

        for (let b = 0; b < this.boxCount; b++) {
          const o = b * 4;
          const nx = clamp(x[i], boxes[o], boxes[o + 2]);
          const ny = clamp(y[i], boxes[o + 1], boxes[o + 3]);
          let dx = x[i] - nx;
          let dy = y[i] - ny;
          let d = dx * dx + dy * dy;
          if (d >= r[i] * r[i]) continue;
          if (d === 0) { // centre is inside: leave through the nearest side, never the bottom
            const up = y[i] - boxes[o + 1];
            const left = x[i] - boxes[o];
            const right = boxes[o + 2] - x[i];
            if (up <= left && up <= right) { dx = 0; dy = -1; y[i] = boxes[o + 1]; } else if (left < right) { dx = -1; dy = 0; x[i] = boxes[o]; } else { dx = 1; dy = 0; x[i] = boxes[o + 2]; }
            d = 0;
          } else {
            d = Math.sqrt(d);
            dx /= d;
            dy /= d;
          }
          this.bounce(i, dx, dy, r[i] - d);
        }
        // The hero is a solid circle props roll off
        if (hero.size) {
          const hr = hero.size * this.def.hero.foot;
          const dx = x[i] - hero.x;
          const dy = y[i] - (hero.y - hr);
          const d = Math.sqrt(dx * dx + dy * dy) || 1;
          if (d < hr + r[i]) this.bounce(i, dx / d, dy / d, hr + r[i] - d);
        }
      }

      for (let i = 0; i < n; i++) {
        if (delay[i] > 0) continue;
        for (let j = i + 1; j < n; j++) {
          if (delay[j] > 0) continue;
          const dx = x[j] - x[i];
          const dy = y[j] - y[i];
          const min = r[i] + r[j];
          const dd = dx * dx + dy * dy;
          if (dd >= min * min || dd === 0) continue;
          const d = Math.sqrt(dd);
          const nx = dx / d;
          const ny = dy / d;
          const mi = r[i] * r[i];
          const mj = r[j] * r[j];
          const share = mj / (mi + mj);
          const push = (min - d) * 0.8;
          x[i] -= nx * push * share;
          y[i] -= ny * push * share;
          x[j] += nx * push * (1 - share);
          y[j] += ny * push * (1 - share);
          const speed = (vx[j] - vx[i]) * nx + (vy[j] - vy[i]) * ny;
          if (speed < 0) {
            const impulse = -speed * (speed < -80 ? 1.25 : 1);
            vx[i] -= nx * impulse * share;
            vy[i] -= ny * impulse * share;
            vx[j] += nx * impulse * (1 - share);
            vy[j] += ny * impulse * (1 - share);
          }
        }
      }
    }

    bounce(i, nx, ny, depth) {
      const { x, y, vx, vy, va, r } = this;
      x[i] += nx * depth;
      y[i] += ny * depth;
      const speed = vx[i] * nx + vy[i] * ny;
      if (speed < 0) {
        const back = speed < -90 ? 1.34 : 1;
        vx[i] -= nx * speed * back;
        vy[i] -= ny * speed * back;
      }
      // Friction along the surface turns sliding into rolling
      const slide = -vx[i] * ny + vy[i] * nx;
      const keep = 0.988;
      vx[i] -= -ny * slide * (1 - keep);
      vy[i] -= nx * slide * (1 - keep);
      va[i] += (slide / r[i] - va[i]) * 0.12;
    }

    /** Remembers where the props are, for moved(). */
    mark() {
      this.calm = 1;
      this.oldX.set(this.x);
      this.oldY.set(this.y);
    }

    moved() {
      for (let i = 0; i < this.n; i++) {
        if (this.delay[i] > 0 || Math.abs(this.x[i] - this.oldX[i]) + Math.abs(this.y[i] - this.oldY[i]) > 3) return true;
      }
      return false;
    }

    /* ---- Loop and drawing ---- */
    frame(now) {
      if (!this.active || document.hidden || !this.def) { this.running = false; return; }
      const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : STEP * 2;
      this.last = now;
      const hero = this.hero;

      if (!this.still.matches) {
        if (this.calm < 45) {
          const steps = Math.min(6, Math.max(1, Math.round(dt / STEP)));
          for (let s = 0; s < steps; s++) this.step(STEP);
          // Piles always tremble a little, so judge rest by distance over half a second
          if (this.held >= 0 || ++this.calm === 1) this.mark();
          if (this.calm >= 45 && this.moved()) this.calm = 0;
        }
        hero.time += dt;
        if (hero.hit >= 0) { hero.hit += dt; if (hero.hit > 0.75) hero.hit = -1; }
      }

      this.draw();
      const resting = this.still.matches || (this.calm >= 45 && hero.hit < 0);
      if (!resting) { requestAnimationFrame(this.frame); return; }
      // At rest only the hero's idle loop is left, which needs a few frames a second
      this.running = false;
      if (hero.size && !this.still.matches) {
        clearTimeout(this.idleTimer);
        this.idleTimer = setTimeout(() => {
          if (this.running || !this.active || document.hidden) return;
          this.running = true;
          this.last = 0;
          hero.time += 1 / HERO_FPS;
          requestAnimationFrame(this.frame);
        }, 1000 / HERO_FPS);
      }
      // Art may still be decoding on the first pass
      if (this.pending) setTimeout(() => this.wake(), 120);
    }

    draw() {
      const { ctx, x, y, a, r, ratio } = this;
      this.pending = false;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, this.width, this.height);
      if (this.def.pines) this.drawPines();
      if (this.crowded) return;
      if (this.hero.size) this.drawHero();
      for (let i = 0; i < this.n; i++) {
        const image = this.art[i];
        if (!image.naturalWidth) { this.pending = true; continue; }
        if (this.delay[i] > 0) continue;
        const k = (r[i] * 2.16) / Math.max(image.naturalWidth, image.naturalHeight);
        const cos = Math.cos(a[i]) * ratio;
        const sin = Math.sin(a[i]) * ratio;
        ctx.setTransform(cos, sin, -sin, cos, x[i] * ratio, y[i] * ratio);
        const w = image.naturalWidth * k;
        const h = image.naturalHeight * k;
        ctx.drawImage(image, -w / 2, -h / 2, w, h);
      }
    }

    drawHero() {
      const { ctx, hero, ratio } = this;
      const def = this.def.hero;
      const image = load(def.art);
      if (!image.naturalWidth) { this.pending = true; return; }
      const h = hero.size;
      const w = (h * def.w) / def.h;
      const hit = hero.hit < 0 ? 0 : Math.sin(Math.min(1, hero.hit / 0.75) * Math.PI);
      if (def.cols) {
        const [first, count] = hero.hit >= 0 ? def.hit : def.idle;
        const at = hero.hit >= 0 ? Math.min(count - 1, Math.floor((hero.hit / 0.75) * count)) : Math.floor(hero.time * HERO_FPS) % count;
        const cell = first + at;
        ctx.drawImage(image, (cell % def.cols) * def.w, Math.floor(cell / def.cols) * def.h, def.w, def.h, hero.x - w / 2, hero.y - h, w, h);
        return;
      }
      // Single pictures breathe a little, and lunge or hop when hit
      const breathe = Math.sin(hero.time * 3) * 0.012;
      const sx = 1 - breathe + (def.punch ? hit * 0.12 : 0);
      const sy = 1 + breathe - (def.drive ? hit * 0.08 : 0);
      const dx = def.punch ? -hit * h * 0.55 : 0;
      const dy = def.drive ? -hit * h * 0.16 : 0;
      ctx.setTransform(ratio * sx, 0, 0, ratio * sy, (hero.x + dx) * ratio, (hero.y + dy) * ratio);
      ctx.drawImage(image, -w / 2, -h, w, h);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    }

    /** The border post's tree line, in the page's own ink. */
    drawPines() {
      const { ctx, width, height } = this;
      const random = mulberry32(12);
      ctx.fillStyle = getComputedStyle(this.canvas).color;
      for (let layer = 0; layer < 3; layer++) {
        ctx.globalAlpha = 0.05 + layer * 0.035;
        const tall = height * (0.62 - layer * 0.13);
        for (let px = -40; px < width + 40; px += 46 + random() * 58) {
          const h = tall * (0.62 + random() * 0.5);
          const half = h * 0.17;
          ctx.beginPath();
          ctx.moveTo(px, height - h);
          for (let k = 1; k <= 5; k++) {
            ctx.lineTo(px + (half * k) / 5, height - h + (h * k) / 5.4);
            ctx.lineTo(px + (half * k) / 9, height - h + (h * k) / 5.6);
          }
          for (let k = 5; k >= 1; k--) {
            ctx.lineTo(px - (half * k) / 9, height - h + (h * k) / 5.6);
            ctx.lineTo(px - (half * k) / 5, height - h + (h * k) / 5.4);
          }
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    /* ---- Throwing props ---- */
    bindPointer() {
      const { canvas } = this;
      const point = (event) => {
        const box = canvas.getBoundingClientRect();
        this.px = event.clientX - box.left;
        this.py = event.clientY - box.top;
      };
      const pick = () => {
        for (let i = this.n - 1; i >= 0; i--) {
          if (this.delay[i] <= 0 && Math.hypot(this.px - this.x[i], this.py - this.y[i]) < this.r[i] * 1.15) return i;
        }
        return -1;
      };
      const onHero = () => this.hero.size && Math.abs(this.px - this.hero.x) < this.hero.size * 0.4
        && this.py < this.hero.y && this.py > this.hero.y - this.hero.size;
      canvas.addEventListener('pointerdown', (event) => {
        if (this.still.matches) return;
        point(event);
        this.held = pick();
        if (this.held >= 0) {
          canvas.setPointerCapture(event.pointerId);
          this.wake();
        } else if (onHero()) {
          this.tap();
        }
      });
      canvas.addEventListener('pointermove', (event) => {
        point(event);
        if (this.held < 0) canvas.style.cursor = !this.still.matches && pick() >= 0 ? 'grab' : onHero() ? 'pointer' : '';
        else canvas.style.cursor = 'grabbing';
      });
      const drop = () => { this.held = -1; canvas.style.cursor = ''; };
      canvas.addEventListener('pointerup', drop);
      canvas.addEventListener('pointercancel', drop);
    }
  }

  global.World = World;
  global.WORLDS = WORLDS;
})(typeof window !== 'undefined' ? window : globalThis);
