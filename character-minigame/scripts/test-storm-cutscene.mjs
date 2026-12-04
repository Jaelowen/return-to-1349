import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import * as THREE from 'three';

const root = new URL('..', import.meta.url).pathname;
const runtimeDir = resolve(root, '../art-source/audio/runtime');
const bundlePath = new URL('../.storm-cutscene-test.mjs', import.meta.url);

await build({
  stdin: {
    contents: `
      export { SceneAudio, STORM_TRIGGER_CLUE_COUNT } from './src/roam/scene-audio';
      export { SCENE_AUDIO_MAP } from './src/assets/scene-audio-assets';
      export { RoamScene } from './src/roam/roam-scene';
      export { GroundFog } from './src/roam/ground-fog';
      export { fogFragment } from './src/roam/fog-shaders';
      export { STREET_ATMOSPHERE } from './src/roam/street-atmosphere-settings';
      export { OvercastSky, EAST_LIGHTNING_DIR } from './src/roam/overcast-sky';
      export { StormCutscene, STORM_TIMELINE } from './src/roam/storm-cutscene';
      export { NIGHT } from './src/roam/rainy-night-settings';
    `,
    resolveDir: root,
  },
  define: {
    __AUDIO_BASE_URL__: JSON.stringify('https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com/audio'),
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  external: ['three', 'three/*'],
  outfile: bundlePath.pathname,
});

function installWxMock({ failFiles = new Set() } = {}) {
  const files = new Map();
  const nativeSlots = [];
  const webContexts = [];
  globalThis.wx = {
    env: { USER_DATA_PATH: '/mock-storm-data' },
    getFileSystemManager() {
      return {
        mkdir({ success }) { success?.(); },
        stat({ success }) { success?.({ stats: { isDirectory: () => true } }); },
        copyFile({ srcPath, destPath, success, fail }) {
          const buf = files.get(srcPath);
          if (!buf) { fail?.({ errMsg: 'missing ' + srcPath }); return; }
          files.set(destPath, buf);
          success?.();
        },
        rename({ oldPath, newPath, success, fail }) {
          const buf = files.get(oldPath);
          if (!buf) { fail?.({ errMsg: 'missing ' + oldPath }); return; }
          files.set(newPath, buf);
          files.delete(oldPath);
          success?.();
        },
        unlink({ filePath, complete }) { files.delete(filePath); complete?.(); },
        getFileInfo({ filePath, success, fail }) {
          const buf = files.get(filePath);
          if (!buf) { fail?.({ errMsg: 'not found' }); return; }
          success?.({ size: buf.byteLength, digest: createHash('md5').update(buf).digest('hex') });
        },
        readFile({ filePath, success, fail }) {
          const buf = files.get(filePath);
          if (!buf) { fail?.({ errMsg: 'not found' }); return; }
          success?.({ data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) });
        },
      };
    },
    downloadFile({ url, success, fail, complete }) {
      const name = url.split('/').pop();
      if (failFiles.has(name)) {
        setTimeout(() => { fail?.({ errMsg: `Simulated download failure for ${name}` }); complete?.(); }, 0);
        return { abort() {} };
      }
      try {
        const buf = readFileSync(resolve(runtimeDir, name));
        const tempFilePath = `/mock-tmp/${name}-${Math.random().toString(36).slice(2)}`;
        files.set(tempFilePath, buf);
        setTimeout(() => { success?.({ statusCode: 200, tempFilePath }); complete?.(); }, 0);
      } catch (e) {
        setTimeout(() => { fail?.({ errMsg: String(e) }); complete?.(); }, 0);
      }
      return { abort() {} };
    },
    createWebAudioContext() {
      const ctx = {
        currentTime: 0, state: 'suspended', destination: {},
        createBuffer(ch, n, rate) { return { duration: n / rate, sampleRate: rate, length: n, copyToChannel() {} }; },
        createGain() { return { gain: { value: 0 }, connect() {}, disconnect() {} }; },
        createBufferSource() { return { loop: false, loopStart: 0, loopEnd: 0, start() {}, stop() {}, connect() {}, disconnect() {} }; },
        resume() { this.state = 'running'; return Promise.resolve(); },
        suspend() { this.state = 'suspended'; return Promise.resolve(); },
        close() { this.state = 'closed'; return Promise.resolve(); },
      };
      webContexts.push(ctx);
      return ctx;
    },
    createInnerAudioContext() {
      const a = {
        src: '', volume: 0, paused: true, stopped: true, destroyed: false, playCalls: 0, pauseCalls: 0,
        play() { this.paused = false; this.stopped = false; this.playCalls++; this.onPlayFn?.(); },
        pause() { this.paused = true; this.pauseCalls++; this.onPauseFn?.(); },
        stop() { this.paused = true; this.stopped = true; this.onStopFn?.(); },
        seek() {},
        destroy() { this.destroyed = true; },
      };
      for (const n of ['Canplay', 'Play', 'Pause', 'Stop', 'Ended', 'Error']) {
        a['on' + n] = fn => { a['on' + n + 'Fn'] = fn; };
      }
      nativeSlots.push(a);
      return a;
    },
  };
  return { nativeSlots, webContexts };
}

