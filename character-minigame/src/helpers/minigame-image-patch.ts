import {
  base642Uint8,
  blobUrlPrefix,
  getDataURlByBlobUrl,
  wechatGame,
} from '@minisheep/three-platform-adapter/wechat-game';
import * as THREE from 'three';

export interface FoundPropertyDescriptor {
  owner: object;
  depth: number;
  descriptor: PropertyDescriptor;
}

export interface ParsedDataUrl {
  mime: string;
  ext: string;
  base64: string;
}

export interface NativeImageLike {
  src: string;
  width: number;
  height: number;
  naturalWidth?: number;
  naturalHeight?: number;
  complete?: boolean;
  crossOrigin?: string | null;
  onload?: ((event?: unknown) => void) | null;
  onerror?: ((event?: unknown) => void) | null;
  addEventListener?: (type: string, listener: EventListenerInput, options?: ListenerOptions) => void;
  removeEventListener?: (type: string, listener: EventListenerInput, options?: ListenerOptions) => void;
  dispatchEvent?: (event: { type: string }) => boolean;
}

export type EventListenerInput =
  | ((this: unknown, event: unknown) => void)
  | { handleEvent: (event: unknown) => void };

export type ListenerOptions = boolean | { once?: boolean; capture?: boolean };

export interface TexCacheFsLike {
  mkdirSync?: (dirPath: string, recursive?: boolean) => void;
  readdirSync?: (dirPath: string) => string[];
  writeFileSync: (filePath: string, data: ArrayBuffer | string) => void;
  unlinkSync?: (filePath: string) => void;
  unlink?: (options: { filePath: string; complete?: () => void }) => void;
}

export interface MinigameImagePatchDeps {
  createNativeImage: () => NativeImageLike;
  blobPrefix: string;
  resolveBlobToDataUrl: (blobUrl: string) => string | null;
  decodeBase64?: (base64: string) => ArrayBuffer;
  userDataPath?: string;
  fs?: TexCacheFsLike | null;
  createEvent?: (type: string, detail?: unknown) => { type: string; [key: string]: unknown };
}

export interface MinigameImageClasses {
  HTMLImageElement: {
    new (): NativeImageLike;
    [Symbol.hasInstance](value: unknown): boolean;
  };
  Image: {
    new (width?: number, height?: number): NativeImageLike;
    [Symbol.hasInstance](value: unknown): boolean;
  };
  readonly trackedImages: WeakSet<object>;
}

export interface TexCacheManager {
  readonly cacheDir: string | null;
  cleanupStale(): number;
  writeTempImage(dataUrl: string): string | null;
  removeTempImage(filePath: string | null | undefined): boolean;
}

interface RegisteredListener {
  raw: EventListenerInput;
  once: boolean;
}

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
};

const PATCHED_LOADER_MARK = Symbol('minigameImageLoaderPatched');

/**
 * Walk `obj` and its full prototype chain (depth 0..maxDepth) to locate the own
 * property descriptor for `prop`. Returns `null` if not found.
 */
export function findPropertyDescriptor(
  obj: object,
  prop: string,
  maxDepth = 16,
): FoundPropertyDescriptor | null {
  let cur: object | null = obj;
  let depth = 0;
  while (cur !== null && cur !== undefined && depth <= maxDepth) {
    const descriptor = Object.getOwnPropertyDescriptor(cur, prop);
    if (descriptor) {
      return { owner: cur, depth, descriptor };
    }
    cur = Object.getPrototypeOf(cur) as object | null;
    depth++;
  }
  return null;
}

export function parseDataUrl(dataUrl: string): ParsedDataUrl | null {
  if (!dataUrl.startsWith('data:')) return null;
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return null;
  const header = dataUrl.slice(5, comma);
  if (!/;base64$/i.test(header)) return null;
  const mime = header.replace(/;base64$/i, '').trim().toLowerCase() || 'application/octet-stream';
  const base64 = dataUrl.slice(comma + 1).trim();
  if (!base64) return null;
  return {
    mime,
    ext: MIME_TO_EXT[mime] ?? 'bin',
    base64,
  };
}

