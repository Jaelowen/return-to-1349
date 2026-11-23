import * as THREE from '../../three-setup';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoamController, ROAM_SETTINGS } from './roam-controller';
import { WalkCycle } from './walk-cycle';
import { RainyNight } from './rainy-night';
import { FootstepPhase } from './footstep-phase';
import { GroundFog } from './ground-fog';
import { OvercastSky } from './overcast-sky';
import { CathedralController, type CathedralZoneState } from './cathedral-controller';

/** Shared scene/animation path for the native Canvas and local regression preview. */
export class RoamScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(55,1,.06,200);
  readonly controller = new RoamController();
  readonly cathedral = new CathedralController();
  private actor = new THREE.Group();
  private mixer?: THREE.AnimationMixer;
  private cycle?: WalkCycle;
  private character?: THREE.Object3D;
  private street?: THREE.Object3D;
  private cathedralRoot?: THREE.Object3D;
  private bones=0;
  private night: RainyNight;
  private fog=new GroundFog();
  private sky:OvercastSky;
  private footsteps = new FootstepPhase();
  onFootstep: (foot: string) => void = () => {};
  onStopped: () => void = () => {};
  onZoneChange: (state: CathedralZoneState) => void = () => {};
  onDoorOpenStart: () => void = () => {};
  onAudioFrame: (dt: number, position: THREE.Vector3, yaw: number, zone: CathedralZoneState) => void = () => {};
  private lastZoneKey = '';
  private walking = false;
  private hud=new THREE.Scene();
  private hudCamera=new THREE.OrthographicCamera(0,1,1,0,-1,1);
  private stickBase=new THREE.Group();
  private stickKnob=new THREE.Mesh(new THREE.CircleGeometry(20,32),new THREE.MeshBasicMaterial({color:0xe5d5b4,transparent:true,opacity:.65,depthTest:false,depthWrite:false}));
  private actorMaterials: {material:THREE.Material;opacity:number;transparent:boolean;depthWrite:boolean}[]=[];
  constructor() {
    this.night=new RainyNight(this.scene);
    this.sky=new OvercastSky(this.scene);
    this.scene.add(this.actor);
    const disk=new THREE.Mesh(new THREE.CircleGeometry(52,48),new THREE.MeshBasicMaterial({color:0x12272b,transparent:true,opacity:.4,depthTest:false,depthWrite:false}));
    const rim=new THREE.Mesh(new THREE.RingGeometry(51,52,48),new THREE.MeshBasicMaterial({color:0xeadcba,transparent:true,opacity:.65,depthTest:false,depthWrite:false}));
    disk.renderOrder=1;rim.renderOrder=2;this.stickKnob.renderOrder=3;
    this.stickBase.add(disk,rim,this.stickKnob);this.hud.add(this.stickBase);this.sync();
  }
  loadSky(){return this.sky.load();}
  addStreet(gltf: GLTF) { this.street=gltf.scene;this.night.tuneStreet(gltf.scene);this.fog.fitCity(gltf.scene);this.scene.add(gltf.scene); }
  addCathedral(gltf: GLTF) { this.cathedralRoot=gltf.scene;this.cathedral.attach(gltf,this.controller.world);this.cathedral.onDoorOpenStart=()=>this.onDoorOpenStart();this.scene.add(gltf.scene); }
  toggleCathedralDoors(){return this.cathedral.toggleDoors(this.controller.position);}
  addHud(object: THREE.Object3D) { this.hud.add(object); }
  addCharacter(gltf: GLTF) {
    this.character=gltf.scene;
    this.mixer=new THREE.AnimationMixer(gltf.scene);
    const actions: Record<string,THREE.AnimationAction>={};
    for(const clip of gltf.animations)actions[clip.name]=this.mixer.clipAction(clip).setLoop(THREE.LoopRepeat,Infinity);
    this.cycle=new WalkCycle(this.mixer,actions);this.cycle.stop(0);this.mixer.update(0);
    let skinMeshes=0;
    gltf.scene.traverse(o=>{
      const mesh=o as THREE.SkinnedMesh;
      if(mesh.isSkinnedMesh) {
        if(!mesh.geometry.getAttribute('skinIndex')||!mesh.geometry.getAttribute('skinWeight'))throw new Error('角色缺少蒙皮属性');
        mesh.frustumCulled=false;skinMeshes++;this.bones=Math.max(this.bones,mesh.skeleton.bones.length);
      }
    });
    if(!skinMeshes||!gltf.scene.getObjectByName('Umbrella_Open'))throw new Error('角色缺少骨骼蒙皮或雨伞');
    gltf.scene.updateMatrixWorld(true);
    // Keep authored X/Z origin and metre scale; only align evaluated shoe soles to the ground.
    const box=new THREE.Box3().setFromObject(gltf.scene,true);
    gltf.scene.position.y-=box.min.y;
    this.actor.add(gltf.scene);
    const materials=new Set<THREE.Material>();
    gltf.scene.traverse(o=>{const mesh=o as THREE.Mesh;if(mesh.isMesh)for(const m of Array.isArray(mesh.material)?mesh.material:[mesh.material])materials.add(m);});
    this.actorMaterials=[...materials].map(material=>({material,opacity:material.opacity,transparent:material.transparent,depthWrite:material.depthWrite}));
    this.sync();
  }
  render(renderer: THREE.WebGLRenderer) {
    const reset=renderer.info.autoReset;renderer.info.autoReset=false;renderer.info.reset();
    this.fog.render(renderer,this.scene,this.camera);
    const clear=renderer.autoClear;renderer.autoClear=false;renderer.clearDepth();renderer.render(this.hud,this.hudCamera);renderer.autoClear=clear;renderer.info.autoReset=reset;
  }
  resize(width: number,height: number) { this.camera.aspect=width/height;this.camera.updateProjectionMatrix();this.controller.input.resize(width,height);
    this.hudCamera.right=width;this.hudCamera.top=height;this.hudCamera.updateProjectionMatrix();this.sync(); }
  tick(seconds: number) {
    const dt=Math.min(.1,Math.max(0,seconds));this.controller.step(dt);
    if(this.cycle) {
      if(this.controller.moving)this.cycle.start();else this.cycle.stop();
      const before=this.cycle.gaitTime;
      this.cycle.update(dt*ROAM_SETTINGS.walkTimeScale*(this.controller.moving?Math.min(1,this.controller.actualSpeed/ROAM_SETTINGS.speed):1));
      this.footsteps.update(before,this.cycle.gaitTime,this.cycle.period,this.controller.actualSpeed*dt,this.controller.moving,this.onFootstep);
    }
    if (this.walking&&!this.controller.moving)this.onStopped();this.walking=this.controller.moving;
    const zone=this.cathedral.update(dt,this.controller.position);
    const zoneKey=`${zone.insideCathedral}|${zone.nearDoor}|${zone.doorOpen}`;
    if(zoneKey!==this.lastZoneKey){this.lastZoneKey=zoneKey;this.onZoneChange(zone);}
    this.onAudioFrame(dt,this.controller.position,this.controller.yaw,zone);
    this.night.update(dt,this.controller.position);
    this.fog.update(dt);this.sky.update();
    this.sync();
  }
  suspend(){this.controller.input.clear();this.footsteps.reset();this.walking=false;this.cycle?.stop(0);this.onStopped();}
  private sync() {
    const stick=this.controller.input.stick;this.stickBase.position.set(stick.x,this.hudCamera.top-stick.y,0);this.stickKnob.position.set(stick.dx,-stick.dy,0);
    const fade=THREE.MathUtils.clamp((this.controller.distance-.2)/.9,.12,1);
    for(const m of this.actorMaterials){
      const transparent=fade<1||m.transparent;
      if(m.material.transparent!==transparent){m.material.transparent=transparent;m.material.needsUpdate=true;}
      m.material.opacity=m.opacity*fade;m.material.depthWrite=fade<1?false:m.depthWrite;
    }
    this.actor.position.copy(this.controller.position);this.actor.rotation.y=this.controller.heading;
    this.camera.position.copy(this.controller.cameraPosition);this.camera.lookAt(this.controller.target);
  }
  report() { return { ...this.controller.report(),cycle:this.cycle?.report(),bones:this.bones,streetLoaded:!!this.street,cathedralLoaded:!!this.cathedralRoot,cathedral:this.cathedral.report(),characterLoaded:!!this.character,collisionSource:this.controller.world.sourceHash,
    atmosphere:{...this.night.report(),fogEnabled:true,groundFog:this.fog.report(),sky:this.sky.report()},footsteps:{contacts:this.footsteps.count,lastFoot:this.footsteps.lastFoot} }; }
  dispose() {
    this.controller.input.clear();this.mixer?.stopAllAction();if(this.character)this.mixer?.uncacheRoot(this.character);
    this.cathedral.dispose();this.fog.dispose();this.sky.dispose();
    releaseObject(this.scene);releaseObject(this.hud);this.scene.clear();this.hud.clear();this.actorMaterials=[];this.cycle=undefined;this.mixer=undefined;this.character=undefined;this.street=undefined;this.cathedralRoot=undefined;
  }
}
export function releaseObject(root: THREE.Object3D) {
  const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>(),textures=new Set<THREE.Texture>(),skeletons=new Set<THREE.Skeleton>();
  root.traverse(o=>{
    const mesh=o as THREE.Mesh;if(!mesh.isMesh&&!(o as THREE.Line).isLine&&!(o as THREE.Points).isPoints)return;
    geometries.add(mesh.geometry);for(const m of Array.isArray(mesh.material)?mesh.material:[mesh.material])materials.add(m);
    if((mesh as THREE.InstancedMesh).isInstancedMesh)(mesh as THREE.InstancedMesh).dispose();
    if((mesh as THREE.SkinnedMesh).isSkinnedMesh)skeletons.add((mesh as THREE.SkinnedMesh).skeleton);
  });
  for(const m of materials){for(const value of Object.values(m))if(value?.isTexture)textures.add(value);m.dispose();}
  for(const t of textures){t.dispose();(t.source.data as {close?:()=>void}|undefined)?.close?.();}
  for(const g of geometries)g.dispose();for(const s of skeletons)s.dispose();
}
