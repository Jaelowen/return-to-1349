import * as THREE from '../helpers/three-setup';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { RoamWorld } from './roam-world';

export type CathedralDoorMode = 'auto-open' | 'always-open' | 'locked';

export interface CathedralZoneState {
  insideCathedral: boolean;
  nearDoor: boolean;
  nearAltar: boolean;
  doorState: 'closed' | 'opening' | 'open' | 'closing';
  doorOpen: boolean;
  doorMode: CathedralDoorMode;
}

const SITE_POS = new THREE.Vector3(0, 0.16, -42.0);
const DEFAULT_DOOR_TRIGGER = new THREE.Vector3(0, 0.80, -46.10);
const DEFAULT_ALTAR_TRIGGER = new THREE.Vector3(0, 1.12, -72.20);
const ALTAR_ENTER_DIST = 3.2;
const ALTAR_EXIT_DIST = 3.8;
const STARLIGHT_NAMES = [
  'StarLight_01',
  'StarLight_02',
  'StarLight_03',
  'StarLight_04',
  'StarLight_05',
  'StarLight_06',
  'StarLight_07',
] as const;
const ANCHOR_NAMES = [
  'Trigger_Church_Door',
  'Trigger_Hall_Entry',
  'Trigger_Altar_Sanctuary',
  'Cam_Cutscene_Door',
  'Cam_Cutscene_Sanctuary',
  'Cam_Cutscene_StarLight',
] as const;

interface StarLightUnit {
  name: string;
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  baseEmissive: number;
  normalizedIntensity: number;
  targetIntensity: number;
  shaft: THREE.Mesh;
  shaftMat: THREE.ShaderMaterial;
}

interface RimPreset {
  color: [number, number, number];
  strength: number;
  interiorScale: number;
}

// Restrained cool-silver / pale-lunar Fresnel edge presets for pure-black cathedral materials.
const CATHEDRAL_RIM_PRESETS: Record<string, RimPreset> = {
  Cathedral_Black_Ashlar: { color: [0.66, 0.75, 0.92], strength: 0.140, interiorScale: 0.34 },
  Cathedral_Charcoal_Trim: { color: [0.74, 0.78, 0.92], strength: 0.180, interiorScale: 0.42 },
  Cathedral_Slate_Roof: { color: [0.64, 0.74, 0.92], strength: 0.150, interiorScale: 0.25 },
  Cathedral_Blackened_Iron: { color: [0.72, 0.80, 0.96], strength: 0.160, interiorScale: 0.38 },
  Cathedral_Ebon_Timber: { color: [0.74, 0.74, 0.86], strength: 0.145, interiorScale: 0.35 },
  Cathedral_Midnight_Glass: { color: [0.58, 0.72, 0.96], strength: 0.165, interiorScale: 0.30 },
  Cathedral_Dark_Marble_Floor: { color: [0.66, 0.75, 0.90], strength: 0.060, interiorScale: 0.40 },
};

const RIM_VERT_INJECT = `
  vec4 moonWp = modelMatrix * vec4( transformed, 1.0 );
  vMoonWorldPos = moonWp.xyz;
  vMoonWorldNormal = normalize( mat3( modelMatrix ) * objectNormal + vec3( 0.0, 0.0001, 0.0 ) );
`;