function defaultDecodeBase64(base64: string): ArrayBuffer {
  const rawWx = typeof wx !== 'undefined'
    ? (wx as typeof wx & { base64ToArrayBuffer?: (b64: string) => ArrayBuffer })
    : undefined;
  if (rawWx && typeof rawWx.base64ToArrayBuffer === 'function') {
    return rawWx.base64ToArrayBuffer(base64);
  }
  const bytes = base642Uint8(base64);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export function createTexCacheManager(
  fs: TexCacheFsLike | null | undefined,
  userDataPath: string | undefined,
  decodeBase64: (base64: string) => ArrayBuffer = defaultDecodeBase64,
): TexCacheManager {
  const cacheDir = fs && userDataPath ? `${userDataPath}/_tex_cache` : null;
  let dirEnsured = false;
  let seq = 0;

  const ensureDir = (): boolean => {
    if (!cacheDir || !fs) return false;
    if (dirEnsured) return true;
    try {
      fs.mkdirSync?.(cacheDir, true);
    } catch {
      // Directory may already exist; subsequent writeFileSync will verify usability.
    }
    dirEnsured = true;
    return true;
  };

  return {
    get cacheDir() {
      return cacheDir;
    },

    cleanupStale(): number {
      if (!cacheDir || !fs || typeof fs.readdirSync !== 'function') return 0;
      let removed = 0;
      try {
        const files = fs.readdirSync(cacheDir);
        for (const name of files) {
          if (this.removeTempImage(`${cacheDir}/${name}`)) removed++;
        }
      } catch {
        // Ignore missing _tex_cache directory on first launch.
      }
      return removed;
    },

    writeTempImage(dataUrl: string): string | null {
      if (!cacheDir || !fs) return null;
      const parsed = parseDataUrl(dataUrl);
      if (!parsed) return null;
      if (!ensureDir()) return null;
      const filePath = `${cacheDir}/tex_${Date.now().toString(36)}_${++seq}.${parsed.ext}`;
      try {
        const buffer = decodeBase64(parsed.base64);
        fs.writeFileSync(filePath, buffer);
        return filePath;
      } catch {
        this.removeTempImage(filePath);
        return null;
      }
    },

    removeTempImage(filePath: string | null | undefined): boolean {
      if (!filePath || !fs) return false;
      try {
        if (typeof fs.unlinkSync === 'function') {
          fs.unlinkSync(filePath);
          return true;
        }
        if (typeof fs.unlink === 'function') {
          fs.unlink({ filePath, complete: () => {} });
          return true;
        }
      } catch {
        // Ignore already-deleted temp files.
      }
      return false;
    },
  };
}

function defaultCreateEvent(type: string, target: unknown, detail?: unknown): { type: string; [key: string]: unknown } {
  const GlobalEvent = (globalThis as Record<string, unknown>).Event as
    | (new (eventType: string) => Record<string, unknown>)
    | undefined;
  if (typeof GlobalEvent === 'function') {
    try {
      const ev = new GlobalEvent(type);
      if (detail !== undefined) ev.error = detail;
      return ev as { type: string; [key: string]: unknown };
    } catch {
      // Fall through to plain event object.
    }
  }
  return {
    type,
    target,
    currentTarget: target,
    ...(detail !== undefined ? { error: detail } : {}),
  };
}

function attachEventTargetBridge(
  img: NativeImageLike,
  createEvent?: (type: string, detail?: unknown) => { type: string; [key: string]: unknown },
): void {
  const listeners = new Map<string, RegisteredListener[]>();

  const addEventListener = (
    type: string,
    listener: EventListenerInput,
    options?: ListenerOptions,
  ): void => {
    if (!listener) return;
    const key = String(type);
    const once = typeof options === 'object' && options !== null ? Boolean(options.once) : false;
    let list = listeners.get(key);
    if (!list) {
      list = [];
      listeners.set(key, list);
    }
    if (list.some(item => item.raw === listener)) return;
    list.push({ raw: listener, once });
  };

  const removeEventListener = (type: string, listener: EventListenerInput): void => {
    const key = String(type);
    const list = listeners.get(key);
    if (!list) return;
    const next = list.filter(item => item.raw !== listener);
    if (next.length === 0) listeners.delete(key);
    else listeners.set(key, next);
  };

  const dispatchEvent = (event: { type: string }): boolean => {
    const list = listeners.get(event.type);
    if (!list || list.length === 0) return true;
    const snapshot = list.slice();
    for (const entry of snapshot) {
      if (entry.once) removeEventListener(event.type, entry.raw);
      if (typeof entry.raw === 'function') {
        entry.raw.call(img, event);
      } else if (typeof entry.raw.handleEvent === 'function') {
        entry.raw.handleEvent(event);
      }
    }
    return true;
  };

  Object.defineProperties(img, {
    addEventListener: { value: addEventListener, writable: false, configurable: true },
    removeEventListener: { value: removeEventListener, writable: false, configurable: true },
    dispatchEvent: { value: dispatchEvent, writable: false, configurable: true },
  });

  const makeEvent = (type: string, detail?: unknown) =>
    createEvent ? createEvent(type, detail) : defaultCreateEvent(type, img, detail);

  img.onload = (ev?: unknown) => {
    dispatchEvent(makeEvent('load', ev));
  };
  img.onerror = (err?: unknown) => {
    // Fix upstream minisheep bug that dispatched `new Event("")` instead of `"error"`.
    dispatchEvent(makeEvent('error', err));
  };
}

/**
 * Create controllable `HTMLImageElement` and `Image` constructors compatible with both:
 * - Android WeChat Minigame (`WAGame.js 3.18.1` MagicBrush/V8): `src` is a data-shaped C++
 *   own property at depth 0 (`hasSet: false`), which MUST NOT be overwritten via `defineProperty`;
 * - DevTools / iOS / Web: `src` is a getter/setter accessor on the prototype chain (`depth 1..N`),
 *   where wrapping `src` safely intercepts `blob:` URLs even outside `THREE.ImageLoader`.
 *
 * Always returns the raw native `wx.createImage()` object (never a Proxy) so `gl.texImage2D`
 * receives the authentic native image handle.
 */
export function createMinigameImageClasses(deps: MinigameImagePatchDeps): MinigameImageClasses {
  const trackedImages = new WeakSet<object>();

  const createPatchedImage = (): NativeImageLike => {
    const img = deps.createNativeImage();
    attachEventTargetBridge(img, deps.createEvent);

    if (!('naturalWidth' in img)) {
      Object.defineProperty(img, 'naturalWidth', {
        get: () => Number(img.width || 0),
        configurable: true,
        enumerable: true,
      });
    }
    if (!('naturalHeight' in img)) {
      Object.defineProperty(img, 'naturalHeight', {
        get: () => Number(img.height || 0),
        configurable: true,
        enumerable: true,
      });
    }

    const srcInfo = findPropertyDescriptor(img, 'src');
    if (
      srcInfo &&
      typeof srcInfo.descriptor.set === 'function' &&
      (srcInfo.depth > 0 || srcInfo.descriptor.configurable !== false)
    ) {
      const origGet = srcInfo.descriptor.get;
      const origSet = srcInfo.descriptor.set;
      Object.defineProperty(img, 'src', {
        enumerable: true,
        configurable: true,
        get() {
          return origGet ? String(origGet.call(img) ?? '') : '';
        },
        set(value: string) {
          const str = String(value);
          const resolved = str.startsWith(deps.blobPrefix)
            ? (deps.resolveBlobToDataUrl(str) ?? str)
            : str;
          origSet.call(img, resolved);
        },
      });
    }
    // Note: when `!srcInfo || typeof srcInfo.descriptor.set !== 'function'` (Android MagicBrush
    // depth-0 V8 C++ data-shaped interceptor), intentionally leave `img.src` untouched so assigning
    // `img.src = resolvedUrl` invokes the native C++ image loader directly.

    trackedImages.add(img);
    return img;
  };

  class MinigameHTMLImageElement {
    static [Symbol.hasInstance](value: unknown): boolean {
      return typeof value === 'object' && value !== null && trackedImages.has(value);
    }

    constructor() {
      return createPatchedImage() as unknown as MinigameHTMLImageElement;
    }
  }

  class MinigameImage {
    static [Symbol.hasInstance](value: unknown): boolean {
      return typeof value === 'object' && value !== null && trackedImages.has(value);
    }

    constructor(width?: number, height?: number) {
      const img = createPatchedImage();
      if (width !== undefined) img.width = width;
      if (height !== undefined) img.height = height;
      return img as unknown as MinigameImage;
    }
  }

  return {
    HTMLImageElement: MinigameHTMLImageElement as unknown as MinigameImageClasses['HTMLImageElement'],
    Image: MinigameImage as unknown as MinigameImageClasses['Image'],
    trackedImages,
  };
}

export interface ImageLoaderPatchTarget {
  prototype: {
    load: (
      url: string,
      onLoad?: (image: NativeImageLike) => void,
      onProgress?: (event: unknown) => void,
      onError?: (event: unknown) => void,
    ) => NativeImageLike;
  };
}

export interface PatchImageLoaderDeps {
  blobPrefix: string;
  resolveBlobToDataUrl: (blobUrl: string) => string | null;
  createImage: () => NativeImageLike;
  texCache: TexCacheManager;
  cache?: {
    get: (key: string) => unknown;
    add: (key: string, file: unknown) => void;
  };
}

/**
 * Intercept `blob:` URLs inside `THREE.ImageLoader.prototype.load` BEFORE assigning `image.src`,
 * translating them to `data:` URLs for direct native decoding and falling back to a temporary
 * `${USER_DATA_PATH}/_tex_cache/` file (cleaned up immediately on load/error) if `data:` decode fails.
 */
export function patchImageLoaderClass(
  ImageLoaderClass: ImageLoaderPatchTarget,
  deps: PatchImageLoaderDeps,
): void {
  const proto = ImageLoaderClass.prototype as ImageLoaderPatchTarget['prototype'] & {
    [PATCHED_LOADER_MARK]?: boolean;
  };
  if (proto[PATCHED_LOADER_MARK]) return;
  const origLoad = proto.load;
  proto[PATCHED_LOADER_MARK] = true;

  proto.load = function patchedLoad(
    this: {
      path?: string;
      crossOrigin?: string;
      manager: {
        resolveURL: (url: string) => string;
        itemStart: (url: string) => void;
        itemEnd: (url: string) => void;
        itemError: (url: string) => void;
      };
    },
    url: string,
    onLoad?: (image: NativeImageLike) => void,
    onProgress?: (event: unknown) => void,
    onError?: (event: unknown) => void,
  ): NativeImageLike {
    const prefixed = this.path !== undefined ? this.path + url : url;
    const resolved = this.manager.resolveURL(prefixed);

    if (!resolved.startsWith(deps.blobPrefix)) {
      return origLoad.call(this, url, onLoad, onProgress, onError);
    }

    const dataUrl = deps.resolveBlobToDataUrl(resolved);
    if (!dataUrl) {
      return origLoad.call(this, url, onLoad, onProgress, onError);
    }

    const cached = deps.cache?.get(resolved) as NativeImageLike | undefined;
    if (cached !== undefined) {
      this.manager.itemStart(resolved);
      setTimeout(() => {
        onLoad?.(cached);
        this.manager.itemEnd(resolved);
      }, 0);
      return cached;
    }

    const image = deps.createImage();
    let retriedWithTempFile = false;
    let tempFilePath: string | null = null;
    let settled = false;

    const cleanupListeners = () => {
      image.removeEventListener?.('load', handleLoad);
      image.removeEventListener?.('error', handleError);
    };

    const cleanupTempFile = () => {
      if (tempFilePath) {
        deps.texCache.removeTempImage(tempFilePath);
        tempFilePath = null;
      }
    };

    const handleLoad = () => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      cleanupTempFile();
      deps.cache?.add(resolved, image);
      onLoad?.(image);
      this.manager.itemEnd(resolved);
    };

    const handleError = (event: unknown) => {
      if (settled) return;
      if (!retriedWithTempFile) {
        retriedWithTempFile = true;
        const written = deps.texCache.writeTempImage(dataUrl);
        if (written) {
          tempFilePath = written;
          try {
            image.src = written;
            return;
          } catch {
            cleanupTempFile();
          }
        }
      }
      settled = true;
      cleanupListeners();
      cleanupTempFile();
      onError?.(event);
      this.manager.itemError(resolved);
      this.manager.itemEnd(resolved);
    };

    image.addEventListener?.('load', handleLoad, false);
    image.addEventListener?.('error', handleError, false);

    this.manager.itemStart(resolved);
    image.src = dataUrl;
    return image;
  };
}

