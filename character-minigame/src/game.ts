// 适配层加载顺序：必须先加载 polyfill，再加载 wechat-game 适配器，随后立即安装可控小游戏图片补丁
import '@minisheep/mini-program-polyfill-core/wechat-polyfill';
import '@minisheep/three-platform-adapter/wechat-game';
import { wechatGame } from '@minisheep/three-platform-adapter/wechat-game';
import { installMinigameImagePatch } from './helpers/minigame-image-patch';

installMinigameImagePatch();

import * as THREE from './helpers/three-setup';
import { LocalFileCache } from './helpers/local-file-cache';
import { RoamStage, type MinigameTouchPayload } from './roam/roam-stage';

const handle = wechatGame.useCanvas();
const winInfo = wx.getWindowInfo();
const dpr = Math.min(winInfo.pixelRatio || 1, 1.5);

// 保持 alpha: true 以兼容 Phase 3 wx.createVideo(underGameView: true) 透出；
// 进入 ROAM 时由 RoamStage 显式恢复不透明清屏 setClearColor(0x000000, 1)。
const renderer = new THREE.WebGLRenderer({
  canvas: handle.canvas,
  antialias: true,
  alpha: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(dpr);
renderer.setSize(winInfo.windowWidth, winInfo.windowHeight, false);

const sharedCache = new LocalFileCache();
let loadingShown = false;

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

const roamStage = new RoamStage({
  renderer,
  cache: sharedCache,
  onProgress: ({ stage, detail, percent }) => {
    console.info(`[Phase2 Roam] ${percent}% ${stage} · ${detail}`);
    if (percent < 100) {
      showLightweightLoading(`加载中 ${percent}%`);
    } else {
      hideLightweightLoading();
    }
  },
  onZoneChange: zone => {
    console.info('[Phase2 Roam] zone:', zone);
  },
  onError: message => {
    hideLightweightLoading();
    console.error('[Phase2 Roam] error:', message);
  },
});

let pausedByHide = false;
let lastReportAt = 0;
let lastCmdCheckAt = 0;
let readyLogged = false;
let reportedOnceOnReady = false;

function persistReport(): void {
  try {
    const fs = wx.getFileSystemManager();
    fs.writeFileSync(
      `${wx.env.USER_DATA_PATH}/phase2-report.json`,
      JSON.stringify(roamStage.report()),
      'utf8',
    );
  } catch {
    // 忽略诊断快照落盘异常
  }
}

// 可选：响应微信开发者工具验收脚本通过 USER_DATA_PATH 写入的单次交互演练指令（正常游玩不触发）
function pollValidationCommand(): void {
  if (!roamStage.isReady) return;
  const fs = wx.getFileSystemManager();
  const cmdPath = `${wx.env.USER_DATA_PATH}/phase2-cmd.json`;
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
      moveX?: number;
      moveY?: number;
      lookDx?: number;
      lookDy?: number;
      steps?: number;
      stepSec?: number;
    };
    const w = Math.max(1, winInfo.windowWidth);
    const h = Math.max(1, winInfo.windowHeight);
    if (cmd.action === 'touch-walk-and-look') {
      const steps = Math.max(1, Math.min(180, cmd.steps ?? 45));
      const dtSec = Math.max(0.01, Math.min(0.05, cmd.stepSec ?? 1 / 30));
      const mx = Math.max(-1, Math.min(1, cmd.moveX ?? 0));
      const my = Math.max(-1, Math.min(1, cmd.moveY ?? 1));
      const lookDx = cmd.lookDx ?? 0;
      const lookDy = cmd.lookDy ?? 0;
      const sx = Math.max(80, w * 0.14);
      const sy = h - 90;
      const leftStart = { identifier: 101, clientX: sx, clientY: sy };
      const leftMove = { identifier: 101, clientX: sx + mx * 52, clientY: sy - my * 52 };
      const rx = w * 0.68;
      const ry = h * 0.5;
      const rightStart = { identifier: 202, clientX: rx, clientY: ry };

      roamStage.handleTouch('touchstart', { touches: [leftStart], changedTouches: [leftStart] });
      roamStage.handleTouch('touchmove', { touches: [leftMove], changedTouches: [leftMove] });
      if (lookDx !== 0 || lookDy !== 0) {
        roamStage.handleTouch('touchstart', { touches: [leftMove, rightStart], changedTouches: [rightStart] });
      }
      for (let i = 1; i <= steps; i++) {
        if (lookDx !== 0 || lookDy !== 0) {
          const rightCur = {
            identifier: 202,
            clientX: rx + (lookDx * i) / steps,
            clientY: ry + (lookDy * i) / steps,
          };
          roamStage.handleTouch('touchmove', { touches: [leftMove, rightCur], changedTouches: [rightCur] });
        }
        roamStage.runtime.tick(dtSec);
      }
      if (lookDx !== 0 || lookDy !== 0) {
        const rightEnd = { identifier: 202, clientX: rx + lookDx, clientY: ry + lookDy };
        roamStage.handleTouch('touchend', { touches: [leftMove], changedTouches: [rightEnd] });
      }
      roamStage.handleTouch('touchend', { touches: [], changedTouches: [leftMove] });
      roamStage.renderOnce();
      persistReport();
    } else if (cmd.action === 'report') {
      roamStage.renderOnce();
      persistReport();
    }
  } catch (err) {
    console.warn('[Phase2 cmd]', err);
  }
}

