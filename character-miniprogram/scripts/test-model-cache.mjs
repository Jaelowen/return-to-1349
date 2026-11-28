import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';
import { runInNewContext } from 'node:vm';

const bundle = await build({entryPoints: [new URL('../src/sub-pack-2/roam/helpers/model-file-cache.ts', import.meta.url).pathname], bundle: true, platform: 'node', format: 'esm', write: false});
const { ModelFileCache } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const manifestBundle = await build({entryPoints: [new URL('../src/sub-pack-2/roam/assets/model-assets.ts', import.meta.url).pathname], bundle: true, platform: 'node', format: 'esm', write: false, define: {__WALK_MODEL_URL__: '"https://cos/character.glb"', __STREET_MODEL_URL__: '"https://cos/street.glb"', __CATHEDRAL_MODEL_URL__: '"https://cos/cathedral.glb"'}});
const { MODEL_ASSETS } = await import('data:text/javascript;base64,' + Buffer.from(manifestBundle.outputFiles[0].text).toString('base64'));
const md5 = bytes => createHash('md5').update(bytes).digest('hex');
function glb(label) {
  const json = Buffer.from(JSON.stringify({asset: {version: '2.0'}, extras: {label}}).padEnd(128, ' '));
  const bytes = Buffer.alloc(20 + json.length);
  bytes.write('glTF'); bytes.writeUInt32LE(2, 4); bytes.writeUInt32LE(bytes.length, 8);
  bytes.writeUInt32LE(json.length, 12); bytes.writeUInt32LE(0x4e4f534a, 16); json.copy(bytes, 20);
  return bytes;
}
const fixtures = {street: glb('street'), cathedral: glb('cathedral'), character: glb('character')};
const assets = Object.entries(fixtures).map(([id, bytes]) => ({id, version: 'v1', url: `https://cos/${id}.glb`, byteLength: bytes.length, md5: md5(bytes)}));
let files, downloads, operations, options, directoryExists;
function reset(initial = []) {
  files = new Map(initial); downloads = []; operations = []; options = {}; directoryExists = initial.length > 0;
  const call = (o, fn) => setImmediate(() => {
    try { const result = fn(); o.success?.(result); }
    catch (e) { o.fail?.({errMsg: e.message}); }
    o.complete?.();
  });
  globalThis.wx = {env: {USER_DATA_PATH: 'wxfile://usr'}, getFileSystemManager: () => ({
    readFile: o => call(o, () => {
      operations.push(['read', o.filePath]);
      if (options.readFail?.(o.filePath)) throw Error('read failed');
      const bytes = files.get(o.filePath); if (!bytes) throw Error('ENOENT');
      if (options.foreignBuffer) {
        const data = runInNewContext(`new ArrayBuffer(${bytes.length})`);
        new Uint8Array(data).set(bytes); assert.equal(data instanceof ArrayBuffer, false);
        return {data};
      }
      return {data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)};
    }),
    getFileInfo: o => call(o, () => {
      const bytes = files.get(o.filePath); if (!bytes) throw Error('ENOENT');
      assert.equal(o.digestAlgorithm, 'md5'); return {size: bytes.length, digest: md5(bytes)};
    }),
    unlink: o => call(o, () => { files.delete(o.filePath); }),
    mkdir: o => call(o, () => { if (options.mkdirFail) throw Error('quota'); if (directoryExists) throw Error('EEXIST'); directoryExists = true; }),
    stat: o => call(o, () => { if (!directoryExists) throw Error('ENOENT'); return {stats: {isDirectory: () => true}}; }),
    copyFile: o => call(o, () => {
      operations.push(['copy', o.destPath]);
      const bytes = Buffer.from(files.get(o.srcPath));
      if (options.copyFail) { files.set(o.destPath, bytes.subarray(0, 12)); throw Error('partial write'); }
      if (options.copyCorrupt) bytes[bytes.length - 1] ^= 1;
      files.set(o.destPath, bytes);
    }),
    rename: o => call(o, () => {
      operations.push(['rename', o.newPath]); if (options.renameFail) throw Error('rename failed');
      files.set(o.newPath, files.get(o.oldPath)); files.delete(o.oldPath);
    }),
  }), downloadFile: o => {
    downloads.push(o.url); let aborted = false;
    const task = {abort() { aborted = true; }};
    call(o, () => {
      if (aborted) throw Error('downloadFile:fail abort');
      if (options.networkFail) throw Error('downloadFile:fail timeout');
      const path = `wxfile://tmp/${downloads.length}`;
      const asset = assets.find(a => a.url === o.url);
      let bytes = Buffer.from(fixtures[asset.id]);
      if (options.truncated) bytes = bytes.subarray(0, bytes.length - 4);
      if (options.corrupt) bytes[bytes.length - 1] ^= 1;
      files.set(path, bytes);
      return {tempFilePath: path, statusCode: options.statusCode ?? 200};
    });
    return task;
  }};
}
const results = [];
async function test(name, fn) {
  const info = console.info, warn = console.warn;
  console.info = console.warn = () => {};
  try { await fn(); } finally { console.info = info; console.warn = warn; }
  results.push({name, passed: true}); console.log('PASS', name);
}

