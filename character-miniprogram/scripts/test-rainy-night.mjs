import {mockAudio} from './mock-audio.mjs';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {build} from 'esbuild';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {AnimationMixer,Box3,Vector3} from 'three';
const output=new URL('../.night-test.mjs',import.meta.url);
await build({stdin:{contents:`export {RoamScene} from './src/sub-pack-2/roam/helpers/roam-scene';export {RoamAudio} from './src/sub-pack-2/roam/helpers/roam-audio';`,resolveDir:new URL('..',import.meta.url).pathname},bundle:true,platform:'node',format:'esm',external:['three','three/*'],outfile:output.pathname});
const {RoamScene,RoamAudio}=await import(output.href+'?'+Date.now());
const checks=[];const check=(name,ok)=>{assert.ok(ok,name);checks.push(name);console.log('PASS',name)};
// Retain the actual skeleton/geometry/keyframes/alpha modes; only omit image textures for headless loading.
const source=readFileSync(new URL('../../art-source/audery-remake/audrey-remake.glb',import.meta.url));
const jsonLength=source.readUInt32LE(12),gltf=JSON.parse(source.subarray(20,20+jsonLength));
gltf.materials=gltf.materials.map(m=>({
 name:m.name,
 alphaMode:m.alphaMode,
 alphaCutoff:m.alphaCutoff,
 doubleSided:m.doubleSided,
 pbrMetallicRoughness:m.pbrMetallicRoughness?.baseColorFactor?{baseColorFactor:m.pbrMetallicRoughness.baseColorFactor}:{}
}));
delete gltf.images;delete gltf.textures;
let json=Buffer.from(JSON.stringify(gltf));json=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]);
const bin=source.subarray(20+jsonLength),bytes=Buffer.alloc(20+json.length+bin.length);
source.copy(bytes,0,0,12);bytes.writeUInt32LE(bytes.length,8);bytes.writeUInt32LE(json.length,12);bytes.writeUInt32LE(0x4e4f534a,16);json.copy(bytes,20);bin.copy(bytes,20+json.length);
const character=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
const mixer=new AnimationMixer(character.scene),shoe=character.scene.getObjectByName('base003_2'),p=shoe.geometry.attributes.position;
const ids=[];for(let i=0;i<p.count;i++)if(p.getY(i)<.22)ids.push(i);
const soles={};const v=new Vector3();
for(const clip of character.animations.filter(c=>c.name.startsWith('Walk_'))){
 mixer.stopAllAction();const a=mixer.clipAction(clip).play();soles[clip.name]=[];
 for(const frame of [19,20,21,43,44,45]){a.time=frame/24;mixer.update(0);character.scene.updateMatrixWorld(true);shoe.skeleton.update();let l=100,r=100;
  for(const i of ids){shoe.getVertexPosition(i,v);if(p.getX(i)>0)l=Math.min(l,v.y);else r=Math.min(r,v.y)}soles[clip.name].push({frame,left:l,right:r});}
}
check('All three real Walk clips share shoe contact frames 20/44 followed by a planted sole',Object.values(soles).every(s=>s[1].left<.002&&s[0].left>.007&&s[2].left<.001&&s[4].right<.002&&s[3].right>.007&&s[5].right<.001));
mixer.stopAllAction();mixer.uncacheRoot(character.scene);
const scene=new RoamScene();scene.addCharacter(character);const c=scene.controller;
const charStats=scene.report().characterStats;
const allSkinnedUnculled=[];
const matsByName=new Map();
const meshOrderByMat=new Map();
character.scene.traverse(o=>{
 if(o.isSkinnedMesh)allSkinnedUnculled.push(o.frustumCulled===false);
 if(o.isMesh){for(const m of Array.isArray(o.material)?o.material:[o.material]){matsByName.set(m.name,m);meshOrderByMat.set(m.name,o.renderOrder);}}
});
character.scene.updateMatrixWorld(true);
character.scene.traverse(o=>{if(o.isSkinnedMesh)o.skeleton.update();});
const groundedBox=new Box3().setFromObject(character.scene,true);
check('Remake character loads all 33 primitive meshes (29 SkinnedMeshes, 26 materials, 200 bones), UmbrellaSocket_R, frustumCulled=false & grounded soles',
 charStats.meshes===33&&charStats.skinnedMeshes===29&&charStats.materials===26&&charStats.bones===200&&
 allSkinnedUnculled.length===29&&allSkinnedUnculled.every(Boolean)&&
 character.scene.getObjectByName('Umbrella_Open')?.parent?.name==='UmbrellaSocket_R'&&
 Math.abs(groundedBox.min.y)<0.002);
const hairCards=matsByName.get('Audrey_Golden_Hair_Cards');
const eyeWet=matsByName.get('Audrey_Eye_Wet');
const lashes=matsByName.get('Audrey_Eyelashes');
const brows=matsByName.get('Audrey_Eyebrows');
const faceSkin=matsByName.get('Audrey_Face_Skin');
check('Remake hair cards use MASK (alphaTest=0.25, opaque depthWrite) and brows/lashes/eye-wet keep single-pass BLEND renderOrder>=1',
 hairCards?.transparent===false&&hairCards?.alphaTest===0.25&&hairCards?.depthWrite===true&&
 eyeWet?.transparent===true&&eyeWet?.depthWrite===false&&eyeWet?.forceSinglePass===true&&Math.abs(eyeWet.opacity-0.14)<0.01&&meshOrderByMat.get('Audrey_Eye_Wet')>=1&&
 lashes?.transparent===true&&lashes?.depthWrite===false&&lashes?.forceSinglePass===true&&meshOrderByMat.get('Audrey_Eyelashes')>=1&&
 brows?.transparent===true&&brows?.depthWrite===false&&brows?.forceSinglePass===true&&meshOrderByMat.get('Audrey_Eyebrows')>=1);
