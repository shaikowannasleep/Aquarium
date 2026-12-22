/**
 * Stage: draws a School. Colour fields, the clownfish stripe between them, soft
 * shadows on the wall, then the fish through one shared camera.
 */
(function (global) {
  'use strict';

  const { Fish3D, School } = global;
  const { MAX_FIELDS, SHADES, STRIDE, program } = Fish3D;

  const FULL_VS = `#version 300 es
out vec2 vUv;void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);vUv=p*.5+.5;gl_Position=vec4(p,0,1);}`;

  const FIELD_FS = `#version 300 es
precision highp float;
uniform vec2 uRes;uniform float uTime,uDpr,uBend,uShadow;uniform int uCount;uniform sampler2D uTex;
uniform float uEdge[${MAX_FIELDS}];uniform vec3 uField[${MAX_FIELDS}];
in vec2 vUv;out vec4 o;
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
  // one big soft light, high on the left, like a studio wall
  float glow=1.-smoothstep(0.,1.25,length((vUv-vec2(.28,.86))*vec2(1.,.9)));
  c=c*(.90+.12*glow)+.018*glow;
  c*=1.-uShadow*texture(uTex,vUv).r*(1.-c*.35);
  c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;
  o=vec4(c,1);
}`;

  const BLUR_FS = `#version 300 es
precision mediump float;in vec2 vUv;uniform sampler2D uTex;uniform vec2 uStep;out vec4 o;
void main(){float s=texture(uTex,vUv).r*.16;
  s+=(texture(uTex,vUv+uStep*1.4).r+texture(uTex,vUv-uStep*1.4).r)*.15;s+=(texture(uTex,vUv+uStep*3.3).r+texture(uTex,vUv-uStep*3.3).r)*.12;
  s+=(texture(uTex,vUv+uStep*5.3).r+texture(uTex,vUv-uStep*5.3).r)*.09;s+=(texture(uTex,vUv+uStep*7.4).r+texture(uTex,vUv-uStep*7.4).r)*.06;o=vec4(s);}`;

  const scene = () => ({
    w: 1, h: 1, time: 0, fields: 1,
    camYaw: 0, camPitch: 0, camZ: 0, camD: 1400, wall: 0,
    edge: new Float32Array(MAX_FIELDS), field: new Float32Array(MAX_FIELDS * 3), shades: new Float32Array(MAX_FIELDS * SHADES * 3),
  });

  class Stage {
    constructor(canvas, school) {
      const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
      if (!gl) throw new Error('WebGL2 unavailable');
      Object.assign(this, scene(), { canvas, gl, school, dpr: 1, bend: 0, shadow: 0.42 });
      this.pField = program(gl, FULL_VS, FIELD_FS);
      this.pBlur = program(gl, FULL_VS, BLUR_FS);
      this.empty = gl.createVertexArray();
      this.fish = new Fish3D(gl);
      this.small = this.fish.batch('low', school.n);
      this.big = this.fish.batch('high', School.HEROES);
      this.maps = [0, 1].map(() => {
        const tex = gl.createTexture(), fb = gl.createFramebuffer();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        return { tex, fb };
      });
    }

    resize(w, h, dpr) {
      const gl = this.gl;
      this.w = w; this.h = h; this.dpr = dpr;
      this.camD = Math.max(w, h) * 1.05;
      this.wall = 118 * this.school.scale;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.mw = Math.ceil(w / 4); this.mh = Math.ceil(h / 4);
      for (const { tex, fb } of this.maps) {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, this.mw, this.mh, 0, gl.RED, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    pack(b, from, to) {
      const { x, y, z, size, yaw, pitch, phase, wag, tint, tinted, shade } = this.school, d = b.data;
      let n = 0;
      for (let i = from; i < to; i++) {
        if (size[i] < 8) continue; // on its way in or out: too small to be a fish
        const o = n++ * STRIDE, t = i * 3;
        d[o] = x[i]; d[o + 1] = y[i]; d[o + 2] = z[i]; d[o + 3] = size[i];
        d[o + 4] = yaw[i]; d[o + 5] = pitch[i]; d[o + 6] = phase[i]; d[o + 7] = wag[i];
        d[o + 8] = tint[t]; d[o + 9] = tint[t + 1]; d[o + 10] = tint[t + 2]; d[o + 11] = tinted[i];
        d[o + 12] = shade[i];
      }
      b.n = n;
      this.fish.upload(b);
    }

    draw() {
      const { gl, fish, small, big, maps, mw, mh } = this;
      this.time = this.school.time;
      this.pack(big, 0, School.HEROES);
      this.pack(small, School.HEROES, this.school.n);
      gl.disable(gl.DEPTH_TEST);

      if (this.shadow > 0) {
        gl.viewport(0, 0, mw, mh);
        gl.bindFramebuffer(gl.FRAMEBUFFER, maps[0].fb);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        fish.use(this, 1);
        fish.draw(small); fish.draw(big);
        gl.useProgram(this.pBlur.p);
        gl.bindVertexArray(this.empty);
        for (let i = 0; i < 4; i++) { // a wide pass, then a tight one to close its gaps
          const k = i < 2 ? 1 : 0.45, down = i & 1;
          gl.bindFramebuffer(gl.FRAMEBUFFER, maps[1 - down].fb);
          gl.bindTexture(gl.TEXTURE_2D, maps[down].tex);
          gl.uniform2f(this.pBlur.at.uStep, down ? 0 : k / mw, down ? k / mh : 0);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }

      const at = this.pField.at;
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.useProgram(this.pField.p);
      gl.bindVertexArray(this.empty);
      gl.bindTexture(gl.TEXTURE_2D, maps[0].tex);
      gl.uniform2f(at.uRes, this.canvas.width, this.canvas.height);
      gl.uniform1f(at.uTime, this.time);
      gl.uniform1f(at.uDpr, this.dpr);
      gl.uniform1f(at.uBend, this.bend);
      gl.uniform1f(at.uShadow, this.shadow);
      gl.uniform1i(at.uCount, this.fields);
      gl.uniform1fv(at.uEdge, this.edge);
      gl.uniform3fv(at.uField, this.field);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.enable(gl.DEPTH_TEST);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      fish.use(this, 0);
      fish.draw(small); fish.draw(big);
    }
  }

  /** Front: one very large clownfish on a clear canvas above the page. It rides the stripe. */
  class Front {
    constructor(canvas) {
      const gl = canvas.getContext('webgl2', { antialias: true, alpha: true });
      if (!gl) throw new Error('WebGL2 unavailable');
      Object.assign(this, scene(), { canvas, gl });
      this.shades.set([1, 0.353, 0.122]);
      this.fish = new Fish3D(gl);
      this.few = this.fish.batch('high', 16);
    }

    put(i, x, y, size, yaw, pitch, phase, wag) {
      const d = this.few.data, o = i * STRIDE;
      d[o] = x; d[o + 1] = y; d[o + 3] = size; d[o + 4] = yaw; d[o + 5] = pitch; d[o + 6] = phase; d[o + 7] = wag;
      this.few.n = i + 1;
    }

    draw() {
      const gl = this.gl;
      this.fish.upload(this.few);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      this.fish.use(this, 0);
      this.fish.draw(this.few);
    }

    /** The same fish as a strip of swimming frames, for the 2D game in the phone. */
    strip(frames, cell) {
      const c = document.createElement('canvas');
      c.width = this.canvas.width = this.w = frames * cell;
      c.height = this.canvas.height = this.h = cell;
      this.field.set([0.35, 0.75, 1]);
      this.camD = 1e5; // a flat lens, so every frame is seen from straight on
      for (let i = 0; i < frames; i++) this.put(i, (i + 0.5) * cell, cell / 2, cell * 0.92, 0.42, 0, (i / frames) * Math.PI * 2, 1.5);
      this.draw();
      c.getContext('2d').drawImage(this.canvas, 0, 0);
      return c;
    }

    resize(w, h, dpr) {
      this.w = w; this.h = h; this.camD = 1400;
      this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
    }
  }

  global.Stage = Stage;
  global.Front = Front;
})(typeof window !== 'undefined' ? window : globalThis);
