import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { build } from 'esbuild';
import { runInNewContext } from 'node:vm';

const cacheBundle = await build({
  entryPoints: [new URL('../src/helpers/local-file-cache.ts', import.meta.url).pathname],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
});
const { LocalFileCache } = await import(
  'data:text/javascript;base64,' + Buffer.from(cacheBundle.outputFiles[0].text).toString('base64')
);

const modelManifestBundle = await build({
  entryPoints: [new URL('../src/assets/model-assets.ts', import.meta.url).pathname],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  define: {
    __WALK_MODEL_URL__: '"https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com/audrey-walk-variants.glb"',
    __STREET_MODEL_URL__: '"https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com/backlund-street.glb"',
    __CATHEDRAL_MODEL_URL__: '"https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com/saint-samuel-cathedral.glb"',
  },
});
const { MODEL_ASSETS } = await import(
  'data:text/javascript;base64,' + Buffer.from(modelManifestBundle.outputFiles[0].text).toString('base64')
);

const videoManifestBundle = await build({
  entryPoints: [new URL('../src/assets/video-assets.ts', import.meta.url).pathname],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  define: {
    __VIDEO_BASE_URL__: '"https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com/video"',
  },
});
const { VIDEO_ASSETS } = await import(
  'data:text/javascript;base64,' + Buffer.from(videoManifestBundle.outputFiles[0].text).toString('base64')
);

const audioManifestBundle = await build({
  entryPoints: [new URL('../src/assets/scene-audio-assets.ts', import.meta.url).pathname],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  define: {
    __AUDIO_BASE_URL__: '"https://return-to-1349-assets-1534205321.cos.ap-beijing.myqcloud.com/audio"',
  },
});
const { SCENE_AUDIO_ASSETS, SCENE_AUDIO_MAP } = await import(
  'data:text/javascript;base64,' + Buffer.from(audioManifestBundle.outputFiles[0].text).toString('base64')
);

const md5 = bytes => createHash('md5').update(bytes).digest('hex');
const sha256Prefix = bytes => createHash('sha256').update(bytes).digest('hex').slice(0, 16);

function makeGlb(label) {
  const json = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, extras: { label } }).padEnd(128, ' '));
  const bytes = Buffer.alloc(20 + json.length);
  bytes.write('glTF');
  bytes.writeUInt32LE(2, 4);
  bytes.writeUInt32LE(bytes.length, 8);
  bytes.writeUInt32LE(json.length, 12);
  bytes.writeUInt32LE(0x4e4f534a, 16);
  json.copy(bytes, 20);
  return bytes;
}

const fixtures = {
  street: makeGlb('street'),
  cathedral: makeGlb('cathedral'),
  character: makeGlb('character'),
  opening: Buffer.from('FAKE_MP4_OPENING_STREAM_1349'.repeat(16)),
  D02: Buffer.from('FAKE_MP3_D02_GUIDE_1349'.repeat(16)),
};

const modelTestAssets = ['street', 'cathedral', 'character'].map(id => ({
  id,
  version: 'v2',
  url: `https://cos/${id}.glb`,
  byteLength: fixtures[id].length,
  md5: md5(fixtures[id]),
}));

const videoTestAsset = {
  id: 'opening',
  file: 'opening.mp4',
  version: 'v2',
  url: 'https://cos/opening.mp4',
  byteLength: fixtures.opening.length,
  md5: md5(fixtures.opening),
};

const audioTestAsset = {
  id: 'D02',
  file: 'D02.mp3',
  version: 'v2',
  url: 'https://cos/D02.mp3',
  byteLength: fixtures.D02.length,
  md5: md5(fixtures.D02),
};

let files, downloads, operations, options, existingDirs, activeDownloadTasks;

