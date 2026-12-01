import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import * as THREE from 'three';

const md5 = bytes => createHash('md5').update(bytes).digest('hex');
const sha256Prefix = bytes => createHash('sha256').update(bytes).digest('hex').slice(0, 16);

async function loadTs(relPath, define = {}) {
  const bundle = await build({
    entryPoints: [new URL(relPath, import.meta.url).pathname],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    define,
  });
  return import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
}

const { LocalFileCache } = await loadTs('../src/helpers/local-file-cache.ts');
const { ModelFileCache } = await loadTs('../src/sub-pack-2/roam/helpers/model-file-cache.ts');
const { VIDEO_ASSETS } = await loadTs('../src/assets/video-assets.ts', {
  __VIDEO_BASE_URL__: '"https://cos.example/video"',
});
const { MODEL_ASSETS } = await loadTs('../src/assets/model-assets.ts', {
  __WALK_MODEL_URL__: '"https://cos.example/audrey-walk-variants.glb"',
  __STREET_MODEL_URL__: '"https://cos.example/backlund-street.glb"',
  __CATHEDRAL_MODEL_URL__: '"https://cos.example/saint-samuel-cathedral.glb"',
});
const { CathedralController } = await loadTs('../src/sub-pack-2/roam/helpers/cathedral-controller.ts');

let files, downloads, operations, options, dirs, abortedCount;
const fixtures = {
  'opening-cg-1349': Buffer.from('FAKE_MP4_OPENING_PAYLOAD_0001_0002_0003'),
  'ending-cg-1349': Buffer.from('FAKE_MP4_ENDING_PAYLOAD_0001_0002_0003_0004'),
  'saint-samuel-cathedral': Buffer.from('FAKE_GLB_CATHEDRAL_PAYLOAD_0001'),
};
const testAssets = {
  opening: {
    id: 'opening-cg-1349',
    file: 'opening-cg-1349.mp4',
    version: 'v1',
    url: 'https://cos.example/video/opening-cg-1349.mp4',
    byteLength: fixtures['opening-cg-1349'].length,
    md5: md5(fixtures['opening-cg-1349']),
  },
  openingV2: {
    id: 'opening-cg-1349',
    file: 'opening-cg-1349.mp4',
    version: 'v2',
    url: 'https://cos.example/video/opening-cg-1349.mp4',
    byteLength: fixtures['opening-cg-1349'].length,
    md5: md5(fixtures['opening-cg-1349']),
  },
  ending: {
    id: 'ending-cg-1349',
    file: 'ending-cg-1349.mp4',
    version: 'v1',
    url: 'https://cos.example/video/ending-cg-1349.mp4',
    byteLength: fixtures['ending-cg-1349'].length,
    md5: md5(fixtures['ending-cg-1349']),
  },
  cathedral: {
    id: 'saint-samuel-cathedral',
    version: 'e8b2a8647d644a2e',
    url: 'https://cos.example/saint-samuel-cathedral.glb',
    byteLength: fixtures['saint-samuel-cathedral'].length,
    md5: md5(fixtures['saint-samuel-cathedral']),
  },
};

