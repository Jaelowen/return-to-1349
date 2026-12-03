import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

export function mockAudio() {
  const native = [];
  const web = [];
  globalThis.wx = {
    getFileSystemManager: () => ({
      readFileSync(path) {
        assert.ok(!path.startsWith('/'), `小游戏静态音频路径不得带前导斜杠: ${path}`);
        const b = readFileSync(new URL('../' + path, import.meta.url));
        return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
      },
    }),
    createWebAudioContext() {
      const c = {
        currentTime: 0,
        state: 'suspended',
        destination: {},
        sources: [],
        buffers: [],
        createBuffer(ch, n, rate) {
          const b = {
            duration: n / rate,
            sampleRate: rate,
            length: n,
            data: new Float32Array(n),
            copyToChannel(a) { this.data.set(a); },
          };
          this.buffers.push(b);
          return b;
        },
        createGain() {
          return { gain: { value: 0 }, connect() {}, disconnect() {} };
        },
        createBufferSource() {
          const s = {
            starts: 0,
            start() { this.starts++; },
            stop() { this.stopped = true; },
            connect() {},
            disconnect() {},
          };
          this.sources.push(s);
          return s;
        },
        resume() { this.state = 'running'; return Promise.resolve(); },
        suspend() { this.state = 'suspended'; return Promise.resolve(); },
        close() { this.state = 'closed'; return Promise.resolve(); },
      };
      web.push(c);
      return c;
    },
    createInnerAudioContext() {
      const a = {
        paused: true,
        currentTime: 0,
        duration: 0,
        destroyed: false,
        play() { this.paused = false; this.onPlayFn?.(); },
        pause() { this.paused = true; this.onPauseFn?.(); },
        stop() { this.paused = true; this.onStopFn?.(); },
        seek(t) { this.currentTime = t; },
        destroy() { this.destroyed = true; },
      };
      for (const n of ['Canplay', 'Play', 'Pause', 'Stop', 'Ended', 'Error']) {
        a['on' + n] = fn => (a['on' + n + 'Fn'] = fn);
      }
      native.push(a);
      return a;
    },
  };
  return { native, web };
}
