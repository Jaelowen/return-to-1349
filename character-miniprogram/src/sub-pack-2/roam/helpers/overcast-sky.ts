import * as THREE from '../../three-setup';
import { STREET_ATMOSPHERE } from './street-atmosphere-settings';

/** Camera rotation only: walking cannot produce parallax or reach the sky. */
export class OvercastSky {
  private disposed=false;
  private texture?:THREE.Texture;
  private loaded=false;
  private error='';
  readonly material=new THREE.ShaderMaterial({
    side:THREE.BackSide, depthTest:false, depthWrite:false, fog:false,
    uniforms:{panorama:{value:null},loaded:{value:0},brightness:{value:1},tint:{value:new THREE.Color()},
      rotation:{value:0},horizon:{value:new THREE.Color()},horizonBlend:{value:.12}},
    vertexShader:`varying vec3 skyDirection;
      void main(){skyDirection=position;
        vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.0);
        gl_Position=p.xyww;}`,
    fragmentShader:`varying vec3 skyDirection;
      uniform sampler2D panorama;uniform float loaded,brightness,rotation,horizonBlend;
      uniform vec3 tint,horizon;
      void main(){vec3 d=normalize(skyDirection);
        vec2 uv=vec2(atan(d.z,d.x)/6.28318530718+.5+rotation/6.28318530718,asin(clamp(d.y,-1.,1.))/3.14159265359+.5);
        vec3 cloud=texture2D(panorama,uv).rgb*brightness*tint;
        float above=smoothstep(-.04,horizonBlend,d.y)*loaded;
        gl_FragColor=vec4(mix(horizon,cloud,above),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  readonly mesh=new THREE.Mesh(new THREE.SphereGeometry(1,48,24),this.material);
  constructor(scene:THREE.Scene){this.mesh.name='Infinite overcast night sky';this.mesh.frustumCulled=false;this.mesh.renderOrder=-1000;scene.add(this.mesh);this.update();}
  async load(){
    try{
      const texture=await new THREE.TextureLoader().loadAsync(STREET_ATMOSPHERE.sky.url);
      if(this.disposed){texture.dispose();return;}
      texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=THREE.RepeatWrapping;
      texture.wrapT=THREE.ClampToEdgeWrapping;texture.needsUpdate=true;
      this.texture=texture;this.material.uniforms.panorama.value=texture;
      this.material.uniforms.loaded.value=1;this.loaded=true;
    }catch(error){this.error=String(error);console.warn('[Backlund sky]',this.error);}
  }
  update(){const s=STREET_ATMOSPHERE.sky,u=this.material.uniforms;u.brightness.value=s.brightness;u.tint.value.set(s.tint);u.rotation.value=s.rotation;u.horizon.value.set(s.horizon);u.horizonBlend.value=s.horizonBlend;}
  report(){return {loaded:this.loaded,error:this.error,url:STREET_ATMOSPHERE.sky.url,brightness:STREET_ATMOSPHERE.sky.brightness,translationInvariant:true};}
  dispose(){this.disposed=true;this.texture?.dispose();this.material.uniforms.panorama.value=null;}
}
