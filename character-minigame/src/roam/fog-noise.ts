import * as THREE from '../helpers/three-setup';

// Periodic four-octave fBm and inverted Worley field from fog-demo (cd92a06).
function clamp01(v: number) { return Math.max(0, Math.min(1, v)); }

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashInt3(x: number, y: number, z: number, seed: number) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^
          Math.imul(z | 0, 0x9e3779b1) ^ Math.imul(seed | 0, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

function fade5(t: number) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function buildNoiseTexture() {
  const N = 64;
  const N3 = N * N * N;
  const CELLS = 8;
  const features = new Float32Array(CELLS * CELLS * CELLS * 3);
  const rng = mulberry32(0x51f15eed);
  for (let z = 0; z < CELLS; z++) {
    for (let y = 0; y < CELLS; y++) {
      for (let x = 0; x < CELLS; x++) {
        const idx = (x + CELLS * (y + CELLS * z)) * 3;
        features[idx] = rng();
        features[idx + 1] = rng();
        features[idx + 2] = rng();
      }
    }
  }

  const data = new Uint8Array(N3);
  const octaves = [
    { freq: 4, seed: 17 },
    { freq: 8, seed: 43 },
    { freq: 16, seed: 91 },
    { freq: 32, seed: 137 }
  ];
  const amp = [0.5333333333, 0.2666666667, 0.1333333333, 0.0666666667];
  const totalAmp = 1.0;
  let write = 0;

  for (let z = 0; z < N; z++) {
    const pzCell = (z + 0.5) / N * CELLS;
    const izCell = Math.floor(pzCell);
    for (let y = 0; y < N; y++) {
      const pyCell = (y + 0.5) / N * CELLS;
      const iyCell = Math.floor(pyCell);
      for (let x = 0; x < N; x++) {
        // Four-octave, tileable value-noise fBm.
        let fbm = 0;
        for (let o = 0; o < 4; o++) {
          const f = octaves[o].freq;
          const seed = octaves[o].seed;
          const sx = x / N * f;
          const sy = y / N * f;
          const sz = z / N * f;
          const ix = Math.floor(sx);
          const iy = Math.floor(sy);
          const iz = Math.floor(sz);
          const fx = fade5(sx - ix);
          const fy = fade5(sy - iy);
          const fz = fade5(sz - iz);
          const x0 = ((ix % f) + f) % f;
          const y0 = ((iy % f) + f) % f;
          const z0 = ((iz % f) + f) % f;
          const x1 = (x0 + 1) % f;
          const y1 = (y0 + 1) % f;
          const z1 = (z0 + 1) % f;
          const c000 = hashInt3(x0, y0, z0, seed);
          const c100 = hashInt3(x1, y0, z0, seed);
          const c010 = hashInt3(x0, y1, z0, seed);
          const c110 = hashInt3(x1, y1, z0, seed);
          const c001 = hashInt3(x0, y0, z1, seed);
          const c101 = hashInt3(x1, y0, z1, seed);
          const c011 = hashInt3(x0, y1, z1, seed);
          const c111 = hashInt3(x1, y1, z1, seed);
          const a00 = c000 + (c100 - c000) * fx;
          const a10 = c010 + (c110 - c010) * fx;
          const a01 = c001 + (c101 - c001) * fx;
          const a11 = c011 + (c111 - c011) * fx;
          const b0 = a00 + (a10 - a00) * fy;
          const b1 = a01 + (a11 - a01) * fy;
          fbm += (b0 + (b1 - b0) * fz) * amp[o];
        }
        fbm /= totalAmp;

        // One inverted Worley field, evaluated on an 8^3 toroidal lattice.
        const pxCell = (x + 0.5) / N * CELLS;
        const ixCell = Math.floor(pxCell);
        let worleyD2 = 1e9;
        for (let dz = -1; dz <= 1; dz++) {
          const nz = izCell + dz;
          const wz = ((nz % CELLS) + CELLS) % CELLS;
          const shiftZ = (nz - wz);
          for (let dy = -1; dy <= 1; dy++) {
            const ny = iyCell + dy;
            const wy = ((ny % CELLS) + CELLS) % CELLS;
            const shiftY = (ny - wy);
            for (let dx = -1; dx <= 1; dx++) {
              const cellX = ((ixCell + dx) % CELLS + CELLS) % CELLS;
              const actualCellX = ixCell + dx;
              const shiftX = actualCellX - cellX;
              const featureBase = (cellX + CELLS * (wy + CELLS * wz)) * 3;
              const fxPoint = cellX + features[featureBase] + shiftX;
              const fyPoint = wy + features[featureBase + 1] + shiftY;
              const fzPoint = wz + features[featureBase + 2] + shiftZ;
              const ddx = fxPoint - pxCell;
              const ddy = fyPoint - pyCell;
              const ddz = fzPoint - pzCell;
              const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
              if (d2 < worleyD2) worleyD2 = d2;
            }
          }
        }
        const worley = 1.0 - clamp01(Math.sqrt(worleyD2) * 1.52);

        let v = fbm * 0.72 + worley * 0.28;
        v = clamp01((v - 0.47) * 2.1 + 0.5);
        data[write++] = Math.round(v * 255);
      }
    }
  }

  const texture = new THREE.Data3DTexture(data, N, N, N);
  texture.format = THREE.RedFormat;
  texture.type = THREE.UnsignedByteType;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.wrapR = THREE.RepeatWrapping;
  texture.generateMipmaps = false;
  texture.unpackAlignment = 1;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}
