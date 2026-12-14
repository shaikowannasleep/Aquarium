import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {surface,current,flow} from './materials.js';
import {random} from './reef.js';

const tau=2*Math.PI;
const species=[
  ['Clownfish',0xff6818,.218],['Yellow tang',0xffcc18,.267],
  ['Blue tang',0x1884ff,.225],['Anthias',0xff4384,.16],['Chromis',0x2bdfda,.17]
];

function fishShape(color,height,large=false){
  const parts=[];
  function add(geo,tint){
    const flat=geo.index?geo.toNonIndexed():geo;
    flat.deleteAttribute('uv');
    const colors=[];
    const c=new T.Color(tint);
    for(let i=0;i<flat.attributes.position.count;i++)colors.push(c.r,c.g,c.b);
    flat.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    parts.push(flat);
  }
  function fin(points,tint){
    const shape=new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)));
    const geo=new T.ExtrudeGeometry(shape,{depth:.018,bevelEnabled:false});
    add(geo.translate(0,0,-.009),tint);
  }
  const body=new T.SphereGeometry(1,22,14);
  const vertices=body.attributes.position;
  for(let i=0;i<vertices.count;i++){
    const x=vertices.getX(i);
    const f=.8+.33*x;
    vertices.setXYZ(i,x*.485,vertices.getY(i)*height*f,vertices.getZ(i)*height*.59*f);
  }
  body.computeVertexNormals();
  add(body,color);
  const accent=color===0x1884ff?0xffcd16:color;
  fin([[-.36,0],[-.71,height*.92],[-.62,0],[-.71,-height*.91]],accent);
  fin([[-.32,.03],[-.19,height*1.24],[.12,height*.76],[.22,0]],color);
  fin([[-.33,-height*.89],[-.24,0],[.11,-height*.67]],accent);
  for(const side of [-1,1]){
    const z=height*.44*side;
    for(const [radius,offset,tint] of [[.044,0,0xffde77],[.034,.013,0x021127],[.011,.04,0xfaffff]]){
      add(new T.SphereGeometry(radius,9,6).translate(.302+(radius<.02?.012:0),.035+(radius<.02?.014:0),z+offset*side),tint);
    }
    const flap=new T.SphereGeometry(1,8,5).scale(.115,.04,large?.12:.029);
    flap.rotateY(side*.48).rotateZ(.36).translate(.018,-.044,side*height*.5);
    add(flap,accent);
  }
  return mergeGeometries(parts);
}

export function school(scene,profile){
  const material=surface('FISH',true);
  const fish=[];
  const dummy=new T.Object3D();
  const groups=species.map(([,color,h])=>{
    const mesh=new T.InstancedMesh(fishShape(color,h),material,profile.fish.length+40);
    mesh.count=0;
    mesh.frustumCulled=false;
    scene.add(mesh);
    return mesh;
  });
  const total=Math.max(35,profile.fish.length);
  for(let i=0;i<total;i++){
    const type=i%groups.length;
    const mesh=groups[type];
    const index=mesh.count++;
    const f={mesh,index,type,info:profile.fish[i],pos:new T.Vector3(),velocity:new T.Vector3(),
      drift:new T.Vector3(),phase:random(0,tau),offset:new T.Vector3(random(-2.25,2.25),random(-.92,.92),random(-1.6,1.6)),
      size:random(.55,1.02)*(type===0?1.16:.88)};
    fish.push(f);
    mesh.userData[index]=f;
  }
  const wave=new window.EncounterWaveDirector();
  const visitor=new T.Mesh(fishShape(0x4d91ae,.145,true),material);
  visitor.visible=false;
  scene.add(visitor);
  const delta=new T.Vector3();
  const target=new T.Vector3();
  const direction=new T.Vector3();
  const orderVector=new T.Vector3();
  const centers=[[-.8,3.35,3.9],[1.2,4.38,1.2],[-1.4,5.25,-1.4],[2.6,2.3,3.4],[0,6.42,-5]];
  const timer=document.querySelector('#timer');
  let order=0;
  function update(time,dt,elapsed=dt){
    wave.update(elapsed,1,1);
    const w=wave.wave;
    visitor.visible=!!w;
    if(timer.previousElementSibling)timer.previousElementSibling.textContent=w?'Passing by':'Next encounter';
    if(w){
      visitor.scale.setScalar(w.type.scale*3.25);
      visitor.position.set((w.t/w.duration-.5)*29*w.direction,5.3+Math.sin(w.t)*.38,2);
      visitor.rotation.y=w.direction>0?0:Math.PI;
    }
    const seconds=wave.secondsUntilWave();
    timer.textContent=w?w.type.leader.replaceAll('_',' '):Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
    orderVector.setScalar(0);
    for(const [i,f] of fish.entries()){
      const [x,y,z]=centers[f.type];
      const a=time*.21+f.type*2.28-.61;
      const b=f.phase+time*.72;
      target.set(x+3.6*Math.sin(a)+.36*Math.sin(b),y+.42*Math.cos(b),z+1.84*Math.cos(a)).add(f.offset);
      if(w && i<w.type.count){
        target.copy(visitor.position);
        target.x-=w.direction*(2.1+Math.floor(i/2)*.61);
        target.y+=(i%2?1:-1)*(.55+.15*Math.sin(b));
        target.z+=Math.sin(i);
      }
      if(!time){
        f.pos.copy(target);
        f.drift.set(Math.sign(Math.cos(a)),0,0);
      }
      // Local separation and alignment around the school trajectory.
      delta.subVectors(target,f.pos).multiplyScalar(1.5);
      for(const other of fish){
        if(other===f)continue;
        direction.subVectors(f.pos,other.pos);
        const d=direction.lengthSq();
        if(d<.64)delta.addScaledVector(direction,.33*(1/(.03+d)-1.49));
        if(d<2 && f.type===other.type)delta.addScaledVector(other.velocity,.06);
      }
      direction.subVectors(f.pos,current.value);
      delta.addScaledVector(direction,flow.value*5*Math.exp(-direction.lengthSq()*.29));
      f.velocity.lerp(delta.clampLength(0,4),1-Math.exp(-dt*3.2));
      f.pos.addScaledVector(f.velocity,dt);
      orderVector.add(direction.copy(f.velocity).normalize());
      if(f.velocity.lengthSq()>.01){
        f.drift.lerp(f.velocity,1-Math.exp(-dt*5.5));
      }
      dummy.position.copy(f.pos);
      dummy.rotation.set(0,Math.atan2(-f.drift.z,f.drift.x),T.MathUtils.clamp(f.drift.y*.4,-.38,.38),'YXZ');
      dummy.scale.setScalar(f.size);
      dummy.updateMatrix();
      f.mesh.setMatrixAt(f.index,dummy.matrix);
    }
    order=orderVector.length()/fish.length;
    for(const mesh of groups){
      mesh.instanceMatrix.needsUpdate=true;
      mesh.boundingSphere=null;
    }
  }
  update(0,0);
  return {groups,update,total,infoOf(hit){return hit.object.userData[hit.instanceId].info;},get order(){return order;},identify(hit){
    const f=hit.object.userData[hit.instanceId];
    const info=f.info;
    return species[f.type][0]+(info?'  ·  '+info.name+'  ·  '+info.lang+'  ·  ★ '+info.stars:'');
  }};
}
