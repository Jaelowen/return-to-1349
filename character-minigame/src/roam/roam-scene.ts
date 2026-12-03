import * as THREE from '../helpers/three-setup';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoamController, ROAM_SETTINGS } from './roam-controller';
import { WalkCycle } from './walk-cycle';
import { RainyNight } from './rainy-night';
import { FootstepPhase } from './footstep-phase';
import { GroundFog } from './ground-fog';
import { OvercastSky } from './overcast-sky';
import { CathedralController, type CathedralZoneState } from './cathedral-controller';
import { StormCutscene, STORM_TIMELINE, type StormAudioCue } from './storm-cutscene';
import { CathedralCutscene, type CathedralAudioCue } from './cathedral-cutscene';
import { NIGHT } from './rainy-night-settings';
import type { SavedPose } from '../game/save-store';

/** Shared scene/animation path for the native Canvas and local regression preview. */
export class RoamScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(55,1,.06,200);
  readonly controller = new RoamController();
  readonly cathedral = new CathedralController();
  readonly storm = new StormCutscene();
  readonly cathedralCutscene = new CathedralCutscene();
  private actor = new THREE.Group();
  private mixer?: THREE.AnimationMixer;
  private cycle?: WalkCycle;
  private character?: THREE.Object3D;
  private street?: THREE.Object3D;
  private cathedralRoot?: THREE.Object3D;
  private bones=0;
  private characterMeshes=0;
  private characterSkinnedMeshes=0;
  private night: RainyNight;
  private fog=new GroundFog();
  private sky:OvercastSky;
  private footsteps = new FootstepPhase();
  private cameraOverridePos: THREE.Vector3 | null = null;
  private cameraOverrideTarget: THREE.Vector3 | null = null;
  private lastRainVolKey = '';
  private lastHallLoopOverride: number | null = null;
  onFootstep: (foot: string) => void = () => {};
  onStopped: () => void = () => {};
  onZoneChange: (state: CathedralZoneState) => void = () => {};
  onDoorOpenStart: (cutsceneMode: boolean) => void = () => {};
  onLockedDoorBump: () => void = () => {};
  onAudioFrame: (dt: number, position: THREE.Vector3, yaw: number, zone: CathedralZoneState) => void = () => {};
  onStormAudioCue: (cue: StormAudioCue) => void = () => {};
  onCathedralAudioCue: (cue: CathedralAudioCue) => void = () => {};
  onHallLoopOverride: (gain: number | null) => void = () => {};
  onRainVolumes: (street: number, umbrella: number) => void = () => {};
  onCutsceneStateChange: (active: boolean) => void = () => {};
  onStormCompleted: () => void = () => {};
  onCathedralCompleted: () => void = () => {};
  get cutsceneActive(): boolean { return this.storm.active || this.cathedralCutscene.active; }
  private lastZoneKey = '';
  private walking = false;
  private hud=new THREE.Scene();
  private hudCamera=new THREE.OrthographicCamera(0,1,1,0,-1,1);
  private stickBase=new THREE.Group();
  private stickKnob=new THREE.Mesh(new THREE.CircleGeometry(20,32),new THREE.MeshBasicMaterial({color:0xe5d5b4,transparent:true,opacity:.65,depthTest:false,depthWrite:false}));
  private actorMaterials: {material:THREE.Material;opacity:number;transparent:boolean;depthWrite:boolean;alphaTest:number}[]=[];
  private actorFaded = false;
  private lastActorFade = -1;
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
  addCathedral(gltf: GLTF) { this.cathedralRoot=gltf.scene;this.cathedral.attach(gltf,this.controller.world);this.cathedral.onDoorOpenStart=()=>this.onDoorOpenStart(this.cathedralCutscene.active);this.scene.add(gltf.scene); }
  toggleCathedralDoors(){return this.cathedral.toggleDoors(this.controller.position);}
  addHud(object: THREE.Object3D) { this.hud.add(object); }
  /** Lock player pose/controls and launch the one-time 5th-clue storm cutscene. */
  triggerStormCutscene(clueId: string): boolean {
    const started = this.storm.start(clueId, {
      position: this.controller.position.toArray() as [number, number, number],
      heading: this.controller.heading,
      yaw: this.controller.yaw,
      pitch: this.controller.pitch,
    });
    if (!started) return false;
    this.controller.input.clear();
    this.controller.moving = false;
    this.controller.actualSpeed = 0;
    this.footsteps.reset();
    if (this.walking) { this.walking = false; this.onStopped(); }
    this.cycle?.stop();
    this.onCutsceneStateChange(true);
    return true;
  }
  /** Lock player pose/controls and launch the one-time 7th-clue cathedral opening & 7-star cutscene. */
  triggerCathedralCutscene(clueId: string): boolean {
    const started = this.cathedralCutscene.start(clueId, {
      position: this.controller.position.toArray() as [number, number, number],
      heading: this.controller.heading,
      yaw: this.controller.yaw,
      pitch: this.controller.pitch,
    });
    if (!started) return false;
    this.controller.input.clear();
    this.controller.moving = false;
    this.controller.actualSpeed = 0;
    this.footsteps.reset();
    if (this.walking) { this.walking = false; this.onStopped(); }
    this.cycle?.stop();
    this.onCutsceneStateChange(true);
    return true;
  }
  addCharacter(gltf: GLTF) {
    this.character=gltf.scene;
    this.mixer=new THREE.AnimationMixer(gltf.scene);
    const actions: Record<string,THREE.AnimationAction>={};
    for(const clip of gltf.animations)actions[clip.name]=this.mixer.clipAction(clip).setLoop(THREE.LoopRepeat,Infinity);
    this.cycle=new WalkCycle(this.mixer,actions);this.cycle.stop(0);this.mixer.update(0);
    let totalMeshes=0,skinMeshes=0;
    const materials=new Set<THREE.Material>();
    gltf.scene.traverse(o=>{
      const mesh=o as THREE.Mesh;
      if(mesh.isMesh) {
        totalMeshes++;
        const mats=Array.isArray(mesh.material)?mesh.material:[mesh.material];
        for(const m of mats) {
          materials.add(m);
          if(m.name==='Audrey_Golden_Hair_Cards') {
            // Blender 4.5 glTF export writes BLEND despite authored CLIP/0.25; restore alpha-masked depth writing to avoid hair sorting flicker and depth-fog bleed.
            m.transparent=false;
            m.alphaTest=0.25;
            m.depthWrite=true;
            // Restrain full-white KHR_materials_sheen so golden hair retains rich strand depth under close gas lamps without washing out.
            if((m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
              const pm=m as THREE.MeshPhysicalMaterial;
              pm.sheen=0.35;pm.sheenColor.setRGB(1.0,0.86,0.58);pm.sheenRoughness=0.62;pm.roughness=Math.max(pm.roughness,0.44);
            }
            m.needsUpdate=true;
          } else if(m.name==='Audrey_Golden_Hair_Braid') {
            if((m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
              const pm=m as THREE.MeshPhysicalMaterial;
              pm.sheen=0.35;pm.sheenColor.setRGB(1.0,0.86,0.58);pm.sheenRoughness=0.62;pm.roughness=Math.max(pm.roughness,0.44);
            }
          } else if(m.name==='Audrey_Hair_Scalp_Mat') {
            if((m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
              const pm=m as THREE.MeshPhysicalMaterial;
              pm.specularIntensity=0.42;pm.roughness=Math.max(pm.roughness,0.52);
            }
          } else if(m.name==='Audrey_Face_Skin') {
            if((m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
              const pm=m as THREE.MeshPhysicalMaterial;
              pm.specularIntensity=0.52;
            }
          } else if(m.name==='Audrey_Eyebrows'||m.name==='Audrey_Eyelashes'||m.name==='Audrey_Eye_Wet') {
            m.transparent=true;
            m.depthWrite=false;
            m.forceSinglePass=true;
            mesh.renderOrder=Math.max(mesh.renderOrder,1);
          } else if(m.name==='V2 ivory scalloped lace edges') {
            m.depthWrite=false;
            m.forceSinglePass=true;
          }
        }
      }
      const skinned=o as THREE.SkinnedMesh;
      if(skinned.isSkinnedMesh) {
        if(!skinned.geometry.getAttribute('skinIndex')||!skinned.geometry.getAttribute('skinWeight'))throw new Error('角色缺少蒙皮属性');
        skinned.frustumCulled=false;skinMeshes++;this.bones=Math.max(this.bones,skinned.skeleton.bones.length);
      }
    });
    if(!skinMeshes||!gltf.scene.getObjectByName('Umbrella_Open'))throw new Error('角色缺少骨骼蒙皮或雨伞');
    this.characterMeshes=totalMeshes;
    this.characterSkinnedMeshes=skinMeshes;
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse(o=>{if((o as THREE.SkinnedMesh).isSkinnedMesh)(o as THREE.SkinnedMesh).skeleton.update();});
    // Keep authored X/Z origin and metre scale; only align evaluated shoe soles to the ground.
    const box=new THREE.Box3().setFromObject(gltf.scene,true);
    if(Number.isFinite(box.min.y))gltf.scene.position.y-=box.min.y;
    this.actor.add(gltf.scene);
    this.actorMaterials=[...materials].map(material=>({
      material,
      opacity:material.opacity,
      transparent:material.transparent,
      depthWrite:material.depthWrite,
      alphaTest:material.alphaTest,
    }));
    this.actorFaded=false;
    this.lastActorFade=-1;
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
    const dt=Math.min(.1,Math.max(0,seconds));
    const wasCutsceneActive = this.cutsceneActive;
    if (!wasCutsceneActive) {
      this.controller.step(dt);
      if(this.cycle) {
        if(this.controller.moving)this.cycle.start();else this.cycle.stop();
        const before=this.cycle.gaitTime;
        this.cycle.update(dt*ROAM_SETTINGS.walkTimeScale*(this.controller.moving?Math.min(1,this.controller.actualSpeed/ROAM_SETTINGS.speed):1));
        this.footsteps.update(before,this.cycle.gaitTime,this.cycle.period,this.controller.actualSpeed*dt,this.controller.moving,this.onFootstep);
      }
      if (this.walking&&!this.controller.moving)this.onStopped();this.walking=this.controller.moving;
    } else {
      this.controller.input.clear();
      this.controller.moving=false;
      this.controller.actualSpeed=0;
      if (this.walking){this.walking=false;this.onStopped();}
      if (this.cycle){this.cycle.stop();this.cycle.update(dt*ROAM_SETTINGS.walkTimeScale);}
    }

    const pos = this.controller.position;
    const insideNow = Math.abs(pos.x) <= 10.6 && pos.z <= -47.0 && pos.z >= -78.8;
    const cathFrame = this.cathedralCutscene.step(dt, insideNow);
    if (cathFrame.openDoorsNeeded) {
      const opened = this.cathedral.openDoors();
      if (!opened) this.onDoorOpenStart(true);
    }
    if (cathFrame.starStates) {
      for (let i = 0; i < cathFrame.starStates.length; i++) {
        this.cathedral.setStarLightNormalized(i, cathFrame.starStates[i].normalized, cathFrame.starStates[i].emissive);
      }
    }
    this.cathedral.setCutsceneOverride(cathFrame.interiorFactorOverride, cathFrame.starBounceScale);
    if (cathFrame.justFinished) {
      const saved = this.cathedralCutscene.pose;
      if (saved) this.controller.restorePose(saved);
      this.cathedral.setCutsceneOverride(null, null);
      this.cathedral.setDoorMode('always-open');
      this.cathedral.setAllStarLightsNormalized(1.0);
      this.onCutsceneStateChange(this.storm.active);
      this.onCathedralCompleted();
    }

    // Doors and audio spatial triggers always follow the character's true world position, never the cutscene camera.
    const zone=this.cathedral.update(dt,this.controller.position,this.cutsceneActive);
    const zoneKey=`${zone.insideCathedral}|${zone.nearDoor}|${zone.nearAltar}|${zone.doorOpen}|${zone.doorMode}`;
    if(zoneKey!==this.lastZoneKey){this.lastZoneKey=zoneKey;this.onZoneChange(zone);}

    // Pre-7 locked door bump: only when non-cutscene and player walks up to the locked door and actively pushes north into it.
    if (!wasCutsceneActive && !this.cutsceneActive && !cathFrame.justFinished && zone.doorMode === 'locked' && zone.nearDoor && this.controller.blocked) {
      const mv = this.controller.input.move;
      const pushZ = -mv.x * Math.sin(this.controller.yaw) - mv.y * Math.cos(this.controller.yaw);
      if (Math.abs(this.controller.position.x) <= 2.45 && this.controller.position.z <= -45.8 && pushZ < -0.05) {
        this.onLockedDoorBump();
      }
    }

    if (cathFrame.hallLoopOverride !== this.lastHallLoopOverride) {
      this.lastHallLoopOverride = cathFrame.hallLoopOverride;
      this.onHallLoopOverride(cathFrame.hallLoopOverride);
    }
    for (const cue of cathFrame.audioCues) this.onCathedralAudioCue(cue);

    this.onAudioFrame(dt,this.controller.position,this.controller.yaw,zone);

    const frame=this.storm.step(dt,zone.insideCathedral);
    for(const cue of frame.audioCues) this.onStormAudioCue(cue);
    if(frame.justFinished) {
      const saved=this.storm.pose;
      if(saved) this.controller.restorePose(saved);
      this.onCutsceneStateChange(this.cathedralCutscene.active);
      this.onStormCompleted();
    }

    this.cameraOverridePos = cathFrame.cameraPosition ?? frame.cameraPosition;
    this.cameraOverrideTarget = cathFrame.cameraTarget ?? frame.cameraTarget;

    const rainCenterOverride = cathFrame.active
      ? cathFrame.rainCenterOverride
      : (cathFrame.justFinished ? null : frame.rainCenterOverride);
    const rainRecenterNeeded = cathFrame.rainRecenterNeeded || frame.rainRecenterNeeded;
    const umbrellaDryEnabled = cathFrame.active ? cathFrame.umbrellaDryEnabled : frame.umbrellaDryEnabled;

    this.fog.setStormClearing(frame.clearFrontX,frame.fogDensityScale,frame.fogGustBoost,frame.clearWidth);
    this.fog.update(dt);
    this.sky.setLightning(frame.lightningIntensity);
    this.sky.update();
    this.night.setLightningFlash(frame.lightningIntensity);
    this.night.setRainIntensity(frame.rainIntensity,umbrellaDryEnabled);
    if(rainRecenterNeeded) this.night.recenterRain(rainCenterOverride??this.controller.position);
    this.night.update(dt,this.controller.position,rainCenterOverride??undefined);

    const streetGain = cathFrame.streetRainGain ?? frame.streetRainGain;
    const umbrellaGain = cathFrame.umbrellaRainGain ?? frame.umbrellaRainGain;
    const volKey=`${streetGain.toFixed(4)}|${umbrellaGain.toFixed(4)}`;
    if(volKey!==this.lastRainVolKey){
      this.lastRainVolKey=volKey;
      this.onRainVolumes(streetGain,umbrellaGain);
    }
    this.sync();
  }
  /** Export safe player pose; during active cutscenes preserves the cutscene's locked pre-cutscene pose. */
  exportPoseSnapshot(): SavedPose {
    if (this.cathedralCutscene.active && this.cathedralCutscene.pose) {
      return this.cathedralCutscene.pose;
    }
    if (this.storm.active && this.storm.pose) {
      return this.storm.pose;
    }
    return {
      position: [this.controller.position.x, this.controller.position.y, this.controller.position.z],
      heading: this.controller.heading,
      yaw: this.controller.yaw,
      pitch: this.controller.pitch,
    };
  }

  /** Restore world state (pose with ground check, storm/rain weather, unlocked cathedral + 7 stars) before first frame. */
  applyWorldState(state: {
    pose: SavedPose;
    stormCompleted: boolean;
    cathedralUnlocked: boolean;
  }): CathedralZoneState {
    if (state.cathedralUnlocked) {
      this.cathedralCutscene.restoreCompleted();
      this.cathedral.restoreUnlockedOpen();
    }

    const [px, py, pz] = state.pose.position;
    const groundY = this.controller.world.ground(px, pz, Math.max(3.0, py + 0.6));
    const safeY = groundY !== undefined ? groundY : py;
    this.controller.restorePose({
      position: [px, safeY, pz],
      heading: state.pose.heading,
      yaw: state.pose.yaw,
      pitch: state.pose.pitch,
    });

    if (state.stormCompleted) {
      this.storm.restoreCompleted();
      this.fog.setStormClearing(200, 0, 0, STORM_TIMELINE.fogClearWidth);
      this.fog.update(0);
      this.sky.setLightning(0);
      this.sky.update();
      this.night.setLightningFlash(0);
      this.night.setRainIntensity(1, true);
      this.night.recenterRain(this.controller.position);
      this.night.update(0, this.controller.position);
    }

    const zone = this.cathedral.update(0, this.controller.position, false);
    this.lastZoneKey = `${zone.insideCathedral}|${zone.nearDoor}|${zone.nearAltar}|${zone.doorOpen}|${zone.doorMode}`;
    this.onZoneChange(zone);

    if (state.stormCompleted) {
      const streetGain = zone.insideCathedral ? NIGHT.audio.streetVolume * 0.28 : NIGHT.audio.streetVolume;
      const umbrellaGain = zone.insideCathedral ? 0 : NIGHT.audio.umbrellaVolume;
      this.lastRainVolKey = `${streetGain.toFixed(4)}|${umbrellaGain.toFixed(4)}`;
      this.onRainVolumes(streetGain, umbrellaGain);
    }

    this.sync();
    return zone;
  }

  suspend(){this.controller.input.clear();this.footsteps.reset();this.walking=false;this.cycle?.stop(0);this.onStopped();}
  private sync() {
    this.stickBase.visible=!this.cutsceneActive;
    const stick=this.controller.input.stick;this.stickBase.position.set(stick.x,this.hudCamera.top-stick.y,0);this.stickKnob.position.set(stick.dx,-stick.dy,0);
    // Defensive hide: if Audrey stands near the cathedral plaza (z < -30) when the 7th cutscene cuts to plaza/nave camera, hide actor so she never photobombs the shot, then restore cleanly.
    const hideActorInPlaza = this.cathedralCutscene.active && !!this.cameraOverridePos && this.controller.position.z < -30;
    this.actor.visible = !hideActorInPlaza;
    const dist = this.cameraOverridePos ? Infinity : this.controller.distance;
    if (this.actorFaded) {
      if (dist >= 0.78) this.actorFaded = false;
    } else if (dist < 0.72) {
      this.actorFaded = true;
    }
    const fade = this.actorFaded ? THREE.MathUtils.clamp((dist - 0.18) / 0.54, 0.12, 1) : 1;
    if (Math.abs(fade - this.lastActorFade) > 1e-4) {
      this.lastActorFade = fade;
      const fading = fade < 0.999;
      for (const m of this.actorMaterials) {
        const transparent = fading || m.transparent;
        if (m.material.transparent !== transparent) {
          m.material.transparent = transparent;
          m.material.needsUpdate = true;
        }
        m.material.opacity = m.opacity * fade;
        m.material.depthWrite = fading ? false : m.depthWrite;
        m.material.alphaTest = m.alphaTest;
      }
    }
    this.actor.position.copy(this.controller.position);this.actor.rotation.y=this.controller.heading;
    if(this.cameraOverridePos&&this.cameraOverrideTarget){
      this.camera.position.copy(this.cameraOverridePos);
      this.camera.lookAt(this.cameraOverrideTarget);
    }else{
      this.camera.position.copy(this.controller.cameraPosition);
      this.camera.lookAt(this.controller.target);
    }
  }
  report() {
    return {
      ...this.controller.report(),
      activeCamera: this.camera.position.toArray().map(n => +n.toFixed(3)),
      cameraCutsceneActive: !!this.cameraOverridePos,
      cutsceneActive: this.cutsceneActive,
      actorVisible: this.actor.visible,
      storm: this.storm.report(),
      cathedralCutscene: this.cathedralCutscene.report(),
      cycle: this.cycle?.report(),
      bones: this.bones,
      characterStats: {
        meshes: this.characterMeshes,
        skinnedMeshes: this.characterSkinnedMeshes,
        materials: this.actorMaterials.length,
        bones: this.bones,
        fade: this.lastActorFade < 0 ? 1 : +this.lastActorFade.toFixed(3),
      },
      streetLoaded: !!this.street,
      cathedralLoaded: !!this.cathedralRoot,
      cathedral: this.cathedral.report(),
      characterLoaded: !!this.character,
      collisionSource: this.controller.world.sourceHash,
      atmosphere: {
        ...this.night.report(),
        weatherMode: this.storm.mode,
        fogEnabled: !this.fog.isCleared,
        groundFog: this.fog.report(),
        sky: this.sky.report(),
      },
      footsteps: { contacts: this.footsteps.count, lastFoot: this.footsteps.lastFoot },
    };
  }
  dispose() {
    this.controller.input.clear();this.mixer?.stopAllAction();if(this.character)this.mixer?.uncacheRoot(this.character);
    this.cathedral.dispose();this.fog.dispose();this.sky.dispose();
    releaseObject(this.scene);releaseObject(this.hud);this.scene.clear();this.hud.clear();this.actorMaterials=[];this.actorFaded=false;this.lastActorFade=-1;this.characterMeshes=0;this.characterSkinnedMeshes=0;this.bones=0;this.cycle=undefined;this.mixer=undefined;this.character=undefined;this.street=undefined;this.cathedralRoot=undefined;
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
  for(const t of textures){t.dispose();(t.source?.data as {close?:()=>void}|undefined)?.close?.();}
  for(const g of geometries)g.dispose();for(const s of skeletons)s.dispose();
}