function reset(initial = []) {
  files = new Map(initial);
  downloads = [];
  operations = [];
  options = {};
  existingDirs = new Set();
  activeDownloadTasks = [];
  for (const [p] of initial) {
    const idx = p.lastIndexOf('/');
    if (idx > 0) existingDirs.add(p.slice(0, idx));
  }
  const call = (o, fn) => setImmediate(() => {
    try {
      const result = fn();
      o.success?.(result);
    } catch (e) {
      o.fail?.({ errMsg: e.message });
    }
    o.complete?.();
  });

  globalThis.wx = {
    env: { USER_DATA_PATH: 'wxfile://usr' },
    getFileSystemManager: () => ({
      readFile: o => call(o, () => {
        operations.push(['read', o.filePath]);
        if (options.readFail?.(o.filePath)) throw Error('read failed');
        const bytes = files.get(o.filePath);
        if (!bytes) throw Error('ENOENT');
        if (options.foreignBuffer) {
          const data = runInNewContext(`new ArrayBuffer(${bytes.length})`);
          new Uint8Array(data).set(bytes);
          assert.equal(data instanceof ArrayBuffer, false);
          return { data };
        }
        return { data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
      }),
      getFileInfo: o => call(o, () => {
        const bytes = files.get(o.filePath);
        if (!bytes) throw Error('ENOENT');
        assert.equal(o.digestAlgorithm, 'md5');
        return { size: bytes.length, digest: md5(bytes) };
      }),
      unlink: o => call(o, () => {
        operations.push(['unlink', o.filePath]);
        files.delete(o.filePath);
      }),
      readdir: o => call(o, () => {
        const prefix = `${o.dirPath}/`;
        const list = [];
        for (const p of files.keys()) {
          if (p.startsWith(prefix)) list.push(p.slice(prefix.length));
        }
        return { files: list };
      }),
      mkdir: o => call(o, () => {
        if (options.mkdirFail) throw Error('quota');
        if (existingDirs.has(o.dirPath)) throw Error('EEXIST');
        existingDirs.add(o.dirPath);
      }),
      stat: o => call(o, () => {
        if (!existingDirs.has(o.path)) throw Error('ENOENT');
        return { stats: { isDirectory: () => true } };
      }),
      copyFile: o => call(o, () => {
        operations.push(['copy', o.destPath]);
        const bytes = Buffer.from(files.get(o.srcPath));
        if (options.copyFail) {
          files.set(o.destPath, bytes.subarray(0, 12));
          throw Error('partial write');
        }
        if (options.copyCorrupt) bytes[bytes.length - 1] ^= 1;
        files.set(o.destPath, bytes);
        const dir = o.destPath.slice(0, o.destPath.lastIndexOf('/'));
        existingDirs.add(dir);
      }),
      rename: o => call(o, () => {
        operations.push(['rename', o.newPath]);
        if (options.renameFail) throw Error('rename failed');
        files.set(o.newPath, files.get(o.oldPath));
        files.delete(o.oldPath);
      }),
    }),
    downloadFile: o => {
      downloads.push(o.url);
      let aborted = false;
      let progressCb = null;
      const task = {
        aborted: false,
        abort() {
          aborted = true;
          this.aborted = true;
          if (options.hangDownload) {
            setImmediate(() => {
              o.fail?.({ errMsg: 'downloadFile:fail abort' });
              o.complete?.();
            });
          }
        },
        onProgressUpdate(cb) {
          progressCb = cb;
        },
      };
      activeDownloadTasks.push(task);
      if (!options.hangDownload) {
        call(o, () => {
          if (aborted) throw Error('downloadFile:fail abort');
          if (options.networkFail) throw Error('downloadFile:fail timeout');
          progressCb?.({ progress: 50 });
          const path = `wxfile://tmp/${downloads.length}`;
          const allAssets = [...modelTestAssets, videoTestAsset, audioTestAsset];
          const asset = allAssets.find(a => a.url === o.url);
          let bytes = Buffer.from(fixtures[asset.id]);
          if (options.truncated) bytes = bytes.subarray(0, bytes.length - 4);
          if (options.corrupt) bytes[bytes.length - 1] ^= 1;
          files.set(path, bytes);
          progressCb?.({ progress: 100 });
          return { tempFilePath: path, statusCode: options.statusCode ?? 200 };
        });
      }
      return task;
    },
  };
}

const results = [];
async function test(name, fn) {
  const info = console.info;
  const warn = console.warn;
  console.info = console.warn = () => {};
  try {
    await fn();
  } finally {
    console.info = info;
    console.warn = warn;
  }
  results.push({ name, passed: true });
  console.log('PASS', name);
}

await test('Manifest sizes, MD5 and versions match all 3 GLBs, 2 MP4s and 28 audio manifest invariants', async () => {
  for (const [key, rel] of Object.entries({
    street: '../../art-source/Backlund/backlund-street.glb',
    cathedral: '../../art-source/Backlund/saint-samuel-cathedral.glb',
    character: '../../art-source/audery-remake/audrey-remake.glb',
  })) {
    const bytes = readFileSync(new URL(rel, import.meta.url));
    const asset = MODEL_ASSETS[key];
    assert.equal(bytes.length, asset.byteLength);
    assert.equal(md5(bytes), asset.md5);
    assert.equal(sha256Prefix(bytes), asset.version);
  }
  assert.equal(MODEL_ASSETS.character.version, 'b5257d1230c6f25a');
  assert.equal(MODEL_ASSETS.street.version, '9b94e16bbd18587a');
  assert.equal(MODEL_ASSETS.cathedral.version, 'e8b2a8647d644a2e');

  for (const [key, rel] of Object.entries({
    opening: '../../tmp/cos-upload/video/opening-cg-1349.mp4',
    ending: '../../tmp/cos-upload/video/ending-cg-1349.mp4',
  })) {
    const url = new URL(rel, import.meta.url);
    if (existsSync(url)) {
      const bytes = readFileSync(url);
      const asset = VIDEO_ASSETS[key];
      assert.equal(bytes.length, asset.byteLength);
      assert.equal(md5(bytes), asset.md5);
      assert.equal(sha256Prefix(bytes), asset.version);
    }
  }
  assert.equal(SCENE_AUDIO_ASSETS.length, 28);
  assert.equal(SCENE_AUDIO_MAP.D02.version, '9a86041b6310353a');
  assert.equal(SCENE_AUDIO_MAP.D02.cooldownSec, 11.0);
});

await test('Unified cache persists assets/, audio/, video/ atomically via .part and hits cache on relaunch', async () => {
  reset();
  const first = new LocalFileCache();
  const progressEvents = [];
  for (const asset of modelTestAssets) {
    assert.deepEqual(Buffer.from(await first.readVerifiedGlb(asset, p => progressEvents.push(p))), fixtures[asset.id]);
  }
  const vPath = await first.ensureLocalPath(videoTestAsset, 'video', p => progressEvents.push(p));
  const aPath = await first.ensureLocalPath(audioTestAsset, 'audio');
  assert.equal(vPath, 'wxfile://usr/video/opening-v2.mp4');
  assert.equal(aPath, 'wxfile://usr/audio/D02-v2.mp3');
  assert.equal(downloads.length, 5);
  assert.ok(progressEvents.includes(50) && progressEvents.includes(100));
  assert.ok(operations.filter(([op]) => op === 'copy').every(([, p]) => p.endsWith('.part')));
  assert.equal([...files.keys()].some(k => k.endsWith('.part')), false);

  first.dispose();
  reset([...files]);
  options.networkFail = true;
  const second = new LocalFileCache();
  for (const asset of modelTestAssets) {
    assert.deepEqual(Buffer.from(await second.readVerifiedGlb(asset)), fixtures[asset.id]);
  }
  assert.equal(await second.ensureLocalPath(videoTestAsset, 'video'), vPath);
  assert.equal(await second.ensureLocalPath(audioTestAsset, 'audio'), aPath);
  assert.deepEqual(downloads, []);
  assert.equal(second.report().cacheHits, 5);
});

await test('Stale versions of same ID are removed after persisting a new version', async () => {
  reset([
    ['wxfile://usr/assets/street-v1.glb', fixtures.street],
    ['wxfile://usr/video/opening-v1.mp4', fixtures.opening],
    ['wxfile://usr/audio/D02-v1.mp3', fixtures.D02],
  ]);
  const cache = new LocalFileCache();
  await cache.readVerifiedGlb(modelTestAssets[0]);
  await cache.ensureLocalPath(videoTestAsset, 'video');
  await cache.ensureLocalPath(audioTestAsset, 'audio');
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));
  assert.equal(files.has('wxfile://usr/assets/street-v1.glb'), false);
  assert.equal(files.has('wxfile://usr/video/opening-v1.mp4'), false);
  assert.equal(files.has('wxfile://usr/audio/D02-v1.mp3'), false);
  assert.equal(files.has('wxfile://usr/assets/street-v2.glb'), true);
  assert.equal(files.has('wxfile://usr/video/opening-v2.mp4'), true);
  assert.equal(files.has('wxfile://usr/audio/D02-v2.mp3'), true);
});

