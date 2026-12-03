export type LocalCacheDir = 'assets' | 'audio' | 'video';

export interface LocalCacheAsset {
  id: string;
  version: string;
  url: string;
  byteLength: number;
  md5: string;
  file?: string;
}

export interface LocalCacheRecord {
  id: string;
  dir: LocalCacheDir;
  version: string;
  url: string;
  path: string;
  state: 'loading' | 'ready' | 'failed';
  source?: 'cache' | 'download';
  cacheStatus?: 'hit' | 'saved' | 'write-failed';
  cacheMiss?: string;
  cacheError?: string;
  statusCode?: number;
  bytes?: number;
  progress?: number;
  elapsedMs?: number;
  error?: string;
}

const errText = (error: unknown): string =>
  error instanceof Error ? error.message : (error as { errMsg?: string })?.errMsg || String(error);

function normalizeArrayBuffer(raw: unknown, label: string): ArrayBuffer {
  if (Object.prototype.toString.call(raw) !== '[object ArrayBuffer]') {
    throw new Error(`${label} 读取结果不是 ArrayBuffer`);
  }
  const data = raw as ArrayBuffer;
  // DevTools file callbacks may return an ArrayBuffer from another JS realm.
  return data instanceof ArrayBuffer ? data : new Uint8Array(new Uint8Array(data)).buffer;
}

function assertGlbHeader(bytes: ArrayBuffer, asset: LocalCacheAsset): void {
  if (bytes.byteLength !== asset.byteLength || bytes.byteLength < 20) {
    throw new Error(`${asset.id} 文件长度不完整`);
  }
  const header = new DataView(bytes);
  if (
    header.getUint32(0, true) !== 0x46546c67 ||
    header.getUint32(4, true) !== 2 ||
    header.getUint32(8, true) !== bytes.byteLength
  ) {
    throw new Error(`${asset.id} GLB 文件头损坏`);
  }
}

/**
 * Unified persistent COS sandbox cache for minigame runtime assets:
 * - USER_DATA_PATH/assets/ (3D GLBs)
 * - USER_DATA_PATH/audio/  (28 spatial clues & ambience tracks)
 * - USER_DATA_PATH/video/  (OP / Ending 720p MP4 cutscenes)
 * Guarantees byte-length + MD5 verification, atomic `.part` staging, stale-version cleanup,
 * and abort + `.part` cleanup on dispose().
 */
export class LocalFileCache {
  private fs = wx.getFileSystemManager();
  private tasks = new Set<WechatMinigame.DownloadTask>();
  private inflight = new Map<string, Promise<string>>();
  private readyPaths = new Map<string, string>();
  private activeParts = new Set<string>();
  private disposed = false;
  readonly records = new Map<string, LocalCacheRecord>();

  private keyFor(asset: LocalCacheAsset, dir: LocalCacheDir): string {
    return `${dir}/${asset.id}`;
  }

  private extFor(asset: LocalCacheAsset, dir: LocalCacheDir): string {
    if (asset.file && asset.file.includes('.')) {
      return asset.file.slice(asset.file.lastIndexOf('.'));
    }
    if (dir === 'assets') return '.glb';
    if (dir === 'audio') return '.mp3';
    return '.mp4';
  }

  pathFor(asset: LocalCacheAsset, dir: LocalCacheDir): string {
    const root = wx.env?.USER_DATA_PATH || '';
    const ext = this.extFor(asset, dir);
    return `${root}/${dir}/${encodeURIComponent(asset.id)}-${encodeURIComponent(asset.version)}${ext}`;
  }

  getCachedPath(id: string, dir: LocalCacheDir): string | undefined {
    return this.readyPaths.get(`${dir}/${id}`);
  }

  ensureLocalPath(
    asset: LocalCacheAsset,
    dir: LocalCacheDir,
    onProgress?: (progress: number) => void,
  ): Promise<string> {
    const key = this.keyFor(asset, dir);
    const existing = this.readyPaths.get(key);
    if (existing) {
      onProgress?.(100);
      return Promise.resolve(existing);
    }
    const pending = this.inflight.get(key);
    if (pending) return pending;
    const task = this.loadPathInternal(asset, dir, onProgress).finally(() => this.inflight.delete(key));
    this.inflight.set(key, task);
    return task;
  }

