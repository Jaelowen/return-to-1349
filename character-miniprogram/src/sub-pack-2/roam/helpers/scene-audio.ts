import {
  SCENE_AUDIO_ASSETS,
  SCENE_AUDIO_BASE_URL,
  SCENE_AUDIO_MAP,
  type SceneAudioAsset,
} from '../assets/scene-audio-assets';
import { AudioFileCache } from './audio-file-cache';

interface OneShotSlot {
  ctx: WechatMiniprogram.InnerAudioContext;
  assetId: string | null;
  playing: boolean;
  pausedByHide: boolean;
  playGen: number;
  elapsed: number;
  duration: number;
  baseVolume: number;
}

interface LoopTrack {
  id: string;
  asset: SceneAudioAsset;
  buffer?: WechatMiniprogram.AudioBuffer;
  source?: WechatMiniprogram.BufferSourceNode;
  gain?: WechatMiniprogram.GainNode;
  started: boolean;
  currentGain: number;
  targetGain: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

// Saint Samuel Plaza & Cathedral C-clue exclusion zone:
// North Lane opens into the plaza at Z = -34.0; fade C01 smoothly from -31.0 -> -34.0 so zero C-series audio plays on the plaza or inside the cathedral.
const PLAZA_CLUE_QUIET_Z = -34.0;
const PLAZA_CLUE_FADE_START_Z = -31.0;
const DOOR_MIN_ATTENUATION = 0.65;

function cluePlazaScale(z: number): number {
  if (z <= PLAZA_CLUE_QUIET_Z) return 0;
  if (z >= PLAZA_CLUE_FADE_START_Z) return 1;
  return clamp((z - PLAZA_CLUE_QUIET_Z) / (PLAZA_CLUE_FADE_START_Z - PLAZA_CLUE_QUIET_Z), 0, 1);
}

function distXZ(a: { x: number; z: number }, b: [number, number, number]): number {
  return Math.hypot(a.x - b[0], a.z - b[2]);
}

function spatialAttenuation(dist: number, refDist: number, maxDist: number): number {
  if (dist >= maxDist) return 0;
  if (dist <= refDist) return 1;
  const linear = 1 - (dist - refDist) / Math.max(0.01, maxDist - refDist);
  const inv = refDist / Math.max(refDist, dist);
  // Smooth blend keeps directional guide audible far out while rising clearly on approach
  return clamp(linear * 0.45 + inv * linear * 0.55, 0, 1);
}

function parseMonoPcm16Wav(data: ArrayBuffer): { samples: Float32Array; rate: number } {
  const pcm = new DataView(data);
  let offset = 12;
  let format = 0;
  let channels = 0;
  let rate = 0;
  let bits = 0;
  let samples = 0;
  let start = 0;
  while (offset + 8 <= pcm.byteLength) {
    const id = String.fromCharCode(
      pcm.getUint8(offset),
      pcm.getUint8(offset + 1),
      pcm.getUint8(offset + 2),
      pcm.getUint8(offset + 3),
    );
    const size = pcm.getUint32(offset + 4, true);
    if (offset + 8 + size > pcm.byteLength) throw new Error('WAV chunk truncated');
    if (id === 'fmt ') {
      format = pcm.getUint16(offset + 8, true);
      channels = pcm.getUint16(offset + 10, true);
      rate = pcm.getUint32(offset + 12, true);
      bits = pcm.getUint16(offset + 22, true);
    }
    if (id === 'data') {
      start = offset + 8;
      samples = size / 2;
    }
    offset += 8 + size + (size % 2);
  }
  if (format !== 1 || channels !== 1 || bits !== 16 || !samples || !rate) {
    throw new Error('Expected mono PCM16 WAV');
  }
  const values = new Float32Array(samples);
  for (let i = 0; i < samples; i++) values[i] = pcm.getInt16(start + i * 2, true) / 32768;
  return { samples: values, rate };
}

/**
 * Spatial ambient, clue dialogue, cathedral door (D01) and stone hall ambience (H01) controller.
 * - Single clue voice slot guarantees adjacent clues never talk over each other.
 * - All 10 clues (C01-C10) share the same unified normal-clue trigger, loudness, and leave-to-replay rules.
 * - Zero C-series clues trigger in Saint Samuel Plaza (Z <= -34.0) or inside Saint Samuel Cathedral.
 * - D01 fires once per actual CathedralController door opening transition.
 * - A09 & H01 use zero-gap WebAudio PCM BufferSource loops matching RainAudio.
 */
export class SceneAudio {
  private cache = new AudioFileCache();
  private loopCtx?: WechatMiniprogram.WebAudioContext;
  private loops: Record<'A09' | 'H01', LoopTrack>;
  private clueSlot: OneShotSlot;
  private doorSlot: OneShotSlot;
  private ambientSlots: OneShotSlot[] = [];

