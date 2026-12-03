import type * as THREE from '../helpers/three-setup';
import { MODEL_ASSETS } from '../assets/model-assets';
import { VIDEO_ASSETS, type VideoAsset } from '../assets/video-assets';
import {
  LocalFileCache,
  type LocalCacheAsset,
  type LocalCacheDir,
} from '../helpers/local-file-cache';

export type CutsceneKind = 'opening' | 'ending';
export type CutsceneEndReason = 'ended' | 'skipped' | 'error';

export interface VideoCutsceneProgress {
  stage: string;
  detail: string;
  percent: number;
}

export interface PreheatItem {
  readonly id: string;
  readonly dir: LocalCacheDir;
  readonly asset: LocalCacheAsset;
}

export interface PreheatCacheLike {
  ensureLocalPath(
    asset: LocalCacheAsset,
    dir: LocalCacheDir,
    onProgress?: (progress: number) => void,
  ): Promise<string>;
  dispose(): void;
}

export interface VideoInstanceLike {
  src: string;
  x: number;
  y: number;
  width: number;
  height: number;
  play(): Promise<unknown> | void;
  pause(): Promise<unknown> | void;
  stop(): Promise<unknown> | void;
  seek(time: number): Promise<unknown> | void;
  destroy(): void;
  onPlay(cb: () => void): void;
  offPlay?(cb?: () => void): void;
  onPause?(cb: () => void): void;
  offPause?(cb?: () => void): void;
  onEnded(cb: () => void): void;
  offEnded?(cb?: () => void): void;
  onError(cb: (err: unknown) => void): void;
  offError?(cb?: (err: unknown) => void): void;
  onTimeUpdate?(cb: (res: { position?: number; duration?: number }) => void): void;
  offTimeUpdate?(cb?: (res: { position?: number; duration?: number }) => void): void;
  onWaiting?(cb: () => void): void;
  offWaiting?(cb?: () => void): void;
}

export interface VideoCutsceneStageOptions {
  renderer: Pick<THREE.WebGLRenderer, 'setRenderTarget' | 'setClearColor' | 'clear'>;
  cache: Pick<LocalFileCache, 'ensureLocalPath' | 'report'>;
  createVideo?: (options: WechatMinigame.CreateVideoOption) => VideoInstanceLike;
  createPreheatCache?: () => PreheatCacheLike;
  preheatQueue?: ReadonlyArray<PreheatItem>;
  assets?: Record<CutsceneKind, VideoAsset>;
  onProgress?: (progress: VideoCutsceneProgress) => void;
  onPlay?: (kind: CutsceneKind) => void;
  onComplete?: (kind: CutsceneKind, reason: CutsceneEndReason) => void;
  onError?: (kind: CutsceneKind, message: string) => void;
}

export interface PreheatReport {
  active: boolean;
  aborted: boolean;
  started: string[];
  completed: string[];
  failed: { id: string; error: string }[];
  current: string | null;
}

export interface VideoCutsceneReport {
  kind: CutsceneKind | null;
  state: 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error';
  localPath: string;
  hasVideoInstance: boolean;
  underGameView: boolean;
  playStarted: boolean;
  position: number;
  duration: number;
  error: string;
  preheat: PreheatReport;
}

/**
 * Exact OP background serial preheat order specified for Return to 1349:
 * saint-samuel-cathedral -> ending-cg-1349 -> audrey-walk-variants -> backlund-street
 */
export function createDefaultOpeningPreheatQueue(): PreheatItem[] {
  return [
    { id: MODEL_ASSETS.cathedral.id, dir: 'assets', asset: MODEL_ASSETS.cathedral },
    { id: VIDEO_ASSETS.ending.id, dir: 'video', asset: VIDEO_ASSETS.ending },
    { id: MODEL_ASSETS.character.id, dir: 'assets', asset: MODEL_ASSETS.character },
    { id: MODEL_ASSETS.street.id, dir: 'assets', asset: MODEL_ASSETS.street },
  ];
}