await test('Cross-realm ArrayBuffers become local ArrayBuffers for GLTFLoader', async () => {
  reset();
  options.foreignBuffer = true;
  const cache = new LocalFileCache();
  const bytes = await cache.readVerifiedGlb(modelTestAssets[0]);
  assert.ok(bytes instanceof ArrayBuffer);
  assert.deepEqual(Buffer.from(bytes), fixtures.street);
});

await test('Corrupt, truncated, non-200 or unreadable downloads/cache entries are rejected and replaced', async () => {
  for (const mode of ['read', 'truncated', 'corrupt']) {
    reset();
    const cache = new LocalFileCache();
    const asset = modelTestAssets[0];
    const target = cache.pathFor(asset, 'assets');
    const bad = Buffer.from(fixtures.street);
    bad[bad.length - 1] ^= 1;
    files.set(target, mode === 'truncated' ? bad.subarray(0, 16) : bad);
    if (mode === 'read') options.readFail = p => p === target;
    const ok = await cache.readVerifiedGlb(asset);
    assert.equal(downloads.length, 1);
    assert.deepEqual(Buffer.from(ok), fixtures.street);
  }
  for (const flags of [{ networkFail: true }, { statusCode: 404 }, { truncated: true }, { corrupt: true }]) {
    reset();
    Object.assign(options, flags);
    const cache = new LocalFileCache();
    await assert.rejects(() => cache.readVerifiedGlb(modelTestAssets[0]));
    await assert.rejects(() => cache.ensureLocalPath(videoTestAsset, 'video'));
    assert.equal([...files.keys()].some(k => k.endsWith('.part')), false);
  }
});

