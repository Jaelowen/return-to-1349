import * as THREE from '../../three-setup';
import { STREET_ATMOSPHERE } from './street-atmosphere-settings';

// onBeforeCompile / world-height falloff adapted from the-red-reddington's
// HeightFog (MIT): https://codepen.io/the-red-reddington/pen/wBGQQwO
// See art-source/Backlund/sky/FOG-LICENSE.txt. Noise and coverage are project code.
const declarations=`
varying vec3 vStreetFogWorld;
uniform vec3 sfColor,sfHorizon;
uniform vec2 sfWind,sfCenter,sfHalfSize;
uniform float sfTime,sfGround,sfHeight,sfExponent,sfDensity,sfMax,sfStart,sfNearFade;
uniform float sfNoiseScale,sfNoiseStrength,sfSpeed,sfEdge,sfHazeDensity,sfHazeHeight,sfHazeMax;
float sfHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float sfNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(sfHash(i),sfHash(i+vec2(1,0)),f.x),mix(sfHash(i+vec2(0,1)),sfHash(i+vec2(1)),f.x),f.y);}
`;
const fragment=`
float sfDistance=distance(cameraPosition,vStreetFogWorld);
float sfNear=smoothstep(sfStart,sfStart+sfNearFade,sfDistance);
vec2 sfInside=sfHalfSize-abs(vStreetFogWorld.xz-sfCenter);
float sfCoverage=smoothstep(0.,sfEdge,min(sfInside.x,sfInside.y));
float sfY=max(0.,vStreetFogWorld.y-sfGround);
float sfLow=pow(1.-smoothstep(0.,sfHeight,sfY),sfExponent);
vec2 sfP=(vStreetFogWorld.xz-sfWind*sfSpeed*sfTime)*sfNoiseScale;
// A slower, cross-wind layer reshapes the pockets as the main bank passes.
vec2 sfCross=vec2(-sfWind.y,sfWind.x);
vec2 sfDetail=(vStreetFogWorld.xz-(sfWind*.65+sfCross*.2)*sfSpeed*sfTime)*sfNoiseScale*2.03+17.;
float sfN=.72*sfNoise(sfP)+.28*sfNoise(sfDetail);
float sfPocket=smoothstep(.25,.75,sfN);
float sfMod=mix(1.,mix(.12,2.4,sfPocket),sfNoiseStrength);
// Keep distant thin gaps: a fixed clamp would flatten every distant bank again.
float sfOpacity=sfMax*mix(1.-.86*sfNoiseStrength,1.,sfPocket);
float sfAmount=sfOpacity*(1.-exp(-sfDensity*max(0.,sfDistance-sfStart)*sfLow*sfMod))*sfNear*sfCoverage;
float sfHaze=min(sfHazeMax,1.-exp(-sfHazeDensity*max(0.,sfDistance-sfStart)*exp(-sfY/sfHazeHeight)))*sfNear*sfCoverage;
gl_FragColor.rgb=mix(gl_FragColor.rgb,sfHorizon,sfHaze);
gl_FragColor.rgb=mix(gl_FragColor.rgb,sfColor,sfAmount);
`;

