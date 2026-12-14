import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {ocean,clock,current,flow,fog} from './materials.js';
import {reef} from './reef.js';
import {school} from './fish.js';
import {optics} from './optics.js';

const select=id=>document.getElementById(id);
const canvas=select('cv');
const profile=JSON.parse(select('profile').textContent);
const context=canvas.getContext('webgl2',{antialias:true,alpha:false});
if(!context){
  select('loading').textContent='Enable WebGL 2 to explore this reef.';
  throw new Error('WebGL 2 required');
}
const renderer=new T.WebGLRenderer({canvas,context,antialias:true});
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate=false;
renderer.shadowMap.needsUpdate=true;
renderer.toneMapping=T.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.06;
const scene=new T.Scene();
scene.fog=fog;
scene.background=fog.color;
const camera=new T.PerspectiveCamera(48,1,.12,105);
camera.position.set(0,4.35,15);
const controls=new OrbitControls(camera,canvas);
controls.target.set(0,3.85,0);
controls.enablePan=false;
controls.enableDamping=true;
controls.dampingFactor=.072;
controls.minDistance=7.6;
controls.maxDistance=20;
controls.minPolarAngle=1.34;
controls.maxPolarAngle=1.7;
controls.minAzimuthAngle=-1.12;
controls.maxAzimuthAngle=1.12;
controls.update();
controls.saveState();
const sun=new T.DirectionalLight(0xffffff,1);
sun.position.set(-10.4,20,-4.8);
sun.castShadow=true;
Object.assign(sun.shadow.camera,{left:-19,right:19,top:18,bottom:-18,near:1,far:52});
sun.shadow.mapSize.set(2048,2048);
sun.shadow.normalBias=.045;
sun.shadow.bias=-.00025;
scene.add(sun);
reef(scene);
ocean(scene);
const shoal=school(scene,profile);
const effects=optics(renderer,scene,camera);
let budget=1600000;
let dirty=true;
controls.addEventListener('change',()=>{dirty=true;});
function resize(){
  dirty=true;
  const w=innerWidth,h=innerHeight;
  camera.aspect=w/h;
  camera.fov=T.MathUtils.clamp(48+22*(1-camera.aspect),48,63);
  camera.updateProjectionMatrix();
  const ratio=Math.min(devicePixelRatio,1.65,Math.sqrt(budget/(w*h)));
  effects.resize(Math.round(w*ratio),Math.round(h*ratio));
}
resize();
addEventListener('resize',resize);

