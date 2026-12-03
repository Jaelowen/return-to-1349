import type * as THREE from '../helpers/three-setup';
import type { LocalFileCache } from '../helpers/local-file-cache';
import type {
  MinigameTouchPayload,
  RoamProgress,
  RoamZoneUpdate,
  SaveTriggerReason,
} from '../roam/roam-stage';
import type {
  CutsceneEndReason,
  CutsceneKind,
  VideoCutsceneProgress,
  VideoCutsceneReport,
} from '../video/video-cutscene-stage';
import {
  HUD_COPY,
  type HudButton,
  type HudButtonId,
  type HudViewState,
} from '../hud/hud-layout';
import type { OverlayHudReport } from '../hud/overlay-hud';
import {
  SaveStore,
  type SaveSlotId,
  type SaveSlotRecord,
  type WorldSnapshot,
} from './save-store';
import {
  getRegisteredTitleScreen,
  type TitleScreenProvider,
  type TitleSlotActions,
} from './title-slot';
import { TouchRouter, type TouchEventType } from './touch-router';

export type GameMode = 'TITLE' | 'OPENING_CG' | 'ROAM' | 'ENDING_CG' | 'ENDING_STILL';

export const FADE_IN_MS = 450;
export const FADE_OUT_MS = 350;
export const AUTOPLAY_STALL_HINT_MS = 2200;

export interface HudLike {
  readonly buttons: ReadonlyArray<HudButton>;
  readonly currentState: Readonly<HudViewState>;
  readonly currentFadeAlpha: number;
  setTitleProvider(provider: TitleScreenProvider | null): void;
  invalidateTitle?(): void;
  setState(patch: Partial<HudViewState>): void;
  setPressedButton(buttonId: HudButtonId | null): void;
  setFadeAlpha(alpha: number): void;
  resize(width: number, height: number, pixelRatio?: number): void;
  render(renderer: Pick<THREE.WebGLRenderer, 'setRenderTarget' | 'autoClear' | 'clearDepth' | 'render'>): void;
  report(): OverlayHudReport;
  dispose(): void;
}

export interface VideoStageLike {
  readonly activeKind: CutsceneKind | null;
  readonly currentState: VideoCutsceneReport['state'];
  readonly isActive: boolean;
  readonly hasVideoInstance: boolean;
  play(kind: CutsceneKind, width: number, height: number): Promise<void>;
  clearCanvasTransparent(): void;
  restoreOpaqueClear(): void;
  skip(): boolean;
  retryPlay(): void;
  seek(seconds: number): boolean;
  resize(width: number, height: number): void;
  pause(): void;
  resume(): void;
  stopAndRelease(): void;
  report(): VideoCutsceneReport;
  dispose(): void;
}

export interface RoamStageLike {
  readonly isReady: boolean;
  readonly isActive: boolean;
  readonly isCutsceneActive?: boolean;
  readonly currentFps: number;
  readonly zoneState: RoamZoneUpdate;
  initialize(width: number, height: number, initialSnapshot?: WorldSnapshot): Promise<void>;
  stepFrame(rawDeltaMs: number): void;
  renderOnce(): void;
  handleTouch(type: TouchEventType, event: MinigameTouchPayload): void;
  resize(width: number, height: number): void;
  resume(): void;
  pause(): void;
  beginEndingTransition(): void;
  cancelEndingTransition(): void;
  exportWorldSnapshot?(): WorldSnapshot;
  applyWorldSnapshot?(snapshot: WorldSnapshot): void;
  toggleCathedralDoors(): boolean;
  report(): Record<string, unknown>;
  dispose(): void;
}

export interface VideoStageFactoryCallbacks {
  onProgress: (progress: VideoCutsceneProgress) => void;
  onPlay: (kind: CutsceneKind) => void;
  onComplete: (kind: CutsceneKind, reason: CutsceneEndReason) => void;
  onError: (kind: CutsceneKind, message: string) => void;
}

export interface RoamStageFactoryCallbacks {
  onProgress: (progress: RoamProgress) => void;
  onZoneChange: (zone: RoamZoneUpdate) => void;
  onFps: (fps: number) => void;
  onSaveTrigger?: (reason: SaveTriggerReason) => void;
  onError: (message: string) => void;
}