  async readArrayBuffer(
    asset: LocalCacheAsset,
    dir: LocalCacheDir,
    onProgress?: (progress: number) => void,
  ): Promise<ArrayBuffer> {
    const filePath = await this.ensureLocalPath(asset, dir, onProgress);
    this.checkActive();
    return this.readFileBuffer(filePath, asset.id);
  }

  /**
   * Load and verify a GLB model into a local-realm ArrayBuffer.
   * Performs both GLB header check and file MD5 check before caching or returning.
   */
  async readVerifiedGlb(
    asset: LocalCacheAsset,
    onProgress?: (progress: number) => void,
  ): Promise<ArrayBuffer> {
    this.checkActive();
    const dir: LocalCacheDir = 'assets';
    const key = this.keyFor(asset, dir);
    const targetPath = this.pathFor(asset, dir);
    const started = Date.now();
    const record: LocalCacheRecord = {
      id: asset.id,
      dir,
      version: asset.version,
      url: asset.url,
      path: targetPath,
      state: 'loading',
      progress: 0,
    };
    this.records.set(key, record);
    let tempPath: string | undefined;

    try {
      let bytes: ArrayBuffer | undefined;
      try {
        bytes = await this.readAndVerifyGlbFile(targetPath, asset);
        record.source = 'cache';
        record.cacheStatus = 'hit';
        record.progress = 100;
        this.readyPaths.set(key, targetPath);
        onProgress?.(100);
      } catch (error) {
        this.checkActive();
        record.cacheMiss = errText(error);
        this.readyPaths.delete(key);
        await this.remove(targetPath);
      }

      this.checkActive();
      if (!bytes) {
        record.source = 'download';
        const result = await this.download(asset.url, dir, progress => {
          record.progress = progress;
          onProgress?.(progress);
        });
        tempPath = result.tempFilePath;
        record.statusCode = result.statusCode;
        this.checkActive();
        if (result.statusCode !== 200 || !tempPath) {
          throw new Error(`资源加载失败 HTTP ${result.statusCode}: ${asset.url}`);
        }
        bytes = await this.readAndVerifyGlbFile(tempPath, asset);
        this.checkActive();
        try {
          await this.persist(tempPath, targetPath, asset, dir);
          record.cacheStatus = 'saved';
          this.readyPaths.set(key, targetPath);
          void this.cleanupOldVersions(asset, dir, targetPath);
        } catch (error) {
          this.checkActive();
          record.cacheStatus = 'write-failed';
          record.cacheError = errText(error);
          console.warn('[LocalFileCache] GLB persist failed, continuing with in-memory bytes:', asset.id, record.cacheError);
        }
        record.progress = 100;
        onProgress?.(100);
      }

      this.checkActive();
      record.state = 'ready';
      record.bytes = bytes.byteLength;
      return bytes;
    } catch (error) {
      record.state = 'failed';
      record.error = errText(error);
      throw new Error(`${record.error}；资源地址：${asset.url}`);
    } finally {
      if (tempPath) await this.remove(tempPath);
      record.elapsedMs = Date.now() - started;
    }
  }

