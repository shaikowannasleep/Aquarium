/**
 * Direction: turns scroll position into scenes, hands the school its cues,
 * and can play the whole page as a film.
 */
(function (global) {
  'use strict';
  const { School, Feed } = global;
  const doc = document, root = doc.documentElement;
  const $ = (s, el = doc) => el.querySelector(s), $$ = (s, el = doc) => [...el.querySelectorAll(s)];
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const FONT = 'Anybody, "Arial Black", sans-serif';

  // field colour, then four fish colours; the first is the striped clownfish
  const FIELDS = {
    coral: ['#ff5a1f', '#0d0d0f', '#ffffff', '#ffffff', '#ffe6cf'],
    white: ['#ffffff', '#ff5a1f', '#ff5a1f', '#0d0d0f', '#ff8a4d'],
    blue: ['#1f3dff', '#ff5a1f', '#ffcf1a', '#ffffff', '#86a0ff'],
    teal: ['#06485c', '#ff5a1f', '#ffcf1a', '#7fe3e0', '#ff6fa5'],
    forest: ['#1d4a3a', '#ff5a1f', '#f0d9a0', '#ab92ff', '#ffffff'],
    navy: ['#0b1f4f', '#ff5a1f', '#ffd400', '#9a6bff', '#4fa0ff'],
    pink: ['#ffb6d3', '#ff5a1f', '#ff4f93', '#8a63e8', '#2ea565'],
    crimson: ['#3a0710', '#ff5a1f', '#ff3347', '#4d86ff', '#f2c46b'],
    ink: ['#0d0d0f', '#ff5a1f', '#ff5a1f', '#ff7e4a', '#ffffff'],
    yellow: ['#ffcf1a', '#ff5a1f', '#0d0d0f', '#1f3dff', '#ff5a1f'],
  };
  const PALETTE = {};
  for (const k in FIELDS) PALETTE[k] = new Float32Array(FIELDS[k].flatMap((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255)));

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let still = reduced.matches, dirty = true;
  root.classList.add('js');

  const scenes = $$('main section').map((el) => ({
    el, stage: $('.stage', el), pin: el.classList.contains('pin'), field: PALETTE[el.dataset.field],
    wide: ($('.slot', el)?.dataset.word || '').split('|').filter(Boolean),
    tall: ($('.slot', el)?.dataset.tall || '').split('|').filter(Boolean), words: [], slot: $('.slot', el),
    dryEls: $$('[data-dry]', el), dry: [], box: { x: 0, y: 0, w: 0, h: 0 }, keys: [],
    top: 0, height: 0, stageH: 0, y: 0, q: -1, p: -1, film: +el.dataset.film || 3,
  }));

  /* ---------- the school ---------- */
  let school = null;
  try {
    school = new School($('#school'), innerWidth < 720 ? 760 : 1500);
    root.classList.add('gl');
  } catch (e) { /* no WebGL2: the CSS fields and plain type carry the page */ }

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
  let vw = 0, vh = 0, trackRun = 0, squeezeH = 0, wideMax = 150, dpr = 1;
  function layout() {
    const canvas = $('#school');
    root.classList.toggle('motion', !reduced.matches);
    for (const s of scenes) if (s.pin) s.el.style.setProperty('--len', s.el.dataset.len);
    vw = root.clientWidth; vh = canvas.clientHeight || innerHeight;
    wideMax = vw < 800 ? 105 : 150;
    for (const h of wides) {
      h.style.fontStretch = wideMax + '%'; h.style.fontSize = '100px'; h.style.width = 'max-content';
      const natural = h.getBoundingClientRect().width;
      h.style.width = '';
      h.style.fontSize = Math.min((h.parentElement.clientWidth - parseFloat(getComputedStyle(h.parentElement).paddingLeft) * 2) / natural * 100, vh * (vh < 560 ? 0.15 : 0.23)) + 'px';
      if (reduced.matches) h.style.fontStretch = wideMax + '%';
    }
    const sy = scrollY;
    for (const s of scenes) {
      const r = s.el.getBoundingClientRect(), t = s.stage.getBoundingClientRect();
      s.top = r.top + sy; s.height = r.height; s.stageH = t.height;
      if (s.slot) {
        const b = s.slot.getBoundingClientRect();
        s.box = { x: b.left, y: b.top - t.top, w: b.width, h: b.height };
        s.words = b.height > b.width * 0.8 ? s.tall : s.wide; // upright screens get stacked letters
        s.keys = s.words.map((word) => `${word} ${b.width | 0} ${b.height | 0}`);
      }
      s.dry = s.dryEls.map((el) => { const d = el.getBoundingClientRect(); return [d.left, d.top - t.top, d.right, d.bottom - t.top]; });
      s.q = s.p = -1;
    }
    track.style.transform = '';
    const pad = track.getBoundingClientRect().left;
    trackRun = reduced.matches ? 0 : Math.max(0, track.scrollWidth + pad * 2 - vw);
    squeezeH = squeeze.clientHeight;
    if (school) { school.resize(vw, vh, dpr); if (!started) { school.scatter(); started = true; } }
    feed?.resize();
    buildFilm();
    dirty = true;
  }
  let started = false;

  /* ---------- one frame of direction ---------- */
  let lastY = 0, lastOy = 0, lastScene = null, active = null, ox = 0, oy = 0, vel = 0;
  function direct() {
    const sy = scrollY, mid = vh * 0.5;
    let fields = 0, dry = 0;
    active = null;
    for (const s of scenes) {
      const top = s.top - sy, bottom = top + s.height;
      if (bottom < -140 || top > vh + 140) continue;
      s.y = s.pin && !reduced.matches ? clamp(0, top, bottom - s.stageH) : top;
      if (s.pin && top > 0) s.y = top;
      if (top <= mid && bottom > mid) active = s;
      if (school && fields < School.MAX_FIELDS) {
        school.edge[fields] = top;
        for (let i = 0; i < 3; i++) school.field[fields * 3 + i] = s.field[i];
        for (let i = 0; i < 12; i++) school.shades[fields * 12 + i] = s.field[i + 3];
        fields++;
        for (const d of s.dry) if (dry < School.MAX_DRY && s.y + d[3] > -40 && s.y + d[1] < vh + 40) {
          school.dry[dry * 4] = d[0]; school.dry[dry * 4 + 1] = s.y + d[1]; school.dry[dry * 4 + 2] = d[2]; school.dry[dry * 4 + 3] = s.y + d[3]; dry++;
        }
      }
      if (reduced.matches) continue;
      const q = smooth((vh * 0.75 - top) / (vh * 0.95)), p = s.pin ? clamp(-top / (s.height - vh), 0, 1) : 0;
      if (Math.abs(q - s.q) > 0.0005) { s.q = q; s.el.style.setProperty('--q', q.toFixed(4)); const h = s.el.classList.contains('project') && $('[data-wide]', s.el); if (h) h.style.fontStretch = lerp(50, wideMax, q).toFixed(1) + '%'; }
      if (Math.abs(p - s.p) > 0.0005) {
        s.p = p; s.el.style.setProperty('--p', p.toFixed(4));
        if (s.el.classList.contains('squeeze')) drawSqueeze(p, squeezeH);
        else if (s.el.classList.contains('path')) track.style.transform = `translateX(${-trackRun * smooth((p - 0.04) / 0.92)}px)`;
        else if (s.el.classList.contains('budget')) budgetItems.forEach((li, i) => li.classList.toggle('on', i === Math.min(2, (p * 3) | 0)));
      }
    }
    if (!school) { lastY = sy; return; }
    school.fields = fields; school.dryCount = dry;
    if (active && active.words.length) {
      const i = Math.min(active.words.length - 1, (Math.max(0, active.p) * active.words.length) | 0);
      school.spell(active.keys[i], active.words[i], active.box, FONT);
      ox = active.box.x; oy = active.y + active.box.y;
    } else school.release();
    if (active !== lastScene) { lastScene = active; lastOy = oy; }
  }

  /* ---------- film: the page scrolls itself, scene by scene ---------- */
  const filmBtn = $('#film');
  let film = [], filmLen = 0, filmT = -1;
  function buildFilm() {
    film = []; filmLen = 0;
    const end = doc.body.scrollHeight - innerHeight;
    for (const s of scenes) {
      const y0 = Math.min(s.top, end), y1 = Math.min(s.pin ? s.top + s.height - s.stageH : s.top + Math.max(0, s.height - innerHeight) * 0.9, end);
      if (film.length) filmLen += 1.35;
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
  function setFilm(on) {
    filmT = on ? 0 : -1;
    filmBtn.setAttribute('aria-pressed', on);
    $('span', filmBtn).textContent = on ? 'Stop the film' : 'Play the film';
    filmBtn.style.setProperty('--film', 0);
    root.style.scrollBehavior = on ? 'auto' : '';
    if (on && still) setStill(false);
  }
  filmBtn.addEventListener('click', () => setFilm(filmT < 0));
  for (const type of ['wheel', 'touchmove', 'keydown']) addEventListener(type, (e) => {
    if (filmT >= 0 && !(e.type === 'keydown' && (e.target === filmBtn || e.key === 'Tab'))) setFilm(false);
  }, { passive: true });

  /* ---------- controls ---------- */
  const stillBtn = $('#still');
  function setStill(on) {
    still = on; dirty = true;
    stillBtn.setAttribute('aria-pressed', on);
    stillBtn.textContent = on ? 'Resume motion' : 'Pause motion';
    $$('video').forEach((v) => (on ? v.pause() : v.dataset.seen && v.play().catch(() => {})));
  }
  stillBtn.addEventListener('click', () => { if (filmT >= 0) setFilm(false); setStill(!still); });

  const watch = new IntersectionObserver((list) => {
    for (const { target: v, isIntersecting } of list) {
      if (isIntersecting) { v.dataset.seen = 1; if (!still) v.play().catch(() => {}); } else { delete v.dataset.seen; v.pause(); }
    }
  }, { rootMargin: '20% 0px' });
  $$('video').forEach((v) => watch.observe(v));

  $('#copy').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText('vandinhdung.work@gmail.com'); b.textContent = 'Email copied'; } catch { b.textContent = 'Select the address above'; }
    setTimeout(() => (b.textContent = 'Copy email'), 2200);
  });

  if (school) {
    addEventListener('pointermove', (e) => { school.px = e.clientX; school.py = e.clientY; }, { passive: true });
    addEventListener('pointerdown', (e) => { school.px = e.clientX; school.py = e.clientY; }, { passive: true });
    const away = () => { school.px = school.py = -9999; };
    addEventListener('pointerup', (e) => e.pointerType !== 'mouse' && setTimeout(away, 250));
    addEventListener('pointercancel', away);
    doc.addEventListener('pointerleave', away);
  }

  /* ---------- loop ---------- */
  let feed = null, prev = 0, cost = 0, gap = 16, frames = 0;
  const live = $('#live');
  const feedScene = scenes.find((s) => s.el.classList.contains('playable'));
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - prev) / 1000, 0.033); gap += ((now - prev) - gap) * 0.03; prev = now;
    if (filmT >= 0) {
      filmT += dt;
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
      school.bend = Math.min(vel * 0.35, 22);
      if (still) school.settle(ox, oy); else school.step(Math.max(dt, 0.001), ox, oy, oy - lastOy, lastY - sy);
      school.draw();
    }
    if (feed && !still && feedScene.y < vh && feedScene.y + feedScene.height > 0) { feed.step(dt); feed.draw(); }
    lastY = sy; lastOy = oy; dirty = false;
    cost += (performance.now() - t0 - cost) * 0.05;
    if (++frames % 40 === 0 && !still && school) {
      // slow GPU: trade pixels for smoothness, once
      if (frames > 160 && gap > 26 && dpr > 1) { dpr = 1; school.resize(vw, vh, dpr); }
      if (active && active.el.classList.contains('budget')) {
        let bytes = 0;
        for (const r of performance.getEntriesByType('resource')) bytes += r.encodedBodySize || 0;
        live.textContent = `This page, right now: ${school.n.toLocaleString('en')} fish, ${cost.toFixed(1)} ms of script per frame${bytes > 1e5 ? `, ${(bytes / 1048576).toFixed(1)} MB loaded` : ''}.`;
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
    feed = Feed.start($('#feed'), () => still);
    layout();
    if (still) setStill(true);
    if (location.hash) $(location.hash)?.scrollIntoView({ behavior: 'instant' });
    let timer = 0, w = innerWidth, h = vh;
    new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const nh = $('#school').clientHeight || innerHeight;
        if (innerWidth !== w || nh !== h || Math.abs(scenes.at(-1).top + scenes.at(-1).height - doc.body.scrollHeight) > 2) { w = innerWidth; h = nh; layout(); }
      }, 120);
    }).observe(doc.body);
    addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(() => { w = innerWidth; layout(); }, 120); });
    reduced.addEventListener('change', () => location.reload());
    prev = performance.now(); lastY = scrollY;
    requestAnimationFrame(frame);
  }
  boot();
})(typeof window !== 'undefined' ? window : globalThis);
