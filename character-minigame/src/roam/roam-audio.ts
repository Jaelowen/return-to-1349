import { NIGHT } from './rainy-night-settings';
import { RainAudio } from './rain-audio';

const ROOT = 'static/audio/';

/** One WebAudio ambience context plus four reusable native footsteps. */
export class RoamAudio {
  private rain: RainAudio;
  private steps: WechatMinigame.InnerAudioContext[] = [];
  private active = false;
  private disposed = false;
  private index = 0;
  private plays = 0;
  private loopStarts = 0;
  private history: { sample: number; foot: string }[] = [];
  private errors: { file: string; message: string }[] = [];
  private state: Record<string, { playing: boolean; ready: boolean; duration: number }> = {};
  private volumes = { street: NIGHT.audio.streetVolume, umbrella: NIGHT.audio.umbrellaVolume };

  constructor() {
    this.rain = new RainAudio();
    for (let i = 1; i <= 4; i++) {
      this.steps.push(this.create(`sfx-footstep-wet-stone-0${i}.wav`, false, NIGHT.audio.footstepVolume));
    }
  }

  private create(file: string, loop: boolean, volume: number) {
    const audio = wx.createInnerAudioContext();
    const state = { playing: false, ready: false, duration: 0 };
    this.state[file] = state;
    audio.loop = loop;
    audio.autoplay = false;
    audio.obeyMuteSwitch = true;
    audio.volume = volume;
    audio.onCanplay(() => {
      if (this.disposed) return;
      state.ready = true;
      state.duration = audio.duration;
    });
    audio.onPlay(() => { state.playing = true; });
    audio.onPause(() => { state.playing = false; });
    audio.onStop(() => { state.playing = false; });
    audio.onEnded(() => { state.playing = false; });
    audio.onError(error => {
      state.playing = false;
      this.errors.push({ file, message: error.errMsg });
      if (this.errors.length > 12) this.errors.shift();
      console.warn('[Backlund audio]', file, error.errMsg);
    });
    audio.src = ROOT + file;
    return audio;
  }

  resume() {
    if (this.disposed || this.active) return;
    this.active = true;
    this.rain.resume();
    this.loopStarts++;
  }

  pause() {
    if (this.disposed) return;
    this.active = false;
    this.rain.pause();
    this.stopSteps();
  }

  stopSteps() {
    if (this.disposed) return;
    for (const audio of this.steps) audio.stop();
  }

  step(foot = '') {
    if (!this.active || this.disposed) return;
    const audio = this.steps[this.index];
    this.history.push({ sample: this.index + 1, foot });
    if (this.history.length > 16) this.history.shift();
    this.index = (this.index + 1) % this.steps.length;
    audio.stop();
    audio.seek(0);
    audio.play();
    this.plays++;
  }

  setVolumes(street: number, umbrella: number) {
    this.volumes = {
      street: Math.max(0, Math.min(1, street)),
      umbrella: Math.max(0, Math.min(1, umbrella)),
    };
    if (!this.disposed) this.rain.setVolumes(this.volumes.street, this.volumes.umbrella);
  }

  report() {
    return {
      active: this.active,
      disposed: this.disposed,
      contexts: (this.disposed ? 0 : 1) + this.steps.length,
      loopStarts: this.loopStarts,
      stepPlays: this.plays,
      footstepVolume: NIGHT.audio.footstepVolume,
      history: [...this.history],
      volumes: { ...this.volumes },
      state: this.state,
      rain: this.rain.report(),
      errors: [...this.errors],
    };
  }

  dispose() {
    if (this.disposed) return;
    this.pause();
    this.disposed = true;
    this.rain.dispose();
    for (const audio of this.steps) audio.destroy();
    this.steps = [];
  }
}