  private ambientCooldowns = new Map<string, number>();
  private clueCooldowns = new Map<string, number>();
  private clueMustLeave = new Set<string>();
  private active = false;
  private disposed = false;
  private insideCathedral = false;
  private doorOpenPlays = 0;
  private ambientPlays = 0;
  private cluePlays = 0;
  private clueHistory: { id: string; dist: number; time: number }[] = [];
  private ambientHistory: { id: string; dist: number }[] = [];
  private errors: { id: string; message: string }[] = [];
  private simTime = 0;
  private lastPos = { x: -2.9, y: 0.16, z: 14 };
  private lastYaw = 0;
  private preloadStarted = false;

  constructor(private readonly preloadEnabled = true) {
    try {
      this.loopCtx = wx.createWebAudioContext();
      void this.loopCtx.suspend();
    } catch (err) {
      this.pushError('WebAudio', err);
    }

    this.loops = {
      A09: { id: 'A09', asset: SCENE_AUDIO_MAP.A09, started: false, currentGain: 0, targetGain: 0 },
      H01: { id: 'H01', asset: SCENE_AUDIO_MAP.H01, started: false, currentGain: 0, targetGain: 0 },
    };

    this.clueSlot = this.createSlot('clue');
    this.doorSlot = this.createSlot('door');
    this.ambientSlots = [this.createSlot('ambient-0'), this.createSlot('ambient-1')];

    // Stagger initial ambient timers deterministically so street feels alive right away
    let seed = 1;
    for (const a of SCENE_AUDIO_ASSETS) {
      if (a.category === 'ambient' && a.mode === 'intermittent') {
        this.ambientCooldowns.set(a.id, 1.5 + ((seed * 2.3) % 5.0));
        seed++;
      } else if (a.category === 'clue') {
        this.clueCooldowns.set(a.id, 0);
      }
    }

    if (this.preloadEnabled) this.startPreload();
  }

  private createSlot(label: string): OneShotSlot {
    const ctx = wx.createInnerAudioContext();
    ctx.loop = false;
    ctx.autoplay = false;
    ctx.obeyMuteSwitch = true;
    ctx.volume = 0;
    const slot: OneShotSlot = {
      ctx,
      assetId: null,
      playing: false,
      pausedByHide: false,
      playGen: 0,
      elapsed: 0,
      duration: 0,
      baseVolume: 0,
    };
    ctx.onEnded(() => {
      slot.playing = false;
      slot.pausedByHide = false;
      slot.assetId = null;
    });
    ctx.onStop(() => {
      // Ignore stale async stop callbacks from a previous track replacement
      if (slot.elapsed < 0.05) return;
      slot.playing = false;
      slot.pausedByHide = false;
    });
    ctx.onError(error => {
      slot.playing = false;
      slot.pausedByHide = false;
      const aid = slot.assetId || label;
      slot.assetId = null;
      this.pushError(aid, error.errMsg || 'InnerAudioContext error');
    });
    return slot;
  }

  private pushError(id: string, err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    this.errors.push({ id, message });
    if (this.errors.length > 20) this.errors.shift();
  }

