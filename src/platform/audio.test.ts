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
  const musicElements: { src: string; paused: boolean; play: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn> }[] = [];
  vi.stubGlobal('Audio', class {
    src = '';
    paused = true;
    readyState = 0;
    currentTime = 0;
    pause = vi.fn(() => { this.paused = true; });
    play = vi.fn(async () => { this.paused = false; });
    constructor() {
      musicElements.push(this);
    }
  });
  vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) }));
  const audio = new GameAudio();
  audio.start();
  await vi.waitFor(() => expect(playing.size).toBe(1));
  expect(musicElements[0]?.src).toContain('exploration-desert-avant-bala.mp3');
  expect(musicElements[0]?.paused).toBe(false);
  audio.setMusicTrack('battle');
  expect(musicElements[1]?.src).toContain('battle-sabre-et-basse.mp3');
  expect(musicElements[1]?.paused).toBe(false);
  expect(musicElements[0]?.paused).toBe(false);
  audio.setMusicTrack('exploration');
  expect(musicElements[0]?.paused).toBe(false);
  audio.start();
  expect(playing.size).toBe(1);
  audio.playBattleUi('confirm');
  audio.playBattleUi('cancel');
  expect(playing.size).toBe(3);
  audio.playWeapon('swing', 'medium');
  expect(playing.size).toBe(4);
  gains.length = 0;
  audio.playWeapon('hit', 'light');
  audio.playWeapon('hit', 'medium');
  audio.playWeapon('hit', 'heavy');
  expect(gains[0]).toBeLessThan(gains[1]);
  expect(gains[1]).toBeLessThan(gains[2]);
  audio.playWeapon('clash', 'heavy');
  expect(playing.size).toBe(8);
  audio.playBattleCry('cassim');
  audio.playBattleCry('mahdi');
  audio.playBattleCry('al-ras-leader');
  audio.playBattleCry('al-ras-left');
  expect(playing.size).toBe(12);
  audio.playOpeningSound('hoof', 0.56);
  expect(cutoffs.map(node => node.value)).toEqual([850, 1550]);
  expect(playing.size).toBe(14);
  audio.setMuted(true);
  expect(playing.size).toBe(0);
  audio.playBattleUi('confirm');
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

it('starts directly with the battle track when selected before playback starts', () => {
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
  vi.stubGlobal('window', new EventTarget());
  const srcs: string[] = [];
  class Node {
    gain = { value: 0, setTargetAtTime: vi.fn(), setValueAtTime: vi.fn() };
    connect() { return this; }
  }
  vi.stubGlobal('AudioContext', class {
    sampleRate = 100;
    state = 'running';
    createBuffer() { return { duration: 1, numberOfChannels: 1, sampleRate: 100, getChannelData: () => new Float32Array(100) }; }
    async decodeAudioData() { return this.createBuffer(); }
    createGain() { return new Node(); }
    createMediaElementSource() { return new Node(); }
  });
  vi.stubGlobal('Audio', class {
    paused = true;
    set src(value: string) { srcs.push(value); }
    pause() { this.paused = true; }
    async play() { this.paused = false; }
  });
  vi.stubGlobal('fetch', async () => ({ ok: false }));

  const audio = new GameAudio();
  audio.setMusicTrack('battle');
  audio.start();
  expect(audio.currentTrack).toBe('battle');
  expect(srcs).toEqual([expect.stringContaining('battle-sabre-et-basse.mp3')]);
  audio.stop();
});