function resetWx(initial = []) {
  files = new Map(initial);
  downloads = [];
  operations = [];
  options = {};
  dirs = new Set();
  abortedCount = 0;
  for (const [p] of initial) {
    const idx = p.lastIndexOf('/');
    if (idx > 0) dirs.add(p.slice(0, idx));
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
      mkdir: o => call(o, () => {
        if (options.mkdirFail) throw Error('quota');
        if (dirs.has(o.dirPath)) throw Error('EEXIST');
        dirs.add(o.dirPath);
      }),
      stat: o => call(o, () => {
        if (!dirs.has(o.path)) throw Error('ENOENT');
        return { stats: { isDirectory: () => true } };
      }),
      copyFile: o => call(o, () => {
        operations.push(['copy', o.destPath]);
        const src = files.get(o.srcPath);
        if (!src) throw Error('ENOENT');
        const bytes = Buffer.from(src);
        if (options.copyFail) {
          files.set(o.destPath, bytes.subarray(0, 6));
          throw Error('disk full');
        }
        files.set(o.destPath, bytes);
        if (options.onCopyStaged) options.onCopyStaged(o.destPath);
      }),
      rename: o => call(o, () => {
        operations.push(['rename', o.newPath]);
        if (options.renameFail) throw Error('rename failed');
        files.set(o.newPath, files.get(o.oldPath));
        files.delete(o.oldPath);
      }),
      readdir: o => call(o, () => {
        const prefix = o.dirPath + '/';
        const names = [];
        for (const key of files.keys()) {
          if (key.startsWith(prefix)) {
            const rest = key.slice(prefix.length);
            if (!rest.includes('/')) names.push(rest);
          }
        }
        return { files: names };
      }),
    }),
    downloadFile: o => {
      downloads.push(o.url);
      let aborted = false;
      let progressCb = null;
      const task = {
        abort() {
          aborted = true;
          abortedCount++;
        },
        onProgressUpdate(cb) {
          progressCb = cb;
        },
      };
      const delay = options.downloadDelayMs ?? 0;
      const run = () => {
        if (aborted) {
          o.fail?.({ errMsg: 'downloadFile:fail abort' });
          o.complete?.();
          return;
        }
        if (options.networkFail) {
          o.fail?.({ errMsg: 'downloadFile:fail timeout' });
          o.complete?.();
          return;
        }
        progressCb?.({ progress: 50 });
        const path = `wxfile://tmp/${downloads.length}`;
        const asset = Object.values(testAssets).find(a => a.url === o.url);
        let bytes = Buffer.from(fixtures[asset.id]);
        if (options.truncated) bytes = bytes.subarray(0, bytes.length - 3);
        if (options.corrupt) bytes[bytes.length - 1] ^= 1;
        files.set(path, bytes);
        progressCb?.({ progress: 100 });
        o.success?.({ tempFilePath: path, statusCode: options.statusCode ?? 200 });
        o.complete?.();
      };
      if (delay > 0) setTimeout(run, delay);
      else setImmediate(run);
      return task;
    },
  };
}

let passed = 0;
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
  passed++;
  console.log('PASS', name);
}

await test('VIDEO_ASSETS byteLength, md5 and version match local COS MP4 files', async () => {
  const checks = [
    ['opening', '../../tmp/cos-upload/video/opening-cg-1349.mp4'],
    ['ending', '../../tmp/cos-upload/video/ending-cg-1349.mp4'],
  ];
  for (const [key, rel] of checks) {
    const bytes = readFileSync(new URL(rel, import.meta.url));
    const asset = VIDEO_ASSETS[key];
    assert.equal(bytes.length, asset.byteLength, `${key} byteLength`);
    assert.equal(md5(bytes), asset.md5, `${key} md5`);
    assert.equal(sha256Prefix(bytes), asset.version, `${key} version`);
    assert.equal(asset.url, `https://cos.example/video/${asset.file}`);
  }
});

await test('LocalFileCache assets pathFor matches ModelFileCache pathFor identically', async () => {
  resetWx();
  const local = new LocalFileCache();
  const model = new ModelFileCache();
  for (const asset of Object.values(MODEL_ASSETS)) {
    assert.equal(local.pathFor(asset, 'assets'), model.pathFor(asset));
  }
  local.dispose();
  model.dispose();
});

await test('LocalFileCache downloads, verifies, persists atomically, then hits cache with 0 downloads', async () => {
  resetWx();
  const first = new LocalFileCache();
  const progressEvents = [];
  const p1 = await first.ensureLocalPath(testAssets.opening, 'video', p => progressEvents.push(p));
  assert.equal(p1, 'wxfile://usr/video/opening-cg-1349-v1.mp4');
  assert.equal(downloads.length, 1);
  assert.ok(progressEvents.includes(100));
  assert.ok(operations.some(([op, p]) => op === 'copy' && p.endsWith('.part')));
  assert.equal(first.report().items[0].source, 'download');
  assert.equal(first.report().items[0].cacheStatus, 'saved');
  first.dispose();

  resetWx([...files]);
  options.networkFail = true;
  const second = new LocalFileCache();
  const p2 = await second.ensureLocalPath(testAssets.opening, 'video');
  assert.equal(p2, p1);
  assert.deepEqual(downloads, []);
  assert.equal(second.report().items[0].source, 'cache');
  assert.equal(second.report().items[0].cacheStatus, 'hit');
  second.dispose();
});