  private startPreload() {
    if (this.preloadStarted || this.disposed) return;
    this.preloadStarted = true;
    // Priority order: C01 guide, D01 door, H01 hall loop, A09 wind loop, then close south-alley clues/ambients, then rest
    const priority = [
      'C01', 'D01', 'H01', 'A09',
      'C05', 'A04', 'A01', 'A05', 'C09', 'C02', 'A06', 'A02',
      'C06', 'A03', 'C03', 'A07', 'C07', 'A08', 'C10', 'A10', 'C04', 'C08',
    ];
    void this.runPreloadQueue(priority);
  }

  private async runPreloadQueue(ids: string[]) {
    for (const id of ids) {
      if (this.disposed) return;
      const asset = SCENE_AUDIO_MAP[id];
      if (!asset) continue;
      try {
        if (id === 'A09' || id === 'H01') {
          await this.loadLoopTrack(id);
        } else {
          await this.cache.ensureLocalPath(asset);
        }
      } catch (err) {
        this.pushError(id, err);
      }
    }
  }

  private async loadLoopTrack(id: 'A09' | 'H01') {
    const track = this.loops[id];
    if (this.disposed || track.buffer || !this.loopCtx) return;
    const raw = await this.cache.loadArrayBuffer(track.asset);
    if (this.disposed || !this.loopCtx) return;
    const { samples, rate } = parseMonoPcm16Wav(raw);
    const buffer = this.loopCtx.createBuffer(1, samples.length, rate);
    buffer.copyToChannel(samples, 0, 0);
    const source = this.loopCtx.createBufferSource();
    const gain = this.loopCtx.createGain();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = 0;
    source.loopEnd = buffer.duration;
    gain.gain.value = track.currentGain;
    source.connect(gain);
    gain.connect(this.loopCtx.destination);
    track.buffer = buffer;
    track.source = source;
    track.gain = gain;
    if (this.active && !track.started) {
      source.start(this.loopCtx.currentTime + 0.03);
      track.started = true;
    }
  }

  private playInSlot(slot: OneShotSlot, asset: SceneAudioAsset, initialVolume: number, allowRemoteFallback = true): boolean {
    if (this.disposed || !this.active) return false;
    const cached = this.cache.getCachedPath(asset.id);
    if (!cached) {
      // Trigger background cache load; optionally fall back only if not yet cached
      void this.cache.ensureLocalPath(asset).catch(err => this.pushError(asset.id, err));
      if (!allowRemoteFallback) return false;
    }
    const src = cached || asset.url;
    slot.ctx.stop();
    slot.assetId = asset.id;
    slot.playing = true;
    slot.pausedByHide = false;
    slot.elapsed = 0;
    slot.duration = asset.duration;
    slot.baseVolume = asset.volume;
    slot.ctx.volume = clamp(initialVolume, 0, 1);
    slot.ctx.src = src;
    slot.ctx.seek(0);
    slot.ctx.play();
    return true;
  }

  setInsideCathedral(inside: boolean) {
    this.insideCathedral = inside;
    if (inside) {
      // Quiet street ambients cleanly when crossing the cathedral threshold
      for (const slot of this.ambientSlots) {
        if (slot.playing) {
          slot.ctx.stop();
          slot.playing = false;
          slot.assetId = null;
        }
      }
      if (this.clueSlot.playing) {
        this.clueSlot.ctx.stop();
        this.clueSlot.playing = false;
        this.clueSlot.assetId = null;
      }
    }
  }

  /** Called by CathedralController exactly once when doors begin opening from closed/closing. */
  playDoorOpen() {
    if (this.disposed || !this.active) return;
    const asset = SCENE_AUDIO_MAP.D01;
    const dist = distXZ(this.lastPos, asset.position);
    const atten = Math.max(DOOR_MIN_ATTENUATION, spatialAttenuation(dist, asset.refDistance, asset.maxDistance));
    if (this.playInSlot(this.doorSlot, asset, asset.volume * atten)) {
      this.doorOpenPlays++;
    }
  }