  private async loadPathInternal(
    asset: LocalCacheAsset,
    dir: LocalCacheDir,
    onProgress?: (progress: number) => void,
  ): Promise<string> {
    this.checkActive();
    const started = Date.now();
    const key = this.keyFor(asset, dir);
    const targetPath = this.pathFor(asset, dir);
    const record: LocalCacheRecord = {
      id: asset.id,
      dir,
      version: asset.version,
      url: asset.url,
      path: targetPath,
      state: 'loading',
      progress: 0,
    };
    this.records.set(key, record);
    let tempPath: string | undefined;
    try {
      let hit = false;
      try {
        await this.verifyFile(targetPath, asset);
        hit = true;
      } catch (missErr) {
        this.checkActive();
        record.cacheMiss = errText(missErr);
        await this.remove(targetPath);
      }
      this.checkActive();
      if (hit) {
        record.source = 'cache';
        record.cacheStatus = 'hit';
        record.state = 'ready';
        record.bytes = asset.byteLength;
        record.progress = 100;
        this.readyPaths.set(key, targetPath);
        onProgress?.(100);
        return targetPath;
      }

      record.source = 'download';
      const result = await this.download(asset.url, dir, progress => {
        record.progress = progress;
        onProgress?.(progress);
      });
      tempPath = result.tempFilePath;
      record.statusCode = result.statusCode;
      this.checkActive();
      if (result.statusCode !== 200 || !tempPath) {
        throw new Error(`HTTP ${result.statusCode}: ${asset.url}`);
      }
      await this.verifyFile(tempPath, asset);
      this.checkActive();
      try {
        await this.persist(tempPath, targetPath, asset, dir);
        record.cacheStatus = 'saved';
        record.state = 'ready';
        record.bytes = asset.byteLength;
        record.progress = 100;
        this.readyPaths.set(key, targetPath);
        onProgress?.(100);
        void this.cleanupOldVersions(asset, dir, targetPath);
        return targetPath;
      } catch (err) {
        this.checkActive();
        record.cacheStatus = 'write-failed';
        record.cacheError = errText(err);
        record.error = record.cacheError;
        record.state = 'ready';
        record.bytes = asset.byteLength;
        record.progress = 100;
        this.readyPaths.set(key, tempPath);
        tempPath = undefined;
        onProgress?.(100);
        return this.readyPaths.get(key)!;
      }
    } catch (error) {
      record.state = 'failed';
      record.error = errText(error);
      throw error;
    } finally {
      if (tempPath) await this.remove(tempPath);
      record.elapsedMs = Date.now() - started;
    }
  }

  private async readAndVerifyGlbFile(filePath: string, asset: LocalCacheAsset): Promise<ArrayBuffer> {
    const bytes = await this.readFileBuffer(filePath, asset.id);
    this.checkActive();
    assertGlbHeader(bytes, asset);
    await this.verifyFile(filePath, asset);
    return bytes;
  }

  private readFileBuffer(filePath: string, label: string): Promise<ArrayBuffer> {
    return new Promise<ArrayBuffer>((resolve, reject) => {
      this.fs.readFile({
        filePath,
        success: res => {
          try {
            resolve(normalizeArrayBuffer(res.data, label));
          } catch (err) {
            reject(err);
          }
        },
        fail: reject,
      });
    });
  }

