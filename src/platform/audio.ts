import { platformStorage } from './storage';
import type { OpeningSound } from '../engine/BalaOpeningScene';

const muteKey = 'djinns.audio.muted';
const audioDirectory = `${import.meta.env.BASE_URL}audio/`;
const footstepFiles = ['bala-sand-step-1.wav', 'bala-sand-step-2.wav', 'bala-sand-step-3.wav'];

const fieldRecordings = {
  wind: 'bala-wind.mp3', camel: 'camel.wav', exhale: 'exhale.wav',
  cloth: 'cloth.wav', rustle: 'rustle.wav',
  hoof1: 'hoof1.wav', hoof2: 'hoof2.wav', hoof3: 'hoof3.wav',
  swing1: 'swing1.wav', swing2: 'swing2.wav', clash: 'clash.wav', hit: 'hit.wav',
} as const;
type Recording = keyof typeof fieldRecordings;

// Overlap the last second with the intro before looping back to the end of
// the overlap. This also keeps encoder padding out of the repeating section.
export function blendWindSeam(samples: Float32Array, overlap: number): void {
  for (let i = 0; i < overlap; i++) {
    const phase = i / (overlap - 1) * Math.PI / 2;
    const tail = samples.length - overlap + i;
    samples[tail] = samples[tail] * Math.cos(phase) + samples[i] * Math.sin(phase);
  }
}

interface AudioMix {
  context: AudioContext;
  music: HTMLAudioElement;
  musicGain: GainNode;
  footsteps: AudioBuffer[];
  breath: AudioBuffer;
  recordings: Partial<Record<Recording, AudioBuffer>>;
  wind?: AudioBufferSourceNode;
  effects: Set<AudioBufferSourceNode>;
}

export class GameAudio {
  private active = false;
  private mix: AudioMix | null = null;
  private hoof = 0;
  private cloth = false;
  private lastFootstep = -1;
  private soundMuted = platformStorage.getItem(muteKey) === 'true';

  public get muted(): boolean {
    return this.soundMuted;
  }

  public start(): void {
    if (!this.active) {
      this.active = true;
      document.addEventListener('visibilitychange', this.syncPlayback);
      window.addEventListener('pointerdown', this.syncPlayback, true);
      window.addEventListener('keydown', this.syncPlayback, true);
    }
    this.syncPlayback();
  }

  public stop(): void {
    this.active = false;
    document.removeEventListener('visibilitychange', this.syncPlayback);
    window.removeEventListener('pointerdown', this.syncPlayback, true);
    window.removeEventListener('keydown', this.syncPlayback, true);
    this.syncPlayback();
    if (this.mix?.music.readyState) this.mix.music.currentTime = 0;
  }

  public setMuted(muted: boolean): void {
    this.soundMuted = muted;
    platformStorage.setItem(muteKey, String(muted));
    this.syncPlayback();
  }

  public playFootstep(intensity = 1): void {
    const mix = this.mix;
    if (!mix || mix.footsteps.length === 0) return;

    const strength = Math.min(1, Math.max(0, intensity));
    const count = mix.footsteps.length;
    const offset = 1 + Math.floor(Math.random() * (count - 1));
    this.lastFootstep = (this.lastFootstep + offset) % count;
    const rate = 0.96 + strength * 0.05 + Math.random() * 0.04;
    this.playEffect(mix, mix.footsteps[this.lastFootstep], 0.068 + strength * 0.109, rate);
    this.cloth = !this.cloth;
    this.sample(mix, this.cloth ? 'cloth' : 'rustle', 0.019 + strength * 0.045, rate * (0.85 + strength * 0.24));
  }

  private sample(mix: AudioMix, key: Recording, volume: number, rate: number): void {
    const buffer = mix.recordings[key];
    if (buffer) this.playEffect(mix, buffer, volume, rate);
  }

  public playWeapon(cue: 'swing' | 'hit' | 'clash'): void {
    const mix = this.mix;
    if (!mix) return;
    const key = cue === 'swing' ? (Math.random() < 0.5 ? 'swing1' : 'swing2') : cue;
    const volume = cue === 'swing' ? 0.22 : cue === 'hit' ? 0.52 : 0.36;
    const rate = cue === 'hit' ? 0.92 + 0.14 * Math.random() : 0.88 + 0.19 * Math.random();
    this.sample(mix, key, volume, rate);
    if (cue === 'clash') this.sample(mix, 'hoof1', 0.16, 0.66);
  }

  private startWind(mix: AudioMix): void {
    const buffer = mix.recordings.wind;
    if (!buffer || mix.wind || !this.active || this.soundMuted || document.hidden) return;
    const source = mix.context.createBufferSource();
    const gain = mix.context.createGain();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = 1;
    source.connect(gain).connect(mix.context.destination);
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(0.74, mix.context.currentTime, 0.6);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    source.start(0, 1);
    mix.wind = source;
  }

