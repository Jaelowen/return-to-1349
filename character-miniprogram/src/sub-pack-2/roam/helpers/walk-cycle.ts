import type { AnimationAction, AnimationMixer } from 'three';

export const WALK_ORDER = ['Walk_Swing', 'Walk_Lift', 'Walk_Outward'] as const;
export type WalkName = typeof WALK_ORDER[number];

/** Mixer-time scheduler: transitions begin at phase zero after an entire gait cycle. */
export class WalkCycle {
  private walking = false;
  private index = -1;
  private elapsed = 0;
  private completedCycles = 0;
  private active = '';
  private history: { clip: string; mixerTime: number; phase: number; completedCycles: number }[] = [];
  private transition?: { duration: number; elapsed: number; from: Record<string, number>; target: string };
  readonly period: number;
  get gaitTime() { return this.completedCycles*this.period+this.elapsed; }

  constructor(private mixer: AnimationMixer, private actions: Record<string, AnimationAction>,
    private changed: (name: string) => void = () => {}) {
    for (const name of ['Idle', ...WALK_ORDER]) if (!actions[name]) throw new Error(`缺少动作 ${name}`);
    this.period = actions.Walk_Swing.getClip().duration;
    if (this.period <= 0 || WALK_ORDER.some(name => Math.abs(actions[name].getClip().duration - this.period) > 1e-6)) {
      throw new Error('三段行走动作必须具有相同的有效周期');
    }
  }

  private blendTo(name: string, seconds: number) {
    const from: Record<string, number> = {};
    for (const [key, action] of Object.entries(this.actions)) {
      from[key] = action.isRunning() ? action.getEffectiveWeight() : 0;
      action.stopFading();
    }
    const next = this.actions[name], previousIdleTime = next.time;
    next.reset().setEffectiveTimeScale(1).play();
    if (name === 'Idle' && from.Idle > 0) next.time = previousIdleTime;
    this.transition = seconds > 0 ? { duration: seconds, elapsed: 0, from, target: name } : undefined;
    for (const [key, action] of Object.entries(this.actions)) {
      action.setEffectiveWeight(seconds > 0 ? from[key] : Number(key === name));
      if (seconds === 0 && key !== name) action.stop().setEffectiveWeight(0);
    }
    this.active = name;
    this.history.push({ clip: name, mixerTime: this.mixer.time, phase: 0, completedCycles: this.completedCycles });
    if (this.history.length > 60) this.history.shift();
    this.changed(name);
  }

  private advanceMixer(seconds: number) {
    const transition = this.transition;
    if (transition) {
      transition.elapsed += seconds;
      const alpha = Math.min(1, transition.elapsed / transition.duration);
      for (const [key, action] of Object.entries(this.actions)) {
        action.setEffectiveWeight(transition.from[key] * (1 - alpha) + Number(key === transition.target) * alpha);
      }
      if (alpha === 1) {
        for (const [key, action] of Object.entries(this.actions)) {
          if (key !== transition.target) action.stop().setEffectiveWeight(0);
        }
        this.transition = undefined;
      }
    }
    this.mixer.update(seconds);
  }

  start() {
    if (this.walking) return;
    this.walking = true; this.index = 0; this.elapsed = 0; this.completedCycles = 0; this.history = [];
    // A new walking session always begins at Swing's initial foot contact.
    this.blendTo(WALK_ORDER[0], .25);
  }

  stop(fade = .3) {
    if (!this.walking && this.active === 'Idle' && this.actions.Idle.isRunning()) return;
    this.walking = false; this.index = -1; this.elapsed = 0;
    this.blendTo('Idle', fade);
  }

  update(seconds: number) {
    if (!Number.isFinite(seconds) || seconds < 0) throw new Error('无效动画时间增量');
    if (!this.walking) { this.advanceMixer(seconds); return; }
    let remaining = seconds;
    while (remaining > 1e-10) {
      const step = Math.min(remaining, this.period - this.elapsed);
      this.advanceMixer(step); this.elapsed += step; remaining -= step;
      if (this.elapsed >= this.period - 1e-9) {
        // Both actions are at the same landing phase; only the free arm differs.
        this.actions[WALK_ORDER[this.index]].time = 0;
        this.completedCycles++; this.elapsed = 0; this.index = (this.index + 1) % WALK_ORDER.length;
        this.blendTo(WALK_ORDER[this.index], .18);
      }
    }
  }

  report() {
    return { walking: this.walking, active: this.active, phaseSeconds: this.elapsed,
      completedCycles: this.completedCycles, period: this.period, order: [...WALK_ORDER], history: this.history.map(x => ({ ...x })) };
  }
}
