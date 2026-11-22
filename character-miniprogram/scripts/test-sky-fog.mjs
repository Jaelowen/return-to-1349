import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import {build} from 'esbuild';
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
const output=new URL('../.sky-fog-test.mjs',import.meta.url);
await build({stdin:{contents:"export {GroundFog} from './src/sub-pack-2/roam/helpers/ground-fog';export {OvercastSky} from './src/sub-pack-2/roam/helpers/overcast-sky';export {STREET_ATMOSPHERE} from './src/sub-pack-2/roam/helpers/street-atmosphere-settings';",resolveDir:new URL('..',import.meta.url).pathname},bundle:true,platform:'node',format:'esm',external:['three'],outfile:output.pathname});
const {GroundFog,OvercastSky,STREET_ATMOSPHERE:S}=await import(output.href),checks=[];
function check(name,condition){assert.ok(condition,name);checks.push(name);console.log('PASS',name);}
try{
  const fog = new GroundFog(), scenePass = new THREE.Scene();
  const view = new THREE.PerspectiveCamera(55, 2, .06, 200);
  let width = 800, height = 400, bound = null;
  const draws = [], probed = [];
  const renderer = {
    getDrawingBufferSize: size => size.set(width,height),
    getRenderTarget: () => bound,
    setRenderTarget: target => { bound = target; },
    extensions: {has: () => true},
    getContext: () => ({FRAMEBUFFER:1, FRAMEBUFFER_COMPLETE:2, checkFramebufferStatus(){
      probed.push(bound.texture.type);
      return bound.texture.type === THREE.HalfFloatType ? 3 : 2;
    }}),
    render(scene) { draws.push({scene,target:bound}); },
  };
  fog.render(renderer,scenePass,view);
  check('Incomplete half-float framebuffer retries RGBA8 with a sampleable scene depth attachment',
    probed.includes(THREE.HalfFloatType) && fog.report().format === 'RGBA8' && draws[0].target.depthTexture.isDepthTexture);
  check('Scene → half-resolution volume → original framebuffer',
    draws[0].scene === scenePass && draws[1].target.width === 400 && draws[2].target === null);
  const noise = fog.uniforms.noiseField.value;
  check('64³ tileable R8 noise matches the upstream voxel data byte for byte',
    noise.image.depth === 64 && noise.wrapR === THREE.RepeatWrapping &&
    createHash('sha256').update(noise.image.data).digest('hex') === '29272c23d5fef8d591b094e59f4530d58714dbb809a71e21b399ef1d3ab98bd6');
  let releases = 0;
  for(const target of [draws[0].target, draws[1].target]) target.addEventListener('dispose',()=>releases++);
  width=601; height=313;
  fog.update(5); fog.render(renderer,scenePass,view);
  check('Physical resize releases both targets and preserves noise and simulation time',
    releases===2 && fog.report().resolution.join(',')==='300,156' && fog.uniforms.noiseField.value===noise && fog.report().time===5);
  for(const resource of [noise, fog.volume, fog.composite, fog.triangle.geometry, draws[3].target, draws[4].target]){
    resource.addEventListener('dispose',()=>releases++);
  }
  fog.dispose();
  check('Unload disposes volume texture, both programs, triangle and active targets', releases===8 && !fog.report().format);
  // Parse the real city geometry, omitting only image materials for Node loading.
  const source=readFileSync(new URL('../../art-source/Backlund/backlund-street.glb',import.meta.url));
  const length=source.readUInt32LE(12),json=JSON.parse(source.subarray(20,20+length));
  json.materials=json.materials.map(m=>({name:m.name,pbrMetallicRoughness:{}}));delete json.images;delete json.textures;
  let chunk=Buffer.from(JSON.stringify(json));chunk=Buffer.concat([chunk,Buffer.alloc((4-chunk.length%4)%4,32)]);
  const bin=source.subarray(20+length),buffer=Buffer.alloc(20+chunk.length+bin.length);
  source.copy(buffer,0,0,12);buffer.writeUInt32LE(buffer.length,8);buffer.writeUInt32LE(chunk.length,12);buffer.writeUInt32LE(0x4e4f534a,16);chunk.copy(buffer,20);bin.copy(buffer,20+chunk.length);
  const city=await new GLTFLoader().parseAsync(buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength),'');
  const cityFog=new GroundFog();cityFog.fitCity(city.scene);
  const coverage=cityFog.report().coverage,bounds=new THREE.Box3().setFromObject(city.scene),corners=[];
  for(const x of [bounds.min.x,bounds.max.x])for(const z of [bounds.min.z,bounds.max.z]){
    const clearance=Math.min(coverage.halfSize[0]-Math.abs(x-coverage.center[0]),coverage.halfSize[1]-Math.abs(z-coverage.center[1]));
    corners.push({x,z,clearance});
  }
  check('All four corners of the actual 140m city lie inside full-strength fog, outside the fade band',bounds.max.x-bounds.min.x>=140&&bounds.max.z-bounds.min.z>=140&&corners.every(c=>c.clearance>=coverage.edgeFade+S.fog.coveragePadding-.001));
  // Preserve the full footprint when the city root moves: no origin/cross-street assumption.
  city.scene.position.set(31,0,-23);cityFog.fitCity(city.scene);
  const shiftedCenter=new THREE.Box3().setFromObject(city.scene).getCenter(new THREE.Vector3());
  check('City fog fits translated model world bounds',Math.abs(cityFog.report().coverage.center[0]-shiftedCenter.x)<.001&&Math.abs(cityFog.report().coverage.center[1]-shiftedCenter.z)<.001&&Math.abs(shiftedCenter.x-(coverage.center[0]+31))<.001&&Math.abs(shiftedCenter.z-(coverage.center[1]-23))<.001);
  cityFog.dispose();
  const scene=new THREE.Scene(),sky=new OvercastSky(scene),camera=new THREE.PerspectiveCamera(55,2,.06,200),point=new THREE.Vector3(.2,.8,-.5);
  function projected(x,y,z){camera.position.set(x,y,z);camera.rotation.set(-.8,.4,0);camera.updateMatrixWorld(true);return point.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(camera.matrixWorldInverse));}
  check('Sky direction is unchanged by translating along the street',projected(0,2,10).distanceTo(projected(-10,2,-5))<1e-9&&sky.material.vertexShader.includes('mat3(viewMatrix)'));
  check('Sky is one background draw without depth/fog interactions',!sky.material.depthWrite&&!sky.material.depthTest&&!sky.material.fog&&sky.mesh.renderOrder<0);
  const metadata=JSON.parse(readFileSync(new URL('../../art-source/Backlund/sky/processing.json',import.meta.url)));
  check('Panorama is 2:1 with convergent poles and matching wrap edges',metadata.runtimeSize[0]===metadata.runtimeSize[1]*2&&metadata.wrapMeanAbsoluteRGBError<1&&Math.max(...metadata.zenithRGBRange)<=2);
  sky.dispose();sky.mesh.geometry.dispose();sky.material.dispose();
  writeFileSync(new URL('../validation/sky-fog-logic.json',import.meta.url),JSON.stringify({testedAt:new Date().toISOString(),three:THREE.REVISION,checks,metadata,corners,note:'Structural shader/lifecycle and real GLB footprint checks; GPU compilation and visual evidence are in native validation reports.'},null,2)+'\n');
}finally{unlinkSync(output);}
