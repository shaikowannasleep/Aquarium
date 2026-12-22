/**
 * Direction: turns scroll position into scenes, cues the school, the camera and
 * the sound, and can play the whole page as a film.
 */
(function (global) {
  'use strict';
  const { School, Stage, Front, Fish3D, Icons, Sound, Feed } = global;
  const doc = document, root = doc.documentElement;
  const $ = (s, el = doc) => el.querySelector(s), $$ = (s, el = doc) => [...el.querySelectorAll(s)];
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const FONT = 'Anybody, "Arial Black", sans-serif';
  const OPEN = 0.26; // how far into a project the picture bursts and the footage shows

  // field colour, then four fish colours; the first is the striped clownfish
  const FIELDS = {
    coral: ['#ff5a1f', '#141416', '#ffffff', '#ffffff', '#ffe6cf'],
    white: ['#ffffff', '#ff5a1f', '#ff5a1f', '#2a2a30', '#ff8a4d'],
    blue: ['#1f3dff', '#ff5a1f', '#ffcf1a', '#ffffff', '#86a0ff'],
    teal: ['#06485c', '#ff5a1f', '#ffcf1a', '#7fe3e0', '#ff6fa5'],
    forest: ['#1d4a3a', '#ff5a1f', '#f0d9a0', '#ab92ff', '#ffffff'],
    navy: ['#0b1f4f', '#ff5a1f', '#ffd400', '#9a6bff', '#4fa0ff'],
    pink: ['#ffb6d3', '#ff5a1f', '#ff4f93', '#8a63e8', '#2ea565'],
    crimson: ['#3a0710', '#ff5a1f', '#ff3347', '#4d86ff', '#f2c46b'],
    ink: ['#0d0d0f', '#ff5a1f', '#ff5a1f', '#ff7e4a', '#ffffff'],
    yellow: ['#ffcf1a', '#ff5a1f', '#2a2a30', '#1f3dff', '#ff5a1f'],
  };
  const PALETTE = {};
  for (const k in FIELDS) PALETTE[k] = new Float32Array(FIELDS[k].flatMap((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255)));

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let still = reduced.matches, dirty = true;
  root.classList.add('js');

  const list = (el, key) => ($('.slot', el)?.dataset[key] || '').split('|').filter(Boolean);
  const scenes = $$('main section').map((el) => ({
    el, stage: $('.stage', el), pin: el.classList.contains('pin'), project: el.classList.contains('project'), field: PALETTE[el.dataset.field],
    wide: list(el, 'word'), tall: list(el, 'tall'), forms: [], keys: [], slot: $('.slot', el) || $('.frame', el), frame: $('.frame', el),
    icon: Icons[el.dataset.icon], title: $('[data-wide]', el), current: +el.dataset.current || 1, energy: +(el.dataset.energy ?? 3),
    dryEls: $$('[data-dry]', el), dry: [], box: { x: 0, y: 0, w: 0, h: 0 },
    top: 0, height: 0, stageH: 0, y: 0, q: -1, p: -1, o: -1, film: +el.dataset.film || 3,
  }));

  /* ---------- the school, its stage, and the big fish in front ---------- */
  const sound = new Sound();
  let school = null, stage = null, front = null, frontOn = false, strip = null;
  try {
    school = new School(innerWidth < 720 ? 760 : 1500);
    stage = new Stage($('#school'), school);
    root.classList.add('gl');
    front = new Front($('#front'));
    strip = front.strip(12, 192);
  } catch (e) { // no WebGL2: the CSS fields and plain type carry the page
    console.warn('3D is off:', e.message);
    if (!stage) school = null;
  }

  /* ---------- Don't watch. Play. ---------- */
  const squeeze = $('#squeeze'), lines = [];
  function buildSqueeze() {
    const g = doc.createElement('canvas').getContext('2d');
    g.font = `900 100px ${FONT}`;
    for (const span of $$('span', squeeze)) {
      const word = span.textContent.replace('.', '').toUpperCase(), m = g.measureText(word);
      const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg'), t = doc.createElementNS(svg.namespaceURI, 'text');
      svg.setAttribute('viewBox', `${-m.actualBoundingBoxLeft} ${-m.actualBoundingBoxAscent} ${m.actualBoundingBoxLeft + m.actualBoundingBoxRight} ${m.actualBoundingBoxAscent + m.actualBoundingBoxDescent}`);
      svg.setAttribute('preserveAspectRatio', 'none');
      svg.setAttribute('aria-hidden', 'true');
      t.textContent = word;
      t.setAttribute('style', `font:900 100px ${FONT}`);
      svg.append(t);
      span.classList.add('hidden');
      squeeze.append(svg);
      lines.push(svg);
    }
    lines[2].style.fill = '#ff5a1f';
  }
  function drawSqueeze(p, h) {
    const gap = 12, a = lerp(1, 0.05, smooth((p - 0.12) / 0.4)), b = lerp(1.15, 0.05, smooth((p - 0.3) / 0.45)), c = lerp(0.06, 1.7, smooth((p - 0.15) / 0.65));
    const k = (h - gap * 2) / (a + b + c);
    let y = 0;
    for (let i = 0; i < 3; i++) {
      const lh = (i === 0 ? a : i === 1 ? b : c) * k;
      lines[i].style.height = lh + 'px';
      lines[i].style.transform = `translateY(${y}px)`;
      y += lh + gap;
    }
  }

  /* ---------- layout, measured once per resize ---------- */
  const track = $('#track'), budgetItems = $$('.budget li'), wides = $$('[data-wide]');
  let vw = 0, vh = 0, trackRun = 0, squeezeH = 0, wideMax = 150, dpr = 1, started = false;
  function layout() {
    root.classList.toggle('motion', !reduced.matches);
    for (const s of scenes) if (s.pin) s.el.style.setProperty('--len', s.el.dataset.len);
    vw = root.clientWidth; vh = $('#school').clientHeight || innerHeight;
    wideMax = vw < 800 ? 105 : 150;
    for (const h of wides) {
      h.style.fontStretch = wideMax + '%'; h.style.fontSize = '100px'; h.style.width = 'max-content';
      const natural = h.getBoundingClientRect().width;
      h.style.width = '';
      h.style.fontSize = Math.min((h.parentElement.clientWidth - parseFloat(getComputedStyle(h.parentElement).paddingLeft) * 2) / natural * 100, vh * (vh < 560 ? 0.15 : 0.23)) + 'px';
    }
    const sy = scrollY;
    for (const s of scenes) {
      if (s.frame) { s.frame.style.setProperty('--rx', '0deg'); s.frame.style.setProperty('--ry', '0deg'); }
      const r = s.el.getBoundingClientRect(), t = s.stage.getBoundingClientRect();
      s.top = r.top + sy; s.height = r.height; s.stageH = t.height;
      if (s.slot) {
        const w = s.slot.offsetWidth, h = s.slot.offsetHeight;
        let x = 0, y = 0;
        for (let el = s.slot; el && el !== s.stage; el = el.offsetParent) { x += el.offsetLeft; y += el.offsetTop; }
        s.box = { x: x + 6, y, w: w - 12, h: h - 14 }; // fish overhang the letters by half a length
        if (s.icon) { // the picture may use all the room under the title, and leans towards the middle of the screen
          const head = s.title.offsetTop + s.title.offsetHeight, room = Math.min(s.stageH - head - 24, vw * 0.62, h * 1.5);
          const cy = clamp(y + h / 2, head + room / 2, s.stageH - room / 2 - 16), cx = lerp(x + w / 2, vw / 2, 0.3);
          s.box = { x: cx - room * 0.8, y: cy - room / 2, w: room * 1.6, h: room };
        }
        s.forms = s.icon ? (reduced.matches ? [] : [s.icon]) : h > w * 0.8 ? s.tall : s.wide; // upright screens get stacked letters
        s.keys = s.forms.map((f) => `${s.icon ? s.el.dataset.icon : f} ${s.box.w} ${s.box.h}`);
      }
      s.dry = s.dryEls.map((el) => { const d = el.getBoundingClientRect(); return [d.left, d.top - t.top, d.right, d.bottom - t.top]; });
      s.q = s.p = s.o = -1;
    }
    track.style.transform = '';
    const pad = track.getBoundingClientRect().left;
    trackRun = reduced.matches ? 0 : Math.max(0, track.scrollWidth + pad * 2 - vw);
    squeezeH = squeeze.clientHeight;
    if (school) {
      school.resize(vw, vh); stage.resize(vw, vh, dpr);
      front?.resize(vw, vh, Math.min(dpr, 1.5));
      if (!started) { school.gather(); started = true; }
    }
    feed?.resize();
    buildFilm();
    dirty = true;
  }

  /* ---------- one frame of direction ---------- */
  let lastY = 0, lastOy = 0, lastScene = null, active = null, ox = 0, oy = 0, vel = 0;
  let camYaw = 1, camZ = -420, wantYaw = 0, wantZ = 0; // the opening shot swings in from the side
  function direct() {
    const sy = scrollY, mid = vh * 0.5;
    let fields = 0, dry = 0, ride = -1, rideTop = 0;
    active = null;
    for (let n = 0; n < scenes.length; n++) {
      const s = scenes[n], top = s.top - sy, bottom = top + s.height;
      if (bottom < -140 || top > vh + 140) continue;
      s.y = s.pin && !reduced.matches ? (top > 0 ? top : Math.min(0, bottom - s.stageH)) : top;
      if (top <= mid && bottom > mid) active = s;
      if (n && top > -vh * 0.12 && top < vh * 1.12) { ride = n; rideTop = top; }
      if (school && fields < Fish3D.MAX_FIELDS) {
        stage.edge[fields] = top;
        for (let i = 0; i < 3; i++) stage.field[fields * 3 + i] = s.field[i];
        for (let i = 0; i < 12; i++) stage.shades[fields * 12 + i] = s.field[i + 3];
        fields++;
        for (const d of s.dry) if (dry < School.MAX_DRY && s.y + d[3] > -40 && s.y + d[1] < vh + 40) {
          school.dry[dry * 4] = d[0]; school.dry[dry * 4 + 1] = s.y + d[1]; school.dry[dry * 4 + 2] = d[2]; school.dry[dry * 4 + 3] = s.y + d[3]; dry++;
        }
      }
      if (reduced.matches) continue;
      const q = smooth((vh * 0.75 - top) / (vh * 0.95)), p = s.pin ? clamp(-top / (s.height - vh), 0, 1) : 0;
      if (Math.abs(q - s.q) > 0.0005) { s.q = q; s.el.style.setProperty('--q', q.toFixed(4)); if (s.title) s.title.style.fontStretch = lerp(50, wideMax, q).toFixed(1) + '%'; }
      if (Math.abs(p - s.p) > 0.0005) {
        s.p = p; s.el.style.setProperty('--p', p.toFixed(4));
        if (s.project) {
          const o = school ? clamp((p - OPEN + 0.03) / 0.2, 0, 1) : 1;
          if (o !== s.o) { s.o = o; s.el.style.setProperty('--o', (1 - Math.pow(1 - o, 3)).toFixed(4)); s.el.classList.toggle('shut', o < 1); }
        } else if (s.el.classList.contains('squeeze')) drawSqueeze(p, squeezeH);
        else if (s.el.classList.contains('path')) track.style.transform = `translateX(${-trackRun * smooth((p - 0.04) / 0.92)}px)`;
        else if (s.el.classList.contains('budget')) budgetItems.forEach((li, i) => li.classList.toggle('on', i === Math.min(2, (p * 3) | 0)));
      }
    }
    if (!school) return;
    stage.fields = fields; school.dryCount = dry;
    wantYaw = 0; wantZ = 0;
    const s = active;
    if (s && s.forms.length) {
      const p = Math.max(0, s.p), at = p * s.forms.length, i = Math.min(s.forms.length - 1, at | 0);
      ox = s.box.x; oy = s.y + s.box.y;
      if (s.icon && p > OPEN) {
        if (school.release()) { school.burst(ox + s.box.w / 2, oy + s.box.h / 2, 900 * school.scale); sound.burst(); }
      } else {
        if (school.spell(s.keys[i], s.forms[i], s.box, FONT)) sound.form();
        // the camera walks round the word: in from one side, out through the other
        const enter = clamp((s.top - sy) / vh, 0, 1), leave = clamp((sy + vh - s.top - s.height) / vh, 0, 1);
        const within = s.icon ? p / OPEN : s.pin ? at - i : 0.5;
        wantYaw = enter * 0.9 - leave * 0.9 + (0.5 - within) * (s.pin ? 0.62 : 0);
        wantZ = leave * 380 + (s.icon ? within * within * 170 : 0);
      }
    } else school.release();
    school.current = s ? s.current : 1;
    if (s !== lastScene) { if (lastScene && !still) sound.whoosh(); lastScene = s; lastOy = oy; if (s) sound.energy = s.energy; }
    rideStripe(still ? -1 : ride, rideTop);
  }

  /** The large fish crosses in front of everything, sitting on the stripe as it goes by. */
  function rideStripe(n, top) {
    const show = n > 0 && !!front;
    if (show !== frontOn) { frontOn = show; $('#front').style.visibility = show ? 'visible' : 'hidden'; }
    if (!show) return;
    const t = 1 - top / vh, right = n % 2 === 1, size = clamp(Math.min(vh * 0.5, vw * 0.5), 170, 460), tm = school.time;
    const x = lerp(-0.28, 1.28, right ? t : 1 - t) * vw, y = top + Math.sin(t * 7 + tm * 0.9) * size * 0.05, lift = Math.cos(t * 7 + tm * 0.9) * 0.16;
    front.time = tm;
    for (let i = 0; i < 3; i++) front.field[i] = scenes[n].field[i];
    front.put(0, x, y, size, right ? 0.42 + lift : Math.PI - 0.42 + lift, lift, tm * 7 + t * 16, 1.35);
  }

  /* ---------- film: the page scrolls itself, scene by scene ---------- */
  const filmBtn = $('#film');
  let film = [], filmLen = 0, filmT = -1;
  function buildFilm() {
    film = []; filmLen = 0;
    const end = doc.body.scrollHeight - innerHeight;
    for (const s of scenes) {
      const y0 = Math.min(s.top, end), y1 = Math.min(s.pin ? s.top + s.height - s.stageH : s.top + Math.max(0, s.height - innerHeight) * 0.9, end);
      if (film.length) filmLen += 1; // half a bar to travel; data-film is odd, so every scene lands on a bar
      film.push(filmLen, y0); filmLen += s.film; film.push(filmLen, y1);
    }
  }
  function filmY(t) {
    for (let i = 2; i < film.length; i += 2) if (t <= film[i]) {
      const k = (t - film[i - 2]) / (film[i] - film[i - 2]);
      return lerp(film[i - 1], film[i + 1], (i / 2) % 2 ? k : smooth(k)); // glide between scenes, steady inside them
    }
    return film[film.length - 1];
  }
  let mutedByHand = false;
  function setFilm(on) {
    if (on && still) setStill(false);
    if (on && !mutedByHand) setSound(true);
    filmT = on ? 0 : -1;
    sound.roll(on);
    filmBtn.setAttribute('aria-pressed', on);
    $('span', filmBtn).textContent = on ? 'Stop the film' : 'Play the film';
    filmBtn.style.setProperty('--film', 0);
    root.style.scrollBehavior = on ? 'auto' : '';
  }
  filmBtn.addEventListener('click', () => setFilm(filmT < 0));
  for (const type of ['wheel', 'touchmove', 'keydown']) addEventListener(type, (e) => {
    if (filmT >= 0 && !(e.type === 'keydown' && (e.target.closest?.('.deck') || e.key === 'Tab'))) setFilm(false);
  }, { passive: true });

  /* ---------- controls ---------- */
  const stillBtn = $('#still'), soundBtn = $('#sound');
  const press = (b, on, label) => { b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', label); b.title = label; };
  function setSound(on) { on = sound.set(on); press(soundBtn, on, on ? 'Turn sound off' : 'Turn sound on'); }
  soundBtn.addEventListener('click', () => { mutedByHand = sound.on; setSound(!sound.on); });
  function setStill(on) {
    still = on; dirty = true;
    press(stillBtn, on, on ? 'Resume motion' : 'Pause motion');
    $$('video').forEach((v) => (on ? v.pause() : v.dataset.seen && v.play().catch(() => {})));
  }
  stillBtn.addEventListener('click', () => { if (filmT >= 0) setFilm(false); setStill(!still); });

  const watch = new IntersectionObserver((seen) => {
    for (const { target: v, isIntersecting } of seen) {
      if (isIntersecting) { v.dataset.seen = 1; if (!still) v.play().catch(() => {}); } else { delete v.dataset.seen; v.pause(); }
    }
  }, { rootMargin: '20% 0px' });
  $$('video').forEach((v) => watch.observe(v));

  $('#copy').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText('vandinhdung.work@gmail.com'); b.textContent = 'Email copied'; } catch { b.textContent = 'Select the address above'; }
    setTimeout(() => (b.textContent = 'Copy email'), 2200);
  });

  let pointerAt = -1e9;
  if (school) {
    const at = (e) => { school.px = e.clientX; school.py = e.clientY; pointerAt = performance.now(); };
    addEventListener('pointermove', at, { passive: true });
    addEventListener('pointerdown', at, { passive: true });
    const away = () => { school.px = school.py = -9999; };
    addEventListener('pointerup', (e) => e.pointerType !== 'mouse' && setTimeout(away, 250));
    addEventListener('pointercancel', away);
    root.addEventListener('pointerleave', () => { away(); pointerAt = -1e9; });
  }

  /** Everyone looks at the pointer; when it rests, a slow glance sweeps across the shoal. */
  function aim(dt, now) {
    const mine = now - pointerAt < 5000 && school.px > -999, t = school.time;
    const lx = mine ? school.px : vw * (0.75 + 1.3 * Math.cos(t * 0.55)), ly = mine ? school.py : vh * (0.5 + 0.2 * Math.sin(t * 0.4));
    const k = 1 - Math.exp(-dt * (mine ? 9 : 2.5)), c = 1 - Math.exp(-dt * 3.2);
    school.lookX += (lx - school.lookX) * k; school.lookY += (ly - school.lookY) * k;
    const nx = clamp(school.lookX / vw - 0.5, -0.5, 0.5), ny = clamp(school.lookY / vh - 0.5, -0.5, 0.5);
    camYaw += (wantYaw - camYaw) * c; camZ += (wantZ - camZ) * c;
    stage.camYaw = camYaw - nx * 0.16; stage.camPitch = ny * 0.12; stage.camZ = camZ;
    if (active && active.frame && active.o > 0) {
      active.frame.style.setProperty('--ry', (nx * 9).toFixed(2) + 'deg');
      active.frame.style.setProperty('--rx', (ny * -7).toFixed(2) + 'deg');
    }
  }

  /* ---------- loop ---------- */
  let feed = null, prev = 0, cost = 0, gap = 16, frames = 0, slowAt = 160;
  const live = $('#live');
  const feedScene = scenes.find((s) => s.el.classList.contains('playable'));
  function frame(now) {
    requestAnimationFrame(frame);
    const real = (now - prev) / 1000, dt = Math.min(real, 0.033); gap += (real * 1000 - gap) * 0.03; prev = now;
    if (filmT >= 0) {
      filmT += Math.min(real, 0.25);
      scrollTo(0, filmY(filmT));
      filmBtn.style.setProperty('--film', (filmT / filmLen).toFixed(4));
      if (filmT >= filmLen) setFilm(false);
    }
    const sy = scrollY;
    if (still && !dirty && sy === lastY) return;
    const t0 = performance.now();
    direct();
    if (school) {
      vel += (Math.abs(sy - lastY) - vel) * 0.12;
      stage.bend = Math.min(vel * 0.35, 22);
      if (still) { stage.camYaw = stage.camPitch = stage.camZ = 0; school.settle(ox, oy); } else {
        aim(dt, now);
        school.step(Math.max(dt, 0.001), ox, oy, oy - lastOy, lastY - sy);
      }
      stage.draw();
      if (frontOn) front.draw();
    }
    if (feed && !still && feedScene.y < vh && feedScene.y + feedScene.height > 0) { feed.step(dt); feed.draw(); }
    lastY = sy; lastOy = oy; dirty = false;
    cost += (performance.now() - t0 - cost) * 0.05;
    if (++frames % 40 === 0 && !still && school) {
      // slow GPU: trade pixels for smoothness first, then shadows
      if (frames > slowAt && gap > 26 && (dpr > 1 || stage.shadow)) {
        slowAt = frames + 200;
        if (dpr > 1) { dpr = 1; stage.resize(vw, vh, 1); front?.resize(vw, vh, 1); } else stage.shadow = 0;
      }
      if (active && active.el.classList.contains('budget')) {
        let bytes = 0;
        for (const r of performance.getEntriesByType('resource')) bytes += r.encodedBodySize || 0;
        live.textContent = `This page, right now: ${school.n.toLocaleString('en')} fish in 3D, ${cost.toFixed(1)} ms of script per frame${bytes > 1e5 ? `, ${(bytes / 1048576).toFixed(1)} MB loaded` : ''}.`;
      }
    }
  }

  async function boot() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    const words = 'DŨNG5MB60FPS0GCHELOWATPY’';
    await Promise.race([
      Promise.all([doc.fonts.load(`900 100px Anybody`, words), doc.fonts.load(`800 100px Anybody`, 'aĐữ')]),
      new Promise((r) => setTimeout(r, 2500)),
    ]).catch(() => {});
    if (!reduced.matches) buildSqueeze();
    root.classList.toggle('motion', !reduced.matches);
    feed = Feed.start($('#feed'), { still: () => still, sound, strip });
    layout();
    if (still) setStill(true);
    if (location.hash) $(location.hash)?.scrollIntoView({ behavior: 'instant' });
    let timer = 0, w = innerWidth, h = vh;
    new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const nh = $('#school').clientHeight || innerHeight, last = scenes[scenes.length - 1];
        if (innerWidth !== w || nh !== h || Math.abs(last.top + last.height - doc.body.scrollHeight) > 2) { w = innerWidth; h = nh; layout(); }
      }, 120);
    }).observe(doc.body);
    addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(() => { w = innerWidth; layout(); }, 120); });
    reduced.addEventListener('change', () => location.reload());
    prev = performance.now(); lastY = scrollY;
    requestAnimationFrame(frame);
  }
  boot();
})(typeof window !== 'undefined' ? window : globalThis);
