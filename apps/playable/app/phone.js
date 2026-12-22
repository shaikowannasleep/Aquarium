/**
 * One simulated device: frame, screen, cutout and the iframe running the ad.
 * The iframe always has the device's real viewport size; only the finished frame
 * is scaled to fit the stage. The desk shows one Phone, compare mode shows several.
 */
(function (global) {
  'use strict';

  const TEMPLATE = `
    <div class="phone-turn">
    <div class="phone-body">
      <i class="edge"></i><i class="edge"></i><i class="edge"></i><i class="edge"></i><i class="edge"></i>
      <div class="back"><span class="lens"><i></i><i></i><i></i></span><b class="back-name"></b></div>
      <div class="front">
      <span class="phone-button"></span>
      <div class="screen">
        <iframe allow="autoplay" title="Ad preview"></iframe>
        <div class="glass"><span class="cut"></span></div>
        <span class="home-bar"></span>
        <div class="cover">
          <img alt="">
          <div class="cover-text">
            <p class="cover-label"></p>
            <div class="bar"><i></i></div>
            <button type="button" class="retry">Try again</button>
          </div>
        </div>
        <p class="toast" role="status"></p>
      </div>
      </div>
    </div>
    </div>`;

  class Phone {
    constructor(device) {
      this.el = document.createElement('div');
      this.el.className = 'phone';
      this.el.innerHTML = TEMPLATE;
      const $ = (selector) => this.el.querySelector(selector);
      this.turn = $('.phone-turn');
      this.body = $('.phone-body');
      this.front = $('.front');
      this.backName = $('.back-name');
      this.screen = $('.screen');
      this.iframe = $('iframe');
      this.glass = $('.glass');
      this.cover = $('.cover');
      this.label = $('.cover-label');
      this.fill = $('.bar i');
      this.toastEl = $('.toast');
      this.retry = $('.retry');
      this.scale = 1;
      this.running = false;
      this.device = device;
      this.iframe.addEventListener('load', () => {
        // Clearing the frame also fires load; only a document we started counts
        if (!this.running || (!this.direct && !this.lab)) return;
        this.el.classList.add('is-live');
        if (this.onload) this.onload();
      });
    }

    /** Outer size in device pixels for an orientation. */
    static outer(device, orientation) {
      const w = device.w + device.side * 2;
      const h = device.h + device.end * 2;
      return orientation === 'portrait' ? { w, h } : { w: h, h: w };
    }

    setDevice(device, orientation) {
      this.device = device;
      this.orientation = orientation;
      const portrait = orientation === 'portrait';
      const w = portrait ? device.w : device.h;
      const h = portrait ? device.h : device.w;
      const outer = Phone.outer(device, orientation);
      this.outer = outer;

      this.el.dataset.cut = device.cut;
      this.el.dataset.orientation = orientation;
      this.el.classList.toggle('has-button', Boolean(device.button));
      this.el.classList.toggle('has-bar', Boolean(device.bar));

      this.body.style.width = `${outer.w}px`;
      this.body.style.height = `${outer.h}px`;
      this.front.style.padding = portrait ? `${device.end}px ${device.side}px` : `${device.side}px ${device.end}px`;
      this.body.style.borderRadius = `${device.body}px`;
      this.screen.style.borderRadius = `${device.r}px`;
      this.iframe.style.width = `${w}px`;
      this.iframe.style.height = `${h}px`;

      // The cutout belongs to the glass, so it turns with the phone
      this.glass.style.width = `${device.w}px`;
      this.glass.style.height = `${device.h}px`;
      this.glass.style.transform = portrait ? 'none'
        : orientation === 'landscape' ? `translate(0, ${device.w}px) rotate(-90deg)`
          : `translate(${device.h}px, 0) rotate(90deg)`;
      this.setScale(this.scale);
    }

    setScale(scale) {
      this.scale = scale;
      this.el.style.width = `${Math.round(this.outer.w * scale)}px`;
      this.el.style.height = `${Math.round(this.outer.h * scale)}px`;
      this.body.style.transform = `scale3d(${scale}, ${scale}, ${scale})`;
      const lab = this.lab;
      if (lab) { lab.dpr = this.dpr(); lab.os = this.device.os; }
    }

    /** Edge to edge: no frame, the ad gets the whole box. */
    setFull(width, height) {
      this.el.style.width = this.body.style.width = this.iframe.style.width = `${width}px`;
      this.el.style.height = this.body.style.height = this.iframe.style.height = `${height}px`;
      this.front.style.padding = '0';
      this.body.style.transform = 'none';
      this.body.style.borderRadius = this.screen.style.borderRadius = '0';
      this.scale = 1;
      if (this.lab) this.lab.dpr = this.dpr();
    }

    /** Plays a 3D move that always ends flat, so the ad is never left skewed or blurred. */
    move(from, duration) {
      if (global.matchMedia('(prefers-reduced-motion: reduce)').matches || !this.turn.animate) return null;
      if (this.moving) this.moving.cancel();
      this.el.classList.add('is-turning');
      this.tilt(0, 0);
      const moving = this.turn.animate([{ transform: from }, { transform: 'rotateX(0deg) rotateY(0deg) rotateZ(0deg)' }],
        { duration, easing: 'cubic-bezier(.2, 1.1, .3, 1)' });
      this.moving = moving;
      const done = () => { if (this.moving === moving) { this.moving = null; this.el.classList.remove('is-turning'); } };
      moving.finished.then(done, done);
      return moving;
    }

    /** Leans the phone a few degrees; (0, 0) puts it flat again. */
    tilt(x, y) {
      const flat = Math.abs(x) + Math.abs(y) < 0.05;
      this.el.classList.toggle('is-tilted', !flat);
      this.turn.style.transform = flat ? '' : `rotateX(${x.toFixed(2)}deg) rotateY(${y.toFixed(2)}deg)`;
    }

    /** Pixel ratio that maps canvas pixels 1:1 onto the monitor at this zoom. */
    dpr() {
      const ratio = (global.devicePixelRatio || 1) * this.scale;
      return Math.round(Math.min(3, Math.max(1, ratio)) * 100) / 100;
    }

    get lab() {
      try { return this.iframe.contentWindow.__lab || null; } catch (e) { return null; }
    }

    showCover(poster, label) {
      this.stop();
      const img = this.cover.querySelector('img');
      if (img.getAttribute('src') !== poster) img.src = poster;
      this.el.classList.remove('is-live', 'is-error');
      this.label.textContent = label;
      this.progress(0);
    }

    progress(ratio) {
      this.fill.style.transform = `scaleX(${Math.min(1, ratio)})`;
    }

    showError(message) {
      this.el.classList.add('is-error');
      this.label.textContent = message;
    }

    run(html, options) {
      this.running = true;
      this.direct = false;
      this.iframe.removeAttribute('src');
      this.iframe.srcdoc = global.AdBridge.wrap(html, Object.assign({ dpr: this.dpr(), os: this.device.os }, options));
    }

    /** Opened from disk, the hub cannot read builds, so load them untouched. */
    runDirect(url) {
      this.running = true;
      this.direct = true;
      this.iframe.removeAttribute('srcdoc');
      this.iframe.src = url;
    }

    stop() {
      this.running = false;
      this.iframe.removeAttribute('src');
      this.iframe.srcdoc = '';
      clearTimeout(this.toastTimer);
      this.toastEl.classList.remove('is-on');
    }

    toast(message) {
      this.toastEl.textContent = message;
      this.toastEl.classList.add('is-on');
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => this.toastEl.classList.remove('is-on'), 2200);
    }
  }

  global.Phone = Phone;
})(typeof window !== 'undefined' ? window : globalThis);
