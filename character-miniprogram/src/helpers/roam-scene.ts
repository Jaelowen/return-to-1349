import * as THREE from './three-setup';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoamController, ROAM_SETTINGS } from './roam-controller';
import { WalkCycle } from './walk-cycle';

/** Shared scene/animation path for the native Canvas and local regression preview. */
export class RoamScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(55,1,.06,200);
  readonly controller = new RoamController();
  private actor = new THREE.Group();
  private mixer?: THREE.AnimationMixer;
  private cycle?: WalkCycle;
  private character?: THREE.Object3D;
  private street?: THREE.Object3D;
  private bones=0;
  private hud=new THREE.Scene();
  private hudCamera=new THREE.OrthographicCamera(0,1,1,0,-1,1);
  private stickBase=new THREE.Group();
  private stickKnob=new THREE.Mesh(new THREE.CircleGeometry(20,32),new THREE.MeshBasicMaterial({color:0xe5d5b4,transparent:true,opacity:.65,depthTest:false,depthWrite:false}));
  private actorMaterials: {material:THREE.Material;opacity:number;transparent:boolean;depthWrite:boolean}[]=[];
  constructor() {
    this.scene.background=new THREE.Color(0x52626d);
    this.scene.fog=new THREE.FogExp2(0x52626d,.008);
    this.scene.add(new THREE.HemisphereLight(0xbdd9ed,0x68604e,2.4));
    const key=new THREE.DirectionalLight(0xd7e6ff,2.5);key.position.set(-10,25,10);this.scene.add(key);
    const fill=new THREE.DirectionalLight(0xffead2,.8);fill.position.set(4,7,20);this.scene.add(fill);
    for(const [x,z] of [[-21,-3.75],[-10.55,-3.75],[12,-3.75],[-5.2,3.94],[7.8,3.94]]) {
      const light=new THREE.PointLight(0xffb768,22,10,2);light.position.set(x,3.5,z);this.scene.add(light);
    }
    this.scene.add(this.actor);
    const disk=new THREE.Mesh(new THREE.CircleGeometry(52,48),new THREE.MeshBasicMaterial({color:0x12272b,transparent:true,opacity:.4,depthTest:false,depthWrite:false}));
    const rim=new THREE.Mesh(new THREE.RingGeometry(51,52,48),new THREE.MeshBasicMaterial({color:0xeadcba,transparent:true,opacity:.65,depthTest:false,depthWrite:false}));
    disk.renderOrder=1;rim.renderOrder=2;this.stickKnob.renderOrder=3;
    this.stickBase.add(disk,rim,this.stickKnob);this.hud.add(this.stickBase);this.sync();
  }
  addStreet(gltf: GLTF) { this.street=gltf.scene;this.scene.add(gltf.scene); }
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
    renderer.render(this.scene,this.camera);
    const clear=renderer.autoClear;renderer.autoClear=false;renderer.clearDepth();renderer.render(this.hud,this.hudCamera);renderer.autoClear=clear;renderer.info.autoReset=reset;
  }
  resize(width: number,height: number) { this.camera.aspect=width/height;this.camera.updateProjectionMatrix();this.controller.input.resize(width,height);
    this.hudCamera.right=width;this.hudCamera.top=height;this.hudCamera.updateProjectionMatrix();this.sync(); }
  tick(seconds: number) {
    const dt=Math.min(.1,Math.max(0,seconds));this.controller.step(dt);
    if(this.cycle) {
      if(this.controller.moving)this.cycle.start();else this.cycle.stop();
      this.cycle.update(dt*(this.controller.moving?Math.min(1,this.controller.actualSpeed/ROAM_SETTINGS.speed):1));
    }
    this.sync();
  }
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
  report() { return { ...this.controller.report(),cycle:this.cycle?.report(),bones:this.bones,streetLoaded:!!this.street,characterLoaded:!!this.character,collisionSource:this.controller.world.sourceHash }; }
  dispose() {
    this.controller.input.clear();this.mixer?.stopAllAction();if(this.character)this.mixer?.uncacheRoot(this.character);
    releaseObject(this.scene);releaseObject(this.hud);this.scene.clear();this.hud.clear();this.actorMaterials=[];this.cycle=undefined;this.mixer=undefined;this.character=undefined;this.street=undefined;
  }
}
export function releaseObject(root: THREE.Object3D) {
  const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>(),textures=new Set<THREE.Texture>(),skeletons=new Set<THREE.Skeleton>();
  root.traverse(o=>{
    const mesh=o as THREE.Mesh;if(!mesh.isMesh)return;
    geometries.add(mesh.geometry);for(const m of Array.isArray(mesh.material)?mesh.material:[mesh.material])materials.add(m);
    if((mesh as THREE.SkinnedMesh).isSkinnedMesh)skeletons.add((mesh as THREE.SkinnedMesh).skeleton);
  });
  for(const m of materials){for(const value of Object.values(m))if(value?.isTexture)textures.add(value);m.dispose();}
  for(const t of textures){t.dispose();(t.source.data as {close?:()=>void}|undefined)?.close?.();}
  for(const g of geometries)g.dispose();for(const s of skeletons)s.dispose();
}
