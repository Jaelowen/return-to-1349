// Select real, road-facing residential glass surfaces from the delivered merged GLB.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {Raycaster,Vector3} from 'three';
const source=readFileSync(new URL('../../art-source/Backlund/backlund-street.glb',import.meta.url));
const length=source.readUInt32LE(12),json=JSON.parse(source.subarray(20,20+length));
json.materials=json.materials.map(m=>({name:m.name,doubleSided:true,pbrMetallicRoughness:{}}));delete json.images;delete json.textures;
let text=Buffer.from(JSON.stringify(json));text=Buffer.concat([text,Buffer.alloc((4-text.length%4)%4,32)]);
const binary=source.subarray(20+length),bytes=Buffer.alloc(20+text.length+binary.length);
source.copy(bytes,0,0,12);bytes.writeUInt32LE(bytes.length,8);bytes.writeUInt32LE(text.length,12);bytes.writeUInt32LE(0x4e4f534a,16);text.copy(bytes,20);binary.copy(bytes,20+text.length);
const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
gltf.scene.updateMatrixWorld(true);
const components=[];
gltf.scene.getObjectByName('04_Terrace_Houses').traverse(mesh=>{
 if(!mesh.isMesh||mesh.material.name!=='Opaque unlit glazing')return;
 const p=mesh.geometry.attributes.position,index=mesh.geometry.index,parent=Array.from({length:p.count},(_,i)=>i),same=new Map();
 const find=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}return i};
 const join=(a,b)=>{parent[find(a)]=find(b)};
 const v=new Vector3(),vertices=[];
 for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld);vertices.push(v.toArray());const key=v.toArray().map(x=>Math.round(x*1e5)).join(',');if(same.has(key))join(i,same.get(key));else same.set(key,i);}
 for(let i=0;i<index.count;i+=3){join(index.getX(i),index.getX(i+1));join(index.getX(i),index.getX(i+2));}
 const bounds=new Map();vertices.forEach((v,i)=>{const id=find(i);if(!bounds.has(id))bounds.set(id,{min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]});const b=bounds.get(id);v.forEach((x,k)=>{b.min[k]=Math.min(b.min[k],x);b.max[k]=Math.max(b.max[k],x)})});
 for(const b of bounds.values())components.push({center:b.min.map((v,i)=>(v+b.max[i])/2),size:b.min.map((v,i)=>b.max[i]-v)});
});
const ray=new Raycaster(),origin=new Vector3(),target=new Vector3(),direction=new Vector3();
const windows=[];const zones=['south','north','east','west'];
for(const zone of zones){
 const vertical=zone==='south'||zone==='north',axis=vertical?0:2,along=vertical?2:0,sign=zone==='south'||zone==='east'?1:-1;
 const candidates=[];
 for(const c of components){
  if(c.center[1]<1.5||c.center[1]>6.5||c.size[1]<.7||c.size[1]>2.1||c.size[axis]>.07||c.size[along]<.45||c.size[along]>1.7)continue;
  if(Math.abs(c.center[axis])>10||Math.abs(c.center[axis])<2.5||c.center[along]*sign<8)continue;
  const normal=[0,0,0];normal[axis]=-Math.sign(c.center[axis]);
  const position=c.center.slice();position[axis]+=normal[axis]*(c.size[axis]/2+.008);
  target.fromArray(position);origin.copy(target);origin.setComponent(axis,0);origin.y+=.17;target.y+=.17;
  direction.copy(target).sub(origin);ray.set(origin,direction.normalize());ray.far=origin.distanceTo(target)+.1;
  const hit=ray.intersectObject(gltf.scene,true)[0];
  if(!hit||hit.object.material.name!=='Opaque unlit glazing'||Math.abs(hit.distance-origin.distanceTo(target))>.12)continue;
  candidates.push({position:position.map(x=>+x.toFixed(4)),normal,width:+(c.size[along]-.025).toFixed(4),height:+(c.size[1]-.025).toFixed(4),zone,side:Math.sign(c.center[axis])});
 }
 for(const side of [-1,1])for(const depth of [14,30,46,61]){
  const sorted=candidates.filter(w=>w.position[1]<5&&w.side===side&&!windows.includes(w)).sort((a,b)=>Math.abs(a.position[along]*sign-depth)-Math.abs(b.position[along]*sign-depth));
  if(sorted[0]&&Math.abs(sorted[0].position[along]*sign-depth)<12)windows.push(sorted[0]);
 }
  // Keep all previous choices, then balance both sides within available facade candidates.
 const availableSideTotals=[-1,1].map(s=>candidates.filter(w=>w.side===s).length);
 const quota=Math.min(Math.max(4,...[-1,1].map(s=>windows.filter(w=>w.zone===zone&&w.side===s).length)),...availableSideTotals);
 for(const side of [-1,1]){
  while(windows.filter(w=>w.zone===zone&&w.side===side).length>quota){
   let idx=-1;
   for(let i=windows.length-1;i>=0;i--)if(windows[i].zone===zone&&windows[i].side===side){idx=i;break;}
   if(idx===-1)break;
   windows.splice(idx,1);
  }
  const extra=candidates.filter(w=>w.side===side&&!windows.includes(w)).sort((a,b)=>a.position[1]-b.position[1]);
  while(windows.filter(w=>w.zone===zone&&w.side===side).length<quota&&extra.length)windows.push(extra.shift());
 }
}
const output={sourceSha256:createHash('sha256').update(source).digest('hex'),method:'Connected dark-glass surfaces, road-facing axis and clear line-of-sight raycast against the real street; selected at street intervals where the facade has clear line of sight',windows:windows.map((w,i)=>({...w,id:`resident-${w.zone}-${i+1}`}))};
for(const zone of zones)if(windows.filter(w=>w.zone===zone).length<3)throw Error('Insufficient visible windows: '+zone);
writeFileSync(new URL('../src/sub-pack-2/roam/assets/residential-windows.json',import.meta.url),JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify({selected:windows.length,zones:Object.fromEntries(zones.map(z=>[z,windows.filter(w=>w.zone===z).length]))}));
