import * as THREE from '../helpers/three-setup';
import { buildNoiseTexture } from './fog-noise';
import { fullscreenVertex, fogFragment, compositeFragment, blitFragment } from './fog-shaders';
import { STREET_ATMOSPHERE } from './street-atmosphere-settings';
import { NIGHT } from './rainy-night-settings';

const settings = STREET_ATMOSPHERE.fog;

function makeSceneTarget(width: number, height: number, type: THREE.TextureDataType) {
  return new THREE.WebGLRenderTarget(width, height, {
    type,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    colorSpace: THREE.LinearSRGBColorSpace,
    generateMipmaps: false,
    stencilBuffer: false,
    depthTexture: new THREE.DepthTexture(width, height, THREE.UnsignedIntType),
  });
}

function makeFogTarget(fogWidth: number, fogHeight: number, type: THREE.TextureDataType) {
  return new THREE.WebGLRenderTarget(fogWidth, fogHeight, {
    type,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    colorSpace: THREE.LinearSRGBColorSpace,
    generateMipmaps: false,
    stencilBuffer: false,
    depthBuffer: false,
  });
}

export class GroundFog {
  private readonly center = new THREE.Vector2();
  private readonly halfSize = new THREE.Vector2(92, 92);
  private readonly size = new THREE.Vector2();
  private readonly baseWind = new THREE.Vector2(settings.wind[0], settings.wind[1]);
  private readonly curVel = new THREE.Vector2();
  private readonly windTravel = new THREE.Vector2();
  private billowTime = 0;
  private rollTime = 0;
  private alongPhase = 0;
  private effSpeed = settings.speed;
  private effRoll = settings.roll;
  private readonly uniforms = {
    sceneDepth: { value: null as THREE.DepthTexture | null },
    noiseField: { value: null as THREE.Data3DTexture | null },
    worldFromView: { value: new THREE.Matrix4() }, viewFromClip: { value: new THREE.Matrix4() },
    center: { value: this.center }, halfSize: { value: this.halfSize },
    ground: { value: settings.ground }, height: { value: settings.height }, edgeFade: { value: settings.edgeFade },
    wind: { value: new THREE.Vector2() }, windTravel: { value: this.windTravel },
    speed: { value: settings.speed }, roll: { value: settings.roll },
    billowTime: { value: 0 }, rollTime: { value: 0 }, alongPhase: { value: 0 },
    density: { value: settings.density }, steps: { value: settings.steps }, fogTime: { value: 0 },
    clearFrontX: { value: -1000 }, clearWidth: { value: 24 },
    fogColor: { value: new THREE.Color(settings.color) },
    lamps: { value: NIGHT.lamps.map(l => new THREE.Vector3(l.x, l.y, l.z)) },
    sceneColor: { value: null as THREE.Texture | null }, fogLayer: { value: null as THREE.Texture | null },
    clipPlanes: { value: new THREE.Vector2() },
  };
  private readonly post = new THREE.Scene();
  private readonly postCamera = new THREE.Camera();
  private readonly volume = this.material(fogFragment, false);
  private readonly composite = this.material(compositeFragment, true);
  private readonly blit = this.material(blitFragment, true);
  private readonly triangle = new THREE.Mesh(new THREE.BufferGeometry(), this.volume);
  private sceneTarget?: THREE.WebGLRenderTarget;
  private fogTarget?: THREE.WebGLRenderTarget;
  private byteOnly = false;
  private densityScale = 1;
  private gustBoost = 0;
  private clearFrontX = -1000;
  private clearWidth = 24;
  private cleared = false;

