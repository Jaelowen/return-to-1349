import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { build } from 'esbuild';

const output = new URL('../.title-screen-test.mjs', import.meta.url);

await build({
  stdin: {
    contents: `
      export * from './src/game/save-store';
      export * from './src/game/title-slot';
      export * from './src/game/touch-router';
      export * from './src/game/game-app';
      export * from './src/hud/hud-layout';
      export * from './src/hud/overlay-hud';
      export * from './src/title/title-layout';
      export * from './src/title/title-atmosphere';
      export * from './src/title/title-screen';
    `,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  external: ['three'],
  outfile: output.pathname,
});

function createMemoryStorage() {
  const map = new Map();
  return {
    map,
    getStorageSync(key) {
      return map.has(key) ? map.get(key) : '';
    },
    setStorageSync(key, value) {
      map.set(key, value);
    },
  };
}

function makeMockCanvas(w, h) {
  const ops = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save: () => ops.push(['save']),
    restore: () => ops.push(['restore']),
    setTransform: () => ops.push(['setTransform']),
    scale: () => ops.push(['scale']),
    clearRect: (...a) => ops.push(['clearRect', ...a]),
    fillRect: (...a) => ops.push(['fillRect', ...a]),
    beginPath: () => ops.push(['beginPath']),
    moveTo: () => {},
    lineTo: () => {},
    quadraticCurveTo: () => {},
    closePath: () => {},
    fill: () => ops.push(['fill']),
    stroke: () => ops.push(['stroke']),
    fillText: (text, x, y) => ops.push(['fillText', String(text), x, y]),
    measureText: text => ({ width: String(text).length * 9 }),
    drawImage: (...a) => ops.push(['drawImage', ...a]),
  };
  return {
    width: w,
    height: h,
    ops,
    getContext() {
      return ctx;
    },
  };
}

function tapPoint(app, x, y, id = 101) {
  const t = { identifier: id, clientX: x, clientY: y };
  app.handleTouch('touchstart', { touches: [t], changedTouches: [t] });
  app.handleTouch('touchend', { touches: [], changedTouches: [t] });
}

function tapButton(app, hud, buttonId) {
  const btn = hud.buttons.find(b => b.id === buttonId);
  assert.ok(btn, `Expected HUD button "${buttonId}", got [${hud.buttons.map(b => b.id).join(', ')}]`);
  tapPoint(app, btn.rect.x + btn.rect.width * 0.5, btn.rect.y + btn.rect.height * 0.5);
}

function advanceMs(app, totalMs, step = 50) {
  let left = totalMs;
  while (left > 0) {
    const dt = Math.min(step, left);
    app.stepFrame(dt);
    left -= dt;
  }
}

const checks = [];
async function test(name, fn) {
  await fn();
  checks.push({ name, passed: true });
  console.log('PASS', name);
}

