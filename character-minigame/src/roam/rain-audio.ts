import { NIGHT } from './rainy-night-settings';

/** PCM stays in memory: no file reopen, onEnded callback or JS timer at a seam. */
export class RainAudio {
  private context: WechatMinigame.WebAudioContext;
  private tracks: {
    name: string;
    buffer: WechatMinigame.AudioBuffer;
    source: WechatMinigame.BufferSourceNode;
    gain: WechatMinigame.GainNode;
  }[] = [];
  private started = false;
  private active = false;
  private disposed = false;

  constructor() {
    this.context = wx.createWebAudioContext();
    try {
      for (const [name, volume] of [
        ['sfx-rain-light-ambience-loop.wav', NIGHT.audio.streetVolume],
        ['sfx-rain-on-umbrella-loop.wav', NIGHT.audio.umbrellaVolume],
      ] as const) {
        const raw = wx.getFileSystemManager().readFileSync(`static/audio/${name}`) as ArrayBuffer;
        const data = raw instanceof ArrayBuffer ? raw : new Uint8Array(new Uint8Array(raw)).buffer;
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
          if (offset + 8 + size > pcm.byteLength) throw Error('WAV chunk truncated');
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
          throw Error('Expected mono PCM16 WAV');
        }
        const buffer = this.context.createBuffer(1, samples, rate);
        const values = new Float32Array(samples);
        for (let i = 0; i < samples; i++) values[i] = pcm.getInt16(start + i * 2, true) / 32768;
        buffer.copyToChannel(values, 0, 0);
        const source = this.context.createBufferSource();
        const gain = this.context.createGain();
        source.buffer = buffer;
        source.loop = true;
        source.loopStart = 0;
        source.loopEnd = buffer.duration;
        source.connect(gain);
        gain.gain.value = volume;
        gain.connect(this.context.destination);
        this.tracks.push({ name, buffer, source, gain });
      }
      void this.context.suspend();
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  resume() {
    if (this.disposed || this.active) return;
    this.active = true;
    if (!this.started) {
      const when = this.context.currentTime + 0.03;
      for (const t of this.tracks) t.source.start(when);
      this.started = true;
    }
    void this.context.resume();
  }

  pause() {
    if (this.disposed || !this.active) return;
    this.active = false;
    void this.context.suspend();
  }

  setVolumes(street: number, umbrella: number) {
    if (this.disposed) return;
    this.tracks[0].gain.gain.value = street;
    this.tracks[1].gain.gain.value = umbrella;
  }

  report() {
    return {
      backend: 'WebAudio PCM',
      active: this.active,
      started: this.started,
      disposed: this.disposed,
      state: this.disposed ? 'closed' : this.context.state,
      time: this.disposed ? 0 : this.context.currentTime,
      tracks: this.tracks.map(t => ({
        name: t.name,
        duration: t.buffer.duration,
        loop: t.source.loop,
        volume: t.gain.gain.value,
      })),
    };
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.active = false;
    for (const t of this.tracks) {
      if (this.started) t.source.stop();
      t.source.disconnect();
      t.gain.disconnect();
    }
    this.tracks = [];
    void this.context.close();
  }
}