await test('LocalFileCache rejects corrupted or HTTP-error downloads without writing cache', async () => {
  resetWx();
  options.corrupt = true;
  const c1 = new LocalFileCache();
  await assert.rejects(() => c1.ensureLocalPath(testAssets.opening, 'video'), /完整性校验失败/);
  assert.equal(files.has('wxfile://usr/video/opening-cg-1349-v1.mp4'), false);
  assert.equal(c1.report().failed, 1);
  c1.dispose();

  resetWx();
  options.statusCode = 404;
  const c2 = new LocalFileCache();
  await assert.rejects(() => c2.ensureLocalPath(testAssets.ending, 'video'), /HTTP 404/);
  assert.equal(c2.report().failed, 1);
  c2.dispose();
});

await test('LocalFileCache falls back to tempFilePath when persist fails', async () => {
  resetWx();
  options.copyFail = true;
  const cache = new LocalFileCache();
  const returnedPath = await cache.ensureLocalPath(testAssets.opening, 'video');
  assert.ok(returnedPath.startsWith('wxfile://tmp/'));
  assert.equal(files.has(returnedPath), true);
  assert.equal(files.has('wxfile://usr/video/opening-cg-1349-v1.mp4.part'), false);
  assert.equal(cache.report().items[0].cacheStatus, 'write-failed');
  cache.dispose();
});

await test('LocalFileCache cleans stale versions with same id prefix after saving new version', async () => {
  resetWx([
    ['wxfile://usr/video/opening-cg-1349-v1.mp4', fixtures['opening-cg-1349']],
    ['wxfile://usr/video/ending-cg-1349-v1.mp4', fixtures['ending-cg-1349']],
  ]);
  const cache = new LocalFileCache();
  const p = await cache.ensureLocalPath(testAssets.openingV2, 'video');
  assert.equal(p, 'wxfile://usr/video/opening-cg-1349-v2.mp4');
  // Allow async cleanup to settle.
  await new Promise(r => setTimeout(r, 20));
  assert.equal(files.has('wxfile://usr/video/opening-cg-1349-v2.mp4'), true);
  assert.equal(files.has('wxfile://usr/video/opening-cg-1349-v1.mp4'), false);
  assert.equal(files.has('wxfile://usr/video/ending-cg-1349-v1.mp4'), true);
  cache.dispose();
});

await test('LocalFileCache dispose aborts in-flight downloads and cleans unfinished .part files', async () => {
  resetWx();
  options.downloadDelayMs = 40;
  const cache = new LocalFileCache();
  const promise = cache.ensureLocalPath(testAssets.cathedral, 'assets');
  await new Promise(r => setTimeout(r, 10));
  cache.dispose();
  await assert.rejects(() => promise);
  assert.equal(abortedCount, 1);

  resetWx();
  const cache2 = new LocalFileCache();
  options.onCopyStaged = () => {
    cache2.dispose();
  };
  await assert.rejects(() => cache2.ensureLocalPath(testAssets.cathedral, 'assets'));
  await new Promise(r => setTimeout(r, 15));
  assert.equal(files.has('wxfile://usr/assets/saint-samuel-cathedral-e8b2a8647d644a2e.glb.part'), false);
  assert.equal(files.has('wxfile://usr/assets/saint-samuel-cathedral-e8b2a8647d644a2e.glb'), false);
});