  private verifyFile(filePath: string, asset: LocalCacheAsset): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.fs.getFileInfo({
        filePath,
        digestAlgorithm: 'md5',
        success: info => {
          if (info.size !== asset.byteLength || info.digest.toLowerCase() !== asset.md5.toLowerCase()) {
            reject(new Error(`${asset.id} 完整性校验失败`));
          } else {
            resolve();
          }
        },
        fail: reject,
      });
    });
  }

  private async persist(tempPath: string, targetPath: string, asset: LocalCacheAsset, dir: LocalCacheDir): Promise<void> {
    const staging = `${targetPath}.part`;
    this.activeParts.add(staging);
    try {
      await this.ensureDirectory(dir);
      this.checkActive();
      await this.remove(staging);
      await new Promise<void>((resolve, reject) =>
        this.fs.copyFile({ srcPath: tempPath, destPath: staging, success: () => resolve(), fail: reject }),
      );
      await this.verifyFile(staging, asset);
      this.checkActive();
      await new Promise<void>((resolve, reject) =>
        this.fs.rename({ oldPath: staging, newPath: targetPath, success: () => resolve(), fail: reject }),
      );
    } finally {
      await this.remove(staging);
      this.activeParts.delete(staging);
    }
  }

  private cleanupOldVersions(asset: LocalCacheAsset, dir: LocalCacheDir, keepPath: string): Promise<void> {
    if (typeof this.fs.readdir !== 'function') return Promise.resolve();
    const dirPath = `${wx.env?.USER_DATA_PATH || ''}/${dir}`;
    const keepName = keepPath.slice(keepPath.lastIndexOf('/') + 1);
    const prefix = `${encodeURIComponent(asset.id)}-`;
    return new Promise<void>(resolve => {
      this.fs.readdir({
        dirPath,
        success: res => {
          const files = Array.isArray(res.files) ? res.files : [];
          const stale = files.filter(name => name.startsWith(prefix) && name !== keepName);
          if (stale.length === 0) {
            resolve();
            return;
          }
          Promise.all(stale.map(name => this.remove(`${dirPath}/${name}`))).then(() => resolve(), () => resolve());
        },
        fail: () => resolve(),
      });
    });
  }

  private ensureDirectory(dir: LocalCacheDir): Promise<void> {
    const dirPath = `${wx.env?.USER_DATA_PATH || ''}/${dir}`;
    return new Promise<void>((resolve, reject) => {
      this.fs.mkdir({
        dirPath,
        recursive: true,
        success: () => resolve(),
        fail: error => {
          this.fs.stat({
            path: dirPath,
            success: result => {
              const stats = result.stats as WechatMinigame.Stats;
              if (!Array.isArray(stats) && typeof stats?.isDirectory === 'function' && stats.isDirectory()) resolve();
              else reject(error);
            },
            fail: () => reject(error),
          });
        },
      });
    });
  }

  private download(
    url: string,
    dir: LocalCacheDir,
    onProgress?: (progress: number) => void,
  ): Promise<WechatMinigame.DownloadFileSuccessCallbackResult> {
    return new Promise((resolve, reject) => {
      const task = wx.downloadFile({
        url,
        timeout: dir === 'audio' ? 30000 : 90000,
        success: resolve,
        fail: reject,
        complete: () => this.tasks.delete(task),
      });
      if (onProgress && typeof task?.onProgressUpdate === 'function') {
        task.onProgressUpdate(res => {
          if (typeof res?.progress === 'number') {
            onProgress(Math.max(0, Math.min(100, Math.round(res.progress))));
          }
        });
      }
      this.tasks.add(task);
    });
  }

  private remove(filePath: string): Promise<void> {
    return new Promise(resolve => this.fs.unlink({ filePath, complete: () => resolve() }));
  }

  private checkActive(): void {
    if (this.disposed) throw new Error('本地文件缓存已释放');
  }

  report(filterDir?: LocalCacheDir) {
    let totalTracked = 0;
    let ready = 0;
    let failed = 0;
    let cacheHits = 0;
    let downloads = 0;
    let saved = 0;
    let writeFailed = 0;
    const items: LocalCacheRecord[] = [];
    const failedItems: { id: string; dir: LocalCacheDir; error?: string }[] = [];
    for (const r of this.records.values()) {
      if (filterDir && r.dir !== filterDir) continue;
      totalTracked++;
      items.push({ ...r });
      if (r.state === 'ready') ready++;
      if (r.state === 'failed') {
        failed++;
        failedItems.push({ id: r.id, dir: r.dir, error: r.error });
      }
      if (r.source === 'download') downloads++;
      if (r.cacheStatus === 'hit') cacheHits++;
      if (r.cacheStatus === 'saved') saved++;
      if (r.cacheStatus === 'write-failed') writeFailed++;
    }
    return {
      totalTracked,
      ready,
      failed,
      downloads,
      saved,
      cacheHits,
      writeFailed,
      failedItems: failedItems.slice(0, 8),
      items,
    };
  }

  dispose(): void {
    this.disposed = true;
    for (const task of this.tasks) {
      try {
        task.abort();
      } catch {
        // Ignore already-finished download tasks.
      }
    }
    this.tasks.clear();
    this.inflight.clear();
    for (const partPath of this.activeParts) {
      try {
        this.fs.unlink({ filePath: partPath, complete: () => {} });
      } catch {
        // Ignore cleanup errors during dispose.
      }
    }
    this.activeParts.clear();
  }
}