  update(dt: number, position: { x: number; y: number; z: number }, yaw: number, insideCathedral: boolean) {
    this.lastPos = { x: position.x, y: position.y, z: position.z };
    this.lastYaw = yaw;
    if (insideCathedral !== this.insideCathedral) this.setInsideCathedral(insideCathedral);
    if (this.disposed || !this.active || dt <= 0) return;

    this.simTime += dt;

    // 1. Advance elapsed playback guards (handles mocks / platforms where onEnded may lag)
    for (const slot of [this.clueSlot, this.doorSlot, ...this.ambientSlots]) {
      if (slot.playing) {
        slot.elapsed += dt;
        if (slot.elapsed >= slot.duration + 0.35) {
          slot.playing = false;
          slot.assetId = null;
        }
      }
    }

    // 2. Smoothly update loop track gains (A09 north-lane wind & H01 cathedral prayer hall)
    const a09Dist = distXZ(position, this.loops.A09.asset.position);
    this.loops.A09.targetGain = insideCathedral
      ? 0
      : this.loops.A09.asset.volume * spatialAttenuation(a09Dist, this.loops.A09.asset.refDistance, this.loops.A09.asset.maxDistance);
    this.loops.H01.targetGain = insideCathedral ? this.loops.H01.asset.volume : 0;

    const smooth = 1 - Math.exp(-3.2 * dt);
    for (const track of [this.loops.A09, this.loops.H01]) {
      track.currentGain += (track.targetGain - track.currentGain) * smooth;
      if (Math.abs(track.currentGain) < 0.0005 && track.targetGain === 0) track.currentGain = 0;
      if (track.gain) track.gain.gain.value = clamp(track.currentGain, 0, 1);
    }

    // 3. Update live distance attenuation on active door / ambient / clue slots
    if (this.doorSlot.playing) {
      const d = distXZ(position, SCENE_AUDIO_MAP.D01.position);
      const att = Math.max(DOOR_MIN_ATTENUATION, spatialAttenuation(d, SCENE_AUDIO_MAP.D01.refDistance, SCENE_AUDIO_MAP.D01.maxDistance));
      this.doorSlot.ctx.volume = clamp(SCENE_AUDIO_MAP.D01.volume * att, 0, 1);
    }

    for (const slot of this.ambientSlots) {
      if (slot.playing && slot.assetId) {
        const asset = SCENE_AUDIO_MAP[slot.assetId];
        const d = distXZ(position, asset.position);
        const att = insideCathedral ? 0 : spatialAttenuation(d, asset.refDistance, asset.maxDistance);
        slot.ctx.volume = clamp(asset.volume * att, 0, 1);
      }
    }

    // 4. Update clue cooldowns & replay-after-leaving tracking (unified for all C01-C10)
    for (const asset of SCENE_AUDIO_ASSETS) {
      if (asset.category !== 'clue') continue;
      const left = this.clueCooldowns.get(asset.id) ?? 0;
      if (left > 0) this.clueCooldowns.set(asset.id, Math.max(0, left - dt));
      if (this.clueMustLeave.has(asset.id)) {
        const d = distXZ(position, asset.position);
        if (d > asset.maxDistance + 1.5) {
          this.clueMustLeave.delete(asset.id);
          this.clueCooldowns.set(asset.id, 0);
        }
      }
    }

    const plazaScale = cluePlazaScale(position.z);
    const inPlazaQuietZone = insideCathedral || plazaScale <= 0;

    // 5. Update active clue volume or stop if walked far away or into Saint Samuel Plaza / Cathedral quiet zone
    if (this.clueSlot.playing && this.clueSlot.assetId) {
      const activeAsset = SCENE_AUDIO_MAP[this.clueSlot.assetId];
      const d = distXZ(position, activeAsset.position);
      const maxHold = activeAsset.maxDistance + 2.5;
      if (inPlazaQuietZone || d > maxHold) {
        this.clueSlot.ctx.stop();
        this.clueSlot.playing = false;
        this.clueSlot.assetId = null;
      } else {
        const att = spatialAttenuation(d, activeAsset.refDistance, activeAsset.maxDistance);
        const effAtt = att * plazaScale;
        this.clueSlot.ctx.volume = clamp(activeAsset.volume * effAtt, 0, 1);
      }
    }

    if (insideCathedral) return;

    // 6. Clue selection & non-overlapping trigger scheduling (unified for all C01-C10; disabled in Saint Samuel Plaza & Cathedral)
    if (!inPlazaQuietZone && !this.clueSlot.playing) {
      let chosen: { asset: SceneAudioAsset; dist: number } | null = null;
      for (const asset of SCENE_AUDIO_ASSETS) {
        if (asset.category !== 'clue') continue;
        if (this.clueMustLeave.has(asset.id)) continue;
        if ((this.clueCooldowns.get(asset.id) ?? 0) > 0) continue;
        const d = distXZ(position, asset.position);
        if (d <= (asset.triggerDistance ?? 6.5)) {
          if (!chosen || d < chosen.dist) chosen = { asset, dist: d };
        }
      }

      if (chosen) {
        const att = spatialAttenuation(chosen.dist, chosen.asset.refDistance, chosen.asset.maxDistance);
        const effAtt = att * plazaScale;
        if (effAtt > 0 && this.playInSlot(this.clueSlot, chosen.asset, chosen.asset.volume * effAtt)) {
          this.cluePlays++;
          this.clueHistory.push({ id: chosen.asset.id, dist: +chosen.dist.toFixed(2), time: +this.simTime.toFixed(2) });
          if (this.clueHistory.length > 24) this.clueHistory.shift();
          this.clueCooldowns.set(chosen.asset.id, (chosen.asset.cooldownSec ?? 4.0) + chosen.asset.duration);
          this.clueMustLeave.add(chosen.asset.id);
        }
      }
    }

    // 7. Intermittent ambient sounds (A01-A08, A10)
    for (const asset of SCENE_AUDIO_ASSETS) {
      if (asset.category !== 'ambient' || asset.mode !== 'intermittent') continue;
      const cd = Math.max(0, (this.ambientCooldowns.get(asset.id) ?? 0) - dt);
      this.ambientCooldowns.set(asset.id, cd);
      if (cd > 0) continue;

      const d = distXZ(position, asset.position);
      if (d > asset.maxDistance) continue;

      const freeSlot = this.ambientSlots.find(s => !s.playing);
      if (!freeSlot) continue;

      const att = spatialAttenuation(d, asset.refDistance, asset.maxDistance);
      if (this.playInSlot(freeSlot, asset, asset.volume * att)) {
        this.ambientPlays++;
        this.ambientHistory.push({ id: asset.id, dist: +d.toFixed(2) });
        if (this.ambientHistory.length > 24) this.ambientHistory.shift();
        const minI = asset.minIntervalSec ?? 10;
        const maxI = asset.maxIntervalSec ?? 18;
        const nextInterval = minI + (((this.ambientPlays * 3.7 + d) % 1) * (maxI - minI));
        this.ambientCooldowns.set(asset.id, asset.duration + nextInterval);
      }
    }
  }

