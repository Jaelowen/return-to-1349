import * as THREE from '../../three-setup';
import { buildNoiseTexture } from './fog-noise';
import { fullscreenVertex, fogFragment, compositeFragment } from './fog-shaders';
import { STREET_ATMOSPHERE } from './street-atmosphere-settings';
import { NIGHT } from './rainy-night-settings';

const settings = STREET_ATMOSPHERE.fog;

function makeTargets(width: number, height: number, fogWidth: number, fogHeight: number, type: THREE.TextureDataType) {
  const options = { type, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    colorSpace: THREE.LinearSRGBColorSpace, generateMipmaps: false, stencilBuffer: false };
  const scene = new THREE.WebGLRenderTarget(width, height, { ...options,
    depthTexture: new THREE.DepthTexture(width, height, THREE.UnsignedIntType) });
  const fog = new THREE.WebGLRenderTarget(fogWidth, fogHeight, { ...options, depthBuffer: false });
  return { scene, fog };
}

export class GroundFog {
  private readonly center = new THREE.Vector2();
  private readonly halfSize = new THREE.Vector2(92, 92);
  private readonly size = new THREE.Vector2();
  private readonly uniforms = {
    sceneDepth: { value: null as THREE.DepthTexture | null },
    noiseField: { value: null as THREE.Data3DTexture | null },
    worldFromView: { value: new THREE.Matrix4() }, viewFromClip: { value: new THREE.Matrix4() },
    center: { value: this.center }, halfSize: { value: this.halfSize },
    ground: { value: settings.ground }, height: { value: settings.height }, edgeFade: { value: settings.edgeFade },
    wind: { value: new THREE.Vector2() }, speed: { value: settings.speed }, roll: { value: settings.roll },
    density: { value: settings.density }, steps: { value: settings.steps }, fogTime: { value: 0 },
    fogColor: { value: new THREE.Color(settings.color) },
    lamps: { value: NIGHT.lamps.map(l => new THREE.Vector3(l.x, l.y, l.z)) },
    sceneColor: { value: null as THREE.Texture | null }, fogLayer: { value: null as THREE.Texture | null },
    clipPlanes: { value: new THREE.Vector2() },
  };
  private readonly post = new THREE.Scene();
  private readonly postCamera = new THREE.Camera();
  private readonly volume = this.material(fogFragment, false);
  private readonly composite = this.material(compositeFragment, true);
  private readonly triangle = new THREE.Mesh(new THREE.BufferGeometry(), this.volume);
  private targets?: ReturnType<typeof makeTargets>;
  private byteOnly = false;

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

  update(seconds: number) {
    const u = this.uniforms;
    u.fogTime.value += seconds;
    u.wind.value.set(settings.wind[0], settings.wind[1]).normalize();
    u.speed.value = settings.speed;
    u.roll.value = settings.roll;
    u.ground.value = settings.ground;
    u.height.value = Math.max(.05, settings.height);
    u.density.value = settings.density;
    u.edgeFade.value = settings.edgeFade;
    u.steps.value = Math.max(1, Math.round(settings.steps));
    u.fogColor.value.set(settings.color);
  }

  private ensureTargets(renderer: THREE.WebGLRenderer) {
    const {x: w, y: h} = renderer.getDrawingBufferSize(this.size);
    const fw = Math.max(1, Math.floor(w*settings.resolutionScale));
    const fh = Math.max(1, Math.floor(h*settings.resolutionScale));
    const current = this.targets;
    if (current?.scene.width === w && current.scene.height === h && current.fog.width === fw && current.fog.height === fh) return current;
    this.releaseTargets();
    const gl = renderer.getContext();
    const halfFloat = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
    let type: THREE.TextureDataType = !this.byteOnly && halfFloat
      ? THREE.HalfFloatType : THREE.UnsignedByteType;
    for (;;) {
      const targets = makeTargets(w, h, fw, fh, type);
      this.targets = targets;
      const complete = [targets.scene, targets.fog].every(target => {
        renderer.setRenderTarget(target);
        return gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      });
      if (complete) {
        this.uniforms.sceneDepth.value = targets.scene.depthTexture;
        this.uniforms.sceneColor.value = targets.scene.texture;
        this.uniforms.fogLayer.value = targets.fog.texture;
        return targets;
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
    const t = this.targets;
    return { time: this.uniforms.fogTime.value, steps: this.uniforms.steps.value,
      height: settings.height, density: settings.density, speed: settings.speed, color: settings.color,
      format: t ? (t.scene.texture.type === THREE.HalfFloatType ? 'RGBA16F' : 'RGBA8') : null,
      resolution: t && [t.fog.width, t.fog.height], sceneResolution: t && [t.scene.width, t.scene.height],
      coverage: { center: this.center.toArray(), halfSize: this.halfSize.toArray(), edgeFade: settings.edgeFade } };
  }

  private releaseTargets() {
    this.targets?.scene.dispose(); // r172 also releases its owned depth texture.
    this.targets?.fog.dispose();
    this.targets = undefined;
    this.uniforms.sceneDepth.value = this.uniforms.sceneColor.value = this.uniforms.fogLayer.value = null;
  }

  dispose() {
    this.releaseTargets();
    this.uniforms.noiseField.value?.dispose();
    this.uniforms.noiseField.value = null;
    this.volume.dispose();
    this.composite.dispose();
    this.triangle.geometry.dispose();
    this.post.clear();
  }
}