export interface GameAppOptions {
  renderer: Pick<
    THREE.WebGLRenderer,
    'setRenderTarget' | 'setClearColor' | 'clear' | 'setSize' | 'autoClear' | 'clearDepth' | 'render'
  >;
  cache: Pick<LocalFileCache, 'report'>;
  hud: HudLike;
  saveStore?: SaveStore;
  width: number;
  height: number;
  createVideoStage: (cb: VideoStageFactoryCallbacks) => VideoStageLike;
  createRoamStage: (cb: RoamStageFactoryCallbacks) => RoamStageLike;
  getTitleScreen?: () => TitleScreenProvider | null;
  onStateChange?: (mode: GameMode, prevMode: GameMode) => void;
  onRoamReady?: (roam: RoamStageLike) => void;
  onCutsceneComplete?: (kind: CutsceneKind, reason: CutsceneEndReason) => void;
  onCutscenePlay?: (kind: CutsceneKind) => void;
  onCutsceneError?: (kind: CutsceneKind, message: string) => void;
}

interface FadeTransition {
  from: number;
  to: number;
  durationMs: number;
  elapsedMs: number;
  onDone?: () => void;
}

export interface GameAppReport {
  mode: GameMode;
  subState: 'normal' | 'loading' | 'cg-error' | 'preview';
  activeSlotId: SaveSlotId | null;
  pausedByHide: boolean;
  fading: boolean;
  fadeAlpha: number;
  hasTitleScreen: boolean;
  hasRoamInstance: boolean;
  roamReady: boolean;
  roamActive: boolean;
  viewport: { width: number; height: number };
  hud: OverlayHudReport;
  title: Record<string, unknown> | null;
  video: VideoCutsceneReport;
  lastCutsceneSummary: { kind: CutsceneKind; reason: CutsceneEndReason; at: number } | null;
  roam: Record<string, unknown> | null;
}

/**
 * Top-level single-entry state machine for Return to 1349 WeChat Minigame.
 * Orchestrates:
 *   TITLE (optional pluggable slot) -> OPENING_CG -> ROAM -> ENDING_CG (keeps ROAM alive) -> ENDING_STILL
 *   - "留在梦中": resumes live ROAM at the exact altar pose without reloading GLBs.
 *   - "再入旧梦": thoroughly disposes ROAM and restarts OPENING_CG (hitting local sandbox cache).
 *   - "返回标题": shown only when an external TitleScreen is registered via `title-slot.ts`.
 */
export class GameApp {
  private readonly renderer: GameAppOptions['renderer'];
  private readonly hud: HudLike;
  readonly saveStore: SaveStore;
  private readonly createRoamStageFn: (cb: RoamStageFactoryCallbacks) => RoamStageLike;
  private readonly getTitleScreenFn: () => TitleScreenProvider | null;
  private readonly onStateChange?: (mode: GameMode, prevMode: GameMode) => void;
  private readonly onRoamReadyCb?: (roam: RoamStageLike) => void;
  private readonly onCutsceneCompleteCb?: (kind: CutsceneKind, reason: CutsceneEndReason) => void;
  private readonly onCutscenePlayCb?: (kind: CutsceneKind) => void;
  private readonly onCutsceneErrorCb?: (kind: CutsceneKind, message: string) => void;

  readonly videoStage: VideoStageLike;
  readonly touchRouter: TouchRouter;

  private width: number;
  private height: number;
  private mode: GameMode = 'OPENING_CG';
  private subState: GameAppReport['subState'] = 'normal';
  private pausedByHide = false;
  private disposed = false;

  private roamStage: RoamStageLike | null = null;
  private roamReadyNotified = false;
  private roamLoadSession = 0;

  private cgPlayWaitMs = 0;
  private cgWaitingForPlay = false;
  private cgErrorKind: CutsceneKind | null = null;
  private lastCutsceneSummary: { kind: CutsceneKind; reason: CutsceneEndReason; at: number } | null = null;

  private fade: FadeTransition | null = null;
  private activeTitleProvider: TitleScreenProvider | null = null;
  private activeSlotId: SaveSlotId | null = null;
  private pendingSnapshot: SaveSlotRecord | null = null;

