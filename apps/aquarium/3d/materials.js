import * as T from 'three';

export const clock = {value: 0};
export const current = {value: new T.Vector3(0, 0, 100)};
export const flow = {value: 0};
export const fog = new T.FogExp2(0x034269, .039);

export const noise = /* glsl */ `
vec2 gradient(vec2 p){
  vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
  a+=dot(a,a.yzx+33.33);
  return -1.+2.*fract((a.xx+a.yz)*a.zy);
}
float perlin(vec2 p){
  vec2 i=floor(p), f=fract(p), w=f*f*f*(f*(6.*f-15.)+10.);
  return mix(mix(dot(gradient(i),f),dot(gradient(i+vec2(1,0)),f-vec2(1,0)),w.x),
    mix(dot(gradient(i+vec2(0,1)),f-vec2(0,1)),dot(gradient(i+1.),f-1.),w.x),w.y);
}
float fbm(vec2 p){
  float sum=0., weight=.6;
  for(int i=0;i<4;i++){
    sum+=weight*perlin(p);
    p=mat2(1.6,1.2,-1.2,1.6)*p+17.4;
    weight*=.52;
  }
  return sum;
}
`;

const vertex = /* glsl */ `
#include <common>
#include <shadowmap_pars_vertex>
uniform float time,flow;
uniform vec3 current;
varying vec3 world, tint, norm, local;
${noise}
void main(){
  vec3 p=position;
  local=p;
  tint=vec3(1.);
  mat4 model=modelMatrix;
  #ifdef USE_INSTANCING
    model*=instanceMatrix;
  #endif
  #ifdef USE_INSTANCING_COLOR
    tint=instanceColor;
  #endif
  #ifdef USE_COLOR
    tint*=color;
  #endif
  #ifdef FISH
    float wave=sin(time*6.5+position.x*5.+model[3].x*.35);
    p.z+=wave*pow(max(.0,.5-p.x),2.)*.11;
  #endif
  vec4 worldPosition=model*vec4(p,1.);
  vec3 q=worldPosition.xyz;
  #ifdef SAND
    q.y+=fbm(q.xz*.23)*.8+perlin(q.xz*.065)*1.6
        +.025*sin(q.z*12.+sin(q.x*2.)+4.*perlin(q.xz*.55));
  #endif
  #ifdef STONE
    q+=vec3(.07,.11,.06)*fbm(q.xz*3.+q.y*2.);
  #endif
  #ifdef KELP
    vec3 away=q-current;
    float bend=p.y*p.y;
    q.xz+=bend*vec2(.24+.23*sin(time*1.7+q.x*.8+q.z+q.y),.16*cos(time+q.z));
    q.xz+=flow*bend*away.xz*.8*exp(-dot(away,away)*.23);
  #endif
  worldPosition.xyz=q;
  world=q;
  norm=normalize(mat3(model)*normal);
  vec3 transformedNormal=mat3(viewMatrix)*norm;
  #include <shadowmap_vertex>
  gl_Position=projectionMatrix*viewMatrix*worldPosition;
}`;

