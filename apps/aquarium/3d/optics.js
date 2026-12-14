import * as T from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {BokehPass} from 'three/addons/postprocessing/BokehPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';
import {FXAAShader} from 'three/addons/shaders/FXAAShader.js';
import {clock,noise} from './materials.js';

// Integrate light to the first surface, jittering the step to soften banding.
const scattering=/* glsl */`
uniform mat4 viewToWorld, invProjection;
uniform float time;
${noise}
vec3 scatter(float depth){
  vec4 ray=invProjection*vec4(vUv*2.-1.,1.,1.);
  vec3 dir=mat3(viewToWorld)*normalize(ray.xyz);
  float limit=min(32.,-getViewZ(depth)*length(ray.xyz)/abs(ray.z));
  vec3 origin=viewToWorld[3].xyz;
  float jitter=.5+.18*(fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))-.5);
  float sum=0.;
  for(int i=0;i<24;i++){
    float d=limit*(float(i)+jitter)/24.;
    vec3 q=origin+dir*d;
    vec2 top=q.xz+vec2(-.52,-.24)*(10.-q.y);
    float key=exp(-.015*dot(top+vec2(4.,2.),top+vec2(4.,2.)));
    float cloud=perlin(top*.43+time*.058)+.39*perlin(top*1.13-time*.08);
    float shaft=smoothstep(.14,.34,cloud);
    sum+=key*(.012+shaft*shaft)*exp(-.059*d)*smoothstep(-1.,10.,q.y);
  }
  float mist=smoothstep(-.25,.35,fbm((origin+dir*limit*.72).xz*.25+time*.06));
  return vec3(.24,.83,1.)*sum*limit*.0113+vec3(.01,.046,.056)*mist*(1.-exp(-.05*limit));
}`;

// Share the resolved scene depth so displaced geometry stays in focus.
class WaterLens extends BokehPass {
  constructor(scene,camera){
    super(scene,camera,{focus:15,aperture:.00032,maxblur:.004});
    this.materialBokeh.defines.DEPTH_PACKING=0;
    // Low frequency volumetric light is integrated at one ninth of the pixel count.
    this.lightBuffer=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
    this.lightPass=new ShaderPass(new T.ShaderMaterial({
      uniforms:{time:clock,viewToWorld:{value:camera.matrixWorld},
        invProjection:{value:camera.projectionMatrixInverse},depthMap:{value:null},
        nearClip:{value:camera.near},farClip:{value:camera.far}},
      vertexShader:this.materialBokeh.vertexShader,
      fragmentShader:`
        #include <packing>
        varying vec2 vUv;
        uniform sampler2D depthMap;
        uniform float nearClip,farClip;
        float getViewZ(float depth){return perspectiveDepthToViewZ(depth,nearClip,farClip);}
        ${scattering}
        void main(){gl_FragColor=vec4(scatter(texture2D(depthMap,vUv).r),1.);}
      `
    }));
    this.uniforms.shafts={value:this.lightBuffer.texture};
    this.materialBokeh.fragmentShader='uniform sampler2D shafts;\n'+this.materialBokeh.fragmentShader
      .replace('vec4 col = vec4( 0.0 );',`
        vec4 col=vec4(0.);
        if(abs(dofblur.x)<.00165) col=texture2D(tColor,vUv)*41.;
        else {
      `)
      .replace('gl_FragColor = col / 41.0;', '} gl_FragColor=col/41.;')
      .replace('gl_FragColor.a = 1.0;',`
        vec2 tap=.62/vec2(textureSize(shafts,0));
        vec3 haze=texture2D(shafts,vUv+tap).rgb+texture2D(shafts,vUv-tap).rgb
                 +texture2D(shafts,vUv+vec2(tap.x,-tap.y)).rgb+texture2D(shafts,vUv-vec2(tap.x,-tap.y)).rgb;
        vec3 c=gl_FragColor.rgb+haze*.25;
        float vig=smoothstep(.22,.74,length(vUv-.5));
        gl_FragColor=vec4(c*vec3(1.04,1.02,.99)*(1.-.42*vig),1.);
      `);
  }
  setSize(width,height){
    this.uniforms.aspect.value=width/height;
    this.lightBuffer.setSize(Math.ceil(width/3),Math.ceil(height/3));
  }
  render(renderer,write,read){
    this.lightPass.uniforms.depthMap.value=read.depthTexture;
    this.lightPass.render(renderer,this.lightBuffer,read);
    this.uniforms.tColor.value=read.texture;
    this.uniforms.tDepth.value=read.depthTexture;
    renderer.setRenderTarget(write);
    this.fsQuad.render(renderer);
  }
}

export function optics(renderer,scene,camera){
  const gl=renderer.getContext();
  const hdr=!!gl.getExtension('EXT_color_buffer_float');
  const samples=gl.getInternalformatParameter(gl.RENDERBUFFER,hdr?gl.RGBA16F:gl.RGBA8,gl.SAMPLES);
  const target=new T.WebGLRenderTarget(1,1,{
    type:hdr?T.HalfFloatType:T.UnsignedByteType,
    samples:Math.min(4,samples[0]||0),
    depthTexture:new T.DepthTexture(1,1)
  });
  // Keep multisampling on the scene only. All later passes are screen-space.
  const composer=new EffectComposer(renderer,new T.WebGLRenderTarget(1,1,{
    type:target.texture.type,depthBuffer:false
  }));
  const scenePass=new RenderPass(scene,camera);
  const lens=new WaterLens(scene,camera);
  const fxaa=new ShaderPass(FXAAShader);
  if(hdr)composer.addPass(new UnrealBloomPass(new T.Vector2(1,1),.46,.52,.92));
  composer.addPass(new OutputPass());
  composer.addPass(fxaa);
  return {
    resize(w,h){
      renderer.setSize(w,h,false);
      target.setSize(w,h);
      lens.setSize(w,h);
      composer.setSize(w,h);
      fxaa.uniforms.resolution.value.set(1/w,1/h);
    },
    draw(distance){
      lens.uniforms.focus.value=distance;
      scenePass.render(renderer,null,target);
      lens.render(renderer,composer.readBuffer,target);
      renderer.setRenderTarget(null);
      composer.render();
    }
  };
}