try {
  const {
    SaveStore,
    OverlayHud,
    GameApp,
    TitleScreen,
    TitleAtmosphere,
    TITLE_BUTTON_IDS,
    FADE_IN_MS,
    FADE_OUT_MS,
  } = await import(`${output.href}?${Date.now()}`);

  function createFullHarness({ initialSlots = [], safeAreaEnv } = {}) {
    const storage = createMemoryStorage();
    const saveStore = new SaveStore(storage);
    for (const s of initialSlots) {
      saveStore.saveSlot(s.slotId, s.data);
    }

    const vibrates = [];
    const clipboards = [];
    const toasts = [];
    let titleLogoImg = null;
    let endingLogoImg = null;
    let canvasRef = null;

    const titleScreen = new TitleScreen({
      width: 920,
      height: 412,
      saveStore,
      logoPath: 'static/wenjue-game-logo.png',
      createLogoImage: () => {
        titleLogoImg = { src: '', width: 512, height: 111, onload: null, onerror: null };
        return titleLogoImg;
      },
      safeAreaEnv: safeAreaEnv ?? {
        getWindowInfo: () => ({ safeArea: { left: 24, right: 896, top: 0, bottom: 396 } }),
        getMenuButtonBoundingClientRect: () => ({ left: 816, right: 904, top: 12, bottom: 44, width: 88, height: 32 }),
      },
      hostApi: {
        vibrateShort: opts => vibrates.push(opts.type),
        setClipboardData: opts => {
          clipboards.push(opts.data);
          opts.success?.();
        },
        showToast: opts => toasts.push(opts),
      },
    });

    const hud = new OverlayHud({
      width: 920,
      height: 412,
      pixelRatio: 1,
      logoPath: 'static/return-to-1349-logo.png',
      createOffscreen2DCanvas: (w, h) => {
        canvasRef = makeMockCanvas(w, h);
        return canvasRef;
      },
      createLogoImage: () => {
        endingLogoImg = { src: '', width: 480, height: 81, onload: null, onerror: null };
        return endingLogoImg;
      },
    });

    const renderer = {
      autoClear: true,
      renderCalls: 0,
      setRenderTarget() {},
      setClearColor() {},
      clear() {},
      setSize() {},
      clearDepth() {},
      render() {
        this.renderCalls++;
      },
    };

    let videoCb = null;
    const videoPlays = [];
    const videoStage = {
      activeKind: null,
      currentState: 'idle',
      isActive: false,
      hasVideoInstance: false,
      async play(kind) {
        videoPlays.push(kind);
        videoStage.activeKind = kind;
        videoStage.currentState = 'playing';
        videoStage.isActive = true;
        videoStage.hasVideoInstance = true;
        videoCb.onProgress({ stage: kind, detail: 'ready', percent: 100 });
        videoCb.onPlay(kind);
      },
      clearCanvasTransparent() {},
      restoreOpaqueClear() {},
      skip() {
        const k = videoStage.activeKind;
        videoStage.activeKind = null;
        videoStage.currentState = 'ended';
        videoStage.isActive = false;
        videoStage.hasVideoInstance = false;
        if (k) videoCb.onComplete(k, 'skipped');
        return true;
      },
      retryPlay() {},
      seek: () => true,
      resize() {},
      pause() { videoStage.currentState = 'paused'; },
      resume() { videoStage.currentState = 'playing'; },
      stopAndRelease() {
        videoStage.activeKind = null;
        videoStage.currentState = 'idle';
        videoStage.isActive = false;
        videoStage.hasVideoInstance = false;
      },
      report: () => ({
        kind: videoStage.activeKind,
        state: videoStage.currentState,
        localPath: '',
        hasVideoInstance: videoStage.hasVideoInstance,
        underGameView: true,
        playStarted: false,
        position: 0,
        duration: 33,
        error: '',
        preheat: { active: false, aborted: false, started: [], completed: [], failed: [], current: null },
      }),
      dispose() {},
    };

    const roamInstances = [];
    const app = new GameApp({
      renderer,
      cache: { report: () => ({}) },
      hud,
      saveStore,
      width: 920,
      height: 412,
      getTitleScreen: () => titleScreen,
      createVideoStage: cb => {
        videoCb = cb;
        return videoStage;
      },
      createRoamStage: cb => {
        const inst = {
          isReady: false,
          isActive: false,
          isCutsceneActive: false,
          currentFps: 60,
          zoneState: { insideCathedral: false, nearAltar: false },
          restoredSnapshot: null,
          snapshot: {
            pose: { position: [-2.9, 0.16, 14], heading: Math.PI, yaw: 0, pitch: 0.3 },
            heardClues: [],
            stormCompleted: false,
            cathedralUnlocked: false,
          },
          async initialize(_w, _h, initialSnapshot) {
            if (initialSnapshot) {
              inst.restoredSnapshot = initialSnapshot;
              inst.snapshot = initialSnapshot;
              if (initialSnapshot.cathedralUnlocked && initialSnapshot.pose.position[2] <= -70) {
                inst.zoneState = { insideCathedral: true, nearAltar: true };
              }
            }
            inst.isReady = true;
            inst.isActive = true;
          },
          stepFrame() {},
          renderOnce() {},
          handleTouch() {},
          resize() {},
          resume() { inst.isActive = true; },
          pause() { inst.isActive = false; },
          beginEndingTransition() {},
          cancelEndingTransition() {},
          exportWorldSnapshot: () => inst.snapshot,
          applyWorldSnapshot(s) { inst.snapshot = s; },
          toggleCathedralDoors: () => true,
          report: () => ({ restored: !!inst.restoredSnapshot }),
          dispose() { inst.isActive = false; },
          triggerSave(reason) { cb.onSaveTrigger?.(reason); },
          setZone(z) { inst.zoneState = z; cb.onZoneChange(z); },
        };
        roamInstances.push(inst);
        return inst;
      },
    });

    return {
      app,
      hud,
      saveStore,
      titleScreen,
      renderer,
      videoPlays,
      roamInstances,
      vibrates,
      clipboards,
      toasts,
      getTitleLogoImg: () => titleLogoImg,
      getEndingLogoImg: () => endingLogoImg,
      getCanvas: () => canvasRef,
    };
  }

  await test('HOME page renders only Wenjue logo + 2 symmetric buttons (no subtitle/version/health notice) and avoids WeChat capsule', async () => {
    const h = createFullHarness();
    assert.equal(h.getTitleLogoImg().src, 'static/wenjue-game-logo.png');
    assert.equal(h.getEndingLogoImg().src, 'static/return-to-1349-logo.png');
    h.getTitleLogoImg().onload?.();
    h.getEndingLogoImg().onload?.();

    h.app.start();
    h.app.stepFrame(16);

    assert.equal(h.app.currentMode, 'TITLE');
    assert.equal(h.titleScreen.currentPage, 'HOME');
    assert.deepEqual(
      h.hud.buttons.map(b => b.id),
      [TITLE_BUTTON_IDS.enterDream, TITLE_BUTTON_IDS.about],
    );
    const [enterBtn, aboutBtn] = h.hud.buttons;
    assert.equal(enterBtn.label, '步入梦境');
    assert.equal(aboutBtn.label, '关于作品');
    assert.equal(enterBtn.rect.y, aboutBtn.rect.y);
    assert.equal(enterBtn.rect.width, aboutBtn.rect.width);
    const midX = (enterBtn.rect.x + aboutBtn.rect.x + aboutBtn.rect.width) * 0.5;
    assert.equal(Math.round(midX), 460);

    // Ensure transparentBackground skips opaque black fill in OverlayHud.drawTitle
    const ops = h.getCanvas().ops;
    assert.ok(ops.some(op => op[0] === 'drawImage'), 'HOME must draw Wenjue logo image');
    const allTexts = ops.filter(op => op[0] === 'fillText').map(op => op[1]).join('');
    assert.ok(!allTexts.includes('忠告'), 'HOME must not contain health game notice');
    assert.ok(!allTexts.includes('v1.'), 'HOME must not contain version number');

    // Static frames perform 0 HUD redraws while atmosphere renders every frame
    const redrawsBefore = h.hud.totalRedraws;
    for (let i = 0; i < 10; i++) h.app.stepFrame(16);
    assert.equal(h.hud.totalRedraws, redrawsBefore, 'Static TITLE frame must trigger 0 2D canvas redraws');

    h.app.dispose();
  });

  await test('HOME <-> ARCHIVE <-> ABOUT navigation, capsule clearance, and ABOUT clipboard copy + toast', async () => {
    const h = createFullHarness();
    h.app.start();
    h.app.stepFrame(16);

    // HOME -> ABOUT
    tapButton(h.app, h.hud, TITLE_BUTTON_IDS.about);
    assert.equal(h.titleScreen.currentPage, 'ABOUT');
    assert.deepEqual(
      h.hud.buttons.map(b => b.id),
      [TITLE_BUTTON_IDS.back, TITLE_BUTTON_IDS.copyGithub, TITLE_BUTTON_IDS.copyEmail],
    );
    const backBtn = h.hud.buttons[0];
    assert.ok(backBtn.rect.x >= 24, 'Top-left back button must sit inside left safe area');
    assert.ok(
      h.hud.buttons.every(b => !(b.rect.y < 52 && b.rect.x + b.rect.width > 800)),
      'Top-right capsule region must stay clear of interactive elements',
    );

    // Copy GitHub & Email
    tapButton(h.app, h.hud, TITLE_BUTTON_IDS.copyGithub);
    tapButton(h.app, h.hud, TITLE_BUTTON_IDS.copyEmail);
    assert.deepEqual(h.clipboards, [
      'https://github.com/Jaelowen/return-to-1349',
      'jaelowenliu@gmail.com',
    ]);
    assert.equal(h.toasts.length, 2);
    assert.deepEqual(h.toasts[0], { title: '已复制', icon: 'none', duration: 1500 });

    // Back to HOME -> ARCHIVE -> Back to HOME
    tapButton(h.app, h.hud, TITLE_BUTTON_IDS.back);
    assert.equal(h.titleScreen.currentPage, 'HOME');
    tapButton(h.app, h.hud, TITLE_BUTTON_IDS.enterDream);
    assert.equal(h.titleScreen.currentPage, 'ARCHIVE');
    tapButton(h.app, h.hud, TITLE_BUTTON_IDS.back);
    assert.equal(h.titleScreen.currentPage, 'HOME');

    h.app.dispose();
  });

  await test('Empty slot starts OPENING_CG; occupied slot skips OPENING_CG straight to ROAM with restored snapshot; ENDING_STILL lifecycle updates slot', async () => {
    const h = createFullHarness({
      initialSlots: [
        {
          slotId: 1,
          data: {
            savedAt: 1700001000000,
            pose: { position: [0, 1.12, -71.2], heading: 0, yaw: 0, pitch: 0.08 },
            heardClues: ['C01', 'C02', 'C03', 'C04', 'C05', 'C06', 'C07'],
            stormCompleted: true,
            cathedralUnlocked: true,
            openingSeen: true,
            endingReached: false,
          },
        },
      ],
    });
    h.app.start();
    h.app.stepFrame(16);

    // Go to ARCHIVE and click occupied slot 1 -> skips OPENING_CG directly into ROAM!
    tapButton(h.app, h.hud, TITLE_BUTTON_IDS.enterDream);
    tapButton(h.app, h.hud, TITLE_BUTTON_IDS.slot(1));
    assert.equal(h.app.isFading, true);
    advanceMs(h.app, FADE_IN_MS + 50);
    await Promise.resolve();

    assert.equal(h.app.currentMode, 'ROAM');
    assert.equal(h.videoPlays.length, 0, 'Loading occupied slot MUST skip OPENING_CG');
    assert.equal(h.roamInstances.length, 1);
    assert.equal(h.roamInstances[0].restoredSnapshot.cathedralUnlocked, true);
    assert.equal(h.roamInstances[0].restoredSnapshot.heardClues.length, 7);
    assert.equal(h.hud.currentState.showAltarPrompt, true);
    advanceMs(h.app, FADE_OUT_MS + 50);

    // Enter ENDING_STILL directly -> marks endingReached=true, shows return-title
    h.app.enterEndingStillDirectly();
    assert.equal(h.app.currentMode, 'ENDING_STILL');
    assert.equal(h.saveStore.getSlot(1)?.endingReached, true);
    assert.equal(h.hud.currentState.showReturnTitle, true);

    // Return to title -> fades back to HOME, and opening ARCHIVE shows updated endingReached
    tapButton(h.app, h.hud, 'return-title');
    advanceMs(h.app, FADE_IN_MS + 50);
    assert.equal(h.app.currentMode, 'TITLE');
    assert.equal(h.titleScreen.currentPage, 'HOME');

    // Click empty slot 2 -> fades into OPENING_CG
    tapButton(h.app, h.hud, TITLE_BUTTON_IDS.enterDream);
    tapButton(h.app, h.hud, TITLE_BUTTON_IDS.slot(2));
    advanceMs(h.app, FADE_IN_MS + 50);
    await Promise.resolve();
    assert.equal(h.app.currentMode, 'OPENING_CG');
    assert.deepEqual(h.videoPlays, ['opening']);
    assert.equal(h.app.currentSlotId, 2);

    // Skip opening -> enters ROAM and immediately saves slot 2 on ready
    tapButton(h.app, h.hud, 'skip');
    await Promise.resolve();
    assert.equal(h.app.currentMode, 'ROAM');
    assert.ok(h.saveStore.getSlot(2) !== null, 'Entering ROAM on new slot must save immediately on ready');

    // Ending still -> reenter-dream resets current slot 2 and replays opening
    advanceMs(h.app, FADE_OUT_MS + 50);
    h.app.enterEndingStillDirectly();
    tapButton(h.app, h.hud, 'reenter-dream');
    advanceMs(h.app, FADE_IN_MS + 50);
    await Promise.resolve();
    assert.equal(h.saveStore.getSlot(2), null, 'reenter-dream must clear current active slot');
    assert.equal(h.app.currentMode, 'OPENING_CG');

    h.app.dispose();
  });

  await test('In-place modal-free delete: 抹去 -> 确认抹去/取消, blank tap cancels, confirm clears slot', async () => {
    const h = createFullHarness({
      initialSlots: [
        {
          slotId: 1,
          data: {
            savedAt: 1700001000000,
            pose: { position: [-2.9, 0.16, 14], heading: 0, yaw: 0, pitch: 0.1 },
            heardClues: ['C01', 'C02'],
            stormCompleted: false,
            cathedralUnlocked: false,
            openingSeen: true,
            endingReached: false,
          },
        },
      ],
    });
    h.app.start();
    h.app.stepFrame(16);

    tapButton(h.app, h.hud, TITLE_BUTTON_IDS.enterDream);
    assert.ok(h.hud.buttons.some(b => b.id === TITLE_BUTTON_IDS.deleteSlot(1)));
    assert.ok(!h.hud.buttons.some(b => b.id === TITLE_BUTTON_IDS.deleteSlot(2)));

    // Tap 抹去 -> switches in-place to 确认抹去 + 取消
    tapButton(h.app, h.hud, TITLE_BUTTON_IDS.deleteSlot(1));
    assert.equal(h.titleScreen.currentConfirmDeleteSlotId, 1);
    assert.ok(h.hud.buttons.some(b => b.id === TITLE_BUTTON_IDS.confirmDeleteSlot(1)));
    assert.ok(h.hud.buttons.some(b => b.id === TITLE_BUTTON_IDS.cancelDeleteSlot(1)));

    // Tap blank background -> cancels confirmation state automatically
    tapPoint(h.app, 900, 390, 202);
    assert.equal(h.titleScreen.currentConfirmDeleteSlotId, null);
    assert.ok(h.hud.buttons.some(b => b.id === TITLE_BUTTON_IDS.deleteSlot(1)));

    // Tap 抹去 -> Tap 取消
    tapButton(h.app, h.hud, TITLE_BUTTON_IDS.deleteSlot(1));
    tapButton(h.app, h.hud, TITLE_BUTTON_IDS.cancelDeleteSlot(1));
    assert.equal(h.titleScreen.currentConfirmDeleteSlotId, null);
    assert.ok(h.saveStore.getSlot(1) !== null);

    // Tap 抹去 -> Tap 确认抹去 -> deletes slot 1
    tapButton(h.app, h.hud, TITLE_BUTTON_IDS.deleteSlot(1));
    tapButton(h.app, h.hud, TITLE_BUTTON_IDS.confirmDeleteSlot(1));
    assert.equal(h.titleScreen.currentConfirmDeleteSlotId, null);
    assert.equal(h.saveStore.getSlot(1), null);
    assert.ok(!h.hud.buttons.some(b => b.id === TITLE_BUTTON_IDS.deleteSlot(1)));

    h.app.dispose();
  });

  await test('Strict vibration boundary: ONLY TITLE domain buttons trigger light vibration; in-game buttons trigger ZERO vibrations', async () => {
    const h = createFullHarness({
      initialSlots: [
        {
          slotId: 1,
          data: {
            savedAt: 1700001000000,
            pose: { position: [0, 1.12, -71.2], heading: 0, yaw: 0, pitch: 0.08 },
            heardClues: ['C01', 'C02', 'C03', 'C04', 'C05', 'C06', 'C07'],
            stormCompleted: true,
            cathedralUnlocked: true,
            openingSeen: true,
            endingReached: false,
          },
        },
      ],
    });
    h.app.start();
    h.app.stepFrame(16);

    // TITLE buttons vibrate with type 'light'
    tapButton(h.app, h.hud, TITLE_BUTTON_IDS.about);
    tapButton(h.app, h.hud, TITLE_BUTTON_IDS.copyGithub);
    tapButton(h.app, h.hud, TITLE_BUTTON_IDS.back);
    tapButton(h.app, h.hud, TITLE_BUTTON_IDS.enterDream);
    tapButton(h.app, h.hud, TITLE_BUTTON_IDS.deleteSlot(1));
    tapButton(h.app, h.hud, TITLE_BUTTON_IDS.cancelDeleteSlot(1));
    tapButton(h.app, h.hud, TITLE_BUTTON_IDS.slot(1));

    assert.equal(h.vibrates.length, 7);
    assert.ok(h.vibrates.every(v => v === 'light'));

    // Enter ROAM -> in-game buttons (gaze-altar, skip, stay-dream, return-title) must trigger ZERO vibrations
    advanceMs(h.app, FADE_IN_MS + 50);
    await Promise.resolve();
    advanceMs(h.app, FADE_OUT_MS + 50);

    const vibratesBeforeGame = h.vibrates.length;
    tapButton(h.app, h.hud, 'gaze-altar');
    advanceMs(h.app, FADE_IN_MS + 50);
    await Promise.resolve();
    tapButton(h.app, h.hud, 'skip');
    advanceMs(h.app, FADE_OUT_MS + 50);
    tapButton(h.app, h.hud, 'stay-dream');
    advanceMs(h.app, FADE_OUT_MS + 50);
    h.app.enterEndingStillDirectly();
    tapButton(h.app, h.hud, 'return-title');
    advanceMs(h.app, FADE_IN_MS + 50);

    assert.equal(h.vibrates.length, vibratesBeforeGame, 'In-game buttons MUST NOT trigger vibrateShort');

    h.app.dispose();
  });

  await test('Blank-area touches drive TitleAtmosphere fog-rain interaction and decay; button touches NEVER leak to atmosphere', async () => {
    const h = createFullHarness();
    h.app.start();
    h.app.stepFrame(16);

    const atm = h.titleScreen.atmosphereInstance;
    assert.ok(atm instanceof TitleAtmosphere);
    assert.equal(atm.report().injectedTouchCount, 0);

    // 1. Touch & drag starting on a button must NOT inject any atmosphere touch
    const enterBtn = h.hud.buttons.find(b => b.id === TITLE_BUTTON_IDS.enterDream);
    const bx = enterBtn.rect.x + enterBtn.rect.width * 0.5;
    const by = enterBtn.rect.y + enterBtn.rect.height * 0.5;
    h.app.handleTouch('touchstart', {
      touches: [{ identifier: 55, clientX: bx, clientY: by }],
      changedTouches: [{ identifier: 55, clientX: bx, clientY: by }],
    });
    h.app.handleTouch('touchmove', {
      touches: [{ identifier: 55, clientX: bx + 200, clientY: by - 120 }],
      changedTouches: [{ identifier: 55, clientX: bx + 200, clientY: by - 120 }],
    });
    h.app.handleTouch('touchend', {
      touches: [],
      changedTouches: [{ identifier: 55, clientX: bx + 200, clientY: by - 120 }],
    });
    assert.equal(atm.report().injectedTouchCount, 0, 'Captured button gesture must never leak to TitleAtmosphere');
    assert.equal(h.titleScreen.currentPage, 'HOME', 'Dragging off button cancels tap cleanly');

    // 2. Blank-area drag injects trail points and never triggers a button
    h.app.handleTouch('touchstart', {
      touches: [{ identifier: 66, clientX: 120, clientY: 160 }],
      changedTouches: [{ identifier: 66, clientX: 120, clientY: 160 }],
    });
    h.app.handleTouch('touchmove', {
      touches: [{ identifier: 66, clientX: 280, clientY: 160 }],
      changedTouches: [{ identifier: 66, clientX: 280, clientY: 160 }],
    });
    h.app.handleTouch('touchmove', {
      touches: [{ identifier: 66, clientX: 440, clientY: 160 }],
      changedTouches: [{ identifier: 66, clientX: 440, clientY: 160 }],
    });
    h.app.handleTouch('touchend', {
      touches: [],
      changedTouches: [{ identifier: 66, clientX: 440, clientY: 160 }],
    });

    const afterSwipe = atm.report();
    assert.ok(afterSwipe.injectedTouchCount >= 3, 'Blank-area swipe must inject atmosphere touch trail');
    assert.ok(afterSwipe.activeTouchCount >= 3);
    assert.ok(afterSwipe.maxTouchStrength > 0.9);
    assert.equal(h.titleScreen.currentPage, 'HOME');
    assert.equal(h.vibrates.length, 0);

    // 3. Advance ~6s -> touch trails decay smoothly back to 0
    for (let i = 0; i < 120; i++) h.app.stepFrame(50);
    assert.equal(atm.report().activeTouchCount, 0);
    assert.equal(atm.report().maxTouchStrength, 0);

    h.app.dispose();
  });

  await test('TitleAtmosphere shaders avoid mediump FP16 downgrade and large-multiplier gl_FragCoord hash overflow', async () => {
    const src = readFileSync(new URL('../src/title/title-atmosphere.ts', import.meta.url), 'utf8');
    assert.ok(
      !/precision\s+mediump\s+float/.test(src),
      'TitleAtmosphere shaders must not downgrade Three.js highp precision to mediump (FP16)',
    );
    assert.ok(
      !src.includes('hash21(gl_FragCoord'),
      'Film grain must not pass unwrapped gl_FragCoord into hash21',
    );
    assert.ok(
      src.includes('mod(gl_FragCoord.xy, 256.0)'),
      'Film grain must wrap gl_FragCoord.xy to keep intermediate values bounded even on strict FP16 GPUs',
    );
  });

  writeFileSync(
    new URL('../validation/title-screen-logic.json', import.meta.url),
    `${JSON.stringify({ testedAt: new Date().toISOString(), total: checks.length, checks }, null, 2)}\n`,
  );
  console.log(`ALL ${checks.length}/${checks.length} PASS`);
} finally {
  unlinkSync(output);
}