const events=[];scene.onFootstep=foot=>events.push({foot,speed:c.actualSpeed,phase:scene.cycle.gaitTime%2});
c.input.move.y=1;for(let n=0;n<360;n++)scene.tick(1/60);
check('Actual displacement and 2.4x mixer gait generate alternating contacts at landing phases',events.length===14&&events.every((e,i)=>e.foot===(i%2?'right':'left')&&Math.abs(e.phase-(i%2?44/24:20/24))<.018&&e.speed>2.9));
c.input.clear();let count=events.length;for(let n=0;n<120;n++)scene.tick(1/60);
check('Release stops both animation contacts and movement',events.length===count&&!c.moving&&scene.cycle.report().active==='Idle');
c.position.set(-2.9,.16,10);c.yaw=Math.PI/2;c.input.move.y=1;for(let n=0;n<180;n++)scene.tick(1/60);count=events.length;
for(let n=0;n<180;n++)scene.tick(1/60);check('Fully blocked wall produces no in-place footstep',c.blocked&&!c.moving&&events.length===count);
c.yaw=0;c.input.move.x=-Math.SQRT1_2;c.input.move.y=Math.SQRT1_2;for(let n=0;n<60;n++)scene.tick(1/60);
check('Sliding along wall advances actual gait and steps',c.moving&&events.length>count);
c.input.clear();scene.tick(.016);const positions=scene.night.drops,copy=positions.slice();c.yaw+=1.3;scene.tick(0);
check('Camera orbit leaves world rain positions unchanged',positions===scene.night.drops&&positions.every((v,i)=>v===copy[i]));
for(let n=0;n<300;n++)scene.tick(1/60);
check('Rain recycles the same buffer; all values remain finite',positions===scene.night.drops&&positions.every(Number.isFinite)&&scene.report().atmosphere.recycled>1350);
const {native:contexts,web}=mockAudio();
const audio=new RoamAudio();audio.resume();audio.resume();for(let i=0;i<6;i++)audio.step(i%2?'right':'left');
check('Repeated resume creates only one pair of rain loops; samples rotate 1–4',contexts.length===4&&audio.report().loopStarts===1&&audio.report().history.map(x=>x.sample).join(',')==='1,2,3,4,1,2');
audio.pause();audio.step();check('Background pauses rain and all footsteps',web[0].state==='suspended'&&contexts.every(a=>a.paused)&&audio.report().stepPlays===6);
audio.resume();audio.resume();check('Foreground reuses original contexts',contexts.length===4&&audio.report().loopStarts===2);
audio.dispose();audio.resume();audio.step();check('Unload destroys all contexts and cannot restart them',web[0].state==='closed'&&contexts.every(a=>a.destroyed)&&audio.report().contexts===0);
check('Volume pass does not add global distance fog or planar fog geometry',scene.scene.fog===null&&!scene.scene.getObjectByName('Street anchored drifting haze'));
// Verify near-camera fade keeps full opacity at close inspection (>=0.78m), fades only when <0.72m, and restores cleanly.
c.cameraDistance=0.85;scene.tick(0);
const closeInspectionOk=scene.report().characterStats.fade===1&&faceSkin.transparent===false&&faceSkin.depthWrite===true&&hairCards.transparent===false&&hairCards.depthWrite===true;
c.cameraDistance=0.45;scene.tick(0);
const veryCloseFade=scene.report().characterStats.fade;
const veryCloseOk=veryCloseFade<0.6&&veryCloseFade>=0.12&&faceSkin.transparent===true&&faceSkin.depthWrite===false&&eyeWet.opacity<0.1;
c.cameraDistance=0.82;scene.tick(0);
const restoredOk=scene.report().characterStats.fade===1&&faceSkin.transparent===false&&faceSkin.depthWrite===true&&hairCards.transparent===false&&hairCards.depthWrite===true&&hairCards.alphaTest===0.25&&Math.abs(eyeWet.opacity-0.14)<0.01;
check('Near-camera fade preserves close face inspection, fades smoothly inside 0.72m, and restores all material flags cleanly',closeInspectionOk&&veryCloseOk&&restoredOk);
scene.dispose();
check('Dispose clears character stats and releases scene cleanly',scene.report().characterLoaded===false&&scene.report().characterStats.meshes===0&&scene.report().characterStats.materials===0&&scene.report().bones===0);
const report={testedAt:new Date().toISOString(),kind:'Headless actual GLB keyframes/skinning and production scene, plus mocked wx lifecycle; native audio separately verified in simulator',checks,soles,events};
writeFileSync(new URL('../validation/rainy-night-logic.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
const {unlinkSync}=await import('node:fs');unlinkSync(output);
