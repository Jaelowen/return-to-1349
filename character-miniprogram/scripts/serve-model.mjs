// Local verification server: only GLBs, the review page, and installed Three.js modules.
import { createServer } from 'node:http';
import { createReadStream, statSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import ts from 'typescript';
const { values } = parseArgs({ options: { host: { type: 'string', default: '127.0.0.1' }, port: { type: 'string', default: '8766' } } });
const root = fileURLToPath(new URL('..', import.meta.url));
const three = resolve(root, 'node_modules/three');
const files = new Map([
  ['/audrey-walk.glb', resolve(root, 'assets/audrey-walk.glb')],
  ['/audrey-umbrella.glb', resolve(root, '../art-source/audrey-umbrella/audrey-umbrella.glb')],
  ['/audrey-walk-variants.glb', resolve(root, '../art-source/audery-remake/audrey-remake.glb')],
  ['/audrey-remake.glb', resolve(root, '../art-source/audery-remake/audrey-remake.glb')],
  ['/review', resolve(root, 'scripts/umbrella-review.html')],
  ['/roam', resolve(root, 'scripts/roam-review.html')],
  ['/sub-pack-2/roam/static/sky/backlund-overcast-night.jpg', resolve(root, 'src/sub-pack-2/roam/static/sky/backlund-overcast-night.jpg')],
  ['/backlund', resolve(root, '../art-source/Backlund/scripts/backlund-preview.html')],
  ['/backlund-street.glb', resolve(root, '../art-source/Backlund/backlund-street.glb')],
  ['/saint-samuel-cathedral.glb', resolve(root, '../art-source/Backlund/saint-samuel-cathedral.glb')],
  ['/backlund-cameras.json', resolve(root, '../art-source/Backlund/validation/camera-route.json')],
  ['/video/opening-cg-1349.mp4', resolve(root, '../tmp/cos-upload/video/opening-cg-1349.mp4')],
  ['/video/ending-cg-1349.mp4', resolve(root, '../tmp/cos-upload/video/ending-cg-1349.mp4')],
]);
const server = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405); res.end(); return; }
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
  catch { res.writeHead(400); res.end(); return; }
  const roamModules = ['roam-scene', 'roam-controller', 'roam-world', 'roam-input', 'cathedral-controller', 'storm-cutscene', 'cathedral-cutscene', 'three-setup', 'walk-cycle', 'rainy-night', 'rainy-night-settings', 'footstep-phase', 'residential-lighting', 'ground-fog', 'fog-noise', 'fog-shaders', 'overcast-sky', 'street-atmosphere-settings'];
  const moduleName = pathname.match(/^\/roam\/modules\/([a-z-]+)\.js$/)?.[1];
  if (moduleName && roamModules.includes(moduleName)) {
    const sourcePath = moduleName === 'three-setup'
      ? 'src/sub-pack-2/three-setup.ts'
      : `src/sub-pack-2/roam/helpers/${moduleName}.ts`;
    const source = readFileSync(resolve(root, sourcePath), 'utf8');
    let js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2015, module: ts.ModuleKind.ES2020 } }).outputText;
    js = js.replace(/(['"])\.\.\/assets\/backlund-collision\.json\1/g, "'/roam/collision.js'")
      .replace(/(['"])\.\.\/assets\/residential-windows\.json\1/g, "'/roam/windows.js'")
      .replaceAll('../../three-setup', './three-setup')
      .replace(/from (['"])(\.\/[a-z-]+)\1/g, 'from $1$2.js$1');
    res.writeHead(200, { 'Content-Type': 'application/javascript' }); res.end(req.method === 'HEAD' ? undefined : js); return;
  }
  if (pathname === '/roam/windows.js') {
    const json = readFileSync(resolve(root, 'src/sub-pack-2/roam/assets/residential-windows.json'), 'utf8');
    res.writeHead(200, { 'Content-Type': 'application/javascript' }); res.end(req.method === 'HEAD' ? undefined : `export default ${json}`); return;
  }
  if (pathname === '/roam/collision.js') {
    const json = readFileSync(resolve(root, 'src/sub-pack-2/roam/assets/backlund-collision.json'), 'utf8');
    res.writeHead(200, { 'Content-Type': 'application/javascript' }); res.end(req.method === 'HEAD' ? undefined : `export default ${json}`); return;
  }
  if (pathname === '/walk-cycle.js') {
    const source = readFileSync(resolve(root, 'src/sub-pack-2/roam/helpers/walk-cycle.ts'), 'utf8');
    const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2015, module: ts.ModuleKind.ES2020 } }).outputText;
    res.writeHead(200, { 'Content-Type': 'application/javascript' }); res.end(req.method === 'HEAD' ? undefined : js); return;
  }
  let file = files.get(pathname);
  const audioDir = resolve(root, '../art-source/audio/runtime');
  if (pathname.startsWith('/audio/')) {
    const audioName = pathname.slice(7);
    if (/^[A-Za-z0-9._-]+\.(?:mp3|wav)$/.test(audioName)) {
      const candidate = resolve(audioDir, audioName);
      if (candidate.startsWith(audioDir + sep)) file = candidate;
    }
  }
  if (pathname.startsWith('/three/')) {
    const candidate = resolve(three, pathname.slice(7));
    if (candidate.startsWith(three + sep) && candidate.endsWith('.js')) file = candidate;
  }
  if (!file) { res.writeHead(404); res.end('Not found'); return; }
  try {
    const stat = statSync(file); if (!stat.isFile()) throw new Error('Not a file');
    const type = file.endsWith('.jpg') ? 'image/jpeg'
      : file.endsWith('.glb') ? 'model/gltf-binary'
      : file.endsWith('.mp4') ? 'video/mp4'
      : file.endsWith('.mp3') ? 'audio/mpeg'
      : file.endsWith('.wav') ? 'audio/wav'
      : file.endsWith('.html') ? 'text/html; charset=utf-8'
      : file.endsWith('.json') ? 'application/json'
      : 'application/javascript';
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': stat.size });
    if (req.method === 'HEAD') res.end(); else createReadStream(file).pipe(res);
  } catch { res.writeHead(404); res.end('Not found'); }
});
server.on('error', error => { console.error(error); process.exitCode = 1; });
server.listen(Number(values.port), values.host, () => console.log(`Roam: http://${values.host}:${values.port}/roam · Audrey review: http://${values.host}:${values.port}/review`));
