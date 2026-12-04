import * as THREE from '../helpers/three-setup';
import type { TouchEventType } from '../game/touch-router';

const MAX_TOUCH_POINTS = 8;
const RAIN_COUNT = 144;
const MOTE_COUNT = 36;
const TOUCH_DECAY_TAU_SEC = 0.88; // ~2.0s to 10%, ~2.5s to invisible
const TOUCH_MIN_STRENGTH = 0.004;
const TOUCH_MOVE_MIN_DIST = 0.032;

interface RainParticle {
  u: number;
  v: number;
  depth: number;
  speed: number;
  length: number;
  alpha: number;
}

interface MoteParticle {
  u: number;
  v: number;
  depth: number;
  vx: number;
  vy: number;
  phase: number;
  size: number;
  alpha: number;
}

export interface TitleAtmosphereReport {
  width: number;
  height: number;
  elapsedSec: number;
  rainCount: number;
  moteCount: number;
  activeTouchCount: number;
  maxTouchStrength: number;
  injectedTouchCount: number;
  disposed: boolean;
}

const FOG_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FOG_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uAspect;
  uniform vec4 uTouches[${MAX_TOUCH_POINTS}];

  varying vec2 vUv;

  // FP16-safe hash (small multipliers + bounded intermediate values) so even strict
  // half-float mobile GPUs (e.g. Huawei Maleoon / ARM Mali) never overflow to Inf/NaN.
  float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 19.19);
    return fract((p3.x + p3.y) * p3.z);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += amp * vnoise(p);
      p = rot * p * 2.02 + vec2(13.7, 7.1);
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = vUv;
    vec2 aspectScale = vec2(uAspect, 1.0);

    // Accumulate touch parting field (no FBO, lightweight uniform ring)
    float clearMask = 0.0;
    float rimAccum = 0.0;
    vec2 uvPush = vec2(0.0);

    for (int i = 0; i < ${MAX_TOUCH_POINTS}; i++) {
      vec4 t = uTouches[i];
      if (t.z > 0.002) {
        vec2 delta = (uv - t.xy) * aspectScale;
        float dist = length(delta);
        float radius = max(0.06, t.w);
        float inside = 1.0 - smoothstep(0.0, radius, dist);
        float influence = t.z * inside;
        clearMask = clamp(clearMask + influence * 0.92, 0.0, 0.96);

        // Gentle radial outward push of fog wisps away from fingertip
        vec2 dir = delta / max(dist, 0.001);
        float pushEnvelope = smoothstep(0.0, radius * 0.42, dist) * (1.0 - smoothstep(radius * 0.42, radius * 1.15, dist));
        uvPush -= (dir / aspectScale) * (t.z * pushEnvelope * 0.075);

        // Subtle displaced-fog thickening right at the outer rim of the parted pocket
        float ring = smoothstep(radius * 0.55, radius * 0.95, dist) * (1.0 - smoothstep(radius * 0.95, radius * 1.45, dist));
        rimAccum += t.z * ring * 0.14;
      }
    }

    // 1. Deep cold night base (#06080b -> #0c1218)
    vec3 skyTop = vec3(0.0235, 0.0314, 0.0431);    // #06080b
    vec3 skyMid = vec3(0.0471, 0.0706, 0.0941);    // #0c1218
    float verticalGrad = smoothstep(1.0, 0.12, uv.y);
    float centerLift = 1.0 - smoothstep(0.0, 0.85, length((uv - vec2(0.5, 0.42)) * vec2(0.85, 1.0)));
    vec3 col = mix(skyTop, skyMid, verticalGrad * 0.82 + centerLift * 0.22);

    // 2. Distant gas-lamp warm antique-gold breathing halo (light glow only, no lamp fixture)
    vec3 antiqueGold = vec3(0.816, 0.702, 0.471);  // #d0b378
    float breathA = 0.78 + 0.22 * sin(uTime * 0.58 + 0.4);
    float breathB = 0.76 + 0.24 * sin(uTime * 0.44 + 2.3);
    float distGlowA = length((uv - vec2(0.16, 0.20)) * aspectScale);
    float distGlowB = length((uv - vec2(0.85, 0.23)) * aspectScale);
    float haloA = exp(-distGlowA * distGlowA * 3.8) * 0.125 * breathA;
    float haloB = exp(-distGlowB * distGlowB * 4.4) * 0.095 * breathB;
    float deepHalo = haloA + haloB;

    // Reveal slightly warmer depth where fog is parted near distant glow
    col += antiqueGold * deepHalo * (0.85 + clearMask * 0.45);

    // 3. Dual-layer slow-drifting 1349 dark yellow-charcoal FBM smog
    vec2 fogUv = (uv + uvPush) * aspectScale;
    float slowT = uTime * 0.042;
    vec2 p1 = fogUv * vec2(1.45, 1.85) + vec2(slowT * 1.15, -slowT * 0.22);
    float n1 = fbm(p1);
    vec2 p2 = fogUv * vec2(2.65, 3.10) + vec2(-slowT * 0.75 + n1 * 0.42, slowT * 0.34);
    float n2 = fbm(p2);

    float fogShape = smoothstep(0.24, 0.84, n1 * 0.62 + n2 * 0.48);
    // Concentrate smog softly in lower/mid strata while keeping upper logo center airy
    float strata = mix(0.32, 1.0, smoothstep(0.96, 0.08, uv.y));
    float density = clamp(fogShape * strata * (1.0 - clearMask * 0.84) + rimAccum * fogShape, 0.0, 1.0);

    vec3 smogDeep = vec3(0.125, 0.122, 0.098);     // muted soot-ochre
    vec3 smogWisp = vec3(0.215, 0.194, 0.145);     // restrained 1349 yellow-dark smog
    vec3 smogCol = mix(smogDeep, smogWisp, smoothstep(0.35, 0.82, n2));
    // Subtle warm scatter through smog near distant gaslight halos
    smogCol += antiqueGold * deepHalo * 0.72;

    col = mix(col, smogCol, density * 0.56);

    // 4. Subtle second wisp layer for atmospheric parallax
    vec2 p3 = fogUv * vec2(3.8, 2.5) + vec2(slowT * 1.85, slowT * 0.12);
    float wisp = smoothstep(0.46, 0.90, fbm(p3)) * smoothstep(0.85, 0.05, uv.y);
    col = mix(col, vec3(0.14, 0.155, 0.165), wisp * (1.0 - clearMask * 0.90) * 0.20);

    // 5. Cinematic vignette
    vec2 vigPos = (uv - 0.5) * vec2(1.12, 1.24);
    float vig = 1.0 - smoothstep(0.32, 0.96, length(vigPos));
    col *= mix(0.46, 1.0, vig);

    // 6. Subtle dark film grain (wrapped Interleaved Gradient Noise: safe in highp and FP16)
    vec2 grainPos = mod(gl_FragCoord.xy, 256.0) + fract(uTime * 17.3) * 19.0;
    float grainVal = fract(52.9829189 * fract(dot(grainPos, vec2(0.06711056, 0.00583715))));
    float grain = (grainVal - 0.5) * 0.015;
    col = clamp(col + grain, 0.0, 1.0);

    gl_FragColor = vec4(col, 1.0);
  }