  constructor(options: GameAppOptions) {
    this.renderer = options.renderer;
    this.hud = options.hud;
    this.saveStore = options.saveStore ?? new SaveStore();
    this.width = Math.max(1, Math.round(options.width));
    this.height = Math.max(1, Math.round(options.height));
    this.createRoamStageFn = options.createRoamStage;
    this.getTitleScreenFn = options.getTitleScreen ?? getRegisteredTitleScreen;
    this.onStateChange = options.onStateChange;
    this.onRoamReadyCb = options.onRoamReady;
    this.onCutsceneCompleteCb = options.onCutsceneComplete;
    this.onCutscenePlayCb = options.onCutscenePlay;
    this.onCutsceneErrorCb = options.onCutsceneError;

    this.videoStage = options.createVideoStage({
      onProgress: progress => this.handleVideoProgress(progress),
      onPlay: kind => this.handleVideoPlay(kind),
      onComplete: (kind, reason) => this.handleVideoComplete(kind, reason),
      onError: (kind, message) => this.handleVideoError(kind, message),
    });

    this.touchRouter = new TouchRouter({
      getButtons: () => this.hud.buttons,
      isInputBlocked: () => this.isInputBlocked(),
      canForwardToRoam: () => this.canForwardTouchToRoam(),
      onButtonPressChange: btnId => this.hud.setPressedButton(btnId),
      onButtonTap: btnId => this.handleHudButtonTap(btnId),
      onBackgroundTap: () => this.handleBackgroundTap(),
      onBackgroundTouch: (type, x, y) => this.handleBackgroundTouch(type, x, y),
      onRoamTouch: (type, payload) => {
        if (this.mode === 'ROAM' && this.roamStage?.isReady) {
          this.roamStage.handleTouch(type, payload);
        }
      },
    });
  }

  get currentMode(): GameMode {
    return this.mode;
  }

  get currentSubState(): GameAppReport['subState'] {
    return this.subState;
  }

  get activeRoamStage(): RoamStageLike | null {
    return this.roamStage;
  }

  get isFading(): boolean {
    return this.fade !== null;
  }

  get currentSlotId(): SaveSlotId | null {
    return this.activeSlotId;
  }

  private createTitleActions(): TitleSlotActions {
    return {
      startGame: () => this.enterOpeningCutscene(),
      startNewSlot: slotId => this.startNewGameInSlot(slotId),
      loadSlot: slotId => this.loadExistingSlot(slotId),
      invalidateHud: () => {
        this.hud.invalidateTitle?.();
      },
    };
  }

  private persistActiveSlot(_reason: SaveTriggerReason, overrides?: { endingReached?: boolean }): void {
    if (this.activeSlotId === null) return;
    const existing = this.saveStore.getSlot(this.activeSlotId);

    if (this.roamStage?.isReady && typeof this.roamStage.exportWorldSnapshot === 'function') {
      const snap = this.roamStage.exportWorldSnapshot();
      const safePose =
        this.roamStage.isCutsceneActive && existing?.pose ? existing.pose : snap.pose;
      this.saveStore.saveSlot(this.activeSlotId, {
        savedAt: Date.now(),
        pose: safePose,
        heardClues: snap.heardClues,
        stormCompleted: snap.stormCompleted,
        cathedralUnlocked: snap.cathedralUnlocked,
        openingSeen: true,
        endingReached: overrides?.endingReached ?? existing?.endingReached ?? false,
      });
      return;
    }

    if (overrides?.endingReached && existing) {
      this.saveStore.markEndingReached(this.activeSlotId);
    }
  }

  private startNewGameInSlot(slotId: SaveSlotId): void {
    if (this.disposed || this.fade !== null) return;
    this.activeSlotId = slotId;
    this.pendingSnapshot = null;
    this.saveStore.deleteSlot(slotId);
    this.touchRouter.reset();
    this.startFade(0, 1, FADE_IN_MS, () => {
      if (this.disposed) return;
      this.enterOpeningCutscene();
    });
  }

  private loadExistingSlot(slotId: SaveSlotId): void {
    if (this.disposed || this.fade !== null) return;
    const record = this.saveStore.getSlot(slotId);
    if (!record) {
      this.startNewGameInSlot(slotId);
      return;
    }
    this.activeSlotId = slotId;
    this.pendingSnapshot = record;
    this.touchRouter.reset();
    this.startFade(0, 1, FADE_IN_MS, () => {
      if (this.disposed) return;
      this.enterRoamWithSnapshot(record);
    });
  }

  enterRoamWithSnapshot(record: SaveSlotRecord): void {
    if (this.disposed) return;
    this.activeSlotId = record.slotId;
    this.pendingSnapshot = record;
    this.videoStage.stopAndRelease();
    this.disposeRoamStage();
    this.enterRoamFromOpening();
  }

  /** Cold-start entry: enters TITLE if an external TitleScreen is registered, else straight into OPENING_CG. */
  start(): void {
    if (this.disposed) return;
    const provider = this.getTitleScreenFn();
    if (provider) {
      this.enterTitle(provider);
    } else {
      this.enterOpeningCutscene();
    }
  }

