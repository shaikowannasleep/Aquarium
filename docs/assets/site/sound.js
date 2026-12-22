/**
 * Sound: a small score made in the browser. No audio files.
 * 120 beats a minute, so one bar is two seconds and film cuts land on the bar.
 */
(function (global) {
  'use strict';
  const BEAT = 0.5;
  const CHORDS = [[38, 62, 66, 69, 73, 76], [35, 62, 66, 69, 74, 78], [31, 59, 62, 66, 69, 74], [33, 61, 64, 69, 71, 76]]; // D, Bm, G, A with open tops
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

  class Sound {
    constructor() { this.on = false; this.film = false; this.energy = 1; }

    boot() {
      const c = this.c = new (global.AudioContext || global.webkitAudioContext)();
      const out = this.out = c.createGain(), comp = c.createDynamicsCompressor();
      out.gain.value = 0; out.connect(comp).connect(c.destination);
      const len = c.sampleRate * 2.2, ir = c.createBuffer(2, len, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
      this.room = c.createConvolver(); this.room.buffer = ir;
      const wet = c.createGain(); wet.gain.value = 0.32; this.room.connect(wet).connect(out);
      this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const n = this.noise.getChannelData(0); for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
      this.next = c.currentTime + 0.1; this.tick = 0;
      setInterval(() => this.schedule(), 60);
      document.addEventListener('visibilitychange', () => this.on && (document.hidden ? c.suspend() : c.resume()));
    }

    set(on) {
      if (on && !this.c) { try { this.boot(); } catch { return false; } }
      this.on = on;
      if (this.c) {
        if (on) { this.c.resume(); if (this.next < this.c.currentTime) this.next = this.c.currentTime + 0.1; }
        this.out.gain.setTargetAtTime(on ? 0.8 : 0, this.c.currentTime, 0.15);
      }
      return on;
    }

    /** Film mode starts the bar from the top, so picture and music agree. */
    roll(on) { this.film = on; if (on && this.c) { this.next = this.c.currentTime + 0.04; this.tick = 0; } }

    voice(type, f, t, len, vol, { to = f, cut = 0, wet = 0.5, attack = 0.005 } = {}) {
      const c = this.c, o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t);
      if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + len * 0.7);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      let tail = o;
      if (cut) { const l = c.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = cut; o.connect(l); tail = l; }
      tail.connect(g); g.connect(this.out);
      if (wet) { const w = c.createGain(); w.gain.value = wet; g.connect(w).connect(this.room); }
      o.start(t); o.stop(t + len + 0.05);
    }

    hiss(t, len, vol, from, to, type = 'bandpass') {
      const c = this.c, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = 0.8;
      f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + len);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + len * (len > 0.2 ? 0.45 : 0.05)); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      s.connect(f).connect(g).connect(this.out); g.connect(this.room);
      s.start(t, Math.random() * 0.5); s.stop(t + len + 0.05);
    }

    /** Eighth notes, a little ahead of time. Energy 0 to 3 decides how much of the band plays. */
    schedule() {
      if (!this.on || this.c.state !== 'running') return;
      while (this.next < this.c.currentTime + 0.2) {
        const t = this.next, i = this.tick, chord = CHORDS[(i >> 3) % 4], e = this.film ? this.energy : 0;
        if (i % 8 === 0) for (let k = 1; k < 5; k++) this.voice('triangle', hz(chord[k] - 12), t, 2.6, 0.035, { cut: 900 + e * 300, attack: 0.5, wet: 0.8 });
        if (e > 0 || i % 2 === 0) { const m = chord[1 + ((i * 3) % 5)] + (i % 16 > 11 ? 12 : 0); this.voice('sine', hz(m), t, 0.5, e ? 0.07 : 0.035, { wet: 0.9 }); }
        if (e > 0 && i % 8 !== 7) this.voice('sawtooth', hz(chord[0] + (i % 4 === 3 ? 12 : 0)), t, 0.24, 0.10, { cut: 420 + e * 160, wet: 0 });
        if (e > 1 && i % 2 === 0) this.voice('sine', 150, t, 0.26, 0.42, { to: 42, wet: 0 });
        if (e > 1 && i % 2 === 1) this.hiss(t, 0.05, 0.07, 8000, 9000, 'highpass');
        if (e > 2 && i % 4 === 2) this.hiss(t, 0.16, 0.16, 1800, 1300);
        this.next += BEAT / 2; this.tick++;
      }
    }

    get live() { return this.on && this.c.state === 'running'; }
    whoosh() { if (this.live) this.hiss(this.c.currentTime, 0.7, 0.13, 300, 2400); }
    form() { if (!this.live) return; const t = this.c.currentTime; for (let i = 0; i < 7; i++) this.voice('sine', hz(74 + [0, 2, 4, 7, 9, 12, 16][i]), t + i * 0.07, 0.3, 0.035, { to: hz(76 + i * 2), wet: 0.9 }); }
    burst() { if (!this.live) return; const t = this.c.currentTime; this.voice('sine', 110, t, 0.7, 0.4, { to: 34, wet: 0.2 }); this.hiss(t, 0.5, 0.22, 2600, 240); }
    pop(k) { if (this.live) { const f = 420 * Math.pow(1.06, k % 18); this.voice('sine', f, this.c.currentTime, 0.12, 0.14, { to: f * 1.9, wet: 0.3 }); } }
    win() { if (!this.live) return; const t = this.c.currentTime; [74, 78, 81, 86].forEach((m, i) => this.voice('triangle', hz(m), t + i * 0.09, 0.6, 0.1, { wet: 0.8 })); }
  }
  global.Sound = Sound;
})(typeof window !== 'undefined' ? window : globalThis);
