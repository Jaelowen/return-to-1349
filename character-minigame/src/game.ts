// 适配层加载顺序：必须先加载 polyfill，再加载 wechat-game 适配器，随后立即安装可控小游戏图片补丁
import '@minisheep/mini-program-polyfill-core/wechat-polyfill';
import '@minisheep/three-platform-adapter/wechat-game';
import { wechatGame } from '@minisheep/three-platform-adapter/wechat-game';
import { installMinigameImagePatch } from './helpers/minigame-image-patch';

installMinigameImagePatch();

import * as THREE from './helpers/three-setup';
import { LocalFileCache } from './helpers/local-file-cache';
import { RoamStage, type MinigameTouchPayload } from './roam/roam-stage';
import { VideoCutsceneStage } from './video/video-cutscene-stage';
import { OverlayHud } from './hud/overlay-hud';
import { HUD_COPY, type HudViewState } from './hud/hud-layout';
import { GameApp } from './game/game-app';
import { SaveStore, type SaveSlotId, type SaveSlotWriteInput } from './game/save-store';
import { registerTitleScreen, getRegisteredTitleScreen } from './game/title-slot';
import { TitleScreen } from './title/title-screen';

const handle = wechatGame.useCanvas();
const winInfo = wx.getWindowInfo();
let curWidth = Math.max(1, winInfo.windowWidth);
let curHeight = Math.max(1, winInfo.windowHeight);
const dpr = Math.min(winInfo.pixelRatio || 1, 1.5);