  /**
   * Non-video HUD preview helper for automated simulator inspection (does NOT create wx.createVideo).
   */
  previewNonVideoHud(patch: Partial<HudViewState>, fadeAlpha = 0): void {
    if (this.disposed) return;
    this.fade = null;
    this.cgWaitingForPlay = false;
    this.cgErrorKind = null;
    this.subState = 'preview';
    this.touchRouter.reset();
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.clear(true, true, true);
    this.hud.setFadeAlpha(fadeAlpha);
    this.hud.setState({
      pressedButtonId: null,
      ...patch,
    });
  }

  /** Enter ROAM directly without playing Opening CG (used by non-video simulator checks or skip). */
  enterRoamDirectly(): void {
    if (this.disposed) return;
    this.videoStage.stopAndRelease();
    this.enterRoamFromOpening();
  }

  /** Enter ENDING_STILL directly without playing Ending CG (used by non-video simulator checks). */
  enterEndingStillDirectly(): void {
    if (this.disposed) return;
    if (this.roamStage?.isReady) {
      this.roamStage.beginEndingTransition();
      this.roamStage.pause();
    }
    this.videoStage.stopAndRelease();
    this.enterEndingStill(false);
  }

  private setMode(next: GameMode): void {
    const prev = this.mode;
    this.mode = next;
    if (prev !== next) {
      if (prev === 'TITLE') {
        this.activeTitleProvider?.onLeave?.();
        this.activeTitleProvider = null;
        this.hud.setTitleProvider(null);
      }
      this.onStateChange?.(next, prev);
    }
  }

  private isInputBlocked(): boolean {
    if (this.disposed || this.pausedByHide) return true;
    if (this.fade !== null) return true;
    if (this.hud.currentState.mode === 'LOADING' || this.hud.currentState.mode === 'NONE') {
      return true;
    }
    return false;
  }

  private canForwardTouchToRoam(): boolean {
    return (
      this.mode === 'ROAM' &&
      this.subState === 'normal' &&
      this.fade === null &&
      this.hud.currentState.mode === 'ROAM' &&
      Boolean(this.roamStage?.isReady && this.roamStage?.isActive)
    );
  }

  private startFade(from: number, to: number, durationMs: number, onDone?: () => void): void {
    this.touchRouter.reset();
    this.hud.setFadeAlpha(from);
    if (durationMs <= 0) {
      this.fade = null;
      this.hud.setFadeAlpha(to);
      onDone?.();
      return;
    }
    this.fade = {
      from,
      to,
      durationMs,
      elapsedMs: 0,
      onDone,
    };
  }

  private enterTitle(provider: TitleScreenProvider): void {
    this.fade = null;
    this.touchRouter.reset();
    this.videoStage.stopAndRelease();
    this.disposeRoamStage();
    this.cgWaitingForPlay = false;
    this.cgErrorKind = null;
    this.subState = 'normal';

    this.activeTitleProvider = provider;
    provider.resize?.(this.width, this.height);
    provider.onEnter?.(this.createTitleActions());
    this.hud.setTitleProvider(provider);
    this.setMode('TITLE');
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(0x000000, 1);
    this.hud.setFadeAlpha(0);
    this.hud.setState({
      mode: 'TITLE',
      pressedButtonId: null,
      showAltarPrompt: false,
      showReturnTitle: false,
    });
  }

  private enterOpeningCutscene(): void {
    this.fade = null;
    this.touchRouter.reset();
    this.cgPlayWaitMs = 0;
    this.cgWaitingForPlay = false;
    this.cgErrorKind = null;
    this.subState = 'loading';
    this.setMode('OPENING_CG');
    this.hud.setFadeAlpha(0);
    this.hud.setState({
      mode: 'LOADING',
      loadingTitle: HUD_COPY.loadingOpeningTitle,
      loadingDetail: HUD_COPY.loadingOpeningDetail,
      loadingPercent: 0,
      showSkip: false,
      showTapContinue: false,
      showAltarPrompt: false,
      showReturnTitle: false,
      pressedButtonId: null,
    });
    void this.videoStage.play('opening', this.width, this.height);
  }

  private beginEndingFromAltar(): void {
    if (this.mode !== 'ROAM' || !this.roamStage?.isReady || this.fade !== null) return;
    this.roamStage.beginEndingTransition();
    this.touchRouter.reset();
    this.startFade(0, 1, FADE_IN_MS, () => {
      if (this.disposed) return;
      this.roamStage?.pause();
      this.enterEndingCutscene();
    });
  }

