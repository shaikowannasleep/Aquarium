/**
 * Hub controller: catalog, device picker, stage layout, playback and live checks.
 * Two layouts share this code. The desk (wide screens) previews ads in a device
 * frame; the gallery (phones, small tablets) plays them full screen on the device.
 */
(function (global) {
  'use strict';

  const CONFIG = global.APP_CONFIG;
  const DEVICES = global.DEVICES;
  const { Phone, AdBridge } = global;
  const MB = 1048576;
  const MAX_COMPARE = 6;
  const ZOOM = { min: 0.4, max: 2, step: 0.1, fitMax: 1.25 };

  const $ = (id) => document.getElementById(id);
  const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
  const node = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  };

  /* ------------------------------------------------------------------ *
   * Saved preferences
   * ------------------------------------------------------------------ */
  const PREFS_KEY = 'playable-lab';
  const prefs = {
    device: 'iphone-15-pro-max',
    compare: ['iphone-se', 'iphone-15-pro-max', 'pixel-8', 'ipad'],
    muted: false,
    block: true,
    homeBar: true,
    custom: null
  };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREFS_KEY)) || {}); } catch (e) { /* storage blocked or corrupt */ }
  const save = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* storage blocked */ } };

  const findDevice = (key) => DEVICES.find((device) => device.key === key);
  const custom = findDevice('custom');
  if (prefs.custom) Object.assign(custom, prefs.custom);
  if (!findDevice(prefs.device)) prefs.device = DEVICES[0].key;
  prefs.compare = (Array.isArray(prefs.compare) ? prefs.compare : []).filter(findDevice).slice(0, MAX_COMPARE);
  if (!prefs.compare.length) prefs.compare = ['iphone-se', 'iphone-15-pro-max', 'pixel-8', 'ipad'];

  const state = {
    game: null,
    version: null,
    html: null,
    direct: false,
    orientation: 'portrait',
    zoom: 'fit',
    comparing: false,
    full: false,
    run: 0,
    phones: []
  };

  const gallery = global.matchMedia('(max-width: 899px)');
  const stage = $('stage');

  /* ------------------------------------------------------------------ *
   * Catalog
   * ------------------------------------------------------------------ */
  const versionsOf = (game) => Object.keys(game.versions);
  const latest = (game) => versionsOf(game)[versionsOf(game).length - 1];
  const buildUrl = (game, version) => `${CONFIG.buildsPath}/${game.folder}/${version}.html`;
  const posterUrl = (game) => `assets/posters/${game.folder}.webp`;
  const sizeText = (bytes) => `${(bytes / MB).toFixed(1)} MB`;

  const filter = { text: '', category: 'all' };

  function renderGames() {
    const list = $('games');
    list.textContent = '';
    CONFIG.games.forEach((game) => {
      const item = node('li');
      const button = node('button', 'game');
      button.type = 'button';
      button.dataset.folder = game.folder;
      button.style.setProperty('--game', game.field);
      const img = node('img');
      img.src = posterUrl(game);
      img.alt = '';
      img.width = 430;
      img.height = 932;
      const text = node('span', 'game-text');
      text.append(node('b', '', game.name), node('span', '', `${game.tag}, ${sizeText(game.versions[latest(game)])}`));
      if (game.note) text.append(node('span', 'game-note', game.note));
      button.append(img, text);
      button.addEventListener('click', () => select(game, latest(game), true));
      item.append(button);
      list.append(item);
    });
    applyFilter();
  }

  function applyFilter() {
    const words = filter.text.toLowerCase().trim();
    let shown = 0;
    CONFIG.games.forEach((game, i) => {
      const haystack = `${game.name} ${game.tag} ${CONFIG.categories[game.category] || ''}`.toLowerCase();
      const match = haystack.includes(words) && (filter.category === 'all' || game.category === filter.category);
      $('games').children[i].hidden = !match;
      if (match) shown++;
    });
    $('noGames').hidden = shown > 0;
  }

  function setupFinder() {
    if (CONFIG.games.length <= CONFIG.searchFrom) return;
    $('finder').hidden = false;
    $('search').addEventListener('input', (event) => { filter.text = event.target.value; applyFilter(); });
    const used = Object.keys(CONFIG.categories).filter((key) => CONFIG.games.some((game) => game.category === key));
    if (used.length < 2) return;
    ['all', ...used].forEach((key) => {
      const button = node('button', 'chip', key === 'all' ? 'All' : CONFIG.categories[key]);
      button.type = 'button';
      button.setAttribute('aria-pressed', key === 'all');
      button.addEventListener('click', () => {
        filter.category = key;
        [...$('tabs').children].forEach((tab) => tab.setAttribute('aria-pressed', tab === button));
        applyFilter();
      });
      $('tabs').append(button);
    });
  }

  function renderSelected() {
    const { game, version } = state;
    const root = document.documentElement.style;
    root.setProperty('--field', game.field);
    root.setProperty('--on', game.on);
    $('title').textContent = game.name;
    $('blurb').textContent = game.blurb;
    $('note').textContent = game.note || '';
    $('note').hidden = !game.note;
    $('barTitle').textContent = game.name;
    document.title = `${game.name} | DinDun playable ads`;

    const versions = versionsOf(game);
    const box = $('versions');
    box.hidden = versions.length < 2;
    box.textContent = '';
    versions.forEach((name) => {
      const button = node('button', 'chip', name);
      button.type = 'button';
      button.setAttribute('aria-pressed', name === version);
      button.addEventListener('click', () => select(game, name, true));
      box.append(button);
    });
    document.querySelectorAll('.game').forEach((button) => {
      if (button.dataset.folder === game.folder) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    });
  }

  /* ------------------------------------------------------------------ *
   * Loading a build
   * ------------------------------------------------------------------ */
  /** Shows a game. On the gallery this also opens the full screen player. */
  function select(game, version, fromClick) {
    if (state.game !== game) state.orientation = game.orientation || 'portrait';
    state.game = game;
    state.version = version;
    state.html = null;
    renderSelected();
    if (gallery.matches && !fromClick) return;
    if (gallery.matches && !state.full) {
      history.pushState({ player: true }, '', hash());
      setFull(true);
    }
    syncControls();
    load();
  }

  const hash = () => `#${state.game.folder}/${state.version}/${prefs.device}`;
  const updateHash = () => { if (state.game) history.replaceState(history.state, '', hash()); };

  async function load() {
    const run = ++state.run;
    const { game, version } = state;
    const url = buildUrl(game, version);
    const expected = game.versions[version];
    resetChecks();
    updateHash();
    layout();
    state.phones.forEach((phone) => phone.showCover(posterUrl(game), 'Loading'));
    state.startedAt = performance.now();
    state.direct = location.protocol === 'file:';
    if (state.direct) { start(); return; }

    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let html = '';
      let received = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (run !== state.run) { reader.cancel(); return; }
        if (done) break;
        received += value.length;
        html += decoder.decode(value, { stream: true });
        state.phones.forEach((phone) => {
          phone.progress(received / expected);
          phone.label.textContent = `Loading ${(received / MB).toFixed(1)} of ${sizeText(expected)}`;
        });
      }
      state.html = html + decoder.decode();
      showSize(received);
      start();
    } catch (error) {
      if (run !== state.run) return;
      state.phones.forEach((phone) => phone.showError(`This build did not load (${error.message}).`));
    }
  }

  /** Runs the downloaded build on every phone on the stage. */
  function start() {
    const url = buildUrl(state.game, state.version);
    const absolute = new URL(url, location.href);
    state.phones.forEach((phone) => {
      if (state.direct) { phone.runDirect(url); return; }
      phone.label.textContent = 'Starting';
      phone.progress(1);
      phone.run(state.html, {
        base: new URL('.', absolute).href,
        origin: location.origin,
        muted: prefs.muted || state.comparing,
        block: prefs.block
      });
    });
  }

  function restart() {
    if (!state.game) return;
    if (!state.html) { load(); return; }
    resetChecks(true);
    state.phones.forEach((phone) => phone.showCover(posterUrl(state.game), 'Starting'));
    state.startedAt = performance.now();
    start();
  }

  /* ------------------------------------------------------------------ *
   * Stage
   * ------------------------------------------------------------------ */
  function makePhone(device) {
    const phone = new Phone(device);
    phone.retry.addEventListener('click', load);
    phone.onload = () => {
      if (phone !== state.phones[0]) return;
      $('loadValue').textContent = `${((performance.now() - state.startedAt) / 1000).toFixed(1)} s`;
    };
    return phone;
  }

  /** Rebuilds the stage for the current mode; frames restart, so call sparingly. */
  function buildStage() {
    state.phones.forEach((phone) => phone.stop());
    const keys = state.comparing ? prefs.compare : [prefs.device];
    state.phones = keys.map((key) => makePhone(findDevice(key)));
    const deck = $('deck');
    deck.textContent = '';
    state.phones.forEach((phone) => {
      const figure = node('figure');
      figure.append(phone.el);
      if (state.comparing) figure.append(node('figcaption', '', phone.device.name));
      deck.append(figure);
    });
    layout();
  }

  function layout() {
    if (!state.phones.length) return;
    const { orientation, phones } = state;
    phones.forEach((phone) => phone.setDevice(phone.device, orientation));
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (state.full) { phones[0].setFull(width, height); return; }
    if (!width || !height) return;

    const style = getComputedStyle(stage);
    const W = width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const H = height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const gap = 24;
    const caption = state.comparing ? 34 : 0;
    const n = phones.length;
    let fit = 0;
    let columns = 1;
    // Best scale over every row split, all devices sharing it so sizes compare
    for (let cols = 1; cols <= n; cols++) {
      // Grid tracks: each column is as wide as its widest device, each row as tall
      let widest = 0;
      for (let c = 0; c < cols; c++) widest += phones.reduce((max, phone, i) => (i % cols === c ? Math.max(max, phone.outer.w) : max), 0);
      const rows = Math.ceil(n / cols);
      let tall = 0;
      for (let r = 0; r < rows; r++) tall += Math.max(...phones.slice(r * cols, (r + 1) * cols).map((phone) => phone.outer.h));
      const scale = Math.min((W - gap * (cols - 1)) / widest, (H - gap * (rows - 1) - caption * rows) / tall);
      if (scale > fit) { fit = scale; columns = cols; }
    }
    fit = clamp(fit, 0.1, ZOOM.fitMax);
    state.fit = fit;
    const scale = state.zoom === 'fit' || state.comparing ? fit : state.zoom;
    phones.forEach((phone) => phone.setScale(scale));
    stage.classList.toggle('can-scroll', scale > fit);
    $('deck').style.setProperty('--columns', columns);
    $('zoomValue').textContent = `${Math.round(scale * 100)}%`;
    $('zoomValue').setAttribute('aria-label', `Zoom ${Math.round(scale * 100)}%, fit to window`);
  }

  function setZoom(delta) {
    const now = state.zoom === 'fit' ? state.fit : state.zoom;
    const next = delta > 0 ? Math.floor(now * 10 + 1.001) / 10 : Math.ceil(now * 10 - 1.001) / 10;
    state.zoom = clamp(next, ZOOM.min, ZOOM.max);
    layout();
  }

  function rotate() {
    const order = ['portrait', 'landscape', 'flipped'];
    setOrientation(order[(order.indexOf(state.orientation) + 1) % 3]);
  }

  function setOrientation(value) {
    state.orientation = value;
    layout();
    syncControls();
  }

  function setFull(on) {
    if (on && state.comparing) return;
    state.full = on;
    document.documentElement.classList.toggle('is-full', on);
    layout();
    syncControls();
    if (on) $('exitFull').focus({ preventScroll: true });
    else if (!gallery.matches) $('full').focus({ preventScroll: true });
  }

  function closeFull() {
    if (!state.full) return;
    // The gallery opened the player as a history entry, so Back closes it too
    if (gallery.matches && history.state && history.state.player) { history.back(); return; }
    leavePlayer();
  }

  function leavePlayer() {
    setFull(false);
    if (gallery.matches) {
      state.run++;
      state.phones.forEach((phone) => phone.stop());
      const current = document.querySelector('.game[aria-current]');
      if (current) current.focus({ preventScroll: true });
    }
  }

  /* ------------------------------------------------------------------ *
   * Devices
   * ------------------------------------------------------------------ */
  function drawDevice(device) {
    // All drawings share one scale, so the row shows true relative sizes
    const w = device.w + device.side * 2;
    const h = device.h + device.end * 2;
    const cut = device.cut.startsWith('punch') ? `<circle cx="${w / 2}" cy="${device.end + 34}" r="16"/>`
      : device.cut === 'island' ? `<rect x="${w / 2 - 62}" y="${device.end + 16}" width="124" height="38" rx="19"/>`
        : device.cut.startsWith('notch') ? `<path d="M${w / 2 - 82} ${device.end}h164v14a20 20 0 0 1-20 20h-124a20 20 0 0 1-20-20z"/>`
          : device.cut === 'teardrop' ? `<path d="M${w / 2 - 34} ${device.end}h68q-20 34-34 34t-34-34z"/>` : '';
    const button = device.button ? `<circle class="line" cx="${w / 2}" cy="${h - device.end / 2}" r="26"/>` : '';
    const dash = device.custom ? ' stroke-dasharray="44 30"' : '';
    return `<svg viewBox="-8 -8 ${w + 16} ${h + 16}" style="--w:${((w + 16) * 0.078).toFixed(1)}px" aria-hidden="true">
      <rect class="case" width="${w}" height="${h}" rx="${device.body}"${dash}/>
      <rect class="glass-line" x="${device.side}" y="${device.end}" width="${device.w}" height="${device.h}" rx="${device.r}"/>${cut}${button}</svg>`;
  }

  function renderDevices() {
    const box = $('devices');
    box.textContent = '';
    DEVICES.forEach((device) => {
      const button = node('button', 'device');
      button.type = 'button';
      button.dataset.key = device.key;
      button.innerHTML = drawDevice(device); // static data from devices.js and clamped numbers
      button.append(node('span', '', device.short || device.name));
      button.title = `${device.name}, ${device.w} × ${device.h}`;
      button.addEventListener('click', () => pickDevice(device));
      box.append(button);
    });
    syncControls();
  }

  function pickDevice(device) {
    if (state.comparing) {
      const on = prefs.compare.includes(device.key);
      if (on && prefs.compare.length === 1) return;
      if (!on && prefs.compare.length >= MAX_COMPARE) return;
      prefs.compare = DEVICES.map((item) => item.key)
        .filter((key) => (key === device.key ? !on : prefs.compare.includes(key)));
      save();
      buildStage();
      restart();
      syncControls();
      return;
    }
    prefs.device = device.key;
    save();
    state.phones[0].device = device;
    state.zoom = 'fit';
    layout();
    syncControls();
    updateHash();
  }

  function toggleCompare() {
    if (state.full) return;
    state.comparing = !state.comparing;
    buildStage();
    restart();
    syncControls();
  }

  function setupCustom() {
    const fields = { w: [240, 1400], h: [320, 2000], r: [0, 80] };
    Object.keys(global.CUTOUTS).forEach((key) => {
      const option = node('option', '', global.CUTOUTS[key]);
      option.value = key;
      $('customCut').append(option);
    });
    const show = () => {
      $('customW').value = custom.w;
      $('customH').value = custom.h;
      $('customR').value = custom.r;
      $('customCut').value = custom.cut;
    };
    const apply = () => {
      const read = (id, key) => clamp(Math.round(Number($(id).value)) || custom[key], fields[key][0], fields[key][1]);
      const a = read('customW', 'w');
      const b = read('customH', 'h');
      custom.w = Math.min(a, b);
      custom.h = Math.max(a, b);
      custom.r = clamp(Math.round(Number($('customR').value)) || 0, 0, 80);
      custom.body = custom.r + custom.side;
      custom.cut = $('customCut').value;
      prefs.custom = { w: custom.w, h: custom.h, r: custom.r, body: custom.body, cut: custom.cut };
      save();
      show();
      renderDevices();
      layout();
    };
    if (!global.CUTOUTS[custom.cut]) custom.cut = 'none';
    ['w', 'h', 'r'].forEach((key) => { custom[key] = clamp(Number(custom[key]) || fields[key][0], fields[key][0], fields[key][1]); });
    custom.body = custom.r + custom.side;
    show();
    $('customForm').addEventListener('change', apply);
    $('customForm').addEventListener('submit', (event) => { event.preventDefault(); apply(); });
  }

  /* ------------------------------------------------------------------ *
   * Controls
   * ------------------------------------------------------------------ */
  function setMuted(value) {
    prefs.muted = value;
    save();
    if (!state.comparing) state.phones.forEach((phone) => { if (phone.lab && phone.lab.setMuted) phone.lab.setMuted(value); });
    syncControls();
  }

  function syncControls() {
    const { comparing, orientation } = state;
    const device = findDevice(prefs.device);
    document.documentElement.classList.toggle('is-comparing', comparing);
    document.documentElement.classList.toggle('no-home-bar', !prefs.homeBar);

    $('deviceName').textContent = comparing ? 'Comparing devices' : device.name;
    $('deviceSize').textContent = comparing
      ? `${prefs.compare.length} of ${MAX_COMPARE} running, sound off. Pick to add or remove.`
      : orientation === 'portrait' ? `${device.w} × ${device.h} px` : `${device.h} × ${device.w} px`;
    document.querySelectorAll('.device').forEach((button) => {
      const { key } = button.dataset;
      const on = comparing ? prefs.compare.includes(key) : key === prefs.device;
      button.setAttribute('aria-pressed', on);
      button.disabled = comparing && !on && prefs.compare.length >= MAX_COMPARE;
    });
    $('customForm').hidden = !(comparing ? prefs.compare.includes('custom') : prefs.device === 'custom');

    $('compare').setAttribute('aria-pressed', comparing);
    $('compareText').textContent = comparing ? 'Back to one device' : 'Compare devices';
    $('block').checked = prefs.block;
    $('homeBar').checked = prefs.homeBar;
    ['mute', 'barMute'].forEach((id) => {
      const off = prefs.muted || comparing;
      $(id).classList.toggle('is-off', off);
      $(id).setAttribute('aria-label', off ? 'Turn sound on' : 'Turn sound off');
      $(id).disabled = comparing;
    });
    $('muteText').textContent = prefs.muted || comparing ? 'Muted' : 'Sound';
    ['full', 'zoomIn', 'zoomOut', 'zoomValue'].forEach((id) => { $(id).disabled = comparing; });
  }

  function setupControls() {
    $('restart').addEventListener('click', restart);
    $('barRestart').addEventListener('click', restart);
    $('rotate').addEventListener('click', rotate);
    $('mute').addEventListener('click', () => setMuted(!prefs.muted));
    $('barMute').addEventListener('click', () => setMuted(!prefs.muted));
    $('full').addEventListener('click', () => setFull(true));
    $('exitFull').addEventListener('click', closeFull);
    $('zoomIn').addEventListener('click', () => setZoom(1));
    $('zoomOut').addEventListener('click', () => setZoom(-1));
    $('zoomValue').addEventListener('click', () => { state.zoom = 'fit'; layout(); });
    $('compare').addEventListener('click', toggleCompare);
    $('block').addEventListener('change', (event) => {
      prefs.block = event.target.checked;
      save();
      state.phones.forEach((phone) => { if (phone.lab) phone.lab.block = prefs.block; });
    });
    $('homeBar').addEventListener('change', (event) => { prefs.homeBar = event.target.checked; save(); syncControls(); });
    $('theme').addEventListener('click', () => {
      const dark = document.documentElement.classList.toggle('dark');
      try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch (e) { /* storage blocked */ }
    });

    const keys = {
      r: restart,
      o: rotate,
      m: () => { if (!state.comparing) setMuted(!prefs.muted); },
      f: () => (state.full ? closeFull() : setFull(true)),
      c: toggleCompare
    };
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { closeFull(); return; }
      if (event.ctrlKey || event.metaKey || event.altKey || event.target.closest('input, select')) return;
      if (gallery.matches && !state.full) return;
      const action = keys[event.key.toLowerCase()];
      if (action) action();
    });

    global.addEventListener('popstate', () => { if (state.full && gallery.matches) leavePlayer(); });
    new ResizeObserver(layout).observe(stage);
    // Crossing the breakpoint swaps layouts: leave the player, start the desk if idle
    gallery.addEventListener('change', () => {
      if (state.full) leavePlayer();
      if (state.comparing) toggleCompare();
      if (gallery.matches) { state.run++; state.phones.forEach((phone) => phone.stop()); } else if (state.game) load();
    });
  }

  /* ------------------------------------------------------------------ *
   * Live checks
   * ------------------------------------------------------------------ */
  const SAMPLES = 48;
  const samples = new Float32Array(SAMPLES);
  let sampleCount = 0;
  let lastFrames = 0;
  let lastTime = 0;
  let taps = 0;

  function resetChecks(keepSize) {
    samples.fill(0);
    sampleCount = lastFrames = lastTime = taps = 0;
    $('fpsValue').textContent = '…';
    $('fpsLine').setAttribute('points', '');
    $('loadValue').textContent = '…';
    $('tapValue').textContent = '0';
    $('tapLink').hidden = true;
    if (!keepSize) $('sizeValue').textContent = '…';
  }

  function showSize(bytes) {
    const limit = CONFIG.sizeLimitMB;
    const mb = bytes / MB;
    $('sizeValue').textContent = `${mb.toFixed(2)} of ${limit} MB`;
    $('sizeBar').style.transform = `scaleX(${Math.min(1, mb / limit)})`;
    $('sizeBar').parentElement.classList.toggle('is-over', mb > limit);
    if (mb > limit) $('sizeValue').textContent += ', over the limit';
  }

  function sampleFps() {
    const phone = state.phones[0];
    const lab = phone && phone.el.classList.contains('is-live') && phone.lab;
    if (!lab || document.hidden) { lastTime = 0; return; }
    const now = performance.now();
    if (lastTime && lab.frames >= lastFrames) {
      const fps = ((lab.frames - lastFrames) * 1000) / (now - lastTime);
      samples.copyWithin(0, 1);
      samples[SAMPLES - 1] = fps;
      if (sampleCount < SAMPLES) sampleCount++;
      $('fpsValue').textContent = `${Math.round(fps)} fps`;
      let points = '';
      for (let i = SAMPLES - sampleCount; i < SAMPLES; i++) {
        points += `${((i * 100) / (SAMPLES - 1)).toFixed(1)},${(26 - (Math.min(samples[i], 72) / 72) * 24).toFixed(1)} `;
      }
      $('fpsLine').setAttribute('points', points);
    }
    lastFrames = lab.frames;
    lastTime = now;
  }

  function onStoreTap(phone, url) {
    taps++;
    $('tapValue').textContent = String(taps);
    const name = /apple\.com|^itms/i.test(url) ? 'App Store' : /play\.google|^market/i.test(url) ? 'Google Play' : 'the store page';
    const link = $('tapLink');
    link.hidden = !/^https?:/i.test(url);
    if (!link.hidden) { link.href = url; link.textContent = `Open ${name}`; }
    if (prefs.block) phone.toast(`Install button works: ${name}`);
  }

  global.addEventListener('message', (event) => {
    if (!event.data || event.data.from !== 'ad-lab' || event.data.type !== 'store') return;
    const phone = state.phones.find((item) => item.iframe.contentWindow === event.source);
    if (phone) onStoreTap(phone, String(event.data.url || ''));
  });

  /* ------------------------------------------------------------------ *
   * Anti-ripping shield (assets/disable-devtool.min.js)
   * ------------------------------------------------------------------ */
  function setupShield() {
    if (typeof global.DisableDevtool !== 'function') return;
    global.DisableDevtool({
      md5: '625d45c587033e8970af8b4e3fdb575c',
      tkName: 'ddtk',
      // Leave quietly: wiping the page or looping history freezes the tab
      ondevtoolopen() { try { location.replace('about:blank'); } catch (e) { /* navigation blocked */ } },
      disableMenu: true,
      clearLog: true,
      disableIframeParents: true
    });
  }

  /* ------------------------------------------------------------------ *
   * Start
   * ------------------------------------------------------------------ */
  function init() {
    const [folder, version, device] = decodeURIComponent(location.hash.slice(1)).split('/');
    const linked = CONFIG.games.find((game) => game.folder === folder);
    if (device && findDevice(device)) prefs.device = device;

    const total = CONFIG.games.reduce((sum, game) => sum + versionsOf(game).length, 0);
    $('count').textContent = total === CONFIG.games.length ? `${total} playable ads` : `${CONFIG.games.length} playable ads, ${total} builds`;
    setupFinder();
    renderGames();
    setupCustom();
    renderDevices();
    setupControls();
    buildStage();
    setInterval(sampleFps, 500);
    const game = linked || CONFIG.games[0];
    select(game, linked && game.versions[version] ? version : latest(game), false);
    setupShield();
  }

  init();
})(window);