function errorText(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === 'object') {
    const rec = err as Record<string, unknown>;
    if (typeof rec.errMsg === 'string') return rec.errMsg;
    if (typeof rec.message === 'string') return rec.message;
    try {
      return JSON.stringify(err);
    } catch {
      return Object.prototype.toString.call(err);
    }
  }
  return String(err);
}

/**
 * WeChat Minigame native video cutscene stage using `wx.createVideo({ underGameView: true })`.
 * - Downloads and MD5-verifies OP/Ending 720p MP4s via `LocalFileCache` into `USER_DATA_PATH/video/`.
 * - Clears the shared alpha:true WebGL2 main canvas transparently while active so the underlying video shows through.
 * - After OP starts playing, serially preheats cathedral -> ending CG -> audrey -> street in the background.
 * - On end, skip, or leave: aborts preheat & cleans `.part` first, then removes listeners and calls
 *   `video.stop()` + `video.destroy()` to release native video resources completely.
 */
export class VideoCutsceneStage {
  private readonly renderer: Pick<THREE.WebGLRenderer, 'setRenderTarget' | 'setClearColor' | 'clear'>;
  private readonly cache: Pick<LocalFileCache, 'ensureLocalPath' | 'report'>;
  private readonly createVideoFn: (options: WechatMinigame.CreateVideoOption) => VideoInstanceLike;
  private readonly createPreheatCache: () => PreheatCacheLike;
  private readonly preheatQueue: ReadonlyArray<PreheatItem>;
  private readonly assets: Record<CutsceneKind, VideoAsset>;
  private readonly onProgress?: (progress: VideoCutsceneProgress) => void;
  private readonly onPlay?: (kind: CutsceneKind) => void;
  private readonly onComplete?: (kind: CutsceneKind, reason: CutsceneEndReason) => void;
  private readonly onError?: (kind: CutsceneKind, message: string) => void;

  private width = 1;
  private height = 1;
  private kind: CutsceneKind | null = null;
  private state: VideoCutsceneReport['state'] = 'idle';
  private localPath = '';
  private video: VideoInstanceLike | null = null;
  private playStarted = false;
  private position = 0;
  private duration = 0;
  private error = '';
  private sessionId = 0;
  private pausedByHost = false;
  private disposed = false;

  // Bound video listener refs for clean off*() removal before stop/destroy
  private boundOnPlay?: () => void;
  private boundOnPause?: () => void;
  private boundOnEnded?: () => void;
  private boundOnError?: (err: unknown) => void;
  private boundOnTimeUpdate?: (res: { position?: number; duration?: number }) => void;

  // Isolated serial background preheat state (separate LocalFileCache so aborting preheat
  // immediately cancels active DownloadTask + unlinks `.part` without affecting sharedCache).
  private preheatCache: PreheatCacheLike | null = null;
  private preheatToken = 0;
  private preheatActive = false;
  private preheatAborted = false;
  private preheatStarted: string[] = [];
  private preheatCompleted: string[] = [];
  private preheatFailed: { id: string; error: string }[] = [];
  private preheatCurrent: string | null = null;

  constructor(options: VideoCutsceneStageOptions) {
    this.renderer = options.renderer;
    this.cache = options.cache;
    this.createVideoFn =
      options.createVideo ??
      (opts => wx.createVideo(opts) as unknown as VideoInstanceLike);
    this.createPreheatCache = options.createPreheatCache ?? (() => new LocalFileCache());
    this.preheatQueue = options.preheatQueue ?? createDefaultOpeningPreheatQueue();
    this.assets = options.assets ?? VIDEO_ASSETS;
    this.onProgress = options.onProgress;
    this.onPlay = options.onPlay;
    this.onComplete = options.onComplete;
    this.onError = options.onError;
  }

  get activeKind(): CutsceneKind | null {
    return this.kind;
  }

  get currentState(): VideoCutsceneReport['state'] {
    return this.state;
  }

