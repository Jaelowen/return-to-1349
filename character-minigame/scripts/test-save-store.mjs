import assert from 'node:assert/strict';
import { writeFileSync, unlinkSync } from 'node:fs';
import { build } from 'esbuild';

const output = new URL('../.save-store-test.mjs', import.meta.url);

await build({
  stdin: {
    contents: `
      export * from './src/game/save-store';
      export { StormCutscene } from './src/roam/storm-cutscene';
      export { CathedralController } from './src/roam/cathedral-controller';
      export { CathedralCutscene } from './src/roam/cathedral-cutscene';
      export { SceneAudio } from './src/roam/scene-audio';
      export { RoamScene } from './src/roam/roam-scene';
    `,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  define: {
    __AUDIO_BASE_URL__: JSON.stringify('https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com/audio'),
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  external: ['three', 'three/*'],
  outfile: output.pathname,
});

function createMemoryStorage() {
  const map = new Map();
  return {
    map,
    writes: 0,
    getStorageSync(key) {
      return map.has(key) ? map.get(key) : '';
    },
    setStorageSync(key, value) {
      this.writes++;
      map.set(key, value);
    },
  };
}

function installMinimalWxAudioMock() {
  globalThis.wx = {
    env: { USER_DATA_PATH: '/mock-user' },
    getFileSystemManager: () => ({
      mkdir({ success }) { success?.(); },
      stat({ success }) { success?.({ stats: { isDirectory: () => true } }); },
      unlink({ complete }) { complete?.(); },
      getFileInfo({ fail }) { fail?.({ errMsg: 'miss' }); },
    }),
    createWebAudioContext: () => ({
      currentTime: 0,
      state: 'suspended',
      destination: {},
      suspend: () => Promise.resolve(),
      resume: () => Promise.resolve(),
      close: () => Promise.resolve(),
    }),
    createInnerAudioContext: () => ({
      loop: false,
      autoplay: false,
      obeyMuteSwitch: true,
      volume: 0,
      src: '',
      play() {},
      pause() {},
      stop() {},
      seek() {},
      destroy() {},
      onEnded() {},
      onStop() {},
      onError() {},
    }),
  };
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
    SAVE_STORAGE_KEY,
    parseSaveStoreData,
    getSlotStageLabel,
    getSlotProgressSummary,
    formatSaveTime,
    StormCutscene,
    CathedralController,
    CathedralCutscene,
    SceneAudio,
    RoamScene,
  } = await import(`${output.href}?${Date.now()}`);

  await test('Empty store initializes cleanly with 3 null slots and null lastPlayedSlotId', async () => {
    const mem = createMemoryStorage();
    const store = new SaveStore(mem);
    const data = store.getData();
    assert.equal(data.schemaVersion, 1);
    assert.equal(data.lastPlayedSlotId, null);
    assert.deepEqual(data.slots, { 1: null, 2: null, 3: null });
    assert.equal(store.getSlot(1), null);
    assert.equal(store.getSlot(2), null);
    assert.equal(store.getSlot(3), null);
  });

  await test('3 independent save slots persist synchronously, reload accurately, and track lastPlayedSlotId', async () => {
    const mem = createMemoryStorage();
    const store = new SaveStore(mem);

    const saved1 = store.saveSlot(1, {
      savedAt: 1700000100000,
      pose: { position: [-2.9, 0.16, 14], heading: Math.PI, yaw: 0.1, pitch: 0.2 },
      heardClues: ['C05', 'C01', 'C01', 'INVALID_CLUE'],
      stormCompleted: false,
      cathedralUnlocked: false,
      openingSeen: true,
      endingReached: false,
    });
    assert.ok(saved1);
    assert.deepEqual(saved1.heardClues, ['C01', 'C05']);
    assert.equal(store.getData().lastPlayedSlotId, 1);

    const saved2 = store.saveSlot(2, {
      savedAt: 1700000200000,
      pose: { position: [12.5, 0.16, 2.0], heading: 1.2, yaw: -0.4, pitch: 0.15 },
      heardClues: ['C01', 'C02', 'C03', 'C04', 'C05', 'C06'],
      stormCompleted: true,
      cathedralUnlocked: false,
      openingSeen: true,
      endingReached: false,
    });
    assert.ok(saved2);
    assert.equal(store.getData().lastPlayedSlotId, 2);

    const saved3 = store.saveSlot(3, {
      savedAt: 1700000300000,
      pose: { position: [0, 1.12, -71.2], heading: 0, yaw: 0, pitch: 0.08 },
      heardClues: ['C01', 'C02', 'C03', 'C04', 'C05', 'C06', 'C07', 'C08'],
      stormCompleted: true,
      cathedralUnlocked: true,
      openingSeen: true,
      endingReached: true,
    });
    assert.ok(saved3);
    assert.equal(mem.writes, 3);

    // Reload from same storage into fresh SaveStore instance
    const reloaded = new SaveStore(mem);
    assert.equal(reloaded.getData().lastPlayedSlotId, 3);
    assert.deepEqual(reloaded.getSlot(1)?.heardClues, ['C01', 'C05']);
    assert.equal(reloaded.getSlot(2)?.stormCompleted, true);
    assert.equal(reloaded.getSlot(3)?.cathedralUnlocked, true);
    assert.equal(reloaded.getSlot(3)?.endingReached, true);

    // Deleting slot 3 recalculates lastPlayedSlotId to most recent remaining slot (slot 2)
    reloaded.deleteSlot(3);
    assert.equal(reloaded.getSlot(3), null);
    assert.equal(reloaded.getData().lastPlayedSlotId, 2);
    assert.ok(reloaded.getSlot(1) !== null);
  });

  await test('Corrupt JSON, bad schema, NaN coordinates, and unknown clue IDs degrade safely without throwing', async () => {
    const mem = createMemoryStorage();
    mem.map.set(SAVE_STORAGE_KEY, '{not-valid-json');
    const store1 = new SaveStore(mem);
    assert.deepEqual(store1.getData().slots, { 1: null, 2: null, 3: null });

    // Mixed valid + invalid slots inside stored JSON
    const mixed = parseSaveStoreData({
      schemaVersion: 1,
      lastPlayedSlotId: 2,
      slots: {
        1: {
          schemaVersion: 1,
          slotId: 1,
          savedAt: 1700000500000,
          pose: { position: [NaN, 0.16, 14], heading: 0, yaw: 0, pitch: 0 },
          heardClues: ['C01'],
          stormCompleted: false,
          cathedralUnlocked: false,
          openingSeen: true,
          endingReached: false,
        },
        2: {
          schemaVersion: 1,
          slotId: 2,
          savedAt: 1700000600000,
          pose: { position: [0, 0.16, 10], heading: 0, yaw: 0, pitch: 0.1 },
          heardClues: ['C09', 'BOGUS', 42, 'C02'],
          stormCompleted: false,
          cathedralUnlocked: false,
          openingSeen: true,
          endingReached: false,
        },
        3: { schemaVersion: 99, slotId: 3 },
      },
    });
    assert.equal(mixed.slots[1], null, 'NaN coordinate slot must be discarded');
    assert.equal(mixed.slots[3], null, 'Wrong schemaVersion slot must be discarded');
    assert.ok(mixed.slots[2] !== null);
    assert.deepEqual(mixed.slots[2].heardClues, ['C02', 'C09']);
    assert.equal(mixed.lastPlayedSlotId, 2);
  });

  await test('Stage titles, X/10 investigation progress, and MM-DD HH:mm formatting match specification', async () => {
    const basePose = { position: [0, 0.16, 10], heading: 0, yaw: 0, pitch: 0 };
    const mk = patch => ({
      schemaVersion: 1,
      slotId: 1,
      savedAt: new Date(2026, 11, 3, 9, 7).getTime(),
      pose: basePose,
      heardClues: [],
      stormCompleted: false,
      cathedralUnlocked: false,
      openingSeen: true,
      endingReached: false,
      ...patch,
    });

    assert.equal(getSlotStageLabel(mk({ heardClues: ['C01', 'C02', 'C03', 'C04'] })), '浓雾街巷');
    assert.equal(getSlotStageLabel(mk({ heardClues: ['C01', 'C02', 'C03', 'C04', 'C05'], stormCompleted: true })), '雾散雨夜');
    assert.equal(getSlotStageLabel(mk({ heardClues: ['C01', 'C02', 'C03', 'C04', 'C05', 'C06', 'C07'], stormCompleted: true, cathedralUnlocked: true })), '教堂已启');
    assert.equal(getSlotStageLabel(mk({ heardClues: ['C01', 'C02', 'C03', 'C04', 'C05', 'C06', 'C07'], stormCompleted: true, cathedralUnlocked: true, endingReached: true })), '终章余响');

    const prog = getSlotProgressSummary(mk({ heardClues: ['C01', 'C02', 'C03', 'C04', 'C05', 'C06'] }));
    assert.equal(prog.label, '调查进度 6 / 10');
    assert.equal(prog.ratio, 0.6);
    assert.equal(formatSaveTime(new Date(2026, 11, 3, 9, 7).getTime()), '12-03 09:07');
  });

  await test('StormCutscene, CathedralController, CathedralCutscene, SceneAudio, and RoamScene restore full world state without retriggering cutscenes', async () => {
    installMinimalWxAudioMock();

    // 1. StormCutscene restoreCompleted prevents replay and stays rain-only
    const storm = new StormCutscene();
    storm.restoreCompleted();
    assert.equal(storm.mode, 'rain-only');
    assert.equal(storm.hasTriggered, true);
    assert.equal(storm.active, false);
    assert.equal(storm.start('C05', { position: [0, 0.16, 0], heading: 0, yaw: 0, pitch: 0 }), false);
    const stormFrame = storm.step(0.016, false);
    assert.equal(stormFrame.weatherMode, 'rain-only');
    assert.equal(stormFrame.fogDensityScale, 0);
    assert.equal(stormFrame.rainIntensity, 1);

    // 2. CathedralCutscene restoreCompleted prevents replay
    const cathCut = new CathedralCutscene();
    cathCut.restoreCompleted();
    assert.equal(cathCut.hasTriggered, true);
    assert.equal(cathCut.isCompleted, true);
    assert.equal(cathCut.active, false);
    assert.equal(cathCut.currentPhase, 'complete');
    assert.equal(cathCut.start('C07', { position: [0, 0.16, 0], heading: 0, yaw: 0, pitch: 0 }), false);

    // 3. CathedralController restoreUnlockedOpen opens doors and keeps altar eligible
    const cath = new CathedralController();
    cath.restoreUnlockedOpen();
    assert.equal(cath.report().doorMode, 'always-open');
    assert.equal(cath.report().doorOpen, true);
    assert.equal(cath.report().openProgress, 1);

    // 4. SceneAudio restoreProgress restores heard clues and trigger states cleanly
    const sceneAudio = new SceneAudio(false);
    const confirmedEvents = [];
    sceneAudio.onClueConfirmed = (id, list) => confirmedEvents.push({ id, count: list.length });
    sceneAudio.restoreProgress({
      heardClues: ['C01', 'C02', 'C03', 'C04', 'C05', 'C06', 'C07'],
      stormTriggered: true,
      cathedralTriggered: true,
    });
    const exported = sceneAudio.exportProgress();
    assert.equal(exported.heardClues.length, 7);
    assert.equal(exported.stormTriggered, true);
    assert.equal(exported.cathedralTriggered, true);
    assert.equal(sceneAudio.report().stormTriggerState, 'triggered');
    assert.equal(sceneAudio.report().cathedralTriggerState, 'triggered');
    assert.equal(confirmedEvents.length, 0);
    sceneAudio.dispose();

    // 5. RoamScene.applyWorldState restores altar pose with ground clamp, rain-only weather, open cathedral, and nearAltar=true on frame 0
    const roamScene = new RoamScene();
    const zone = roamScene.applyWorldState({
      pose: { position: [0, 1.5, -71.2], heading: 0, yaw: 0, pitch: 0.08 },
      stormCompleted: true,
      cathedralUnlocked: true,
    });
    assert.equal(zone.insideCathedral, true);
    assert.equal(zone.nearAltar, true, 'Restoring near altar must immediately detect nearAltar=true');
    assert.equal(zone.doorMode, 'always-open');
    assert.equal(roamScene.storm.mode, 'rain-only');
    assert.equal(roamScene.report().atmosphere.fogEnabled, false);
    assert.equal(roamScene.report().atmosphere.rainIntensity, 1);
    assert.ok(Math.abs(roamScene.controller.position.y - 1.12) < 0.15, 'Ground height validation should snap Y cleanly onto cathedral floor');
    const snapPose = roamScene.exportPoseSnapshot();
    assert.equal(snapPose.position[0], 0);
    assert.equal(snapPose.position[2], -71.2);
    roamScene.dispose();
  });

  writeFileSync(
    new URL('../validation/save-store-logic.json', import.meta.url),
    `${JSON.stringify({ testedAt: new Date().toISOString(), total: checks.length, checks }, null, 2)}\n`,
  );
  console.log(`ALL ${checks.length}/${checks.length} PASS`);
} finally {
  unlinkSync(output);
}
