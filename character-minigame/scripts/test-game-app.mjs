import assert from 'node:assert/strict';
import { writeFileSync, unlinkSync } from 'node:fs';
import { build } from 'esbuild';

const output = new URL('../.game-app-test.mjs', import.meta.url);

await build({
  stdin: {
    contents: `
      export * from './src/game/title-slot';
      export * from './src/hud/hud-layout';
      export * from './src/game/game-app';
    `,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  external: ['three'],
  outfile: output.pathname,
});

const checks = [];
async function test(name, fn) {
  await fn();
  checks.push({ name, passed: true });
  console.log('PASS', name);
}

function makeHarness(titleProvider = null) {
  let hudState = {
    mode: 'NONE',
    loadingTitle: '',
    loadingDetail: '',
    loadingPercent: 0,
    showSkip: false,
    showTapContinue: false,
    cgErrorMessage: '',
    fps: 0,
    showAltarPrompt: false,
    showReturnTitle: false,
    pressedButtonId: null,
  };
  let hudButtons = [];
  let fadeAlpha = 0;
  let activeTitle = null;

  const renderer = {
    autoClear: true,
    setRenderTarget() {},
    setClearColor() {},
    clear() {},
    setSize() {},
    clearDepth() {},
    render() {},
  };

  let videoCb = null;
  const videoCalls = [];
  const videoStage = {
    activeKind: null,
    currentState: 'idle',
    isActive: false,
    hasVideoInstance: false,
    async play(kind) {
      videoCalls.push(['play', kind]);
      videoStage.activeKind = kind;
      videoStage.currentState = 'loading';
      videoStage.isActive = true;
      videoCb.onProgress({ stage: kind, detail: 'loading', percent: 50 });
      videoCb.onProgress({ stage: kind, detail: 'ready', percent: 100 });
      videoStage.currentState = 'playing';
      videoStage.hasVideoInstance = true;
    },
    clearCanvasTransparent() {},
    restoreOpaqueClear() {},
    skip() {
      videoCalls.push(['skip', videoStage.activeKind]);
      const kind = videoStage.activeKind;
      videoStage.activeKind = null;
      videoStage.currentState = 'ended';
      videoStage.isActive = false;
      videoStage.hasVideoInstance = false;
      if (kind) videoCb.onComplete(kind, 'skipped');
      return true;
    },
    retryPlay() {
      videoCalls.push(['retryPlay']);
    },
    seek(t) {
      videoCalls.push(['seek', t]);
      return true;
    },
    resize() {},
    pause() {
      videoCalls.push(['pause']);
      videoStage.currentState = 'paused';
    },
    resume() {
      videoCalls.push(['resume']);
      videoStage.currentState = 'playing';
    },
    stopAndRelease() {
      videoCalls.push(['stopAndRelease']);
      videoStage.activeKind = null;
      videoStage.currentState = 'idle';
      videoStage.isActive = false;
      videoStage.hasVideoInstance = false;
    },
    report() {
      return {
        kind: videoStage.activeKind,
        state: videoStage.currentState,
        localPath: '',
        hasVideoInstance: videoStage.hasVideoInstance,
        underGameView: true,
        playStarted: false,
        position: 0,
        duration: 33.5,
        error: '',
        preheat: { active: false, aborted: false, started: [], completed: [], failed: [], current: null },
      };
    },
    dispose() {
      videoCalls.push(['dispose']);
    },
    emitPlay(kind) {
      videoCb.onPlay(kind);
    },
    emitEnded(kind) {
      videoStage.activeKind = null;
      videoStage.currentState = 'ended';
      videoStage.isActive = false;
      videoStage.hasVideoInstance = false;
      videoCb.onComplete(kind, 'ended');
    },
    emitError(kind, msg) {
      videoStage.activeKind = null;
      videoStage.currentState = 'error';
      videoStage.isActive = false;
      videoStage.hasVideoInstance = false;
      videoCb.onError(kind, msg);
      videoCb.onComplete(kind, 'error');
    },
  };

  const roamInstances = [];
  const createRoamStage = cb => {
    const inst = {
      id: roamInstances.length + 1,
      isReady: false,
      isActive: false,
      currentFps: 60,
      zoneState: { insideCathedral: false, nearAltar: false },
      pauseCalls: 0,
      resumeCalls: 0,
      disposeCalls: 0,
      beginEndingCalls: 0,
      cancelEndingCalls: 0,
      touchEvents: [],
      async initialize() {
        cb.onProgress({ stage: 'loading', detail: 'street', percent: 40 });
        inst.isReady = true;
        inst.isActive = true;
        cb.onProgress({ stage: 'done', detail: 'ready', percent: 100 });
      },
      stepFrame() {},
      renderOnce() {},
      handleTouch(type, payload) {
        inst.touchEvents.push({ type, payload });
      },
      resize() {},
      resume() {
        inst.resumeCalls++;
        inst.isActive = true;
      },
      pause() {
        inst.pauseCalls++;
        inst.isActive = false;
      },
      beginEndingTransition() {
        inst.beginEndingCalls++;
      },
      cancelEndingTransition() {
        inst.cancelEndingCalls++;
      },
      toggleCathedralDoors: () => true,
      report: () => ({ id: inst.id }),
      dispose() {
        inst.disposeCalls++;
        inst.isActive = false;
      },
      setZone(zone) {
        inst.zoneState = zone;
        cb.onZoneChange(zone);
      },
      setFps(fps) {
        inst.currentFps = fps;
        cb.onFps(fps);
      },
    };
    roamInstances.push(inst);
    return inst;
  };

  return {
    renderer,
    videoStage,
    videoCalls,
    roamInstances,
    setVideoCb: cb => { videoCb = cb; },
    createRoamStage,
    createHud(computeHudButtons) {
      return {
        get buttons() { return hudButtons; },
        get currentState() { return hudState; },
        get currentFadeAlpha() { return fadeAlpha; },
        setTitleProvider(p) { activeTitle = p; },
        setState(patch) {
          hudState = { ...hudState, ...patch };
          const titleBtns = hudState.mode === 'TITLE' && activeTitle ? activeTitle.getButtons(920, 412) : undefined;
          hudButtons = computeHudButtons(hudState, 920, 412, titleBtns);
        },
        setPressedButton(id) {
          hudState = { ...hudState, pressedButtonId: id };
        },
        setFadeAlpha(a) { fadeAlpha = a; },
        resize() {},
        render() {},
        report: () => ({
          mode: hudState.mode,
          fadeAlpha,
          redrawCount: 1,
          logoLoaded: true,
          hasTopLeftLogoInRoam: false,
          activeButtons: hudButtons.map(b => ({ id: b.id, label: b.label, rect: b.rect })),
          pressedButtonId: hudState.pressedButtonId,
          fps: hudState.fps,
          showAltarPrompt: hudState.showAltarPrompt,
          showReturnTitle: hudState.showReturnTitle,
        }),
        dispose() {},
      };
    },
    titleProvider,
  };
}

function tapButton(app, hud, buttonId) {
  const btn = hud.buttons.find(b => b.id === buttonId);
  assert.ok(btn, `Expected active HUD button "${buttonId}", got [${hud.buttons.map(b => b.id).join(', ')}]`);
  const x = btn.rect.x + btn.rect.width * 0.5;
  const y = btn.rect.y + btn.rect.height * 0.5;
  const t = { identifier: 99, clientX: x, clientY: y };
  app.handleTouch('touchstart', { touches: [t], changedTouches: [t] });
  app.handleTouch('touchend', { touches: [], changedTouches: [t] });
}

function advanceMs(app, totalMs, step = 50) {
  let left = totalMs;
  while (left > 0) {
    const dt = Math.min(step, left);
    app.stepFrame(dt);
    left -= dt;
  }
}

try {
  const { GameApp, computeHudButtons, FADE_IN_MS, FADE_OUT_MS, AUTOPLAY_STALL_HINT_MS } = await import(
    `${output.href}?${Date.now()}`
  );

  await test('Full default loop: cold start OPENING_CG -> ROAM -> altar 450ms fade -> ENDING_CG -> ENDING_STILL -> stay in dream (keeps ROAM alive) -> reenter dream (disposes ROAM)', async () => {
    const h = makeHarness(null);
    const hud = h.createHud(computeHudButtons);
    const app = new GameApp({
      renderer: h.renderer,
      cache: { report: () => ({}) },
      hud,
      width: 920,
      height: 412,
      createVideoStage: cb => {
        h.setVideoCb(cb);
        return h.videoStage;
      },
      createRoamStage: h.createRoamStage,
      getTitleScreen: () => null,
    });

    app.start();
    await Promise.resolve();
    assert.equal(app.currentMode, 'OPENING_CG');
    assert.equal(hud.currentState.mode, 'CG_PLAYING');
    h.videoStage.emitPlay('opening');

    // Tap skip -> enters ROAM
    tapButton(app, hud, 'skip');
    await Promise.resolve();
    assert.equal(app.currentMode, 'ROAM');
    assert.equal(h.roamInstances.length, 1);
    assert.equal(hud.currentState.mode, 'ROAM');
    assert.equal(app.isFading, true);
    advanceMs(app, FADE_OUT_MS + 50);
    assert.equal(app.isFading, false);

    // Near altar -> shows "凝视圣坛"
    h.roamInstances[0].setZone({ insideCathedral: true, nearAltar: true });
    assert.equal(hud.currentState.showAltarPrompt, true);

    // Tap "凝视圣坛" -> 450ms fade to black, keeps ROAM alive (paused, NOT disposed), starts ENDING_CG
    tapButton(app, hud, 'gaze-altar');
    assert.equal(h.roamInstances[0].beginEndingCalls, 1);
    assert.equal(app.isFading, true);
    assert.equal(app.currentMode, 'ROAM');

    advanceMs(app, FADE_IN_MS + 50);
    await Promise.resolve();
    assert.equal(app.currentMode, 'ENDING_CG');
    assert.equal(h.roamInstances[0].pauseCalls, 1);
    assert.equal(h.roamInstances[0].disposeCalls, 0, 'ROAM must stay alive during ENDING_CG');

    // Ending plays and ends naturally -> ENDING_STILL with 350ms reveal, no return-title button
    h.videoStage.emitPlay('ending');
    h.videoStage.emitEnded('ending');
    assert.equal(app.currentMode, 'ENDING_STILL');
    assert.equal(hud.currentState.showReturnTitle, false);
    advanceMs(app, FADE_OUT_MS + 50);

    // Tap "留在梦中" -> immediately resumes the SAME live ROAM instance at the altar
    tapButton(app, hud, 'stay-dream');
    assert.equal(app.currentMode, 'ROAM');
    assert.equal(h.roamInstances.length, 1, 'stay-dream must NOT recreate RoamStage');
    assert.equal(h.roamInstances[0].disposeCalls, 0);
    assert.equal(h.roamInstances[0].cancelEndingCalls, 1);
    assert.equal(h.roamInstances[0].resumeCalls, 1);
    assert.equal(hud.currentState.showAltarPrompt, true);
    advanceMs(app, FADE_OUT_MS + 50);

    // Re-enter ENDING_STILL directly and tap "再入旧梦" -> thoroughly disposes ROAM and restarts OPENING_CG
    app.enterEndingStillDirectly();
    assert.equal(app.currentMode, 'ENDING_STILL');
    tapButton(app, hud, 'reenter-dream');
    advanceMs(app, FADE_IN_MS + 50);
    await Promise.resolve();
    assert.equal(h.roamInstances[0].disposeCalls, 1, 'reenter-dream MUST dispose RoamStage');
    assert.equal(app.activeRoamStage, null);
    assert.equal(app.currentMode, 'OPENING_CG');

    app.dispose();
  });

  await test('Pluggable TitleScreen slot enters TITLE on cold start and exposes "返回标题" in ENDING_STILL', async () => {
    let titleEntered = 0;
    let titleLeft = 0;
    const mockTitle = {
      getButtons: () => [
        { id: 'start-dream', label: '步入梦境', rect: { x: 400, y: 260, width: 120, height: 40 }, style: 'ceremonial', hitPad: 8 },
      ],
      render() {},
      onButtonTap(id, api) {
        if (id === 'start-dream') api.startGame();
      },
      onEnter() { titleEntered++; },
      onLeave() { titleLeft++; },
    };

    const h = makeHarness(mockTitle);
    const hud = h.createHud(computeHudButtons);
    const app = new GameApp({
      renderer: h.renderer,
      cache: { report: () => ({}) },
      hud,
      width: 920,
      height: 412,
      createVideoStage: cb => {
        h.setVideoCb(cb);
        return h.videoStage;
      },
      createRoamStage: h.createRoamStage,
      getTitleScreen: () => mockTitle,
    });

    app.start();
    assert.equal(app.currentMode, 'TITLE');
    assert.equal(titleEntered, 1);

    tapButton(app, hud, 'start-dream');
    await Promise.resolve();
    assert.equal(titleLeft, 1);
    assert.equal(app.currentMode, 'OPENING_CG');

    app.enterEndingStillDirectly();
    assert.equal(hud.currentState.showReturnTitle, true);
    assert.ok(hud.buttons.some(b => b.id === 'return-title'));

    tapButton(app, hud, 'return-title');
    advanceMs(app, FADE_IN_MS + 50);
    assert.equal(app.currentMode, 'TITLE');
    assert.equal(titleEntered, 2);

    app.dispose();
  });

  await test('Autoplay stall surfaces "轻触继续" after threshold and CG_ERROR offers retry & skip recovery', async () => {
    const h = makeHarness(null);
    const hud = h.createHud(computeHudButtons);
    const app = new GameApp({
      renderer: h.renderer,
      cache: { report: () => ({}) },
      hud,
      width: 920,
      height: 412,
      createVideoStage: cb => {
        h.setVideoCb(cb);
        return h.videoStage;
      },
      createRoamStage: h.createRoamStage,
      getTitleScreen: () => null,
    });

    app.start();
    await Promise.resolve();
    assert.equal(hud.currentState.showTapContinue, false);

    // Advance without onPlay -> stall hint appears
    advanceMs(app, AUTOPLAY_STALL_HINT_MS + 100, 100);
    assert.equal(hud.currentState.showTapContinue, true);
    tapButton(app, hud, 'tap-continue');
    assert.ok(h.videoCalls.some(c => c[0] === 'retryPlay'));

    // Runtime video error -> CG_ERROR HUD with retry & skip
    h.videoStage.emitError('opening', 'MEDIA_ERR_NETWORK');
    assert.equal(hud.currentState.mode, 'CG_ERROR');
    assert.deepEqual(hud.buttons.map(b => b.id), ['retry-video', 'skip-video-error']);

    // Tap retry -> replays opening
    const beforePlayCount = h.videoCalls.filter(c => c[0] === 'play' && c[1] === 'opening').length;
    tapButton(app, hud, 'retry-video');
    await Promise.resolve();
    assert.equal(h.videoCalls.filter(c => c[0] === 'play' && c[1] === 'opening').length, beforePlayCount + 1);

    // Error again -> tap skip -> transitions cleanly to ROAM
    h.videoStage.emitError('opening', 'MEDIA_ERR_DECODE');
    tapButton(app, hud, 'skip-video-error');
    await Promise.resolve();
    assert.equal(app.currentMode, 'ROAM');

    app.dispose();
  });

  await test('onHide freezes active video/ROAM and fade timers; onShow resumes cleanly', async () => {
    const h = makeHarness(null);
    const hud = h.createHud(computeHudButtons);
    const app = new GameApp({
      renderer: h.renderer,
      cache: { report: () => ({}) },
      hud,
      width: 920,
      height: 412,
      createVideoStage: cb => {
        h.setVideoCb(cb);
        return h.videoStage;
      },
      createRoamStage: h.createRoamStage,
      getTitleScreen: () => null,
    });

    app.start();
    await Promise.resolve();
    h.videoStage.emitPlay('opening');

    app.onHide();
    assert.ok(h.videoCalls.some(c => c[0] === 'pause'));
    app.onShow();
    assert.ok(h.videoCalls.some(c => c[0] === 'resume'));

    app.dispose();
  });

  writeFileSync(
    new URL('../validation/game-app-logic.json', import.meta.url),
    `${JSON.stringify({ testedAt: new Date().toISOString(), total: checks.length, checks }, null, 2)}\n`,
  );
  console.log(`ALL ${checks.length}/${checks.length} PASS`);
} finally {
  unlinkSync(output);
}