await test('Configured sizes, MD5 and versions match all three delivered GLBs', async () => {
  for (const [key, path] of Object.entries({street: '../../art-source/Backlund/backlund-street.glb', cathedral: '../../art-source/Backlund/saint-samuel-cathedral.glb', character: '../../art-source/audery-remake/audrey-remake.glb'})) {
    const bytes = readFileSync(new URL(path, import.meta.url)); const asset = MODEL_ASSETS[key];
    assert.equal(bytes.length, asset.byteLength); assert.equal(md5(bytes), asset.md5);
    assert.equal(createHash('sha256').update(bytes).digest('hex').slice(0, 16), asset.version);
  }
  assert.notEqual(MODEL_ASSETS.character.version, '6153975afb69f4da');
});
await test('First launch saves all three; new loader with retained disk makes zero downloads', async () => {
  reset(); const first = new ModelFileCache();
  for (const asset of assets) assert.deepEqual(Buffer.from(await first.load(asset)), fixtures[asset.id]);
  assert.equal(downloads.length, 3); assert.ok(first.records.every(r => r.source === 'download' && r.cacheStatus === 'saved'));
  assert.ok(operations.filter(([op, p]) => op === 'copy').every(([, p]) => p.endsWith('.part')));
  first.dispose(); reset([...files]); options.networkFail = true;
  const cold = new ModelFileCache();
  for (const asset of assets) assert.deepEqual(Buffer.from(await cold.load(asset)), fixtures[asset.id]);
  assert.deepEqual(downloads, []); assert.ok(cold.records.every(r => r.source === 'cache' && r.cacheStatus === 'hit'));
});
await test('Unreadable or corrupt cached files redownload and replace', async () => {
  for (const mode of ['read', 'truncated', 'same-size']) {
    reset(); const loader = new ModelFileCache(), asset = assets[0], path = loader.pathFor(asset);
    const bytes = Buffer.from(fixtures.street); bytes[bytes.length - 1] ^= 1;
    files.set(path, mode === 'truncated' ? bytes.subarray(0, 16) : bytes);
    if (mode === 'read') options.readFail = p => p === path;
    await loader.load(asset); assert.equal(downloads.length, 1); assert.deepEqual(files.get(path), fixtures.street);
  }
});
await test('DevTools cross-realm file buffers become local ArrayBuffers for GLTFLoader', async () => {
  reset(); options.foreignBuffer = true;
  for (const loader of [new ModelFileCache(), new ModelFileCache()]) {
    const bytes = await loader.load(assets[0]); assert.ok(bytes instanceof ArrayBuffer);
    assert.deepEqual(Buffer.from(bytes), fixtures.street);
  }
  assert.equal(downloads.length, 1);
});
await test('Failed, non-200, truncated and same-size corrupt downloads never become cache hits', async () => {
  for (const flags of [{networkFail: true}, {statusCode: 404}, {statusCode: 206}, {truncated: true}, {corrupt: true}]) {
    reset(); Object.assign(options, flags); const loader = new ModelFileCache();
    await assert.rejects(loader.load(assets[0])); assert.equal(files.has(loader.pathFor(assets[0])), false);
    assert.equal(files.size, 0); assert.equal(loader.records[0].state, 'failed');
    options = {}; await loader.load(assets[0]); assert.equal(loader.records[1].cacheStatus, 'saved');
  }
});
await test('Cache mkdir/copy/rename failures and corrupted staging preserve downloaded bytes', async () => {
  for (const flag of ['mkdirFail', 'copyFail', 'renameFail', 'copyCorrupt']) {
    reset(); options[flag] = true; const loader = new ModelFileCache();
    assert.deepEqual(Buffer.from(await loader.load(assets[0])), fixtures.street);
    assert.equal(loader.records[0].cacheStatus, 'write-failed'); assert.equal(files.size, 0);
    const next = new ModelFileCache(); options = {}; await next.load(assets[0]); assert.equal(downloads.length, 2);
  }
});
await test('Versions use separate paths; abandoned part files cannot be hits', async () => {
  reset(); const loader = new ModelFileCache(), old = {...assets[0], version: 'old'};
  files.set(loader.pathFor(old), fixtures.street); files.set(loader.pathFor(assets[0]) + '.part', fixtures.street.subarray(0, 8));
  await loader.load(assets[0]); assert.equal(downloads.length, 1);
  assert.ok(files.has(loader.pathFor(old))); assert.equal(files.has(loader.pathFor(assets[0]) + '.part'), false);
});
await test('Unload while reading or downloading aborts without a successful load or cache file', async () => {
  reset(); let loader = new ModelFileCache(), pending = loader.load(assets[0]); loader.dispose();
  await assert.rejects(pending, /页面已卸载/); assert.equal(downloads.length, 0);
  reset(); loader = new ModelFileCache(); pending = loader.load(assets[0]);
  while (!downloads.length) await new Promise(resolve => setImmediate(resolve));
  loader.dispose(); await assert.rejects(pending, /abort/); assert.equal(files.size, 0);
});
writeFileSync(new URL('../validation/model-cache-logic.json', import.meta.url), JSON.stringify({testedAt: new Date().toISOString(), environment: 'Node wx filesystem/download mock; native simulator verified separately', results}, null, 2) + '\n');
