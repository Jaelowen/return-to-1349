// 适配层加载顺序：必须先加载 polyfill，再加载 wechat-game 适配器，随后立即安装可控小游戏图片补丁
import '@minisheep/mini-program-polyfill-core/wechat-polyfill';
import '@minisheep/three-platform-adapter/wechat-game';
import { wechatGame } from '@minisheep/three-platform-adapter/wechat-game';
import { installMinigameImagePatch } from './helpers/minigame-image-patch';

installMinigameImagePatch();

import * as THREE from './helpers/three-setup';
import { LocalFileCache } from './helpers/local-file-cache';
import { RoamStage, type MinigameTouchPayload } from './roam/roam-stage';
import { VideoCutsceneStage, type CutsceneEndReason, type CutsceneKind } from './video/video-cutscene-stage';
import { Phase3TempSkipOverlay } from './video/temp-skip-overlay';

type Phase3Mode = 'OPENING_CG' | 'ROAM' | 'ENDING_CG';

const handle = wechatGame.useCanvas();
const winInfo = wx.getWindowInfo();
let curWidth = Math.max(1, winInfo.windowWidth);
let curHeight = Math.max(1, winInfo.windowHeight);
const dpr = Math.min(winInfo.pixelRatio || 1, 1.5);

// 保持 alpha: true 以支持 wx.createVideo({ underGameView: true }) 透出；
// 视频阶段透明清屏 setClearColor(0x000000, 0)，切入 ROAM 时由 RoamStage 恢复不透明清屏 setClearColor(0x000000, 1)。
const renderer = new THREE.WebGLRenderer({
  canvas: handle.canvas,
  antialias: true,
  alpha: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(dpr);
renderer.setSize(curWidth, curHeight, false);

const sharedCache = new LocalFileCache();
const tempSkipOverlay = new Phase3TempSkipOverlay(curWidth, curHeight);

let mode: Phase3Mode = 'OPENING_CG';
let pausedByHide = false;
let loadingShown = false;
let roamStage: RoamStage | null = null;
let roamInitStarted = false;
let readyLogged = false;
let lastReportAt = 0;
let lastCmdCheckAt = 0;
let lastCutsceneSummary: { kind: CutsceneKind; reason: CutsceneEndReason; at: number } | null = null;

function showLightweightLoading(title: string): void {
  try {
    wx.showLoading({ title: title.slice(0, 14), mask: false });
    loadingShown = true;
  } catch {
    // 忽略部分宿主环境提示异常
  }
}

function hideLightweightLoading(): void {
  if (!loadingShown) return;
  loadingShown = false;
  try {
    wx.hideLoading();
  } catch {
    // 忽略隐藏提示异常
  }
}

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

function enterRoamFromOpening(): void {
  hideLightweightLoading();
  mode = 'ROAM';
  renderer.setRenderTarget(null);
  renderer.setClearColor(0x000000, 1);

  if (!roamStage) {
    roamStage = new RoamStage({
      renderer,
      cache: sharedCache,
      onProgress: ({ stage, detail, percent }) => {
        console.info(`[Phase3 Roam] ${percent}% ${stage} · ${detail}`);
        if (percent < 100) {
          showLightweightLoading(`加载中 ${percent}%`);
        } else {
          hideLightweightLoading();
        }
      },
      onZoneChange: zone => {
        console.info('[Phase3 Roam] zone:', zone);
      },
      onError: message => {
        hideLightweightLoading();
        console.error('[Phase3 Roam] error:', message);
      },
    });
  }

  if (!roamInitStarted) {
    roamInitStarted = true;
    void roamStage.initialize(curWidth, curHeight);
  } else if (roamStage.isReady) {
    roamStage.resize(curWidth, curHeight);
    roamStage.resume();
  }
  persistReport();
}

function returnToRoamFromEnding(): void {
  hideLightweightLoading();
  mode = 'ROAM';
  renderer.setRenderTarget(null);
  renderer.setClearColor(0x000000, 1);
  if (roamStage) {
    roamStage.cancelEndingTransition();
    roamStage.resize(curWidth, curHeight);
    roamStage.resume();
  }
  persistReport();
}

function startEndingCutscene(): boolean {
  if (mode !== 'ROAM' || !roamStage?.isReady) return false;
  roamStage.beginEndingTransition();
  roamStage.pause();
  mode = 'ENDING_CG';
  void videoStage.play('ending', curWidth, curHeight);
  persistReport();
  return true;
}

const videoStage = new VideoCutsceneStage({
  renderer,
  cache: sharedCache,
  onProgress: ({ stage, detail, percent }) => {
    console.info(`[Phase3 Video] ${percent}% ${stage} · ${detail}`);
    if (percent < 100) {
      showLightweightLoading(`视频加载 ${percent}%`);
    } else {
      hideLightweightLoading();
    }
  },
  onPlay: kind => {
    hideLightweightLoading();
    console.info(`[Phase3 Video] playing: ${kind} (underGameView=true)`);
    persistReport();
  },
  onComplete: (kind, reason) => {
    hideLightweightLoading();
    lastCutsceneSummary = { kind, reason, at: Date.now() };
    console.info(`[Phase3 Video] complete: kind=${kind}, reason=${reason}`);
    if (kind === 'opening') {
      enterRoamFromOpening();
    } else {
      returnToRoamFromEnding();
    }
  },
  onError: (kind, message) => {
    hideLightweightLoading();
    console.error(`[Phase3 Video] error (${kind}):`, message);
  },
});

function buildReport() {
  const gl = renderer.getContext();
  return {
    mode,
    glError: gl.getError(),
    isWebGL2: renderer.capabilities.isWebGL2,
    viewport: { width: curWidth, height: curHeight },
    video: videoStage.report(),
    lastCutsceneSummary,
    roam: roamStage?.report() ?? null,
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
      `${wx.env.USER_DATA_PATH}/phase3-report.json`,
      JSON.stringify(buildReport()),
      'utf8',
    );
  } catch {
    // 忽略诊断快照落盘异常
  }
}

// 可选：响应微信开发者工具验收脚本通过 USER_DATA_PATH 写入的验证指令（正常游玩不触发）
function pollValidationCommand(): void {
  const fs = wx.getFileSystemManager();
  const cmdPath = `${wx.env.USER_DATA_PATH}/phase3-cmd.json`;
  let raw = '';
  try {
    raw = fs.readFileSync(cmdPath, 'utf8') as string;
    fs.unlinkSync(cmdPath);
  } catch {
    return;
  }
  if (!raw) return;
  try {
    const cmd = JSON.parse(raw) as {
      action?: string;
      time?: number;
      moveX?: number;
      moveY?: number;
      lookDx?: number;
      lookDy?: number;
      steps?: number;
      stepSec?: number;
    };
    if (cmd.action === 'skip-video') {
      videoStage.skip();
      persistReport();
    } else if (cmd.action === 'seek-video') {
      videoStage.seek(cmd.time ?? 0);
      persistReport();
    } else if (cmd.action === 'play-ending') {
      startEndingCutscene();
      persistReport();
    } else if (cmd.action === 'touch-skip') {
      const rect = tempSkipOverlay.buttonRect;
      const touch = { identifier: 301, clientX: rect.x + rect.width * 0.5, clientY: rect.y + rect.height * 0.5 };
      handleGlobalTouch('touchstart', { touches: [touch], changedTouches: [touch] });
      handleGlobalTouch('touchend', { touches: [], changedTouches: [touch] });
      persistReport();
    } else if (cmd.action === 'report') {
      if (mode === 'ROAM' && roamStage?.isReady) roamStage.renderOnce();
      persistReport();
    }
  } catch (err) {
    console.warn('[Phase3 cmd]', err);
  }
}

function handleGlobalTouch(
  type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel',
  payload: MinigameTouchPayload,
): void {
  if (mode === 'OPENING_CG' || mode === 'ENDING_CG') {
    if (type === 'touchstart') {
      const first = payload.changedTouches?.[0] ?? payload.touches?.[0];
      if (first) {
        const x = first.clientX ?? first.pageX ?? first.x ?? 0;
        const y = first.clientY ?? first.pageY ?? first.y ?? 0;
        if (tempSkipOverlay.hitTest(x, y)) {
          videoStage.skip();
        } else {
          videoStage.retryPlay();
        }
      }
    }
    return;
  }

  if (mode === 'ROAM' && roamStage) {
    roamStage.handleTouch(type, payload);
  }
}

wx.onTouchStart(e => handleGlobalTouch('touchstart', e as unknown as MinigameTouchPayload));
wx.onTouchMove(e => handleGlobalTouch('touchmove', e as unknown as MinigameTouchPayload));
wx.onTouchEnd(e => handleGlobalTouch('touchend', e as unknown as MinigameTouchPayload));
wx.onTouchCancel(e => handleGlobalTouch('touchcancel', e as unknown as MinigameTouchPayload));

// 统一生命周期托管
wx.onHide(() => {
  pausedByHide = true;
  if (mode === 'OPENING_CG' || mode === 'ENDING_CG') {
    videoStage.pause();
  } else {
    roamStage?.pause();
  }
});

wx.onShow(() => {
  pausedByHide = false;
  if (mode === 'OPENING_CG' || mode === 'ENDING_CG') {
    videoStage.resume();
  } else {
    roamStage?.resume();
  }
});

wx.onWindowResize(res => {
  handle.recomputeSize();
  curWidth = Math.max(1, res.windowWidth);
  curHeight = Math.max(1, res.windowHeight);
  renderer.setSize(curWidth, curHeight, false);
  tempSkipOverlay.resize(curWidth, curHeight);
  videoStage.resize(curWidth, curHeight);
  roamStage?.resize(curWidth, curHeight);
});

// 驱动主循环（严格遵循 useFrame 传入 deltaMs 的实证语义）
handle.useFrame((rawDeltaMs: number) => {
  if (pausedByHide) return;

  if (mode === 'OPENING_CG' || mode === 'ENDING_CG') {
    videoStage.clearCanvasTransparent();
    tempSkipOverlay.render(renderer);
  } else if (roamStage?.isReady) {
    roamStage.stepFrame(rawDeltaMs);
    if (!readyLogged) {
      readyLogged = true;
      const r = roamStage.report();
      console.info(
        `[Phase3 Roam] ready: street=${r.streetLoaded}, cathedral=${r.cathedralLoaded}, ` +
          `character=${r.characterLoaded} (meshes=${r.characterStats.meshes}, skinned=${r.characterStats.skinnedMeshes}, bones=${r.characterStats.bones}), ` +
          `glError=${r.glError}`,
      );
      persistReport();
    }
  }

  const now = Date.now();
  if (now - lastReportAt >= 1200) {
    lastReportAt = now;
    persistReport();
  }
  if (now - lastCmdCheckAt >= 300) {
    lastCmdCheckAt = now;
    pollValidationCommand();
  }
});

// 挂载调试与验证句柄
(globalThis as Record<string, unknown>).__GAME__ = {
  get mode() {
    return mode;
  },
  report: () => buildReport(),
  skipVideo: () => videoStage.skip(),
  seekVideo: (seconds: number) => videoStage.seek(seconds),
  playEnding: () => startEndingCutscene(),
  toggleCathedralDoors: () => roamStage?.toggleCathedralDoors() ?? false,
};

// 冷启动直进 OPENING_CG（Phase 4 预留主标题插槽，默认跳过）
void videoStage.play('opening', curWidth, curHeight);
