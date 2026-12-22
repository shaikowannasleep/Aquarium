/**
 * School: how the shoal moves. No drawing here, so it also runs without a screen.
 *
 * - State is Structure-of-Arrays; step() allocates nothing.
 * - Free swimming is plain Reynolds (separation, alignment, cohesion) over a
 *   uniform grid built by counting sort, with at most 7 neighbours per fish.
 * - Spelling is the same fish with one extra pull towards a sampled point.
 * - Units are CSS pixels. The plane z = 0 lies exactly on the page.
 */
(function (global) {
  'use strict';

  const TAU = Math.PI * 2;
  const HEROES = 7;
  const SHADES = 4;
  const CELL = 46;
  const EDGE = 150;
  const MAX_DRY = 8;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  class School {
    constructor(count) {
      this.n = count;
      this.w = 1; this.h = 1; this.scale = 1; this.time = 0;
      const f32 = () => new Float32Array(count);
      this.x = f32(); this.y = f32(); this.z = f32();
      this.vx = f32(); this.vy = f32(); this.vz = f32();
      this.yaw = f32(); this.pitch = f32(); this.lean = f32(); this.deep = f32();
      this.size = f32(); this.rest = f32(); this.phase = f32(); this.wag = f32();
      this.shade = new Uint8Array(count);
      this.tx = f32(); this.ty = f32(); this.tz = f32();
      this.tint = new Float32Array(count * 3); this.tinted = f32(); this.wantTint = new Uint8Array(count);
      this.held = new Uint8Array(count);
      this.formSize = 0; this.formKey = '';
      this.order = new Int32Array(count); this.cellOf = new Int32Array(count);
      this.start = new Int32Array(1);
      this.dry = new Float32Array(MAX_DRY * 4); this.dryCount = 0;
      this.px = -9999; this.py = -9999; this.lookX = 0; this.lookY = 0;
      this.current = 1; this.rush = 0;

      let seed = 20011011;
      const rnd = this.rnd = () => { // mulberry32: the same shoal on every visit
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      for (let i = 0; i < count; i++) {
        const hero = i < HEROES;
        this.phase[i] = rnd() * TAU;
        this.shade[i] = hero || rnd() < 0.08 ? 0 : 1 + Math.floor(rnd() * (SHADES - 1));
        this.rest[i] = hero ? 100 + rnd() * 95 : i % 4 === 0 ? 20 + rnd() * 24 : 0;
        this.lean[i] = 0.12 + rnd() * 0.6;
        this.deep[i] = hero ? -60 + rnd() * 240 : -80 + rnd() * 190;
        this.wag[i] = 1;
      }
    }

    resize(w, h) {
      this.w = w; this.h = h;
      this.scale = clamp(w / 1200, 0.62, 1.15);
      this.cols = Math.ceil((w + EDGE * 2) / CELL);
      this.rows = Math.ceil((h + EDGE * 2) / CELL);
      this.start = new Int32Array(this.cols * this.rows + 1);
      this.formKey = '';
    }

    /** Opening shot: everyone waits far off to the left, behind the page. */
    gather() {
      for (let i = 0; i < this.n; i++) {
        const hero = i < HEROES;
        this.x[i] = -this.w * (hero ? this.rnd() * 0.45 : 0.1 + this.rnd() * 0.5);
        this.y[i] = this.h * (hero ? (i + 0.5) / HEROES : 0.5 + (this.rnd() - 0.5) * 0.7);
        this.z[i] = hero ? this.deep[i] : -500 + this.rnd() * 700;
        this.vx[i] = 300;
        this.yaw[i] = this.lean[i];
        this.size[i] = this.rest[i] * this.scale;
      }
    }

    /** Points for a word or a picture, one per fish, filling a w × h box. A slash starts a new line. */
    sample(form, w, h, font) {
      const W = 720, H = Math.max(60, Math.round((W * h) / w));
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d', { willReadFrequently: true });
      if (typeof form === 'function') {
        const k = Math.min(W / 160, H / 100);
        g.translate((W - 160 * k) / 2, (H - 100 * k) / 2);
        g.scale(k, k);
        form(g);
      } else {
        g.font = `900 200px ${font}`;
        const rows = form.split('/'), gapY = rows.length > 1 ? H * 0.045 : 0;
        const rowH = (H - gapY * (rows.length - 1)) / rows.length;
        rows.forEach((row, i) => {
          const m = g.measureText(row);
          const mw = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
          const mh = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
          // letters may stretch to fill the box, but only so far
          let sx = W / mw, sy = rowH / mh;
          if (sx > sy * 1.35) sx = sy * 1.35; else if (sy > sx * 1.7) sy = sx * 1.7;
          g.save();
          g.translate((W - mw * sx) / 2, i * (rowH + gapY) + (rowH - mh * sy) / 2);
          g.scale(sx, sy);
          g.fillText(row, m.actualBoundingBoxLeft, m.actualBoundingBoxAscent);
          g.restore();
        });
      }
      const px = g.getImageData(0, 0, W, H).data;
      let ink = 0;
      for (let i = 3; i < px.length; i += 4) if (px[i] > 127) ink++;
      const free = this.n - HEROES, k = w / W;
      const inked = (x, y) => x >= 0 && x < W && y >= 0 && y < H && px[((y | 0) * W + (x | 0)) * 4 + 3] > 127;
      let s = Math.sqrt(ink / free) * 0.8 || 4, pts;
      do {
        pts = [];
        const dx = s * 1.3, dy = s * 0.77;
        for (let row = 0, y = dy / 2; y < H; y += dy, row++) {
          for (let x = row & 1 ? dx : dx / 2; x < W; x += dx) {
            const o = ((y | 0) * W + (x | 0)) * 4;
            // the whole body has to fit in the stroke, or the gap in a 6 closes up
            if (inked(x - s * 0.6, y) && inked(x + s * 0.6, y) && inked(x, y - s * 0.3) && inked(x, y + s * 0.3)) pts.push(x * k, y * k, px[o] / 255, px[o + 1] / 255, px[o + 2] / 255);
          }
        }
        s *= 1.02;
      } while (pts.length / 5 > free);
      return { pts, size: s * 2 * k };
    }

    /** Give each point to a nearby fish: slice both sets into columns, then sort by height. */
    spell(key, form, box, font) {
      if (this.formKey === key) return false;
      this.formKey = key;
      const { pts, size } = this.sample(form, box.w, box.h, font);
      const m = pts.length / 5, free = this.n - HEROES, picture = typeof form === 'function';
      const fish = Array.from({ length: free }, (_, i) => i + HEROES);
      const dots = Array.from({ length: m }, (_, i) => i);
      const cols = 24;
      fish.sort((a, b) => this.x[a] - this.x[b]);
      dots.sort((a, b) => pts[a * 5] - pts[b * 5]);
      this.held.fill(0);
      this.wantTint.fill(0);
      for (let c = 0; c < cols; c++) {
        const d = dots.slice((c * m / cols) | 0, ((c + 1) * m / cols) | 0).sort((a, b) => pts[a * 5 + 1] - pts[b * 5 + 1]);
        const f = fish.slice((c * free / cols) | 0, ((c + 1) * free / cols) | 0).sort((a, b) => this.y[a] - this.y[b]);
        for (let i = 0; i < d.length && i < f.length; i++) {
          const a = f[i], o = d[i] * 5;
          this.held[a] = 1;
          this.tx[a] = pts[o]; this.ty[a] = pts[o + 1];
          this.tz[a] = (this.rnd() - 0.5) * size * 1.5;
          if (picture) {
            this.wantTint[a] = 1;
            for (let k = 0; k < 3; k++) this.tint[a * 3 + k] = pts[o + 2 + k];
          }
        }
      }
      this.formSize = size;
      return true;
    }

    release() {
      if (!this.formKey) return false;
      this.formKey = '';
      this.held.fill(0);
      this.wantTint.fill(0);
      return true;
    }

    /** Throw everyone outwards from a point, some of them towards the camera. */
    burst(cx, cy, power) {
      for (let i = HEROES; i < this.n; i++) {
        const dx = this.x[i] - cx, dy = this.y[i] - cy, d = Math.hypot(dx, dy) + 20, k = power * (0.5 + this.rnd());
        this.vx[i] += (dx / d) * k; this.vy[i] += (dy / d) * k; this.vz[i] += this.rnd() * power * 0.8;
      }
      this.rush = 1;
    }

    /** Put every fish where it is heading. Used when motion is off. */
    settle(ox, oy) {
      for (let i = 0; i < this.n; i++) {
        this.yaw[i] = this.lean[i]; this.pitch[i] = 0; this.tinted[i] = this.wantTint[i];
        if (this.held[i]) {
          this.x[i] = ox + this.tx[i]; this.y[i] = oy + this.ty[i]; this.z[i] = this.tz[i];
          this.size[i] = this.formSize;
          continue;
        }
        let hide = this.formKey !== '' && i >= HEROES;
        if (this.x[i] < 0 || this.x[i] > this.w) { this.x[i] = this.rnd() * this.w; this.y[i] = this.rnd() * this.h; }
        this.z[i] = i < HEROES && this.formKey ? -90 - i * 14 : this.deep[i];
        for (let r = 0; r < this.dryCount && !hide; r++) {
          const d = r * 4, m = this.rest[i] * 0.6;
          hide = this.x[i] > this.dry[d] - m && this.x[i] < this.dry[d + 2] + m && this.y[i] > this.dry[d + 1] - m && this.y[i] < this.dry[d + 3] + m;
        }
        this.size[i] = hide ? 0 : this.rest[i] * this.scale;
      }
    }

    grid() {
      const { start, cellOf, order, x, y, n, cols, rows } = this;
      start.fill(0);
      for (let i = 0; i < n; i++) {
        const cx = clamp(((x[i] + EDGE) / CELL) | 0, 0, cols - 1);
        const cy = clamp(((y[i] + EDGE) / CELL) | 0, 0, rows - 1);
        start[(cellOf[i] = cy * cols + cx)]++;
      }
      let sum = 0;
      for (let c = 0; c < start.length; c++) { sum += start[c]; start[c] = sum; }
      for (let i = n - 1; i >= 0; i--) order[--start[cellOf[i]]] = i;
    }

    /** ox, oy: where the word's box sits now. The carries keep fish with the page as it scrolls. */
    step(dt, ox, oy, carryWord, carryFree) {
      const { x, y, z, vx, vy, vz, yaw, pitch, lean, deep, size, rest, phase, wag, tx, ty, tz, tinted, wantTint, held, dry, order, start, cellOf, cols, rows, n, w, h } = this;
      this.time += dt;
      this.rush = Math.max(0, this.rush - dt * 1.3);
      this.grid();
      const ease = 1 - Math.exp(-dt * 5), turn = 1 - Math.exp(-dt * 7);
      const reach = clamp(w * 0.075, 56, 112), reach2 = reach * reach;
      const spelling = this.formKey !== '', focus = w * 0.2, rushing = this.rush > 0, topFree = 250 + this.rush * 1500;
      for (let i = 0; i < n; i++) {
        const hero = i < HEROES, inWord = held[i] === 1;
        let ax = 0, ay = 0, px = x[i], py = y[i] + (inWord ? carryWord * 0.86 : carryFree * 0.35), hide = false;
        if (inWord) {
          // arrive: a damped spring, stiff enough to read as type
          const dx = ox + tx[i] - px, dy = oy + ty[i] + Math.sin(this.time * 1.6 + tx[i] * 0.012) * 2.2 - py;
          ax = dx * 26 - vx[i] * 8.2;
          ay = dy * 26 - vy[i] * 8.2;
          const m = Math.hypot(ax, ay), cap = 5200;
          if (m > cap) { ax *= cap / m; ay *= cap / m; }
        } else if (rest[i] > 0) {
          let sx = 0, sy = 0, mx = 0, my = 0, gx = 0, gy = 0, k = 0;
          const c = cellOf[i], cx = c % cols, cy = (c / cols) | 0;
          for (let gyi = cy > 0 ? cy - 1 : 0; gyi <= cy + 1 && gyi < rows && k < 7; gyi++) {
            for (let gxi = cx > 0 ? cx - 1 : 0; gxi <= cx + 1 && gxi < cols && k < 7; gxi++) {
              const cell = gyi * cols + gxi;
              for (let q = start[cell]; q < start[cell + 1] && k < 7; q++) {
                const j = order[q];
                if (j === i || rest[j] === 0 || held[j]) continue;
                const dx = px - x[j], dy = py - y[j], d2 = dx * dx + dy * dy + 0.01;
                if (d2 > CELL * CELL) continue;
                sx += dx / d2; sy += dy / d2; mx += vx[j]; my += vy[j]; gx -= dx; gy -= dy; k++;
              }
            }
          }
          if (k) {
            ax += sx * 950 + (mx / k - vx[i]) * 1.1 + (gx / k) * 0.7;
            ay += sy * 950 + (my / k - vy[i]) * 1.1 + (gy / k) * 0.7;
          }
          if (hero) for (let j = 0; j < HEROES; j++) if (j !== i) { // big fish keep a body length apart
            const dx = px - x[j], dy = (py - y[j]) * 1.6, room = (size[i] + size[j]) * 0.62, d = Math.hypot(dx, dy) + 1;
            if (d < room) { const f = (1 - d / room) * 420; ax += (dx / d) * f; ay += ((dy || i - j) / d) * f; }
          }
          const drift = Math.sin(this.time * 0.35 + phase[i]) * 0.5, cruise = (hero ? 46 + (i % 3) * 14 : 74) * this.current;
          ax += (cruise - vx[i]) * (rushing ? 1.6 : 0.9);
          ay += (Math.sin(px * 0.004 + this.time * 0.3 + drift) * 26 - vy[i]) * (rushing ? 1.6 : 0.8);
          // text is dry land: fish go round it
          for (let r = 0; r < this.dryCount; r++) {
            const l = dry[r * 4] - 26, t = dry[r * 4 + 1] - 20, rr = dry[r * 4 + 2] + 26, b = dry[r * 4 + 3] + 20, pad = size[i] * 0.4;
            if (px > l - pad && px < rr + pad && py > t - pad && py < b + pad) {
              hide = hide || !hero || w < 800; // small fish duck under, big ones steer clear
              ay += (py - t < b - py ? -1 : 1) * 1500;
              vx[i] *= 1 - dt * 0.6;
            }
          }
        }
        const mx = px - this.px, my = py - this.py, md = mx * mx + my * my;
        let near = 0;
        if (md < reach2) {
          const d = Math.sqrt(md) + 0.01;
          near = 1 - d / reach;
          const f = near * (inWord ? 9500 : 3200);
          ax += (mx / d) * f; ay += (my / d) * f;
        }
        vx[i] += ax * dt; vy[i] += ay * dt;
        const sp = Math.hypot(vx[i], vy[i]), top = inWord ? 1700 : topFree;
        if (sp > top) { vx[i] *= top / sp; vy[i] *= top / sp; }
        px += vx[i] * dt; py += vy[i] * dt;
        const depth = inWord ? tz[i] + near * 150 : hero && spelling ? -90 - i * 14 : deep[i]; // big fish pass behind the word
        vz[i] += ((depth - z[i]) * 18 - vz[i] * 6.5) * dt;
        z[i] += vz[i] * dt;
        if (!inWord) {
          if (px > w + EDGE) px = 2 - EDGE; else if (px < -EDGE) px = w + EDGE - 2;
          if (py > h + EDGE) py = 2 - EDGE; else if (py < -EDGE) py = h + EDGE - 2;
        }
        x[i] = px; y[i] = py;
        // in a word they turn to look at you; otherwise they face where they go
        const calm = inWord ? clamp(1 - sp / 160, 0, 1) : 0;
        const go = sp > 6 ? (vx[i] >= 0 ? lean[i] * 0.6 : Math.PI - lean[i] * 0.6) : yaw[i];
        let look = clamp(Math.atan2(focus, this.lookX - px), 0.15, Math.PI - 0.15);
        if (look > 0.85 && look < Math.PI - 0.85) look = look < Math.PI / 2 ? 0.85 : Math.PI - 0.85; // head-on fish are too thin to read
        const climb = clamp(Math.atan2(vy[i], Math.abs(vx[i]) + 20), -1.1, 1.1);
        yaw[i] += (go + (look - go) * calm - yaw[i]) * turn;
        pitch[i] += (climb + (clamp((this.lookY - py) / h, -0.5, 0.5) * 0.7 - climb) * calm - pitch[i]) * turn;
        const want = inWord ? this.formSize : hide || (spelling && !hero) ? 0 : rest[i] * this.scale;
        size[i] += (want - size[i]) * (this.rush > 0.4 && !inWord ? ease * 0.3 : ease);
        tinted[i] += (wantTint[i] - tinted[i]) * (wantTint[i] ? ease : ease * 0.5);
        phase[i] += dt * (hero ? 5 : 7 + sp * 0.03);
        wag[i] = clamp(0.75 + sp * 0.004, 0.75, 1.7);
      }
    }
  }

  Object.assign(School, { HEROES, SHADES, MAX_DRY });
  global.School = School;
})(typeof window !== 'undefined' ? window : globalThis);
