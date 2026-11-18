import { NIGHT } from './rainy-night-settings';

/** Follows mixer gait time, gated by swept-collision displacement, never joystick intent. */
export class FootstepPhase {
  private travel = 0;
  count = 0;
  lastFoot = '';
  update(before: number, after: number, period: number, distance: number, moving: boolean,
    play: (foot: string) => void) {
    if (!moving) { this.reset(); return; }
    this.travel += distance;
    let foot = '';
    for (const contact of NIGHT.audio.contacts) {
      const from = before/period-contact.phase, to = after/period-contact.phase;
      if (Math.floor(to+1e-8)>Math.floor(from+1e-8)) foot=contact.foot;
    }
    if (foot && this.travel>=NIGHT.audio.minStepTravel) {
      this.travel=0;this.count++;this.lastFoot=foot;play(foot);
    }
  }
  reset() { this.travel=0; }
}