await test('CathedralController nearAltar gating (always-open + inside + !cutscene) and 3.2m / 3.8m hysteresis', async () => {
  const ctrl = new CathedralController();
  const altarPos = new THREE.Vector3(0, 1.12, -72.2);

  // Locked mode: never nearAltar even at altar center
  let st = ctrl.update(0.016, altarPos, false);
  assert.equal(st.insideCathedral, true);
  assert.equal(st.doorMode, 'locked');
  assert.equal(st.nearAltar, false);

  // auto-open mode: still gated off
  ctrl.setDoorMode('auto-open');
  st = ctrl.update(0.016, altarPos, false);
  assert.equal(st.nearAltar, false);

  // always-open mode, but cutsceneActive = true: gated off
  ctrl.setDoorMode('always-open');
  st = ctrl.update(0.016, altarPos, true);
  assert.equal(st.nearAltar, false);

  // Outside enter radius (3.5 m south of altar -> z = -68.7): false
  st = ctrl.update(0.016, new THREE.Vector3(0, 0.8, -68.7), false);
  assert.equal(st.insideCathedral, true);
  assert.equal(st.nearAltar, false);

  // Enter radius (3.1 m south of altar -> z = -69.1): true
  st = ctrl.update(0.016, new THREE.Vector3(0, 0.8, -69.1), false);
  assert.equal(st.nearAltar, true);
  assert.equal(ctrl.report().nearAltar, true);

  // Hysteresis band (3.6 m south -> z = -68.6, <= 3.8 m): stays true
  st = ctrl.update(0.016, new THREE.Vector3(0, 0.8, -68.6), false);
  assert.equal(st.nearAltar, true);

  // Beyond exit radius (3.9 m south -> z = -68.3, > 3.8 m): flips false
  st = ctrl.update(0.016, new THREE.Vector3(0, 0.8, -68.3), false);
  assert.equal(st.nearAltar, false);
  assert.equal(ctrl.report().nearAltar, false);

  // Re-entering hysteresis band (3.5 m) stays false until <= 3.2 m
  st = ctrl.update(0.016, new THREE.Vector3(0, 0.8, -68.7), false);
  assert.equal(st.nearAltar, false);

  // Re-enter <= 3.2 m, then cutsceneActive flips it immediately off
  st = ctrl.update(0.016, altarPos, false);
  assert.equal(st.nearAltar, true);
  st = ctrl.update(0.016, altarPos, true);
  assert.equal(st.nearAltar, false);

  ctrl.dispose();
});