// 保持 alpha: true 以支持 wx.createVideo({ underGameView: true }) 透出；
// 视频播放时透明清屏 setClearColor(0x000000, 0)，非视频阶段恢复不透明清屏 setClearColor(0x000000, 1)。
const renderer = new THREE.WebGLRenderer({
  canvas: handle.canvas,
  antialias: true,
  alpha: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(dpr);
renderer.setSize(curWidth, curHeight, false);

const sharedCache = new LocalFileCache();
const saveStore = new SaveStore();
const defaultTitleScreen = new TitleScreen({
  width: curWidth,
  height: curHeight,
  saveStore,
  logoPath: 'static/wenjue-game-logo.png',
});
registerTitleScreen(defaultTitleScreen);

const overlayHud = new OverlayHud({
  width: curWidth,
  height: curHeight,
  pixelRatio: dpr,
  logoPath: 'static/return-to-1349-logo.png',
});

let lastReportAt = 0;
let lastCmdCheckAt = 0;

function listResidualPartFiles(): string[] {
  const fs = wx.getFileSystemManager();
  const root = wx.env?.USER_DATA_PATH || '';
  if (!root) return [];
  const parts: string[] = [];
  for (const dir of ['assets', 'audio', 'video'] as const) {
    const fullDir = `${root}/${dir}`;
    try {
      const files = fs.readdirSync(fullDir);
      for (const name of files) {
        if (name.endsWith('.part')) parts.push(`${dir}/${name}`);
      }
    } catch {
      // 目录尚未创建时忽略
    }
  }
  return parts;
}

const app = new GameApp({
  renderer,
  cache: sharedCache,
  hud: overlayHud,
  saveStore,
  width: curWidth,
  height: curHeight,
  createVideoStage: cb =>
    new VideoCutsceneStage({
      renderer,
      cache: sharedCache,
      onProgress: p => {
        console.info(`[Phase4 Video] ${p.percent}% ${p.stage} · ${p.detail}`);
        cb.onProgress(p);
      },
      onPlay: kind => {
        console.info(`[Phase4 Video] playing: ${kind} (underGameView=true)`);
        cb.onPlay(kind);
        persistReport();
      },
      onComplete: (kind, reason) => {
        console.info(`[Phase4 Video] complete: kind=${kind}, reason=${reason}`);
        cb.onComplete(kind, reason);
        persistReport();
      },
      onError: (kind, message) => {
        console.error(`[Phase4 Video] error (${kind}):`, message);
        cb.onError(kind, message);
        persistReport();
      },
    }),
  createRoamStage: cb =>
    new RoamStage({
      renderer,
      cache: sharedCache,
      onProgress: p => {
        console.info(`[Phase4 Roam] ${p.percent}% ${p.stage} · ${p.detail}`);
        cb.onProgress(p);
      },
      onZoneChange: zone => {
        console.info('[Phase4 Roam] zone:', zone);
        cb.onZoneChange(zone);
        persistReport();
      },
      onFps: fps => {
        cb.onFps(fps);
      },
      onSaveTrigger: reason => {
        cb.onSaveTrigger?.(reason);
      },
      onError: message => {
        console.error('[Phase4 Roam] error:', message);
        cb.onError(message);
        persistReport();
      },
    }),
  onRoamReady: roam => {
    const r = roam.report() as {
      streetLoaded?: boolean;
      cathedralLoaded?: boolean;
      characterLoaded?: boolean;
      characterStats?: { meshes?: number; skinnedMeshes?: number; bones?: number };
      glError?: number;
    };
    console.info(
      `[Phase4 Roam] ready: street=${r.streetLoaded}, cathedral=${r.cathedralLoaded}, ` +
        `character=${r.characterLoaded} (meshes=${r.characterStats?.meshes}, skinned=${r.characterStats?.skinnedMeshes}, bones=${r.characterStats?.bones}), ` +
        `glError=${r.glError}`,
    );
    persistReport();
  },
  onStateChange: (next, prev) => {
    console.info(`[Phase4 App] mode: ${prev} -> ${next}`);
    persistReport();
  },
});

function buildReport() {
  const gl = renderer.getContext();
  return {
    ...app.report(),
    glError: gl.getError(),
    isWebGL2: renderer.capabilities.isWebGL2,
    cache: {
      video: sharedCache.report('video'),
      assets: sharedCache.report('assets'),
      audio: sharedCache.report('audio'),
    },
    partFiles: listResidualPartFiles(),
  };
}

function persistReport(): void {
  try {
    const fs = wx.getFileSystemManager();
    fs.writeFileSync(
      `${wx.env.USER_DATA_PATH}/phase4-report.json`,
      JSON.stringify(buildReport()),
      'utf8',
    );
  } catch {
    // 忽略诊断快照落盘异常
  }
}

interface ValidationCommand {
  action?: string;
  hud?: Partial<HudViewState>;
  fadeAlpha?: number;
  buttonId?: string;
  x?: number;
  y?: number;
  dx?: number;
  dy?: number;
  steps?: number;
  time?: number;
  saves?: Array<{ slotId: SaveSlotId; data: SaveSlotWriteInput }>;
}

function consumeValidationCommand(): ValidationCommand | null {
  const fs = wx.getFileSystemManager();
  const cmdPath = `${wx.env.USER_DATA_PATH}/phase4-cmd.json`;
  let raw = '';
  try {
    raw = fs.readFileSync(cmdPath, 'utf8') as string;
    fs.unlinkSync(cmdPath);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ValidationCommand;
  } catch (err) {
    console.warn('[Phase4 cmd parse]', err);
    return null;
  }
}

function teleportToCathedralAltar(): boolean {
  const roam = app.activeRoamStage as RoamStage | null;
  if (!roam?.isReady) return false;
  const runtime = roam.runtime;
  runtime.cathedral.setDoorMode('always-open');
  runtime.cathedral.setAllStarLightsNormalized(1);
  const targetX = 0;
  const targetZ = -71.2;
  const targetY = runtime.controller.world.ground(targetX, targetZ, 3.0) ?? 1.12;
  runtime.controller.position.set(targetX, targetY, targetZ);
  runtime.controller.heading = 0;
  runtime.controller.yaw = 0;
  runtime.controller.pitch = 0.08;
  runtime.controller.input.clear();
  runtime.tick(0.016);
  roam.renderOnce();
  return true;
}

function synthesizeTap(x: number, y: number, identifier = 401): void {
  const touch = { identifier, clientX: x, clientY: y };
  app.handleTouch('touchstart', { touches: [touch], changedTouches: [touch] });
  app.handleTouch('touchend', { touches: [], changedTouches: [touch] });
}

function executeValidationCommand(cmd: ValidationCommand): boolean {
  if (cmd.action === 'preview-hud') {
    app.previewNonVideoHud(
      cmd.hud ?? {
        mode: 'LOADING',
        loadingTitle: HUD_COPY.loadingOpeningTitle,
        loadingDetail: HUD_COPY.loadingOpeningDetail,
        loadingPercent: 64,
      },
      cmd.fadeAlpha ?? 0,
    );
    app.stepFrame(16);
    persistReport();
    return true;
  }
  if (cmd.action === 'enter-roam') {
    app.enterRoamDirectly();
    persistReport();
    return true;
  }
  if (cmd.action === 'teleport-altar') {
    teleportToCathedralAltar();
    app.stepFrame(16);
    persistReport();
    return true;
  }
  if (cmd.action === 'show-ending-still') {
    app.enterEndingStillDirectly();
    app.stepFrame(16);
    persistReport();
    return true;
  }
  if (cmd.action === 'tap-button' && cmd.buttonId) {
    const btn = overlayHud.buttons.find(b => b.id === cmd.buttonId);
    if (btn) {
      synthesizeTap(btn.rect.x + btn.rect.width * 0.5, btn.rect.y + btn.rect.height * 0.5);
    }
    app.stepFrame(16);
    persistReport();
    return true;
  }
  if (cmd.action === 'drag-on-button' && cmd.buttonId) {
    const btn = overlayHud.buttons.find(b => b.id === cmd.buttonId);
    if (btn) {
      const sx = btn.rect.x + btn.rect.width * 0.5;
      const sy = btn.rect.y + btn.rect.height * 0.5;
      const dx = cmd.dx ?? 120;
      const dy = cmd.dy ?? -30;
      const id = 409;
      app.handleTouch('touchstart', {
        touches: [{ identifier: id, clientX: sx, clientY: sy }],
        changedTouches: [{ identifier: id, clientX: sx, clientY: sy }],
      });
      app.handleTouch('touchmove', {
        touches: [{ identifier: id, clientX: sx + dx, clientY: sy + dy }],
        changedTouches: [{ identifier: id, clientX: sx + dx, clientY: sy + dy }],
      });
      app.handleTouch('touchend', {
        touches: [],
        changedTouches: [{ identifier: id, clientX: sx + dx, clientY: sy + dy }],
      });
    }
    app.stepFrame(16);
    persistReport();
    return true;
  }
  if (cmd.action === 'step-fade') {
    for (let i = 0; i < 12; i++) app.stepFrame(50);
    persistReport();
    return true;
  }
  if (cmd.action === 'skip-video') {
    app.videoStage.skip();
    persistReport();
    return true;
  }
  if (cmd.action === 'seek-video') {
    app.videoStage.seek(cmd.time ?? 0);
    persistReport();
    return true;
  }
  if (cmd.action === 'seed-saves') {
    saveStore.clearAll();
    if (Array.isArray(cmd.saves)) {
      for (const item of cmd.saves) {
        saveStore.saveSlot(item.slotId, item.data);
      }
    }
    overlayHud.invalidateTitle();
    app.stepFrame(16);
    persistReport();
    return true;
  }
  if (cmd.action === 'clear-saves') {
    saveStore.clearAll();
    overlayHud.invalidateTitle();
    app.stepFrame(16);
    persistReport();
    return true;
  }
  if (cmd.action === 'swipe-bg') {
    const sx = cmd.x ?? Math.round(curWidth * 0.25);
    const sy = cmd.y ?? Math.round(curHeight * 0.45);
    const dx = cmd.dx ?? Math.round(curWidth * 0.48);
    const dy = cmd.dy ?? -24;
    const steps = Math.max(2, Math.min(20, Math.round(cmd.steps ?? 8)));
    const id = 418;
    app.handleTouch('touchstart', {
      touches: [{ identifier: id, clientX: sx, clientY: sy }],
      changedTouches: [{ identifier: id, clientX: sx, clientY: sy }],
    });
    app.stepFrame(16);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const cx = sx + dx * t;
      const cy = sy + dy * t;
      app.handleTouch('touchmove', {
        touches: [{ identifier: id, clientX: cx, clientY: cy }],
        changedTouches: [{ identifier: id, clientX: cx, clientY: cy }],
      });
      app.stepFrame(16);
    }
    app.handleTouch('touchend', {
      touches: [],
      changedTouches: [{ identifier: id, clientX: sx + dx, clientY: sy + dy }],
    });
    app.stepFrame(16);
    persistReport();
    return true;
  }
  if (cmd.action === 'report') {
    persistReport();
    return true;
  }
  return false;
}

// 全局防穿透触摸分发
wx.onTouchStart(e => app.handleTouch('touchstart', e as unknown as MinigameTouchPayload));
wx.onTouchMove(e => app.handleTouch('touchmove', e as unknown as MinigameTouchPayload));
wx.onTouchEnd(e => app.handleTouch('touchend', e as unknown as MinigameTouchPayload));
wx.onTouchCancel(e => app.handleTouch('touchcancel', e as unknown as MinigameTouchPayload));

// 统一生命周期托管
wx.onHide(() => app.onHide());
wx.onShow(() => app.onShow());
wx.onWindowResize(res => {
  handle.recomputeSize();
  curWidth = Math.max(1, res.windowWidth);
  curHeight = Math.max(1, res.windowHeight);
  app.resize(curWidth, curHeight, Math.min(wx.getWindowInfo().pixelRatio || 1, 1.5));
});

// 驱动主循环（严格遵循 useFrame 传入 deltaMs 的实证语义）
handle.useFrame((rawDeltaMs: number) => {
  app.stepFrame(rawDeltaMs);

  const now = Date.now();
  if (now - lastReportAt >= 1200) {
    lastReportAt = now;
    persistReport();
  }
  if (now - lastCmdCheckAt >= 250) {
    lastCmdCheckAt = now;
    const cmd = consumeValidationCommand();
    if (cmd) executeValidationCommand(cmd);
  }
});

// 挂载调试与可插拔主标题接口
(globalThis as Record<string, unknown>).__GAME__ = {
  get mode() {
    return app.currentMode;
  },
  report: () => buildReport(),
  registerTitleScreen,
  getRegisteredTitleScreen,
  skipVideo: () => app.videoStage.skip(),
  seekVideo: (seconds: number) => app.videoStage.seek(seconds),
  toggleCathedralDoors: () => app.activeRoamStage?.toggleCathedralDoors() ?? false,
};

// 正常冷启动直接进入 GameApp.start()；仅当显式存在验证指令文件时响应指令
const bootCmd = consumeValidationCommand();
if (bootCmd && executeValidationCommand(bootCmd)) {
  // Boot validation command handled cleanly without altering normal startup path.
} else {
  app.start();
}
