import * as THREE from '../../three-setup';
import { NIGHT } from './rainy-night-settings';
import { ResidentialLighting } from './residential-lighting';

/** Batched rain and window panes; rain buffers are retained throughout the scene. */
export class RainyNight {
  readonly root = new THREE.Group();
  private drops = new Float32Array(NIGHT.rain.count * 3);
  private dropAttribute = new THREE.InstancedBufferAttribute(this.drops, 3).setUsage(THREE.DynamicDrawUsage);
  private center = new THREE.Vector3(-2.9, .16, 14);
  private elapsed = 0;
  private recycled = 0;
  private randomState = 1349;
  private rainMaterial: THREE.ShaderMaterial;
  private residential: ResidentialLighting;
  constructor(scene: THREE.Scene) {
    scene.background = new THREE.Color(NIGHT.sky);
    scene.add(new THREE.HemisphereLight(NIGHT.ambient.sky, NIGHT.ambient.ground, NIGHT.ambient.intensity));
    const moon = new THREE.DirectionalLight(0xafc5e0, NIGHT.ambient.moon);
    moon.position.set(-10, 25, 10); this.root.add(moon);
    for (const lamp of NIGHT.lamps) {
      const light = new THREE.PointLight(0xffbb78, lamp.power, lamp.range, 2);
      light.name = lamp.name; light.position.set(lamp.x, lamp.y, lamp.z); this.root.add(light);
    }
    this.residential=new ResidentialLighting(this.root);this.residential.update(1,this.center);
    const r = NIGHT.rain, base = new THREE.PlaneGeometry(1, 1), geometry = new THREE.InstancedBufferGeometry();
    geometry.index = base.index; geometry.attributes.position = base.attributes.position;
    geometry.attributes.uv = base.attributes.uv; geometry.setAttribute('drop', this.dropAttribute);
    const seeds = new Float32Array(r.count);
    for (let i = 0; i < r.count; i++) { seeds[i] = this.random(); this.recycle(i, true); }
    geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 1));
    this.rainMaterial = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: {
        player: { value: this.center }, direction: { value: new THREE.Vector3(r.slantX, -1, r.slantZ).normalize() },
        lamps: { value: NIGHT.lamps.map(l => new THREE.Vector3(l.x, l.y, l.z)) },
        radius: { value: r.radius }, edge: { value: r.edgeFade }, nearFade: { value: r.nearFade },
        streakLength: { value: r.length }, streakWidth: { value: r.width }, opacity: { value: r.opacity },
        lampBrightness: { value: r.lampBrightness },
      },
      vertexShader: `attribute vec3 drop; attribute float seed;
        uniform vec3 direction; uniform float streakLength,streakWidth;
        varying vec2 vUv; varying vec3 vWorld;
        void main(){
          vec3 eye=normalize(cameraPosition-drop);
          vec3 side=normalize(cross(direction,eye));
          vWorld=drop+direction*position.y*streakLength*(.7+seed*.6)+side*position.x*streakWidth;
          vUv=uv;gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
        }`,
      fragmentShader: `uniform vec3 player,lamps[${NIGHT.lamps.length}];
        uniform float radius,edge,nearFade,opacity,lampBrightness;
        varying vec2 vUv;varying vec3 vWorld;
        void main(){
          float rim=1.-smoothstep(radius-edge,radius,length(vWorld.xz-player.xz));
          float nearMask=smoothstep(nearFade,nearFade+1.2,distance(cameraPosition,vWorld));
          // A small dry volume under the umbrella also keeps the silhouette readable.
          float dry=smoothstep(.8,1.18,length(vWorld.xz-player.xz));
          dry=mix(dry,1.,smoothstep(player.y+2.1,player.y+2.55,vWorld.y));
          // Suppress rain streaks inside the enclosed Saint Samuel Cathedral interior.
          float inCathZ=(1.-smoothstep(-47.4,-46.8,vWorld.z))*smoothstep(-78.8,-77.8,vWorld.z);
          float inCathX=1.-smoothstep(9.8,10.5,abs(vWorld.x));
          dry*=1.-inCathZ*inCathX;
          float light=0.;for(int i=0;i<${NIGHT.lamps.length};i++){
            float d=distance(lamps[i],vWorld);light+=pow(1.-smoothstep(0.,5.3,d),2.);
          }
          float plazaMoon=smoothstep(-47.4,-46.0,vWorld.z)*(1.-smoothstep(-44.0,-36.0,vWorld.z))*(1.-smoothstep(10.0,13.5,abs(vWorld.x)));
          float shape=pow(max(0.,1.-abs(vUv.x*2.-1.)),1.3)*sin(vUv.y*3.14159);
          float a=shape*rim*nearMask*dry*(opacity+min(light,1.)*lampBrightness+plazaMoon*.10);
          vec3 baseCol=mix(vec3(.60,.69,.78),vec3(.78,.86,.98),plazaMoon*.75);
          gl_FragColor=vec4(mix(baseCol,vec3(1.,.78,.49),min(light,1.)),a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const rain = new THREE.Mesh(geometry, this.rainMaterial); rain.name = 'World-space light rain';
    rain.frustumCulled = false; rain.renderOrder = 3; this.root.add(rain);

    scene.add(this.root);
  }
  private random() { this.randomState = (Math.imul(this.randomState,1664525)+1013904223)>>>0; return this.randomState/4294967296; }
  private recycle(i: number, initial = false) {
    const r=NIGHT.rain, angle=this.random()*Math.PI*2, radius=Math.sqrt(this.random())*r.radius;
    this.drops[i*3]=this.center.x+Math.cos(angle)*radius;
    this.drops[i*3+1]=this.center.y+(initial?this.random()*r.height:r.height);
    this.drops[i*3+2]=this.center.z+Math.sin(angle)*radius;this.recycled++;
  }
  update(dt: number, player: THREE.Vector3) {
    this.elapsed+=dt; this.center.copy(player); const r=NIGHT.rain;
    for(let i=0;i<r.count;i++) {
      const j=i*3;this.drops[j]+=r.slantX*r.speed*dt;this.drops[j+1]-=r.speed*dt;this.drops[j+2]+=r.slantZ*r.speed*dt;
      const dx=this.drops[j]-player.x,dz=this.drops[j+2]-player.z;
      if(this.drops[j+1]<player.y-.3||dx*dx+dz*dz>(r.radius+1)*(r.radius+1))this.recycle(i);
    }
    this.dropAttribute.needsUpdate=true;
    this.residential.update(dt,player);
  }
  tuneStreet(street: THREE.Object3D) {
    // The GLB intentionally merges buildings; authored material names survive export.
    const seen=new Set<THREE.Material>();
    street.traverse(o=>{const mesh=o as THREE.Mesh;if(!mesh.isMesh)return;
      for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]) {
        if(seen.has(material))continue;seen.add(material);const m=material as THREE.MeshStandardMaterial;
        if(m.name==='Warm occupied windows'){m.color.set(0x775137);m.emissive.set(0xb5753c);m.emissiveIntensity=NIGHT.windows.occupiedIntensity;}
        if(m.name==='Gas lantern amber glass'){m.emissive.set(0xe7a55a);m.emissiveIntensity=.8;}
        if(m.name==='Gas mantle | warm emission'){m.emissive.set(0xffc780);m.emissiveIntensity=3;}
        if(m.name.startsWith('Rain wet stone')){m.roughness=.27;m.metalness=.15;}
        if(m.name==='Readable ivory lettering')m.emissiveIntensity=.55;
        // Distant stained glass needs its colour silhouette at night, not a full
        // scene transmission prepass (which would render the entire scene a second time).
        if(m.name==='Geometric stained glass'||m.name==='Geometric rose window glass'){
          (m as THREE.MeshPhysicalMaterial).transmission=0;m.roughness=.45;m.metalness=.1;m.needsUpdate=true;
        }
      }
    });
  }
  report() { return { rainCount:NIGHT.rain.count,recycled:this.recycled,time:this.elapsed,localLights:NIGHT.lamps.length+NIGHT.windows.maxLights,
    streetLights:NIGHT.lamps.length,residential:this.residential.report(),
    fogEnabled:false,rainBufferBytes:this.drops.byteLength }; }
}
