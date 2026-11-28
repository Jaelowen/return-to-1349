import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, unlinkSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const root = new URL('..', import.meta.url).pathname;
const runtimeDir = resolve(root, '../art-source/audio/runtime');
const bundlePath = new URL('../.scene-audio-test.mjs', import.meta.url);

await build({
  stdin: {
    contents: `
      export { SceneAudio } from './src/sub-pack-2/roam/helpers/scene-audio';
      export { SCENE_AUDIO_ASSETS, SCENE_AUDIO_MAP } from './src/sub-pack-2/roam/assets/scene-audio-assets';
      export { RoamScene } from './src/sub-pack-2/roam/helpers/roam-scene';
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

// Build rich wx mock backed by real files in art-source/audio/runtime/
const files = new Map();
const nativeSlots = [];
const webContexts = [];

function preloadMockFiles() {
  return;
}

globalThis.wx = {
  env: { USER_DATA_PATH: '/mock-user-data' },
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
      unlink({ filePath, complete }) {
        files.delete(filePath);
        complete?.();
      },
      getFileInfo({ filePath, success, fail }) {
        const buf = files.get(filePath);
        if (!buf) { fail?.({ errMsg: 'not found' }); return; }
        const digest = createHash('md5').update(buf).digest('hex');
        success?.({ size: buf.byteLength, digest });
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
    const diskPath = resolve(runtimeDir, name);
    try {
      const buf = readFileSync(diskPath);
      const tempFilePath = `/mock-tmp/${name}-${Math.random().toString(36).slice(2)}`;
      files.set(tempFilePath, buf);
      setTimeout(() => {
        success?.({ statusCode: 200, tempFilePath });
        complete?.();
      }, 0);
    } catch (e) {
      setTimeout(() => {
        fail?.({ errMsg: String(e) });
        complete?.();
      }, 0);
    }
    return { abort() {} };
  },
  createWebAudioContext() {
    const ctx = {
      currentTime: 0,
      state: 'suspended',
      destination: {},
      sources: [],
      gains: [],
      buffers: [],
      createBuffer(ch, n, rate) {
        const b = { duration: n / rate, sampleRate: rate, length: n, data: new Float32Array(n), copyToChannel(a) { this.data.set(a); } };
        this.buffers.push(b);
        return b;
      },
      createGain() {
        const g = { gain: { value: 0 }, connect() {}, disconnect() {} };
        this.gains.push(g);
        return g;
      },
      createBufferSource() {
        const s = { starts: 0, loop: false, loopStart: 0, loopEnd: 0, start() { this.starts++; }, stop() { this.stopped = true; }, connect() {}, disconnect() {} };
        this.sources.push(s);
        return s;
      },
      resume() { this.state = 'running'; return Promise.resolve(); },
      suspend() { this.state = 'suspended'; return Promise.resolve(); },
      close() { this.state = 'closed'; return Promise.resolve(); },
    };
    webContexts.push(ctx);
    return ctx;
  },
  createInnerAudioContext() {
    const a = {
      src: '',
      volume: 0,
      paused: true,
      stopped: true,
      destroyed: false,
      playCalls: 0,
      pauseCalls: 0,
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

const { SceneAudio, SCENE_AUDIO_ASSETS, SCENE_AUDIO_MAP, RoamScene } = await import(bundlePath.href + '?' + Date.now());
const checks = [];
const check = (name, ok) => { assert.ok(ok, name); checks.push(name); console.log('PASS', name); };

// 1. Verify all 28 active runtime files (22 spatial + 3 storm + D02/H02/H03 cathedral) exist and match byteLength + MD5
let allMatch = true;
for (const a of SCENE_AUDIO_ASSETS) {
  const p = resolve(runtimeDir, a.file);
  const st = statSync(p);
  const md5 = createHash('md5').update(readFileSync(p)).digest('hex');
  if (st.size !== a.byteLength || md5 !== a.md5) allMatch = false;
}
check('All 28 active runtime audio files match catalog byteLength & MD5', SCENE_AUDIO_ASSETS.length === 28 && allMatch);

// 2. Verify pairwise spacing of all 10 clues >= 15 m, C01 <-> C09 >= 20 m, and ZERO C-clues in Cathedral/Plaza (z <= -34)
const clues = SCENE_AUDIO_ASSETS.filter(a => a.category === 'clue');
let minPair = Infinity;
for (let i = 0; i < clues.length; i++) {
  for (let j = i + 1; j < clues.length; j++) {
    const d = Math.hypot(clues[i].position[0] - clues[j].position[0], clues[i].position[2] - clues[j].position[2]);
    minPair = Math.min(minPair, d);
  }
}
const dC01C09 = Math.hypot(SCENE_AUDIO_MAP.C01.position[0] - SCENE_AUDIO_MAP.C09.position[0], SCENE_AUDIO_MAP.C01.position[2] - SCENE_AUDIO_MAP.C09.position[2]);
const allCluesOutsidePlaza = clues.every(c => c.position[2] > -34.0);
const dC10Door = Math.hypot(SCENE_AUDIO_MAP.C10.position[0] - SCENE_AUDIO_MAP.D01.position[0], SCENE_AUDIO_MAP.C10.position[2] - SCENE_AUDIO_MAP.D01.position[2]);
check('All 10 clues spaced >= 15m apart, C01/C09 >= 20m, and zero C-clues near Cathedral/Plaza', clues.length === 10 && minPair >= 15.0 && dC01C09 >= 20.0 && allCluesOutsidePlaza && dC10Door >= 80.0);

// 3. Instantiate SceneAudio, allow async preload/cache to settle
const sceneAudio = new SceneAudio(true);
sceneAudio.resume();
await new Promise(r => setTimeout(r, 140));
const repInit = sceneAudio.report();
check('All 28 runtime audio assets download, verify MD5, and cache cleanly', repInit.cache.ready === 28 && repInit.cache.failed === 0 && repInit.loops.A09.loaded && repInit.loops.H01.loaded);

// 4. C01 is a normal clue: silent at spawn (36.5m); walking straight north from spawn to cathedral plaza triggers C01 ONCE at clear volume
sceneAudio.update(2.0, { x: -2.9, y: 0.16, z: 14 }, 0, false);
const spawnRep = sceneAudio.report();
check('C01 is a normal clue and stays silent at spawn (36.5m away)', spawnRep.activeClue === null && spawnRep.cluePlays === 0);

// Simulate continuous 3 m/s walk from spawn (-2.9, 14) straight north to plaza (-1.8, -36)
let c01PeakVol = 0;
for (let step = 0; step < 170; step++) {
  const z = 14 - step * 0.3;
  const x = z > 0 ? -2.9 + (14 - z) / 14 * 1.1 : -1.8;
  sceneAudio.update(0.1, { x, y: 0.0, z }, 0, false);
  const r = sceneAudio.report();
  if (r.activeClue === 'C01') c01PeakVol = Math.max(c01PeakVol, r.activeClueVolume);
}
const afterWalkRep = sceneAudio.report();
const c01PlaysOnWalk = afterWalkRep.clueHistory.filter(x => x.id === 'C01').length;
check('Walking spawn -> cathedral triggers C01 exactly once at loud clear volume', c01PlaysOnWalk === 1 && c01PeakVol >= 0.85);

// 5. All clues trigger loudly at 6.5m edge (>= 0.84), never overlap, and replay after leaving > 14m
sceneAudio.update(10.0, { x: -2.9, y: 0.16, z: 14 }, 0, false); // settle outside all clues
// Approach C05 (3.2, 20.5) right at 6.4m edge -> must trigger loudly (>= 0.84)
sceneAudio.update(0.2, { x: 3.2, y: 0.16, z: 14.1 }, 0, false);
const c05Rep = sceneAudio.report();
check('Normal clue C05 triggers loudly (>= 0.84) right at 6.5m edge', c05Rep.activeClue === 'C05' && c05Rep.activeClueVolume >= 0.84);

// Leave C05 (> 14m away), let finish, then return -> replays
sceneAudio.update(10.0, { x: -2.9, y: 0.16, z: 2.0 }, 0, false);
sceneAudio.update(0.2, { x: 2.5, y: 0.16, z: 20.5 }, 0, false);
check('Leaving and returning to a clue allows replay', sceneAudio.report().activeClue === 'C05' && sceneAudio.report().clueHistory.filter(x => x.id === 'C05').length >= 2);

// 5b. Relocated C10 at far South Alley (0, 53) triggers cleanly; Saint Samuel Plaza (z <= -34) silences all C-series clues
sceneAudio.update(10.0, { x: 0, y: 0, z: 53.0 }, 0, false);
sceneAudio.update(0.2, { x: 0, y: 0, z: 53.0 }, 0, false);
check('Relocated C10 at far South Alley triggers cleanly', sceneAudio.report().activeClue === 'C10');

// Leave C01 (> 14m away), return to trigger C01, then step onto Saint Samuel Plaza (z = -37.5, -43.0) -> silences all C-clues
sceneAudio.update(10.0, { x: -1.8, y: 0, z: -22.5 }, 0, false);
sceneAudio.update(0.2, { x: 0, y: 0.17, z: -37.5 }, 0, false);
const plazaRep1 = sceneAudio.report();
sceneAudio.update(15.0, { x: 0, y: 0.17, z: -43.0 }, 0, false);
const plazaRep2 = sceneAudio.report();
check('Saint Samuel Plaza silences C01 and blocks all C-series clues', plazaRep1.activeClue === null && plazaRep2.activeClue === null && plazaRep2.daisyBeacon.audibility === 0);

// 6. Cathedral D01 fires once per actual open via CathedralController + RoamScene at full clarity near doors
sceneAudio.update(0.1, { x: 0, y: 0.8, z: -45.2 }, 0, false);
const rs = new RoamScene();
rs.onDoorOpenStart = () => sceneAudio.playDoorOpen();
rs.cathedral.onDoorOpenStart = () => rs.onDoorOpenStart();
rs.cathedral.openDoors();
rs.cathedral.openDoors(); // idempotent second call while open must NOT re-trigger
const doorRep = sceneAudio.report();
check('D01 fires exactly once per actual door opening transition at full volume near door', doorRep.doorOpenPlays === 1 && doorRep.doorVolume === 1);
rs.dispose();

// 7. Entering cathedral switches H01 prayer hall loop on and silences A09 wind & outdoor ambients
for (let i = 0; i < 60; i++) sceneAudio.update(0.1, { x: 0, y: 0.8, z: -58 }, 0, true);
const insideRep = sceneAudio.report();
check('Entering cathedral ramps H01 loop up and silences A09 wind', insideRep.insideCathedral && insideRep.loops.H01.gain > 0.50 && insideRep.loops.A09.gain === 0);

// Returning to north lane drops H01 to 0 and brings A09 wind back
for (let i = 0; i < 60; i++) sceneAudio.update(0.1, { x: 0, y: 0, z: -28 }, 0, false);
const outsideRep = sceneAudio.report();
check('Returning outdoors fades H01 to 0 and restores A09 north-lane wind', !outsideRep.insideCathedral && outsideRep.loops.H01.gain === 0 && outsideRep.loops.A09.gain > 0.25);

// 8. Lifecycle: pause onHide suspends loops & pauses active slot; repeated resume does not duplicate; dispose cleans up
sceneAudio.update(0.1, { x: -13.0, y: 0.16, z: -4.6 }, 0, false); // trigger C09
const playsBeforeHide = sceneAudio.report().cluePlays;
sceneAudio.pause();
const hiddenState = webContexts[0].state;
sceneAudio.resume();
sceneAudio.resume();
check('Hide suspends loops & repeated resume avoids duplicate trigger', hiddenState === 'suspended' && webContexts[0].state === 'running' && sceneAudio.report().cluePlays === playsBeforeHide && webContexts[0].sources.every(s => s.starts === 1));

sceneAudio.dispose();
sceneAudio.resume();
sceneAudio.playDoorOpen();
check('Dispose closes WebAudio, destroys all InnerAudioContext slots, and blocks restart', webContexts[0].state === 'closed' && nativeSlots.every(s => s.destroyed) && sceneAudio.report().doorOpenPlays === 1);

writeFileSync(
  new URL('../validation/scene-audio-logic.json', import.meta.url),
  JSON.stringify({ testedAt: new Date().toISOString(), checks, finalReport: sceneAudio.report() }, null, 2) + '\n',
);
unlinkSync(bundlePath);
console.log(`ALL ${checks.length} SCENE AUDIO CHECKS PASSED`);
