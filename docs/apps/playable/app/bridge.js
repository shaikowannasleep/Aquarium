/**
 * Runs inside the ad, before any of its own code. adBridge is never called on this
 * page: AdBridge.wrap() writes its source into the top of the build's <head>, so
 * the ad sees a patched environment from its first line and nothing has to poll.
 *
 * It provides: mute, store-link interception, a small MRAID 3 host, the simulated
 * pixel ratio and OS, and a frame counter. The hub drives it through window.__lab.
 */
(function (global) {
  'use strict';

  function adBridge(cfg) {
    const win = window;
    const lab = win.__lab = { frames: 0, worst: 0, dpr: cfg.dpr, os: cfg.os, muted: cfg.muted, block: cfg.block };

    /* ---- Frame counter: one closure, no allocation per frame ---- */
    let last = 0;
    const nativeRaf = win.requestAnimationFrame.bind(win);
    const tick = (now) => {
      if (last && now - last > lab.worst) lab.worst = now - last;
      last = now;
      lab.frames++;
      nativeRaf(tick);
    };
    nativeRaf(tick);

    /* ---- Taps, so the page around the phone can react ---- */
    win.addEventListener('pointerdown', () => win.parent.postMessage({ from: 'ad-lab', type: 'tap' }, '*'), { capture: true, passive: true });

    /* ---- Pixel ratio and OS (builds pick App Store or Google Play from the UA) ---- */
    const fake = (target, key, get) => {
      try { Object.defineProperty(target, key, { configurable: true, get }); } catch (e) { /* locked by the browser */ }
    };
    const UA = {
      ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
      android: 'Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
    };
    fake(win, 'devicePixelRatio', () => lab.dpr);
    fake(win.navigator, 'userAgent', () => UA[lab.os] || UA.android);

    /* ---- Store links ---- */
    const nativeOpen = win.open.bind(win);
    const stub = { closed: false, focus() {}, close() {}, postMessage() {} };
    const store = (url) => {
      url = url ? String(url) : '';
      win.parent.postMessage({ from: 'ad-lab', type: 'store', url }, '*');
      if (lab.block) return stub;
      return url ? nativeOpen(url, '_blank') : null;
    };
    win.open = store;
    win.addEventListener('click', (event) => {
      const link = event.target && event.target.closest && event.target.closest('a[href]');
      if (!link || !/^(https?:|market:|itms)/i.test(link.getAttribute('href'))) return;
      event.preventDefault();
      event.stopPropagation();
      store(link.href);
    }, true);
    // location.href = store would replace the ad itself
    if (win.navigation && win.navigation.addEventListener) {
      win.navigation.addEventListener('navigate', (event) => {
        const url = event.destination.url;
        if (!event.cancelable || !/^(https?:|market:|itms)/i.test(url) || url.indexOf(location.origin) === 0 || url.indexOf(cfg.origin) === 0) return;
        event.preventDefault();
        store(url);
      });
    }

    /* ---- MRAID host ---- */
    const listeners = {};
    const emit = (name, a, b) => (listeners[name] || []).slice().forEach((fn) => { try { fn(a, b); } catch (e) { console.error(e); } });
    const size = () => ({ width: win.innerWidth, height: win.innerHeight });
    const rect = () => ({ x: 0, y: 0, width: win.innerWidth, height: win.innerHeight });
    let hostReady = false;
    win.mraid = {
      getVersion: () => '3.0',
      getState: () => (hostReady ? 'default' : 'loading'),
      getPlacementType: () => 'interstitial',
      isViewable: () => hostReady,
      supports: () => false,
      getMaxSize: size,
      getScreenSize: size,
      getCurrentPosition: rect,
      getDefaultPosition: rect,
      getExpandProperties: () => ({ width: win.innerWidth, height: win.innerHeight, useCustomClose: false, isModal: true }),
      setExpandProperties() {},
      getOrientationProperties: () => ({ allowOrientationChange: true, forceOrientation: 'none' }),
      setOrientationProperties() {},
      getCurrentAppOrientation: () => ({ orientation: win.innerWidth > win.innerHeight ? 'landscape' : 'portrait', locked: false }),
      getAudioVolume: () => (lab.muted ? 0 : 100),
      addEventListener(name, fn) { (listeners[name] = listeners[name] || []).push(fn); },
      removeEventListener(name, fn) { listeners[name] = fn ? (listeners[name] || []).filter((item) => item !== fn) : []; },
      open: (url) => { store(url); },
      playVideo: (url) => { store(url); },
      useCustomClose() {},
      expand() {},
      resize() {},
      unload() {},
      close() {}
    };
    win.addEventListener('DOMContentLoaded', () => setTimeout(() => {
      hostReady = true;
      emit('ready');
      emit('stateChange', 'default');
      emit('viewableChange', true);
      emit('exposureChange', 100, rect());
    }));
    // Some ads answer sizeChange by dispatching resize, so only real changes count
    let width = win.innerWidth;
    let height = win.innerHeight;
    win.addEventListener('resize', () => {
      if (win.innerWidth === width && win.innerHeight === height) return;
      width = win.innerWidth;
      height = win.innerHeight;
      emit('sizeChange', width, height);
    });

    /* ---- Sound: Web Audio contexts and media elements ---- */
    const contexts = [];
    const wanted = new Set(); // contexts the ad itself asked to run while muted
    ['AudioContext', 'webkitAudioContext'].forEach((name) => {
      const Native = win[name];
      if (!Native) return;
      const resume = Native.prototype.resume;
      if (!resume.__lab) {
        const patched = function () {
          if (!lab.muted) return resume.apply(this, arguments);
          wanted.add(this);
          return Promise.resolve();
        };
        patched.__lab = resume;
        Native.prototype.resume = patched;
      }
      const Patched = function (options) {
        const context = new Native(options);
        contexts.push(context);
        if (lab.muted) { wanted.add(context); context.suspend(); }
        return context;
      };
      Patched.prototype = Native.prototype;
      win[name] = Patched;
    });

    // `muted` keeps reporting what the ad asked for, while the element follows the hub
    const media = win.HTMLMediaElement.prototype;
    const mutedProp = Object.getOwnPropertyDescriptor(media, 'muted');
    const asked = new WeakMap();
    const elements = new Set();
    const track = (el) => {
      if (!elements.has(el)) { elements.add(el); if (!asked.has(el)) asked.set(el, mutedProp.get.call(el)); }
      mutedProp.set.call(el, lab.muted || asked.get(el));
    };
    Object.defineProperty(media, 'muted', {
      configurable: true,
      get() { return asked.has(this) ? asked.get(this) : mutedProp.get.call(this); },
      set(value) { asked.set(this, Boolean(value)); track(this); }
    });
    const nativePlay = media.play;
    media.play = function () { track(this); return nativePlay.apply(this, arguments); };

    lab.setMuted = (value) => {
      lab.muted = value;
      contexts.forEach((context) => {
        if (context.state === 'closed') return;
        if (value) {
          if (context.state === 'running') wanted.add(context);
          context.suspend();
        } else if (wanted.delete(context)) {
          context.resume();
        }
      });
      win.document.querySelectorAll('audio, video').forEach(track);
      elements.forEach(track);
      emit('audioVolumeChange', value ? 0 : 100);
    };
  }

  global.AdBridge = {
    /**
     * @param {string} html build source
     * @param {object} cfg  { base, origin, dpr, os, muted, block }
     */
    wrap(html, cfg) {
      const json = JSON.stringify(cfg).replace(/</g, '\\u003c');
      const boot = `<base href="${encodeURI(cfg.base)}"><script>(${adBridge})(${json});<\/script>`;
      // The ad network serves mraid.js; here the bridge is the host, so skip the 404
      const source = html.replace(/<script[^>]+src=["']?(?:\.?\/)?mraid\.js["']?[^>]*>\s*<\/script>/gi, '');
      return /<head(\s[^>]*)?>/i.test(source)
        ? source.replace(/<head(\s[^>]*)?>/i, (tag) => tag + boot)
        : source.replace(/^(\s*<!doctype[^>]*>)?/i, (doctype) => doctype + boot);
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