`;

const RAIN_VERTEX_SHADER = /* glsl */ `
  attribute float aAlpha;
  varying float vAlpha;
  void main() {
    vAlpha = aAlpha;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const RAIN_FRAGMENT_SHADER = /* glsl */ `
  varying float vAlpha;
  void main() {
    vec3 silverRain = vec3(0.70, 0.75, 0.80);
    gl_FragColor = vec4(silverRain, vAlpha);
  }
`;

const MOTE_VERTEX_SHADER = /* glsl */ `
  attribute float aAlpha;
  attribute float aSize;
  varying float vAlpha;
  void main() {
    vAlpha = aAlpha;
    gl_Position = vec4(position.xy, 0.0, 1.0);
    gl_PointSize = aSize;
  }
`;

const MOTE_FRAGMENT_SHADER = /* glsl */ `
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    float soft = 1.0 - smoothstep(0.08, 0.5, d);
    vec3 dustCol = vec3(0.76, 0.72, 0.62);
    gl_FragColor = vec4(dustCol, soft * vAlpha);
  }
`;

function createPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

/**
 * Interactive WebGL2 night-fog and fine-rain backdrop for the Title domain.
 * Zero external assets or FBOs; renders at 60fps and responds to blank-area touch trails
 * by parting the smog and deflecting nearby raindrops & mist motes.
 */
export class TitleAtmosphere {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -2, 2);

  private readonly quadGeo: THREE.PlaneGeometry;
  private readonly fogMat: THREE.ShaderMaterial;
  private readonly fogMesh: THREE.Mesh;

  private readonly rainParticles: RainParticle[] = [];
  private readonly rainPositions = new Float32Array(RAIN_COUNT * 2 * 3);
  private readonly rainAlphas = new Float32Array(RAIN_COUNT * 2);
  private readonly rainPosAttr: THREE.BufferAttribute;
  private readonly rainAlphaAttr: THREE.BufferAttribute;
  private readonly rainGeo: THREE.BufferGeometry;
  private readonly rainMat: THREE.ShaderMaterial;
  private readonly rainLines: THREE.LineSegments;

  private readonly motes: MoteParticle[] = [];
  private readonly motePositions = new Float32Array(MOTE_COUNT * 3);
  private readonly moteAlphas = new Float32Array(MOTE_COUNT);
  private readonly moteSizes = new Float32Array(MOTE_COUNT);
  private readonly motePosAttr: THREE.BufferAttribute;
  private readonly moteAlphaAttr: THREE.BufferAttribute;
  private readonly moteGeo: THREE.BufferGeometry;
  private readonly moteMat: THREE.ShaderMaterial;
  private readonly motePoints: THREE.Points;

  private readonly touches: THREE.Vector4[] = Array.from(
    { length: MAX_TOUCH_POINTS },
    () => new THREE.Vector4(0.5, 0.5, 0, 0.22),
  );
  private touchCursor = 0;
  private lastInjectedU = -10;
  private lastInjectedV = -10;
  private injectedTouchCount = 0;

  private width: number;
  private height: number;
  private aspect: number;
  private elapsedSec = 0;
  private disposed = false;

  constructor(width: number, height: number) {
    this.width = Math.max(1, Math.round(width));
    this.height = Math.max(1, Math.round(height));
    this.aspect = this.width / this.height;

    // 1. Fullscreen dark fog quad
    this.quadGeo = new THREE.PlaneGeometry(2, 2);
    this.fogMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uAspect: { value: this.aspect },
        uTouches: { value: this.touches },
      },
      vertexShader: FOG_VERTEX_SHADER,
      fragmentShader: FOG_FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.fogMesh = new THREE.Mesh(this.quadGeo, this.fogMat);
    this.fogMesh.frustumCulled = false;
    this.fogMesh.renderOrder = 0;
    this.scene.add(this.fogMesh);

    const rand = createPrng(134901);

    // 2. Fine slanted rain streaks
    for (let i = 0; i < RAIN_COUNT; i++) {
      const depth = 0.28 + rand() * 0.72;
      this.rainParticles.push({
        u: rand(),
        v: rand(),
        depth,
        speed: 0.24 + depth * 0.34 + rand() * 0.08,
        length: 0.022 + depth * 0.036,
        alpha: 0.07 + depth * 0.15,
      });
    }
    this.rainGeo = new THREE.BufferGeometry();
    this.rainPosAttr = new THREE.BufferAttribute(this.rainPositions, 3);
    this.rainPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.rainAlphaAttr = new THREE.BufferAttribute(this.rainAlphas, 1);
    this.rainAlphaAttr.setUsage(THREE.DynamicDrawUsage);
    this.rainGeo.setAttribute('position', this.rainPosAttr);
    this.rainGeo.setAttribute('aAlpha', this.rainAlphaAttr);
    this.rainMat = new THREE.ShaderMaterial({
      vertexShader: RAIN_VERTEX_SHADER,
      fragmentShader: RAIN_FRAGMENT_SHADER,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.rainLines = new THREE.LineSegments(this.rainGeo, this.rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.renderOrder = 1;
    this.scene.add(this.rainLines);

    // 3. Slow drifting fog dust motes
    for (let i = 0; i < MOTE_COUNT; i++) {
      const depth = 0.25 + rand() * 0.75;
      this.motes.push({
        u: rand(),
        v: rand(),
        depth,
        vx: (rand() - 0.35) * 0.014 * depth,
        vy: (0.004 + rand() * 0.011) * depth,
        phase: rand() * Math.PI * 2,
        size: 1.6 + depth * 2.2,
        alpha: 0.07 + depth * 0.13,
      });
      this.moteSizes[i] = this.motes[i].size;
    }
    this.moteGeo = new THREE.BufferGeometry();
    this.motePosAttr = new THREE.BufferAttribute(this.motePositions, 3);
    this.motePosAttr.setUsage(THREE.DynamicDrawUsage);
    this.moteAlphaAttr = new THREE.BufferAttribute(this.moteAlphas, 1);
    this.moteAlphaAttr.setUsage(THREE.DynamicDrawUsage);
    this.moteGeo.setAttribute('position', this.motePosAttr);
    this.moteGeo.setAttribute('aAlpha', this.moteAlphaAttr);
    this.moteGeo.setAttribute('aSize', new THREE.BufferAttribute(this.moteSizes, 1));
    this.moteMat = new THREE.ShaderMaterial({
      vertexShader: MOTE_VERTEX_SHADER,
      fragmentShader: MOTE_FRAGMENT_SHADER,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.motePoints = new THREE.Points(this.moteGeo, this.moteMat);
    this.motePoints.frustumCulled = false;
    this.motePoints.renderOrder = 2;
    this.scene.add(this.motePoints);

    this.updateParticles(0);
  }

  resize(width: number, height: number): void {
    if (this.disposed) return;
    this.width = Math.max(1, Math.round(width));
    this.height = Math.max(1, Math.round(height));
    this.aspect = this.width / this.height;
    this.fogMat.uniforms.uAspect.value = this.aspect;
  }

  handleTouch(type: TouchEventType, clientX: number, clientY: number): void {
    if (this.disposed) return;
    const u = Math.max(0, Math.min(1, clientX / this.width));
    const v = Math.max(0, Math.min(1, 1 - clientY / this.height));

    if (type === 'touchstart') {
      this.injectTouch(u, v, 1.0, 0.24);
      this.lastInjectedU = u;
      this.lastInjectedV = v;
      return;
    }

    if (type === 'touchmove') {
      const dx = (u - this.lastInjectedU) * this.aspect;
      const dy = v - this.lastInjectedV;
      if (Math.hypot(dx, dy) >= TOUCH_MOVE_MIN_DIST) {
        this.injectTouch(u, v, 0.94, 0.22);
        this.lastInjectedU = u;
        this.lastInjectedV = v;
      }
      return;
    }

    // touchend / touchcancel: stop throttling anchor, let existing trail slots decay smoothly
    this.lastInjectedU = -10;
    this.lastInjectedV = -10;
  }

  private injectTouch(u: number, v: number, strength: number, radius: number): void {
    const slot = this.touches[this.touchCursor];
    slot.set(u, v, strength, radius);
    this.touchCursor = (this.touchCursor + 1) % MAX_TOUCH_POINTS;
    this.injectedTouchCount++;
  }

  step(dtMs: number): void {
    if (this.disposed) return;
    const dtSec = Number.isFinite(dtMs) && dtMs > 0 ? Math.min(dtMs, 100) / 1000 : 0;
    this.elapsedSec += dtSec;
    this.fogMat.uniforms.uTime.value = this.elapsedSec;

    // Exponential decay of touch trail strengths over ~1.8-2.5s
    if (dtSec > 0) {
      const decay = Math.exp(-dtSec / TOUCH_DECAY_TAU_SEC);
      for (const slot of this.touches) {
        if (slot.z > 0) {
          slot.z *= decay;
          slot.w = Math.min(0.30, slot.w + dtSec * 0.024);
          if (slot.z < TOUCH_MIN_STRENGTH) {
            slot.z = 0;
          }
        }
      }
    }

    this.updateParticles(dtSec);
  }

  private computeTouchRepulsion(u: number, v: number): { du: number; dv: number; fade: number } {
    let du = 0;
    let dv = 0;
    let fade = 1;
    for (let i = 0; i < MAX_TOUCH_POINTS; i++) {
      const t = this.touches[i];
      if (t.z <= 0.005) continue;
      const dx = (u - t.x) * this.aspect;
      const dy = v - t.y;
      const dist = Math.hypot(dx, dy);
      const r = t.w * 1.18;
      if (dist < r) {
        const norm = 1 - dist / Math.max(0.01, r);
        const smooth = norm * norm * (3 - 2 * norm);
        const strength = t.z * smooth;
        const inv = dist > 0.001 ? 1 / dist : 0;
        du += (dx * inv / this.aspect) * strength * 0.048;
        dv += (dy * inv) * strength * 0.048;
        fade *= 1 - strength * 0.86;
      }
    }
    return { du, dv, fade: Math.max(0, Math.min(1, fade)) };
  }

  private updateParticles(dtSec: number): void {
    const slantPerV = -0.15 / Math.max(0.5, this.aspect);

    for (let i = 0; i < RAIN_COUNT; i++) {
      const p = this.rainParticles[i];
      if (dtSec > 0) {
        p.v -= p.speed * dtSec;
        p.u += p.speed * slantPerV * dtSec;
        if (p.v < -0.06) {
          p.v += 1.12;
          p.u = (p.u + 0.371 * p.depth) % 1;
          if (p.u < 0) p.u += 1;
        }
        if (p.u < -0.05) p.u += 1.1;
        if (p.u > 1.05) p.u -= 1.1;
      }

      const rep = this.computeTouchRepulsion(p.u, p.v);
      const headU = p.u + rep.du;
      const headV = p.v + rep.dv;
      const tailU = headU - p.length * slantPerV;
      const tailV = headV + p.length;

      const baseIdx = i * 6;
      this.rainPositions[baseIdx] = headU * 2 - 1;
      this.rainPositions[baseIdx + 1] = headV * 2 - 1;
      this.rainPositions[baseIdx + 2] = 0;
      this.rainPositions[baseIdx + 3] = tailU * 2 - 1;
      this.rainPositions[baseIdx + 4] = tailV * 2 - 1;
      this.rainPositions[baseIdx + 5] = 0;

      const alpha = p.alpha * rep.fade;
      this.rainAlphas[i * 2] = alpha * 0.22;
      this.rainAlphas[i * 2 + 1] = alpha;
    }
    this.rainPosAttr.needsUpdate = true;
    this.rainAlphaAttr.needsUpdate = true;

    for (let i = 0; i < MOTE_COUNT; i++) {
      const m = this.motes[i];
      if (dtSec > 0) {
        m.u += (m.vx + Math.sin(this.elapsedSec * 0.4 + m.phase) * 0.004) * dtSec;
        m.v += m.vy * dtSec;
        if (m.v > 1.05) m.v -= 1.1;
        if (m.u < -0.05) m.u += 1.1;
        if (m.u > 1.05) m.u -= 1.1;
      }

      const rep = this.computeTouchRepulsion(m.u, m.v);
      const mu = m.u + rep.du * 1.25;
      const mv = m.v + rep.dv * 1.25;
      this.motePositions[i * 3] = mu * 2 - 1;
      this.motePositions[i * 3 + 1] = mv * 2 - 1;
      this.motePositions[i * 3 + 2] = 0;

      const pulse = 0.72 + 0.28 * Math.sin(this.elapsedSec * 0.9 + m.phase);
      this.moteAlphas[i] = m.alpha * pulse * rep.fade;
    }
    this.motePosAttr.needsUpdate = true;
    this.moteAlphaAttr.needsUpdate = true;
  }

  render(
    renderer: Pick<THREE.WebGLRenderer, 'setRenderTarget' | 'setClearColor' | 'clear' | 'render'>,
  ): void {
    if (this.disposed) return;
    renderer.setRenderTarget(null);
    renderer.setClearColor(0x06080b, 1);
    renderer.clear(true, true, true);
    renderer.render(this.scene, this.camera);
  }

  report(): TitleAtmosphereReport {
    let activeTouchCount = 0;
    let maxTouchStrength = 0;
    for (const slot of this.touches) {
      if (slot.z > 0) {
        activeTouchCount++;
        if (slot.z > maxTouchStrength) maxTouchStrength = slot.z;
      }
    }
    return {
      width: this.width,
      height: this.height,
      elapsedSec: +this.elapsedSec.toFixed(3),
      rainCount: RAIN_COUNT,
      moteCount: MOTE_COUNT,
      activeTouchCount,
      maxTouchStrength: +maxTouchStrength.toFixed(4),
      injectedTouchCount: this.injectedTouchCount,
      disposed: this.disposed,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.quadGeo.dispose();
    this.fogMat.dispose();
    this.rainGeo.dispose();
    this.rainMat.dispose();
    this.moteGeo.dispose();
    this.moteMat.dispose();
    this.scene.clear();
  }
}