  private enterEndingCutscene(): void {
    this.fade = null;
    this.touchRouter.reset();
    this.cgPlayWaitMs = 0;
    this.cgWaitingForPlay = false;
    this.cgErrorKind = null;
    this.subState = 'loading';
    this.setMode('ENDING_CG');
    // LOADING HUD draws a solid black backdrop, so drop the fade veil cleanly behind it.
    this.hud.setFadeAlpha(0);
    this.hud.setState({
      mode: 'LOADING',
      loadingTitle: HUD_COPY.loadingEndingTitle,
      loadingDetail: HUD_COPY.loadingEndingDetail,
      loadingPercent: 0,
      showSkip: false,
      showTapContinue: false,
      showAltarPrompt: false,
      showReturnTitle: false,
      pressedButtonId: null,
    });
    void this.videoStage.play('ending', this.width, this.height);
  }

  private enterRoamFromOpening(): void {
    this.fade = null;
    this.touchRouter.reset();
    this.cgWaitingForPlay = false;
    this.cgErrorKind = null;
    this.setMode('ROAM');
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(0x000000, 1);

    if (!this.roamStage) {
      this.subState = 'loading';
      this.roamReadyNotified = false;
      const loadSession = ++this.roamLoadSession;
      this.hud.setFadeAlpha(0);
      this.hud.setState({
        mode: 'LOADING',
        loadingTitle: '正在重构雾夜街巷',
        loadingDetail: '加载雨夜天空与体积雾',
        loadingPercent: 0,
        showAltarPrompt: false,
        showReturnTitle: false,
        pressedButtonId: null,
      });

      const stage = this.createRoamStageFn({
        onProgress: p => {
          if (this.disposed || this.roamLoadSession !== loadSession || this.mode !== 'ROAM') return;
          if (!stage.isReady) {
            this.hud.setState({
              mode: 'LOADING',
              loadingTitle: p.stage,
              loadingDetail: p.detail,
              loadingPercent: p.percent,
            });
          }
        },
        onZoneChange: zone => {
          if (this.disposed || this.roamLoadSession !== loadSession) return;
          if (this.mode === 'ROAM' && this.subState === 'normal') {
            this.hud.setState({ showAltarPrompt: zone.nearAltar });
          }
        },
        onFps: fps => {
          if (this.disposed || this.roamLoadSession !== loadSession) return;
          if (this.mode === 'ROAM' && this.subState === 'normal') {
            this.hud.setState({ fps });
          }
        },
        onSaveTrigger: reason => {
          if (this.disposed || this.roamLoadSession !== loadSession) return;
          this.persistActiveSlot(reason);
        },
        onError: message => {
          if (this.disposed || this.roamLoadSession !== loadSession) return;
          this.hud.setState({
            mode: 'LOADING',
            loadingTitle: '雾夜街巷加载受阻',
            loadingDetail: message.slice(0, 48),
            loadingPercent: 0,
          });
        },
      });
      this.roamStage = stage;
      const initialSnapshot = this.pendingSnapshot
        ? {
            pose: this.pendingSnapshot.pose,
            heardClues: [...this.pendingSnapshot.heardClues],
            stormCompleted: this.pendingSnapshot.stormCompleted,
            cathedralUnlocked: this.pendingSnapshot.cathedralUnlocked,
          }
        : undefined;
      void stage.initialize(this.width, this.height, initialSnapshot).then(() => {
        if (this.disposed || this.roamLoadSession !== loadSession || !stage.isReady) return;
        this.onRoamStageReady(stage);
      });
    } else if (this.roamStage.isReady) {
      this.subState = 'normal';
      this.roamStage.cancelEndingTransition();
      this.roamStage.resize(this.width, this.height);
      this.roamStage.resume();
      this.hud.setState({
        mode: 'ROAM',
        fps: this.roamStage.currentFps,
        showAltarPrompt: this.roamStage.zoneState.nearAltar,
        showReturnTitle: false,
        pressedButtonId: null,
      });
      this.startFade(1, 0, FADE_OUT_MS);
    }
  }

  private onRoamStageReady(stage: RoamStageLike): void {
    if (this.mode !== 'ROAM') return;
    this.pendingSnapshot = null;
    this.subState = 'normal';
    this.persistActiveSlot('ready');
    this.hud.setState({
      mode: 'ROAM',
      fps: stage.currentFps,
      showAltarPrompt: stage.zoneState.nearAltar,
      showReturnTitle: false,
      pressedButtonId: null,
    });
    this.startFade(1, 0, FADE_OUT_MS);
    if (!this.roamReadyNotified) {
      this.roamReadyNotified = true;
      this.onRoamReadyCb?.(stage);
    }
  }

