import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
const output=new URL('../.lighting-test.mjs',import.meta.url);
await build({stdin:{contents:"export {RainyNight} from './src/sub-pack-2/roam/helpers/rainy-night';export {NIGHT} from './src/sub-pack-2/roam/helpers/rainy-night-settings';",resolveDir:new URL('..',import.meta.url).pathname},bundle:true,platform:'node',format:'esm',external:['three'],outfile:output.pathname});
const {RainyNight,NIGHT}=await import(output.href),{Scene,Vector3}=await import('three');
const scene=new Scene(),night=new RainyNight(scene),checks=[];
const check=(name,ok)=>{assert.ok(ok,name);checks.push(name);console.log('PASS',name)};
const source=readFileSync(new URL('../../art-source/Backlund/backlund-street.glb',import.meta.url));
const manifest=JSON.parse(readFileSync(new URL('../src/sub-pack-2/roam/assets/residential-windows.json',import.meta.url)));
const jsonSize=source.readUInt32LE(12),model=JSON.parse(source.subarray(20,20+jsonSize)),binStart=28+jsonSize;
const mantle=model.materials.findIndex(m=>m.name==='Gas mantle | warm emission'),mantlePositions=[];
for(const mesh of model.meshes)for(const primitive of mesh.primitives)if(primitive.material===mantle){
 const a=model.accessors[primitive.attributes.POSITION],b=model.bufferViews[a.bufferView];
 for(let i=0;i<a.count;i++){const offset=binStart+(b.byteOffset||0)+(a.byteOffset||0)+i*(b.byteStride||12);mantlePositions.push([source.readFloatLE(offset),source.readFloatLE(offset+4),source.readFloatLE(offset+8)]);}
}
check('Every light aligns with an actual GLB mantle',NIGHT.lamps.every(l=>mantlePositions.some(p=>Math.hypot(p[0]-l.x,p[1]-l.y,p[2]-l.z)<.15)));
check('Window positions use the current GLB',manifest.sourceSha256===createHash('sha256').update(source).digest('hex'));
check('All five authored lamps have a real light',NIGHT.lamps.length===5&&[[-21,-3.75],[-10.55,-3.75],[12,-3.75],[-5.2,3.94],[7.8,3.94]].every(([x,z])=>NIGHT.lamps.some(l=>l.x===x&&l.z===z)));
check('Both new lamps also light rain',night.rainMaterial.uniforms.lamps.value.length===5);
check('Each street arm has several extra lit windows',Object.values(night.report().residential.zones).every(n=>n>=3));
for(const zone of ['south','north','east','west'])check(zone+' is balanced',manifest.windows.filter(w=>w.zone===zone&&w.side===-1).length===manifest.windows.filter(w=>w.zone===zone&&w.side===1).length);
const samples=[];
for(const [zone,x,z] of [['south',0,24],['north',0,-34],['east',30,0],['west',-30,0]]){
 for(let i=0;i<150;i++)night.update(1/60,new Vector3(x,0,z));
 const report=night.report();samples.push({zone,...report});
 check(zone+' has active nearby window lights',report.residential.activeWindows.some(w=>w.id.includes(zone)));
 check(zone+' respects the fixed light budget',report.residential.activeWindows.length<=4);
}
const count=scene.children.length;for(let i=0;i<150;i++)night.update(1/60,new Vector3(200,0,200));
check('Distant window lights fade out without creating more objects',night.report().residential.activeWindows.length===0&&scene.children.length===count);
check('Lighting subsystem leaves global distance fog unset',scene.fog===null);
writeFileSync(new URL('../validation/lighting-logic.json',import.meta.url),JSON.stringify({testedAt:new Date().toISOString(),checks,samples},null,2)+'\n');
unlinkSync(output);
