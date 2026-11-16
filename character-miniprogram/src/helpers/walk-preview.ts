import { adapter, type UseCanvasResult } from '@minisheep/three-platform-adapter';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as THREE from './three-setup';
import { WalkCycle, WALK_ORDER } from './walk-cycle';

declare const __WALK_MODEL_URL__: string;
type Probe = { mesh: THREE.SkinnedMesh; index: number; initial: THREE.Vector3; max: number };

/** Native mini-program Canvas renderer. Diagnostics stay on Page.preview.report(). */
export class WalkPreview {
  private canvas?: UseCanvasResult;
  private renderer?: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-2, 2, 1, -1, .01, 100);
  private model?: THREE.Object3D;
  private mixer?: THREE.AnimationMixer;
  private action?: THREE.AnimationAction;
  private actions: Record<string, THREE.AnimationAction> = {};
  private activeClip = '';
  private cycle?: WalkCycle;
  private view: 'threeQuarter' | 'front' | 'side' = 'threeQuarter';
  private frame?: { cancel: () => void };
  private request?: WechatMiniprogram.RequestTask;
  private disposed = false;
  private visible = true;
  private stage = 'Canvas 初始化';
  private error = '';
  private loops = 0;
  private frames = 0;
  private lastStats = 0;
  private height = 1.7;
  private width = 1;
  private probes: Record<string, Probe> = {};
  private skinMeshes: THREE.SkinnedMesh[] = [];
  private stats: Record<string, unknown> = {};

  constructor(private update: (data: Record<string, unknown>) => void) {}

  private setStage(stage: string, detail: string) {
    this.stage = stage;
    console.info('[Audrey Walk]', stage, detail);
    if (!this.disposed) this.update({ stage, detail });
  }

  private fail(error: unknown) {
    if (this.disposed) return;
    this.error = error instanceof Error ? error.message : String(error);
    console.error(`[Audrey Walk] ${this.stage}失败`, this.error);
    this.update({ stage: `${this.stage}失败`, detail: this.error });
    this.pause();
  }

  async initialize(page: WechatMiniprogram.Page.TrivialInstance) {
    try {
      this.canvas = await this.withTimeout(adapter.useCanvas('#audrey-canvas', page), 'Canvas 查询超时', 10000);
      if (this.disposed) return;
      const { canvas } = this.canvas;
      if (!canvas.clientWidth || !canvas.clientHeight) throw new Error('Canvas 尺寸为 0');
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
      this.renderer.setPixelRatio(Math.min(wx.getWindowInfo().pixelRatio, 1.5));
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.1;
      this.renderer.debug.onShaderError = (_gl, _program, vertex, fragment) => {
        const gl = this.renderer!.getContext();
        this.fail(new Error(`蒙皮着色器编译失败: ${gl.getShaderInfoLog(vertex)} ${gl.getShaderInfoLog(fragment)}`));
      };
      this.scene.background = new THREE.Color(0xe9e6df);
      this.scene.add(new THREE.HemisphereLight(0xffffff, 0x777c70, 2.3));
      const key = new THREE.DirectionalLight(0xfff2df, 3.0);
      key.position.set(3, 5, 4);
      const fill = new THREE.DirectionalLight(0xe1edff, 1.4);
      fill.position.set(-3, 2, -1);
      this.scene.add(key, fill);
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0xd7d4ca, roughness: 1 }));
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -.003;
      this.scene.add(floor);
      await this.resize();
      this.renderer.render(this.scene, this.camera);
      this.setStage('GLB 加载', '正在读取本地资源服务中的奥黛丽模型');
      const bytes = await this.loadModel();
      if (this.disposed) return;
      this.setStage('GLB 解析', '正在解析内嵌贴图、骨架与动画');
      const pending = new GLTFLoader().parseAsync(bytes, '');
      // A late parse after navigation still releases its GPU/image resources.
      pending.then(gltf => { if (this.disposed || this.error) this.releaseObject(gltf.scene); }, () => {});
      const gltf = await this.withTimeout(pending, 'GLB 解析超时（请检查内嵌贴图加载）', 45000);
      if (this.disposed) return;
      this.model = gltf.scene;
      this.setStage('骨骼与蒙皮检查', '检查蒙皮、雨伞和三段持伞行走');
      gltf.scene.traverse(object => {
        if ((object as THREE.SkinnedMesh).isSkinnedMesh) {
          const mesh = object as THREE.SkinnedMesh;
          if (!mesh.geometry.getAttribute('skinIndex') || !mesh.geometry.getAttribute('skinWeight')) throw new Error('蒙皮网格缺少 JOINTS / WEIGHTS');
          mesh.frustumCulled = false;
          this.skinMeshes.push(mesh);
        }
      });
      if (!this.skinMeshes.length) throw new Error('GLB 没有 SkinnedMesh');
      const clip = THREE.AnimationClip.findByName(gltf.animations, 'Idle');
      for (const name of ['Idle', ...WALK_ORDER]) {
        if (!THREE.AnimationClip.findByName(gltf.animations, name)) throw new Error(`缺少 ${name} 动作`);
      }
      if (!gltf.scene.getObjectByName('Umbrella_Open')) throw new Error('GLB 缺少独立雨伞物体');
      if (!clip || clip.duration <= 0) throw new Error(`未找到有效 Idle；已有片段: ${gltf.animations.map(c => c.name).join(', ')}`);
      const box = new THREE.Box3().setFromObject(gltf.scene, true);
      const center = box.getCenter(new THREE.Vector3());
      this.height = box.max.y - box.min.y;
      this.width = box.max.x - box.min.x;
      gltf.scene.position.set(-center.x, -box.min.y, -center.z);
      this.scene.add(gltf.scene);
      this.mixer = new THREE.AnimationMixer(gltf.scene);
      for (const c of gltf.animations) this.actions[c.name] = this.mixer.clipAction(c).setLoop(THREE.LoopRepeat, Infinity);
      this.cycle = new WalkCycle(this.mixer, this.actions, name => {
        this.action = this.actions[name]; this.activeClip = name;
        this.update({ activeClip: name });
        this.setStage(`${name} 播放中`, name === 'Idle' ? '站立撑伞' : (({ Walk_Swing: '轻快摆臂', Walk_Lift: '腰前轻提', Walk_Outward: '身侧弧摆' } as Record<string, string>)[name] || name));
      });
      this.cycle.stop(0);
      this.mixer.addEventListener('loop', () => {
        this.loops++;
        if (this.loops <= 2 || this.loops % 10 === 0) console.info('[Audrey Walk] loop', this.loops, JSON.stringify(this.report()));
      });
      this.mixer.update(0);
      this.scene.updateMatrixWorld(true);
      this.skinMeshes.forEach(mesh => mesh.skeleton.update());
      // Fit the evaluated Idle pose: the raised umbrella exceeds the bind-pose bounds.
      const posedBox = new THREE.Box3().setFromObject(gltf.scene, true);
      const posedCenter = posedBox.getCenter(new THREE.Vector3());
      gltf.scene.position.sub(new THREE.Vector3(posedCenter.x, posedBox.min.y, posedCenter.z));
      this.height = posedBox.max.y - posedBox.min.y;
      this.width = posedBox.max.x - posedBox.min.x;
      this.createProbes();
      this.stats = { modelUrl: __WALK_MODEL_URL__, clips: gltf.animations.map(c => c.name), duration: clip.duration, tracks: clip.tracks.length,
        skinMeshes: this.skinMeshes.length, bones: Math.max(...this.skinMeshes.map(m => m.skeleton.bones.length)) };
      this.update({ duration: clip.duration.toFixed(2), skinMeshes: this.stats.skinMeshes, bones: this.stats.bones });
      await this.resize();
      this.update({ activeClip: 'Idle' });
      this.setStage('Idle 播放中', '站立撑伞 · 点击持伞行走开始轮换');
      if (this.visible) this.resume();
    } catch (error) { this.fail(error); }
  }

  playClip(name: 'Idle' | 'Walk') {
    if (!this.cycle || this.disposed) return;
    if (name === 'Walk') this.cycle.start(); else this.cycle.stop();
  }

  setView(view: 'threeQuarter' | 'front' | 'side') { this.view = view; void this.resize(); }

  private loadModel(): Promise<ArrayBuffer> {
    return new Promise((resolve, reject) => {
      this.request = wx.request({
        url: __WALK_MODEL_URL__, responseType: 'arraybuffer', timeout: 30000,
        success: response => {
          if (response.statusCode !== 200) reject(new Error(`GLB HTTP ${response.statusCode}: ${__WALK_MODEL_URL__}`));
          else if (!(response.data instanceof ArrayBuffer)) reject(new Error('GLB 响应不是 ArrayBuffer'));
          else resolve(response.data);
        },
        fail: error => reject(new Error(`${error.errMsg}；请运行 npm run model:serve（${__WALK_MODEL_URL__}）`)),
      });
    });
  }

  private async withTimeout<T>(promise: Promise<T>, message: string, ms: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout>;
    try {
      return await Promise.race([promise, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms); })]);
    } finally { clearTimeout(timer!); }
  }

  private createProbes() {
    for (const [region, prefix] of Object.entries({ leg: 'lowerleg01.L', arm: 'lowerarm01.R', skirt: 'Skirt_00_2' })) {
      let best = -1;
      for (const mesh of this.skinMeshes) {
        const joints = mesh.geometry.getAttribute('skinIndex');
        const weights = mesh.geometry.getAttribute('skinWeight');
        for (let vertex = 0; vertex < joints.count; vertex++) {
          for (let c = 0; c < 4; c++) {
            const weight = weights.getComponent(vertex, c);
            const name = mesh.skeleton.bones[joints.getComponent(vertex, c)]?.name;
            if (weight > best && (name === prefix || name === THREE.PropertyBinding.sanitizeNodeName(prefix))) {
              best = weight;
              this.probes[region] = { mesh, index: vertex, initial: mesh.getVertexPosition(vertex, new THREE.Vector3()), max: 0 };
            }
          }
        }
      }
    }
  }

  private render = (milliseconds: number) => {
    if (!this.visible || this.disposed || !this.mixer || !this.renderer) return;
    try {
      // Adapter useFrame reports milliseconds; AnimationMixer expects seconds.
      this.cycle!.update(Math.min(milliseconds / 1000, .1));
      this.renderer.render(this.scene, this.camera);
      this.frames++;
      for (const probe of Object.values(this.probes)) {
        probe.max = Math.max(probe.max, probe.mesh.getVertexPosition(probe.index, new THREE.Vector3()).distanceTo(probe.initial));
      }
      const now = Date.now();
      if (now - this.lastStats >= 1000) {
        const seconds = (now - this.lastStats) / 1000;
        this.update({ loops: this.cycle?.report().completedCycles || 0, fps: (this.frames / seconds).toFixed(1), skinMotion: `${(Math.max(0, ...Object.values(this.probes).map(p => p.max)) * 100).toFixed(1)} cm` });
        this.lastStats = now;
        this.frames = 0;
      }
    } catch (error) { this.fail(error); }
  };

  resume() {
    this.visible = true;
    if (this.disposed || this.error || !this.mixer || !this.canvas || this.frame) return;
    this.frames = 0;
    this.lastStats = Date.now();
    this.frame = this.canvas.useFrame(this.render);
  }

  pause() { this.visible = false; this.frame?.cancel(); this.frame = undefined; }

  async resize() {
    if (this.disposed || !this.canvas || !this.renderer) return;
    try {
      await this.canvas.recomputeSize();
      if (this.disposed) return;
      const width = this.canvas.canvas.clientWidth;
      const height = this.canvas.canvas.clientHeight;
      if (width <= 0 || height <= 0) throw new Error(`Canvas 尺寸无效: ${width}×${height}`);
      const aspect = width / height;
      const span = Math.max(this.height * 1.35, this.width * 1.6 / aspect);
      this.camera.left = -span * aspect / 2;
      this.camera.right = span * aspect / 2;
      this.camera.top = span / 2;
      this.camera.bottom = -span / 2;
      if (this.view === 'front') this.camera.position.set(0, this.height * .67, this.height * 3);
      else if (this.view === 'side') this.camera.position.set(this.height * 3, this.height * .67, 0);
      else this.camera.position.set(this.height * 1.8, this.height * 1.0, this.height * 2.8);
      this.camera.lookAt(0, this.height * .51, 0);
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(width, height, false);
      this.renderer.render(this.scene, this.camera);
    } catch (error) { this.fail(error); }
  }

  forwardEvent(event: WechatMiniprogram.TouchEvent) { this.canvas?.eventHandler(event); }

  report() {
    const bones = this.skinMeshes[0]?.skeleton.bones || [];
    const position = (name: string) => bones.find(b => b.name === name)?.getWorldPosition(new THREE.Vector3()).toArray();
    return { ...this.stats, cycle: this.cycle?.report(), activeClip: this.activeClip, view: this.view, umbrellaParent: this.model?.getObjectByName('Umbrella_Open')?.parent?.name, stage: this.stage, error: this.error, loops: this.loops, time: this.action?.time,
      mixerTime: this.mixer?.time, visible: this.visible, running: !!this.frame, disposed: this.disposed,
      canvas: this.canvas && [this.canvas.canvas.clientWidth, this.canvas.canvas.clientHeight],
      leftFoot: position('footL') || position('foot.L'), rightFoot: position('footR') || position('foot.R'),
      skinDisplacementMeters: Object.fromEntries(Object.entries(this.probes).map(([name, p]) => [name, p.max])),
      render: this.renderer && { calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles } };
  }

  private releaseObject(root: THREE.Object3D) {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    const skeletons = new Set<THREE.Skeleton>();
    root.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      geometries.add(mesh.geometry);
      (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(material => materials.add(material));
      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) skeletons.add((mesh as THREE.SkinnedMesh).skeleton);
    });
    materials.forEach(material => {
      Object.values(material).forEach(value => { if (value?.isTexture) textures.add(value); });
      material.dispose();
    });
    textures.forEach(texture => { texture.dispose(); (texture.source.data as { close?: () => void } | undefined)?.close?.(); });
    geometries.forEach(geometry => geometry.dispose());
    skeletons.forEach(skeleton => skeleton.dispose());
  }

  dispose() {
    this.disposed = true;
    this.pause();
    this.request?.abort();
    this.mixer?.stopAllAction();
    if (this.model) this.mixer?.uncacheRoot(this.model);
    this.releaseObject(this.scene);
    this.scene.clear();
    this.renderer?.dispose();
    this.renderer?.forceContextLoss();
    this.probes = {};
    this.skinMeshes = [];
    this.model = undefined;
    this.mixer = undefined;
    this.action = undefined;
    this.actions = {};
    this.cycle = undefined;
    this.renderer = undefined;
    this.canvas = undefined;
  }
}