  resume() {
    if (this.disposed || this.active) return;
    this.active = true;
    if (this.loopCtx) {
      for (const track of [this.loops.A09, this.loops.H01]) {
        if (track.source && !track.started) {
          track.source.start(this.loopCtx.currentTime + 0.03);
          track.started = true;
        }
      }
      void this.loopCtx.resume();
    }
    // Resume only slots explicitly paused by onHide, avoiding overlapping or duplicate triggers
    for (const slot of [this.clueSlot, this.doorSlot, ...this.ambientSlots]) {
      if (slot.pausedByHide && slot.assetId) {
        slot.pausedByHide = false;
        slot.playing = true;
        slot.ctx.play();
      }
    }
  }

  pause() {
    if (this.disposed || !this.active) return;
    this.active = false;
    if (this.loopCtx) void this.loopCtx.suspend();
    for (const slot of [this.clueSlot, this.doorSlot, ...this.ambientSlots]) {
      if (slot.playing) {
        slot.pausedByHide = true;
        slot.playing = false;
        slot.ctx.pause();
      }
    }
  }

  dispose() {
    if (this.disposed) return;
    this.pause();
    this.disposed = true;
    this.cache.dispose();
    if (this.loopCtx) {
      for (const track of [this.loops.A09, this.loops.H01]) {
        if (track.source) {
          if (track.started) track.source.stop();
          track.source.disconnect();
        }
        track.gain?.disconnect();
        track.source = undefined;
        track.gain = undefined;
        track.buffer = undefined;
      }
      void this.loopCtx.close();
      this.loopCtx = undefined;
    }
    for (const slot of [this.clueSlot, this.doorSlot, ...this.ambientSlots]) {
      slot.ctx.stop();
      slot.ctx.destroy();
      slot.playing = false;
      slot.pausedByHide = false;
      slot.assetId = null;
    }
    this.ambientSlots = [];
  }