  private enterEndingStill(withFadeReveal = true): void {
    this.fade = null;
    this.touchRouter.reset();
    this.cgWaitingForPlay = false;
    this.cgErrorKind = null;
    this.subState = 'normal';
    this.setMode('ENDING_STILL');
    this.persistActiveSlot('ending', { endingReached: true });
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(0x000000, 1);

    const hasTitle = this.getTitleScreenFn() !== null;
    this.hud.setState({
      mode: 'ENDING_STILL',
      showAltarPrompt: false,
      showSkip: false,
      showTapContinue: false,
      showReturnTitle: hasTitle,
      pressedButtonId: null,
    });
    if (withFadeReveal) {
      this.startFade(1, 0, FADE_OUT_MS);
    } else {
      this.hud.setFadeAlpha(0);
    }
  }

  private stayInDream(): void {
    if (this.mode !== 'ENDING_STILL' || this.fade !== null) return;
    this.touchRouter.reset();
    if (this.roamStage?.isReady) {
      this.subState = 'normal';
      this.setMode('ROAM');
      this.renderer.setRenderTarget(null);
      this.renderer.setClearColor(0x000000, 1);
      this.roamStage.cancelEndingTransition();
      this.roamStage.resize(this.width, this.height);
      this.roamStage.resume();
      this.hud.setState({
        mode: 'ROAM',
        fps: this.roamStage.currentFps,
        showAltarPrompt: this.roamStage.zoneState.nearAltar,
        showReturnTitle: false,
        pressedButtonId: null,
      });
      this.startFade(1, 0, FADE_OUT_MS);
    } else {
      this.enterRoamFromOpening();
    }
  }

  private reenterOldDream(): void {
    if (this.mode !== 'ENDING_STILL' || this.fade !== null) return;
    this.touchRouter.reset();
    if (this.activeSlotId !== null) {
      this.saveStore.deleteSlot(this.activeSlotId);
      this.pendingSnapshot = null;
    }
    this.startFade(0, 1, FADE_IN_MS, () => {
      if (this.disposed) return;
      this.videoStage.stopAndRelease();
      this.disposeRoamStage();
      this.enterOpeningCutscene();
    });
  }

  private returnToTitle(): void {
    const provider = this.getTitleScreenFn();
    if (!provider || this.fade !== null) return;
    this.persistActiveSlot(
      'return-title',
      this.mode === 'ENDING_STILL' ? { endingReached: true } : undefined,
    );
    this.touchRouter.reset();
    this.startFade(0, 1, FADE_IN_MS, () => {
      if (this.disposed) return;
      this.videoStage.stopAndRelease();
      this.disposeRoamStage();
      this.enterTitle(provider);
    });
  }

  private disposeRoamStage(): void {
    this.roamLoadSession++;
    this.roamReadyNotified = false;
    if (this.roamStage) {
      const stage = this.roamStage;
      this.roamStage = null;
      stage.dispose();
    }
  }

  private handleVideoProgress(progress: VideoCutsceneProgress): void {
    if (this.disposed) return;
    if (this.mode !== 'OPENING_CG' && this.mode !== 'ENDING_CG') return;
    if (this.subState === 'cg-error') return;

    if (progress.percent < 100) {
      this.hud.setState({
        mode: 'LOADING',
        loadingTitle: progress.stage,
        loadingDetail: progress.detail,
        loadingPercent: progress.percent,
      });
    } else {
      // Video file ready and native video mounting -> switch to transparent CG_PLAYING HUD
      // with top-left "跳过" immediately visible while waiting for onPlay.
      this.subState = 'normal';
      this.cgPlayWaitMs = 0;
      this.cgWaitingForPlay = true;
      this.hud.setState({
        mode: 'CG_PLAYING',
        showSkip: true,
        showTapContinue: false,
        pressedButtonId: null,
      });
    }
  }

  private handleVideoPlay(kind: CutsceneKind): void {
    if (this.disposed) return;
    if (this.mode !== 'OPENING_CG' && this.mode !== 'ENDING_CG') return;
    this.subState = 'normal';
    this.cgWaitingForPlay = false;
    this.cgPlayWaitMs = 0;
    this.cgErrorKind = null;
    this.hud.setFadeAlpha(0);
    this.hud.setState({
      mode: 'CG_PLAYING',
      showSkip: true,
      showTapContinue: false,
      pressedButtonId: null,
    });
    this.onCutscenePlayCb?.(kind);
  }

  private handleVideoError(kind: CutsceneKind, message: string): void {
    if (this.disposed) return;
    this.onCutsceneErrorCb?.(kind, message);
  }