const ray=new T.Raycaster();
const cursor=new T.Vector2();
const targetPosition=new T.Vector3();
const plane=new T.Plane();
const normal=new T.Vector3();
const floorPlane=new T.Plane(new T.Vector3(0,1,0),-.85);
const plantPoint=new T.Vector3();
const pickedPoint=new T.Vector3();
let onFish=false;
const tip=select('tip');
let lastHit=null,downX=0,downY=0,active=false,lastMove=-1000,lastPick=-1000;
function move(event){
  cursor.set(2*event.clientX/innerWidth-1,1-2*event.clientY/innerHeight);
  active=true;
  lastMove=performance.now();
  tip.style.left=Math.max(8,Math.min(innerWidth-285,event.clientX+14))+'px';
  tip.style.top=Math.max(10,event.clientY-51)+'px';
}
function leave(){
  active=false;
  tip.hidden=true;
  onFish=false;
}
canvas.addEventListener('pointermove',move);
canvas.addEventListener('pointerdown',e=>{downX=e.clientX;downY=e.clientY;move(e);});
canvas.addEventListener('pointerleave',leave);
canvas.addEventListener('pointercancel',leave);
canvas.addEventListener('pointerup',e=>{if(e.pointerType==='touch')leave();});
const panel=select('panel'),DAY=864e5;
function fmt(ms){const d=Math.round(ms/DAY),y=Math.floor(d/365),m=Math.floor(d%365/30);return y?y+' năm '+m+' tháng':d>=30?m+' tháng':d+' ngày';}
function openPanel(info,x,y){
  const t0=Date.parse(info.created)||0,t1=Date.parse(info.pushed)||Date.now(),span=Math.max(0,t1-t0);
  const oldest=Math.min(...profile.fish.map(f=>Date.parse(f.created)||Date.now()));
  const total=Math.max(1,Date.now()-oldest);
  select('p-name').textContent=profile.user+'/'+info.name;
  select('p-commits').textContent=info.commits;
  select('p-issues').textContent=info.issues??0;
  select('p-time').textContent=t0?fmt(span):'—';
  select('p-bar').style.cssText='left:'+(t0?(t0-oldest)/total*100:0)+'%;width:'+Math.max(2,span/total*100)+'%';
  select('p-star').href='https://github.com/'+encodeURIComponent(profile.user)+'/'+encodeURIComponent(info.name);
  panel.hidden=false;
  panel.style.left=Math.max(8,Math.min(innerWidth-getComputedStyle(panel).width.slice(0,-2)-8,x+16))+'px';
  panel.style.top=Math.max(8,Math.min(innerHeight-250,y-60))+'px';
}
canvas.addEventListener('click',e=>{
  if(Math.hypot(e.clientX-downX,e.clientY-downY)>5)return;
  const info=lastHit&&shoal.infoOf(lastHit);
  if(info)openPanel(info,e.clientX,e.clientY);else panel.hidden=true;
});
select('p-close').onclick=()=>panel.hidden=true;
function interact(now,dt){
  if(active){
    ray.setFromCamera(cursor,camera);
    camera.getWorldDirection(normal);
    plane.setFromNormalAndCoplanarPoint(normal,controls.target);
    plane.constant+=3;
    ray.ray.intersectPlane(plane,targetPosition);
    if(targetPosition.y<1.4 && ray.ray.intersectPlane(floorPlane,plantPoint)){
      targetPosition.lerp(plantPoint,T.MathUtils.smoothstep(1.4-targetPosition.y,0,1));
    }
    if(now-lastPick>90){
      lastPick=now;
      const hit=ray.intersectObjects(shoal.groups,false)[0];
      onFish=!!hit;lastHit=hit;
      tip.hidden=!hit;
      if(hit){
        tip.textContent=shoal.identify(hit);
        pickedPoint.copy(hit.point);
      }
    }
    if(onFish)targetPosition.copy(pickedPoint);
    if(current.value.z>50)current.value.copy(targetPosition);
    current.value.lerp(targetPosition,1-Math.exp(-dt*7));
  }
  flow.value=T.MathUtils.damp(flow.value,active && now-lastMove<600?1:0,5,dt);
}

let paused=false;
select('pause').onclick=()=>{
  paused=!paused;
  start=performance.now();
  frames=0;
  select('pause').setAttribute('aria-label',paused?'Play':'Pause');
  select('pause').classList.toggle('paused',paused);
};
select('reset').onclick=()=>{
  controls.enableDamping=false;
  controls.update();
  controls.reset();
  controls.enableDamping=true;
  leave();
};
if(!document.fullscreenEnabled)select('screen').hidden=true;
select('screen').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
document.onfullscreenchange=()=>select('screen').setAttribute('aria-label',document.fullscreenElement?'Exit fullscreen':'Fullscreen');
select('account').textContent=profile.name;
select('account').href='https://github.com/'+encodeURIComponent(profile.user)+'/Aquarium';
select('stats').textContent=profile.publicRepos+' repos · '+profile.followers+' followers · '+shoal.total+' fish';
let previous=performance.now(),start=previous,frames=0;
function frame(now){
  const elapsed=Math.min(1,(now-previous)/1000);
  const dt=Math.min(.1,elapsed);
  previous=now;
  controls.update();
  camera.updateMatrixWorld();
  if(!paused){
    interact(now,dt);
    clock.value+=dt;
    shoal.update(clock.value,dt,elapsed);
  }else if(active)interact(now,0);
  if(paused && !dirty){
    requestAnimationFrame(frame);
    return;
  }
  effects.draw(controls.getDistance());
  dirty=false;
  select('loading').hidden=true;
  frames++;
  if(now-start>1500){
    const fps=Math.round(frames*1000/(now-start));
    select('metrics').textContent=fps+' fps · alignment '+shoal.order.toFixed(2);
    if(fps<28 && budget>510000 && canvas.width*canvas.height>510000){
      budget=Math.max(510000,Math.floor(canvas.width*canvas.height*.72));
      resize();
    }
    frames=0;
    start=now;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
