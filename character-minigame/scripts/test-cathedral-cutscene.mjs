import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const root = new URL('..', import.meta.url).pathname;
const runtimeDir = resolve(root, '../art-source/audio/runtime');
const bundlePath = new URL('../.cathedral-cutscene-test.mjs', import.meta.url);

await build({
  stdin: {
    contents: `
      export { SceneAudio, STORM_TRIGGER_CLUE_COUNT, CATHEDRAL_TRIGGER_CLUE_COUNT } from './src/roam/scene-audio';
      export { SCENE_AUDIO_ASSETS, SCENE_AUDIO_MAP } from './src/assets/scene-audio-assets';
      export { RoamScene } from './src/roam/roam-scene';
      export { CathedralCutscene, CATHEDRAL_TIMELINE } from './src/roam/cathedral-cutscene';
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
    env: { USER_DATA_PATH: '/mock-cathedral-data' },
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

async function loadHeadlessCathedral() {
  const cathRaw = readFileSync(new URL('../../art-source/Backlund/saint-samuel-cathedral.glb', import.meta.url));
  const cathJlen = cathRaw.readUInt32LE(12);
  const cathJson = JSON.parse(cathRaw.subarray(20, 20 + cathJlen));
  cathJson.materials = cathJson.materials.map(m => ({ name: m.name, pbrMetallicRoughness: {}, emissiveFactor: m.emissiveFactor || [0, 0, 0] }));
  delete cathJson.images;
  delete cathJson.textures;
  let cathChunk = Buffer.from(JSON.stringify(cathJson));
  cathChunk = Buffer.concat([cathChunk, Buffer.alloc((4 - cathChunk.length % 4) % 4, 32)]);
  const cathBin = cathRaw.subarray(20 + cathJlen);
  const cathBuf = Buffer.alloc(20 + cathChunk.length + cathBin.length);
  cathRaw.copy(cathBuf, 0, 0, 12);
  cathBuf.writeUInt32LE(cathBuf.length, 8);
  cathBuf.writeUInt32LE(cathChunk.length, 12);
  cathBuf.writeUInt32LE(0x4e4f534a, 16);
  cathChunk.copy(cathBuf, 20);
  cathBin.copy(cathBuf, 20 + cathChunk.length);
  return new GLTFLoader().parseAsync(cathBuf.buffer.slice(cathBuf.byteOffset, cathBuf.byteOffset + cathBuf.byteLength), '');
}

const {
  SceneAudio,
  STORM_TRIGGER_CLUE_COUNT,
  CATHEDRAL_TRIGGER_CLUE_COUNT,
  SCENE_AUDIO_ASSETS,
  RoamScene,
  CATHEDRAL_TIMELINE,
  NIGHT,
} = await import(bundlePath.href + '?' + Date.now());

const checks = [];
const check = (name, ok) => { assert.ok(ok, name); checks.push(name); console.log('PASS', name); };

function wireSession(scene, sa) {
  let rainVols = { street: 0, umbrella: 0 };
  const stormTriggers = [];
  const cathedralTriggers = [];
  scene.onDoorOpenStart = cutscene => sa.playDoorOpen(cutscene);
  scene.onLockedDoorBump = () => sa.playLockedDoorBump();
  scene.onAudioFrame = (dt, pos, yaw, zone) => sa.update(dt, pos, yaw, zone.insideCathedral);
  scene.onStormAudioCue = cue => sa.playStormTrack(cue);
  scene.onCathedralAudioCue = cue => {
    if (cue === 'H02') sa.playStarChime();
    else if (cue === 'H03') sa.playAltarResonance();
  };
  scene.onHallLoopOverride = gain => sa.setHallLoopOverride(gain);
  scene.onRainVolumes = (street, umbrella) => { rainVols = { street, umbrella }; };
  scene.onCutsceneStateChange = active => sa.setCluesSuspended(active);
  sa.onStormCutsceneTrigger = clueId => {
    stormTriggers.push(clueId);
    scene.triggerStormCutscene(clueId);
  };
  sa.onCathedralCutsceneTrigger = clueId => {
    cathedralTriggers.push(clueId);
    scene.triggerCathedralCutscene(clueId);
  };
  return { getRainVols: () => rainVols, stormTriggers, cathedralTriggers };
}

function listenClueToCompletion(scene, sa, pos, maxTicks = 120) {
  scene.controller.position.set(pos[0], pos[1], pos[2]);
  scene.tick(0.1);
  const startedId = sa.report().activeClue;
  for (let i = 0; i < maxTicks && sa.report().activeClue === startedId; i++) {
    scene.tick(0.1);
  }
  return startedId;
}

try {
  // 1. Pre-7 locked state, preserved moonlight, dark stars & locked door D02 bump + 8.0s cooldown
  installWxMock();
  const s1 = new RoamScene();
  s1.addCathedral(await loadHeadlessCathedral());
  const sa1 = new SceneAudio(true);
  const w1 = wireSession(s1, sa1);
  sa1.resume();
  await new Promise(r => setTimeout(r, 150));
  s1.tick(0.05);

  const initCath = s1.report().cathedral;
  check('Pre-7 cathedral starts locked with 7 dark stars, zero shafts, and full exterior moonlight preserved (86 / 12.5)',
    CATHEDRAL_TRIGGER_CLUE_COUNT === 7 &&
    STORM_TRIGGER_CLUE_COUNT === 5 &&
    SCENE_AUDIO_ASSETS.length === 28 &&
    sa1.report().cache.ready === 28 &&
    initCath.doorMode === 'locked' &&
    initCath.doorState === 'closed' &&
    initCath.doorOpen === false &&
    initCath.starLights.length === 7 &&
    initCath.starLights.every(u => u.normalized === 0 && u.emissive === 0 && u.shaftOpacity === 0) &&
    initCath.exteriorLightIntensities.Cathedral_Moon_Canopy === 86 &&
    initCath.exteriorLightIntensities.Cathedral_Portico_Moonwash === 12.5);

  // Walk up steps to locked door and push north -> blocked + D02 fires ONCE, then suppressed during 11.0s cooldown
  s1.controller.position.set(0, 0.80, -46.2);
  s1.controller.yaw = 0;
  s1.controller.input.move.x = 0;
  s1.controller.input.move.y = 1;
  for (let i = 0; i < 30; i++) s1.tick(0.05); // 1.5s continuous pushing against locked door
  const afterPush1 = sa1.report();
  assert.equal(s1.report().cathedral.doorState, 'closed');
  assert.equal(s1.report().cathedral.doorOpen, false);
  assert.ok(s1.controller.position.z > -47.0, 'Locked door must block passage');
  // Continue pushing another 8.0s (9.5s total, still inside 11.0s cooldown) -> must stay 1
  for (let i = 0; i < 160; i++) s1.tick(0.05);
  const insideCooldown = sa1.report();
  // Wait out remaining cooldown (> 11.0s total since first bump), push diagonally (pushZ = -0.10 < -0.05) -> fires 2nd time
  for (let i = 0; i < 40; i++) s1.tick(0.05); // clear remaining cooldown with straight push? First let cooldown expire while idle!
  s1.controller.input.clear();
  for (let i = 0; i < 230; i++) s1.tick(0.05); // wait full 11.5s after any prior trigger so cooldown is guaranteed 0
  const beforeDiagonalPlays = sa1.report().doorLockedPlays;
  s1.controller.position.set(0, 0.80, -46.6);
  s1.controller.yaw = 0;
  s1.controller.input.move.x = 0.85;
  s1.controller.input.move.y = 0.10; // diagonal push: pushZ = -0.10 (between -0.15 and -0.05)
  for (let i = 0; i < 20; i++) s1.tick(0.05);
  const afterDiagonal = sa1.report();
  // Walk away from the door while D02 is playing -> must NOT cut off voice, and cooldown remains active
  s1.controller.input.clear();
  s1.controller.position.set(0, 0.17, -38.0);
  for (let i = 0; i < 40; i++) s1.tick(0.05); // 2.0s elapsed out of 8.28s voice
  const afterWalkAwayCooldown = sa1.report().doorLockedCooldown;
  // Wait out remaining cooldown, then turn away from door (pushing south, pushZ > 0) -> must NOT trigger
  for (let i = 0; i < 200; i++) s1.tick(0.05);
  s1.controller.position.set(0, 0.80, -46.6);
  s1.controller.yaw = 0;
  s1.controller.input.move.x = 0;
  s1.controller.input.move.y = -1; // facing/pushing away (south)
  for (let i = 0; i < 10; i++) s1.tick(0.05);
  const afterTurnAway = sa1.report();
  s1.controller.input.clear();
  check('Pushing locked cathedral door (straight & diagonal pushZ < -0.05) triggers D02 voice guide with 11.0s cooldown, ignores turning away, and keeps door closed',
    afterPush1.doorLockedPlays === 1 &&
    insideCooldown.doorLockedPlays === 1 &&
    afterDiagonal.doorLockedPlays === beforeDiagonalPlays + 1 &&
    afterWalkAwayCooldown > 5.0 &&
    afterTurnAway.doorLockedPlays === afterDiagonal.doorLockedPlays &&
    afterTurnAway.doorOpenPlays === 0);

  // 2. Clues 1-6 (including 5th clue storm cutscene) keep cathedral locked & stars dark
  listenClueToCompletion(s1, sa1, [2.8, 0.16, 20.5]);   // 1: C05
  listenClueToCompletion(s1, sa1, [12.5, 0.0, 2.8]);    // 2: C02
  listenClueToCompletion(s1, sa1, [27.5, 0.0, -2.8]);   // 3: C03
  listenClueToCompletion(s1, sa1, [-3.2, 0.0, 36.0]);   // 4: C06
  listenClueToCompletion(s1, sa1, [-13.0, 0.16, -4.6]); // 5: C09 -> storm cutscene
  assert.equal(w1.stormTriggers.length, 1);
  assert.equal(s1.storm.active, true);
  while (s1.storm.active) s1.tick(0.05);
  for (let i = 0; i < 20; i++) s1.tick(0.05); // finish umbrella rain fade-in (0.55 / 0.23)

  listenClueToCompletion(s1, sa1, [42.0, 0.0, 2.8]);    // 6: C04
  const after6 = s1.report();
  const saAfter6 = sa1.report();
  check('Clues 1-6 (including storm cutscene at clue 5) keep cathedral locked, stars dark, and cathedralTriggerState idle',
    saAfter6.heardClueCount === 6 &&
    saAfter6.cathedralTriggerState === 'idle' &&
    w1.cathedralTriggers.length === 0 &&
    after6.cathedral.doorMode === 'locked' &&
    after6.cathedral.doorState === 'closed' &&
    after6.cathedral.starLights.every(u => u.emissive === 0) &&
    w1.getRainVols().street === NIGHT.audio.streetVolume &&
    w1.getRainVols().umbrella === NIGHT.audio.umbrellaVolume);

  // 3. 7th clue brush-past (unconfirmed interruption) does NOT trigger; valid listen arms without cutting off dialogue, then triggers on natural completion
  // Approach C10 at far South Alley (0, 0, 53.0, duration 6.648s -> confirm threshold 3.5s)
  s1.controller.position.set(0, 0, 53.0);
  s1.tick(0.1);
  assert.equal(sa1.report().activeClue, 'C10');
  for (let i = 0; i < 12; i++) s1.tick(0.1); // 1.2s < 3.5s
  s1.controller.position.set(0, 0, 30.0); // walk far away -> force stop before confirmation
  s1.tick(0.1);
  assert.equal(sa1.report().heardClueCount, 6);
  assert.equal(sa1.report().cathedralTriggerState, 'idle');
  assert.equal(s1.cathedralCutscene.active, false);

  // Wait 1.3s short debounce, return to C10 with custom pose, listen to confirmation mid-playback
  for (let i = 0; i < 13; i++) s1.tick(0.1);
  s1.controller.position.set(0, 0, 53.0);
  s1.controller.yaw = -0.58;
  s1.controller.pitch = 0.21;
  s1.controller.heading = 2.42;
  s1.controller.input.move.x = 0.4;
  s1.controller.input.move.y = 0.8;
  s1.tick(0.1);
  assert.equal(sa1.report().activeClue, 'C10');
  assert.equal(sa1.report().heardClueCount, 6);
  // Keep standing near C10 (clear move so pose stays exact at C10 while listening)
  s1.controller.input.clear();
  s1.controller.position.set(0, 0, 53.0);
  s1.controller.yaw = -0.58;
  s1.controller.pitch = 0.21;
  s1.controller.heading = 2.42;
  for (let i = 0; i < 36; i++) s1.tick(0.1); // >= 3.5s -> confirmed & armed while C10 still playing
  const armed7 = sa1.report();
  check('7th clue ignores unconfirmed brush-past, then confirms mid-playback & arms without interrupting dialogue',
    armed7.activeClue === 'C10' &&
    armed7.heardClueCount === 7 &&
    armed7.cathedralTriggerState === 'armed' &&
    armed7.armedCathedralClueId === 'C10' &&
    !s1.cathedralCutscene.active &&
    w1.cathedralTriggers.length === 0);

  // Wait for C10 natural finish -> triggers cathedral cutscene!
  for (let i = 0; i < 40 && !s1.cathedralCutscene.active; i++) s1.tick(0.1);
  assert.equal(s1.cathedralCutscene.active, true);
  assert.equal(w1.cathedralTriggers.length, 1);
  assert.equal(w1.cathedralTriggers[0], 'C10');

  // 4. Step through all 5 beats of the 12.65s cutscene and verify every acoustic, camera, door, and 7-star milestone
  let beat0RainPreserved = false;
  let beat1PlazaCamAndUmbrellaFade = false;
  let beat2DoorOpenAndD01 = false;
  let beat2Candlelight = false;
  let beat3CrossThreshold = false;
  let maxSimultaneousH02 = 0;
  let sawStarIgnitePeak = false;
  let starOrderOk = true;
  let prevLitStars = 0;
  let sawBounceSteps = new Set();
  let beat4H03AndHold = false;
  let camYSafeInNave = true;

  for (let step = 0; step < 300 && s1.cathedralCutscene.active; step++) {
    s1.tick(0.05);
    const r = s1.report();
    const sr = sa1.report();
    const cr = r.cathedralCutscene;
    const cat = r.cathedral;
    const el = cr.elapsed;
    const rv = w1.getRainVols();

    // Beat 0 (0.00 - 0.65s): player camera & uninterrupted rain
    if (el > 0.15 && el < 0.60) {
      if (!r.cameraCutsceneActive && rv.street === NIGHT.audio.streetVolume && rv.umbrella === NIGHT.audio.umbrellaVolume && sr.cluesSuspended) {
        beat0RainPreserved = true;
      }
    }

    // Beat 1 (0.65 - 2.35s): plaza establishing shot, rain recentered (0,0.16,-40), street rain full 0.55, umbrella faded to 0 by 1.05s, doors closed, stars dark
    if (el >= 1.15 && el < 2.30) {
      if (
        r.cameraCutsceneActive &&
        r.atmosphere.rainCenter[0] === 0 && r.atmosphere.rainCenter[2] === -40 &&
        rv.street === NIGHT.audio.streetVolume &&
        rv.umbrella === 0 &&
        cat.doorState === 'closed' &&
        cat.starLights.every(u => u.emissive === 0)
      ) {
        beat1PlazaCamAndUmbrellaFade = true;
      }
    }

    // Beat 2 (2.35 - 4.55s): Door_Open + D01 fixed volume 0.88 despite player at z=53 (99m away!), interiorFactor -> ~0.28 while star bounce stays 0
    if (el >= 2.40 && el < 4.50) {
      if (sr.doorOpenPlays === 1 && sr.doorPlaying && Math.abs(sr.doorVolume - 0.88) < 0.002 && cat.openProgress > 0) {
        beat2DoorOpenAndD01 = true;
      }
      if (el >= 4.20 && cat.interiorFactor >= 0.25 && cat.interiorFactor <= 0.30 && cat.interiorLightIntensities.Altar_Candelabra_W > 1.5 && cat.interiorLightIntensities.Sanctuary_StarBounce === 0) {
        beat2Candlelight = true;
      }
    }

    // Beat 3 (4.55 - 9.85s): one-take nave glide, cross-threshold switch (4.85-5.70s), 7 stars left-to-right + 2-slot H02 + bounce scaling
    if (el >= 4.55 && el < 9.85) {
      if (r.activeCamera[1] < 1.6 || r.activeCamera[1] > 10.0) camYSafeInNave = false;
      if (el >= 5.75 && Math.abs(rv.street - NIGHT.audio.streetVolume * 0.28) < 0.002 && rv.street > 0.1 && Math.abs(sr.loops.H01.gain - 0.58) < 0.01) {
        beat3CrossThreshold = true;
      }
      maxSimultaneousH02 = Math.max(maxSimultaneousH02, sr.starActiveSlots);
      // Verify strict left-to-right ordering: if star[i] > 0 then all star[j < i] must already be > 0
      const litCount = cat.starLights.filter(u => u.normalized > 0).length;
      if (litCount < prevLitStars) starOrderOk = false;
      prevLitStars = litCount;
      for (let i = 0; i < 7; i++) {
        if (cat.starLights[i].normalized > 0) {
          for (let j = 0; j < i; j++) {
            if (cat.starLights[j].normalized <= 0) starOrderOk = false;
          }
        }
        if (cat.starLights[i].emissive > 2.0) sawStarIgnitePeak = true;
      }
      if (litCount > 0 && cat.interiorLightIntensities.Sanctuary_StarBounce > 0) {
        sawBounceSteps.add(litCount);
      }
    }

    // Beat 4 (9.85 - 12.65s): H03 triggered at 9.35s, all 7 stars settled at 1.75, full bounce
    if (el >= 10.0 && el < 12.60) {
      if (
        sr.altarResonancePlays === 1 &&
        sr.starChimePlays === 7 &&
        cat.starLights.every(u => u.normalized === 1 && Math.abs(u.emissive - CATHEDRAL_TIMELINE.starSteadyEmissive) < 0.01 && u.shaftOpacity > 0.9) &&
        cat.interiorLightIntensities.Sanctuary_StarBounce >= 23.9 &&
        cat.interiorLightIntensities.Nave_Quiet_Bounce >= 22.9
      ) {
        beat4H03AndHold = true;
      }
    }
  }

  check('Beat 0 keeps player camera and uninterrupted outdoor street/umbrella rain while suspending controls & clues', beat0RainPreserved);
  check('Beat 1 cuts to plaza establishing shot, recenters rain to (0,0.16,-40), keeps street rain 0.55 and fades umbrella rain to 0', beat1PlazaCamAndUmbrellaFade);
  check('Beat 2 opens doors at t=2.35s with D01 cutscene fixed gain 0.88 (unaffected by 99m distance) and warm candlelight ~0.28', beat2DoorOpenAndD01 && beat2Candlelight);
  check('Beat 3 glides safely through nave, switches acoustics at threshold (0.55->0.154 + H01 0.58), lights 7 stars strictly left-to-right with 2-slot H02 overlap & stepwise bounce',
    camYSafeInNave && beat3CrossThreshold && starOrderOk && sawStarIgnitePeak && maxSimultaneousH02 === 2 && sawBounceSteps.size >= 5);
  check('Beat 4 triggers H03 at t=9.35s and holds 7 steady stars (emissive 1.75) with full sanctuary bounce', beat4H03AndHold);

  // Tick 1.5s after cutback to verify umbrella rain 0.65s fade-in, H01 fade-out, pose restore, always-open, and free entry!
  for (let i = 0; i < 30; i++) s1.tick(0.05);
  const afterCutback = s1.report();
  const saAfterCutback = sa1.report();
  check('Cutback at t=12.65s precisely restores Audrey pose/camera, rain center, street/umbrella rain, fades H01 out, and sets cathedral always-open + 7 stars steady lit',
    !s1.cathedralCutscene.active &&
    afterCutback.cathedralCutscene.completed === true &&
    Math.abs(afterCutback.position[0] - 0) < 0.01 &&
    Math.abs(afterCutback.position[2] - 53.0) < 0.01 &&
    Math.abs(afterCutback.yaw - (-0.58)) < 0.001 &&
    Math.abs(afterCutback.pitch - 0.21) < 0.001 &&
    Math.abs(afterCutback.heading - 2.42) < 0.001 &&
    afterCutback.actorVisible === true &&
    afterCutback.cathedral.doorMode === 'always-open' &&
    afterCutback.cathedral.doorState === 'open' &&
    afterCutback.cathedral.doorOpen === true &&
    afterCutback.cathedral.starLights.every(u => u.normalized === 1 && Math.abs(u.emissive - 1.75) < 0.01) &&
    w1.getRainVols().street === NIGHT.audio.streetVolume &&
    w1.getRainVols().umbrella === NIGHT.audio.umbrellaVolume &&
    saAfterCutback.loops.H01.gain < 0.05 &&
    saAfterCutback.cluesSuspended === false);

  // Player can freely walk straight through the open doors into nave & sanctuary
  s1.controller.position.set(0, 0.80, -45.5);
  for (let n = 0; n < 300; n++) {
    if (s1.controller.position.z <= -72.5) break;
    s1.controller.world.move(s1.controller.position, 0, -0.1, 0.27);
  }
  s1.tick(0.05);
  check('After 7th cutscene, player freely walks through permanently open doors into the prayer hall & sanctuary',
    s1.controller.position.z <= -72.0 && s1.report().cathedral.insideCathedral === true);

  // Hearing 8th clue (C07) MUST NOT re-trigger cathedral cutscene
  listenClueToCompletion(s1, sa1, [-28.5, 0.16, -4.4]);
  check('8th+ clues never re-trigger the one-time cathedral cutscene',
    sa1.report().heardClueCount === 8 && w1.cathedralTriggers.length === 1 && !s1.cathedralCutscene.active);
  s1.dispose();
  sa1.dispose();

  // 5. Defensive actor hide when player stands at extreme plaza coord (z < -30) + onHide/onShow mid-cutscene freeze & resume
  const mock2 = installWxMock();
  const s2 = new RoamScene();
  s2.addCathedral(await loadHeadlessCathedral());
  const sa2 = new SceneAudio(true);
  wireSession(s2, sa2);
  sa2.resume();
  await new Promise(r => setTimeout(r, 120));
  s2.controller.position.set(0.0, 0.17, -35.0); // z < -30 in plaza
  s2.controller.yaw = 0.12;
  s2.controller.pitch = 0.15;
  s2.triggerCathedralCutscene('C01');
  s2.tick(0.30); // Beat 0 (player view) -> actor still visible
  const visibleInBeat0 = s2.report().actorVisible;
  for (let i = 0; i < 120 && s2.cathedralCutscene.report().elapsed < 6.20; i++) s2.tick(0.05);
  const hiddenInPlazaCam = !s2.report().actorVisible;
  const elapsedBeforeHide = s2.cathedralCutscene.report().elapsed;
  const h02BeforeHide = sa2.report().starChimePlays;

  // Simulate onHide -> pause SceneAudio & suspend RoamScene, no ticks while hidden
  sa2.pause();
  s2.suspend();
  const stateWhileHidden = mock2.webContexts[0].state;
  // Simulate onShow -> resume twice (idempotent), advance to completion
  sa2.resume();
  sa2.resume();
  const h02RightAfterResume = sa2.report().starChimePlays;
  const elapsedRightAfterResume = s2.cathedralCutscene.report().elapsed;
  while (s2.cathedralCutscene.active) s2.tick(0.05);
  const restoredAfterPlaza = s2.report();
  check('Extreme plaza coord (z < -30) hides actor during plaza/nave shots, restores actor on cutback, and onHide/onShow freezes & resumes without duplicate cues',
    visibleInBeat0 &&
    hiddenInPlazaCam &&
    stateWhileHidden === 'suspended' &&
    mock2.webContexts[0].state === 'running' &&
    h02RightAfterResume === h02BeforeHide &&
    elapsedRightAfterResume === elapsedBeforeHide &&
    restoredAfterPlaza.actorVisible === true &&
    Math.abs(restoredAfterPlaza.position[2] - (-35.0)) < 0.01 &&
    sa2.report().starChimePlays === 7 &&
    sa2.report().altarResonancePlays === 1);
  s2.dispose();
  sa2.dispose();

  // 6. Single-track failure tolerance: failing H02.mp3 & D02.mp3 logs errors cleanly and NEVER blocks cutscene completion or control return
  installWxMock({ failFiles: new Set(['H02.mp3', 'D02.mp3']) });
  const s3 = new RoamScene();
  s3.addCathedral(await loadHeadlessCathedral());
  const sa3 = new SceneAudio(true);
  wireSession(s3, sa3);
  sa3.resume();
  await new Promise(r => setTimeout(r, 150));
  const bumpFailRes = sa3.playLockedDoorBump();
  s3.triggerCathedralCutscene('C09');
  while (s3.cathedralCutscene.active) s3.tick(0.05);
  const failRep = s3.report();
  const saFailRep = sa3.report();
  check('Single-track download failure (H02/D02) logs error safely without blocking cutscene finish, door unlock, or control return',
    bumpFailRes === false &&
    saFailRep.errors.some(e => e.id === 'H02') &&
    saFailRep.errors.some(e => e.id === 'D02') &&
    failRep.cathedralCutscene.completed === true &&
    failRep.cathedral.doorMode === 'always-open' &&
    failRep.cathedral.starLights.every(u => u.normalized === 1) &&
    saFailRep.altarResonancePlays === 1 &&
    saFailRep.cluesSuspended === false);
  s3.dispose();
  sa3.dispose();

  // 7. nearAltar gating & 3.2m / 3.8m hysteresis (Trigger_Altar_Sanctuary at [0, 1.12, -72.2])
  const s4 = new RoamScene();
  s4.addCathedral(await loadHeadlessCathedral());
  s4.controller.position.set(0, 1.12, -70.0); // 2.2m from altar, but doorMode is locked
  s4.tick(0.05);
  const lockedNear = s4.report().cathedral.nearAltar;
  s4.cathedral.setDoorMode('always-open');
  s4.controller.position.set(0, 1.12, -68.9); // 3.3m (> 3.2m), still false
  s4.tick(0.05);
  const outsideEnter = s4.report().cathedral.nearAltar;
  s4.controller.position.set(0, 1.12, -69.1); // 3.1m (<= 3.2m), triggers true
  s4.tick(0.05);
  const entered = s4.report().cathedral.nearAltar;
  s4.controller.position.set(0, 1.12, -68.6); // 3.6m (<= 3.8m), stays true due to hysteresis
  s4.tick(0.05);
  const stayedHysteresis = s4.report().cathedral.nearAltar;
  s4.controller.position.set(0, 1.12, -68.2); // 4.0m (> 3.8m), exits false
  s4.tick(0.05);
  const exited = s4.report().cathedral.nearAltar;
  check('nearAltar enforces always-open interior gating and 3.2m enter / 3.8m exit hysteresis',
    lockedNear === false && outsideEnter === false && entered === true && stayedHysteresis === true && exited === false);
  s4.dispose();

  writeFileSync(
    new URL('../validation/cathedral-cutscene-logic.json', import.meta.url),
    JSON.stringify({ testedAt: new Date().toISOString(), total: checks.length, checks }, null, 2) + '\n',
  );
  console.log(`ALL ${checks.length} CATHEDRAL CUTSCENE CHECKS PASSED`);
} finally {
  unlinkSync(bundlePath);
}