  private handleVideoComplete(kind: CutsceneKind, reason: CutsceneEndReason): void {
    if (this.disposed) return;
    this.lastCutsceneSummary = { kind, reason, at: Date.now() };
    this.cgWaitingForPlay = false;
    this.cgPlayWaitMs = 0;
    this.onCutsceneCompleteCb?.(kind, reason);

    if (reason === 'error') {
      this.subState = 'cg-error';
      this.cgErrorKind = kind;
      this.touchRouter.reset();
      this.renderer.setRenderTarget(null);
      this.renderer.setClearColor(0x000000, 1);
      this.hud.setFadeAlpha(0);
      this.hud.setState({
        mode: 'CG_ERROR',
        cgErrorMessage: HUD_COPY.cgErrorFallback,
        showSkip: false,
        showTapContinue: false,
        pressedButtonId: null,
      });
      return;
    }

    if (kind === 'opening') {
      this.enterRoamFromOpening();
    } else {
      this.enterEndingStill(true);
    }
  }

  private handleHudButtonTap(buttonId: HudButtonId): void {
    if (this.disposed || this.isInputBlocked()) return;

    if (this.mode === 'TITLE' && this.activeTitleProvider) {
      this.activeTitleProvider.onButtonTap(buttonId, this.createTitleActions());
      return;
    }

    switch (buttonId) {
      case 'skip':
        if (this.mode === 'OPENING_CG' || this.mode === 'ENDING_CG') {
          this.videoStage.skip();
        }
        break;
      case 'tap-continue':
        if (this.mode === 'OPENING_CG' || this.mode === 'ENDING_CG') {
          this.videoStage.retryPlay();
        }
        break;
      case 'retry-video':
        if (this.subState === 'cg-error' && this.cgErrorKind) {
          const retryKind = this.cgErrorKind;
          if (retryKind === 'opening') this.enterOpeningCutscene();
          else this.enterEndingCutscene();
        }
        break;
      case 'skip-video-error':
        if (this.subState === 'cg-error' && this.cgErrorKind) {
          const skippedKind = this.cgErrorKind;
          this.cgErrorKind = null;
          if (skippedKind === 'opening') this.enterRoamFromOpening();
          else this.enterEndingStill(true);
        }
        break;
      case 'gaze-altar':
        this.beginEndingFromAltar();
        break;
      case 'stay-dream':
        this.stayInDream();
        break;
      case 'reenter-dream':
        this.reenterOldDream();
        break;
      case 'return-title':
        this.returnToTitle();
        break;
      default:
        break;
    }
  }

  private handleBackgroundTap(): void {
    if (this.disposed) return;
    if (
      (this.mode === 'OPENING_CG' || this.mode === 'ENDING_CG') &&
      this.hud.currentState.mode === 'CG_PLAYING'
    ) {
      this.videoStage.retryPlay();
    }
  }

  private handleBackgroundTouch(type: TouchEventType, clientX: number, clientY: number): void {
    if (this.disposed) return;
    if (this.mode === 'TITLE' && this.subState === 'normal') {
      this.activeTitleProvider?.handleBackgroundTouch?.(type, clientX, clientY);
    }
  }

  handleTouch(type: TouchEventType, payload: MinigameTouchPayload): void {
    if (this.disposed) return;
    this.touchRouter.handle(type, payload);
  }

  onHide(): void {
    if (this.disposed) return;
    if (this.mode === 'ROAM' || this.mode === 'ENDING_CG' || this.mode === 'ENDING_STILL') {
      this.persistActiveSlot('hide');
    }
    this.pausedByHide = true;
    this.touchRouter.reset();
    if (this.mode === 'TITLE') {
      this.activeTitleProvider?.onHide?.();
    } else if (this.mode === 'OPENING_CG' || this.mode === 'ENDING_CG') {
      this.videoStage.pause();
    } else if (this.mode === 'ROAM') {
      this.roamStage?.pause();
    }
  }

  onShow(): void {
    if (this.disposed) return;
    this.pausedByHide = false;
    if (this.mode === 'TITLE') {
      this.activeTitleProvider?.onShow?.();
    } else if (this.mode === 'OPENING_CG' || this.mode === 'ENDING_CG') {
      this.videoStage.resume();
    } else if (this.mode === 'ROAM' && this.subState === 'normal') {
      this.roamStage?.resume();
    }
  }

  resize(width: number, height: number, pixelRatio?: number): void {
    if (this.disposed) return;
    this.width = Math.max(1, Math.round(width));
    this.height = Math.max(1, Math.round(height));
    this.renderer.setSize(this.width, this.height, false);
    this.activeTitleProvider?.resize?.(this.width, this.height);
    this.hud.resize(this.width, this.height, pixelRatio);
    this.videoStage.resize(this.width, this.height);
    this.roamStage?.resize(this.width, this.height);
  }

