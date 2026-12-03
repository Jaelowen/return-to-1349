import * as THREE from '../helpers/three-setup';
import { NIGHT } from './rainy-night-settings';

export type WeatherMode = 'fog-only' | 'cutscene' | 'rain-only';
export type StormPhase =
  | 'idle'
  | 'oracle-player-view'
  | 'oracle-main-street'
  | 'wind-clearing'
  | 'lightning-flash'
  | 'thunder-rain'
  | 'complete';

export type StormAudioCue = 'S01' | 'S02' | 'S03';

export interface SavedPlayerPose {
  position: [number, number, number];
  heading: number;
  yaw: number;
  pitch: number;
}

export interface StormCutsceneFrame {
  weatherMode: WeatherMode;
  phase: StormPhase;
  cutsceneActive: boolean;
  cameraPosition: THREE.Vector3 | null;
  cameraTarget: THREE.Vector3 | null;
  clearFrontX: number;
  clearWidth: number;
  fogDensityScale: number;
  fogGustBoost: number;
  lightningIntensity: number;
  rainIntensity: number;
  rainCenterOverride: THREE.Vector3 | null;
  rainRecenterNeeded: boolean;
  umbrellaDryEnabled: boolean;
  streetRainGain: number;
  umbrellaRainGain: number;
  audioCues: StormAudioCue[];
  justFinished: boolean;
}

/**
 * Calibrated directly to the Stage 1 selected storm assets (F1 timing):
 * - S01.mp3 (Oracle B, 5.328s): "奇克" 0.08–1.02s, natural pause 1.02–1.60s (midpoint 1.31s), "你越界了。" 1.60–2.98s + sky echo
 * - S02.mp3 (Wind A, 5.568s): enters at 3.10s, peaks ~5.90s, tails ~8.67s; 5.20s sweep (3.10–8.30s, width 24m, p^1.85) reveals the 4 visible gas lamps across ~4.15–6.35s right over the wind peak
 * - In-cloud flash at 8.50s (0.05s rise + 0.04s guaranteed peak + 0.25s decay), +0.60s -> S03.mp3 (Thunder A, 7.056s) at 9.10s
 * - Rain starts on main street at 10.30s, cuts back to Audrey at 13.50s with close umbrella rain & control restored.
 */
export const STORM_TIMELINE = {
  oracleStart: 0.0,
  cameraCutSec: 1.31,
  windStart: 3.10,
  fogClearEnd: 8.30,
  fogClearStartX: -18.0,
  fogClearEndX: 98.0,
  fogClearWidth: 24.0,
  flashStart: 8.50,
  flashRiseSec: 0.05,
  flashPeakHoldSec: 0.04,
  flashDecaySec: 0.25,
  thunderStart: 9.10,
  rainStart: 10.30,
  rainStreakFadeSec: 1.10,
  streetRainFadeSec: 1.30,
  cutBackSec: 13.50,
  umbrellaFadeSec: 0.65,
} as const;

