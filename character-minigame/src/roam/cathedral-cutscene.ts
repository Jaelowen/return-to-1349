import * as THREE from '../helpers/three-setup';
import { NIGHT } from './rainy-night-settings';
import type { SavedPlayerPose } from './storm-cutscene';

export type CathedralCutscenePhase =
  | 'idle'
  | 'player-breath'
  | 'plaza-approach'
  | 'door-opening'
  | 'nave-starlight'
  | 'sanctuary-hold'
  | 'complete';

export type CathedralAudioCue = 'H02' | 'H03';

export interface StarCutsceneState {
  normalized: number;
  emissive: number;
}

export interface CathedralCutsceneFrame {
  active: boolean;
  phase: CathedralCutscenePhase;
  cameraPosition: THREE.Vector3 | null;
  cameraTarget: THREE.Vector3 | null;
  rainCenterOverride: THREE.Vector3 | null;
  rainRecenterNeeded: boolean;
  umbrellaDryEnabled: boolean;
  streetRainGain: number | null;
  umbrellaRainGain: number | null;
  hallLoopOverride: number | null;
  interiorFactorOverride: number | null;
  starBounceScale: number | null;
  openDoorsNeeded: boolean;
  starStates: StarCutsceneState[] | null;
  audioCues: CathedralAudioCue[];
  justFinished: boolean;
}

/**
 * 5-beat 12.65s timeline for the 7th-clue Saint Samuel Cathedral opening & 7-star illumination cutscene.
 * - Beat 0 (0.00-0.65s, player-breath): player camera, stops move/HUD/clues, preserves rain seamlessly.
 * - Beat 1 (0.65-2.35s, plaza-approach): cuts to plaza centerline low-angle establishing shot; street rain stays 0.55 while close umbrella rain fades out over 0.35s.
 * - Beat 2 (2.35-4.55s, door-opening): t=2.35s triggers Door_Open (1.875s) + D01 (cutscene gain 0.88); interior candlelight eases up to 0.28.
 * - Beat 3 (4.55-9.85s, nave-starlight): one-take glide into nave; t=4.85s cross-threshold acoustic switch (0.85s: street rain 0.55->0.154, H01 0->0.58); t=5.45..9.17s lights StarLight_01..07 left-to-right every 0.62s with H02 (2 alternating slots), 0.38s emissive swell (0->2.45->1.75) + shafts + sanctuary bounce rising k/7 -> 1.0; t=9.35s triggers H03.
 * - Beat 4 (9.85-12.65s, sanctuary-hold): subtle breathing push-in on Dark Sacred Emblem & 7-star arc; t=12.65s restores player pose/camera, rain center, street rain 0.55, 0.65s umbrella rain fade-in, H01 fade-out, and switches cathedral to always-open + 7 stars steady lit.
 */
export const CATHEDRAL_TIMELINE = {
  breathEnd: 0.65,
  plazaEnd: 2.35,
  doorOpenAt: 2.35,
  doorAnimSec: 1.875,
  doorOpeningEnd: 4.55,
  thresholdCrossAt: 4.85,
  thresholdFadeSec: 0.85,
  lookTiltStart: 6.00,
  starStartAt: 5.45,
  starIntervalSec: 0.62,
  starCount: 7,
  starIgniteSec: 0.38,
  starPeakEmissive: 2.45,
  starSteadyEmissive: 1.75,
  altarResonanceAt: 9.35,
  naveEnd: 9.85,
  cutBackSec: 12.65,
  umbrellaFadeOutSec: 0.35,
  umbrellaFadeInSec: 0.65,
  doorOpeningInteriorTarget: 0.28,
  hallLoopTarget: 0.58,
} as const;

const PLAZA_POS_START = new THREE.Vector3(0, 2.05, -37.2);
const PLAZA_POS_END = new THREE.Vector3(0, 2.25, -42.4);
const PLAZA_LOOK_START = new THREE.Vector3(0, 6.20, -47.1);
const PLAZA_LOOK_END = new THREE.Vector3(0, 3.30, -47.1);

