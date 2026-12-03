import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as THREE from '../helpers/three-setup';
import { MODEL_ASSETS, type ModelAsset } from '../assets/model-assets';
import { LocalFileCache } from '../helpers/local-file-cache';
import { RoamScene, releaseObject } from './roam-scene';
import type { Finger } from './roam-input';
import { RoamAudio } from './roam-audio';
import { SceneAudio } from './scene-audio';
import type { WorldSnapshot } from '../game/save-store';

export type SaveTriggerReason =
  | 'ready'
  | 'clue'
  | 'storm'
  | 'cathedral'
  | 'stop'
  | 'walk-interval'
  | 'hide'
  | 'return-title'
  | 'ending';

export interface RoamProgress {
  stage: string;
  detail: string;
  percent: number;
}

export interface RoamZoneUpdate {
  insideCathedral: boolean;
  nearAltar: boolean;
}

export interface RoamStageOptions {
  renderer: THREE.WebGLRenderer;
  cache?: LocalFileCache;
  onProgress?: (progress: RoamProgress) => void;
  onZoneChange?: (zone: RoamZoneUpdate) => void;
  onFps?: (fps: number) => void;
  onSaveTrigger?: (reason: SaveTriggerReason) => void;
  onError?: (message: string) => void;
}

export interface MinigameTouchPayload {
  touches?: ReadonlyArray<Finger>;
  changedTouches?: ReadonlyArray<Finger>;
}

/**
 * Page-free 3D street & cathedral roaming stage for WeChat Minigame.
 * Owns RoamScene, RoamAudio, SceneAudio and GLB loading without any WXML/Page coupling.
 * Intentionally omits the legacy top-left Logo HUD.
 */