it('crossfades between exploration and battle tracks and pauses the outgoing track after fade-out', () => {
  vi.useFakeTimers();
  try {
    vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
    vi.stubGlobal('window', new EventTarget());
    const musicGainNodes: { setTargetAtTime: ReturnType<typeof vi.fn>; setValueAtTime: ReturnType<typeof vi.fn>; cancelScheduledValues: ReturnType<typeof vi.fn> }[] = [];
    class Node {
      gain = { value: 0, setTargetAtTime: vi.fn(), setValueAtTime: vi.fn(), cancelScheduledValues: vi.fn() };
      connect() { return this; }
    }
    vi.stubGlobal('AudioContext', class {
      currentTime = 1;
      sampleRate = 100;
      state = 'running';
      createBuffer() { return { duration: 1, numberOfChannels: 1, sampleRate: 100, getChannelData: () => new Float32Array(100) }; }
      async decodeAudioData() { return this.createBuffer(); }
      createGain() {
        const node = new Node();
        musicGainNodes.push(node.gain);
        return node;
      }
      createMediaElementSource() { return new Node(); }
    });
    const elements: { src: string; paused: boolean; readyState: number; currentTime: number; pause: ReturnType<typeof vi.fn>; play: ReturnType<typeof vi.fn> }[] = [];
    vi.stubGlobal('Audio', class {
      src = '';
      paused = true;
      readyState = 4;
      currentTime = 12;
      pause = vi.fn(() => { this.paused = true; });
      play = vi.fn(async () => { this.paused = false; });
      constructor() { elements.push(this); }
    });
    vi.stubGlobal('fetch', async () => ({ ok: false }));

    const audio = new GameAudio();
    audio.start();
    expect(elements).toHaveLength(1);
    expect(elements[0].src).toContain('exploration-desert-avant-bala.mp3');
    expect(elements[0].paused).toBe(false);

    // Crossfade to battle: exploration fades out while battle fades in.
    audio.setMusicTrack('battle');
    expect(elements).toHaveLength(2);
    expect(elements[1].src).toContain('battle-sabre-et-basse.mp3');
    expect(elements[1].paused).toBe(false);
    expect(elements[0].paused).toBe(false);
    expect(musicGainNodes[0].setTargetAtTime).toHaveBeenLastCalledWith(0, 1, expect.any(Number));
    expect(musicGainNodes[1].setTargetAtTime).toHaveBeenLastCalledWith(0.24, 1, expect.any(Number));

    // After fade-out completes, exploration is paused and rewound.
    vi.advanceTimersByTime(1300);
    expect(elements[0].paused).toBe(true);
    expect(elements[0].currentTime).toBe(0);
    expect(elements[1].paused).toBe(false);

    // Crossfade back to exploration, then switch back to battle before fade finishes.
    audio.setMusicTrack('exploration');
    expect(elements[0].paused).toBe(false);
    expect(elements[1].paused).toBe(false);
    vi.advanceTimersByTime(400);
    audio.setMusicTrack('battle');
    vi.advanceTimersByTime(1300);
    expect(elements[1].paused).toBe(false);
    expect(elements[0].paused).toBe(true);

    audio.stop();
    expect(elements[0].paused).toBe(true);
    expect(elements[1].paused).toBe(true);

    audio.setMusicTrack('damascus');
    audio.start('voice-only');
    audio.setDamascusScore(true);
    expect(elements[2].src).toContain('damascus-sands-of-battle.mp3');
    expect(elements[2].paused).toBe(false);
    audio.setMuted(true);
    expect(elements[2].paused).toBe(true);
    audio.setMuted(false);
    expect(elements[2].paused).toBe(false);
    audio.setDamascusScore(false);
    window.dispatchEvent(new Event('keydown'));
    expect(elements[2].paused).toBe(true);
    expect(elements[2].currentTime).toBe(0);
    audio.stop();
  } finally {
    vi.useRealTimers();
  }
});

