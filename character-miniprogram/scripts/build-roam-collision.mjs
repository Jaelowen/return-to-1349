// Build lightweight navigation proxies from the documented Blender layout and real GLB floors.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const root = new URL('../../', import.meta.url);
const bytes = readFileSync(new URL('art-source/Backlund/backlund-street.glb', root));
const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
const binStart = 28 + bytes.readUInt32LE(12);
const layout = JSON.parse(readFileSync(new URL('art-source/Backlund/validation/layout.json', root)));
const solids = [];
const polygon = (name, points, top) => solids.push({ name, points, top });
const rect = (name, x0, z0, x1, z1, top) => polygon(name, [[x0,z0],[x1,z0],[x1,z1],[x0,z1]], top);
// Shop's five-sided footprint, including projecting ground-floor glazing.
polygon('Corner tea shop', [[-12.7,13.8],[-3.27,13.8],[-3.27,6.25],[-4.75,4.62],[-12.7,4.62]], 10.7);
rect('Foundation west wing',-19.18,-14.15,-15,-5.65,13.3);
rect('Foundation east wing / No.22',-11,-14.15,-6.82,-5.65,13.3);
rect('Foundation recessed door',-15,-14.15,-11,-6.39,13.3);
for (const t of layout.terraces) {
  // Actual terrace source bounds: body front 5.375, garden front 7.085 m in glTF Z.
  const transform = ([x,z]) => {
    const y=-z, c=Math.cos(t.rotation_z), s=Math.sin(t.rotation_z);
    return [+(t.origin[0]+x*c-y*s).toFixed(5), +(-t.origin[1]-x*s-y*c).toFixed(5)];
  };
  polygon(t.name+' body', [[-7.685,-7.085],[7.685,-7.085],[7.685,5.375],[-7.685,5.375]].map(transform),11.9);
  polygon(t.name+' garden railings', [[-7.485,5.375],[7.515,5.375],[7.515,7.085],[-7.485,7.085]].map(transform),1.30);
}
const circle=(name,x,z,r,top)=>polygon(name,Array.from({length:12},(_,i)=>[x+r*Math.cos(i*Math.PI/6),z+r*Math.sin(i*Math.PI/6)]),top);
for (const [i,[x,y]] of layout.lamp_positions_blender.entries()) circle('Gas lamp '+(i+1),x,-y,.22,4.2);
for(const [x,y] of [[-11.9,-6],[-12,-6.6],[-25.6,5.4]]) circle('Delivery barrel',x,-y,.32,1.05);
rect('South end',-4,66.7,4,69,12);rect('North end',-4,-69,4,-66.7,12);
rect('East end',65.5,-9,69,9,12);rect('West end',-69,-9,-65.5,9,12);
function accessor(i) {
  const a=gltf.accessors[i], v=gltf.bufferViews[a.bufferView];
  const n=a.type==='VEC3'?3:1, size={5126:4,5125:4,5123:2,5121:1}[a.componentType];
  const getter={5126:'readFloatLE',5125:'readUInt32LE',5123:'readUInt16LE',5121:'readUInt8'}[a.componentType];
  return k=>Array.from({length:n},(_,c)=>bytes[getter](binStart+(v.byteOffset||0)+(a.byteOffset||0)+k*(v.byteStride||size*n)+c*size));
}
const floors=[];
for(const node of gltf.nodes.filter(n=>/^(01_Roads|02_Foundation_22)$/.test(n.name))) {
  if(node.matrix||node.translation||node.rotation||node.scale) throw new Error('Update extractor for transformed street nodes');
  for(const p of gltf.meshes[node.mesh].primitives) {
    const pos=accessor(p.attributes.POSITION), ind=p.indices===undefined?i=>[i]:accessor(p.indices);
    const count=gltf.accessors[p.indices??p.attributes.POSITION].count;
    for(let i=0;i<count;i+=3) {
      const [a,b,c]=[0,1,2].map(j=>pos(ind(i+j)[0]));
      if(Math.max(a[1],b[1],c[1])>.75||Math.min(a[1],b[1],c[1])<-.02)continue;
      if(Math.max(a[1],b[1],c[1])-Math.min(a[1],b[1],c[1])>1e-4)continue;
      const ny=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
      if(ny<1e-7)continue;
      floors.push([...a,...b,...c].map(x=>+x.toFixed(5)));
    }
  }
}
const result={source:'art-source/Backlund/backlund-street.glb',sha256:createHash('sha256').update(bytes).digest('hex'),solids,floors};
writeFileSync(new URL('character-miniprogram/src/sub-pack-2/roam/assets/backlund-collision.json',root),JSON.stringify(result));
console.log({solids:solids.length,floorTriangles:floors.length});
