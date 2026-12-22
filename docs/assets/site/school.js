/**
 * School: one WebGL2 canvas that paints the colour fields, the clownfish stripe
 * between them, and a shoal of flat fish that can spell words.
 *
 * - State is Structure-of-Arrays; the frame loop allocates nothing.
 * - Free swimming is plain Reynolds (separation, alignment, cohesion) over a
 *   uniform grid built by counting sort, with at most 7 neighbours per fish.
 * - Spelling is the same fish with one extra pull towards a sampled point.
 */
(function (global) {
  'use strict';

  const TAU = Math.PI * 2;
  const MAX_FIELDS = 8;
  const SHADES = 4;
  const HEROES = 7;
  const STRIDE = 7; // x, y, angle, size, phase, wiggle, shade
  const CELL = 46;
  const MAX_DRY = 8;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const FIELD_VS = `#version 300 es
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0,1);}`;

  const FIELD_FS = `#version 300 es
precision highp float;
uniform vec2 uRes;uniform float uTime,uDpr,uBend;uniform int uCount;
uniform float uEdge[${MAX_FIELDS}];uniform vec3 uField[${MAX_FIELDS}];
out vec4 o;
float wave(float x,float k,float s){
  return sin(x*.0052*s+uTime*.7+k*1.7)*(11.+uBend)+sin(x*.0127*s-uTime*1.05+k*3.1)*(5.+uBend*.35);
}
void main(){
  float x=gl_FragCoord.x/uDpr,y=(uRes.y-gl_FragCoord.y)/uDpr,h=uRes.y/uDpr,w=uRes.x/uDpr;
  float s=clamp(1100./w,1.,2.2),T=clamp(h*.075,34.,72.),L=clamp(h*.016,7.,15.),a=1.1/uDpr;
  vec3 c=uField[0];
  for(int i=1;i<uCount;i++){
    // the stripe swells as it crosses the screen and is gone once a scene has landed
    float k=float(i),g=smoothstep(0.,.3,min(uEdge[i],h-uEdge[i])/h),t=T*g,l=L*g;
    float top=y-(uEdge[i]-t+wave(x,k,s)*g),bot=y-(uEdge[i]+t+wave(x+140.,k+.6,s)*g);
    c=mix(c,vec3(.05),smoothstep(-l-a,-l+a,top));
    c=mix(c,vec3(1),smoothstep(-a,a,top));
    c=mix(c,vec3(.05),smoothstep(-a,a,bot));
    c=mix(c,uField[i],smoothstep(l-a,l+a,bot));
  }
  o=vec4(c,1);
}`;

  const FISH_VS = `#version 300 es
layout(location=0) in vec2 aUv;
layout(location=1) in vec4 aFish;
layout(location=2) in vec3 aMore;
uniform vec2 uView;uniform int uCount;
uniform float uEdge[${MAX_FIELDS}];uniform vec3 uShade[${MAX_FIELDS * SHADES}];
out vec2 vP;out float vU;flat out vec3 vC;flat out float vStripe,vPx;
float half_(float u){
  float body=.27*pow(max(sin(3.14159*clamp(u/.80,0.,1.)),0.),.62);
  float tail=smoothstep(.72,.97,u)*.215;
  return max(max(body,tail),u<.02?0.:.062);
}
void main(){
  float u=aUv.x,h=half_(u)*aUv.y,flip=cos(aFish.z)<0.?-1.:1.;
  float bend=sin(aMore.x-u*3.4)*aMore.y*(.03+u*u*.2);
  vec2 p=vec2(.5-u,h*flip+bend)*aFish.w;
  float c=cos(aFish.z),s=sin(aFish.z);
  p=vec2(c*p.x-s*p.y,s*p.x+c*p.y)+aFish.xy;
  gl_Position=vec4(p.x/uView.x*2.-1.,1.-p.y/uView.y*2.,0,1);
  int f=0;for(int i=1;i<uCount;i++)if(aFish.y>uEdge[i])f=i;
  int shade=int(aMore.z);
  vC=uShade[f*${SHADES}+shade];vStripe=shade==0?1.:0.;
  vP=vec2(u,h);vU=aUv.y;vPx=aFish.w;
}`;

  const FISH_FS = `#version 300 es
precision highp float;
in vec2 vP;in float vU;flat in vec3 vC;flat in float vStripe,vPx;out vec4 o;
float band(float u,float at,float r){float a=1.2/vPx;return 1.-smoothstep(r-a,r+a,abs(u-at));}
void main(){
  float u=vP.x,y=vP.y,a=1.2/vPx;
  if(u>.9&&abs(y)<(u-.9)*.9)discard;
  vec3 c=vC;
  c*=1.-.13*smoothstep(.02,.09,y);
  if(vStripe>.5){
    float bow=y*y*1.4;
    float ink=max(band(u+bow,.27,.062),max(band(u-bow,.53,.066),band(u,.755,.04)));
    float wht=max(band(u+bow,.27,.042),max(band(u-bow,.53,.046),band(u,.755,.022)));
    c=mix(c,vec3(.05),ink);c=mix(c,vec3(1),wht);
    c=mix(c,vec3(.05),smoothstep(.945,.965,u));
  }
  float fin=length((vec2(u,y)-vec2(.41,.055))*vec2(1.,1.7));
  if(vPx>30.)c=mix(c,vC*.78,1.-smoothstep(.06,.06+a,fin));
  float eye=length(vec2(u,y)-vec2(.115,-.045));
  c=mix(c,vec3(1),1.-smoothstep(.042,.042+a,eye));
  c=mix(c,vec3(.05),1.-smoothstep(.026,.026+a,eye));
  o=vec4(c,1);
}`;

  function program(gl, vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }

  class School {
    constructor(canvas, count) {
      const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
      if (!gl) throw new Error('WebGL2 unavailable');
      this.canvas = canvas;
      this.gl = gl;
      this.n = count;
      this.w = 1; this.h = 1; this.dpr = 1;
      this.time = 0; this.bend = 0;

      this.x = new Float32Array(count); this.y = new Float32Array(count);
      this.vx = new Float32Array(count); this.vy = new Float32Array(count);
      this.a = new Float32Array(count); this.size = new Float32Array(count);
      this.phase = new Float32Array(count); this.rest = new Float32Array(count);
      this.shade = new Uint8Array(count);
      this.tx = new Float32Array(count); this.ty = new Float32Array(count);
      this.held = new Uint8Array(count);
      this.formSize = 0; this.formKey = '';
      this.data = new Float32Array(count * STRIDE);
      this.order = new Int32Array(count); this.cellOf = new Int32Array(count);
      this.start = new Int32Array(1);

      this.fields = 1;
      this.edge = new Float32Array(MAX_FIELDS);
      this.field = new Float32Array(MAX_FIELDS * 3);
      this.shades = new Float32Array(MAX_FIELDS * SHADES * 3);
      this.dry = new Float32Array(MAX_DRY * 4); this.dryCount = 0;
      this.px = -9999; this.py = -9999;

      let seed = 20011011;
      const rnd = () => { // mulberry32: the same shoal on every visit
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      this.rnd = rnd;
      for (let i = 0; i < count; i++) {
        this.phase[i] = rnd() * TAU;
        this.shade[i] = i < HEROES || rnd() < 0.08 ? 0 : 1 + Math.floor(rnd() * (SHADES - 1));
        this.rest[i] = i < HEROES ? 92 + rnd() * 80 : i % 4 === 0 ? 17 + rnd() * 20 : 0;
        this.a[i] = (rnd() - 0.5) * 0.6;
      }
      this.build();
    }

    scatter() {
      for (let i = 0; i < this.n; i++) {
        this.x[i] = this.rnd() * this.w; this.y[i] = this.rnd() * this.h;
        this.vx[i] = 40 + this.rnd() * 40; this.vy[i] = 0;
        this.size[i] = this.rest[i] * this.scale;
      }
    }

    build() {
      const gl = this.gl;
      this.pField = program(gl, FIELD_VS, FIELD_FS);
      this.pFish = program(gl, FISH_VS, FISH_FS);
      this.uField = {}; this.uFish = {};
      for (const k of ['uRes', 'uTime', 'uDpr', 'uBend', 'uCount', 'uEdge', 'uField']) this.uField[k] = gl.getUniformLocation(this.pField, k);
      for (const k of ['uView', 'uCount', 'uEdge', 'uShade']) this.uFish[k] = gl.getUniformLocation(this.pFish, k);

      const SEG = 16, uv = [];
      for (let i = 0; i < SEG; i++) {
        const a = i / SEG, b = (i + 1) / SEG;
        uv.push(a, -1, b, -1, a, 1, a, 1, b, -1, b, 1);
      }
      this.verts = uv.length / 2;
      this.vao = gl.createVertexArray();
      gl.bindVertexArray(this.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uv), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      this.buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
      gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, STRIDE * 4, 0);
      gl.vertexAttribDivisor(1, 1);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 3, gl.FLOAT, false, STRIDE * 4, 16);
      gl.vertexAttribDivisor(2, 1);
      this.empty = gl.createVertexArray();
    }

    resize(w, h, dpr) {
      this.w = w; this.h = h; this.dpr = dpr;
      this.scale = clamp(w / 1200, 0.62, 1.15);
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.cols = Math.ceil((w + 240) / CELL);
      this.rows = Math.ceil((h + 240) / CELL);
      this.start = new Int32Array(this.cols * this.rows + 1);
      this.formKey = '';
    }

    /** Turn a word into points, one per fish, filling a w × h box. A slash starts a new line. */
    sample(text, w, h, font) {
      const W = 720, H = Math.max(60, Math.round((W * h) / w));
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.font = `900 200px ${font}`;
      const rows = text.split('/'), gapY = rows.length > 1 ? H * 0.045 : 0;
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
      const px = g.getImageData(0, 0, W, H).data;
      let ink = 0;
      for (let i = 3; i < px.length; i += 4) if (px[i] > 127) ink++;
      const free = this.n - HEROES, k = w / W;
      let s = Math.sqrt(ink / free) || 4, pts;
      do {
        pts = [];
        const dx = s * 1.3, dy = s * 0.77;
        for (let row = 0, y = dy / 2; y < H; y += dy, row++) {
          for (let x = row & 1 ? dx : dx / 2; x < W; x += dx) {
            if (px[((y | 0) * W + (x | 0)) * 4 + 3] > 127) pts.push(x * k, y * k);
          }
        }
        s *= 1.02;
      } while (pts.length / 2 > free);
      return { pts, size: s * 1.95 * k };
    }

    /** Give each point to a nearby fish: slice both sets into columns, then sort by height. */
    spell(key, text, box, font) {
      if (this.formKey === key) return;
      this.formKey = key;
      const { pts, size } = this.sample(text, box.w, box.h, font);
      const m = pts.length / 2, free = this.n - HEROES;
      const fish = Array.from({ length: free }, (_, i) => i + HEROES);
      const dots = Array.from({ length: m }, (_, i) => i);
      const cols = 24;
      fish.sort((a, b) => this.x[a] - this.x[b]);
      dots.sort((a, b) => pts[a * 2] - pts[b * 2]);
      this.held.fill(0);
      for (let c = 0; c < cols; c++) {
        const d = dots.slice((c * m / cols) | 0, ((c + 1) * m / cols) | 0).sort((a, b) => pts[a * 2 + 1] - pts[b * 2 + 1]);
        const f = fish.slice((c * free / cols) | 0, ((c + 1) * free / cols) | 0).sort((a, b) => this.y[a] - this.y[b]);
        for (let i = 0; i < d.length && i < f.length; i++) {
          this.held[f[i]] = 1;
          this.tx[f[i]] = pts[d[i] * 2];
          this.ty[f[i]] = pts[d[i] * 2 + 1];
        }
      }
      this.formSize = size;
    }

    release() {
      if (!this.formKey) return;
      this.formKey = '';
      this.held.fill(0);
    }

    /** Put every fish where it is heading. Used when motion is off. */
    settle(ox, oy) {
      for (let i = 0; i < this.n; i++) {
        if (this.held[i]) {
          this.x[i] = ox + this.tx[i]; this.y[i] = oy + this.ty[i];
          this.a[i] = 0; this.size[i] = this.formSize;
        } else {
          let dry = this.formKey !== '' && i >= HEROES;
          for (let r = 0; r < this.dryCount && !dry; r++) {
            const d = r * 4, m = this.rest[i] * 0.6;
            dry = this.x[i] > this.dry[d] - m && this.x[i] < this.dry[d + 2] + m && this.y[i] > this.dry[d + 1] - m && this.y[i] < this.dry[d + 3] + m;
          }
          this.size[i] = dry ? 0 : this.rest[i] * this.scale;
        }
      }
    }

    grid() {
      const { start, cellOf, order, x, y, n, cols, rows } = this;
      start.fill(0);
      for (let i = 0; i < n; i++) {
        const cx = clamp(((x[i] + 120) / CELL) | 0, 0, cols - 1);
        const cy = clamp(((y[i] + 120) / CELL) | 0, 0, rows - 1);
        start[(cellOf[i] = cy * cols + cx)]++;
      }
      let sum = 0;
      for (let c = 0; c < start.length; c++) { sum += start[c]; start[c] = sum; }
      for (let i = n - 1; i >= 0; i--) order[--start[cellOf[i]]] = i;
    }

    step(dt, ox, oy, carryWord, carryFree) {
      const { x, y, vx, vy, a, size, phase, rest, tx, ty, held, order, start, cellOf, cols, rows, n, w, h } = this;
      this.time += dt;
      this.grid();
      const ease = 1 - Math.exp(-dt * 5), turn = 1 - Math.exp(-dt * 9);
      const reach = clamp(w * 0.085, 62, 125), reach2 = reach * reach;
      const spelling = this.formKey !== '';
      for (let i = 0; i < n; i++) {
        let ax = 0, ay = 0, px = x[i], py = y[i] + (held[i] ? carryWord * 0.86 : carryFree * 0.35), hide = false;
        const hero = i < HEROES;
        if (held[i]) {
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
          const drift = Math.sin(this.time * 0.35 + phase[i]) * 0.5;
          const cruise = hero ? 46 + (i % 3) * 14 : 74;
          ax += (cruise - vx[i]) * 0.9;
          ay += (Math.sin(px * 0.004 + this.time * 0.3 + drift) * 26 - vy[i]) * 0.8;
          // text is dry land: fish go round it
          for (let r = 0; r < this.dryCount; r++) {
            const l = this.dry[r * 4] - 26, t = this.dry[r * 4 + 1] - 20, rr = this.dry[r * 4 + 2] + 26, b = this.dry[r * 4 + 3] + 20;
            const pad = size[i] * 0.4;
            if (px > l - pad && px < rr + pad && py > t - pad && py < b + pad) {
              if (rr - l > w * 0.8) { hide = hide || !hero || w < 800; continue; } // too wide to go round: small fish go under
              const up = py - t, down = b - py;
              ay += (up < down ? -1 : 1) * 900;
              vx[i] *= 1 - dt * 0.6;
            }
          }
        }
        const mx = px - this.px, my = py - this.py, md = mx * mx + my * my;
        if (md < reach2) {
          const d = Math.sqrt(md) + 0.01, f = (1 - d / reach) * (held[i] ? 9500 : 3200);
          ax += (mx / d) * f; ay += (my / d) * f;
        }
        vx[i] += ax * dt; vy[i] += ay * dt;
        const sp = Math.hypot(vx[i], vy[i]), top = held[i] ? 1500 : 250;
        if (sp > top) { vx[i] *= top / sp; vy[i] *= top / sp; }
        px += vx[i] * dt; py += vy[i] * dt;
        if (!held[i]) {
          if (px > w + 110) px = -108; else if (px < -110) px = w + 108;
          if (py > h + 110) py = -108; else if (py < -110) py = h + 108;
        }
        x[i] = px; y[i] = py;
        // in a word they face the current; otherwise they face where they go
        const calm = held[i] ? clamp(1 - sp / 90, 0, 1) : 0;
        let da = (sp > 4 ? Math.atan2(vy[i], vx[i]) : a[i]) * (1 - calm) - a[i];
        if (da > Math.PI) da -= TAU; else if (da < -Math.PI) da += TAU;
        a[i] += da * turn;
        if (a[i] > Math.PI) a[i] -= TAU; else if (a[i] < -Math.PI) a[i] += TAU;
        const want = held[i] ? this.formSize : hide || (spelling && !hero) ? 0 : rest[i] * this.scale;
        size[i] += (want - size[i]) * ease;
        phase[i] += dt * (hero ? 5 : 7 + sp * 0.03);
      }
    }

    draw() {
      const { gl, data, n, x, y, a, size, phase, shade } = this, word = this.formKey !== '';
      for (let k = 0; k < n; k++) {
        // big fish swim in front, except behind a word
        const i = word ? k : n - 1 - k, o = k * STRIDE;
        data[o] = x[i]; data[o + 1] = y[i]; data[o + 2] = a[i]; data[o + 3] = size[i] < 4 ? 0 : size[i];
        data[o + 4] = phase[i]; data[o + 5] = 1; data[o + 6] = shade[i];
      }
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.useProgram(this.pField);
      gl.bindVertexArray(this.empty);
      gl.uniform2f(this.uField.uRes, this.canvas.width, this.canvas.height);
      gl.uniform1f(this.uField.uTime, this.time);
      gl.uniform1f(this.uField.uDpr, this.dpr);
      gl.uniform1f(this.uField.uBend, this.bend);
      gl.uniform1i(this.uField.uCount, this.fields);
      gl.uniform1fv(this.uField.uEdge, this.edge);
      gl.uniform3fv(this.uField.uField, this.field);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.useProgram(this.pFish);
      gl.bindVertexArray(this.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      gl.uniform2f(this.uFish.uView, this.w, this.h);
      gl.uniform1i(this.uFish.uCount, this.fields);
      gl.uniform1fv(this.uFish.uEdge, this.edge);
      gl.uniform3fv(this.uFish.uShade, this.shades);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, this.verts, n);
    }
  }

  School.MAX_FIELDS = MAX_FIELDS;
  School.SHADES = SHADES;
  School.MAX_DRY = MAX_DRY;
  global.School = School;
})(typeof window !== 'undefined' ? window : globalThis);