// West side of Main Street, slightly above eye height, looking obliquely east:
// Frames 4 depth-layered gas lamps (number-22, south-corner, east-south, east-north)
// plus an open patch of textured overcast cloud sky directly above the east-end rooftops.
const MAIN_CAM_START = new THREE.Vector3(-17.5, 2.35, 2.35);
const MAIN_CAM_END = new THREE.Vector3(-14.0, 2.50, 1.95);
const MAIN_LOOK_START = new THREE.Vector3(18.0, 4.90, -0.35);
const MAIN_LOOK_END = new THREE.Vector3(24.0, 5.20, -0.25);
const MAIN_STREET_RAIN_CENTER = new THREE.Vector3(-6.0, 0.16, 0.0);

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep01(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/**
 * Unified pausable timeline for the 5th-clue Lord of Storms weather cutscene.
 * Driven exclusively by frame dt so onHide freezes cleanly and onShow resumes seamlessly.
 */
export class StormCutscene {
  private weatherMode: WeatherMode = 'fog-only';
  private phase: StormPhase = 'idle';
  private triggered = false;
  private triggerClueId: string | null = null;
  private elapsed = 0;
  private postRainElapsed = 0;
  private savedPose: SavedPlayerPose | null = null;
  private firedOracle = false;
  private firedWind = false;
  private firedThunder = false;
  private peakFlashEmitted = false;
  private peakFlashFrames = 0;
  private rainRecenteredForMainStreet = false;
  private rainRecenteredForPlayer = false;
  private lastFlashIntensity = 0;
  private lastClearFrontX = -1000;
  private lastRainIntensity = 0;
  private readonly camPos = new THREE.Vector3();
  private readonly camTarget = new THREE.Vector3();

  get mode(): WeatherMode { return this.weatherMode; }
  get active(): boolean { return this.weatherMode === 'cutscene'; }
  get hasTriggered(): boolean { return this.triggered; }
  get pose(): SavedPlayerPose | null {
    return this.savedPose ? { ...this.savedPose, position: [...this.savedPose.position] as [number, number, number] } : null;
  }

  /** Lock & start the one-time cutscene. Returns false if already triggered this session. */
  start(clueId: string, pose: SavedPlayerPose): boolean {
    if (this.triggered) return false;
    this.triggered = true;
    this.triggerClueId = clueId;
    this.savedPose = {
      position: [pose.position[0], pose.position[1], pose.position[2]],
      heading: pose.heading,
      yaw: pose.yaw,
      pitch: pose.pitch,
    };
    this.weatherMode = 'cutscene';
    this.phase = 'oracle-player-view';
    this.elapsed = 0;
    this.postRainElapsed = 0;
    this.firedOracle = false;
    this.firedWind = false;
    this.firedThunder = false;
    this.peakFlashEmitted = false;
    this.peakFlashFrames = 0;
    this.rainRecenteredForMainStreet = false;
    this.rainRecenteredForPlayer = false;
    this.lastFlashIntensity = 0;
    this.lastClearFrontX = -1000;
    this.lastRainIntensity = 0;
    return true;
  }

  /** Restore post-storm rain-only weather state directly from a save slot without replaying the cutscene. */
  restoreCompleted(): void {
    this.weatherMode = 'rain-only';
    this.phase = 'complete';
    this.triggered = true;
    this.elapsed = STORM_TIMELINE.cutBackSec;
    this.postRainElapsed = STORM_TIMELINE.umbrellaFadeSec;
    this.firedOracle = true;
    this.firedWind = true;
    this.firedThunder = true;
    this.peakFlashEmitted = true;
    this.rainRecenteredForMainStreet = true;
    this.rainRecenteredForPlayer = true;
    this.lastFlashIntensity = 0;
    this.lastClearFrontX = 200;
    this.lastRainIntensity = 1;
  }

  step(dt: number, insideCathedral: boolean): StormCutsceneFrame {
    const safeDt = Math.max(0, Math.min(dt, 0.1));
    const audioCues: StormAudioCue[] = [];

    if (this.weatherMode === 'fog-only') {
      return {
        weatherMode: 'fog-only',
        phase: 'idle',
        cutsceneActive: false,
        cameraPosition: null,
        cameraTarget: null,
        clearFrontX: -1000,
        clearWidth: STORM_TIMELINE.fogClearWidth,
        fogDensityScale: 1,
        fogGustBoost: 0,
        lightningIntensity: 0,
        rainIntensity: 0,
        rainCenterOverride: null,
        rainRecenterNeeded: false,
        umbrellaDryEnabled: true,
        streetRainGain: 0,
        umbrellaRainGain: 0,
        audioCues,
        justFinished: false,
      };
    }

    if (this.weatherMode === 'rain-only') {
      this.postRainElapsed += safeDt;
      const umbFade = clamp(this.postRainElapsed / STORM_TIMELINE.umbrellaFadeSec, 0, 1);
      const streetGain = insideCathedral ? NIGHT.audio.streetVolume * 0.28 : NIGHT.audio.streetVolume;
      const umbGain = insideCathedral ? 0 : NIGHT.audio.umbrellaVolume * umbFade;
      this.lastFlashIntensity = 0;
      this.lastClearFrontX = 200;
      this.lastRainIntensity = 1;
      return {
        weatherMode: 'rain-only',
        phase: 'complete',
        cutsceneActive: false,
        cameraPosition: null,
        cameraTarget: null,
        clearFrontX: 200,
        clearWidth: STORM_TIMELINE.fogClearWidth,
        fogDensityScale: 0,
        fogGustBoost: 0,
        lightningIntensity: 0,
        rainIntensity: 1,
        rainCenterOverride: null,
        rainRecenterNeeded: false,
        umbrellaDryEnabled: true,
        streetRainGain: streetGain,
        umbrellaRainGain: umbGain,
        audioCues,
        justFinished: false,
      };
    }

    // Active cutscene progression
    const prevElapsed = this.elapsed;
    this.elapsed += safeDt;
    const t = this.elapsed;
    const T = STORM_TIMELINE;

    // 1. One-shot cutscene audio cues
    if (!this.firedOracle && t >= T.oracleStart) {
      this.firedOracle = true;
      audioCues.push('S01');
    }
    if (!this.firedWind && t >= T.windStart) {
      this.firedWind = true;
      audioCues.push('S02');
    }
    if (!this.firedThunder && t >= T.thunderStart) {
      this.firedThunder = true;
      audioCues.push('S03');
    }

    // 2. Check completion & cut back to Audrey
    if (t >= T.cutBackSec) {
      this.weatherMode = 'rain-only';
      this.phase = 'complete';
      this.postRainElapsed = 0;
      const needRecenter = !this.rainRecenteredForPlayer;
      this.rainRecenteredForPlayer = true;
      this.lastFlashIntensity = 0;
      this.lastClearFrontX = 200;
      this.lastRainIntensity = 1;
      return {
        weatherMode: 'rain-only',
        phase: 'complete',
        cutsceneActive: false,
        cameraPosition: null,
        cameraTarget: null,
        clearFrontX: 200,
        clearWidth: T.fogClearWidth,
        fogDensityScale: 0,
        fogGustBoost: 0,
        lightningIntensity: 0,
        rainIntensity: 1,
        rainCenterOverride: null,
        rainRecenterNeeded: needRecenter,
        umbrellaDryEnabled: true,
        streetRainGain: insideCathedral ? NIGHT.audio.streetVolume * 0.28 : NIGHT.audio.streetVolume,
        umbrellaRainGain: 0,
        audioCues,
        justFinished: true,
      };
    }

    // 3. Camera control: player original view for "奇克", then cut inside pause (1.31s) to Main Street west side
    let cameraPosition: THREE.Vector3 | null = null;
    let cameraTarget: THREE.Vector3 | null = null;
    if (t >= T.cameraCutSec) {
      const camU = smoothstep01((t - T.cameraCutSec) / (T.cutBackSec - T.cameraCutSec));
      this.camPos.copy(MAIN_CAM_START).lerp(MAIN_CAM_END, camU);
      this.camTarget.copy(MAIN_LOOK_START).lerp(MAIN_LOOK_END, camU);
      cameraPosition = this.camPos;
      cameraTarget = this.camTarget;
    }

    // 4. West-to-east fog clearing front & wind gust turbulence (F1 power curve p^1.85)
    let clearFrontX = -1000;
    let fogDensityScale = 1;
    let fogGustBoost = 0;
    if (t >= T.windStart && t < T.fogClearEnd) {
      const p = clamp((t - T.windStart) / (T.fogClearEnd - T.windStart), 0, 1);
      const sweep = Math.pow(p, 1.85);
      clearFrontX = T.fogClearStartX + sweep * (T.fogClearEndX - T.fogClearStartX);
      fogGustBoost = Math.sin(p * Math.PI);
      // Smoothly bring remaining city-wide density to zero at the far east edge so skipping fog pass never pops
      fogDensityScale = p < 0.85 ? 1 : 1 - smoothstep01((p - 0.85) / 0.15);
    } else if (t >= T.fogClearEnd) {
      clearFrontX = 200;
      fogDensityScale = 0;
      fogGustBoost = 0;
    }

    // 5. In-cloud eastern lightning flash (0.05s rise + 0.04s guaranteed peak + 0.25s decay)
    let lightningIntensity = 0;
    const flashPeakStart = T.flashStart + T.flashRiseSec;
    const flashPeakEnd = flashPeakStart + T.flashPeakHoldSec;
    const flashEnd = flashPeakEnd + T.flashDecaySec;
    if (!this.peakFlashEmitted && prevElapsed < flashPeakStart && t >= flashPeakEnd) {
      // Frame-rate guard: even at very low FPS (e.g., 15-20 FPS), guarantee at least one visible peak frame
      lightningIntensity = 1;
      this.peakFlashEmitted = true;
      this.peakFlashFrames++;
    } else if (t >= T.flashStart && t < flashPeakStart) {
      lightningIntensity = clamp((t - T.flashStart) / T.flashRiseSec, 0, 1);
    } else if (t >= flashPeakStart && t < flashPeakEnd) {
      lightningIntensity = 1;
      this.peakFlashEmitted = true;
      this.peakFlashFrames++;
    } else if (t >= flashPeakEnd && t < flashEnd) {
      const decayU = clamp((t - flashPeakEnd) / T.flashDecaySec, 0, 1);
      lightningIntensity = Math.pow(1 - decayU, 1.85);
    }

    // 6. Main street rain onset (visible streaks around main street lamps + street rain loop, umbrella rain stays 0)
    let rainIntensity = 0;
    let rainCenterOverride: THREE.Vector3 | null = null;
    let rainRecenterNeeded = false;
    let streetRainGain = 0;
    if (t >= T.rainStart) {
      rainIntensity = clamp((t - T.rainStart) / T.rainStreakFadeSec, 0, 1);
      rainCenterOverride = MAIN_STREET_RAIN_CENTER;
      if (!this.rainRecenteredForMainStreet) {
        this.rainRecenteredForMainStreet = true;
        rainRecenterNeeded = true;
      }
      streetRainGain = NIGHT.audio.streetVolume * clamp((t - T.rainStart) / T.streetRainFadeSec, 0, 1);
    }

    // 7. Semantic phase label for diagnostics
    if (t < T.cameraCutSec) this.phase = 'oracle-player-view';
    else if (t < T.windStart) this.phase = 'oracle-main-street';
    else if (t < T.flashStart) this.phase = 'wind-clearing';
    else if (t < T.thunderStart) this.phase = 'lightning-flash';
    else this.phase = 'thunder-rain';

    this.lastFlashIntensity = lightningIntensity;
    this.lastClearFrontX = clearFrontX;
    this.lastRainIntensity = rainIntensity;

    return {
      weatherMode: 'cutscene',
      phase: this.phase,
      cutsceneActive: true,
      cameraPosition,
      cameraTarget,
      clearFrontX,
      clearWidth: T.fogClearWidth,
      fogDensityScale,
      fogGustBoost,
      lightningIntensity,
      rainIntensity,
      rainCenterOverride,
      rainRecenterNeeded,
      umbrellaDryEnabled: false,
      streetRainGain,
      umbrellaRainGain: 0,
      audioCues,
      justFinished: false,
    };
  }

  report() {
    return {
      weatherMode: this.weatherMode,
      phase: this.phase,
      active: this.active,
      triggered: this.triggered,
      triggerClueId: this.triggerClueId,
      elapsed: +this.elapsed.toFixed(3),
      fired: { S01: this.firedOracle, S02: this.firedWind, S03: this.firedThunder },
      peakFlashEmitted: this.peakFlashEmitted,
      peakFlashFrames: this.peakFlashFrames,
      lastFlashIntensity: +this.lastFlashIntensity.toFixed(4),
      lastClearFrontX: +this.lastClearFrontX.toFixed(2),
      lastRainIntensity: +this.lastRainIntensity.toFixed(4),
      savedPose: this.pose,
    };
  }
}