await test('Portfolio routing, subpackage config, zero preloadRule and orientation boundaries', async () => {
  const appJson = JSON.parse(readFileSync(new URL('../src/app.json', import.meta.url), 'utf8'));
  const homeJson = JSON.parse(readFileSync(new URL('../src/pages/index/index.json', import.meta.url), 'utf8'));
  const cgJson = JSON.parse(readFileSync(new URL('../src/sub-pack-2/cg/index.json', import.meta.url), 'utf8'));
  const homeTs = readFileSync(new URL('../src/pages/index/index.ts', import.meta.url), 'utf8');
  const homeWxml = readFileSync(new URL('../src/pages/index/index.wxml', import.meta.url), 'utf8');
  const cgTs = readFileSync(new URL('../src/sub-pack-2/cg/index.ts', import.meta.url), 'utf8');
  const cgWxml = readFileSync(new URL('../src/sub-pack-2/cg/index.wxml', import.meta.url), 'utf8');
  const roamTs = readFileSync(new URL('../src/sub-pack-2/roam/index.ts', import.meta.url), 'utf8');

  assert.deepEqual(appJson.pages, ['pages/index/index']);
  assert.ok(appJson.subPackages[0].pages.includes('cg/index'), 'sub-pack-2 must register cg/index');
  assert.equal(appJson.preloadRule?.['pages/index/index'], undefined, 'pages/index/index must have no preloadRule');
  assert.equal(homeJson.pageOrientation, 'portrait');
  assert.equal(cgJson.pageOrientation, 'landscape');

  // Main package showcase page must not import sub-pack-2 or asset download modules
  assert.equal(/\b(?:import|require)\b[^\n]*(?:sub-pack-2|video-assets|model-assets|local-file-cache)/.test(homeTs), false);
  assert.equal(/downloadFile|loadSubpackage|createInnerAudioContext/.test(homeTs), false);

  // CG & roam routes
  assert.match(roamTs, /['"]\/sub-pack-2\/cg\/index\?mode=ending['"]/);
  assert.match(cgTs, /const\s+CG_URL\s*=\s*['"]\/sub-pack-2\/cg\/index['"]/);
  assert.match(cgTs, /const\s+PORTFOLIO_URL\s*=\s*['"]\/pages\/index\/index['"]/);
  assert.match(cgWxml, /返回作品集/);
  assert.match(cgWxml, /留在梦中/);
  assert.match(cgWxml, /再入旧梦/);

  // Required exact copy on portfolio & about sheet
  const requiredCopy = [
    'Jaelowen作品集',
    '/static/return-to-1349-logo.png',
    '↗',
    '关于作者',
    'Jaelowen',
    '独立开发者',
    '当前收录作品《Return to 1349》，记录在移动端 WebGL2 环境下对实时光影、角色建模与空间声场的探索。',
    '技术实现与致谢',
    'Three.js · WebGL2 · Blender · Spatial Audio',
    '特别致谢微羊（@minisheep）提供的 Three.js 微信小程序适配层与构建工具支持，以及所有开源图形与音频社区的贡献者。',
    '开源与联系',
    'github.com/Jaelowen/return-to-1349',
    'jaelowenliu@gmail.com',
    '本小程序为个人非商业作品展示，无登录、无广告、无内购。',
  ];
  for (const snippet of requiredCopy) {
    assert.ok(homeWxml.includes(snippet), `homeWxml missing required copy: ${snippet}`);
  }
  assert.equal(homeWxml.includes('进入作品'), false);
  assert.equal(homeWxml.includes('创作手记'), false);
});

await test('Portfolio page runtime: zero auto-download, about sheet toggle, clipboard copy & navigation throttle', async () => {
  let capturedConfig = null;
  const navCalls = [];
  const clipboardCalls = [];
  const toastCalls = [];
  let vibrateCalls = 0;
  let downloadCalls = 0;

  globalThis.Page = cfg => {
    capturedConfig = cfg;
  };
  globalThis.wx = {
    downloadFile: () => {
      downloadCalls++;
      throw new Error('downloadFile must never be called on portfolio page');
    },
    vibrateShort: o => {
      vibrateCalls++;
      o?.fail?.({ errMsg: 'vibrateShort:fail unsupported' });
    },
    navigateTo: o => {
      navCalls.push(o.url);
    },
    setClipboardData: o => {
      clipboardCalls.push(o.data);
      o.success?.();
    },
    showToast: o => {
      toastCalls.push(o);
    },
  };

  await loadTs('../src/pages/index/index.ts');
  assert.ok(capturedConfig, 'Page() should register portfolio page');

  const page = {
    ...capturedConfig,
    data: structuredClone(capturedConfig.data),
    setData(patch) {
      Object.assign(this.data, patch);
    },
  };

  page.onShow();
  assert.equal(downloadCalls, 0);
  assert.deepEqual(page.report(), {
    page: 'portfolio',
    aboutOpen: false,
    navigating: false,
    lastCopied: null,
  });

  // Open About sheet & copy GitHub + Email
  page.onOpenAbout();
  assert.equal(page.data.aboutOpen, true);
  // While about sheet is open, card tap must be ignored
  page.onOpenWork();
  assert.equal(navCalls.length, 0);

  page.onCopyGithub();
  page.onCopyEmail();
  assert.deepEqual(clipboardCalls, [
    'https://github.com/Jaelowen/return-to-1349',
    'jaelowenliu@gmail.com',
  ]);
  assert.deepEqual(toastCalls.map(t => t.title), ['已复制', '已复制']);
  assert.equal(page.report().lastCopied, 'jaelowenliu@gmail.com');

  page.onCloseAbout();
  assert.equal(page.data.aboutOpen, false);

  // Double-tap on work card only triggers one navigateTo
  page.onOpenWork();
  page.onOpenWork();
  assert.deepEqual(navCalls, ['/sub-pack-2/cg/index']);
  assert.equal(page.data.navigating, true);
  assert.ok(vibrateCalls >= 4);

  // Returning via onShow resets navigation lock
  page.onShow();
  assert.equal(page.data.navigating, false);
  assert.equal(downloadCalls, 0);
  page.onUnload();
  delete globalThis.Page;
});

console.log(`ALL ${passed} VIDEO-CG TESTS PASSED`);
