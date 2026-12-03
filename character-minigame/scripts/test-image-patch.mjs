import assert from 'node:assert/strict';
import { writeFileSync, unlinkSync } from 'node:fs';
import { build } from 'esbuild';
import * as THREE from 'three';

const output = new URL('../.image-patch-test.mjs', import.meta.url);
const BLOB_PREFIX = 'blob:https://mock.by.createObjectURL';
const TINY_PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAG0lEQVR4nGP4v8Xmv82W//8ZKu70/P/w7MR/AGkmDFkJmiHQAAAAAElFTkSuQmCC';
const TINY_PNG_DATA_URL = `data:image/png;base64,${TINY_PNG_B64}`;

// Build minigame-image-patch.ts with a lightweight stub for `@minisheep/three-platform-adapter/wechat-game`
// so we can test both the pure primitives and `installMinigameImagePatch()` end-to-end in Node.
await build({
  stdin: {
    contents: `
      export * from './src/helpers/minigame-image-patch';
      export { WebGLRenderer, patchDefaultFramebufferDrawBuffers } from './src/helpers/three-setup';
    `,
    resolveDir: new URL('..', import.meta.url).pathname,
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  external: ['three'],
  plugins: [
    {
      name: 'mock-wechat-game-adapter',
      setup(buildApi) {
        buildApi.onResolve({ filter: /^@minisheep\/three-platform-adapter\/wechat-game$/ }, () => ({
          path: 'mock-wechat-game',
          namespace: 'mock-adapter',
        }));
        buildApi.onLoad({ filter: /.*/, namespace: 'mock-adapter' }, () => ({
          contents: `
            export const blobUrlPrefix = ${JSON.stringify(BLOB_PREFIX)};
            const blobMap = new Map();
            export function __setMockBlob(url, dataUrl) { blobMap.set(url, dataUrl); }
            export function getDataURlByBlobUrl(url) { return blobMap.get(url) ?? null; }
            export function base642Uint8(b64) { return Uint8Array.from(Buffer.from(b64, 'base64')); }
            export const wechatGame = {
              Image: function UpstreamBrokenImage() { throw new Error('upstream Image should be replaced'); },
              HTMLImageElement: function UpstreamBrokenHTMLImage() { throw new Error('upstream HTMLImage should be replaced'); },
              createElement(tag) {
                if (tag === 'img') return new this.Image();
                return {};
              },
              document: null,
            };
            wechatGame.document = {
              createElement: tag => wechatGame.createElement(tag),
              createElementNS: (_ns, tag) => wechatGame.createElement(tag),
            };
          `,
          loader: 'js',
        }));
      },
    },
  ],
  outfile: output.pathname,
});

const checks = [];
function test(name, fn) {
  fn();
  checks.push({ name, passed: true });
  console.log('PASS', name);
}

try {
  const mod = await import(`${output.href}?${Date.now()}`);
  const {
    findPropertyDescriptor,
    parseDataUrl,
    createTexCacheManager,
    createMinigameImageClasses,
    patchImageLoaderClass,
    installMinigameImagePatch,
    WebGLRenderer,
    patchDefaultFramebufferDrawBuffers,
  } = mod;

  // 1. Android WAGame.js 3.18.1 MagicBrush simulation:
  //    `src` is an OWN data-shaped C++ interceptor at depth 0 (hasGet=false, hasSet=false, writable=true).
  //    Overwriting it with Object.defineProperty would destroy native loading!
  test('Android depth-0 data-shaped src is never overwritten via defineProperty and preserves native loads', () => {
    let definePropertyCalledOnSrc = false;
    const origDefine = Object.defineProperty;
    const nativeWrites = [];

    function makeAndroidNativeImage() {
      const img = {
        scale: 1,
        complete: false,
        naturalWidth: 0,
        naturalHeight: 0,
        width: 0,
        height: 0,
        src: '',
        __id: 42,
        onload: undefined,
        onerror: undefined,
        addEventListener() {},
        removeEventListener() {},
      };
      return img;
    }

    Object.defineProperty = function guardedDefine(target, prop, desc) {
      if (prop === 'src' && target && target.__id === 42) {
        definePropertyCalledOnSrc = true;
      }
      return origDefine.call(Object, target, prop, desc);
    };

    try {
      const { Image, HTMLImageElement } = createMinigameImageClasses({
        createNativeImage: makeAndroidNativeImage,
        blobPrefix: BLOB_PREFIX,
        resolveBlobToDataUrl: () => TINY_PNG_DATA_URL,
      });

      const img = new Image();
      assert.equal(definePropertyCalledOnSrc, false, 'Must NOT call Object.defineProperty on Android depth-0 data src');
      assert.ok(img instanceof Image);
      assert.ok(img instanceof HTMLImageElement);

      const srcDesc = Object.getOwnPropertyDescriptor(img, 'src');
      assert.equal(srcDesc?.value, '');
      assert.equal(srcDesc?.writable, true);
      assert.equal(typeof srcDesc?.set, 'undefined');

      // Verify load & error events bridge with `this === img` and exact event type ("load" / "error", NOT "")
      let loadThis = null;
      let loadEventType = '';
      let errorEventType = '';
      img.addEventListener('load', function onLoad(ev) {
        loadThis = this;
        loadEventType = ev.type;
      });
      img.addEventListener('error', function onErr(ev) {
        errorEventType = ev.type;
      });

      img.src = 'static/sky/backlund-overcast-night.jpg';
      nativeWrites.push(img.src);
      img.width = 2048;
      img.height = 1024;
      img.onload?.({});
      assert.equal(loadThis, img);
      assert.equal(loadEventType, 'load');
      assert.equal(nativeWrites[0], 'static/sky/backlund-overcast-night.jpg');

      img.onerror?.({ errMsg: 'decode fail' });
      assert.equal(errorEventType, 'error', 'onerror must dispatch "error", not empty string');
    } finally {
      Object.defineProperty = origDefine;
    }
  });

  // 2. Desktop DevTools / iOS / deep prototype accessor (depth 1 and depth 2):
  //    `src` is a getter/setter on prototype; wrapper intercepts blob: -> data: cleanly.
  test('Prototype-chain src getter/setter (depth 1 & depth 2) intercepts blob URLs and defines naturalWidth when absent', () => {
    for (const depth of [1, 2]) {
      const receivedSrcs = [];
      class BaseProto {
        get src() {
          return this._nativeSrc || '';
        }
        set src(v) {
          this._nativeSrc = v;
          receivedSrcs.push(v);
        }
      }
      class SubProto extends BaseProto {}

      const { Image } = createMinigameImageClasses({
        createNativeImage: () => {
          const obj = depth === 1 ? new BaseProto() : new SubProto();
          obj.width = 64;
          obj.height = 32;
          return obj;
        },
        blobPrefix: BLOB_PREFIX,
        resolveBlobToDataUrl: url => (url.endsWith('/ok') ? TINY_PNG_DATA_URL : null),
      });

      const img = new Image();
      const found = findPropertyDescriptor(img, 'src');
      assert.ok(found && typeof found.descriptor.set === 'function');
      assert.equal(img.naturalWidth, 64);
      assert.equal(img.naturalHeight, 32);

      img.src = `${BLOB_PREFIX}/ok`;
      assert.equal(receivedSrcs[0], TINY_PNG_DATA_URL);
      img.src = 'static/sky/backlund-overcast-night.jpg';
      assert.equal(receivedSrcs[1], 'static/sky/backlund-overcast-night.jpg');
    }
  });

  // 3. ImageLoader patch: blob URL -> data URL fast path (no disk write) + manager itemStart/itemEnd balance
  test('Patched ImageLoader resolves blob URL to data URL before setting native src without writing temp files', () => {
    const writes = [];
    const files = new Map();
    const mockFs = {
      mkdirSync() {},
      writeFileSync(p, buf) {
        writes.push(p);
        files.set(p, buf);
      },
      unlinkSync(p) {
        files.delete(p);
      },
    };
    const texCache = createTexCacheManager(mockFs, 'wxfile://usr', b64 =>
      Uint8Array.from(Buffer.from(b64, 'base64')).buffer,
    );

    const { Image } = createMinigameImageClasses({
      createNativeImage: () => ({ src: '', width: 0, height: 0, complete: false, naturalWidth: 0, naturalHeight: 0 }),
      blobPrefix: BLOB_PREFIX,
      resolveBlobToDataUrl: () => TINY_PNG_DATA_URL,
    });

    class FakeImageLoader {
      constructor(manager) {
        this.manager = manager;
      }
      load(url) {
        throw new Error(`Unexpected fallback to origLoad for blob url: ${url}`);
      }
    }

    patchImageLoaderClass(FakeImageLoader, {
      blobPrefix: BLOB_PREFIX,
      resolveBlobToDataUrl: () => TINY_PNG_DATA_URL,
      createImage: () => new Image(),
      texCache,
    });

    const events = [];
    const manager = {
      resolveURL: u => u,
      itemStart: u => events.push(`start:${u}`),
      itemEnd: u => events.push(`end:${u}`),
      itemError: u => events.push(`err:${u}`),
    };

    const loader = new FakeImageLoader(manager);
    let loadedImg = null;
    const blobUrl = `${BLOB_PREFIX}/fast-path-1`;
    const img = loader.load(blobUrl, result => {
      loadedImg = result;
    });

    assert.equal(img.src, TINY_PNG_DATA_URL);
    assert.equal(writes.length, 0, 'Fast path must not touch disk');
    img.width = 2;
    img.height = 2;
    img.onload?.({});

    assert.equal(loadedImg, img);
    assert.deepEqual(events, [`start:${blobUrl}`, `end:${blobUrl}`]);
  });

  // 4. ImageLoader patch: if Android rejects a large data: URL with onerror, automatically falls back to
  //    `${USER_DATA_PATH}/_tex_cache/tex_*.png`, succeeds on retry, and immediately unlinks temp file!
  test('Patched ImageLoader falls back to _tex_cache temp file when data: URL fails and cleans up on load/error', () => {
    const files = new Map();
    const mkdirs = [];
    const mockFs = {
      mkdirSync(dir) {
        mkdirs.push(dir);
      },
      readdirSync(dir) {
        const prefix = `${dir}/`;
        return [...files.keys()].filter(k => k.startsWith(prefix)).map(k => k.slice(prefix.length));
      },
      writeFileSync(p, buf) {
        files.set(p, buf);
      },
      unlinkSync(p) {
        files.delete(p);
      },
    };
    // Seed stale temp file to verify cleanupStale()
    files.set('wxfile://usr/_tex_cache/stale_old.png', new ArrayBuffer(4));

    const texCache = createTexCacheManager(mockFs, 'wxfile://usr', b64 =>
      Uint8Array.from(Buffer.from(b64, 'base64')).buffer,
    );
    assert.equal(texCache.cleanupStale(), 1);
    assert.equal(files.size, 0);

    const { Image } = createMinigameImageClasses({
      createNativeImage: () => ({ src: '', width: 0, height: 0, naturalWidth: 0, naturalHeight: 0 }),
      blobPrefix: BLOB_PREFIX,
      resolveBlobToDataUrl: () => TINY_PNG_DATA_URL,
    });

    class FakeImageLoader {
      constructor(manager) {
        this.manager = manager;
      }
      load() {
        throw new Error('should not hit origLoad');
      }
    }

    patchImageLoaderClass(FakeImageLoader, {
      blobPrefix: BLOB_PREFIX,
      resolveBlobToDataUrl: () => TINY_PNG_DATA_URL,
      createImage: () => new Image(),
      texCache,
    });

    const events = [];
    const manager = {
      resolveURL: u => u,
      itemStart: u => events.push(`start:${u}`),
      itemEnd: u => events.push(`end:${u}`),
      itemError: u => events.push(`err:${u}`),
    };

    // Case A: data: fails -> temp file succeeds -> temp file deleted
    const loader = new FakeImageLoader(manager);
    let okImg = null;
    let errCalls = 0;
    const blobUrl1 = `${BLOB_PREFIX}/fallback-ok`;
    const img1 = loader.load(
      blobUrl1,
      im => {
        okImg = im;
      },
      undefined,
      () => {
        errCalls++;
      },
    );
    assert.equal(img1.src, TINY_PNG_DATA_URL);
    img1.onerror?.({ errMsg: 'data url too large' });

    assert.equal(errCalls, 0, 'Must not invoke onError before temp file fallback completes');
    assert.ok(img1.src.startsWith('wxfile://usr/_tex_cache/tex_') && img1.src.endsWith('.png'));
    assert.equal(files.size, 1);
    assert.equal(files.get(img1.src).byteLength, 84, 'Written PNG bytes must match exact 84-byte binary');

    img1.width = 2;
    img1.height = 2;
    img1.onload?.({});
    assert.equal(okImg, img1);
    assert.equal(files.size, 0, 'Temp file must be deleted immediately after onload');
    assert.deepEqual(events, [`start:${blobUrl1}`, `end:${blobUrl1}`]);

    // Case B: both data: and temp file fail -> temp file deleted and onError + itemError invoked once
    events.length = 0;
    const blobUrl2 = `${BLOB_PREFIX}/fallback-fail`;
    const img2 = loader.load(
      blobUrl2,
      () => {
        assert.fail('onLoad should not run');
      },
      undefined,
      () => {
        errCalls++;
      },
    );
    img2.onerror?.({ errMsg: 'data url fail' });
    assert.equal(files.size, 1);
    img2.onerror?.({ errMsg: 'file decode fail' });
    assert.equal(errCalls, 1);
    assert.equal(files.size, 0, 'Temp file must be deleted immediately after final onerror');
    assert.deepEqual(events, [`start:${blobUrl2}`, `err:${blobUrl2}`, `end:${blobUrl2}`]);
  });

  // 5. parseDataUrl handles png/jpeg/webp and rejects malformed strings
  test('parseDataUrl parses valid base64 image data URLs and rejects invalid inputs', () => {
    assert.deepEqual(parseDataUrl(TINY_PNG_DATA_URL), {
      mime: 'image/png',
      ext: 'png',
      base64: TINY_PNG_B64,
    });
    assert.equal(parseDataUrl('data:image/jpeg;base64,AAAA')?.ext, 'jpg');
    assert.equal(parseDataUrl('data:image/webp;base64,AAAA')?.ext, 'webp');
    assert.equal(parseDataUrl('static/sky/backlund-overcast-night.jpg'), null);
    assert.equal(parseDataUrl('data:text/plain,hello'), null);
  });

  // 6. End-to-end installMinigameImagePatch takes over globalThis.THREEGlobals & wechatGame & THREE.ImageLoader
  test('installMinigameImagePatch replaces THREEGlobals.Image/HTMLImageElement and preserves Android raw image', () => {
    const prevWx = globalThis.wx;
    const prevTG = globalThis.THREEGlobals;
    const nativeImages = [];
    const staleFiles = new Set(['wxfile://usr/_tex_cache/leftover.jpg']);

    globalThis.wx = {
      env: { USER_DATA_PATH: 'wxfile://usr' },
      createImage: () => {
        const img = {
          src: '',
          width: 0,
          height: 0,
          naturalWidth: 0,
          naturalHeight: 0,
          complete: false,
        };
        nativeImages.push(img);
        return img;
      },
      getFileSystemManager: () => ({
        mkdirSync() {},
        readdirSync: () => [...staleFiles].map(p => p.split('/').pop()),
        writeFileSync() {},
        unlinkSync: p => staleFiles.delete(p),
      }),
    };
    globalThis.THREEGlobals = { Image: null, HTMLImageElement: null };

    try {
      installMinigameImagePatch();
      assert.equal(staleFiles.size, 0, 'installMinigameImagePatch must sweep stale _tex_cache files on startup');
      assert.equal(typeof globalThis.THREEGlobals.Image, 'function');
      assert.equal(typeof globalThis.THREEGlobals.HTMLImageElement, 'function');

      const img = new globalThis.THREEGlobals.Image(16, 8);
      assert.equal(img, nativeImages[0], 'Returned image must be exact native wx.createImage() object');
      assert.ok(img instanceof globalThis.THREEGlobals.HTMLImageElement);
      assert.equal(img.width, 16);
      assert.equal(img.height, 8);
      assert.equal(typeof THREE.ImageLoader.prototype.load, 'function');
    } finally {
      globalThis.wx = prevWx;
      globalThis.THREEGlobals = prevTG;
    }
  });

  // 7. WebGLRenderer default-framebuffer drawBuffers([gl.BACK]) guard prevents MagicBrush GL_INVALID_OPERATION (1282)
  test('patchDefaultFramebufferDrawBuffers skips redundant default-FB [gl.BACK] and forwards FBO drawBuffers', () => {
    const drawBuffersCalls = [];
    const gl = {
      BACK: 1029,
      COLOR_ATTACHMENT0: 36064,
      drawBuffers(list) {
        drawBuffersCalls.push([...list]);
      },
    };
    let currentRenderTarget = null;
    assert.equal(typeof WebGLRenderer, 'function');
    assert.equal(patchDefaultFramebufferDrawBuffers(gl, () => currentRenderTarget), true);
    assert.equal(patchDefaultFramebufferDrawBuffers(gl, () => currentRenderTarget), false, 'must be idempotent');

    // Default FB [gl.BACK] skipped (prevents Android MagicBrush 1282)
    gl.drawBuffers([gl.BACK]);
    assert.equal(drawBuffersCalls.length, 0);

    // Non-BACK on default FB (e.g. [gl.NONE]) still forwarded
    gl.drawBuffers([0]);
    assert.deepEqual(drawBuffersCalls, [[0]]);

    // Offscreen FBO [gl.COLOR_ATTACHMENT0] forwarded normally
    currentRenderTarget = { isWebGLRenderTarget: true };
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    assert.deepEqual(drawBuffersCalls, [[0], [gl.COLOR_ATTACHMENT0]]);
  });

  writeFileSync(
    new URL('../validation/image-patch-logic.json', import.meta.url),
    `${JSON.stringify({ testedAt: new Date().toISOString(), total: checks.length, checks }, null, 2)}\n`,
  );
  console.log(`ALL ${checks.length}/${checks.length} PASS`);
} finally {
  unlinkSync(output);
}
