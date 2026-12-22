/**
 * Fish3D: a clownfish modelled in code. Builds the mesh, lights it, and draws
 * instances of it into any WebGL2 context. No model file, no texture.
 */
(function (global) {
  'use strict';

  const MAX_FIELDS = 8;
  const SHADES = 4;
  const STRIDE = 13; // x y z size | yaw pitch phase wag | tint rgb, weight | shade

  const VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec3 aTag;
layout(location=3) in vec4 iPlace;
layout(location=4) in vec4 iPose;
layout(location=5) in vec4 iTint;
layout(location=6) in float iShade;
uniform vec2 uView;uniform vec4 uCam;uniform int uPass,uCount;uniform float uWall;
uniform float uEdge[${MAX_FIELDS}];uniform vec3 uField[${MAX_FIELDS}];uniform vec3 uShade[${MAX_FIELDS * SHADES}];
out vec3 vN,vTag,vP;out vec2 vS;flat out vec3 vC,vF;flat out float vStripe,vPx;
void main(){
  vec3 p=aPos,n=aNor;float u=aTag.x,a=iPose.z-u*4.,amp=iPose.w;
  if(aTag.z>2.5){ // pectoral fins paddle
    float s=sign(p.z),k=.55+.45*sin(iPose.z*.7+s);p.z+=s*aTag.y*k;p.x+=aTag.y*k*.25;n=normalize(vec3(-.6*s*k,.2,1.));
  }
  float reach=.015+.17*u*u;
  p.z+=sin(a)*reach*amp;
  n=normalize(vec3(n.x+n.z*amp*(-4.*cos(a)*reach+sin(a)*.34*u),n.yz));
  float cp=cos(iPose.y),sp=sin(iPose.y),cy=cos(iPose.x),sy=sin(iPose.x);
  p=vec3(p.x*cp-p.y*sp,p.x*sp+p.y*cp,p.z);n=vec3(n.x*cp-n.y*sp,n.x*sp+n.y*cp,n.z);
  p=vec3(p.x*cy-p.z*sy,p.y,p.x*sy+p.z*cy);n=vec3(n.x*cy-n.z*sy,n.y,n.x*sy+n.z*cy);
  vec3 w=p*iPlace.w+iPlace.xyz-vec3(uView*.5,0.);
  float c=cos(uCam.x),s=sin(uCam.x);
  w=vec3(w.x*c+w.z*s,w.y,-w.x*s+w.z*c);n=vec3(n.x*c+n.z*s,n.y,-n.x*s+n.z*c);
  c=cos(uCam.y);s=sin(uCam.y);
  w=vec3(w.x,w.y*c-w.z*s,w.y*s+w.z*c);n=vec3(n.x,n.y*c-n.z*s,n.y*s+n.z*c);
  w.z+=uCam.z;
  float q=(uCam.w-w.z)/uCam.w;
  if(q<.06||iPlace.w<4.){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec2 sc=w.xy/q;
  if(uPass==1){sc+=(w.z+uWall)*vec2(.5,.78);gl_Position=vec4(sc.x/uView.x*2.,-sc.y/uView.y*2.,0.,1.);return;}
  gl_Position=vec4(w.x/uView.x*2.,-w.y/uView.y*2.,clamp(-w.z/2600.,-1.,1.)*q,q);
  float at=sc.y+uView.y*.5;int f=0;for(int i=1;i<uCount;i++)if(at>uEdge[i])f=i;
  int shade=int(iShade);
  vC=mix(uShade[f*${SHADES}+shade],iTint.rgb,iTint.a);vF=uField[f];
  vStripe=shade==0?1.-iTint.a:0.;
  vN=n;vTag=aTag;vP=aPos;vS=sc;vPx=iPlace.w/q;
}`;

  const FS = `#version 300 es
precision highp float;
in vec3 vN,vTag,vP;in vec2 vS;flat in vec3 vC,vF;flat in float vStripe,vPx;
uniform highp int uPass;uniform float uTime;out vec4 o;
float band(float u,float at,float r){float a=1.3/vPx;return 1.-smoothstep(r-a,r+a,abs(u-at));}
void main(){
  if(uPass==1){o=vec4(1);return;}
  float u=vTag.x,y=vP.y,part=vTag.z,a=1.3/vPx;
  vec3 N=normalize(vN);if(N.z<0.&&part>.5)N=-N;
  vec3 c=vC;float gloss=.5;
  if(part<.5){
    if(vStripe>.01){
      float b=y*y*1.4;
      float ink=max(band(u+b,.27,.062),max(band(u-b,.53,.064),band(u,.735,.04)));
      float wht=max(band(u+b,.27,.043),max(band(u-b,.53,.045),band(u,.735,.022)));
      c=mix(c,vec3(.045),ink*vStripe);c=mix(c,vec3(1.),wht*vStripe);
    }
    if(vPx>110.){ // scales only read on the big ones
      vec2 g=vec2(u*34.,y*34.);g.x+=mod(floor(g.y),2.)*.5;vec2 f=fract(g)-vec2(.5,.5);
      c*=1.-.10*smoothstep(.36,.5,length(f*vec2(1.,1.1)))*smoothstep(.16,.24,u);
    }
    c*=1.-.35*smoothstep(a*2.,0.,abs(y-.035-u*.25))*step(u,.055)*step(40.,vPx); // mouth
    float e=length(vec2(u,y)-vec2(.128,-.045));
    float side=step(.35,abs(vN.z)+abs(vP.z)*6.);
    c=mix(c,vec3(1.),(1.-smoothstep(.040,.040+a,e))*side);
    float pupil=(1.-smoothstep(.027,.027+a,e))*side;
    c=mix(c,vec3(.03),pupil);gloss=mix(gloss,1.,pupil);
    c=mix(c,vec3(1.),(1.-smoothstep(.008,.008+a,length(vec2(u,y)-vec2(.118,-.057))))*side);
  }else{
    float d=vTag.y; // 0 at the body, 1 at the edge
    if(vPx>40.)c*=.93+.07*sin((part>1.5&&part<2.5?u*150.:vP.y*170.));
    if(vStripe>.01&&part<2.5)c=mix(c,vec3(.045),smoothstep(.76-a*3.,.76+a*3.,d)*vStripe);
    c=mix(c,c*1.12+.04,.5);gloss=.15;
  }
  vec3 L=normalize(vec3(-.42,-.74,.62)),H=normalize(L+vec3(0,0,1));
  float d=dot(N,L)*.5+.5;
  vec3 dark=c*c*.42+c*.10+vF*c*.16;
  vec3 col=mix(dark,c*1.03,smoothstep(.16,1.,d));
  col+=vF*c*.32*max(N.y,0.);                                  // light bounced off the field
  col+=pow(max(dot(N,H),0.),42.)*gloss*.55;                   // wet highlight
  col+=pow(1.-abs(N.z),3.)*.20*mix(vec3(1.),vF+.25,.5);       // rim
  if(vPx>70.){float k=sin(vS.x*.021+sin(vS.y*.017+uTime)*1.6)+sin(vS.y*.026-uTime*.8+sin(vS.x*.015)*1.5);col+=c*.16*pow(max(1.-abs(k)*.8,0.),5.)*max(-N.y+.4,0.);}
  o=vec4(col,1.);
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
    const at = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const name = gl.getActiveUniform(p, i).name;
      at[name.replace('[0]', '')] = gl.getUniformLocation(p, name);
    }
    return { p, at };
  }

  /* ---------- the model: nose at x = .5, tail at -.5, y down, z towards you ---------- */
  const PI = Math.PI, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const tall = (u) => Math.max(0.236 * Math.pow(Math.max(0, Math.sin(PI * clamp(u / 0.82, 0, 1))), 0.6), u < 0.03 ? 0 : 0.058);
  const wide = (u) => tall(u) * (0.62 - 0.32 * clamp((u - 0.35) / 0.45, 0, 1));

  function model(rings, seg, fine) {
    const v = [], idx = [];
    const vert = (x, y, z, nx, ny, nz, u, d, part) => { v.push(x, y, z, nx, ny, nz, u, d, part); return v.length / 9 - 1; };
    const quad = (a, b, c, d) => idx.push(a, b, c, b, d, c);
    // body: ellipses along the spine
    const body = [];
    for (let i = 0; i <= rings; i++) {
      const k = i / rings, u = 0.79 * (k * k * 0.35 + k * 0.65), e = 0.006;
      const h = tall(u), w = wide(u), slope = (tall(Math.min(u + e, 0.79)) - tall(Math.max(u - e, 0))) / (2 * e), row = [];
      for (let j = 0; j <= seg; j++) {
        const t = (j / seg) * PI * 2, cy = Math.cos(t), cz = Math.sin(t);
        const nx = clamp(slope, -3, 6), l = Math.hypot(nx, cy, cz * 1.6) || 1;
        row.push(vert(0.5 - u, h * cy + (u < 0.2 ? (0.2 - u) * 0.1 : 0), w * cz, nx / l, cy / l, (cz * 1.6) / l, u, 0, 0));
      }
      body.push(row);
    }
    for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) quad(body[i][j], body[i + 1][j], body[i][j + 1], body[i + 1][j + 1]);
    // fins: thin sheets, d runs from root to edge
    const sheet = (n, m, part, at) => {
      const g = [];
      for (let i = 0; i <= n; i++) { g.push([]); for (let j = 0; j <= m; j++) { const s = i / n, d = j / m, [x, y, z] = at(s, d); g[i].push(vert(x, y, z, 0, 0.15, 1, 0.5 - x, d, part)); } }
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) quad(g[i][j], g[i + 1][j], g[i][j + 1], g[i + 1][j + 1]);
    };
    const n = fine ? 12 : 4, m = fine ? 5 : 2;
    sheet(n, m, 1, (s, d) => { const q = s * 2 - 1, r = 0.052 + 0.215 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(q), 2.6) * 0.42)); return [-0.255 - r * d * (1 - q * q * 0.12), q * (0.052 + d * 0.15), 0]; });
    sheet(n + 2, m, 2, (s, d) => { const u = 0.24 + s * 0.47, hump = 0.10 * Math.pow(Math.sin(PI * Math.min(s * 1.75, 1)), 0.6) + 0.115 * Math.pow(Math.max(0, Math.sin(PI * clamp(s * 2 - 1.02, 0, 1))), 0.6); return [0.5 - u - d * 0.05, -tall(u) * 0.93 - d * Math.max(hump, 0.012), 0]; });
    sheet(n, m, 2, (s, d) => { const u = 0.50 + s * 0.21; return [0.5 - u - d * 0.06, tall(u) * 0.92 + d * 0.115 * Math.pow(Math.sin(PI * clamp(s * 0.94 + 0.05, 0, 1)), 0.5), 0]; });
    sheet(fine ? 6 : 2, m, 2, (s, d) => { const u = 0.29 + s * 0.09; return [0.5 - u - d * 0.10, tall(u) * 0.93 + d * 0.13 * (0.6 + 0.4 * Math.sin(PI * s)), 0]; });
    for (const side of [1, -1]) {
      const start = v.length / 9;
      sheet(fine ? 8 : 3, m, 3, (s, d) => { const q = s * 2 - 1; return [0.5 - 0.37 - d * 0.15 * Math.sqrt(1 - q * q * 0.55), 0.045 + q * (0.03 + 0.075 * d) + d * 0.03, side * wide(0.37) * 0.96]; });
      for (let i = start; i < v.length / 9; i++) { v[i * 9 + 6] = 0.37; v[i * 9 + 7] *= 0.15; }
    }
    return { v: new Float32Array(v), idx: new Uint16Array(idx) };
  }

  class Fish3D {
    constructor(gl) {
      this.gl = gl;
      this.prog = program(gl, VS, FS);
      this.meshes = {};
      for (const [name, args] of [['low', [7, 8, false]], ['high', [30, 26, true]]]) {
        const { v, idx } = model(...args), vb = gl.createBuffer(), ib = gl.createBuffer();
        gl.bindVertexArray(null);
        gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
        this.meshes[name] = { vb, ib, count: idx.length };
      }
    }

    /** A set of fish that share one mesh. Fill `data`, then draw. */
    batch(mesh, max) {
      const gl = this.gl, m = this.meshes[mesh], vao = gl.createVertexArray(), buf = gl.createBuffer(), data = new Float32Array(max * STRIDE);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.vb);
      for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12); }
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
      for (const [loc, size, off] of [[3, 4, 0], [4, 4, 4], [5, 4, 8], [6, 1, 12]]) {
        gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, STRIDE * 4, off * 4); gl.vertexAttribDivisor(loc, 1);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
      gl.bindVertexArray(null);
      return { vao, buf, data, count: m.count, n: 0 };
    }

    upload(b) {
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, b.buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.data, 0, b.n * STRIDE);
    }

    /** `s` is the scene: view size, camera, fields. Set once, then draw any number of batches. */
    use(s, pass) {
      const gl = this.gl, at = this.prog.at;
      gl.useProgram(this.prog.p);
      gl.uniform2f(at.uView, s.w, s.h);
      gl.uniform4f(at.uCam, s.camYaw, s.camPitch, s.camZ, s.camD);
      gl.uniform1f(at.uWall, s.wall);
      gl.uniform1f(at.uTime, s.time);
      gl.uniform1i(at.uPass, pass);
      gl.uniform1i(at.uCount, s.fields);
      gl.uniform1fv(at.uEdge, s.edge);
      gl.uniform3fv(at.uField, s.field);
      gl.uniform3fv(at.uShade, s.shades);
    }

    draw(b) {
      if (!b.n) return;
      const gl = this.gl;
      gl.bindVertexArray(b.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, b.count, gl.UNSIGNED_SHORT, 0, b.n);
    }
  }

  Object.assign(Fish3D, { MAX_FIELDS, SHADES, STRIDE, program });
  global.Fish3D = Fish3D;
})(typeof window !== 'undefined' ? window : globalThis);
