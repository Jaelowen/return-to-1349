import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
const output=new URL('../.roam-test.mjs',import.meta.url);
await build({stdin:{contents:`export {RoamController,ROAM_SETTINGS} from './src/sub-pack-2/roam/helpers/roam-controller';export {RoamScene} from './src/sub-pack-2/roam/helpers/roam-scene';`,resolveDir:new URL('..',import.meta.url).pathname},bundle:true,platform:'node',format:'esm',external:['three','three/*'],outfile:output.pathname});
try {
const {RoamController,ROAM_SETTINGS,RoamScene}=await import(output.href+'?'+Date.now());
const results=[];
function test(name,fn){fn();results.push({name,passed:true});console.log('PASS',name)}
const near=(a,b,e=1e-4)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);
const finger=(identifier,x,y)=>({identifier,clientX:x,clientY:y});
const event=(i,type,touches,changedTouches)=>i.handle({type,touches,changedTouches});
test('Independent fingers, camera-relative steering every frame, persistent camera angle',()=>{
 const c=new RoamController(),i=c.input;i.resize(844,390);
 let l=finger(7,100,290),r=finger(42,650,180);event(i,'touchstart',[l],[l]);l=finger(7,100,230);event(i,'touchmove',[l],[l]);event(i,'touchstart',[l,r],[r]);
 c.step(1/60);assert.ok(c.position.z<14);const before=c.position.clone();r=finger(42,500,180);event(i,'touchmove',[l,r],[r]);c.step(1/60);assert.ok(c.position.x<before.x);
 const yaw=c.yaw;event(i,'touchend',[l],[r]);for(let n=0;n<10;n++)c.step(1/60);near(c.yaw,yaw);assert.ok(c.moving);assert.equal(i.report().left,7);assert.equal(i.report().right,null);
 r=finger(99,660,190);event(i,'touchstart',[l,r],[r]);event(i,'touchend',[r],[l]);const p=c.position.clone(),heading=c.heading;r=finger(99,700,220);event(i,'touchmove',[r],[r]);c.step(.05);near(c.position.distanceTo(p),0);near(c.heading,heading);assert.ok(!c.moving);assert.notEqual(c.yaw,yaw);
 event(i,'touchcancel',[],[r]);assert.deepEqual(i.report(),{left:null,right:null,move:{x:0,y:0}});
});
test('Crossing screen halves and either touch cancellation order',()=>{
 const c=new RoamController(),i=c.input;i.resize(844,390);let l=finger(1,100,290),r=finger(2,700,180);event(i,'touchstart',[l,r],[r,l]);
 l=finger(1,500,200);r=finger(2,200,190);event(i,'touchmove',[r,l],[r,l]);assert.equal(i.report().left,1);assert.equal(i.report().right,2);
 event(i,'touchcancel',[l],[r]);assert.equal(i.report().left,1);assert.ok(i.move.x>0);event(i,'touchcancel',[],[]);assert.equal(i.report().left,null);
 i.clear();l=finger(3,100,280);r=finger(4,700,180);event(i,'touchstart',[l,r],[l,r]);event(i,'touchcancel',[r],[l]);assert.equal(i.report().right,4);near(i.move.x,0);i.clear();
 event(i,'touchstart',[l],[l]);event(i,'touchcancel',[l],[]);assert.equal(i.report().left,null);assert.equal(i.report().right,null);
});
test('Pitch clamps, full orbit and stationary character heading',()=>{
 const c=new RoamController(),i=c.input;i.resize(844,390);let r=finger(3,650,180);event(i,'touchstart',[r],[r]);
 for(let n=0;n<30;n++){r=finger(3,650+n*90,180+n*90);event(i,'touchmove',[r],[r]);c.step(1/60)}near(c.pitch,ROAM_SETTINGS.maxPitch);near(c.heading,Math.PI);
 r=finger(3,-5000,-5000);event(i,'touchmove',[r],[r]);c.step(.016);near(c.pitch,ROAM_SETTINGS.minPitch);assert.ok(Number.isFinite(c.yaw));
});
test('Head-on stop and no tunnelling through shop on large displacement',()=>{
 const c=new RoamController();c.position.set(-2,.16,10);c.world.move(c.position,-30,0);near(c.position.x,-3,.002);
 c.yaw=Math.PI/2;c.input.move.y=1;for(let n=0;n<120;n++)c.step(1/60);assert.ok(!c.moving);assert.ok(c.blocked);near(c.position.x,-3,.002);
});
test('Diagonal wall sliding and recovery around chamfered corner',()=>{
 const c=new RoamController();c.position.set(-2.9,.16,10);const start=c.position.clone();c.world.move(c.position,-2,-2);assert.ok(c.position.z<start.z-1.8);near(c.position.x,-3,.003);
 for(let n=0;n<150;n++)c.world.move(c.position,-.04,-.05);assert.ok(c.position.x<-5);assert.ok(c.position.z<4);assert.ok(c.position.y>=0);
});
test('South alley → shop corner → No.22, no proxy penetration, kerbs and entrance steps',()=>{
 const c=new RoamController();
 for(const [x,z] of [[-2.9,3.3],[-9.7,3.3],[-9.7,-4.9],[-10.52,-5.18]]){
  for(let n=0;n<2000;n++){const dx=x-c.position.x,dz=z-c.position.z,len=Math.hypot(dx,dz);if(len<.03)break;c.world.move(c.position,dx/len*.04,dz/len*.04);for(const s of c.world.solids)assert.ok(!s.planes.every(p=>p.x*c.position.x+p.z*c.position.z<p.d+.2699),'penetrated '+s.name);}
  near(c.position.x,x,.035);near(c.position.z,z,.035);
 }
 near(c.position.y,.16,.03);c.position.set(-13,.16,-4.6);c.world.move(c.position,0,-1.6);assert.ok(c.position.y>.16);
});
test('Street props stop character; camera retracts and restores without yaw reset',()=>{
 const c=new RoamController();c.position.set(-4,.16,3.94);assert.ok(c.world.move(c.position,-2,0));assert.ok(Math.hypot(c.position.x+5.2,c.position.z-3.94)>.48);assert.ok(c.position.x>-5.2);
 const p={x:-24,y:.16,z:-5.4};let hit=false;for(let n=0;n<75;n++){hit=c.world.move(p,-.04,0)||hit;assert.ok(Math.hypot(p.x+25.6,p.z+5.4)>.57);}assert.ok(hit);
 c.position.set(-2.9,.16,10);c.yaw=-Math.PI/2;c.step(.016);assert.ok(c.report().cameraDistance<1);const yaw=c.yaw;
 c.position.set(0,0,0);for(let n=0;n<120;n++)c.step(1/60);near(c.yaw,yaw);assert.ok(c.report().cameraDistance>3.8);
});
test('Frame-time independence and long-frame clamp',()=>{
 const a=new RoamController(),b=new RoamController();a.position.set(0,0,10);b.position.set(0,0,10);a.input.move.y=b.input.move.y=1;
 for(let n=0;n<60;n++)a.step(1/60);for(let n=0;n<30;n++)b.step(1/30);near(a.position.z,b.position.z);const old=a.position.z;a.step(10);near(old-a.position.z,.3);
});
test('Saint Samuel Cathedral steps, portico flanks, toggleable doors, aisles & sanctuary',()=>{
 const c=new RoamController();
 // 1. Walk unobstructed from Crossroads (0,0,0) -> Plaza -> climb 4 steps onto Portico (0,0.80,-45.5)
 c.position.set(0,0,0);
 for(let n=0;n<1200;n++){const len=Math.abs(-45.5-c.position.z);if(len<.03)break;c.world.move(c.position,0,-.04);}
 near(c.position.z,-45.5,.04);near(c.position.y,.80,.01);
 // 2. Front portico plinth cliff blocks plaza-level walkers outside staircase
 const cliff={x:-7.5,y:.172,z:-43.5};
 let cliffBlocked=false;for(let n=0;n<40;n++)cliffBlocked=c.world.move(cliff,0,-.04)||cliffBlocked;
 assert.ok(cliffBlocked&&cliff.z>-44.1);
 // 3. Closed portal doors block entry into Narthex
 c.world.setCathedralDoorsOpen(false);
 c.position.set(0,.80,-45.5);let doorBlocked=false;for(let n=0;n<80;n++)doorBlocked=c.world.move(c.position,0,-.04)||doorBlocked;
 assert.ok(doorBlocked&&c.position.z>-47.0);
 // 4. Open portal doors allow passage + clear camera through Narthex -> Nave -> Chancel -> Altar
 c.world.setCathedralDoorsOpen(true);
 const frac=c.world.cameraFraction({x:0,y:2.25,z:-47.1},{x:0,y:2.55,z:-42.9});
 assert.ok(frac>.7,`doorway cameraFraction too small: ${frac}`);
 c.position.set(0,.80,-45.5);
 for(let n=0;n<900;n++){if(Math.abs(-73.0-c.position.z)<.04)break;assert.equal(c.world.move(c.position,0,-.04),false);}
 near(c.position.z,-73.0,.05);near(c.position.y,1.12,.01);
 // 5. West & East side aisles navigable around arcade piers without solid penetration
 for(const sx of [-7.0,7.0]){
  const ap={x:0,y:.80,z:-59.0};
  for(const [tx,tz] of [[sx,-59.0],[sx,-63.0]]){
   for(let n=0;n<400;n++){const dx=tx-ap.x,dz=tz-ap.z,len=Math.hypot(dx,dz);if(len<.03)break;c.world.move(ap,dx/len*.04,dz/len*.04);}
   near(ap.x,tx,.05);near(ap.z,tz,.05);
  }
 }
 // 5b. Sanctuary Dais west/east side cliffs block clipping both from side aisles (y=0.80) and from dais top (y=1.12)
 for (const [sign, zProbe] of [[-1, -74.5], [1, -74.5], [-1, -71.3], [1, -71.3]]) {
  const fromAisle = { x: sign * 7.0, y: .80, z: zProbe };
  let aisleBlocked = false;
  for (let n = 0; n < 80; n++) aisleBlocked = c.world.move(fromAisle, -sign * .04, 0) || aisleBlocked;
  assert.ok(aisleBlocked && sign * fromAisle.x >= 5.70 && Math.abs(fromAisle.y - .80) < 1e-4, `Aisle clipped dais flank: ${JSON.stringify(fromAisle)}`);
  const fromDais = { x: sign * 3.8, y: 1.12, z: zProbe };
  let daisBlocked = false;
  for (let n = 0; n < 60; n++) daisBlocked = c.world.move(fromDais, sign * .04, 0) || daisBlocked;
  assert.ok(daisBlocked && sign * fromDais.x <= 4.60 && Math.abs(fromDais.y - 1.12) < 1e-4, `Dais walker dropped off flank: ${JSON.stringify(fromDais)}`);
 }
 // Stepping south off the dais near the east corner transitions cleanly 1.12 -> 0.96 -> 0.80
 const cornerStep = { x: 4.52, y: 1.12, z: -71.1 };
 let sawStep = false;
 for (let n = 0; n < 30; n++) { c.world.move(cornerStep, 0, .04); if (Math.abs(cornerStep.y - .96) < .01) sawStep = true; }
 assert.ok(sawStep && Math.abs(cornerStep.y - .80) < .01, `Dais corner step transition failed: ${JSON.stringify(cornerStep)}`);
 // 6. BFS across walkable interior floor (z in [-78.0, -44.2]) -> zero drop cells below 0.70m
 const vis=new Set(['0,-60']), q=[[0,-60,.80]], drops=[];
 while(q.length){
  const [x,z,y]=q.shift();
  for(const [dx,dz] of [[.2,0],[-.2,0],[0,.2],[0,-.2]]){
   const nx=+(x+dx).toFixed(2), nz=+(z+dz).toFixed(2);
   if(nz>-44.2||nz<-78.0||Math.abs(nx)>11.5)continue;
   const key=`${nx},${nz}`; if(vis.has(key))continue;
   const probe={x,y,z}; c.world.move(probe,dx,dz);
   if(Math.hypot(probe.x-nx,probe.z-nz)>1e-3)continue;
   vis.add(key);
   if(probe.y<.70) drops.push([x,z,y,nx,nz,probe.y]);
   else q.push([nx,nz,probe.y]);
  }
 }
 assert.ok(vis.size>4000,`Unexpectedly small cathedral interior reachable area: ${vis.size}`);
 assert.equal(drops.length,0,`Interior floor drops found: ${JSON.stringify(drops.slice(0,5))}`);
});
test('North lane flanking houses, south lane houses/gaps, main south camera & cathedral exterior buttresses',()=>{
 const c=new RoamController();
 // 1. North lane houses (C north west lane 27 & C north east lane 27):
 //    a) Pushing west/east from north lane (z = -22, -27, -32) stops at |x| <= 2.585
 for (const z of [-22, -27, -32]) {
  for (const dir of [-1, 1]) {
   const p = { x: 0, y: 0, z };
   let hit = false;
   for (let n = 0; n < 120; n++) hit = c.world.move(p, dir * 0.05, 0) || hit;
   assert.ok(hit && Math.abs(p.x) <= 2.586 && Math.abs(p.x) >= 2.55, `North lane wall stop wrong at z=${z}, dir=${dir}: x=${p.x}`);
  }
  //    b) Pushing inward from exterior west/east sides stops at |x| >= 18.495
  for (const side of [-1, 1]) {
   const p = { x: side * 19.5, y: 0.16, z };
   let hit = false;
   for (let n = 0; n < 80; n++) hit = c.world.move(p, -side * 0.05, 0) || hit;
   assert.ok(hit && side * p.x >= 18.494, `North lane exterior wall stop wrong at z=${z}, side=${side}: x=${p.x}`);
  }
 }
 //    c) Plaza side (north face, z = -35.5 pushing south) stops flush at z <= -34.355 and reaches near -34.4 (no 0.60m air wall)
 for (const x of [-10.5, 10.5]) {
  const p = { x, y: 0.172, z: -35.5 };
  let hit = false;
  for (let n = 0; n < 60; n++) hit = c.world.move(p, 0, 0.05) || hit;
  assert.ok(hit && p.z <= -34.354 && p.z >= -34.42, `North lane plaza wall stop wrong at x=${x}: z=${p.z}`);
 }
 //    d) North lane camera retraction at (0, 1.8, -27) looking west/east: camera stays within |x| <= 2.855
 for (const dir of [-1, 1]) {
  const frac = c.world.cameraFraction({ x: 0, y: 1.8, z: -27 }, { x: dir * 4.5, y: 1.8, z: -27 });
  const endX = dir * 4.5 * frac;
  assert.ok(frac < 0.7 && Math.abs(endX) <= 2.855, `North lane camera clipped wall dir=${dir}: frac=${frac}, endX=${endX}`);
 }

 // 2. South lane houses (character & camera) and narrow inter-terrace gaps (z = 34.7, 50.0, 65.7)
 for (const z of [27, 42, 57]) {
  for (const dir of [-1, 1]) {
   const p = { x: 0, y: 0, z };
   let hit = false;
   for (let n = 0; n < 120; n++) hit = c.world.move(p, dir * 0.05, 0) || hit;
   assert.ok(hit && Math.abs(p.x) <= 2.586, `South lane wall stop wrong at z=${z}, dir=${dir}: x=${p.x}`);
   const frac = c.world.cameraFraction({ x: 0, y: 1.8, z }, { x: dir * 4.5, y: 1.8, z });
   assert.ok(frac < 0.7 && Math.abs(dir * 4.5 * frac) <= 2.855, `South lane camera clipped at z=${z}, dir=${dir}: frac=${frac}`);
  }
 }
 for (const zGap of [34.7, 50.0, 65.7]) {
  for (const dir of [-1, 1]) {
   const p = { x: 0, y: 0, z: zGap };
   let hit = false;
   for (let n = 0; n < 120; n++) hit = c.world.move(p, dir * 0.05, 0) || hit;
   assert.ok(hit && Math.abs(p.x) <= 2.84, `Escaped south lane gap at z=${zGap}, dir=${dir}: x=${p.x}`);
  }
 }

 // 3. Main street south-side terraces: street-facing high wall retracts camera at y = 2.2
 for (const x of [-51.0, -35.65, -20.3, 12.0, 27.35, 42.7, 58.05]) {
  const frac = c.world.cameraFraction({ x, y: 2.2, z: 2.0 }, { x, y: 2.2, z: 7.0 });
  const endZ = 2.0 + 5.0 * frac;
  assert.ok(frac < 0.7 && endZ <= 4.865, `Main street south camera clipped wall at x=${x}: frac=${frac}, endZ=${endZ}`);
 }

 // 4. Cathedral exterior buttresses (|x| = 11.78, north z = -79.10) block character & exterior walkaround remains open
 for (const side of [-1, 1]) {
  for (const z of [-55, -65, -75]) {
   const p = { x: side * 13.0, y: 0.16, z };
   let hit = false;
   for (let n = 0; n < 60; n++) hit = c.world.move(p, -side * 0.05, 0) || hit;
   assert.ok(hit && side * p.x >= 12.049, `Cathedral exterior aisle buttress penetrated at side=${side}, z=${z}: x=${p.x}`);
  }
 }
 for (const x of [-5.3, 5.3]) {
  const p = { x, y: 0.16, z: -80.5 };
  let hit = false;
  for (let n = 0; n < 60; n++) hit = c.world.move(p, 0, 0.05) || hit;
  assert.ok(hit && p.z <= -79.369, `Cathedral north exterior buttress penetrated at x=${x}: z=${p.z}`);
 }

 // 5. Key narrative routes (spawn -> C01, spawn -> C10) remain 100% passable
 const walkTo = (start, waypoints) => {
  const p = { x: start[0], y: start[1], z: start[2] };
  for (const [tx, tz] of waypoints) {
   for (let n = 0; n < 2500; n++) {
    const dx = tx - p.x, dz = tz - p.z, len = Math.hypot(dx, dz);
    if (len < 0.04) break;
    c.world.move(p, dx / len * 0.05, dz / len * 0.05);
   }
   near(p.x, tx, 0.06); near(p.z, tz, 0.06);
  }
 };
 walkTo([-2.9, 0.16, 14.0], [[0, 14.0], [0, -22.5], [-1.8, -22.5]]); // spawn -> C01
 walkTo([-2.9, 0.16, 14.0], [[0, 14.0], [0, 53.0]]);                // spawn -> C10
});
// Headless real saint-samuel-cathedral.glb checks (strip binary textures for Node GLTFLoader)
const cathRaw=readFileSync(new URL('../../art-source/Backlund/saint-samuel-cathedral.glb',import.meta.url));
const cathJlen=cathRaw.readUInt32LE(12),cathJson=JSON.parse(cathRaw.subarray(20,20+cathJlen));
cathJson.materials=cathJson.materials.map(m=>({name:m.name,pbrMetallicRoughness:{},emissiveFactor:m.emissiveFactor||[0,0,0]}));
delete cathJson.images;delete cathJson.textures;
let cathChunk=Buffer.from(JSON.stringify(cathJson));cathChunk=Buffer.concat([cathChunk,Buffer.alloc((4-cathChunk.length%4)%4,32)]);
const cathBin=cathRaw.subarray(20+cathJlen),cathBuf=Buffer.alloc(20+cathChunk.length+cathBin.length);
cathRaw.copy(cathBuf,0,0,12);cathBuf.writeUInt32LE(cathBuf.length,8);cathBuf.writeUInt32LE(cathChunk.length,12);cathBuf.writeUInt32LE(0x4e4f534a,16);cathChunk.copy(cathBuf,20);cathBin.copy(cathBuf,20+cathChunk.length);
const cathGltf=await new GLTFLoader().parseAsync(cathBuf.buffer.slice(cathBuf.byteOffset,cathBuf.byteOffset+cathBuf.byteLength),'');
const scene=new RoamScene();scene.addCathedral(cathGltf);
const sc=scene.controller;
scene.tick(1/60);
const dl=cathGltf.scene.getObjectByName('Door_Left'),dr=cathGltf.scene.getObjectByName('Door_Right');
const initC=scene.report().cathedral;
assert.equal(initC.doorState,'closed');
assert.equal(initC.doorOpen,false);
assert.equal(initC.openProgress,0);
assert.equal(initC.doorMode,'locked');
assert.ok(initC.starLights.length===7&&initC.starLights.every(s=>s.normalized===0&&s.emissive===0&&s.shaftOpacity===0),'StarLights should start dark before clue 7');
assert.ok(dl&&dr&&Math.abs(dl.quaternion.y)<0.01&&Math.abs(dr.quaternion.y)<0.01&&Math.abs(dl.rotation.y)<0.01&&Math.abs(dr.rotation.y)<0.01,'Doors did not rest closed');
sc.position.set(0,.80,-46.1);
for(let n=0;n<20;n++)scene.tick(1/60);
assert.equal(scene.report().cathedral.doorState,'closed');
assert.equal(scene.report().cathedral.doorOpen,false);
scene.cathedral.setDoorMode('auto-open');
for(let n=0;n<18;n++)scene.tick(1/60);
const midC=scene.report().cathedral;
assert.equal(midC.doorState,'opening');
assert.ok(midC.openProgress>0.05&&midC.openProgress<0.6,'Doors snapped instead of opening smoothly');
for(let n=0;n<120;n++)scene.tick(1/60);
assert.ok(dl&&dr&&Math.abs(dl.quaternion.y)>0.65&&Math.abs(dr.quaternion.y)>0.65&&Math.abs(dl.rotation.y)>1.2&&Math.abs(dr.rotation.y)>1.2,'Doors did not swing open');
assert.equal(scene.report().cathedral.doorState,'open');
assert.equal(scene.report().cathedral.doorOpen,true);
scene.cathedral.setStarLightIntensity(3,5.0);
const sl1=cathGltf.scene.getObjectByName('StarLight_01'),sl4=cathGltf.scene.getObjectByName('StarLight_04');
assert.ok(sl1&&sl4&&sl4.material.emissiveIntensity===5.0&&sl1.material.emissiveIntensity!==5.0,'StarLight materials are not independent');
assert.equal(Object.keys(scene.cathedral.getAnchors()).length,6);
scene.dispose();
results.push({name:'Headless real saint-samuel-cathedral.glb doors, StarLight_01..07, anchors & dispose',passed:true});
console.log('PASS Headless real saint-samuel-cathedral.glb doors, StarLight_01..07, anchors & dispose');
const data=JSON.parse(readFileSync(new URL('../src/sub-pack-2/roam/assets/backlund-collision.json',import.meta.url)));
const streetBytes=readFileSync(new URL('../../art-source/Backlund/backlund-street.glb',import.meta.url));
assert.equal(createHash('sha256').update(streetBytes).digest('hex'),data.sha256);
assert.equal(createHash('sha256').update(cathRaw).digest('hex'),data.cathedralSha256);
writeFileSync(new URL('../validation/roam-logic.json',import.meta.url),JSON.stringify({testedAt:new Date().toISOString(),sourceHash:data.sha256,cathedralSha256:data.cathedralSha256,solids:data.solids.length,floorTriangles:data.floors.length,results,phoneValidation:'Pending user acceptance; no phone test performed by agent'},null,2)+'\n');
} finally {
  unlinkSync(output);
}