  constructor() {
    this.triangle.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0], 3));
    this.triangle.frustumCulled = false;
    this.post.add(this.triangle);
    this.update(0);
  }

  private material(fragmentShader: string, toneMapped: boolean) {
    return new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: fullscreenVertex, fragmentShader, uniforms: this.uniforms,
      defines: { LAMP_COUNT: NIGHT.lamps.length }, depthTest: false, depthWrite: false,
      blending: THREE.NoBlending, toneMapped,
    });
  }

  fitCity(city: THREE.Object3D) {
    const bounds = new THREE.Box3().setFromObject(city);
    if (bounds.isEmpty()) return;
    this.center.set((bounds.min.x+bounds.max.x)/2, (bounds.min.z+bounds.max.z)/2);
    const margin = settings.coveragePadding + settings.edgeFade;
    this.halfSize.set((bounds.max.x-bounds.min.x)/2+margin, (bounds.max.z-bounds.min.z)/2+margin);
  }

  /** Drive west-to-east storm clearing front, gust turbulence, and global density fade. */
  setStormClearing(clearFrontX: number, densityScale: number, gustBoost = 0, clearWidth = 24) {
    this.clearFrontX = clearFrontX;
    this.clearWidth = Math.max(2, clearWidth);
    this.densityScale = Math.max(0, Math.min(1, densityScale));
    this.gustBoost = Math.max(0, Math.min(1, gustBoost));
    const nowCleared = this.densityScale <= 0.0005;
    if (nowCleared && !this.cleared) {
      this.cleared = true;
      this.releaseFogOnly();
    } else if (!nowCleared) {
      this.cleared = false;
    }
    this.syncUniforms();
  }

  get isCleared() { return this.cleared; }
  get effectiveDensity() { return this.cleared ? 0 : settings.density * this.densityScale; }

  private updateFlow() {
    this.baseWind.set(settings.wind[0], settings.wind[1]);
    if (this.baseWind.lengthSq() < 1e-6) this.baseWind.set(-1, 0);
    else this.baseWind.normalize();
    // Keep geometric stretch/overturn axis fixed at baseWind; smoothly blend advection velocity
    // from ambient westward drift (baseWind * speed) to eastward storm gust (+5.2, 0) m/s.
    const g = this.gustBoost;
    this.curVel.set(
      this.baseWind.x * settings.speed * (1 - g) + 5.2 * g,
      this.baseWind.y * settings.speed * (1 - g),
    );
    this.effSpeed = this.curVel.length();
    this.effRoll = settings.roll + g * 0.55;
  }

  private syncUniforms() {
    this.updateFlow();
    const u = this.uniforms;
    u.wind.value.copy(this.baseWind);
    u.speed.value = this.effSpeed;
    u.roll.value = this.effRoll;
    u.billowTime.value = this.billowTime;
    u.rollTime.value = this.rollTime;
    u.alongPhase.value = this.alongPhase;
    u.ground.value = settings.ground;
    u.height.value = Math.max(.05, settings.height);
    u.density.value = this.effectiveDensity;
    u.edgeFade.value = settings.edgeFade;
    u.clearFrontX.value = this.clearFrontX;
    u.clearWidth.value = this.clearWidth;
    u.steps.value = Math.max(1, Math.round(settings.steps));
    u.fogColor.value.set(settings.color);
  }

  update(seconds: number) {
    this.updateFlow();
    if (!this.cleared && seconds > 0) {
      this.uniforms.fogTime.value += seconds;
      this.windTravel.x += this.curVel.x * seconds;
      this.windTravel.y += this.curVel.y * seconds;
      this.billowTime += seconds * (0.09 + 0.17 * this.effSpeed);
      this.rollTime += seconds * this.effRoll;
      this.alongPhase += seconds * this.curVel.dot(this.baseWind);
    }
    this.syncUniforms();
  }

  private resolveTargetType(renderer: THREE.WebGLRenderer): THREE.TextureDataType {
    const halfFloat = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
    return !this.byteOnly && halfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;
  }

  private ensureSceneTarget(renderer: THREE.WebGLRenderer) {
    const { x: w, y: h } = renderer.getDrawingBufferSize(this.size);
    if (this.sceneTarget && this.sceneTarget.width === w && this.sceneTarget.height === h) {
      return this.sceneTarget;
    }
    this.releaseSceneTarget();
    const gl = renderer.getContext();
    let type = this.resolveTargetType(renderer);
    for (;;) {
      const target = makeSceneTarget(w, h, type);
      this.sceneTarget = target;
      renderer.setRenderTarget(target);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
        this.uniforms.sceneDepth.value = target.depthTexture;
        this.uniforms.sceneColor.value = target.texture;
        return target;
      }
      renderer.setRenderTarget(null);
      this.releaseSceneTarget();
      if (type === THREE.UnsignedByteType) throw new Error('街景渲染目标或深度纹理不可用');
      this.byteOnly = true;
      this.releaseFogTarget();
      type = THREE.UnsignedByteType;
    }
  }

  private ensureTargets(renderer: THREE.WebGLRenderer) {
    const { x: w, y: h } = renderer.getDrawingBufferSize(this.size);
    const fw = Math.max(1, Math.floor(w * settings.resolutionScale));
    const fh = Math.max(1, Math.floor(h * settings.resolutionScale));
    if (
      this.sceneTarget?.width === w &&
      this.sceneTarget.height === h &&
      this.fogTarget?.width === fw &&
      this.fogTarget.height === fh
    ) {
      return { scene: this.sceneTarget, fog: this.fogTarget };
    }
    this.releaseTargets();
    const gl = renderer.getContext();
    let type = this.resolveTargetType(renderer);
    for (;;) {
      const scene = makeSceneTarget(w, h, type);
      const fog = makeFogTarget(fw, fh, type);
      this.sceneTarget = scene;
      this.fogTarget = fog;
      const complete = [scene, fog].every(target => {
        renderer.setRenderTarget(target);
        return gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      });
      if (complete) {
        this.uniforms.sceneDepth.value = scene.depthTexture;
        this.uniforms.sceneColor.value = scene.texture;
        this.uniforms.fogLayer.value = fog.texture;
        return { scene, fog };
      }
      renderer.setRenderTarget(null);
      this.releaseTargets();
      if (type === THREE.UnsignedByteType) throw new Error('街景体积雾的 RGBA8 帧缓冲或深度纹理不可用');
      this.byteOnly = true;
      type = THREE.UnsignedByteType;
    }
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const previous = renderer.getRenderTarget();
    // Once city fog density reaches zero, skip volumetric raymarching & fog upsampling,
    // while keeping the 24-bit DepthTexture scene FBO + lightweight blit so 16-bit
    // default-framebuffer mobile hosts (e.g. Android MagicBrush) stay free of Z-fighting.
    if (this.cleared || this.uniforms.density.value <= 0) {
      try {
        const sceneTarget = this.ensureSceneTarget(renderer);
        renderer.setRenderTarget(sceneTarget);
        renderer.render(scene, camera);
        renderer.setRenderTarget(previous);
        this.triangle.material = this.blit;
        renderer.render(this.post, this.postCamera);
      } finally {
        if (renderer.getRenderTarget() !== previous) renderer.setRenderTarget(previous);
      }
      return;
    }
    try {
      const targets = this.ensureTargets(renderer);
      this.uniforms.noiseField.value ??= buildNoiseTexture();
      renderer.setRenderTarget(targets.scene);
      renderer.render(scene, camera);
      this.uniforms.worldFromView.value.copy(camera.matrixWorld);
      this.uniforms.viewFromClip.value.copy(camera.projectionMatrixInverse);
      this.uniforms.clipPlanes.value.set(camera.near, camera.far);
      renderer.setRenderTarget(targets.fog);
      this.triangle.material = this.volume;
      renderer.render(this.post, this.postCamera);
      renderer.setRenderTarget(previous);
      this.triangle.material = this.composite;
      renderer.render(this.post, this.postCamera);
    } finally {
      if (renderer.getRenderTarget() !== previous) renderer.setRenderTarget(previous);
    }
  }

  report() {
    const s = this.sceneTarget;
    const f = this.fogTarget;
    return {
      time: this.uniforms.fogTime.value,
      steps: this.uniforms.steps.value,
      height: settings.height,
      density: +this.effectiveDensity.toFixed(4),
      densityScale: +this.densityScale.toFixed(4),
      clearFrontX: +this.clearFrontX.toFixed(2),
      cleared: this.cleared,
      renderSkipped: this.cleared || this.uniforms.density.value <= 0,
      speed: +this.uniforms.speed.value.toFixed(2),
      velocity: [+this.curVel.x.toFixed(3), +this.curVel.y.toFixed(3)],
      windTravel: [+this.windTravel.x.toFixed(4), +this.windTravel.y.toFixed(4)],
      billowTime: +this.billowTime.toFixed(4),
      rollTime: +this.rollTime.toFixed(4),
      alongPhase: +this.alongPhase.toFixed(4),
      color: settings.color,
      format: s ? (s.texture.type === THREE.HalfFloatType ? 'RGBA16F' : 'RGBA8') : null,
      resolution: f && [f.width, f.height],
      sceneResolution: s && [s.width, s.height],
      coverage: { center: this.center.toArray(), halfSize: this.halfSize.toArray(), edgeFade: settings.edgeFade },
    };
  }

  private releaseSceneTarget() {
    this.sceneTarget?.dispose(); // r172 also releases its owned depth texture.
    this.sceneTarget = undefined;
    this.uniforms.sceneDepth.value = this.uniforms.sceneColor.value = null;
  }

  private releaseFogTarget() {
    this.fogTarget?.dispose();
    this.fogTarget = undefined;
    this.uniforms.fogLayer.value = null;
  }

  private releaseFogOnly() {
    this.releaseFogTarget();
    this.uniforms.noiseField.value?.dispose();
    this.uniforms.noiseField.value = null;
  }

  private releaseTargets() {
    this.releaseSceneTarget();
    this.releaseFogTarget();
  }

  dispose() {
    this.releaseTargets();
    this.uniforms.noiseField.value?.dispose();
    this.uniforms.noiseField.value = null;
    this.volume.dispose();
    this.composite.dispose();
    this.blit.dispose();
    this.triangle.geometry.dispose();
    this.post.clear();
  }
}