it('plays voices on demand, ducks music and wind, interrupts overlapping lines and stops on mute', async () => {
  const visibility = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('document', visibility);
  vi.stubGlobal('window', new EventTarget());

  interface MockSource {
    loop: boolean;
    onended: (() => void) | null;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }
  const sources: MockSource[] = [];
  const gainTargets: { node: object; value: number }[] = [];
  class Node {
    loop = false;
    onended: (() => void) | null = null;
    gain = {
      value: 0,
      setTargetAtTime: vi.fn((value: number) => { gainTargets.push({ node: this, value }); }),
      setValueAtTime: vi.fn(),
      cancelScheduledValues: vi.fn(),
    };
    connect() { return this; }
    disconnect = vi.fn();
    start = vi.fn();
    stop = vi.fn();
  }
  vi.stubGlobal('AudioContext', class {
    currentTime = 2;
    sampleRate = 100;
    state = 'running';
    createBuffer() { return { duration: 4, numberOfChannels: 1, sampleRate: 100, getChannelData: () => new Float32Array(400) }; }
    async decodeAudioData() { return this.createBuffer(); }
    createGain() { return new Node(); }
    createBufferSource() {
      const node = new Node();
      sources.push(node);
      return node;
    }
    createMediaElementSource() { return new Node(); }
  });
  vi.stubGlobal('Audio', class {
    src = '';
    paused = true;
    readyState = 4;
    currentTime = 0;
    pause = vi.fn(() => { this.paused = true; });
    play = vi.fn(async () => { this.paused = false; });
  });
  const fetched: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    fetched.push(url);
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(0) };
  });

  const audio = new GameAudio();
  audio.start();
  await vi.waitFor(() => expect(sources.length).toBeGreaterThanOrEqual(1));

  audio.playVoice('s11-relief.wav');
  await vi.waitFor(() => expect(fetched.some(u => u.endsWith('voices/s11-relief.wav'))).toBe(true));
  await vi.waitFor(() => expect(sources.length).toBeGreaterThanOrEqual(2));
  const firstVoice = sources[sources.length - 1];
  expect(audio.voicePose()).toEqual({ open: 0, round: 0 });
  expect(firstVoice.start).toHaveBeenCalledTimes(1);
  // Music ducked gently below exploration base 0.36 while voice plays.
  expect(gainTargets.some(t => Math.abs(t.value - 0.36 * 0.75) < 0.001)).toBe(true);

  // Interrupting with a second line stops the first voice immediately.
  const countBeforeSecond = sources.length;
  audio.playVoice('s11-banter.wav');
  expect(audio.voicePose()).toBeUndefined();
  expect(firstVoice.stop).toHaveBeenCalledTimes(1);
  await vi.waitFor(() => expect(sources.length).toBe(countBeforeSecond + 1));
  const secondVoice = sources[sources.length - 1];
  expect(secondVoice.start).toHaveBeenCalledTimes(1);
  firstVoice.onended?.();
  expect(audio.voicePose()).toEqual({ open: 0, round: 0 });

  // Ending the voice restores music gain to full 0.36.
  gainTargets.length = 0;
  secondVoice.onended?.();
  expect(audio.voicePose()).toBeUndefined();
  expect(gainTargets.some(t => Math.abs(t.value - 0.36) < 0.001)).toBe(true);

  // Playing a cached voice does not re-fetch and stops cleanly on mute.
  const fetchCountBeforeCache = fetched.length;
  audio.playVoice('s11-relief.wav');
  expect(fetched.length).toBe(fetchCountBeforeCache);
  const cachedVoice = sources[sources.length - 1];
  audio.setMuted(true);
  expect(cachedVoice.stop).toHaveBeenCalledTimes(1);
  audio.stop();

  // The illustration uses the same mixer without the desert music or wind.
  audio.setMuted(false);
  audio.start('voice-only');
  const before = sources.length;
  await audio.prepareVoice('s10-step-back.wav');
  expect(sources).toHaveLength(before);
  audio.playVoice('s10-step-back.wav', 1.25);
  expect(sources[before].start).toHaveBeenCalledWith(0, 1.25);
  audio.playVoice('s10-step-back.wav', 5);
  expect(sources[before].stop).toHaveBeenCalledOnce();
  expect(sources).toHaveLength(before + 1);
  audio.start();
  expect(sources[before + 1].loop).toBe(true);
  audio.stop();
});