const fragment = /* glsl */ `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
uniform float time,density;
uniform vec3 deep;
varying vec3 world, tint, norm, local;
${noise}
void main(){
  vec3 n=normalize(norm);
  vec3 albedo=tint;
  vec3 glow=vec3(0.);
  vec3 eye=normalize(cameraPosition-world);
  vec2 uv=world.xz+world.y*vec2(.73,.94);
  #if defined(STONE) || defined(SAND)
    vec3 dx=dFdx(world), dy=dFdy(world);
    n=normalize(cross(dx,dy));
    float grain=fbm(uv*3.4)+.33*perlin(uv*31.);
    vec3 r1=cross(dy,n),r2=cross(n,dx);
    vec3 grad=(r1*dFdx(grain)+r2*dFdy(grain))/max(.000001,dot(dx,r1));
    n=normalize(n-.044*grad);
    #ifdef STONE
      float moss=smoothstep(.04,.35,fbm(uv*.85)+grain*.3+n.y*.16);
      albedo*=mix(vec3(.28,.36,.40),vec3(.11,.38,.22),moss)*(.74+grain);
      albedo*=.68+.32*smoothstep(.005,.027,abs(perlin(uv*1.7)+grain*.09));
    #else
      albedo=vec3(.72,.73,.61)*(.81+grain*.75+.09*sin(uv.y*12.+fbm(uv)*4.));
    #endif
  #endif
  #ifdef KELP
    n*=gl_FrontFacing?1.:-1.;
    albedo*=.24+local.y;
  #endif
  #ifdef CORAL
    glow=tint*(.25+1.5*pow(clamp(local.y,0.,1.),3.));
  #endif
  #ifdef GOLD
    albedo=vec3(.94,.48,.105);
    glow=albedo*.23;
  #endif
  #ifdef LIGHT
    glow=vec3(.17,1.75,1.8);
  #endif
  #ifdef FISH
    float stripe=abs(sin(local.x*11.+local.y*1.5));
    if(tint.r>.8 && tint.g<.34 && tint.b<.1 && local.x>-.36 && abs(local.z)>.05){
      albedo=mix(vec3(.012,.021,.04),tint,smoothstep(.47,.55,stripe));
      albedo=mix(vec3(.95,.92,.81),albedo,smoothstep(.31,.39,stripe));
    }
    glow=albedo*.27;
  #endif
  vec3 light=normalize(vec3(-.52,1.,-.24));
  float shadow=getShadowMask();
  vec2 ca=world.xz*.76+world.y*vec2(.395,.18);
  float waves=perlin(ca+time*.24)+perlin(ca*1.36-time*.16);
  float caustic=pow(1.-min(1.,abs(waves)),15.);
  float lambert=max(0.,dot(n,light));
  float edge=pow(1.-max(0.,dot(n,eye)),3.);
  vec3 ambient=mix(vec3(.032,.072,.13),vec3(.23,.48,.58),n.y*.5+.5);
  vec3 sun=vec3(.86,1.25,1.29)*shadow*(.73+caustic*1.25);
  vec3 rgb=albedo*(ambient+sun*lambert)+glow;
  rgb+=edge*vec3(.026,.12,.15)*(.2+lambert)+sun*.2*pow(max(0.,dot(normalize(light+eye),n)),36.);
  rgb*=mix(.5,1.,smoothstep(-.22,1.,world.y));
  float d=length(cameraPosition-world);
  vec3 haze=deep*mix(.48,2.35,smoothstep(-2.,11.,world.y));
  gl_FragColor=vec4(mix(haze,rgb,exp(-density*density*d*d)),1.);
}`;

export function surface(kind, colors=false) {
  return new T.ShaderMaterial({
    defines:{[kind]:1}, vertexShader:vertex, fragmentShader:fragment,
    lights:true, vertexColors:colors, side:kind==='KELP'?T.DoubleSide:T.FrontSide,
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.lights),time:clock,current,flow,
      deep:{value:fog.color},density:{value:fog.density}}
  });
}

export function ocean(scene) {
  const horizon=new T.Mesh(new T.SphereGeometry(72,48,24),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    uniforms:{deep:{value:fog.color}},
    vertexShader:`
      varying vec3 point;
      void main(){
        point=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
      }`,
    fragmentShader:`
      varying vec3 point;
      uniform vec3 deep;
      void main(){
        float elevation=normalize(point-cameraPosition).y;
        gl_FragColor=vec4(deep*mix(.42,1.08,smoothstep(-.12,.05,elevation)),1.);
      }`
  }));
  horizon.renderOrder=-1;
  scene.add(horizon);
  const ceiling=new T.Mesh(new T.PlaneGeometry(180,180,160,160),new T.ShaderMaterial({
    uniforms:{time:clock,deep:{value:fog.color}},side:T.DoubleSide,
    vertexShader:`
      varying vec3 world;
      uniform float time;
      ${noise}
      void main(){
        world=(modelMatrix*vec4(position,1.)).xyz;
        world.y+=.38*fbm(world.xz*.6+time*.3);
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      varying vec3 world;
      uniform float time;
      uniform vec3 deep;
      ${noise}
      void main(){
        vec2 p=world.xz*vec2(.54,.83);
        float a=fbm(p+time*.2);
        float b=fbm(p*2.2+a*1.9-time*.24);
        float crest=pow(max(0.,1.-abs(b+a)),8.);
        float light=exp(-.009*dot(world.xz+vec2(5.,1.),world.xz+vec2(5.,1.)));
        vec3 water=mix(vec3(.015,.35,.53),vec3(.31,1.07,1.28),crest)*(.5+light*1.5+a);
        gl_FragColor=vec4(mix(deep*1.08,water,exp(-.0016*distance(world,cameraPosition)*distance(world,cameraPosition))),1.);
      }`
  }));
  ceiling.rotation.x=Math.PI/2;
  ceiling.position.y=10;
  scene.add(ceiling);
}