const RIM_FRAG_INJECT = `
  {
    vec3 moonN = normalize( vMoonWorldNormal );
    vec3 moonDirExt = normalize( vec3( -0.32, 0.86, 0.38 ) );
    vec3 moonDirInt = normalize( vec3( 0.0, 0.76, -0.65 ) );
    float moonNdotV = clamp( abs( dot( normalize( normal ), geometryViewDir ) ), 0.0, 1.0 );
    float moonFresnel = pow( 1.0 - moonNdotV, 2.85 );
    float inHallZ = ( 1.0 - smoothstep( -47.4, -46.8, vMoonWorldPos.z ) ) * smoothstep( -78.2, -77.1, vMoonWorldPos.z );
    float inHallX = 1.0 - smoothstep( 9.5, 10.35, abs( vMoonWorldPos.x ) );
    float inHallY = 1.0 - smoothstep( 13.0, 15.2, vMoonWorldPos.y );
    float inHall = inHallZ * inHallX * inHallY;
    float extFacing = smoothstep( -0.25, 0.82, dot( moonN, moonDirExt ) );
    float extUp = 0.42 + 0.58 * smoothstep( -0.20, 0.85, moonN.y );
    float extHeight = 0.68 + 0.58 * smoothstep( 1.8, 22.0, vMoonWorldPos.y );
    float extRim = ( moonFresnel * ( 0.30 + 0.70 * extFacing ) * extUp + 0.065 * extFacing * extUp ) * extHeight;
    float intFacing = smoothstep( -0.35, 0.85, dot( moonN, moonDirInt ) );
    float intRim = moonFresnel * ( 0.28 + 0.72 * intFacing ) * uMoonInteriorScale * ( 0.24 + 0.76 * uMoonInterior );
    vec3 moonTint = mix( uMoonRimColor, vec3( 0.74, 0.82, 0.96 ), inHall );
    outgoingLight += moonTint * uMoonRimStrength * mix( extRim, intRim, inHall );
  }
  #include <opaque_fragment>
`;

