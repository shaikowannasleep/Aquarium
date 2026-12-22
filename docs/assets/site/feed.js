/**
 * Feed: the small playable inside the phone. Tap to drop food, five clownfish race for it.
 * It plays itself until the first tap, the way an ad has to teach without words.
 */
(function (global) {
  'use strict';
  const GOAL = 24, FISH = 5, MAX_FOOD = 40, MAX_BITS = 60, FRAMES = 12, TAU = Math.PI * 2;

  const STREAK = Array.from({ length: 25 }, (_, i) => `×${i}`);

  function start(root, { still: isStill, sound, strip }) {
    const canvas = root.querySelector('canvas'), g = canvas.getContext('2d');
    const bar = root.querySelector('.meter i'), end = root.querySelector('.feed-end');
    const fx = new Float32Array(FISH), fy = new Float32Array(FISH), va = new Float32Array(FISH), vb = new Float32Array(FISH);
    const dir = new Float32Array(FISH), face = new Float32Array(FISH), gulp = new Float32Array(FISH);
    const ox = new Float32Array(MAX_FOOD), oy = new Float32Array(MAX_FOOD), ov = new Float32Array(MAX_FOOD);
    // bubbles, crumbs and ripples share one pool: x, y, vx, vy, life, kind
    const bits = new Float32Array(MAX_BITS * 6);
    let bit = 0, streak = 0, streakT = 0, streakX = 0, streakY = 0;
    let food = 0, eaten = 0, touched = false, nextDemo = 0.6, w = 0, h = 0, t = 0, over = false, sky = '#8fdcff';

    function size() {
      const d = Math.min(global.devicePixelRatio || 1, 2);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = w * d; canvas.height = h * d;
      g.setTransform(d, 0, 0, d, 0, 0);
      sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#b9ecff'); sky.addColorStop(1, '#2fa3ec');
    }
    function reset() {
      eaten = 0; food = 0; over = false; end.hidden = true;
      bar.style.transform = 'scaleX(0)';
      for (let i = 0; i < FISH; i++) { fx[i] = w * (0.2 + 0.15 * i); fy[i] = h * (0.45 + 0.09 * (i % 3)); dir[i] = face[i] = 1; }
    }
    function spark(x, y, vx, vy, life, kind) {
      const o = (bit = (bit + 1) % MAX_BITS) * 6;
      bits[o] = x; bits[o + 1] = y; bits[o + 2] = vx; bits[o + 3] = vy; bits[o + 4] = life; bits[o + 5] = kind;
    }
    function drop(x, y) {
      spark(x, y, 0, 0, 1, 2);
      for (let k = 0; k < 3 && food < MAX_FOOD; k++) {
        ox[food] = Math.max(14, Math.min(w - 14, x + (k - 1) * 15)); oy[food] = Math.max(h * 0.19, Math.min(y, h * 0.7)) - (k & 1) * 10;
        ov[food++] = 32 + k * 9;
      }
    }
    function tap(x, y) {
      if (over) return;
      if (!touched) { touched = true; reset(); }
      drop(x, y);
      if (isStill()) { eaten = Math.min(GOAL, eaten + 3); food = 0; finish(); draw(); }
    }
    function finish() {
      bar.style.transform = `scaleX(${eaten / GOAL})`;
      if (eaten >= GOAL) {
        if (touched) { over = true; end.hidden = false; sound.win(); } else reset();
      }
    }
    canvas.addEventListener('click', (e) => { const r = canvas.getBoundingClientRect(); tap(e.clientX - r.left, e.clientY - r.top); });
    canvas.addEventListener('keydown', (e) => {
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); tap(w * (0.2 + 0.6 * ((t * 0.37) % 1)), h * 0.25); }
    });
    end.querySelector('button').addEventListener('click', () => { reset(); canvas.focus(); });

    function step(dt) {
      if (over || !w) return;
      t += dt;
      if (!touched && (nextDemo -= dt) < 0) { nextDemo = 2.1; drop(w * (0.5 + 0.32 * Math.sin(t * 1.7)), h * 0.24); }
      streakT -= dt;
      if (Math.sin(t * 2.3) * Math.sin(t * 5.1) > 0.93) spark(w * (0.15 + 0.7 * ((t * 7.3) % 1)), h * 0.9, 0, -55, 2.6, 0);
      for (let o = 0; o < bits.length; o += 6) if (bits[o + 4] > 0) {
        bits[o + 4] -= dt; bits[o] += (bits[o + 2] + (bits[o + 5] === 0 ? Math.sin(t * 5 + o) * 12 : 0)) * dt; bits[o + 1] += bits[o + 3] * dt;
      }
      for (let i = food - 1; i >= 0; i--) {
        oy[i] += ov[i] * dt; ox[i] += Math.sin(t * 3 + i) * 9 * dt;
        if (oy[i] > h * 0.88) { food--; ox[i] = ox[food]; oy[i] = oy[food]; ov[i] = ov[food]; } // swap-remove
      }
      for (let i = 0; i < FISH; i++) {
        let best = -1, bd = 1e9;
        for (let k = 0; k < food; k++) { const d = Math.hypot(ox[k] - fx[i], oy[k] - fy[i]) + ((k + i) % FISH) * 16; if (d < bd) { bd = d; best = k; } }
        const gx = best < 0 ? w * (0.5 + 0.34 * Math.sin(t * 0.5 + i * 1.4)) : ox[best], gy = best < 0 ? h * (0.52 + 0.15 * Math.sin(t * 0.7 + i * 2)) : oy[best];
        const dx = gx - fx[i], dy = gy - fy[i], d = Math.hypot(dx, dy) + 0.01, go = best < 0 ? 46 : 165;
        va[i] += ((dx / d) * go - va[i]) * Math.min(1, dt * 5); vb[i] += ((dy / d) * go - vb[i]) * Math.min(1, dt * 5);
        for (let j = 0; j < FISH; j++) if (j !== i) { const sx = fx[i] - fx[j], sy = fy[i] - fy[j], q = sx * sx + sy * sy; if (q < 3400) { va[i] += sx * 9 * dt; vb[i] += sy * 14 * dt; } }
        fx[i] += va[i] * dt; fy[i] += vb[i] * dt;
        if (va[i] * face[i] < -26) face[i] = -face[i]; // turn only when really going the other way, and turn in one go
        dir[i] += Math.max(-dt * 9, Math.min(dt * 9, face[i] - dir[i]));
        gulp[i] = Math.max(0, gulp[i] - dt * 4);
        if (best >= 0 && d < 17) { food--; ox[best] = ox[food]; oy[best] = oy[food]; ov[best] = ov[food]; gulp[i] = 1; eaten++;
          streak = streakT > 0 ? streak + 1 : 1; streakT = 0.9; streakX = fx[i]; streakY = fy[i];
          for (let q = 0; q < 5; q++) spark(fx[i], fy[i], Math.cos(q * 1.26 + t) * 70, Math.sin(q * 1.26 + t) * 70, 0.5, 1);
          if (touched) sound.pop(streak);
          finish(); if (over) return; }
      }
    }

    function clown(i) {
      const s = w * 0.15 * (1 + (i % 3) * 0.14 + eaten * 0.012), wag = Math.sin(t * 11 + i * 2);
      if (strip) { // the 3D fish, one of its swimming frames
        const f = (((t * 9 + i * 2.7) % FRAMES) + FRAMES) % FRAMES | 0, L = s * 1.72, c = strip.height;
        g.save(); g.translate(fx[i], fy[i]); g.scale(Math.abs(dir[i]) < 0.15 ? 0.15 : dir[i], 1 + gulp[i] * 0.22); g.rotate(Math.max(-0.5, Math.min(0.5, vb[i] / 260)));
        g.drawImage(strip, f * c, 0, c, c, -L / 2, -L / 2, L, L);
        g.restore();
        return;
      }
      g.save(); g.translate(fx[i], fy[i]); g.scale(s * (Math.abs(dir[i]) < 0.15 ? 0.15 : dir[i]), s * (1 + gulp[i] * 0.22)); g.rotate(Math.max(-0.5, Math.min(0.5, vb[i] / 260)));
      g.fillStyle = '#ff5a1f'; g.strokeStyle = '#0d0d0f'; g.lineWidth = 0.045; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(-0.38, 0); g.quadraticCurveTo(-0.62, -0.3 + wag * 0.06, -0.78, -0.2 + wag * 0.1); g.quadraticCurveTo(-0.7, 0, -0.78, 0.2 + wag * 0.1); g.quadraticCurveTo(-0.62, 0.3 + wag * 0.06, -0.38, 0); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(-0.3, -0.2); g.quadraticCurveTo(-0.05, -0.56, 0.2, -0.24); g.fill(); g.stroke();
      g.beginPath(); g.ellipse(0, 0, 0.52, 0.32, 0, 0, TAU); g.fill();
      g.save(); g.clip(); g.fillStyle = '#e04509'; g.beginPath(); g.ellipse(0, 0.3, 0.6, 0.2, 0, 0, TAU); g.fill();
      g.strokeStyle = '#0d0d0f'; g.lineWidth = 0.17; bow(0.2); bow(-0.16); g.strokeStyle = '#fff'; g.lineWidth = 0.105; bow(0.2); bow(-0.16); g.restore();
      g.strokeStyle = '#0d0d0f'; g.lineWidth = 0.045; g.beginPath(); g.ellipse(0, 0, 0.52, 0.32, 0, 0, TAU); g.stroke();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(0.36, -0.07, 0.075, 0, TAU); g.fill(); g.fillStyle = '#0d0d0f'; g.beginPath(); g.arc(0.38, -0.07, 0.042, 0, TAU); g.fill();
      g.restore();
    }
    function bow(x) { g.beginPath(); g.moveTo(x, -0.4); g.quadraticCurveTo(x + 0.09, 0, x, 0.4); g.stroke(); }

    function draw() {
      if (!w || over) return;
      g.fillStyle = sky; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,255,255,.16)';
      for (let i = 0; i < 4; i++) { // light from the surface
        const x = w * (0.1 + i * 0.27) + Math.sin(t * 0.5 + i * 1.7) * 18, s = 14 + i * 7;
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x + s, 0); g.lineTo(x + s * 2.4 - 70, h * 0.8); g.lineTo(x - s - 70, h * 0.8); g.fill();
      }
      g.fillStyle = 'rgba(47,150,226,.35)'; g.beginPath(); g.moveTo(0, h * 0.4);
      for (let x = 0; x <= w + 8; x += 8) g.lineTo(x, h * 0.42 + Math.sin(x * 0.03 + t) * 7);
      g.lineTo(w, h); g.lineTo(0, h); g.fill();
      g.fillStyle = '#2f8fe0'; g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w + 8; x += 8) g.lineTo(x, h * 0.7 + Math.sin(x * 0.022 + 2) * 20);
      g.lineTo(w, h); g.fill();
      g.lineCap = 'round';
      for (let i = 0; i < 9; i++) { // anemone, home of the clownfish
        g.strokeStyle = i & 1 ? '#ff4f93' : '#ff86b5'; g.lineWidth = w * 0.045;
        const x = w * (0.56 + i * 0.043), sway = Math.sin(t * 1.4 + i * 0.6) * w * 0.03;
        g.beginPath(); g.moveTo(x, h * 0.95); g.quadraticCurveTo(x + sway * 0.3, h * 0.84, x + sway + (i - 4) * w * 0.012, h * (0.77 - 0.02 * (i % 3))); g.stroke();
      }
      g.fillStyle = '#ffe1a0'; g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w + 8; x += 8) g.lineTo(x, h * 0.91 + Math.sin(x * 0.028) * 6);
      g.lineTo(w, h); g.fill();
      g.fillStyle = '#7a2b00';
      for (let i = 0; i < food; i++) { g.beginPath(); g.arc(ox[i], oy[i], 4.5, 0, TAU); g.fill(); }
      for (let i = 0; i < FISH; i++) clown(i);
      for (let o = 0; o < bits.length; o += 6) {
        const life = bits[o + 4], kind = bits[o + 5];
        if (life <= 0) continue;
        g.globalAlpha = Math.min(1, life * 2);
        if (kind === 1) { g.fillStyle = '#ffcf1a'; g.beginPath(); g.arc(bits[o], bits[o + 1], 3.4 * life * 2, 0, TAU); g.fill(); } else {
          g.strokeStyle = '#fff'; g.lineWidth = kind === 2 ? 3 * life : 1.6; g.beginPath(); g.arc(bits[o], bits[o + 1], kind === 2 ? 46 * (1 - life) + 6 : 4 + (o % 5), 0, TAU); g.stroke();
        }
      }
      g.globalAlpha = 1;
      if (touched && streakT > 0 && streak > 2) {
        g.font = '900 30px Anybody, sans-serif'; g.textAlign = 'center'; g.lineWidth = 6; g.strokeStyle = '#0d0d0f'; g.fillStyle = '#fff';
        const y = streakY - 34 - (0.9 - streakT) * 26, x = Math.max(40, Math.min(w - 40, streakX));
        g.strokeText(STREAK[Math.min(streak, STREAK.length - 1)], x, y); g.fillText(STREAK[Math.min(streak, STREAK.length - 1)], x, y);
      }
      if (!touched) {
        const p = 1 + Math.sin(t * 5) * 0.12, x = w * 0.5, y = h * 0.29;
        g.strokeStyle = '#0d0d0f'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 20 * p, 0, TAU); g.stroke();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 11, 0, TAU); g.fill(); g.stroke();
      }
    }
    size(); reset(); draw();
    return { step, draw, resize() { const a = w, b = h; size(); if (a !== w || b !== h) reset(); draw(); } };
  }
  global.Feed = { start };
})(typeof window !== 'undefined' ? window : globalThis);