let installed = false;

/**
 * Install the controllable WeChat Minigame Image/HTMLImageElement & ImageLoader patch.
 * Must be called immediately after importing `@minisheep/three-platform-adapter/wechat-game`.
 */
export function installMinigameImagePatch(): { texCache: TexCacheManager } {
  const fs = typeof wx !== 'undefined' && typeof wx.getFileSystemManager === 'function'
    ? (wx.getFileSystemManager() as unknown as TexCacheFsLike)
    : null;
  const userDataPath = typeof wx !== 'undefined' ? wx.env?.USER_DATA_PATH : undefined;
  const texCache = createTexCacheManager(fs, userDataPath);

  if (installed) return { texCache };
  installed = true;

  texCache.cleanupStale();

  const classes = createMinigameImageClasses({
    createNativeImage: () => wx.createImage() as unknown as NativeImageLike,
    blobPrefix: blobUrlPrefix,
    resolveBlobToDataUrl: (url: string) => getDataURlByBlobUrl(url),
  });

  // 1. Take over `wechatGame.Image` and `wechatGame.HTMLImageElement` so
  //    `document.createElement('img')` and `document.createElementNS(..., 'img')`
  //    instantiate our safe native image wrapper instead of upstream's crashing class V.
  Object.defineProperties(wechatGame, {
    HTMLImageElement: {
      value: classes.HTMLImageElement,
      configurable: true,
      enumerable: true,
      writable: true,
    },
    Image: {
      value: classes.Image,
      configurable: true,
      enumerable: true,
      writable: true,
    },
  });

  // 2. Take over `THREEGlobals` (runtime prefix injected by the Vite adapter plugin)
  //    and `__THREEGlobals__` (if present) so `new Image()` and `instanceof HTMLImageElement`
  //    inside Three.js match our classes.
  const g = globalThis as Record<string, unknown>;
  for (const key of ['THREEGlobals', '__THREEGlobals__'] as const) {
    const scope = g[key] as Record<string, unknown> | undefined;
    if (scope && typeof scope === 'object') {
      scope.HTMLImageElement = classes.HTMLImageElement;
      scope.Image = classes.Image;
    }
  }

  // 3. Patch `THREE.ImageLoader.prototype.load` so `blob:` URLs from `GLTFLoader` are
  //    resolved to `data:` URLs (with automatic `_tex_cache/` temp-file fallback on error)
  //    before touching `image.src`.
  patchImageLoaderClass(THREE.ImageLoader as unknown as ImageLoaderPatchTarget, {
    blobPrefix: blobUrlPrefix,
    resolveBlobToDataUrl: (url: string) => getDataURlByBlobUrl(url),
    createImage: () => new classes.Image(),
    texCache,
    cache: THREE.Cache,
  });

  return { texCache };
}