export class RoamStage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly cache: LocalFileCache;
  private readonly ownsCache: boolean;
  private readonly onProgress?: (progress: RoamProgress) => void;
  private readonly onZoneChange?: (zone: RoamZoneUpdate) => void;
  private readonly onFps?: (fps: number) => void;
  private readonly onSaveTrigger?: (reason: SaveTriggerReason) => void;
  private readonly onError?: (message: string) => void;

  readonly runtime = new RoamScene();
  private audio?: RoamAudio;
  private sceneAudio?: SceneAudio;
  private audioError = '';
  private shaderErrors: string[] = [];

  private width = 1;
  private height = 1;
  private disposed = false;
  private active = false;
  private ready = false;
  private inputLocked = false;
  private error = '';

  private frames = 0;
  private fpsFrames = 0;
  private lastFpsAt = Date.now();
  private fps = 0;
  private lastZone: RoamZoneUpdate = { insideCathedral: false, nearAltar: false };
  private lastSaveTriggerAt = 0;
  private continuousWalkMs = 0;
  private wasMoving = false;

  constructor(options: RoamStageOptions) {
    this.renderer = options.renderer;
    this.cache = options.cache ?? new LocalFileCache();
    this.ownsCache = !options.cache;
    this.onProgress = options.onProgress;
    this.onZoneChange = options.onZoneChange;
    this.onFps = options.onFps;
    this.onSaveTrigger = options.onSaveTrigger;
    this.onError = options.onError;
  }

  get isReady(): boolean {
    return this.ready;
  }

  get isActive(): boolean {
    return this.active;
  }

  get lastError(): string {
    return this.error;
  }

  get currentFps(): number {
    return this.fps;
  }

  get zoneState(): RoamZoneUpdate {
    return { ...this.lastZone };
  }

  get isCutsceneActive(): boolean {
    return this.runtime.cutsceneActive;
  }

  async initialize(width: number, height: number, initialSnapshot?: WorldSnapshot): Promise<void> {
    if (this.disposed) return;
    try {
      this.configureRendererOpaque();
      this.renderer.debug.onShaderError = (_gl, _program, vs, fs) => {
        const detail = `ShaderError: vs=${vs ? 'present' : 'null'} fs=${fs ? 'present' : 'null'}`;
        this.shaderErrors.push(detail);
        console.error('[Backlund roam shader]', detail);
        this.fail(new Error('街景或角色着色器编译失败，请查看开发者工具控制台'));
      };

      this.resize(width, height);
      this.emitProgress('正在重构雾夜街巷', '加载雨夜天空与体积雾', 4);
      await this.runtime.loadSky();
      if (this.disposed) return;

      this.emitProgress('正在重构雾夜街巷', '加载雨夜天空与街区灯光', 8);
      const street = await this.loadGlb(MODEL_ASSETS.street, p => {
        this.emitProgress(
          '正在重构雾夜街巷',
          p < 100 ? `加载街区灯光与轮廓 ${p}%` : '解析街巷网格与灯光',
          Math.round(8 + p * 0.5),
        );
      });
      if (this.disposed) return;
      this.runtime.addStreet(street);

      this.emitProgress('正在点亮旧城教堂', '加载厅堂架构与钟声空间', 60);
      const cathedral = await this.loadGlb(MODEL_ASSETS.cathedral, p => {
        this.emitProgress(
          '正在点亮旧城教堂',
          p < 100 ? `加载厅堂架构与钟声空间 ${p}%` : '解析教堂架构与触发区',
          Math.round(60 + p * 0.14),
        );
      });
      if (this.disposed) return;
      this.runtime.addCathedral(cathedral);

      this.emitProgress('正在唤醒执伞旅人', '准备南巷雨夜起点', 75);
      const character = await this.loadGlb(MODEL_ASSETS.character, p => {
        this.emitProgress(
          '正在唤醒执伞旅人',
          p < 100 ? `准备南巷雨夜起点 ${p}%` : '初始化骨骼与步态动作',
          Math.round(75 + p * 0.2),
        );
      });
      if (this.disposed) return;
      this.runtime.addCharacter(character);

      try {
        this.audio = new RoamAudio();
        // Opening weather has fog only: silence rain loops until the 5th-clue storm cutscene brings rain.
        this.audio.setVolumes(0, 0);
      } catch (err) {
        this.audioError = err instanceof Error ? err.message : JSON.stringify(err);
        console.warn('[Backlund audio]', this.audioError);
      }

      try {
        this.sceneAudio = new SceneAudio(true, this.cache);
      } catch (err) {
        console.warn('[Backlund scene audio]', err instanceof Error ? err.message : JSON.stringify(err));
      }

      if (this.disposed) return;
      this.wireRuntimeCallbacks();

      if (initialSnapshot) {
        this.applyWorldSnapshot(initialSnapshot);
      }

      this.ready = true;
      this.emitProgress('循声穿行，直至钟楼尽头', '左侧摇杆移动 · 右侧滑动视角', 100);
      this.configureRendererOpaque();
      this.renderOnce();
      this.resume();
    } catch (err) {
      this.fail(err);
    }
  }

  private configureRendererOpaque(): void {
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    // Restore opaque clear on the shared alpha:true WebGL2 context so skybox, volumetric fog and rain never bleed through.
    this.renderer.setClearColor(0x000000, 1);
  }

  private wireRuntimeCallbacks(): void {
    this.runtime.onFootstep = foot => this.audio?.step(foot);
    this.runtime.onStopped = () => this.audio?.stopSteps();
    this.runtime.onDoorOpenStart = cutscene => this.sceneAudio?.playDoorOpen(cutscene);
    this.runtime.onLockedDoorBump = () => this.sceneAudio?.playLockedDoorBump();
    this.runtime.onAudioFrame = (dt, pos, yaw, zone) =>
      this.sceneAudio?.update(dt, pos, yaw, zone.insideCathedral);
    this.runtime.onStormAudioCue = cue => {
      this.sceneAudio?.playStormTrack(cue);
    };
    this.runtime.onCathedralAudioCue = cue => {
      if (cue === 'H02') this.sceneAudio?.playStarChime();
      else if (cue === 'H03') this.sceneAudio?.playAltarResonance();
    };
    this.runtime.onHallLoopOverride = gain => this.sceneAudio?.setHallLoopOverride(gain);
    this.runtime.onRainVolumes = (street, umbrella) => this.audio?.setVolumes(street, umbrella);
    this.runtime.onCutsceneStateChange = active => this.sceneAudio?.setCluesSuspended(active);
    this.runtime.onStormCompleted = () => {
      this.lastSaveTriggerAt = Date.now();
      this.onSaveTrigger?.('storm');
    };
    this.runtime.onCathedralCompleted = () => {
      this.lastSaveTriggerAt = Date.now();
      this.onSaveTrigger?.('cathedral');
    };

    if (this.sceneAudio) {
      this.sceneAudio.onClueConfirmed = () => {
        this.lastSaveTriggerAt = Date.now();
        this.onSaveTrigger?.('clue');
      };
      this.sceneAudio.onStormCutsceneTrigger = clueId => {
        this.runtime.triggerStormCutscene(clueId);
      };
      this.sceneAudio.onCathedralCutsceneTrigger = clueId => {
        this.runtime.triggerCathedralCutscene(clueId);
      };
    }

    this.runtime.onZoneChange = zone => {
      this.lastZone = { insideCathedral: zone.insideCathedral, nearAltar: zone.nearAltar };
      this.sceneAudio?.setInsideCathedral(zone.insideCathedral);
      this.onZoneChange?.({ ...this.lastZone });
    };
  }

  private emitProgress(stage: string, detail: string, percent: number): void {
    this.onProgress?.({
      stage,
      detail,
      percent: Math.max(0, Math.min(100, Math.round(percent))),
    });
  }

  private loadGlb(asset: ModelAsset, onProgress?: (percent: number) => void): Promise<GLTF> {
    return this.cache.readVerifiedGlb(asset, onProgress).then(bytes => {
      if (this.disposed) throw new Error('场景已释放');
      const pending = new GLTFLoader().parseAsync(bytes, '');
      let expired = false;
      pending.then(
        gltf => {
          if (this.disposed || expired) releaseObject(gltf.scene);
        },
        () => {},
      );
      return this.withTimeout(pending, 'GLB 解析超时', 90000).catch(err => {
        expired = true;
        throw err;
      });
    });
  }

  private async withTimeout<T>(promise: Promise<T>, message: string, ms: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout>;
    try {
      return await Promise.race([
        promise,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(message)), ms);
        }),
      ]);
    } finally {
      clearTimeout(timer!);
    }
  }

  private fail(error: unknown): void {
    if (this.disposed) return;
    this.error = error instanceof Error ? error.message : String(error);
    console.error('[Backlund roam]', this.error);
    this.pause();
    this.onError?.(this.error);
  }

  /** Advance simulation and render one frame. Accepts raw deltaMs from wechatGame.useFrame(). */
  stepFrame(rawDeltaMs: number): void {
    if (!this.active || this.disposed || !this.ready || this.error) return;
    try {
      // Phase 1 proved useFrame passes deltaMs; clamp spikes (e.g. background return) to <= 0.1s.
      const clampedMs = Number.isFinite(rawDeltaMs) && rawDeltaMs >= 0 ? Math.min(rawDeltaMs, 100) : 16.67;
      this.runtime.tick(clampedMs / 1000);
      this.checkMovementAutoSave(clampedMs);
      this.renderOnce();
      this.frames++;
      this.fpsFrames++;
      const now = Date.now();
      if (now - this.lastFpsAt >= 500) {
        this.fps = Math.round((this.fpsFrames * 1000) / Math.max(1, now - this.lastFpsAt));
        this.fpsFrames = 0;
        this.lastFpsAt = now;
        this.onFps?.(this.fps);
      }
    } catch (err) {
      this.fail(err);
    }
  }

  renderOnce(): void {
    if (this.disposed) return;
    this.renderer.setClearColor(0x000000, 1);
    this.runtime.render(this.renderer);
  }

  handleTouch(type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel', event: MinigameTouchPayload): void {
    if (!this.ready || !this.active || this.inputLocked || this.runtime.cutsceneActive) return;
    const toLocal = (t: Finger): Finger => ({
      identifier: t.identifier,
      clientX: t.clientX ?? t.pageX ?? t.x ?? 0,
      clientY: t.clientY ?? t.pageY ?? t.y ?? 0,
    });
    this.runtime.controller.input.handle({
      type,
      touches: Array.from(event.touches ?? []).map(toLocal),
      changedTouches: Array.from(event.changedTouches ?? []).map(toLocal),
    });
  }

  resize(width: number, height: number): void {
    if (this.disposed) return;
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    this.runtime.resize(w, h);
    if (this.ready && this.active) {
      this.renderOnce();
    }
  }

  resume(): void {
    if (this.disposed || this.error || !this.ready) return;
    if (this.active) return;
    this.active = true;
    this.fpsFrames = 0;
    this.lastFpsAt = Date.now();
    this.configureRendererOpaque();
    this.audio?.resume();
    this.sceneAudio?.resume();
    this.renderOnce();
  }

  pause(): void {
    if (this.disposed) return;
    this.active = false;
    this.runtime.suspend();
    this.audio?.pause();
    this.sceneAudio?.pause();
  }

  beginEndingTransition(): void {
    this.inputLocked = true;
    this.runtime.suspend();
    this.sceneAudio?.setHallLoopOverride(0.15);
  }

  cancelEndingTransition(): void {
    this.inputLocked = false;
    this.sceneAudio?.setHallLoopOverride(null);
  }

  private checkMovementAutoSave(dtMs: number): void {
    if (this.runtime.cutsceneActive) {
      this.wasMoving = false;
      this.continuousWalkMs = 0;
      return;
    }
    const movingNow = this.runtime.controller.moving;
    if (movingNow) {
      this.continuousWalkMs += dtMs;
      if (this.continuousWalkMs >= 8000) {
        this.continuousWalkMs = 0;
        this.lastSaveTriggerAt = Date.now();
        this.onSaveTrigger?.('walk-interval');
      }
    } else if (this.wasMoving) {
      this.continuousWalkMs = 0;
      const now = Date.now();
      if (now - this.lastSaveTriggerAt >= 3000) {
        this.lastSaveTriggerAt = now;
        this.onSaveTrigger?.('stop');
      }
    }
    this.wasMoving = movingNow;
  }

  exportWorldSnapshot(): WorldSnapshot {
    const audioProgress = this.sceneAudio?.exportProgress();
    return {
      pose: this.runtime.exportPoseSnapshot(),
      heardClues: audioProgress?.heardClues ?? [],
      stormCompleted: this.runtime.storm.mode === 'rain-only',
      cathedralUnlocked:
        this.runtime.cathedralCutscene.isCompleted ||
        this.runtime.cathedral.report().doorMode === 'always-open',
    };
  }

  applyWorldSnapshot(snapshot: WorldSnapshot): void {
    this.sceneAudio?.restoreProgress({
      heardClues: snapshot.heardClues,
      stormTriggered: snapshot.stormCompleted,
      cathedralTriggered: snapshot.cathedralUnlocked,
    });
    const zone = this.runtime.applyWorldState({
      pose: snapshot.pose,
      stormCompleted: snapshot.stormCompleted,
      cathedralUnlocked: snapshot.cathedralUnlocked,
    });
    this.lastZone = { insideCathedral: zone.insideCathedral, nearAltar: zone.nearAltar };
    this.sceneAudio?.setInsideCathedral(zone.insideCathedral);
    if (!snapshot.stormCompleted) {
      this.audio?.setVolumes(0, 0);
    }
  }

  toggleCathedralDoors(): boolean {
    return this.runtime.toggleCathedralDoors();
  }

  report() {
    const gl = this.renderer.getContext();
    const modelRecords = this.cache.report('assets').items;
    return {
      ...this.runtime.report(),
      audio: this.audio?.report(),
      sceneAudio: this.sceneAudio?.report(),
      audioError: this.audioError,
      error: this.error,
      shaderErrors: [...this.shaderErrors],
      glError: gl.getError(),
      isWebGL2: this.renderer.capabilities.isWebGL2,
      ready: this.ready,
      active: this.active,
      disposed: this.disposed,
      frames: this.frames,
      fps: this.fps,
      hasTopLeftLogo: false,
      zone: { ...this.lastZone },
      modelUrl: MODEL_ASSETS.character.url,
      streetUrl: MODEL_ASSETS.street.url,
      cathedralUrl: MODEL_ASSETS.cathedral.url,
      modelRequests: modelRecords,
      viewport: {
        width: this.width,
        height: this.height,
        cameraAspect: +this.runtime.camera.aspect.toFixed(4),
      },
      render: {
        calls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        programs: this.renderer.info.programs?.length ?? 0,
      },
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.active = false;
    this.runtime.suspend();
    this.audio?.dispose();
    this.audio = undefined;
    this.sceneAudio?.dispose();
    this.sceneAudio = undefined;
    if (this.ownsCache) this.cache.dispose();
    this.runtime.dispose();
  }
}