  get isActive(): boolean {
    return this.state === 'loading' || this.state === 'playing' || this.state === 'paused';
  }

  get hasVideoInstance(): boolean {
    return this.video !== null;
  }

  async play(kind: CutsceneKind, width: number, height: number): Promise<void> {
    if (this.disposed) return;

    // Cleanly release any prior active video/preheat session first.
    this.teardownCurrentSession();

    const session = ++this.sessionId;
    const asset = this.assets[kind];
    this.kind = kind;
    this.state = 'loading';
    this.localPath = '';
    this.playStarted = false;
    this.position = 0;
    this.duration = asset.duration;
    this.error = '';
    this.pausedByHost = false;
    this.width = Math.max(1, Math.round(width));
    this.height = Math.max(1, Math.round(height));

    const stageLabel = kind === 'opening' ? '正在步入 1349 年末的雨夜' : '浓雾散尽之时';
    const initialDetail = kind === 'opening' ? '准备开场影像 · 首次加载将缓存至本地' : '准备终章影像';
    this.emitProgress(stageLabel, initialDetail, 0);

    try {
      const localPath = await this.cache.ensureLocalPath(asset, 'video', percent => {
        if (this.disposed || this.sessionId !== session) return;
        this.emitProgress(
          stageLabel,
          percent < 100 ? `下载并校验影像 ${percent}%` : (kind === 'opening' ? '即将开启梦境' : '即将步入终章'),
          percent,
        );
      });

      if (this.disposed || this.sessionId !== session) return;
      this.localPath = localPath;
      this.emitProgress(stageLabel, kind === 'opening' ? '即将开启梦境' : '即将步入终章', 100);

      // Clear main WebGL2 canvas transparently before mounting underGameView video.
      this.clearCanvasTransparent();

      const video = this.createVideoFn({
        src: localPath,
        x: 0,
        y: 0,
        width: this.width,
        height: this.height,
        underGameView: true,
        controls: false,
        showCenterPlayBtn: false,
        showProgress: false,
        showProgressInControlMode: false,
        enableProgressGesture: false,
        enablePlayGesture: false,
        autoplay: true,
        loop: false,
        muted: false,
        obeyMuteSwitch: false,
        objectFit: 'contain',
        backgroundColor: '#000000',
      });

      if (this.disposed || this.sessionId !== session) {
        this.destroyVideoInstance(video);
        return;
      }

      this.video = video;
      this.state = 'playing';
      this.bindVideoListeners(video, kind, session);

      // Explicitly invoke play() alongside autoplay: true (safe no-op if already playing).
      try {
        const res = video.play();
        if (res && typeof (res as Promise<unknown>).catch === 'function') {
          (res as Promise<unknown>).catch(() => {
            // Autoplay rejections can be retried via retryPlay() on tap.
          });
        }
      } catch {
        // Ignore synchronous play() exceptions; onError / retryPlay handles recovery.
      }
    } catch (err) {
      if (this.disposed || this.sessionId !== session) return;
      const msg = errorText(err);
      this.error = msg;
      this.state = 'error';
      this.teardownCurrentSession();
      this.onError?.(kind, msg);
      this.onComplete?.(kind, 'error');
    }
  }

  /** Clear the main WebGL2 canvas with alpha=0 so the underGameView video is visible underneath. */
  clearCanvasTransparent(): void {
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear(true, true, true);
  }

  /** Restore opaque clear before handing the shared WebGL2 canvas back to ROAM. */
  restoreOpaqueClear(): void {
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(0x000000, 1);
  }

  /** Skip the currently active cutscene (works both during loading and during playback). */
  skip(): boolean {
    if (!this.isActive || !this.kind) return false;
    const finishedKind = this.kind;
    this.sessionId++;
    this.teardownCurrentSession();
    this.state = 'ended';
    this.kind = null;
    this.restoreOpaqueClear();
    this.onComplete?.(finishedKind, 'skipped');
    return true;
  }

