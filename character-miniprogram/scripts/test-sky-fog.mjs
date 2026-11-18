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
  const fog=new GroundFog(),root=new THREE.Group(),texture=new THREE.Texture(),m=new THREE.MeshStandardMaterial({map:texture,transparent:true,opacity:.7});
  let originalCalled=0;const original=function(shader){assert.equal(this,m);originalCalled++;shader.uniforms.original={value:1349};};
  m.onBeforeCompile=original;m.customProgramCacheKey=()=> 'existing-hook';
  const a=new THREE.Mesh(new THREE.PlaneGeometry(),m),b=new THREE.Mesh(new THREE.BoxGeometry(),m),c=new THREE.Mesh(new THREE.PlaneGeometry(),new THREE.MeshBasicMaterial());
  root.add(a,b,c);fog.patch(root);fog.patch(root);
  const shader={uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader};m.onBeforeCompile(shader,{});
  const basic={uniforms:{},vertexShader:THREE.ShaderLib.basic.vertexShader,fragmentShader:THREE.ShaderLib.basic.fragmentShader};c.material.onBeforeCompile(basic,{});
  check('Shared materials patch once and chain original hooks/cache key',fog.report().materials===2&&originalCalled===1&&shader.uniforms.original.value===1349&&m.customProgramCacheKey().startsWith('existing-hook|'));
  check('Textures, alpha, transparency and original lighting/shadow chunks survive',m.map===texture&&m.transparent&&m.opacity===.7&&shader.fragmentShader.includes('#include <lights_fragment_begin>')&&shader.fragmentShader.includes('#include <shadowmap_pars_fragment>'));
  check('Neighbour materials share the same time/wind/colour/coverage uniform objects',Object.keys(fog.uniforms).every(key=>shader.uniforms[key]===basic.uniforms[key]));
  check('World position uses deformed vertices with instancing/batching support',shader.vertexShader.includes('vec4 sfWorld=vec4(transformed,1.)')&&shader.vertexShader.includes('instanceMatrix*sfWorld')&&shader.vertexShader.includes('batchingMatrix*sfWorld'));
  check('Fog blends before tone mapping and sRGB conversion on r172',shader.fragmentShader.indexOf('gl_FragColor.rgb=mix')<shader.fragmentShader.indexOf('#include <tonemapping_fragment>')&&shader.fragmentShader.indexOf('gl_FragColor.rgb=mix')<shader.fragmentShader.indexOf('#include <colorspace_fragment>'));
  fog.update(1);const time=shader.uniforms.sfTime.value;fog.update(.5);
  check('Previously compiled uniforms advance without shader recompilation',shader.uniforms.sfTime.value===time+.5&&fog.report().compiled===2);
  const oldDensity=S.fog.density;S.fog.density=.12;fog.update(0);check('Central tuning updates existing programs',shader.uniforms.sfDensity.value===.12);S.fog.density=oldDensity;
  fog.dispose();check('Disposal restores original material callbacks',m.onBeforeCompile===original&&m.customProgramCacheKey()==='existing-hook');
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
  check('City fog fits translated model world bounds',Math.abs(cityFog.report().coverage.center[0]-31)<.001&&Math.abs(cityFog.report().coverage.center[1]+23)<.001);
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