  stepFrame(rawDeltaMs: number): void {
    if (this.disposed || this.pausedByHide) return;
    const dtMs = Number.isFinite(rawDeltaMs) && rawDeltaMs >= 0 ? Math.min(rawDeltaMs, 100) : 16.67;

    // 1. Advance active black veil fade transition
    if (this.fade) {
      this.fade.elapsedMs += dtMs;
      const t = Math.min(1, this.fade.elapsedMs / this.fade.durationMs);
      // Smooth ease-in-out cubic
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const alpha = this.fade.from + (this.fade.to - this.fade.from) * eased;
      this.hud.setFadeAlpha(alpha);
      if (t >= 1) {
        const done = this.fade.onDone;
        this.fade = null;
        this.hud.setFadeAlpha(alpha);
        done?.();
      }
    }

    // 2. Detect stalled/blocked autoplay during CG playback to surface "轻触继续"
    if (
      (this.mode === 'OPENING_CG' || this.mode === 'ENDING_CG') &&
      this.hud.currentState.mode === 'CG_PLAYING'
    ) {
      const hostPaused = this.videoStage.currentState === 'paused' && !this.pausedByHide;
      if (this.cgWaitingForPlay) {
        this.cgPlayWaitMs += dtMs;
      }
      const shouldShowHint = hostPaused || (this.cgWaitingForPlay && this.cgPlayWaitMs >= AUTOPLAY_STALL_HINT_MS);
      if (shouldShowHint && !this.hud.currentState.showTapContinue) {
        this.hud.setState({ showTapContinue: true });
      }
    }

    // 3. Render active visual layer + unified OverlayHud on top
    if (this.subState === 'preview') {
      this.renderer.setRenderTarget(null);
      this.renderer.setClearColor(0x000000, 1);
      this.renderer.clear(true, true, true);
      this.hud.render(this.renderer);
      return;
    }

    if (this.mode === 'OPENING_CG' || this.mode === 'ENDING_CG') {
      if (this.hud.currentState.mode === 'CG_PLAYING') {
        this.videoStage.clearCanvasTransparent();
      } else {
        this.renderer.setRenderTarget(null);
        this.renderer.setClearColor(0x000000, 1);
        this.renderer.clear(true, true, true);
      }
      this.hud.render(this.renderer);
      return;
    }

    if (this.mode === 'ROAM') {
      if (this.roamStage?.isReady && this.subState === 'normal') {
        this.roamStage.stepFrame(dtMs);
      } else {
        this.renderer.setRenderTarget(null);
        this.renderer.setClearColor(0x000000, 1);
        this.renderer.clear(true, true, true);
      }
      this.hud.render(this.renderer);
      return;
    }

    if (this.mode === 'TITLE') {
      this.activeTitleProvider?.stepFrame?.(dtMs);
      if (this.activeTitleProvider?.renderBackground) {
        this.activeTitleProvider.renderBackground(this.renderer);
      } else {
        this.renderer.setRenderTarget(null);
        this.renderer.setClearColor(0x000000, 1);
        this.renderer.clear(true, true, true);
      }
      this.hud.render(this.renderer);
      return;
    }

    // ENDING_STILL: pure black canvas + OverlayHud
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.clear(true, true, true);
    this.hud.render(this.renderer);
  }

  report(): GameAppReport {
    return {
      mode: this.mode,
      subState: this.subState,
      activeSlotId: this.activeSlotId,
      pausedByHide: this.pausedByHide,
      fading: this.fade !== null,
      fadeAlpha: +this.hud.currentFadeAlpha.toFixed(3),
      hasTitleScreen: this.getTitleScreenFn() !== null,
      hasRoamInstance: this.roamStage !== null,
      roamReady: this.roamStage?.isReady ?? false,
      roamActive: this.roamStage?.isActive ?? false,
      viewport: { width: this.width, height: this.height },
      hud: this.hud.report(),
      title: this.activeTitleProvider?.report?.() ?? null,
      video: this.videoStage.report(),
      lastCutsceneSummary: this.lastCutsceneSummary,
      roam: this.roamStage?.report() ?? null,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.fade = null;
    this.touchRouter.reset();
    this.activeTitleProvider?.onLeave?.();
    this.activeTitleProvider?.dispose?.();
    this.activeTitleProvider = null;
    this.videoStage.dispose();
    this.disposeRoamStage();
    this.hud.dispose();
  }
}