// 统一接入全局小游戏触摸事件（Phase 2 直通 RoamInput，方便人工审阅摇杆移动与转镜）
wx.onTouchStart(e => roamStage.handleTouch('touchstart', e as unknown as MinigameTouchPayload));
wx.onTouchMove(e => roamStage.handleTouch('touchmove', e as unknown as MinigameTouchPayload));
wx.onTouchEnd(e => roamStage.handleTouch('touchend', e as unknown as MinigameTouchPayload));
wx.onTouchCancel(e => roamStage.handleTouch('touchcancel', e as unknown as MinigameTouchPayload));

// 统一生命周期托管
wx.onHide(() => {
  pausedByHide = true;
  roamStage.pause();
});

wx.onShow(() => {
  pausedByHide = false;
  roamStage.resume();
});

wx.onWindowResize(res => {
  handle.recomputeSize();
  roamStage.resize(res.windowWidth, res.windowHeight);
});

// 驱动主循环（严格遵循 useFrame 传入 deltaMs 的实证语义）
handle.useFrame((rawDeltaMs: number) => {
  if (pausedByHide) return;
  if (roamStage.isReady) {
    roamStage.stepFrame(rawDeltaMs);
    if (!readyLogged) {
      readyLogged = true;
      const r = roamStage.report();
      console.info(
        `[Phase2 Roam] ready: street=${r.streetLoaded}, cathedral=${r.cathedralLoaded}, ` +
          `character=${r.characterLoaded} (meshes=${r.characterStats.meshes}, skinned=${r.characterStats.skinnedMeshes}, bones=${r.characterStats.bones}), ` +
          `glError=${r.glError}`,
      );
    }
    const now = Date.now();
    if (!reportedOnceOnReady || now - lastReportAt >= 1500) {
      reportedOnceOnReady = true;
      lastReportAt = now;
      persistReport();
    }
    if (now - lastCmdCheckAt >= 400) {
      lastCmdCheckAt = now;
      pollValidationCommand();
    }
  } else if (roamStage.lastError && lastReportAt === 0) {
    lastReportAt = Date.now();
    persistReport();
  }
});

// 挂载只读与调试句柄
(globalThis as Record<string, unknown>).__ROAM__ = {
  stage: roamStage,
  report: () => roamStage.report(),
  toggleCathedralDoors: () => roamStage.toggleCathedralDoors(),
};

void roamStage.initialize(winInfo.windowWidth, winInfo.windowHeight);
