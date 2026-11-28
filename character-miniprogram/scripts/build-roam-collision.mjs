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
  // All 22 terrace house modules in backlund-street.glb were exported unrotated (rotation_z = 0°),
  // centered on origin = [ox, oy, 0.16] with glTF Z = -oy.
  const ox = t.origin[0];
  const gz = -t.origin[1];
  const r5 = v => +v.toFixed(5);
  rect(t.name + ' body', r5(ox - 7.685), r5(gz - 7.085), r5(ox + 7.685), r5(gz + 5.375), 11.9);
  rect(t.name + ' bay porch', r5(ox - 7.58), r5(gz + 5.375), r5(ox + 7.58), r5(gz + 6.02), 3.65);
  rect(t.name + ' garden railings', r5(ox - 7.55), r5(gz + 6.02), r5(ox + 7.58), r5(gz + 7.085), 1.30);
}
// Seal narrow unwalkable gaps between north/south lane terraces exposed after correcting Z-axis alignment.
rect('North lane east gap', 4.32, -19.92, 18.23, -19.03, 3.65);
rect('South lane east gap', 4.32, 19.03, 18.23, 19.92, 3.65);
for (const [side, x0, x1] of [['west', -18.22, -3.10], ['east', 3.10, 18.22]]) {
  rect(`South lane ${side} gap 1`, x0, 34.08, x1, 35.27, 3.65);
  rect(`South lane ${side} gap 2`, x0, 49.43, x1, 50.62, 3.65);
  rect(`South lane ${side} end gap`, x0, 64.78, x1, 66.72, 3.65);
}
const circle=(name,x,z,r,top)=>polygon(name,Array.from({length:12},(_,i)=>[x+r*Math.cos(i*Math.PI/6),z+r*Math.sin(i*Math.PI/6)]),top);
for (const [i,[x,y]] of layout.lamp_positions_blender.entries()) circle('Gas lamp '+(i+1),x,-y,.22,4.2);
for(const [x,y] of [[-11.9,-6],[-12,-6.6],[-25.6,5.4]]) circle('Delivery barrel',x,-y,.32,1.05);
rect('South end',-4,66.7,4,69,12);
rect('East end',65.5,-9,69,9,12);rect('West end',-69,-9,-65.5,9,12);
// Add modular Saint Samuel Cathedral solids (with toggleable portal doors) and front portico cliff blockers
const cathedralCol = JSON.parse(readFileSync(new URL('art-source/Backlund/validation/cathedral-collision.json', root)));
const cathedralBytes = readFileSync(new URL('art-source/Backlund/saint-samuel-cathedral.glb', root));
for (const s of cathedralCol.solids) {
  if (s.name === 'Aisle_Outer_Wall_West') {
    // Expand exterior face to cover Aisle_West_Bay_1..5 buttresses (-11.75 m) while keeping interior wall (-9.52) unchanged.
    solids.push({
      ...s,
      points: s.points.map(([x, z]) => [Math.abs(x + 11.4) < 1e-4 ? -11.78 : x, z]),
    });
  } else if (s.name === 'Aisle_Outer_Wall_East') {
    // Expand exterior face to cover Aisle_East_Bay_1..5 buttresses (+11.75 m) while keeping interior wall (+9.52) unchanged.
    solids.push({
      ...s,
      points: s.points.map(([x, z]) => [Math.abs(x - 11.4) < 1e-4 ? 11.78 : x, z]),
    });
  } else {
    solids.push(s);
  }
}
rect('North_Exterior_Buttress_W', -5.80, -79.10, -4.80, -78.00, 12.60);
rect('North_Exterior_Buttress_E', 4.80, -79.10, 5.80, -78.00, 12.60);
rect('Portico_Plinth_West', -10.6, -44.15, -4.8, -43.95, 1.50);
rect('Portico_Plinth_East', 4.8, -44.15, 10.6, -43.95, 1.50);
rect('Portico_Flank_West', -10.65, -44.90, -10.35, -43.95, 1.50);
rect('Portico_Flank_East', 10.35, -44.90, 10.65, -43.95, 1.50);
// Block the 0.32 m raised Sanctuary_Dais vertical side cliffs (visual X in [-5.20, 5.20], Z in [-77.30, -70.90])
// and Chancel_Step_01 side edges so walkers neither penetrate into the dais from side aisles (y=0.80) nor drop off the dais rim (y=1.12).
rect('Sanctuary_Dais_Flank_West', -5.45, -77.30, -4.85, -70.45, 1.60);
rect('Sanctuary_Dais_Flank_East', 4.85, -77.30, 5.45, -70.45, 1.60);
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
for (let i = 0; i < cathedralCol.floors.length; i += 9) {
  floors.push(cathedralCol.floors.slice(i, i + 9).map(x => +x.toFixed(5)));
}
// Cover side-aisle south closure gap (y_b in [8.2, 10.6] => z in [-52.6, -50.2]) at cathedral floor elevation 0.80 m.
for (const [x0, x1] of [[-9.55, -4.40], [4.40, 9.55]]) {
  const zMin = -52.60, zMax = -50.20, y = 0.80;
  floors.push([x0, y, zMax, x1, y, zMax, x1, y, zMin]);
  floors.push([x0, y, zMax, x1, y, zMin, x0, y, zMin]);
}
// Match Chancel_Step_01 (y=0.96 m) floor span to Sanctuary_Dais width (|x| <= 4.95) so stepping down near the dais corners never drops to 0.80 m.
{
  const x0 = -4.95, x1 = 4.95, zMin = -70.95, zMax = -70.48, y = 0.96;
  floors.push([x0, y, zMax, x1, y, zMax, x1, y, zMin]);
  floors.push([x0, y, zMax, x1, y, zMin, x0, y, zMin]);
}
// Built-in GLB geometry self-check on 04_Terrace_Houses vertices (|x| <= 66, |z| <= 67):
// Verify zero vertices protrude > 0.08 m outside top >= 0.5 solids (y in [0.25, 2.0])
// and top >= 2.0 solids (y in [1.5, 3.5]).
function prepPoly(solid) {
  let pts = solid.points;
  const area = pts.reduce((a, p, i) => {
    const q = pts[(i + 1) % pts.length];
    return a + p[0] * q[1] - q[0] * p[1];
  }, 0);
  if (area < 0) pts = [...pts].reverse();
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const planes = pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length];
    const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
    const nx = dz / len, nz = -dx / len;
    return { nx, nz, d: nx * p[0] + nz * p[1], ax: p[0], az: p[1], bx: q[0], bz: q[1], lenSq: dx * dx + dz * dz };
  });
  return { name: solid.name, top: solid.top, minX, maxX, minZ, maxZ, planes };
}
function distOutsidePoly(x, z, poly) {
  let inside = true;
  for (const pl of poly.planes) {
    if (pl.nx * x + pl.nz * z - pl.d > 1e-9) { inside = false; break; }
  }
  if (inside) return 0;
  let bestSq = Infinity;
  for (const pl of poly.planes) {
    const dx = pl.bx - pl.ax, dz = pl.bz - pl.az;
    const t = Math.max(0, Math.min(1, ((x - pl.ax) * dx + (z - pl.az) * dz) / pl.lenSq));
    const px = pl.ax + dx * t - x, pz = pl.az + dz * t - z;
    const dSq = px * px + pz * pz;
    if (dSq < bestSq) bestSq = dSq;
  }
  return Math.sqrt(bestSq);
}
function minDistToSolids(x, z, list) {
  let best = Infinity;
  for (const poly of list) {
    const bx = x < poly.minX ? poly.minX - x : (x > poly.maxX ? x - poly.maxX : 0);
    const bz = z < poly.minZ ? poly.minZ - z : (z > poly.maxZ ? z - poly.maxZ : 0);
    if (bx * bx + bz * bz >= best * best) continue;
    const d = distOutsidePoly(x, z, poly);
    if (d < best) best = d;
    if (best === 0) return 0;
  }
  return best;
}
const activeSolids = solids.filter(s => !s.toggleable).map(prepPoly);
const charSolids = activeSolids.filter(s => s.top >= 0.5);
const camSolids = activeSolids.filter(s => s.top >= 2.0);
const terraceNodes = gltf.nodes.filter(n => n.name === '04_Terrace_Houses');
if (!terraceNodes.length) throw new Error('Missing 04_Terrace_Houses node in backlund-street.glb');
let checkedCharVerts = 0, checkedCamVerts = 0;
let maxCharProtrusion = 0, maxCamProtrusion = 0;
let worstChar = null, worstCam = null;
let charViolations = 0, camViolations = 0;
for (const node of terraceNodes) {
  if (node.matrix || node.translation || node.rotation || node.scale) {
    throw new Error('Update terrace self-check for transformed 04_Terrace_Houses node');
  }
  for (const p of gltf.meshes[node.mesh].primitives) {
    const pos = accessor(p.attributes.POSITION);
    const count = gltf.accessors[p.attributes.POSITION].count;
    for (let i = 0; i < count; i++) {
      const [x, y, z] = pos(i);
      if (Math.abs(x) > 66 || Math.abs(z) > 67) continue;
      if (y >= 0.25 && y <= 2.0) {
        checkedCharVerts++;
        const d = minDistToSolids(x, z, charSolids);
        if (d > maxCharProtrusion) { maxCharProtrusion = d; worstChar = [x, y, z]; }
        if (d > 0.08) charViolations++;
      }
      if (y >= 1.5 && y <= 3.5) {
        checkedCamVerts++;
        const d = minDistToSolids(x, z, camSolids);
        if (d > maxCamProtrusion) { maxCamProtrusion = d; worstCam = [x, y, z]; }
        if (d > 0.08) camViolations++;
      }
    }
  }
}
if (checkedCharVerts === 0 || checkedCamVerts === 0) {
  throw new Error(`04_Terrace_Houses self-check inspected zero vertices (char=${checkedCharVerts}, cam=${checkedCamVerts})`);
}
if (charViolations > 0 || camViolations > 0) {
  throw new Error(
    `04_Terrace_Houses collision protrusion > 0.08m: charViolations=${charViolations} (max=${maxCharProtrusion.toFixed(4)}m at ${JSON.stringify(worstChar)}), camViolations=${camViolations} (max=${maxCamProtrusion.toFixed(4)}m at ${JSON.stringify(worstCam)})`,
  );
}

const result={
  source:'art-source/Backlund/backlund-street.glb',
  sha256:createHash('sha256').update(bytes).digest('hex'),
  cathedralSha256:createHash('sha256').update(cathedralBytes).digest('hex'),
  anchors:cathedralCol.anchors_gltf,
  solids,
  floors,
};
writeFileSync(new URL('character-miniprogram/src/sub-pack-2/roam/assets/backlund-collision.json',root),JSON.stringify(result));
console.log({
  solids: solids.length,
  floorTriangles: floors.length,
  terraceSelfCheck: {
    checkedCharVerts,
    checkedCamVerts,
    charViolations,
    camViolations,
    maxCharProtrusionM: +maxCharProtrusion.toFixed(4),
    maxCamProtrusionM: +maxCamProtrusion.toFixed(4),
  },
});
