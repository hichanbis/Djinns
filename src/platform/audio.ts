import { platformStorage } from './storage';
import type { OpeningSound } from '../engine/BalaOpeningScene';

const muteKey = 'djinns.audio.muted';
const audioDirectory = `${import.meta.env.BASE_URL}audio/`;
const footstepFiles = ['bala-sand-step-1.wav', 'bala-sand-step-2.wav', 'bala-sand-step-3.wav'];

interface AudioMix {
  context: AudioContext;
  music: HTMLAudioElement;
  musicGain: GainNode;
  footsteps: AudioBuffer[];
  breath: AudioBuffer;
  effects: Set<AudioBufferSourceNode>;
}

export class GameAudio {
  private active = false;
  private mix: AudioMix | null = null;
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
    this.playEffect(mix, mix.footsteps[this.lastFootstep], 0.07 + strength * 0.09, rate);
  }

  public playOpeningSound(cue: OpeningSound, intensity: number): void {
    const mix = this.mix;
    if (!mix) return;
    if (cue === 'breath' || cue === 'gasp') {
      this.playEffect(mix, mix.breath, intensity * (cue === 'gasp' ? 0.33 : 0.28), cue === 'gasp' ? 1.65 : 0.93);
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
      for (const effect of effects) effect.stop();
      effects.clear();
      return;
    }

    const mix = this.mix ?? this.createMix();
    if (!mix) return;
    const { context, music, musicGain } = mix;
    if (context.state !== 'running') void context.resume().catch(() => undefined);
    if (music.paused) {
      musicGain.gain.setTargetAtTime(0.33, context.currentTime, 0.3);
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
        context, music, musicGain, footsteps: [],
        breath: this.createBreath(context), effects: new Set(),
      };
      this.mix = mix;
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
