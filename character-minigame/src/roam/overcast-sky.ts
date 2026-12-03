import * as THREE from '../helpers/three-setup';
import { STREET_ATMOSPHERE } from './street-atmosphere-settings';

/** World-space direction directly above the east end of the main street rooftops (+X, ~+15° elevation). */
export const EAST_LIGHTNING_DIR = new THREE.Vector3(0.955, 0.265, -0.045).normalize();

/**
 * Generate a compact 128x128 grayscale mask of a delicate jagged in-cloud lightning fissure.
 * Thinner hairline segments with organic kinks and soft tip tapers so ends vanish back into clouds.
 */
function buildLightningForkMask(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const accum = new Float32Array(size * size);

  const drawSegment = (
    x0: number, y0: number, x1: number, y1: number,
    width: number, strength: number, endFade0 = 1, endFade1 = 1,
  ) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-6) return;
    const pad = Math.ceil(width * 4.0);
    const minX = Math.max(0, Math.floor(Math.min(x0, x1) - pad));
    const maxX = Math.min(size - 1, Math.ceil(Math.max(x0, x1) + pad));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1) - pad));
    const maxY = Math.min(size - 1, Math.ceil(Math.max(y0, y1) + pad));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / lenSq));
        const px = x0 + t * dx;
        const py = y0 + t * dy;
        const dist = Math.hypot(x - px, y - py);
        const core = Math.exp(-(dist * dist) / (width * width));
        const halo = 0.28 * Math.exp(-(dist * dist) / ((width * 3.2) * (width * 3.2)));
        const taper = endFade0 + (endFade1 - endFade0) * t;
        const v = (core + halo) * strength * taper;
        const idx = y * size + x;
        if (v > accum[idx]) accum[idx] = v;
      }
    }
  };

  const drawPolyline = (pts: [number, number, number][], width: number, strength: number) => {
    for (let i = 0; i < pts.length - 1; i++) {
      drawSegment(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], width, strength, pts[i][2], pts[i + 1][2]);
    }
  };

  // Primary jagged intra-cloud crevice vein meandering across the cloud gap, vanishing at both ends
  drawPolyline([
    [18, 86, 0.0],
    [27, 81, 0.35],
    [35, 83, 0.72],
    [45, 74, 0.95],
    [52, 76, 1.0],
    [61, 66, 1.0],
    [69, 68, 0.92],
    [79, 58, 0.78],
    [87, 54, 0.45],
    [97, 46, 0.15],
    [106, 42, 0.0],
  ], 0.95, 1.0);

  // Fine upper-left twig peeling out from crevice and hiding back into cloud
  drawPolyline([
    [45, 74, 0.80],
    [42, 65, 0.58],
    [36, 61, 0.25],
    [31, 56, 0.0],
  ], 0.72, 0.74);

  // Fine lower-center fork dipping briefly out of a cloud seam
  drawPolyline([
    [61, 66, 0.85],
    [64, 57, 0.62],
    [60, 50, 0.32],
    [62, 43, 0.0],
  ], 0.78, 0.78);

  // Secondary hair-thin east spur fading into distant cloud belly
  drawPolyline([
    [79, 58, 0.72],
    [88, 63, 0.46],
    [96, 61, 0.18],
    [103, 64, 0.0],
  ], 0.65, 0.62);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x / (size - 1)) * 2 - 1;
      const ny = (y / (size - 1)) * 2 - 1;
      const r2 = nx * nx + ny * ny;
      const vig = Math.max(0, 1 - Math.max(0, (r2 - 0.45) / 0.50));
      const v = Math.max(0, Math.min(255, Math.round(accum[y * size + x] * vig * vig * 255)));
      const p = (y * size + x) * 4;
      data[p] = v;
      data[p + 1] = v;
      data[p + 2] = v;
      data[p + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Camera rotation only: walking cannot produce parallax or reach the sky. */
export class OvercastSky {
  private disposed=false;
  private texture?:THREE.Texture;
  private lightningMask:THREE.DataTexture;
  private loaded=false;
  private error='';
  private lightningIntensity=0;
  readonly material:THREE.ShaderMaterial;
  readonly mesh:THREE.Mesh;
  constructor(scene:THREE.Scene){
    this.lightningMask=buildLightningForkMask();
    this.material=new THREE.ShaderMaterial({
      side:THREE.BackSide, depthTest:false, depthWrite:false, fog:false,
      uniforms:{
        panorama:{value:null}, loaded:{value:0}, brightness:{value:1}, tint:{value:new THREE.Color()},
        rotation:{value:0}, horizon:{value:new THREE.Color()}, horizonBlend:{value:.12},
        lightningIntensity:{value:0},
        lightningDir:{value:EAST_LIGHTNING_DIR.clone()},
        lightningMask:{value:this.lightningMask},
      },
      vertexShader:`varying vec3 skyDirection;
        void main(){skyDirection=position;
          vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.0);
          gl_Position=p.xyww;}`,
      fragmentShader:`varying vec3 skyDirection;
        uniform sampler2D panorama,lightningMask;
        uniform float loaded,brightness,rotation,horizonBlend,lightningIntensity;
        uniform vec3 tint,horizon,lightningDir;
        void main(){
          vec3 d=normalize(skyDirection);
          vec2 uv=vec2(atan(d.z,d.x)/6.28318530718+.5+rotation/6.28318530718,asin(clamp(d.y,-1.,1.))/3.14159265359+.5);
          vec3 rawCloud=texture2D(panorama,uv).rgb;
          vec3 cloud=rawCloud*brightness*tint;
          float above=smoothstep(-.04,horizonBlend,d.y)*loaded;
          vec3 col=mix(horizon,cloud,above);
          if(lightningIntensity>.0005){
            vec3 lDir=normalize(lightningDir);
            vec3 refUp=abs(lDir.y)<.98?vec3(0.,1.,0.):vec3(0.,0.,1.);
            vec3 lRight=normalize(cross(refUp,lDir));
            vec3 lUp=cross(lDir,lRight);
            float forward=smoothstep(.15,.55,dot(d,lDir));
            vec2 local=vec2(dot(d,lRight),dot(d,lUp));
            // Wide horizontal cloud-deck sheet glow shaped by original overcast cloud density
            vec2 gCoord=local/vec2(.44,.19);
            vec2 cCoord=local/vec2(.18,.09);
            float glow=exp(-dot(gCoord,gCoord));
            float core=exp(-dot(cCoord,cCoord));
            // Calibrate backlighting to the dark night panorama's actual luminance range so thick cloud bellies stay sculpted
            float cloudLuma=dot(rawCloud,vec3(.299,.587,.114));
            float cloudDetail=smoothstep(.025,.19,cloudLuma);
            float backlitTrans=mix(.10,1.0,pow(cloudDetail,1.35));
            float skyVis=smoothstep(.01,.10,d.y);
            vec3 flashCol=vec3(.76,.87,1.0);
            vec3 cloudBounce=rawCloud*flashCol*5.2*(glow*.75+core*.85);
            vec3 cloudGlow=flashCol*(glow*.52+core*.92)*backlitTrans;
            col+=(cloudBounce+cloudGlow)*lightningIntensity*forward*skyVis;
            // Peak-only delicate jagged crevice fork veiled by darker cloud ridges
            float forkVis=smoothstep(.42,.95,lightningIntensity);
            vec2 mUv=local/vec2(.32,.19)+.5;
            if(forkVis>.001&&mUv.x>0.&&mUv.x<1.&&mUv.y>0.&&mUv.y<1.){
              float maskVal=texture2D(lightningMask,mUv).r;
              float veil=mix(.18,1.0,cloudDetail);
              col+=vec3(.90,.95,1.0)*maskVal*forkVis*forward*skyVis*veil*1.35;
            }
          }
          gl_FragColor=vec4(col,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh=new THREE.Mesh(new THREE.SphereGeometry(1,48,24),this.material);
    this.mesh.name='Infinite overcast night sky';
    this.mesh.frustumCulled=false;
    this.mesh.renderOrder=-1000;
    scene.add(this.mesh);
    this.update();
  }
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
  setLightning(intensity:number){
    this.lightningIntensity=Math.max(0,Math.min(1,intensity));
    this.material.uniforms.lightningIntensity.value=this.lightningIntensity;
  }
  update(){const s=STREET_ATMOSPHERE.sky,u=this.material.uniforms;u.brightness.value=s.brightness;u.tint.value.set(s.tint);u.rotation.value=s.rotation;u.horizon.value.set(s.horizon);u.horizonBlend.value=s.horizonBlend;u.lightningIntensity.value=this.lightningIntensity;}
  report(){return {loaded:this.loaded,error:this.error,url:STREET_ATMOSPHERE.sky.url,brightness:STREET_ATMOSPHERE.sky.brightness,translationInvariant:true,lightningIntensity:+this.lightningIntensity.toFixed(4),lightningDir:EAST_LIGHTNING_DIR.toArray().map(n=>+n.toFixed(4))};}
  dispose(){this.disposed=true;this.texture?.dispose();this.lightningMask.dispose();this.material.uniforms.panorama.value=null;this.material.uniforms.lightningMask.value=null;}
}
