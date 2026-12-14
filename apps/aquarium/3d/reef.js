import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {surface,clock} from './materials.js';

let seed=1337;
export function random(low=0,high=1){
  seed=(Math.imul(1664525,seed)+1013904223)>>>0;
  return low+(high-low)*seed/4294967296;
}
const tau=2*Math.PI;
const dummy=new T.Object3D();

function scatter(scene,geometry,material,count,place){
  const mesh=new T.InstancedMesh(geometry,material,count);
  for(let i=0;i<count;i++){
    dummy.rotation.set(0,0,0);
    dummy.scale.setScalar(1);
    const color=place(dummy,i);
    dummy.updateMatrix();
    mesh.setMatrixAt(i,dummy.matrix);
    mesh.setColorAt(i,new T.Color(color));
  }
  mesh.receiveShadow=true;
  scene.add(mesh);
  return mesh;
}

function ruins(scene,stone){
  const blocks=[], brass=[], inlay=[];

  function column(x,z,h,lean,scale){
    const matrix=new T.Matrix4().makeRotationZ(lean).setPosition(x,-.48,z);
    function drum(y,height,r1,r2,out=blocks){
      const piece=new T.CylinderGeometry(r1*scale,r2*scale,height,24,4);
      out.push(piece.translate(0,y,0).applyMatrix4(matrix));
    }
    drum(.55,1.1,1,1.25);
    drum(1.18,.18,.95,1,brass);
    drum(1.4,.34,.78,1);
    const steps=Math.max(1,Math.round((h-1.6)/1.32));
    const size=(h-1.6)/steps;
    for(let j=0;j<steps;j++){
      const y=1.6+j*size;
      drum(y+size*.5,size-.045,.665,.68);
      drum(y,.06,.682,.682,brass);
    }
    for(let j=0;j<14;j++){
      const a=tau*j/14;
      const ridge=new T.CylinderGeometry(.053,.073,h-1.6,6,10);
      ridge.translate(.66*scale*Math.sin(a),.8+h/2,.66*scale*Math.cos(a));
      blocks.push(ridge.applyMatrix4(matrix));
    }
    if(h>5){
      drum(h+.18,.36,1.04,.71);
      drum(h+.4,.13,1.09,1.09,brass);
      drum(h+.58,.21,1.15,1.1);
      drum(h+.72,.048,1.09,1.09,inlay);
      blocks.push(new T.BoxGeometry(2.25*scale,.3,2.25*scale,6,2,6).translate(0,h+.94,0).applyMatrix4(matrix));
    }
  }
  for(const [x,z,h,lean,s] of [
    [-7,-1,7.5,.11,1],[7.5,-2,6.2,-.09,1.1],[-4.9,-5,4,.24,.8],
    [5,-5,7.4,-.04,.82],[-10,4,4.1,-.22,1.2],[10,3,8,.2,1.3],
    [-9,-9,8,-.04,1.3],[9,-10,5.9,-.2,1],[-2,-16,6,.18,1],
    [2,-17,8,-.13,1.1],[13,-13,8,.08,1],[-13,-12,5,.1,1]
  ])column(x,z,h,lean,s);
  // Segmented sandstone gateway with inset bronze tracery.
  const centre=new T.Vector3(0,2.67,-4.2);
  function arch(radius,tube,start,arc,out,sides=8){
    const geo=new T.TorusGeometry(radius,tube,sides,Math.ceil(arc*22),arc);
    out.push(geo.rotateZ(start).translate(...centre.toArray()));
  }
  for(let j=0;j<36;j++){
    if(j===12 || j===13)continue;
    const a=tau*j/36;
    arch(3.54,.395,a,.167,blocks);
    const p=new T.Vector3(Math.cos(a+.083),Math.sin(a+.083),0);
    const mark=new T.BoxGeometry(.14,j%3===0?.3:.16,.07);
    mark.rotateZ(a+.083+Math.PI*.25);
    mark.translate(...p.multiplyScalar(3.54).add(centre).add(new T.Vector3(0,0,.39)).toArray());
    (j%3===0?inlay:brass).push(mark);
  }
  for(const radius of [3.18,3.89]){
    arch(radius,.072,-Math.PI*.5,Math.PI*1.16,brass);
    arch(radius,.072,2.45,2.27,brass);
  }
  arch(3.07,.018,-Math.PI*.5,Math.PI*1.16,inlay);
  arch(3.07,.018,2.45,2.27,inlay);
  for(let j=0;j<4;j++){
    blocks.push(new T.BoxGeometry(6.4-j*.32,.28,4-j*.54,20,2,10).translate(0,.1+j*.24,-3.8-j*.27));
  }
  for(const [parts,material] of [[blocks,stone],[brass,surface('GOLD')],[inlay,surface('LIGHT')]]){
    const geo=mergeGeometries(parts);
    const mesh=new T.Mesh(geo,material);
    mesh.castShadow=mesh.receiveShadow=true;
    scene.add(mesh);
  }
}