export class GroundFog {
  private materials=new Map<THREE.Material,{compile:THREE.Material['onBeforeCompile'];key:THREE.Material['customProgramCacheKey']}>();
  private compiled=new Set<THREE.Material>();
  private elapsed=0;
  private cityBounds?:{min:number[];max:number[]};
  private center=new THREE.Vector2();
  private halfSize=new THREE.Vector2(1,1);
  readonly uniforms:Record<string,THREE.IUniform>={};
  constructor(){
    for(const key of ['Color','Horizon','Wind','Center','HalfSize','Time','Ground','Height','Exponent','Density','Max','Start','NearFade','NoiseScale','NoiseStrength','Speed','Edge','HazeDensity','HazeHeight','HazeMax'])this.uniforms['sf'+key]={value:0};
    this.uniforms.sfColor.value=new THREE.Color();this.uniforms.sfHorizon.value=new THREE.Color();
    for(const key of ['Wind','Center','HalfSize'])this.uniforms['sf'+key].value=new THREE.Vector2();this.update(0);
  }
  fitCity(root:THREE.Object3D){
    root.updateWorldMatrix(true,true);
    const bounds=new THREE.Box3().setFromObject(root);
    if(bounds.isEmpty())throw new Error('Cannot fit fog coverage to an empty city');
    const f=STREET_ATMOSPHERE.fog,margin=f.coveragePadding+f.edgeFade;
    this.cityBounds={min:bounds.min.toArray(),max:bounds.max.toArray()};
    this.center.set((bounds.min.x+bounds.max.x)/2,(bounds.min.z+bounds.max.z)/2);
    this.halfSize.set((bounds.max.x-bounds.min.x)/2+margin,(bounds.max.z-bounds.min.z)/2+margin);
    this.update(0);
  }
  patch(root:THREE.Object3D){root.traverse(object=>{
    const mesh=object as THREE.Mesh;if(!mesh.isMesh)return;
    for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
      if(this.materials.has(material)||(material as THREE.ShaderMaterial).isShaderMaterial)continue;
      const compile=material.onBeforeCompile,key=material.customProgramCacheKey;
      // Capture the original key now: Material's default key reads onBeforeCompile.
      const originalKey=key.call(material);this.materials.set(material,{compile,key});
      material.onBeforeCompile=(shader,renderer)=>{
        compile.call(material,shader,renderer);
        if(!shader.vertexShader.includes('#include <project_vertex>')||!shader.fragmentShader.includes('#include <opaque_fragment>'))throw new Error('Unsupported r172 fog shader: '+material.name);
        Object.assign(shader.uniforms,this.uniforms);
        shader.vertexShader='varying vec3 vStreetFogWorld;\n'+shader.vertexShader;
        shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
          vec4 sfWorld=vec4(transformed,1.);
          #ifdef USE_BATCHING
            sfWorld=batchingMatrix*sfWorld;
          #endif
          #ifdef USE_INSTANCING
            sfWorld=instanceMatrix*sfWorld;
          #endif
          vStreetFogWorld=(modelMatrix*sfWorld).xyz;`);
        // r172 fog_fragment is AFTER sRGB conversion. Blend here in linear light.
        shader.fragmentShader=declarations+shader.fragmentShader.replace('#include <opaque_fragment>','#include <opaque_fragment>\n'+fragment);
        this.compiled.add(material);
      };
      material.customProgramCacheKey=()=>originalKey+'|backlund-ground-fog-r172-v2';material.needsUpdate=true;
    }
  });}
  update(dt:number){
    this.elapsed+=dt;const f=STREET_ATMOSPHERE.fog,u=this.uniforms;
    const values={Time:this.elapsed,Ground:f.ground,Height:f.height,Exponent:f.heightExponent,Density:f.density,Max:f.maxOpacity,Start:f.start,NearFade:f.nearFade,NoiseScale:f.noiseScale,NoiseStrength:f.noiseStrength,Speed:f.speed,Edge:f.edgeFade,HazeDensity:f.hazeDensity,HazeHeight:f.hazeHeight,HazeMax:f.hazeMax};
    for(const [key,value] of Object.entries(values))u['sf'+key].value=value;
    u.sfColor.value.set(f.color);u.sfHorizon.value.set(f.horizonColor);u.sfWind.value.set(...f.wind as [number,number]).normalize();
    // Refit the margin when tuning without needing to reload/reparse the GLB.
    if(this.cityBounds){const b=this.cityBounds,margin=f.coveragePadding+f.edgeFade;
      this.halfSize.set((b.max[0]-b.min[0])/2+margin,(b.max[2]-b.min[2])/2+margin);}
    u.sfCenter.value.copy(this.center);u.sfHalfSize.value.copy(this.halfSize);
  }
  report(){return {enabled:true,materials:this.materials.size,compiled:this.compiled.size,time:this.elapsed,height:STREET_ATMOSPHERE.fog.height,worldAnchored:true,
    cityBounds:this.cityBounds,coverage:{center:this.center.toArray(),halfSize:this.halfSize.toArray(),edgeFade:STREET_ATMOSPHERE.fog.edgeFade},
    driftSpeed:STREET_ATMOSPHERE.fog.speed,noiseScale:STREET_ATMOSPHERE.fog.noiseScale,noiseStrength:STREET_ATMOSPHERE.fog.noiseStrength};}
  dispose(){for(const [m,old] of this.materials){m.onBeforeCompile=old.compile;m.customProgramCacheKey=old.key;}this.materials.clear();this.compiled.clear();}
}
