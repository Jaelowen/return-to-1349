// Development-only asset server. It serves a single GLB, never the project tree.
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { host: { type: 'string', default: '127.0.0.1' }, port: { type: 'string', default: '8766' } } });
const model = fileURLToPath(new URL('../assets/audrey-walk.glb', import.meta.url));
const server = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  if (req.url !== '/audrey-walk.glb' || !['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(404); res.end('Not found'); return;
  }
  res.writeHead(200, { 'Content-Type': 'model/gltf-binary', 'Content-Length': statSync(model).size });
  if (req.method === 'HEAD') res.end();
  else createReadStream(model).pipe(res);
});
server.on('error', error => { console.error(error); process.exitCode = 1; });
server.listen(Number(values.port), values.host, () => console.log(`Audrey GLB: http://${values.host}:${values.port}/audrey-walk.glb (${statSync(model).size} bytes)`));