const DOOR_POS_END = new THREE.Vector3(0, 2.40, -45.3);
const DOOR_LOOK_END = new THREE.Vector3(0, 3.55, -66.0);

const NAVE_POS_END = new THREE.Vector3(0, 2.85, -65.2);
const NAVE_LOOK_MID = new THREE.Vector3(0, 4.60, -76.5);
const NAVE_LOOK_END = new THREE.Vector3(0, 7.25, -77.0);

const HOLD_POS_END = new THREE.Vector3(0, 2.95, -66.0);
const PLAZA_RAIN_CENTER = new THREE.Vector3(0, 0.16, -40.0);

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep01(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/**
 * Unified dt-driven pausable timeline for the 7th-clue Saint Samuel Cathedral cutscene.
 * Independent from StormCutscene; freezes cleanly on onHide and resumes seamlessly on onShow.
 */
export class CathedralCutscene {
  private phase: CathedralCutscenePhase = 'idle';
  private triggered = false;
  private running = false;
  private completed = false;
  private triggerClueId: string | null = null;
  private elapsed = 0;
  private postCutsceneElapsed = 0;
  private savedPose: SavedPlayerPose | null = null;

  private firedDoorOpen = false;
  private firedStars: boolean[] = Array(CATHEDRAL_TIMELINE.starCount).fill(false);
  private litStarCount = 0;
  private h02CueCount = 0;
  private firedAltarResonance = false;
  private rainRecenteredForPlaza = false;
  private rainRecenteredForPlayer = false;

  private readonly camPos = new THREE.Vector3();
  private readonly camTarget = new THREE.Vector3();

  get active(): boolean { return this.running; }
  get hasTriggered(): boolean { return this.triggered; }
  get isCompleted(): boolean { return this.completed; }
  get currentPhase(): CathedralCutscenePhase { return this.phase; }
  get pose(): SavedPlayerPose | null {
    return this.savedPose
      ? { ...this.savedPose, position: [...this.savedPose.position] as [number, number, number] }
      : null;
  }

  /** Lock & start the one-time 7th-clue cathedral cutscene. Returns false if already triggered. */
  start(clueId: string, pose: SavedPlayerPose): boolean {
    if (this.triggered) return false;
    this.triggered = true;
    this.running = true;
    this.completed = false;
    this.triggerClueId = clueId;
    this.savedPose = {
      position: [pose.position[0], pose.position[1], pose.position[2]],
      heading: pose.heading,
      yaw: pose.yaw,
      pitch: pose.pitch,
    };
    this.phase = 'player-breath';
    this.elapsed = 0;
    this.postCutsceneElapsed = 0;
    this.firedDoorOpen = false;
    this.firedStars = Array(CATHEDRAL_TIMELINE.starCount).fill(false);
    this.litStarCount = 0;
    this.h02CueCount = 0;
    this.firedAltarResonance = false;
    this.rainRecenteredForPlaza = false;
    this.rainRecenteredForPlayer = false;
    return true;
  }

  /** Restore post-7th-clue completed state directly from a save slot to prevent cutscene replay. */
  restoreCompleted(): void {
    this.triggered = true;
    this.running = false;
    this.completed = true;
    this.phase = 'complete';
    this.elapsed = CATHEDRAL_TIMELINE.cutBackSec;
    this.postCutsceneElapsed = CATHEDRAL_TIMELINE.umbrellaFadeInSec;
    this.firedDoorOpen = true;
    this.firedStars = Array(CATHEDRAL_TIMELINE.starCount).fill(true);
    this.litStarCount = CATHEDRAL_TIMELINE.starCount;
    this.firedAltarResonance = true;
    this.rainRecenteredForPlaza = true;
    this.rainRecenteredForPlayer = true;
  }

  private computeStarStates(t: number): StarCutsceneState[] {
    const T = CATHEDRAL_TIMELINE;
    const states: StarCutsceneState[] = [];
    for (let k = 0; k < T.starCount; k++) {
      const startAt = T.starStartAt + k * T.starIntervalSec;
      if (t < startAt) {
        states.push({ normalized: 0, emissive: 0 });
      } else {
        const u = clamp((t - startAt) / T.starIgniteSec, 0, 1);
        const normalized = smoothstep01(u);
        let emissive: number;
        if (u < 0.45) {
          emissive = smoothstep01(u / 0.45) * T.starPeakEmissive;
        } else {
          const settleU = smoothstep01((u - 0.45) / 0.55);
          emissive = T.starPeakEmissive + (T.starSteadyEmissive - T.starPeakEmissive) * settleU;
        }
        states.push({ normalized, emissive });
      }
    }
    return states;
  }

  step(dt: number, insideCathedral: boolean): CathedralCutsceneFrame {
    const safeDt = Math.max(0, Math.min(dt, 0.1));
    const T = CATHEDRAL_TIMELINE;
    const audioCues: CathedralAudioCue[] = [];

    if (!this.running) {
      if (this.completed && this.postCutsceneElapsed < T.umbrellaFadeInSec) {
        this.postCutsceneElapsed += safeDt;
        const umbFade = clamp(this.postCutsceneElapsed / T.umbrellaFadeInSec, 0, 1);
        return {
          active: false,
          phase: 'complete',
          cameraPosition: null,
          cameraTarget: null,
          rainCenterOverride: null,
          rainRecenterNeeded: false,
          umbrellaDryEnabled: true,
          streetRainGain: null,
          umbrellaRainGain: insideCathedral ? 0 : NIGHT.audio.umbrellaVolume * umbFade,
          hallLoopOverride: null,
          interiorFactorOverride: null,
          starBounceScale: null,
          openDoorsNeeded: false,
          starStates: null,
          audioCues,
          justFinished: false,
        };
      }
      return {
        active: false,
        phase: this.phase,
        cameraPosition: null,
        cameraTarget: null,
        rainCenterOverride: null,
        rainRecenterNeeded: false,
        umbrellaDryEnabled: true,
        streetRainGain: null,
        umbrellaRainGain: null,
        hallLoopOverride: null,
        interiorFactorOverride: null,
        starBounceScale: null,
        openDoorsNeeded: false,
        starStates: null,
        audioCues,
        justFinished: false,
      };
    }

    this.elapsed += safeDt;
    const t = this.elapsed;

    // 1. One-shot event triggers (ordered left-to-right StarLight_01..07 -> H03)
    let openDoorsNeeded = false;
    if (!this.firedDoorOpen && t >= T.doorOpenAt) {
      this.firedDoorOpen = true;
      openDoorsNeeded = true;
    }
    for (let k = 0; k < T.starCount; k++) {
      const starAt = T.starStartAt + k * T.starIntervalSec;
      if (!this.firedStars[k] && t >= starAt) {
        this.firedStars[k] = true;
        this.litStarCount = Math.max(this.litStarCount, k + 1);
        this.h02CueCount++;
        audioCues.push('H02');
      }
    }
    if (!this.firedAltarResonance && t >= T.altarResonanceAt) {
      this.firedAltarResonance = true;
      audioCues.push('H03');
    }

    // 2. Completion at t = 12.65s -> cut back to saved player pose & hand off permanently open cathedral
    if (t >= T.cutBackSec) {
      this.running = false;
      this.completed = true;
      this.phase = 'complete';
      this.postCutsceneElapsed = 0;
      const needRecenter = !this.rainRecenteredForPlayer;
      this.rainRecenteredForPlayer = true;
      const allSteady: StarCutsceneState[] = Array.from({ length: T.starCount }, () => ({
        normalized: 1,
        emissive: T.starSteadyEmissive,
      }));
      return {
        active: false,
        phase: 'complete',
        cameraPosition: null,
        cameraTarget: null,
        rainCenterOverride: null,
        rainRecenterNeeded: needRecenter,
        umbrellaDryEnabled: true,
        streetRainGain: insideCathedral ? NIGHT.audio.streetVolume * 0.28 : NIGHT.audio.streetVolume,
        umbrellaRainGain: 0,
        hallLoopOverride: null,
        interiorFactorOverride: null,
        starBounceScale: null,
        openDoorsNeeded,
        starStates: allSteady,
        audioCues,
        justFinished: true,
      };
    }

    // 3. Beat 0 (0.00-0.65s): player original camera, keep street & umbrella rain uninterrupted
    if (t < T.breathEnd) {
      this.phase = 'player-breath';
      return {
        active: true,
        phase: this.phase,
        cameraPosition: null,
        cameraTarget: null,
        rainCenterOverride: null,
        rainRecenterNeeded: false,
        umbrellaDryEnabled: true,
        streetRainGain: insideCathedral ? NIGHT.audio.streetVolume * 0.28 : NIGHT.audio.streetVolume,
        umbrellaRainGain: insideCathedral ? 0 : NIGHT.audio.umbrellaVolume,
        hallLoopOverride: null,
        interiorFactorOverride: 0,
        starBounceScale: 0,
        openDoorsNeeded,
        starStates: this.computeStarStates(t),
        audioCues,
        justFinished: false,
      };
    }

    // Recenter rain onto cathedral plaza once upon cutting away from player at t = 0.65s
    let rainRecenterNeeded = false;
    if (!this.rainRecenteredForPlaza) {
      this.rainRecenteredForPlaza = true;
      rainRecenterNeeded = true;
    }

    const starStates = this.computeStarStates(t);

    // 4. Beat 1 (0.65-2.35s): plaza establishing shot; street rain full 0.55, umbrella rain fades 0.23 -> 0 over 0.35s
    if (t < T.plazaEnd) {
      this.phase = 'plaza-approach';
      const u = smoothstep01((t - T.breathEnd) / (T.plazaEnd - T.breathEnd));
      this.camPos.copy(PLAZA_POS_START).lerp(PLAZA_POS_END, u);
      this.camTarget.copy(PLAZA_LOOK_START).lerp(PLAZA_LOOK_END, u);
      const umbOut = 1 - clamp((t - T.breathEnd) / T.umbrellaFadeOutSec, 0, 1);
      return {
        active: true,
        phase: this.phase,
        cameraPosition: this.camPos,
        cameraTarget: this.camTarget,
        rainCenterOverride: PLAZA_RAIN_CENTER,
        rainRecenterNeeded,
        umbrellaDryEnabled: false,
        streetRainGain: NIGHT.audio.streetVolume,
        umbrellaRainGain: NIGHT.audio.umbrellaVolume * umbOut,
        hallLoopOverride: 0,
        interiorFactorOverride: 0,
        starBounceScale: 0,
        openDoorsNeeded,
        starStates,
        audioCues,
        justFinished: false,
      };
    }

    // 5. Beat 2 (2.35-4.55s): double doors swing inward + interior candlelight rises gently to ~0.28
    if (t < T.doorOpeningEnd) {
      this.phase = 'door-opening';
      const u = smoothstep01((t - T.plazaEnd) / (T.doorOpeningEnd - T.plazaEnd));
      this.camPos.copy(PLAZA_POS_END).lerp(DOOR_POS_END, u);
      this.camTarget.copy(PLAZA_LOOK_END).lerp(DOOR_LOOK_END, u);
      const openU = smoothstep01((t - T.doorOpenAt) / T.doorAnimSec);
      return {
        active: true,
        phase: this.phase,
        cameraPosition: this.camPos,
        cameraTarget: this.camTarget,
        rainCenterOverride: PLAZA_RAIN_CENTER,
        rainRecenterNeeded,
        umbrellaDryEnabled: false,
        streetRainGain: NIGHT.audio.streetVolume,
        umbrellaRainGain: 0,
        hallLoopOverride: 0,
        interiorFactorOverride: T.doorOpeningInteriorTarget * openU,
        starBounceScale: 0,
        openDoorsNeeded,
        starStates,
        audioCues,
        justFinished: false,
      };
    }

    // 6. Beat 3 (4.55-9.85s): one-take glide into nave + cross-threshold sound switch + 7 stars left-to-right
    if (t < T.naveEnd) {
      this.phase = 'nave-starlight';
      const posU = smoothstep01((t - T.doorOpeningEnd) / (T.naveEnd - T.doorOpeningEnd));
      this.camPos.copy(DOOR_POS_END).lerp(NAVE_POS_END, posU);
      if (t < T.lookTiltStart) {
        const lookU = smoothstep01((t - T.doorOpeningEnd) / (T.lookTiltStart - T.doorOpeningEnd));
        this.camTarget.copy(DOOR_LOOK_END).lerp(NAVE_LOOK_MID, lookU);
      } else {
        const tiltU = smoothstep01((t - T.lookTiltStart) / (T.naveEnd - T.lookTiltStart));
        this.camTarget.copy(NAVE_LOOK_MID).lerp(NAVE_LOOK_END, tiltU);
      }

      const crossU = clamp((t - T.thresholdCrossAt) / T.thresholdFadeSec, 0, 1);
      const streetRainGain = NIGHT.audio.streetVolume * (1 - 0.72 * crossU);
      const hallLoopOverride = T.hallLoopTarget * crossU;

      const enterU = smoothstep01((t - T.doorOpeningEnd) / 1.30);
      const interiorFactorOverride = T.doorOpeningInteriorTarget + (1 - T.doorOpeningInteriorTarget) * enterU;
      const starBounceScale = starStates.reduce((acc, s) => acc + s.normalized, 0) / T.starCount;

      return {
        active: true,
        phase: this.phase,
        cameraPosition: this.camPos,
        cameraTarget: this.camTarget,
        rainCenterOverride: PLAZA_RAIN_CENTER,
        rainRecenterNeeded,
        umbrellaDryEnabled: false,
        streetRainGain,
        umbrellaRainGain: 0,
        hallLoopOverride,
        interiorFactorOverride,
        starBounceScale,
        openDoorsNeeded,
        starStates,
        audioCues,
        justFinished: false,
      };
    }

    // 7. Beat 4 (9.85-12.65s): altar resonance hold with gentle breathing push-in
    this.phase = 'sanctuary-hold';
    const holdU = smoothstep01((t - T.naveEnd) / (T.cutBackSec - T.naveEnd));
    this.camPos.copy(NAVE_POS_END).lerp(HOLD_POS_END, holdU);
    this.camTarget.copy(NAVE_LOOK_END);

    return {
      active: true,
      phase: this.phase,
      cameraPosition: this.camPos,
      cameraTarget: this.camTarget,
      rainCenterOverride: PLAZA_RAIN_CENTER,
      rainRecenterNeeded,
      umbrellaDryEnabled: false,
      streetRainGain: NIGHT.audio.streetVolume * 0.28,
      umbrellaRainGain: 0,
      hallLoopOverride: T.hallLoopTarget,
      interiorFactorOverride: 1.0,
      starBounceScale: 1.0,
      openDoorsNeeded,
      starStates,
      audioCues,
      justFinished: false,
    };
  }

  report() {
    return {
      active: this.running,
      triggered: this.triggered,
      completed: this.completed,
      phase: this.phase,
      triggerClueId: this.triggerClueId,
      elapsed: +this.elapsed.toFixed(3),
      litStarCount: this.litStarCount,
      fired: {
        D01: this.firedDoorOpen,
        H02Count: this.h02CueCount,
        H03: this.firedAltarResonance,
      },
      savedPose: this.pose,
    };
  }
}
