import assert from 'node:assert/strict';
import { writeFileSync, unlinkSync } from 'node:fs';
import { build } from 'esbuild';

const output = new URL('../.video-cutscene-test.mjs', import.meta.url);
const COS = 'https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com';

await build({
  stdin: {
    contents: `export * from './src/video/video-cutscene-stage';`,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  define: {
    __WALK_MODEL_URL__: JSON.stringify(`${COS}/audrey-walk-variants.glb`),
    __STREET_MODEL_URL__: JSON.stringify(`${COS}/backlund-street.glb`),
    __CATHEDRAL_MODEL_URL__: JSON.stringify(`${COS}/saint-samuel-cathedral.glb`),
    __VIDEO_BASE_URL__: JSON.stringify(`${COS}/video`),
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

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeMockRenderer() {
  const calls = [];
  return {
    calls,
    setRenderTarget(target) {
      calls.push({ op: 'setRenderTarget', target });
    },
    setClearColor(color, alpha) {
      calls.push({ op: 'setClearColor', color, alpha });
    },
    clear(c, d, s) {
      calls.push({ op: 'clear', c, d, s });
    },
  };
}

function makeMockVideo(options, timeline) {
  const listeners = {
    play: new Set(),
    pause: new Set(),
    ended: new Set(),
    error: new Set(),
    timeUpdate: new Set(),
  };
  const v = {
    options,
    src: options.src,
    x: options.x ?? 0,
    y: options.y ?? 0,
    width: options.width ?? 0,
    height: options.height ?? 0,
    playCalls: 0,
    pauseCalls: 0,
    stopCalls: 0,
    destroyCalls: 0,
    seekCalls: [],
    play() {
      v.playCalls++;
      timeline.push('video.play');
      return Promise.resolve();
    },
    pause() {
      v.pauseCalls++;
      timeline.push('video.pause');
      return Promise.resolve();
    },
    stop() {
      v.stopCalls++;
      timeline.push('video.stop');
      return Promise.resolve();
    },
    seek(t) {
      v.seekCalls.push(t);
      timeline.push(`video.seek:${t}`);
      return Promise.resolve();
    },
    destroy() {
      v.destroyCalls++;
      timeline.push('video.destroy');
    },
    onPlay(cb) {
      listeners.play.add(cb);
    },
    offPlay(cb) {
      timeline.push('video.offPlay');
      if (cb) listeners.play.delete(cb);
      else listeners.play.clear();
    },
    onPause(cb) {
      listeners.pause.add(cb);
    },
    offPause(cb) {
      timeline.push('video.offPause');
      if (cb) listeners.pause.delete(cb);
      else listeners.pause.clear();
    },
    onEnded(cb) {
      listeners.ended.add(cb);
    },
    offEnded(cb) {
      timeline.push('video.offEnded');
      if (cb) listeners.ended.delete(cb);
      else listeners.ended.clear();
    },
    onError(cb) {
      listeners.error.add(cb);
    },
    offError(cb) {
      timeline.push('video.offError');
      if (cb) listeners.error.delete(cb);
      else listeners.error.clear();
    },
    onTimeUpdate(cb) {
      listeners.timeUpdate.add(cb);
    },
    offTimeUpdate(cb) {
      timeline.push('video.offTimeUpdate');
      if (cb) listeners.timeUpdate.delete(cb);
      else listeners.timeUpdate.clear();
    },
    emit(type, payload) {
      for (const cb of [...listeners[type]]) cb(payload);
    },
    listenerCounts() {
      return {
        play: listeners.play.size,
        pause: listeners.pause.size,
        ended: listeners.ended.size,
        error: listeners.error.size,
        timeUpdate: listeners.timeUpdate.size,
      };
    },
  };
  return v;
}

try {
  const { VideoCutsceneStage, createDefaultOpeningPreheatQueue } = await import(`${output.href}?${Date.now()}`);

  await test('Default OP preheat queue matches exact required serial order and directories', async () => {
    const queue = createDefaultOpeningPreheatQueue();
    assert.deepEqual(
      queue.map(q => `${q.dir}/${q.id}`),
      [
        'assets/saint-samuel-cathedral',
        'video/ending-cg-1349',
        'assets/audrey-walk-variants',
        'assets/backlund-street',
      ],
    );
  });

  await test('OP play downloads via LocalFileCache, clears alpha=0, creates underGameView video, and preheats strictly serially after onPlay', async () => {
    const renderer = makeMockRenderer();
    const timeline = [];
    const progressEvents = [];
    let createdVideo = null;
    const preheatGates = new Map();
    const preheatStarts = [];
    let activePreheatCount = 0;
    let maxConcurrentPreheat = 0;

    const stage = new VideoCutsceneStage({
      renderer,
      cache: {
        async ensureLocalPath(asset, dir, onProgress) {
          assert.equal(dir, 'video');
          assert.equal(asset.id, 'opening-cg-1349');
          onProgress?.(40);
          onProgress?.(100);
          return `wxfile://usr/video/${asset.id}-${asset.version}.mp4`;
        },
        report: () => ({}),
      },
      createVideo: opts => {
        createdVideo = makeMockVideo(opts, timeline);
        return createdVideo;
      },
      createPreheatCache: () => ({
        async ensureLocalPath(asset, dir) {
          activePreheatCount++;
          maxConcurrentPreheat = Math.max(maxConcurrentPreheat, activePreheatCount);
          preheatStarts.push(`${dir}/${asset.id}`);
          const gate = deferred();
          preheatGates.set(asset.id, gate);
          try {
            await gate.promise;
            return `wxfile://usr/${dir}/${asset.id}`;
          } finally {
            activePreheatCount--;
          }
        },
        dispose() {
          timeline.push('preheat.dispose');
        },
      }),
      onProgress: p => progressEvents.push(p),
    });

    await stage.play('opening', 923, 412);

    assert.ok(createdVideo, 'wx.createVideo must be called');
    assert.equal(createdVideo.options.underGameView, true);
    assert.equal(createdVideo.options.controls, false);
    assert.equal(createdVideo.options.showCenterPlayBtn, false);
    assert.equal(createdVideo.options.showProgress, false);
    assert.equal(createdVideo.options.enableProgressGesture, false);
    assert.equal(createdVideo.options.autoplay, true);
    assert.equal(createdVideo.options.width, 923);
    assert.equal(createdVideo.options.height, 412);

    assert.ok(
      renderer.calls.some(c => c.op === 'setClearColor' && c.alpha === 0),
      'Must transparently clear WebGL2 canvas with alpha=0 for underGameView video',
    );
    assert.ok(progressEvents.some(p => p.percent === 40) && progressEvents.some(p => p.percent === 100));

    // Preheat must NOT start before onPlay fires
    assert.equal(preheatStarts.length, 0);

    // Trigger onPlay -> first item starts, second item waits strictly serially
    createdVideo.emit('play');
    await Promise.resolve();
    assert.deepEqual(preheatStarts, ['assets/saint-samuel-cathedral']);
    assert.equal(maxConcurrentPreheat, 1);

    preheatGates.get('saint-samuel-cathedral').resolve();
    await new Promise(r => setTimeout(r, 0));
    assert.deepEqual(preheatStarts, ['assets/saint-samuel-cathedral', 'video/ending-cg-1349']);

    preheatGates.get('ending-cg-1349').resolve();
    await new Promise(r => setTimeout(r, 0));
    assert.deepEqual(preheatStarts, [
      'assets/saint-samuel-cathedral',
      'video/ending-cg-1349',
      'assets/audrey-walk-variants',
    ]);

    preheatGates.get('audrey-walk-variants').resolve();
    await new Promise(r => setTimeout(r, 0));
    assert.deepEqual(preheatStarts, [
      'assets/saint-samuel-cathedral',
      'video/ending-cg-1349',
      'assets/audrey-walk-variants',
      'assets/backlund-street',
    ]);

    preheatGates.get('backlund-street').resolve();
    await new Promise(r => setTimeout(r, 0));
    assert.equal(maxConcurrentPreheat, 1);
    assert.deepEqual(stage.report().preheat.completed, [
      'saint-samuel-cathedral',
      'ending-cg-1349',
      'audrey-walk-variants',
      'backlund-street',
    ]);
    assert.equal(stage.report().preheat.active, false);

    stage.dispose();
  });

  await test('Skip mid-preheat aborts preheat & cleans .part first, then unregisters listeners, stops, destroys video, and restores alpha=1', async () => {
    const renderer = makeMockRenderer();
    const timeline = [];
    const completions = [];
    const preheatStarts = [];
    let partFilesRemaining = 1;
    let createdVideo = null;
    let activeReject = null;

    const stage = new VideoCutsceneStage({
      renderer,
      cache: {
        async ensureLocalPath(asset) {
          return `wxfile://usr/video/${asset.id}.mp4`;
        },
        report: () => ({}),
      },
      createVideo: opts => {
        createdVideo = makeMockVideo(opts, timeline);
        return createdVideo;
      },
      createPreheatCache: () => ({
        ensureLocalPath(asset) {
          preheatStarts.push(asset.id);
          return new Promise((_res, rej) => {
            activeReject = rej;
          });
        },
        dispose() {
          timeline.push('preheat.dispose');
          partFilesRemaining = 0;
          activeReject?.(new Error('本地文件缓存已释放'));
        },
      }),
      onComplete: (kind, reason) => completions.push({ kind, reason }),
    });

    await stage.play('opening', 844, 390);
    createdVideo.emit('play');
    await Promise.resolve();
    assert.deepEqual(preheatStarts, ['saint-samuel-cathedral']);

    timeline.length = 0;
    const skipped = stage.skip();
    await new Promise(r => setTimeout(r, 0));

    assert.equal(skipped, true);
    assert.equal(partFilesRemaining, 0, '.part staging files must be cleaned on preheat abort');
    assert.deepEqual(preheatStarts, ['saint-samuel-cathedral'], 'Subsequent preheat items must never start after skip');
    assert.equal(stage.hasVideoInstance, false);
    assert.equal(createdVideo.stopCalls, 1);
    assert.equal(createdVideo.destroyCalls, 1);
    assert.deepEqual(createdVideo.listenerCounts(), { play: 0, pause: 0, ended: 0, error: 0, timeUpdate: 0 });

    // Strict required teardown order: preheat.dispose -> off* -> video.stop -> video.destroy
    const idxPreheat = timeline.indexOf('preheat.dispose');
    const idxOff = timeline.indexOf('video.offPlay');
    const idxStop = timeline.indexOf('video.stop');
    const idxDestroy = timeline.indexOf('video.destroy');
    assert.ok(idxPreheat >= 0 && idxOff > idxPreheat && idxStop > idxOff && idxDestroy > idxStop, `Bad teardown order: ${timeline.join(' -> ')}`);

    // Opaque clear restored for ROAM
    const lastClear = [...renderer.calls].reverse().find(c => c.op === 'setClearColor');
    assert.equal(lastClear?.alpha, 1);
    assert.deepEqual(completions, [{ kind: 'opening', reason: 'skipped' }]);

    // Late stale ended event after destroy must be ignored
    createdVideo.emit('ended');
    assert.equal(completions.length, 1);
  });

  await test('Ending CG skips OP preheat, handles pause/resume/resize, and cleans up completely on natural onEnded', async () => {
    const renderer = makeMockRenderer();
    const timeline = [];
    const completions = [];
    let preheatFactoryCalled = 0;
    let createdVideo = null;

    const stage = new VideoCutsceneStage({
      renderer,
      cache: {
        async ensureLocalPath(asset, dir) {
          assert.equal(dir, 'video');
          assert.equal(asset.id, 'ending-cg-1349');
          return `wxfile://usr/video/${asset.id}.mp4`;
        },
        report: () => ({}),
      },
      createVideo: opts => {
        createdVideo = makeMockVideo(opts, timeline);
        return createdVideo;
      },
      createPreheatCache: () => {
        preheatFactoryCalled++;
        return { ensureLocalPath: async () => '', dispose() {} };
      },
      onComplete: (kind, reason) => completions.push({ kind, reason }),
    });

    await stage.play('ending', 800, 400);
    createdVideo.emit('play');
    assert.equal(preheatFactoryCalled, 0, 'Ending CG must NOT trigger OP preheat');

    stage.resize(1200, 600);
    assert.equal(createdVideo.width, 1200);
    assert.equal(createdVideo.height, 600);

    stage.pause();
    assert.equal(createdVideo.pauseCalls, 1);
    assert.equal(stage.currentState, 'paused');

    stage.resume();
    assert.equal(createdVideo.playCalls, 2);
    assert.equal(stage.currentState, 'playing');

    createdVideo.emit('timeUpdate', { position: 33.1, duration: 33.5 });
    assert.equal(stage.report().position, 33.1);

    createdVideo.emit('ended');
    assert.equal(stage.hasVideoInstance, false);
    assert.equal(createdVideo.stopCalls, 1);
    assert.equal(createdVideo.destroyCalls, 1);
    assert.deepEqual(completions, [{ kind: 'ending', reason: 'ended' }]);
  });

  await test('Skip during download prevents creating stale video instance when download settles later', async () => {
    const renderer = makeMockRenderer();
    const downloadGate = deferred();
    let createVideoCount = 0;
    const completions = [];

    const stage = new VideoCutsceneStage({
      renderer,
      cache: {
        ensureLocalPath: () => downloadGate.promise,
        report: () => ({}),
      },
      createVideo: opts => {
        createVideoCount++;
        return makeMockVideo(opts, []);
      },
      onComplete: (kind, reason) => completions.push({ kind, reason }),
    });

    const playPromise = stage.play('opening', 844, 390);
    assert.equal(stage.currentState, 'loading');

    assert.equal(stage.skip(), true);
    downloadGate.resolve('wxfile://usr/video/opening-cg-1349.mp4');
    await playPromise;

    assert.equal(createVideoCount, 0, 'Must not instantiate wx.createVideo after skipping during download');
    assert.equal(stage.hasVideoInstance, false);
    assert.deepEqual(completions, [{ kind: 'opening', reason: 'skipped' }]);
  });

  await test('Video runtime onError tears down native instance cleanly, restores opaque clear, and reports error', async () => {
    const renderer = makeMockRenderer();
    const errors = [];
    const completions = [];
    let createdVideo = null;

    const stage = new VideoCutsceneStage({
      renderer,
      cache: {
        ensureLocalPath: async () => 'wxfile://usr/video/opening.mp4',
        report: () => ({}),
      },
      createVideo: opts => {
        createdVideo = makeMockVideo(opts, []);
        return createdVideo;
      },
      onError: (kind, msg) => errors.push({ kind, msg }),
      onComplete: (kind, reason) => completions.push({ kind, reason }),
    });

    await stage.play('opening', 844, 390);
    createdVideo.emit('error', { errMsg: 'MEDIA_ERR_DECODE' });

    assert.equal(stage.hasVideoInstance, false);
    assert.equal(createdVideo.stopCalls, 1);
    assert.equal(createdVideo.destroyCalls, 1);
    assert.deepEqual(errors, [{ kind: 'opening', msg: 'MEDIA_ERR_DECODE' }]);
    assert.deepEqual(completions, [{ kind: 'opening', reason: 'error' }]);
    const lastClear = [...renderer.calls].reverse().find(c => c.op === 'setClearColor');
    assert.equal(lastClear?.alpha, 1);
  });

  writeFileSync(
    new URL('../validation/video-cutscene-logic.json', import.meta.url),
    `${JSON.stringify({ testedAt: new Date().toISOString(), total: checks.length, checks }, null, 2)}\n`,
  );
  console.log(`ALL ${checks.length}/${checks.length} PASS`);
} finally {
  unlinkSync(output);
}
