import type { SceneAudioAsset } from '../assets/scene-audio-assets';

export interface AudioCacheRecord {
  id: string;
  file: string;
  url: string;
  path: string;
  state: 'loading' | 'ready' | 'failed';
  source?: 'cache' | 'download';
  cacheStatus?: 'hit' | 'saved' | 'write-failed';
  error?: string;
}

const msg = (error: unknown) =>
  error instanceof Error ? error.message : (error as { errMsg?: string })?.errMsg || String(error);

/** Versioned local cache for external runtime audio files (USER_DATA_PATH/audio/). */
export class AudioFileCache {
  private fs = wx.getFileSystemManager();
  private tasks = new Set<WechatMiniprogram.DownloadTask>();
  private inflight = new Map<string, Promise<string>>();
  private readyPaths = new Map<string, string>();
  private disposed = false;
  readonly records = new Map<string, AudioCacheRecord>();

  pathFor(asset: SceneAudioAsset): string {
    const ext = asset.file.includes('.') ? asset.file.slice(asset.file.lastIndexOf('.')) : '.mp3';
    const root = wx.env?.USER_DATA_PATH || '';
    return `${root}/audio/${encodeURIComponent(asset.id)}-${encodeURIComponent(asset.version)}${ext}`;
  }

  getCachedPath(id: string): string | undefined {
    return this.readyPaths.get(id);
  }

  ensureLocalPath(asset: SceneAudioAsset): Promise<string> {
    const existing = this.readyPaths.get(asset.id);
    if (existing) return Promise.resolve(existing);
    const pending = this.inflight.get(asset.id);
    if (pending) return pending;
    const task = this.loadInternal(asset).finally(() => this.inflight.delete(asset.id));
    this.inflight.set(asset.id, task);
    return task;
  }

  async loadArrayBuffer(asset: SceneAudioAsset): Promise<ArrayBuffer> {
    const filePath = await this.ensureLocalPath(asset);
    this.checkActive();
    return new Promise<ArrayBuffer>((resolve, reject) => {
      this.fs.readFile({
        filePath,
        success: r => {
          if (Object.prototype.toString.call(r.data) !== '[object ArrayBuffer]') {
            reject(new Error(`${asset.id} 读取结果不是 ArrayBuffer`));
            return;
          }
          const data = r.data as ArrayBuffer;
          resolve(data instanceof ArrayBuffer ? data : new Uint8Array(new Uint8Array(data)).buffer);
        },
        fail: reject,
      });
    });
  }

  private async loadInternal(asset: SceneAudioAsset): Promise<string> {
    this.checkActive();
    const targetPath = this.pathFor(asset);
    const record: AudioCacheRecord = {
      id: asset.id,
      file: asset.file,
      url: asset.url,
      path: targetPath,
      state: 'loading',
    };
    this.records.set(asset.id, record);
    let tempPath: string | undefined;
    try {
      const hit = await this.verifyFile(targetPath, asset).then(() => true, () => false);
      this.checkActive();
      if (hit) {
        record.source = 'cache';
        record.cacheStatus = 'hit';
        record.state = 'ready';
        this.readyPaths.set(asset.id, targetPath);
        return targetPath;
      }

      record.source = 'download';
      const result = await this.download(asset.url);
      tempPath = result.tempFilePath;
      this.checkActive();
      if (result.statusCode !== 200 || !tempPath) {
        throw new Error(`HTTP ${result.statusCode}: ${asset.url}`);
      }
      await this.verifyFile(tempPath, asset);
      this.checkActive();
      try {
        await this.persist(tempPath, targetPath, asset);
        record.cacheStatus = 'saved';
        record.state = 'ready';
        this.readyPaths.set(asset.id, targetPath);
        return targetPath;
      } catch (err) {
        this.checkActive();
        record.cacheStatus = 'write-failed';
        record.error = msg(err);
        record.state = 'ready';
        this.readyPaths.set(asset.id, tempPath);
        tempPath = undefined;
        return this.readyPaths.get(asset.id)!;
      }
    } catch (error) {
      record.state = 'failed';
      record.error = msg(error);
      throw error;
    } finally {
      if (tempPath) await this.remove(tempPath);
    }
  }

  private verifyFile(filePath: string, asset: SceneAudioAsset): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.fs.getFileInfo({
        filePath,
        digestAlgorithm: 'md5',
        success: info => {
          if (info.size !== asset.byteLength || info.digest.toLowerCase() !== asset.md5) {
            reject(new Error(`${asset.id} 完整性校验失败`));
          } else {
            resolve();
          }
        },
        fail: reject,
      });
    });
  }

  private async persist(tempPath: string, targetPath: string, asset: SceneAudioAsset): Promise<void> {
    const staging = `${targetPath}.part`;
    try {
      await this.ensureDirectory();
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
    }
  }

  private ensureDirectory(): Promise<void> {
    const dirPath = `${wx.env?.USER_DATA_PATH || ''}/audio`;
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

  private download(url: string): Promise<WechatMiniprogram.DownloadFileSuccessCallbackResult> {
    return new Promise((resolve, reject) => {
      const task = wx.downloadFile({
        url,
        timeout: 30000,
        success: resolve,
        fail: reject,
        complete: () => this.tasks.delete(task),
      });
      this.tasks.add(task);
    });
  }

  private remove(filePath: string): Promise<void> {
    return new Promise(resolve => this.fs.unlink({ filePath, complete: () => resolve() }));
  }

  private checkActive() {
    if (this.disposed) throw new Error('音频缓存已释放');
  }

  report() {
    let ready = 0;
    let failed = 0;
    let cacheHits = 0;
    let downloads = 0;
    let saved = 0;
    const failedItems: { id: string; error?: string }[] = [];
    for (const r of this.records.values()) {
      if (r.state === 'ready') ready++;
      if (r.state === 'failed') {
        failed++;
        failedItems.push({ id: r.id, error: r.error });
      }
      if (r.source === 'download') downloads++;
      if (r.cacheStatus === 'hit') cacheHits++;
      if (r.cacheStatus === 'saved') saved++;
    }
    return { totalTracked: this.records.size, ready, failed, downloads, saved, cacheHits, failedItems: failedItems.slice(0, 8) };
  }

  dispose() {
    this.disposed = true;
    for (const t of this.tasks) t.abort();
    this.tasks.clear();
    this.inflight.clear();
  }
}