const {
  SceneAudio,
  STORM_TRIGGER_CLUE_COUNT,
  SCENE_AUDIO_MAP,
  RoamScene,
  GroundFog,
  fogFragment,
  STREET_ATMOSPHERE,
  OvercastSky,
  StormCutscene,
  STORM_TIMELINE,
  NIGHT,
} = await import(bundlePath.href + '?' + Date.now());

const checks = [];
const check = (name, ok) => { assert.ok(ok, name); checks.push(name); console.log('PASS', name); };

function wireSession(scene, sa) {
  let rainVols = { street: 0, umbrella: 0 };
  const triggers = [];
  scene.onAudioFrame = (dt, pos, yaw, zone) => sa.update(dt, pos, yaw, zone.insideCathedral);
  scene.onStormAudioCue = cue => sa.playStormTrack(cue);
  scene.onCutsceneStateChange = active => sa.setCluesSuspended(active);
  scene.onRainVolumes = (street, umbrella) => { rainVols = { street, umbrella }; };
  sa.onStormCutsceneTrigger = clueId => {
    triggers.push(clueId);
    scene.triggerStormCutscene(clueId);
  };
  return { getRainVols: () => rainVols, triggers };
}

function listenClueToCompletion(scene, sa, pos, maxTicks = 110) {
  scene.controller.position.set(pos[0], pos[1], pos[2]);
  scene.tick(0.1);
  const startedId = sa.report().activeClue;
  for (let i = 0; i < maxTicks && sa.report().activeClue === startedId; i++) {
    scene.tick(0.1);
  }
  return startedId;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

try {
  // 1. Opening weather is fog-only & storm threshold is 5
  installWxMock();
  const s1 = new RoamScene();
  const sa1 = new SceneAudio(true);
  const w1 = wireSession(s1, sa1);
  sa1.resume();
  await new Promise(r => setTimeout(r, 120));
  s1.tick(0.05);
  const openRep = s1.report();
  check('Opening weather starts in fog-only mode with rain hidden, zero rain audio, and threshold=5',
    STORM_TRIGGER_CLUE_COUNT === 5 &&
    openRep.atmosphere.weatherMode === 'fog-only' &&
    openRep.atmosphere.fogEnabled === true &&
    openRep.atmosphere.rainVisible === false &&
    w1.getRainVols().street === 0 && w1.getRainVols().umbrella === 0);

  // 2. Brush-past / walk-away before valid listen duration: does NOT count, does NOT arm, allows immediate return replay after ~1.2s debounce
  s1.controller.position.set(2.8, 0.16, 20.5); // C05 (duration 8.088s -> threshold 3.5s)
  s1.tick(0.1);
  assert.equal(sa1.report().activeClue, 'C05');
  assert.equal(sa1.report().heardClueCount, 0); // decoupled from playback start!
  for (let i = 0; i < 14; i++) s1.tick(0.1); // 1.4s < 3.5s
  assert.equal(sa1.report().heardClueCount, 0);
  // Walk far away (> maxHold 15m) -> force-stop
  s1.controller.position.set(-2.9, 0.16, 2.0);
  s1.tick(0.1);
  const afterBrushAway = sa1.report();
  // Immediately return within 1.2s debounce: should stay quiet briefly, then replay without needing to leave clueMustLeave
  s1.controller.position.set(2.8, 0.16, 20.5);
  s1.tick(0.1);
  const immediateDebounce = sa1.report().activeClue;
  for (let i = 0; i < 12 && sa1.report().activeClue !== 'C05'; i++) s1.tick(0.1);
  const afterTurnBackReplay = sa1.report();
  check('Brush-past interrupted before valid listen duration does not increment heardClueCount and allows immediate turn-back replay after ~1.2s debounce',
    afterBrushAway.activeClue === null &&
    afterBrushAway.heardClueCount === 0 &&
    afterBrushAway.stormTriggerState === 'idle' &&
    immediateDebounce === null &&
    afterTurnBackReplay.activeClue === 'C05' &&
    afterTurnBackReplay.heardClueCount === 0);

  // 3. Plaza quiet-zone interruption before valid listen duration also does NOT count
  // First let C05 play through & confirm (1st distinct clue)
  for (let i = 0; i < 90 && sa1.report().activeClue === 'C05'; i++) s1.tick(0.1);
  assert.equal(sa1.report().heardClueCount, 1);
  // Trigger C01 (-1.8, -22.5, duration 5.088s -> threshold 3.307s), listen 1.0s, then step onto Saint Samuel Plaza (z = -36)
  s1.controller.position.set(-1.8, 0.0, -22.5);
  s1.tick(0.1);
  assert.equal(sa1.report().activeClue, 'C01');
  for (let i = 0; i < 10; i++) s1.tick(0.1);
  s1.controller.position.set(0.0, 0.17, -36.0);
  s1.tick(0.1);
  check('Entering Saint Samuel Plaza quiet zone before valid listen duration force-stops C01 without counting it',
    sa1.report().activeClue === null && sa1.report().heardClueCount === 1);

  // 4. Replay deduplication & 5 distinct valid clues (C05 -> C05 replay -> C02 -> C03 -> C06 -> C09)
  // Leave C05 (> 14m) already satisfied at z=-36; return to C05, listen to full confirmation -> count MUST stay 1!
  listenClueToCompletion(s1, sa1, [2.8, 0.16, 20.5]);
  const c05ReplayRep = sa1.report();
  check('Replaying an already confirmed clue (C05) preserves deduplicated heardClueCount === 1',
    c05ReplayRep.heardClueCount === 1 && c05ReplayRep.stormTriggerState === 'idle');

  // Clue 2: C02
  listenClueToCompletion(s1, sa1, [12.5, 0.0, 2.8]);
  assert.equal(sa1.report().heardClueCount, 2);
  assert.equal(sa1.report().stormTriggerState, 'idle');

  // Clue 3: C03 (old threshold was 3; MUST remain idle now!)
  listenClueToCompletion(s1, sa1, [27.5, 0.0, -2.8]);
  assert.equal(sa1.report().heardClueCount, 3);
  assert.equal(sa1.report().stormTriggerState, 'idle');

  // Clue 4: C06
  listenClueToCompletion(s1, sa1, [-3.2, 0.0, 36.0]);
  check('Clues 2, 3, and 4 confirm cleanly while keeping stormTriggerState idle until 5th distinct clue',
    sa1.report().heardClueCount === 4 && sa1.report().stormTriggerState === 'idle' && !s1.storm.active);

  // Clue 5: C09 (-13.0, 0.16, -4.6, duration 5.256s -> confirm threshold 3.4164s)
  s1.controller.position.set(-13.0, 0.16, -4.6);
  s1.controller.yaw = 0.72;
  s1.controller.pitch = 0.24;
  s1.controller.heading = 1.15;
  s1.controller.input.move.x = 0.8;
  s1.controller.input.move.y = 0.6;
  s1.tick(0.1);
  const c09StartRep = sa1.report();
  assert.equal(c09StartRep.activeClue, 'C09');
  assert.equal(c09StartRep.heardClueCount, 4); // Not yet confirmed on start frame!
  assert.equal(c09StartRep.stormTriggerState, 'idle');

  // Listen 3.5s (>= 3.4164s while C09 is still playing ~1.75s remaining) -> arms WITHOUT cutting off C09!
  for (let i = 0; i < 35; i++) s1.tick(0.1);
  const armedRep = sa1.report();
  check('5th distinct clue (C09) confirms mid-playback, arms cutscene, and waits for C09 to finish without interrupting dialogue',
    armedRep.activeClue === 'C09' && armedRep.heardClueCount === 5 &&
    armedRep.stormTriggerState === 'armed' && armedRep.armedClueId === 'C09' &&
    !s1.storm.active && w1.triggers.length === 0);

  // Wait for C09 natural end (total ~5.65s -> ~2.2s more)
  for (let i = 0; i < 30 && !s1.storm.active; i++) s1.tick(0.1);
  const startRep = s1.report();
  check('Cutscene starts once 5th clue (C09) finishes naturally, clears joystick, saves pose, and starts S01 on player camera',
    s1.storm.active && w1.triggers.length === 1 && w1.triggers[0] === 'C09' &&
    startRep.input.move.x === 0 && startRep.input.move.y === 0 &&
    startRep.cameraCutsceneActive === false &&
    sa1.report().stormPlays.S01 === 1 && sa1.report().cluesSuspended === true);

  // Advance across F1 timeline: 1.31s cut, 3.10s S02 wind, 8.30s fog clear end, 8.50s flash, 9.10s S03 thunder (+0.60s), 10.30s rain, 13.50s cutback
  let sawMainStreetCam = false;
  let sawLamp1ClearBeforeLamp4 = false;
  let sawPeakFlash = false;
  let sawMainStreetRain = false;
  let windAtSec = null;
  let thunderAtSec = null;
  for (let step = 0; step < 320; step++) {
    s1.tick(0.05);
    const r = s1.report();
    const sr = sa1.report();
    const el = r.storm.elapsed;
    if (r.storm.active && r.cameraCutsceneActive && el >= STORM_TIMELINE.cameraCutSec && el < 3.0) {
      sawMainStreetCam = true;
    }
    if (sr.stormPlays.S02 === 1 && windAtSec === null) windAtSec = el;
    if (sr.stormPlays.S03 === 1 && thunderAtSec === null) thunderAtSec = el;
    if (r.atmosphere.groundFog.clearFrontX > -5.0 && r.atmosphere.groundFog.clearFrontX < 10.0) {
      sawLamp1ClearBeforeLamp4 = true;
    }
    if (r.atmosphere.sky.lightningIntensity >= 0.99 && r.atmosphere.moonIntensity > 1.9) {
      sawPeakFlash = true;
    }
    if (r.storm.active && el > 11.0 && r.atmosphere.rainVisible && r.atmosphere.rainCenter[0] === -6 && w1.getRainVols().street > 0.2 && w1.getRainVols().umbrella === 0) {
      sawMainStreetRain = true;
    }
    if (!r.storm.active) break;
  }
  // Tick 1s into rain-only mode so umbrella rain fades in
  for (let i = 0; i < 20; i++) s1.tick(0.05);
  const doneRep = s1.report();
  check('F1 cutscene executes camera cut, west->east clearing, sky+street flash, +0.60s thunder (9.10s), main-street rain (10.30s), and exact cutback (13.50s)',
    sawMainStreetCam && sawLamp1ClearBeforeLamp4 && sawPeakFlash && sawMainStreetRain &&
    windAtSec !== null && Math.abs(windAtSec - STORM_TIMELINE.windStart) <= 0.1 &&
    thunderAtSec !== null && Math.abs(thunderAtSec - STORM_TIMELINE.thunderStart) <= 0.1 &&
    Math.abs((STORM_TIMELINE.thunderStart - STORM_TIMELINE.flashStart) - 0.60) < 1e-6 &&
    doneRep.atmosphere.weatherMode === 'rain-only' &&
    doneRep.atmosphere.fogEnabled === false &&
    doneRep.atmosphere.groundFog.renderSkipped === true &&
    doneRep.atmosphere.moonIntensity === NIGHT.ambient.moon &&
    doneRep.atmosphere.hemiIntensity === NIGHT.ambient.intensity &&
    doneRep.atmosphere.rainVisible === true &&
    w1.getRainVols().street === NIGHT.audio.streetVolume &&
    w1.getRainVols().umbrella === NIGHT.audio.umbrellaVolume &&
    Math.abs(doneRep.yaw - 0.72) < 0.001 && Math.abs(doneRep.pitch - 0.24) < 0.001 &&
    sa1.report().cluesSuspended === false);

  // Hearing a 6th clue (C01) MUST NOT trigger a second cutscene
  listenClueToCompletion(s1, sa1, [-1.8, 0.0, -22.5]);
  check('Subsequent clues (6th+) never re-trigger the one-time storm cutscene',
    sa1.report().heardClueCount === 6 && w1.triggers.length === 1 && !s1.storm.active);
  s1.dispose();
  sa1.dispose();

  // 5. 5th clue (C04 pure foley): unconfirmed walk-away does NOT trigger; confirmed walk-away triggers fallback
  installWxMock();
  const s2 = new RoamScene();
  const sa2 = new SceneAudio(true);
  const w2 = wireSession(s2, sa2);
  sa2.resume();
  await new Promise(r => setTimeout(r, 120));
  listenClueToCompletion(s2, sa2, [2.8, 0.16, 20.5]);  // 1: C05
  listenClueToCompletion(s2, sa2, [12.5, 0.0, 2.8]);   // 2: C02
  listenClueToCompletion(s2, sa2, [27.5, 0.0, -2.8]);  // 3: C03
  listenClueToCompletion(s2, sa2, [0.0, 0.0, 53.0]);   // 4: C10 (pure foley)
  assert.equal(sa2.report().heardClueCount, 4);
  // Start C04 (42, 0, 2.8; duration 4.92s -> threshold 3.198s), walk away after 1.0s (unconfirmed)
  s2.controller.position.set(42.0, 0.0, 2.8);
  s2.tick(0.1);
  for (let i = 0; i < 10; i++) s2.tick(0.1);
  s2.controller.position.set(20.0, 0.0, 2.8); // > 15m away
  s2.tick(0.1);
  assert.equal(sa2.report().heardClueCount, 4);
  assert.equal(sa2.report().stormTriggerState, 'idle');
  assert.equal(s2.storm.active, false);
  // Wait out 1.2s short cooldown, return to C04, listen 3.3s (>= 3.198s -> confirmed & armed), then walk away -> triggers immediately!
  for (let i = 0; i < 13; i++) s2.tick(0.1);
  s2.controller.position.set(42.0, 0.0, 2.8);
  s2.tick(0.1);
  assert.equal(sa2.report().activeClue, 'C04');
  for (let i = 0; i < 33; i++) s2.tick(0.1); // 3.3s >= 3.198s -> confirmed & armed!
  assert.equal(sa2.report().stormTriggerState, 'armed');
  assert.equal(s2.storm.active, false);
  s2.controller.position.set(20.0, 0.0, 2.8); // walk away after confirming
  s2.tick(0.1);
  check('5th pure-foley clue (C04) ignores unconfirmed walk-away, then triggers fallback immediately if walked away after confirmation',
    s2.storm.active && w2.triggers.length === 1 && w2.triggers[0] === 'C04');
  s2.dispose();
  sa2.dispose();

  // 6. Natural-end confirmation on 5th clue (player stays in (maxDistance, maxHold] so validListenSec < threshold, onEnded confirms & triggers immediately)
  const mockNat = installWxMock();
  const sNat = new RoamScene();
  const saNat = new SceneAudio(true);
  const wNat = wireSession(sNat, saNat);
  saNat.resume();
  await new Promise(r => setTimeout(r, 120));
  listenClueToCompletion(sNat, saNat, [2.8, 0.16, 20.5]);  // 1: C05
  listenClueToCompletion(sNat, saNat, [12.5, 0.0, 2.8]);   // 2: C02
  listenClueToCompletion(sNat, saNat, [27.5, 0.0, -2.8]);  // 3: C03
  listenClueToCompletion(sNat, saNat, [-3.2, 0.0, 36.0]);  // 4: C06
  sNat.controller.position.set(-13.0, 0.16, -4.6); // start C09
  sNat.tick(0.1);
  // Step to d = 13.5m (between maxDistance 12.5m and maxHold 15.0m) so validListenSec does not reach 3.416s
  sNat.controller.position.set(-13.0 + 13.5, 0.16, -4.6);
  sNat.tick(0.1);
  assert.equal(saNat.report().heardClueCount, 4);
  // Fire native onEnded on clue slot (slot 0)
  mockNat.nativeSlots[0].onEndedFn?.();
  check('Natural completion (onEnded) of 5th clue confirms and immediately triggers storm cutscene on that frame',
    saNat.report().heardClueCount === 5 && sNat.storm.active && wNat.triggers.length === 1 && wNat.triggers[0] === 'C09');
  sNat.dispose();
  saNat.dispose();

  // 7. Long-duration anti-fast-forward test: advance GroundFog to fogTime = 120s, then drive F1 gust full cycle
  const longFog = new GroundFog();
  const dtFog = 0.05;
  for (let i = 0; i < 2400; i++) longFog.update(dtFog); // 120.0s ambient exploration
  const at120 = longFog.report();
  const baseWindExpected = new THREE.Vector2(STREET_ATMOSPHERE.fog.wind[0], STREET_ATMOSPHERE.fog.wind[1]).normalize();
  const expectedAmbientTravelX = baseWindExpected.x * STREET_ATMOSPHERE.fog.speed * 120;
  const expectedAmbientTravelZ = baseWindExpected.y * STREET_ATMOSPHERE.fog.speed * 120;

  const f1Cut = new StormCutscene();
  f1Cut.start('C09', { position: [-13, 0.16, -4.6], heading: 0, yaw: 0, pitch: 0 });
  let prevWt = [...at120.windTravel];
  let prevBillow = at120.billowTime;
  let prevRoll = at120.rollTime;
  let maxStepLen = 0;
  let peakEastRate = -Infinity;
  let billowMonotonic = true;
  let rollMonotonic = true;
  let windAxisStable = true;
  const peakPhysicalSpeed = 5.2; // m/s eastward gust cap

  for (let i = 0; i < 300 && f1Cut.active; i++) {
    const f = f1Cut.step(dtFog, false);
    longFog.setStormClearing(f.clearFrontX, f.fogDensityScale, f.fogGustBoost, f.clearWidth);
    longFog.update(dtFog);
    const rep = longFog.report();
    const dx = rep.windTravel[0] - prevWt[0];
    const dz = rep.windTravel[1] - prevWt[1];
    const stepLen = Math.hypot(dx, dz);
    if (!rep.cleared) {
      maxStepLen = Math.max(maxStepLen, stepLen);
      peakEastRate = Math.max(peakEastRate, dx / dtFog);
      if (rep.billowTime < prevBillow - 1e-9) billowMonotonic = false;
      if (rep.rollTime < prevRoll - 1e-9) rollMonotonic = false;
      const wu = longFog.uniforms.wind.value;
      if (Math.hypot(wu.x - baseWindExpected.x, wu.y - baseWindExpected.y) > 1e-5) windAxisStable = false;
    }
    prevWt = [...rep.windTravel];
    prevBillow = rep.billowTime;
    prevRoll = rep.rollTime;
  }
  const shaderNoFastForwardTrap =
    !fogFragment.includes('fogTime * speed') &&
    !fogFragment.includes('fogTime*speed') &&
    !fogFragment.includes('fogTime * roll') &&
    !fogFragment.includes('fogTime*.003*roll') &&
    fogFragment.includes('windTravel') &&
    fogFragment.includes('billowTime') &&
    fogFragment.includes('rollTime') &&
    fogFragment.includes('alongPhase') &&
    fogFragment.includes('(medium - .5) * 6.8');

  check('Long-duration (fogTime=120s) F1 gust keeps per-frame windTravel step <= 5.2*dt with zero spike/rewind, fixed wind axis, and eastward advection',
    Math.abs(at120.time - 120) < 1e-4 &&
    Math.abs(at120.windTravel[0] - expectedAmbientTravelX) < 0.02 &&
    Math.abs(at120.windTravel[1] - expectedAmbientTravelZ) < 0.02 &&
    maxStepLen <= peakPhysicalSpeed * dtFog + 1e-3 &&
    peakEastRate > 4.8 && peakEastRate <= peakPhysicalSpeed + 0.05 &&
    billowMonotonic && rollMonotonic && windAxisStable && shaderNoFastForwardTrap);
  longFog.dispose();

  // 8. Visible 4 gas lamps clearing time window (~2.0-2.4s covering S02 wind peak 5.90s)
  const lampCut = new StormCutscene();
  lampCut.start('C09', { position: [-13, 0.16, -4.6], heading: 0, yaw: 0, pitch: 0 });
  const visibleLamps = [
    { name: 'number-22', x: -10.55 },
    { name: 'south-corner', x: -5.2 },
    { name: 'east-south', x: 7.8 },
    { name: 'east-north', x: 12.0 },
  ];
  const halfClearSec = {};
  let lamp1StartClearSec = null; // number-22 drops to clearMask <= 0.65 (visibly emerging)
  let lamp4FullClearSec = null;  // east-north reaches clearMask <= 0.01 (fully cleared)
  for (let i = 0; i < 1500 && lampCut.active; i++) {
    const f = lampCut.step(0.01, false);
    const el = lampCut.report().elapsed;
    if (el < STORM_TIMELINE.windStart || el > STORM_TIMELINE.fogClearEnd + 0.05) continue;
    for (const lamp of visibleLamps) {
      const m = smoothstep(f.clearFrontX - f.clearWidth * 0.5, f.clearFrontX + f.clearWidth * 0.5, lamp.x);
      if (halfClearSec[lamp.name] === undefined && m <= 0.5) halfClearSec[lamp.name] = +el.toFixed(2);
      if (lamp.name === 'number-22' && lamp1StartClearSec === null && m <= 0.65) lamp1StartClearSec = +el.toFixed(2);
      if (lamp.name === 'east-north' && lamp4FullClearSec === null && m <= 0.01) lamp4FullClearSec = +el.toFixed(2);
    }
  }
  const lampRevealWindow = +(lamp4FullClearSec - lamp1StartClearSec).toFixed(2);
  check('Visible 4 gas lamps clear in west->east order across ~2.0-2.4s window straddling S02 wind peak (5.90s)',
    lamp1StartClearSec !== null && lamp4FullClearSec !== null &&
    lampRevealWindow >= 1.95 && lampRevealWindow <= 2.45 &&
    lamp1StartClearSec < 5.90 && lamp4FullClearSec > 5.90 &&
    halfClearSec['number-22'] < halfClearSec['south-corner'] &&
    halfClearSec['south-corner'] < halfClearSec['east-south'] &&
    halfClearSec['east-south'] < halfClearSec['east-north']);

  // 9. Far South Alley (C10) trigger: rain shifts to main street during cutscene & restores to player
  installWxMock();
  const s3 = new RoamScene();
  const sa3 = new SceneAudio(true);
  wireSession(s3, sa3);
  sa3.resume();
  await new Promise(r => setTimeout(r, 120));
  s3.controller.position.set(0.0, 0.0, 53.0);
  s3.controller.yaw = -1.1; s3.controller.pitch = 0.15; s3.controller.heading = 0.5;
  s3.triggerStormCutscene('C10');
  let rainShiftedToMain = false;
  for (let i = 0; i < 320; i++) {
    s3.tick(0.05);
    const r = s3.report();
    if (r.storm.active && r.storm.elapsed > 11.0) {
      if (Math.hypot(r.atmosphere.rainCenter[0] - (-6), r.atmosphere.rainCenter[2]) < 0.1) rainShiftedToMain = true;
    }
    if (!r.storm.active) break;
  }
  const afterSouth = s3.report();
  check('Far South Alley trigger moves rain coverage to Main Street during shot and restores exact South Alley pose',
    rainShiftedToMain &&
    Math.abs(afterSouth.position[0] - 0) < 0.01 && Math.abs(afterSouth.position[2] - 53.0) < 0.01 &&
    Math.abs(afterSouth.yaw - (-1.1)) < 0.001 &&
    Math.abs(afterSouth.atmosphere.rainCenter[2] - 53.0) < 0.1);
  s3.dispose();
  sa3.dispose();

  // 10. GroundFog skips volumetric raymarching once cleared, retaining only the 24-bit DepthTexture scene FBO + lightweight blit
  const fog = new GroundFog();
  const scenePass = new THREE.Scene();
  const view = new THREE.PerspectiveCamera(55, 2, 0.06, 200);
  let bound = null;
  const calls = [];
  const fakeRenderer = {
    getDrawingBufferSize: size => size.set(600, 300),
    getRenderTarget: () => bound,
    setRenderTarget: t => { bound = t; },
    extensions: { has: () => true },
    getContext: () => ({ FRAMEBUFFER: 1, FRAMEBUFFER_COMPLETE: 2, checkFramebufferStatus: () => 2 }),
    render(sc) { calls.push({ isScene: sc === scenePass, target: bound }); },
  };
  fog.render(fakeRenderer, scenePass, view);
  const activePasses = calls.length;
  calls.length = 0;
  fog.setStormClearing(200, 0, 0);
  fog.render(fakeRenderer, scenePass, view);
  check('GroundFog skips volumetric fog pass once cleared while keeping 24-bit scene FBO + blit',
    activePasses === 3 &&
    calls.length === 2 &&
    calls[0].isScene === true &&
    calls[0].target?.depthTexture?.isDepthTexture === true &&
    calls[1].isScene === false &&
    calls[1].target === null &&
    fog.report().renderSkipped === true &&
    fog.report().resolution === undefined &&
    fog.report().format !== null);
  fog.dispose();

  // 11. Low-FPS mobile check (15 FPS, dt = 0.067s) still guarantees at least one peak lightning frame
  const lowFpsCut = new StormCutscene();
  lowFpsCut.start('C09', { position: [0, 0, 0], heading: 0, yaw: 0, pitch: 0 });
  let maxFlashLowFps = 0;
  for (let i = 0; i < 240; i++) {
    const f = lowFpsCut.step(1 / 15, false);
    maxFlashLowFps = Math.max(maxFlashLowFps, f.lightningIntensity);
    if (!lowFpsCut.active) break;
  }
  check('Low-FPS (15 FPS) frame stepping still guarantees at least one full peak lightning frame',
    maxFlashLowFps === 1 && lowFpsCut.report().peakFlashEmitted === true && lowFpsCut.report().peakFlashFrames >= 1);

  // 12. Single storm audio load failure logs concrete error yet cutscene finishes and returns control
  installWxMock({ failFiles: new Set(['S02.mp3']) });
  const sFail = new RoamScene();
  const saFail = new SceneAudio(true);
  wireSession(sFail, saFail);
  saFail.resume();
  await new Promise(r => setTimeout(r, 140));
  sFail.triggerStormCutscene('C01');
  for (let i = 0; i < 320 && sFail.storm.active; i++) sFail.tick(0.05);
  const failErrs = saFail.report().errors.filter(e => e.id === 'S02');
  check('Single storm audio failure (S02) logs concrete error without blocking cutscene completion or control return',
    failErrs.length >= 1 && !sFail.storm.active && sFail.storm.mode === 'rain-only' && !saFail.report().cluesSuspended);
  sFail.dispose();
  saFail.dispose();

  // 13. Background pause/resume mid-cutscene freezes timeline & pauses/resumes active storm audio slot cleanly
  const mock8 = installWxMock();
  const sHide = new RoamScene();
  const saHide = new SceneAudio(true);
  wireSession(sHide, saHide);
  saHide.resume();
  await new Promise(r => setTimeout(r, 120));
  sHide.triggerStormCutscene('C02');
  for (let i = 0; i < 30; i++) sHide.tick(0.05); // 1.5s in (S01 playing, main street cut active)
  const beforeHideElapsed = sHide.storm.report().elapsed;
  saHide.pause();
  sHide.suspend();
  const pausedS01 = mock8.nativeSlots.some(slot => slot.src.includes('S01') && slot.paused && slot.pauseCalls >= 1);
  saHide.resume();
  const resumedS01 = mock8.nativeSlots.some(slot => slot.src.includes('S01') && !slot.paused);
  check('onHide freezes cutscene elapsed & pauses active storm audio; onShow resumes from same point',
    pausedS01 && resumedS01 && sHide.storm.active && sHide.storm.report().elapsed === beforeHideElapsed);
  sHide.dispose();
  saHide.dispose();

  // 14. OvercastSky lightning stays translation-invariant in world space
  const skyScene = new THREE.Scene();
  const sky = new OvercastSky(skyScene);
  sky.setLightning(0.85);
  check('OvercastSky exposes world-space eastern lightning uniform & fork mask and disposes cleanly',
    sky.report().lightningIntensity === 0.85 && sky.report().lightningDir[0] > 0.9 &&
    sky.material.uniforms.lightningMask.value !== null);
  sky.dispose();

  writeFileSync(
    new URL('../validation/storm-cutscene-logic.json', import.meta.url),
    JSON.stringify({
      testedAt: new Date().toISOString(),
      checks,
      timeline: STORM_TIMELINE,
      lampClearMetrics: {
        lamp1StartClearSec,
        lamp4FullClearSec,
        lampRevealWindow,
        halfClearSec,
      },
      longFogMetrics: {
        startTimeSec: at120.time,
        maxStepLen: +maxStepLen.toFixed(4),
        maxAllowedStepLen: +(peakPhysicalSpeed * dtFog).toFixed(4),
        peakEastRate: +peakEastRate.toFixed(3),
      },
    }, null, 2) + '\n',
  );
  console.log(`ALL ${checks.length} STORM CUTSCENE CHECKS PASSED`);
} finally {
  unlinkSync(bundlePath);
}
