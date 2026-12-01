export type LocalCacheDir = 'video' | 'assets';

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
  progress?: number;
  error?: string;
}

const msg = (error: unknown) =>
  error instanceof Error ? error.message : (error as { errMsg?: string })?.errMsg || String(error);

/**
 * Zero-JS-memory persistent local file cache for main-package video playback and silent GLB/video prewarming.
 * Uses USER_DATA_PATH/video/ and USER_DATA_PATH/assets/ (matching ModelFileCache.pathFor() naming exactly).
 */
export class LocalFileCache {
  private fs = wx.getFileSystemManager();
  private tasks = new Set<WechatMiniprogram.DownloadTask>();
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
    return dir === 'assets' ? '.glb' : '.mp4';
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
    const task = this.loadInternal(asset, dir, onProgress).finally(() => this.inflight.delete(key));
    this.inflight.set(key, task);
    return task;
  }

  private async loadInternal(
    asset: LocalCacheAsset,
    dir: LocalCacheDir,
    onProgress?: (progress: number) => void,
  ): Promise<string> {
    this.checkActive();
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
      const hit = await this.verifyFile(targetPath, asset).then(() => true, () => false);
      this.checkActive();
      if (hit) {
        record.source = 'cache';
        record.cacheStatus = 'hit';
        record.state = 'ready';
        record.progress = 100;
        this.readyPaths.set(key, targetPath);
        onProgress?.(100);
        return targetPath;
      }

      record.source = 'download';
      const result = await this.download(asset.url, progress => {
        record.progress = progress;
        onProgress?.(progress);
      });
      tempPath = result.tempFilePath;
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
        record.progress = 100;
        this.readyPaths.set(key, targetPath);
        onProgress?.(100);
        void this.cleanupOldVersions(asset, dir, targetPath);
        return targetPath;
      } catch (err) {
        this.checkActive();
        record.cacheStatus = 'write-failed';
        record.error = msg(err);
        record.state = 'ready';
        record.progress = 100;
        this.readyPaths.set(key, tempPath);
        tempPath = undefined;
        onProgress?.(100);
        return this.readyPaths.get(key)!;
      }
    } catch (error) {
      record.state = 'failed';
      record.error = msg(error);
      throw error;
    } finally {
      if (tempPath) await this.remove(tempPath);
    }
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
              if (!Array.isArray(result.stats) && result.stats.isDirectory()) resolve();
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
    onProgress?: (progress: number) => void,
  ): Promise<WechatMiniprogram.DownloadFileSuccessCallbackResult> {
    return new Promise((resolve, reject) => {
      const task = wx.downloadFile({
        url,
        timeout: 90000,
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

  private checkActive() {
    if (this.disposed) throw new Error('本地文件缓存已释放');
  }

  report() {
    let ready = 0;
    let failed = 0;
    let cacheHits = 0;
    let downloads = 0;
    let saved = 0;
    let writeFailed = 0;
    const items: LocalCacheRecord[] = [];
    for (const r of this.records.values()) {
      items.push({ ...r });
      if (r.state === 'ready') ready++;
      if (r.state === 'failed') failed++;
      if (r.source === 'download') downloads++;
      if (r.cacheStatus === 'hit') cacheHits++;
      if (r.cacheStatus === 'saved') saved++;
      if (r.cacheStatus === 'write-failed') writeFailed++;
    }
    return { totalTracked: this.records.size, ready, failed, downloads, saved, cacheHits, writeFailed, items };
  }

  dispose() {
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