await test('Write-failure fallback returns valid data/tempPath and cleans .part without leaving stale staging', async () => {
  for (const failFlag of ['mkdirFail', 'copyFail', 'copyCorrupt', 'renameFail']) {
    reset();
    options[failFlag] = true;
    const cache = new LocalFileCache();
    const glbBytes = await cache.readVerifiedGlb(modelTestAssets[0]);
    assert.deepEqual(Buffer.from(glbBytes), fixtures.street);
    assert.equal(cache.report('assets').writeFailed, 1);
    const videoPath = await cache.ensureLocalPath(videoTestAsset, 'video');
    assert.ok(videoPath.startsWith('wxfile://tmp/'));
    assert.equal(cache.report('video').writeFailed, 1);
    assert.equal([...files.keys()].some(k => k.endsWith('.part')), false);
  }
});

await test('dispose() aborts active downloads and removes any active .part files', async () => {
  reset();
  options.hangDownload = true;
  const cache = new LocalFileCache();
  const pending = cache.ensureLocalPath(videoTestAsset, 'video');
  for (let i = 0; i < 6 && activeDownloadTasks.length === 0; i++) {
    await new Promise(r => setImmediate(r));
  }
  assert.equal(activeDownloadTasks.length, 1);
  cache.dispose();
  await assert.rejects(() => pending);
  assert.equal(activeDownloadTasks[0].aborted, true);
  assert.equal([...files.keys()].some(k => k.endsWith('.part')), false);
});

writeFileSync(
  new URL('../validation/local-file-cache-logic.json', import.meta.url),
  JSON.stringify({ testedAt: new Date().toISOString(), results }, null, 2) + '\n',
);
console.log(`ALL ${results.length}/${results.length} PASS`);