  /** Retry play if autoplay was paused/blocked by the host environment. */
  retryPlay(): void {
    if (!this.video || this.disposed) return;
    try {
      const res = this.video.play();
      if (res && typeof (res as Promise<unknown>).catch === 'function') {
        (res as Promise<unknown>).catch(() => {});
      }
    } catch {
      // ignore
    }
  }

  /** Seek current playback position (used by verification/debug helpers). */
  seek(seconds: number): boolean {
    if (!this.video || this.disposed || this.state !== 'playing') return false;
    const target = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
    try {
      const res = this.video.seek(target);
      if (res && typeof (res as Promise<unknown>).catch === 'function') {
        (res as Promise<unknown>).catch(() => {});
      }
      return true;
    } catch {
      return false;
    }
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, Math.round(width));
    this.height = Math.max(1, Math.round(height));
    if (this.video) {
      this.video.x = 0;
      this.video.y = 0;
      this.video.width = this.width;
      this.video.height = this.height;
    }
  }

  pause(): void {
    if (this.disposed || !this.isActive) return;
    this.pausedByHost = true;
    if (this.video && this.state === 'playing') {
      this.state = 'paused';
      try {
        const res = this.video.pause();
        if (res && typeof (res as Promise<unknown>).catch === 'function') {
          (res as Promise<unknown>).catch(() => {});
        }
      } catch {
        // ignore
      }
    }
  }

  resume(): void {
    if (this.disposed || !this.pausedByHost) return;
    this.pausedByHost = false;
    if (this.video && this.state === 'paused') {
      this.state = 'playing';
      this.retryPlay();
    }
  }

  /** Abort background preheat immediately and release any in-flight `.part` files. */
  abortPreheat(): void {
    this.preheatToken++;
    if (this.preheatActive) {
      this.preheatAborted = true;
    }
    this.preheatActive = false;
    this.preheatCurrent = null;
    if (this.preheatCache) {
      const cacheToDispose = this.preheatCache;
      this.preheatCache = null;
      try {
        cacheToDispose.dispose();
      } catch {
        // ignore cleanup errors
      }
    }
  }

  /** Stop and completely release current video + preheat without emitting onComplete. */
  stopAndRelease(): void {
    this.sessionId++;
    this.teardownCurrentSession();
    this.kind = null;
    this.state = 'idle';
    this.restoreOpaqueClear();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopAndRelease();
  }

  report(): VideoCutsceneReport {
    return {
      kind: this.kind,
      state: this.state,
      localPath: this.localPath,
      hasVideoInstance: this.video !== null,
      underGameView: true,
      playStarted: this.playStarted,
      position: +this.position.toFixed(2),
      duration: +this.duration.toFixed(2),
      error: this.error,
      preheat: {
        active: this.preheatActive,
        aborted: this.preheatAborted,
        started: [...this.preheatStarted],
        completed: [...this.preheatCompleted],
        failed: this.preheatFailed.map(f => ({ ...f })),
        current: this.preheatCurrent,
      },
    };
  }

  private emitProgress(stage: string, detail: string, percent: number): void {
    this.onProgress?.({
      stage,
      detail,
      percent: Math.max(0, Math.min(100, Math.round(percent))),
    });
  }

  private bindVideoListeners(video: VideoInstanceLike, kind: CutsceneKind, session: number): void {
    this.boundOnPlay = () => {
      if (this.disposed || this.sessionId !== session) return;
      const firstPlay = !this.playStarted;
      this.playStarted = true;
      this.state = 'playing';
      if (firstPlay) {
        this.onPlay?.(kind);
        // Start serial background preheat only after Opening CG actually begins playing.
        if (kind === 'opening') {
          this.startOpeningSerialPreheat();
        }
      }
    };

    this.boundOnPause = () => {
      if (this.disposed || this.sessionId !== session) return;
      if (this.state === 'playing') {
        this.state = 'paused';
      }
    };

    this.boundOnEnded = () => {
      if (this.disposed || this.sessionId !== session) return;
      this.sessionId++;
      this.teardownCurrentSession();
      this.state = 'ended';
      this.kind = null;
      this.restoreOpaqueClear();
      this.onComplete?.(kind, 'ended');
    };

    this.boundOnError = (err: unknown) => {
      if (this.disposed || this.sessionId !== session) return;
      const msg = errorText(err);
      this.error = msg;
      this.sessionId++;
      this.teardownCurrentSession();
      this.state = 'error';
      this.kind = null;
      this.restoreOpaqueClear();
      this.onError?.(kind, msg);
      this.onComplete?.(kind, 'error');
    };

    this.boundOnTimeUpdate = res => {
      if (this.disposed || this.sessionId !== session) return;
      if (typeof res?.position === 'number' && Number.isFinite(res.position)) {
        this.position = res.position;
      }
      if (typeof res?.duration === 'number' && Number.isFinite(res.duration) && res.duration > 0) {
        this.duration = res.duration;
      }
    };

    video.onPlay(this.boundOnPlay);
    video.onPause?.(this.boundOnPause);
    video.onEnded(this.boundOnEnded);
    video.onError(this.boundOnError);
    video.onTimeUpdate?.(this.boundOnTimeUpdate);
  }

  private unbindVideoListeners(video: VideoInstanceLike): void {
    try {
      if (this.boundOnPlay) video.offPlay?.(this.boundOnPlay);
      if (this.boundOnPause) video.offPause?.(this.boundOnPause);
      if (this.boundOnEnded) video.offEnded?.(this.boundOnEnded);
      if (this.boundOnError) video.offError?.(this.boundOnError);
      if (this.boundOnTimeUpdate) video.offTimeUpdate?.(this.boundOnTimeUpdate);
    } catch {
      // ignore listener removal failures on partial mocks
    }
    this.boundOnPlay = undefined;
    this.boundOnPause = undefined;
    this.boundOnEnded = undefined;
    this.boundOnError = undefined;
    this.boundOnTimeUpdate = undefined;
  }

  private destroyVideoInstance(video: VideoInstanceLike): void {
    try {
      const stopResult = video.stop();
      if (stopResult && typeof (stopResult as Promise<unknown>).catch === 'function') {
        (stopResult as Promise<unknown>).catch(() => {});
      }
    } catch {
      // ignore stop errors prior to destroy
    }
    try {
      video.destroy();
    } catch {
      // ignore destroy errors
    }
  }

  /**
   * Required teardown order:
   * 1) Abort background preheat & clean up `.part` files first;
   * 2) Unregister all video event listeners;
   * 3) Call `video.stop()` + `video.destroy()` to fully release the native video view.
   */
  private teardownCurrentSession(): void {
    this.abortPreheat();

    const activeVideo = this.video;
    this.video = null;
    if (activeVideo) {
      this.unbindVideoListeners(activeVideo);
      this.destroyVideoInstance(activeVideo);
    }
  }

  private startOpeningSerialPreheat(): void {
    this.abortPreheat();
    if (this.disposed || this.preheatQueue.length === 0) return;

    const token = ++this.preheatToken;
    const cache = this.createPreheatCache();
    this.preheatCache = cache;
    this.preheatActive = true;
    this.preheatAborted = false;
    this.preheatStarted = [];
    this.preheatCompleted = [];
    this.preheatFailed = [];
    this.preheatCurrent = null;

    void (async () => {
      for (const item of this.preheatQueue) {
        if (this.disposed || this.preheatToken !== token) return;
        this.preheatCurrent = item.id;
        this.preheatStarted.push(item.id);
        try {
          await cache.ensureLocalPath(item.asset, item.dir);
          if (this.disposed || this.preheatToken !== token) return;
          this.preheatCompleted.push(item.id);
        } catch (err) {
          if (this.disposed || this.preheatToken !== token) return;
          this.preheatFailed.push({ id: item.id, error: errorText(err) });
        }
      }
      if (this.preheatToken === token) {
        this.preheatCurrent = null;
        this.preheatActive = false;
      }
    })();
  }
}