/** Modular Saint Samuel Cathedral controller: site placement, hinged doors, StarLight apertures & layered moonlight. */
export class CathedralController {
  private root?: THREE.Object3D;
  private world?: RoamWorld;
  private mixer?: THREE.AnimationMixer;
  private openAction?: THREE.AnimationAction;
  private closeAction?: THREE.AnimationAction;
  private clipDuration = 1.875;
  private doorMode: CathedralDoorMode = 'locked';
  private activeClip: 'none' | 'open' | 'close' = 'none';
  private doorTargetOpen = false;
  private openProgress = 0;
  private autoOpenedOnce = false;
  private doorLeft?: THREE.Object3D;
  private doorRight?: THREE.Object3D;
  private anchors = new Map<string, THREE.Vector3>();
  private starLights: StarLightUnit[] = [];
  private lightsGroup = new THREE.Group();
  private exteriorLights: { light: THREE.PointLight; maxIntensity: number; interiorFloor: number }[] = [];
  private sanctuaryLights: { light: THREE.PointLight; maxIntensity: number; isStarBounce: boolean }[] = [];
  private rimInteriorUniform = { value: 0 };
  private rimMaterialCount = 0;
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];
  private interiorFactor = 0;
  private cutsceneInteriorOverride: number | null = null;
  private cutsceneStarBounceOverride: number | null = null;
  onDoorOpenStart?: () => void;
  private state: CathedralZoneState = {
    insideCathedral: false,
    nearDoor: false,
    nearAltar: false,
    doorState: 'closed',
    doorOpen: false,
    doorMode: 'locked',
  };

  private applyMoonlightRim(root: THREE.Object3D) {
    const seen = new Set<THREE.Material>();
    let enhanced = 0;
    root.traverse(obj => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of mats) {
        if (seen.has(material)) continue;
        seen.add(material);
        const preset = CATHEDRAL_RIM_PRESETS[material.name];
        if (!preset || !(material instanceof THREE.MeshStandardMaterial)) continue;
        // Soften midnight leaded-glass specular so high moonlight creates a diffused lunar sheen rather than a pinpoint dot.
        if (material.name === 'Cathedral_Midnight_Glass' && material.roughness < 0.34) {
          material.roughness = 0.34;
        }
        const rimColor = new THREE.Color(preset.color[0], preset.color[1], preset.color[2]);
        const interiorUniform = this.rimInteriorUniform;
        material.customProgramCacheKey = () => `cathedral-moon-rim-${material.name}`;
        material.onBeforeCompile = shader => {
          shader.uniforms.uMoonRimColor = { value: rimColor };
          shader.uniforms.uMoonRimStrength = { value: preset.strength };
          shader.uniforms.uMoonInteriorScale = { value: preset.interiorScale };
          shader.uniforms.uMoonInterior = interiorUniform;
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vMoonWorldPos;\nvarying vec3 vMoonWorldNormal;')
            .replace('#include <project_vertex>', `#include <project_vertex>\n${RIM_VERT_INJECT}`);
          shader.fragmentShader = shader.fragmentShader
            .replace(
              '#include <common>',
              '#include <common>\nuniform vec3 uMoonRimColor;\nuniform float uMoonRimStrength;\nuniform float uMoonInteriorScale;\nuniform float uMoonInterior;\nvarying vec3 vMoonWorldPos;\nvarying vec3 vMoonWorldNormal;',
            )
            .replace('#include <opaque_fragment>', RIM_FRAG_INJECT);
        };
        material.needsUpdate = true;
        enhanced++;
      }
    });
    this.rimMaterialCount = enhanced;
  }

  attach(gltf: GLTF, world: RoamWorld) {
    this.dispose();
    this.root = gltf.scene;
    this.world = world;
    gltf.scene.position.copy(SITE_POS);
    gltf.scene.updateMatrixWorld(true);

    const walkFloor = gltf.scene.getObjectByName('Cathedral_WalkFloor');
    if (walkFloor) walkFloor.visible = false;

    this.applyMoonlightRim(gltf.scene);

    this.doorLeft = gltf.scene.getObjectByName('Door_Left');
    this.doorRight = gltf.scene.getObjectByName('Door_Right');

    // Reset baked NLA rest transform to strictly closed (0 deg) before AnimationMixer binds original poses.
    this.doorLeft?.quaternion.identity();
    this.doorRight?.quaternion.identity();
    this.doorLeft?.updateMatrixWorld(true);
    this.doorRight?.updateMatrixWorld(true);

    for (const aname of ANCHOR_NAMES) {
      const node = gltf.scene.getObjectByName(aname);
      if (node) {
        const wp = new THREE.Vector3();
        node.getWorldPosition(wp);
        this.anchors.set(aname, wp);
      }
    }

    // Bind Door_Open / Door_Close clips on AnimationMixer
    this.mixer = new THREE.AnimationMixer(gltf.scene);
    const openClip = gltf.animations.find(a => a.name === 'Door_Open');
    const closeClip = gltf.animations.find(a => a.name === 'Door_Close');
    if (openClip) {
      this.clipDuration = openClip.duration || 1.875;
      this.openAction = this.mixer.clipAction(openClip);
      this.openAction.setLoop(THREE.LoopOnce, 1);
      this.openAction.clampWhenFinished = true;
    }
    if (closeClip) {
      this.closeAction = this.mixer.clipAction(closeClip);
      this.closeAction.setLoop(THREE.LoopOnce, 1);
      this.closeAction.clampWhenFinished = true;
    }

    // Build 7 independent StarLight controllers + radially feathered volumetric moonlight shafts
    const downDir = new THREE.Vector3();
    const downAxis = new THREE.Vector3(0, -1, 0);
    for (const sname of STARLIGHT_NAMES) {
      const node = gltf.scene.getObjectByName(sname) as THREE.Mesh | undefined;
      if (!node || !node.isMesh) continue;
      const mat = (Array.isArray(node.material) ? node.material[0] : node.material) as THREE.MeshStandardMaterial;
      const baseEmissive = 1.75;
      // Pre-7th-clue state: all 7 StarLight apertures start fully dark (0.0, no shafts) so no white dots peek through the closed door seam.
      mat.emissiveIntensity = 0;

      const worldPos = new THREE.Vector3();
      node.getWorldPosition(worldPos);
      const localPos = worldPos.clone().sub(SITE_POS);
      const shaftLen = 9.0;
      const geo = new THREE.CylinderGeometry(0.24, 0.90, shaftLen, 20, 1, true);
      geo.translate(0, -shaftLen * 0.5, 0);
      this.geometries.push(geo);

      const shaftMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uColor: { value: new THREE.Color(0.80, 0.89, 1.0) },
          uTint: { value: new THREE.Color(0.68, 0.74, 0.90) },
          uOpacity: { value: 0.0 },
        },
        vertexShader: `
          varying vec2 vUv;
          varying vec3 vViewNormal;
          varying vec3 vViewDir;
          void main() {
            vUv = uv;
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vViewNormal = normalize(normalMatrix * normal);
            vViewDir = normalize(-mvPos.xyz);
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform vec3 uTint;
          uniform float uOpacity;
          varying vec2 vUv;
          varying vec3 vViewNormal;
          varying vec3 vViewDir;
          void main() {
            float ndotv = clamp(abs(dot(normalize(vViewNormal), normalize(vViewDir))), 0.0, 1.0);
            float radial = pow(ndotv, 2.25);
            float topFade = smoothstep(1.0, 0.86, vUv.y);
            float bottomFade = pow(smoothstep(0.0, 0.74, vUv.y), 1.35);
            vec3 col = mix(uTint, uColor, smoothstep(0.15, 0.85, vUv.y));
            float alpha = radial * topFade * bottomFade * uOpacity * 0.11;
            gl_FragColor = vec4(col, alpha);
          }
        `,
      });
      this.materials.push(shaftMat);

      const shaft = new THREE.Mesh(geo, shaftMat);
      shaft.name = `${sname}_Shaft`;
      shaft.position.copy(localPos);
      downDir.set(-localPos.x * 0.16, -6.0, 6.8).normalize();
      shaft.quaternion.setFromUnitVectors(downAxis, downDir);
      shaft.frustumCulled = false;
      shaft.renderOrder = 2;
      gltf.scene.add(shaft);

      this.starLights.push({
        name: sname,
        mesh: node,
        material: mat,
        baseEmissive,
        normalizedIntensity: 0,
        targetIntensity: 0,
        shaft,
        shaftMat,
      });
    }

    // Layered Evernight sanctuary moonlight: 2 strictly range-limited exterior lights + 4 reused interior lights
    this.lightsGroup.name = 'Cathedral_Moonlight_Lights';
    const exteriorSpecs: [string, number, [number, number, number], number, number, number][] = [
      // High cool-silver canopy moonwash offset slightly toward sky moon (-X) to graze twin towers & rose window cleanly
      ['Cathedral_Moon_Canopy', 0xc8dcff, [-2.6, 18.0, 1.6], 86, 20.5, 0.75],
      // Soft pale-crimson-silver portico wash framing closed doors, arch & entrance steps without clipping Audrey
      ['Cathedral_Portico_Moonwash', 0xd8cee3, [0, 7.0, 3.0], 12.5, 10.5, 0.52],
    ];
    for (const [lname, color, [bx, bz, by], maxIntensity, range, interiorFloor] of exteriorSpecs) {
      const pt = new THREE.PointLight(color, maxIntensity, range, 2);
      pt.name = lname;
      pt.position.set(bx, bz, -by);
      this.lightsGroup.add(pt);
      this.exteriorLights.push({ light: pt, maxIntensity, interiorFloor });
    }

    const lightSpecs: [string, number, [number, number, number], number, number, boolean][] = [
      ['Sanctuary_StarBounce', 0xc8dcff, [0, 8.8, 31.5], 24, 28, true],
      ['Altar_Candelabra_W', 0xffbe73, [-2.6, 2.8, 33.2], 6.5, 11.5, false],
      ['Altar_Candelabra_E', 0xffbe73, [2.6, 2.8, 33.2], 6.5, 11.5, false],
      ['Nave_Quiet_Bounce', 0xb5c9e8, [0, 8.4, 17.5], 23, 28, true],
    ];
    for (const [lname, color, [bx, bz, by], maxIntensity, range, isStarBounce] of lightSpecs) {
      // Convert cathedral-local Blender (bx, by, bz) -> local glTF (bx, bz, -by)
      const pt = new THREE.PointLight(color, 0, range, 2);
      pt.name = lname;
      pt.position.set(bx, bz, -by);
      this.lightsGroup.add(pt);
      this.sanctuaryLights.push({ light: pt, maxIntensity, isStarBounce });
    }
    gltf.scene.add(this.lightsGroup);

    this.activeClip = 'none';
    this.doorTargetOpen = false;
    this.openProgress = 0;
    this.autoOpenedOnce = false;
    this.world.setCathedralDoorsOpen(false);
    if (this.doorMode === 'always-open') {
      this.setDoorMode('always-open');
    } else {
      this.state = {
        insideCathedral: false,
        nearDoor: false,
        nearAltar: false,
        doorState: 'closed',
        doorOpen: false,
        doorMode: this.doorMode,
      };
    }
  }

  setDoorMode(mode: CathedralDoorMode) {
    this.doorMode = mode;
    this.state.doorMode = mode;
    if (mode === 'always-open' && this.root) {
      this.doorTargetOpen = true;
      this.activeClip = 'open';
      this.openProgress = 1;
      if (this.closeAction) this.closeAction.stop();
      if (this.openAction) {
        this.openAction.reset();
        this.openAction.time = this.clipDuration;
        this.openAction.play();
      }
      this.mixer?.update(0);
      this.world?.setCathedralDoorsOpen(true);
      this.state.doorState = 'open';
      this.state.doorOpen = true;
    }
  }

  /** Restore unlocked permanently-open cathedral doors and all 7 star lights directly from a save slot. */
  restoreUnlockedOpen() {
    this.setCutsceneOverride(null, null);
    this.doorMode = 'always-open';
    this.state.doorMode = 'always-open';
    this.doorTargetOpen = true;
    this.activeClip = 'open';
    this.openProgress = 1;
    if (this.closeAction) this.closeAction.stop();
    if (this.openAction) {
      this.openAction.reset();
      this.openAction.time = this.clipDuration;
      this.openAction.play();
    }
    this.mixer?.update(0);
    this.world?.setCathedralDoorsOpen(true);
    this.state.doorState = 'open';
    this.state.doorOpen = true;
    this.setAllStarLightsNormalized(1.0);
  }

  private inDoorThreshold(pos: THREE.Vector3): boolean {
    return Math.abs(pos.x) < 2.25 && pos.z <= -46.35 && pos.z >= -47.90;
  }

  openDoors(): boolean {
    if (this.doorTargetOpen) return false;
    this.doorTargetOpen = true;
    this.activeClip = 'open';
    if (this.closeAction) this.closeAction.stop();
    if (this.openAction) {
      this.openAction.reset();
      this.openAction.time = THREE.MathUtils.clamp(this.openProgress, 0, 1) * this.clipDuration;
      this.openAction.play();
    }
    this.onDoorOpenStart?.();
    return true;
  }

  closeDoors(playerPos?: THREE.Vector3): boolean {
    if (!this.doorTargetOpen) return false;
    if (playerPos && this.inDoorThreshold(playerPos)) return false;
    this.doorTargetOpen = false;
    this.activeClip = 'close';
    if (this.openAction) this.openAction.stop();
    if (this.closeAction) {
      this.closeAction.reset();
      this.closeAction.time = (1 - THREE.MathUtils.clamp(this.openProgress, 0, 1)) * this.clipDuration;
      this.closeAction.play();
    }
    return true;
  }

  toggleDoors(playerPos?: THREE.Vector3): boolean {
    return this.doorTargetOpen ? this.closeDoors(playerPos) : this.openDoors();
  }

  /**
   * Cutscene lighting override so interior lights, rim shaders, and volumetric shafts respond
   * smoothly when the camera glides into the nave while Audrey remains outdoors on the street.
   */
  setCutsceneOverride(interiorFactor: number | null, starBounceScale: number | null = null) {
    this.cutsceneInteriorOverride = interiorFactor === null ? null : THREE.MathUtils.clamp(interiorFactor, 0, 1);
    this.cutsceneStarBounceOverride = starBounceScale === null ? null : THREE.MathUtils.clamp(starBounceScale, 0, 1);
    if (this.cutsceneInteriorOverride !== null) {
      this.interiorFactor = this.cutsceneInteriorOverride;
      this.applyLightingAndShafts();
    }
  }

  setStarLightNormalized(index: number, normalized: number, emissiveIntensity?: number) {
    const unit = this.starLights[index];
    if (!unit) return;
    unit.normalizedIntensity = THREE.MathUtils.clamp(normalized, 0, 1);
    unit.targetIntensity = emissiveIntensity !== undefined
      ? Math.max(0, emissiveIntensity)
      : unit.normalizedIntensity * unit.baseEmissive;
    unit.material.emissiveIntensity = unit.targetIntensity;
    this.applyLightingAndShafts();
  }

  setAllStarLightsNormalized(normalized: number) {
    for (let i = 0; i < this.starLights.length; i++) this.setStarLightNormalized(i, normalized);
  }

  setStarLightIntensity(index: number, intensity: number) {
    const unit = this.starLights[index];
    if (!unit) return;
    unit.targetIntensity = Math.max(0, intensity);
    unit.normalizedIntensity = THREE.MathUtils.clamp(unit.targetIntensity / Math.max(0.01, unit.baseEmissive), 0, 1);
    unit.material.emissiveIntensity = unit.targetIntensity;
    this.applyLightingAndShafts();
  }

  setAllStarLights(intensity: number) {
    for (let i = 0; i < this.starLights.length; i++) this.setStarLightIntensity(i, intensity);
  }

  private applyLightingAndShafts() {
    this.rimInteriorUniform.value = this.interiorFactor;
    const avgStarNorm = this.starLights.length > 0
      ? this.starLights.reduce((acc, u) => acc + u.normalizedIntensity, 0) / this.starLights.length
      : 1;
    const starBounce = this.cutsceneStarBounceOverride !== null ? this.cutsceneStarBounceOverride : avgStarNorm;

    for (const { light, maxIntensity, interiorFloor } of this.exteriorLights) {
      light.intensity = maxIntensity * THREE.MathUtils.lerp(1.0, interiorFloor, this.interiorFactor);
    }
    for (const { light, maxIntensity, isStarBounce } of this.sanctuaryLights) {
      light.intensity = maxIntensity * this.interiorFactor * (isStarBounce ? starBounce : 1.0);
    }
    for (const unit of this.starLights) {
      const n = unit.normalizedIntensity;
      if (n <= 0.0001) {
        unit.shaftMat.uniforms.uOpacity.value = 0;
      } else {
        const extraGlow = Math.max(0, unit.targetIntensity / Math.max(0.01, unit.baseEmissive) - 1.0);
        const shaftScale = n * (1.0 + extraGlow * 0.35);
        unit.shaftMat.uniforms.uOpacity.value = shaftScale * (0.18 + 0.82 * this.interiorFactor);
      }
    }
  }

  getAnchors(): Record<string, [number, number, number]> {
    const out: Record<string, [number, number, number]> = {};
    for (const [k, v] of this.anchors) out[k] = [v.x, v.y, v.z];
    return out;
  }

  update(dt: number, playerPos: THREE.Vector3, cutsceneActive = false): CathedralZoneState {
    const triggerDoor = this.anchors.get('Trigger_Church_Door') ?? DEFAULT_DOOR_TRIGGER;
    const distToDoor = Math.hypot(playerPos.x - triggerDoor.x, playerPos.z - triggerDoor.z);
    const nearDoor = distToDoor <= 3.05;

    if (this.doorMode === 'auto-open' && nearDoor && !this.autoOpenedOnce && !this.doorTargetOpen) {
      this.openDoors();
      this.autoOpenedOnce = true;
    } else if (distToDoor > 5.2) {
      this.autoOpenedOnce = false;
    }

    if (this.mixer && dt > 0) this.mixer.update(dt);

    if (this.activeClip === 'open') {
      if (this.openAction) {
        this.openProgress = THREE.MathUtils.clamp(this.openAction.time / this.clipDuration, 0, 1);
      } else {
        this.openProgress = Math.min(1, this.openProgress + dt / this.clipDuration);
      }
    } else if (this.activeClip === 'close') {
      if (this.closeAction) {
        this.openProgress = THREE.MathUtils.clamp(1 - this.closeAction.time / this.clipDuration, 0, 1);
      } else {
        this.openProgress = Math.max(0, this.openProgress - dt / this.clipDuration);
      }
    }

    const doorsPassable = this.openProgress >= 0.35;
    this.world?.setCathedralDoorsOpen(doorsPassable);

    const insideCathedral = Math.abs(playerPos.x) <= 10.6 && playerPos.z <= -47.0 && playerPos.z >= -78.8;
    if (this.cutsceneInteriorOverride !== null) {
      this.interiorFactor = this.cutsceneInteriorOverride;
    } else {
      const nearApproach = Math.abs(playerPos.x) <= 10.6 && playerPos.z <= -40.5 && playerPos.z > -47.0;
      const approachT = nearApproach ? THREE.MathUtils.clamp((-40.5 - playerPos.z) / 6.5, 0, 1) : 0;
      const doorReveal = Math.max(0.16, this.openProgress);
      const targetFactor = insideCathedral ? 1.0 : nearApproach ? 0.62 * approachT * doorReveal : 0.0;
      const step = 1 - Math.exp(-3.5 * Math.max(dt, 0));
      this.interiorFactor += (targetFactor - this.interiorFactor) * (dt > 0 ? step : 1);
    }
    this.applyLightingAndShafts();

    const doorState: CathedralZoneState['doorState'] = this.openProgress >= 0.99
      ? 'open'
      : this.openProgress <= 0.01
        ? 'closed'
        : this.doorTargetOpen
          ? 'opening'
          : 'closing';

    const triggerAltar = this.anchors.get('Trigger_Altar_Sanctuary') ?? DEFAULT_ALTAR_TRIGGER;
    const distToAltar = Math.hypot(playerPos.x - triggerAltar.x, playerPos.z - triggerAltar.z);
    const altarEligible = this.doorMode === 'always-open' && insideCathedral && !cutsceneActive;
    let nearAltar = this.state.nearAltar;
    if (!altarEligible) {
      nearAltar = false;
    } else if (nearAltar) {
      if (distToAltar > ALTAR_EXIT_DIST) nearAltar = false;
    } else if (distToAltar <= ALTAR_ENTER_DIST) {
      nearAltar = true;
    }

    this.state = { insideCathedral, nearDoor, nearAltar, doorState, doorOpen: doorsPassable, doorMode: this.doorMode };
    return this.state;
  }

  report() {
    return {
      loaded: !!this.root,
      sitePos: SITE_POS.toArray(),
      hasDoors: !!(this.doorLeft && this.doorRight),
      starLightsCount: this.starLights.length,
      starLights: this.starLights.map(u => ({
        name: u.name,
        normalized: +u.normalizedIntensity.toFixed(3),
        emissive: +u.targetIntensity.toFixed(3),
        shaftOpacity: +u.shaftMat.uniforms.uOpacity.value.toFixed(3),
      })),
      anchorsCount: this.anchors.size,
      exteriorMoonLights: this.exteriorLights.length,
      exteriorLightIntensities: Object.fromEntries(this.exteriorLights.map(e => [e.light.name, +e.light.intensity.toFixed(2)])),
      interiorMoonLights: this.sanctuaryLights.length,
      interiorLightIntensities: Object.fromEntries(this.sanctuaryLights.map(e => [e.light.name, +e.light.intensity.toFixed(2)])),
      rimMaterials: this.rimMaterialCount,
      interiorFactor: +this.interiorFactor.toFixed(3),
      cutsceneOverrideActive: this.cutsceneInteriorOverride !== null,
      openProgress: +this.openProgress.toFixed(3),
      ...this.state,
    };
  }

  dispose() {
    this.mixer?.stopAllAction();
    if (this.root) this.mixer?.uncacheRoot(this.root);
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.geometries = [];
    this.materials = [];
    this.starLights = [];
    this.exteriorLights = [];
    this.sanctuaryLights = [];
    this.rimMaterialCount = 0;
    this.rimInteriorUniform.value = 0;
    this.anchors.clear();
    this.lightsGroup.clear();
    this.activeClip = 'none';
    this.doorTargetOpen = false;
    this.openProgress = 0;
    this.autoOpenedOnce = false;
    this.interiorFactor = 0;
    this.cutsceneInteriorOverride = null;
    this.cutsceneStarBounceOverride = null;
    this.state = {
      insideCathedral: false,
      nearDoor: false,
      nearAltar: false,
      doorState: 'closed',
      doorOpen: false,
      doorMode: this.doorMode,
    };
    this.mixer = undefined;
    this.openAction = undefined;
    this.closeAction = undefined;
    this.doorLeft = undefined;
    this.doorRight = undefined;
    this.root = undefined;
    this.world = undefined;
  }
}
