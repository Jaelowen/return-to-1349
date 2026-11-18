import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const bundled=await build({entryPoints:[new URL('../src/sub-pack-2/roam/helpers/roam-controller.ts',import.meta.url).pathname],bundle:true,platform:'node',format:'esm',write:false});
const {RoamController,ROAM_SETTINGS}=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));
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
 for(let n=0;n<60;n++)a.step(1/60);for(let n=0;n<30;n++)b.step(1/30);near(a.position.z,b.position.z);const old=a.position.z;a.step(10);near(old-a.position.z,.125);
});
const data=JSON.parse(readFileSync(new URL('../src/sub-pack-2/roam/assets/backlund-collision.json',import.meta.url)));
const streetBytes=readFileSync(new URL('../../art-source/Backlund/backlund-street.glb',import.meta.url));
assert.equal(createHash('sha256').update(streetBytes).digest('hex'),data.sha256);
writeFileSync(new URL('../validation/roam-logic.json',import.meta.url),JSON.stringify({testedAt:new Date().toISOString(),sourceHash:data.sha256,solids:data.solids.length,floorTriangles:data.floors.length,results,phoneValidation:'Pending user acceptance; no phone test performed by agent'},null,2)+'\n');