  report() {
    const c01 = SCENE_AUDIO_MAP.C01;
    const dx = c01.position[0] - this.lastPos.x;
    const dz = c01.position[2] - this.lastPos.z;
    const c01Dist = Math.hypot(dx, dz);
    // Relative bearing in degrees (0 = straight ahead along camera forward -sin(yaw), -cos(yaw))
    const fwdX = -Math.sin(this.lastYaw);
    const fwdZ = -Math.cos(this.lastYaw);
    const rightX = Math.cos(this.lastYaw);
    const rightZ = -Math.sin(this.lastYaw);
    const bearingRad = Math.atan2(dx * rightX + dz * rightZ, dx * fwdX + dz * fwdZ);

    return {
      baseUrl: SCENE_AUDIO_BASE_URL,
      active: this.active,
      disposed: this.disposed,
      insideCathedral: this.insideCathedral,
      assetCount: SCENE_AUDIO_ASSETS.length,
      loopBackend: this.loopCtx ? this.loopCtx.state : 'closed',
      loops: {
        A09: {
          loaded: !!this.loops.A09.buffer,
          started: this.loops.A09.started,
          gain: +this.loops.A09.currentGain.toFixed(4),
          targetGain: +this.loops.A09.targetGain.toFixed(4),
        },
        H01: {
          loaded: !!this.loops.H01.buffer,
          started: this.loops.H01.started,
          gain: +this.loops.H01.currentGain.toFixed(4),
          targetGain: +this.loops.H01.targetGain.toFixed(4),
        },
      },
      activeClue: this.clueSlot.playing ? this.clueSlot.assetId : null,
      activeClueVolume: this.clueSlot.playing ? +this.clueSlot.ctx.volume.toFixed(3) : 0,
      doorPlaying: this.doorSlot.playing,
      doorVolume: this.doorSlot.playing ? +this.doorSlot.ctx.volume.toFixed(3) : 0,
      doorOpenPlays: this.doorOpenPlays,
      cluePlays: this.cluePlays,
      ambientPlays: this.ambientPlays,
      activeAmbients: this.ambientSlots.filter(s => s.playing && s.assetId).map(s => s.assetId),
      daisyBeacon: {
        distance: +c01Dist.toFixed(2),
        bearingDeg: +(bearingRad * 180 / Math.PI).toFixed(1),
        audibility: +(
          (this.insideCathedral ? 0 : cluePlazaScale(this.lastPos.z)) *
          spatialAttenuation(c01Dist, c01.refDistance, c01.maxDistance)
        ).toFixed(3),
      },
      clueHistory: [...this.clueHistory],
      ambientHistory: [...this.ambientHistory],
      cache: this.cache.report(),
      errors: [...this.errors],
    };
  }
}