  public playOpeningSound(cue: OpeningSound, intensity: number): void {
    const mix = this.mix;
    if (!mix) return;
    if (cue === 'hoof' && mix.recordings.hoof1) {
      const keys = ['hoof1', 'hoof2', 'hoof3'] as const;
      this.hoof = (this.hoof + 1 + Math.floor(Math.random() * 2)) % keys.length;
      this.sample(mix, keys[this.hoof], intensity * 0.32, 0.78 + Math.random() * 0.15);
      this.sample(mix, 'rustle', intensity * 0.055, 0.71);
      return;
    }
    if (cue === 'camel' || cue === 'breath') {
      if (cue === 'camel') this.sample(mix, 'camel', intensity * 0.14, 1.02);
      else this.sample(mix, 'exhale', intensity * 0.18, 0.93);
      return;
    }
    if (cue === 'gasp') {
      this.playEffect(mix, mix.breath, intensity * 0.33, 1.65);
      return;
    }
    if (cue === 'gravel') {
      this.playFootstep(intensity);
      return;
    }
    if (mix.footsteps.length === 0) return;
    this.lastFootstep = (this.lastFootstep + 1) % mix.footsteps.length;
    const step = mix.footsteps[this.lastFootstep];
    if (!step) return;
    if (cue === 'knee') this.playEffect(mix, step, intensity * 0.44, 0.74, 780);
    else if (cue === 'scrape') this.playEffect(mix, step, intensity * 0.26, 0.84, 2200);
    else this.playEffect(mix, step, intensity * 0.27, 0.61 + 0.08 * Math.random(), 1300);
  }

  private syncPlayback = (): void => {
    if (!this.active || this.soundMuted || document.hidden) {
      if (!this.mix) return;
      const { context, music, musicGain, effects } = this.mix;
      musicGain.gain.setValueAtTime(0, context.currentTime);
      music.pause();
      this.mix.wind?.stop();
      this.mix.wind = undefined;
      for (const effect of effects) effect.stop();
      effects.clear();
      return;
    }

    const mix = this.mix ?? this.createMix();
    if (!mix) return;
    const { context, music, musicGain } = mix;
    if (context.state !== 'running') void context.resume().catch(() => undefined);
    this.startWind(mix);
    if (music.paused) {
      musicGain.gain.setTargetAtTime(0.24, context.currentTime, 0.3);
      // The first play request must stay in the gesture handler for mobile browsers.
      void music.play().catch(() => undefined);
    }
  };

  private createMix(): AudioMix | null {
    if (typeof AudioContext === 'undefined') return null;
    try {
      const context = new AudioContext();
      const music = new Audio();
      music.preload = 'none';
      music.loop = true;
      music.src = `${audioDirectory}desert-city.mp3`;
      const musicGain = context.createGain();
      musicGain.gain.value = 0;
      context.createMediaElementSource(music).connect(musicGain);
      musicGain.connect(context.destination);

      const mix: AudioMix = {
        context, music, musicGain, footsteps: [], recordings: {},
        breath: this.createBreath(context), effects: new Set(),
      };
      this.mix = mix;
      for (const key of Object.keys(fieldRecordings) as Recording[]) {
        void this.loadSound(context, fieldRecordings[key]).then(buffer => {
          if (!buffer) return;
          if (key === 'wind') {
            if (buffer.duration <= 2) return;
            for (let i = 0; i < buffer.numberOfChannels; i++) blendWindSeam(buffer.getChannelData(i), buffer.sampleRate);
          }
          mix.recordings[key] = buffer;
          if (key === 'wind') this.startWind(mix);
        });
      }
      void Promise.all(footstepFiles.map((file) => this.loadSound(context, file))).then((buffers) => {
        mix.footsteps = buffers.filter((buffer) => buffer !== null);
      });
      return mix;
    } catch (error) {
      console.warn('Impossible d’initialiser le son de Djinns', error);
      return null;
    }
  }

  private async loadSound(context: AudioContext, filename: string): Promise<AudioBuffer | null> {
    try {
      const response = await fetch(`${audioDirectory}${filename}`);
      if (!response.ok) return null;
      return await context.decodeAudioData(await response.arrayBuffer());
    } catch {
      return null;
    }
  }

  private createBreath(context: AudioContext): AudioBuffer {
    const length = Math.round(context.sampleRate * 0.82);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const samples = buffer.getChannelData(0);
    let air = 0;
    let body = 0;
    for (let index = 0; index < length; index++) {
      const phase = index / length;
      const noise = Math.random() * 2 - 1;
      air += (noise - air) * 0.051;
      body += (air - body) * 0.008;
      const snort = Math.sin(Math.PI * phase) ** 1.8 * (0.66 + Math.cos(phase * 31) * 0.22);
      samples[index] = (air - body) * snort * 2;
    }
    return buffer;
  }

  private playEffect(mix: AudioMix, buffer: AudioBuffer, volume: number, rate: number, cutoff?: number): void {
    if (!this.active || this.soundMuted || document.hidden || mix.context.state !== 'running') return;
    const source = mix.context.createBufferSource();
    const gain = mix.context.createGain();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    gain.gain.value = volume;
    const lowpass = cutoff === undefined ? null : mix.context.createBiquadFilter();
    if (lowpass && cutoff !== undefined) {
      lowpass.frequency.value = cutoff;
      source.connect(lowpass).connect(gain);
    } else {
      source.connect(gain);
    }
    gain.connect(mix.context.destination);
    mix.effects.add(source);
    source.onended = () => {
      mix.effects.delete(source);
      source.disconnect();
      lowpass?.disconnect();
      gain.disconnect();
    };
    source.start();
  }
}
