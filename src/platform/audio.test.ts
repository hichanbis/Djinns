import { afterEach, expect, it, vi } from 'vitest';
import { blendWindSeam, GameAudio } from './audio';

afterEach(() => { vi.unstubAllGlobals(); });

it('blends the tail into the sample immediately before the wind loop resumes', () => {
  const samples = Float32Array.of(0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.4, 0.3, 0.2, 0.1, 0);
  blendWindSeam(samples, 4);
  expect(samples[7]).toBeCloseTo(0.3);
  expect(samples[10]).toBeCloseTo(samples[3]);
  expect(samples[4] - samples[10]).toBeCloseTo(0.1);
});

it('starts only one wind bed and silences it on mute, hidden tabs and return to title', async () => {
  const visibility = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('document', visibility);
  vi.stubGlobal('window', new EventTarget());
  const playing = new Set<object>();
  const gains: number[] = [];
  const cutoffs: { value: number }[] = [];
  class Node {
    loop = false;
    playbackRate = { value: 1 };
    gain = { value: 0, setTargetAtTime: vi.fn(), setValueAtTime: vi.fn() };
    connect() { return this; }
    start() { playing.add(this); }
    stop() { playing.delete(this); }
  }
  vi.stubGlobal('AudioContext', class {
    sampleRate = 100;
    state = 'running';
    createBuffer() { return { duration: 4, numberOfChannels: 1, sampleRate: 100, getChannelData: () => new Float32Array(400) }; }
    async decodeAudioData() { return this.createBuffer(); }
    createGain() {
      const node = new Node();
      const rawGain = node.gain;
      node.gain = new Proxy(rawGain, {
        set(target, prop, value) {
          if (prop === 'value' && typeof value === 'number' && value > 0) gains.push(value);
          return Reflect.set(target, prop, value);
        },
      });
      return node;
    }
    createBiquadFilter() {
      const frequency = { value: 0 };
      cutoffs.push(frequency);
      return Object.assign(new Node(), { frequency });
    }
    createBufferSource() { return new Node(); }
    createMediaElementSource() { return new Node(); }
  });
  vi.stubGlobal('Audio', class {
    paused = true;
    pause() { this.paused = true; }
    async play() { this.paused = false; }
  });
  vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) }));
  const audio = new GameAudio();
  audio.start();
  await vi.waitFor(() => expect(playing.size).toBe(1));
  audio.start();
  expect(playing.size).toBe(1);
  audio.playWeapon('swing', 'medium');
  expect(playing.size).toBe(2);
  gains.length = 0;
  audio.playWeapon('hit', 'light');
  audio.playWeapon('hit', 'medium');
  audio.playWeapon('hit', 'heavy');
  expect(gains[0]).toBeLessThan(gains[1]);
  expect(gains[1]).toBeLessThan(gains[2]);
  audio.playWeapon('clash', 'heavy');
  expect(playing.size).toBe(6);
  audio.playOpeningSound('hoof', 0.56);
  expect(cutoffs.map(node => node.value)).toEqual([850, 1550]);
  expect(playing.size).toBe(8);
  audio.setMuted(true);
  expect(playing.size).toBe(0);
  audio.setMuted(false);
  expect(playing.size).toBe(1);
  visibility.hidden = true;
  visibility.dispatchEvent(new Event('visibilitychange'));
  expect(playing.size).toBe(0);
  visibility.hidden = false;
  visibility.dispatchEvent(new Event('visibilitychange'));
  expect(playing.size).toBe(1);
  audio.stop();
  expect(playing.size).toBe(0);
});