function branchCoral(){
  const branches=[];
  function grow(start,angle,len,radius,depth){
    const end=start.clone().add(new T.Vector3(Math.sin(angle)*len,Math.cos(angle)*len,random(-.09,.09)));
    const stem=new T.CylinderGeometry(radius*.68,radius,start.distanceTo(end)+radius*.55,6);
    const direction=end.clone().sub(start).normalize();
    stem.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),direction));
    branches.push(stem.translate(...end.clone().lerp(start,.5).toArray()));
    if(depth){
      for(const sign of [-1,1])grow(end,angle*.68+sign*random(.24,.89),len*random(.64,.89),radius*.69,depth-1);
    }else{
      branches.push(new T.SphereGeometry(radius*.82,4,3).translate(...end.toArray()));
    }
  }
  for(let i=-1;i<=1;i++)grow(new T.Vector3(),i*.91,.36,.054,4);
  return mergeGeometries(branches);
}

function vegetation(scene){
  const patches=[];
  for(let i=0;i<155;i++){
    const z=random(-13,10);
    const x=(i%2?-1:1)*random(z>3?2.8:4.1,15);
    patches.push({x,z});
  }
  const blade=new T.PlaneGeometry(.15,1,2,7).translate(0,.5,0);
  const vertices=blade.attributes.position;
  for(let i=0;i<vertices.count;i++){
    const y=vertices.getY(i);
    vertices.setX(i,vertices.getX(i)*(.05+Math.sin(Math.PI*Math.pow(y,1.65)))+.08*Math.sin(y*7.));
    vertices.setZ(i,.14*y*y+(i%3===1?.025:0));
  }
  blade.computeVertexNormals();
  scatter(scene,blade,surface('KELP'),4300,(obj,i)=>{
    const {x,z}=patches[i%patches.length];
    obj.position.set(x+random(-.85,.85),-.47,z+random(-.85,.85));
    obj.rotation.set(random(-.33,.33),random(0,tau),random(-.36,.36));
    obj.scale.set(random(.6,1.7),random(.85,2.82),1);
    return [0x139986,0x3ab981,0x437e46,0x1f6981,0x9eaf46][i%5];
  });
  scatter(scene,branchCoral(),surface('CORAL'),65,(obj,i)=>{
    const {x,z}=patches[i];
    obj.position.set(x,.27,z);
    obj.rotation.y=random(-.97,.97);
    obj.scale.setScalar(random(.5,1.72));
    return [0xff4354,0xff7150,0xfa4394,0x9356ff,0xff9941][i%5];
  });
  // Clusters of flared sponge tubes.
  const tube=new T.LatheGeometry([[.04,0],[.12,.62],[.18,.94],[.159,1],[.13,.95],[.078,.53]]
    .map(([x,y])=>new T.Vector2(x,y)),10);
  scatter(scene,tube,surface('CORAL'),240,(obj,i)=>{
    const {x,z}=patches[65+Math.floor(i/6)];
    obj.position.set(x+random(-.4,.4),.08,z+random(-.4,.4));
    obj.rotation.z=random(-.55,.55);
    obj.scale.setScalar(random(.38,1.23));
    return Math.floor(i/6)%2?0x36dfed:0xff8540;
  });
}

function dust(scene){
  const coords=[];
  for(let i=0;i<2200;i++)coords.push(random(-21,21),random(0,10),random(-22,16));
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(coords,3));
  const points=new T.Points(geo,new T.ShaderMaterial({
    uniforms:{time:clock},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      uniform float time;
      varying float fade, bubble;
      void main(){
        vec3 p=position;
        bubble=step(.94,fract(p.x*72.));
        p.y=mod(p.y+time*(.075+bubble*.49),10.);
        p.x+=.32*sin(time*.7+p.z+p.y);
        vec4 view=modelViewMatrix*vec4(p,1.);
        fade=smoothstep(0.,3.,-view.z)*exp(-.077*abs(view.z));
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp((18.+bubble*60.)/max(1.,-view.z),1.,21.);
      }`,
    fragmentShader:`
      varying float fade,bubble;
      void main(){
        vec2 p=2.*gl_PointCoord-1.;
        float d=length(p);
        float alpha=mix(1.-smoothstep(.0,1.,d),smoothstep(.42,.88,d)*(1.-smoothstep(.88,1.,d))*(1.-p.y),bubble);
        gl_FragColor=vec4(.55,.9,1.,alpha*fade);
      }`
  }));
  scene.add(points);
}

export function reef(scene){
  const sand=new T.Mesh(new T.PlaneGeometry(72,72,288,288).rotateX(-Math.PI/2),surface('SAND'));
  sand.receiveShadow=true;
  scene.add(sand);
  const stone=surface('STONE');
  ruins(scene,stone);
  const rock=new T.IcosahedronGeometry(1,1);
  const pos=rock.attributes.position;
  for(let i=0;i<pos.count;i++){
    const v=new T.Vector3().fromBufferAttribute(pos,i);
    v.multiplyScalar(1+.1*Math.sin(v.x*7+v.z*3)*Math.cos(v.y*5)+.065*Math.sin(v.z*13+v.y*4));
    pos.setXYZ(i,v.x,v.y,v.z);
  }
  scatter(scene,rock,stone,530,(obj,i)=>{
    const z=random(-24,11);
    const x=random(-21,21);
    const bank=Math.abs(x)>(z>3?3.8:5.6);
    const size=bank?random(.23,1.45):random(.06,.29);
    obj.position.set(x,-.09,z);
    obj.rotation.set(random(-.4,.4),random(0,tau),random(-.4,.4));
    obj.scale.set(size*1.35,size*(Math.abs(x)>12?random(1,4):random(.5,1.25)),size);
    return i%3?0xb5c8de:0x7189a6;
  }).castShadow=true;
  vegetation(scene);
  dust(scene);
}
