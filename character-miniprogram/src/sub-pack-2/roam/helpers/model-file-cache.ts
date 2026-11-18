import type { ModelAsset } from '../assets/model-assets';

export interface ModelLoadRecord {
  id: string;
  version: string;
  url: string;
  path: string;
  state: 'loading'|'success'|'failed';
  source?: 'cache'|'download';
  cacheStatus?: 'hit'|'saved'|'write-failed';
  cacheMiss?: string;
  cacheError?: string;
  statusCode?: number;
  bytes?: number;
  elapsedMs?: number;
  error?: string;
}

const message = (error: unknown) => error instanceof Error ? error.message :
  (error as {errMsg?: string})?.errMsg || String(error);

/** Persistent bytes only: Three.js parsing and scene ownership stay in WalkPreview. */
export class ModelFileCache {
  private fs = wx.getFileSystemManager();
  private tasks = new Set<WechatMiniprogram.DownloadTask>();
  private disposed = false;
  readonly records: ModelLoadRecord[] = [];

  pathFor(asset: ModelAsset) {
    return `${wx.env.USER_DATA_PATH}/assets/${encodeURIComponent(asset.id)}-${encodeURIComponent(asset.version)}.glb`;
  }

  async load(asset: ModelAsset): Promise<ArrayBuffer> {
    this.checkActive();
    const started = Date.now();
    const record: ModelLoadRecord = {...asset, path: this.pathFor(asset), state: 'loading'};
    this.records.push(record);
    let tempPath: string|undefined;
    try {
      let bytes: ArrayBuffer|undefined;
      try {
        bytes = await this.readVerified(record.path, asset);
        record.source = 'cache'; record.cacheStatus = 'hit';
      } catch (error) {
        this.checkActive();
        record.cacheMiss = message(error);
        await this.remove(record.path);
      }
      this.checkActive();
      if (!bytes) {
        record.source = 'download';
        console.info('[Backlund model download]', {id: asset.id, url: asset.url});
        const result = await this.download(asset.url);
        tempPath = result.tempFilePath; record.statusCode = result.statusCode;
        this.checkActive();
        if (result.statusCode !== 200 || !tempPath) throw new Error(`资源加载失败 HTTP ${result.statusCode}: ${asset.url}`);
        bytes = await this.readVerified(tempPath, asset);
        this.checkActive();
        // Never copy a partial download directly over a reusable cache file.
        try {
          await this.persist(tempPath, record.path, asset);
          record.cacheStatus = 'saved';
        } catch (error) {
          this.checkActive();
          record.cacheStatus = 'write-failed'; record.cacheError = message(error);
          console.warn('[Backlund model cache]', {id: asset.id, error: record.cacheError});
        }
      }
      this.checkActive();
      record.state = 'success'; record.bytes = bytes.byteLength;
      return bytes;
    } catch (error) {
      record.state = 'failed'; record.error = message(error);
      throw new Error(`${record.error}；模型服务地址：${asset.url}`);
    } finally {
      if (tempPath) await this.remove(tempPath);
      record.elapsedMs = Date.now() - started;
      console.info('[Backlund model load]', {...record});
    }
  }

  private async readVerified(path: string, asset: ModelAsset) {
    const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
      this.fs.readFile({filePath: path, success: r => {
        // DevTools file callbacks may return a native buffer from another JS realm.
        if (Object.prototype.toString.call(r.data) !== '[object ArrayBuffer]') reject(new Error('GLB 读取结果不是 ArrayBuffer'));
        else {
          const data = r.data as ArrayBuffer;
          resolve(data instanceof ArrayBuffer ? data : new Uint8Array(new Uint8Array(data)).buffer);
        }
      }, fail: reject});
    });
    this.checkActive();
    if (bytes.byteLength !== asset.byteLength || bytes.byteLength < 20) throw new Error(`${asset.id} 文件长度不完整`);
    const header = new DataView(bytes);
    if (header.getUint32(0, true) !== 0x46546c67 || header.getUint32(4, true) !== 2 || header.getUint32(8, true) !== bytes.byteLength) throw new Error(`${asset.id} GLB 文件头损坏`);
    await this.verifyFile(path, asset);
    return bytes;
  }

  private verifyFile(path: string, asset: ModelAsset) {
    return new Promise<void>((resolve, reject) => {
      this.fs.getFileInfo({filePath: path, digestAlgorithm: 'md5', success: info => {
        if (info.size !== asset.byteLength || info.digest.toLowerCase() !== asset.md5) reject(new Error(`${asset.id} 文件完整性校验失败`));
        else resolve();
      }, fail: reject});
    });
  }

  private async persist(tempPath: string, path: string, asset: ModelAsset) {
    const staging = `${path}.part`;
    try {
      await this.ensureDirectory();
      this.checkActive();
      await this.remove(staging);
      await new Promise<void>((resolve, reject) => this.fs.copyFile({srcPath: tempPath, destPath: staging, success: () => resolve(), fail: reject}));
      await this.verifyFile(staging, asset);
      this.checkActive();
      await new Promise<void>((resolve, reject) => this.fs.rename({oldPath: staging, newPath: path, success: () => resolve(), fail: reject}));
    } finally {
      await this.remove(staging);
    }
  }

  private ensureDirectory() {
    const path = `${wx.env.USER_DATA_PATH}/assets`;
    return new Promise<void>((resolve, reject) => {
      this.fs.mkdir({dirPath: path, recursive: true, success: () => resolve(), fail: error => {
        // WeChat can report EEXIST even with recursive:true. Accept only a directory.
        this.fs.stat({path, success: result => {
          if (!Array.isArray(result.stats) && result.stats.isDirectory()) resolve();
          else reject(error);
        }, fail: () => reject(error)});
      }});
    });
  }

  private download(url: string) {
    return new Promise<WechatMiniprogram.DownloadFileSuccessCallbackResult>((resolve, reject) => {
      const task = wx.downloadFile({url, timeout: 90000, success: resolve, fail: reject, complete: () => this.tasks.delete(task)});
      this.tasks.add(task);
    });
  }

  private remove(path: string) {
    return new Promise<void>(resolve => this.fs.unlink({filePath: path, complete: () => resolve()}));
  }
  private checkActive() { if (this.disposed) throw new Error('页面已卸载'); }
  dispose() { this.disposed = true; for (const task of this.tasks) task.abort(); this.tasks.clear(); }
}
