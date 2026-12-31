import { analyseVoice, sampleVoice, type MouthPose } from '../core/voice';
import { platformStorage } from './storage';
import type { OpeningSound } from '../engine/BalaOpeningScene';
import type { WeaponCue, WeaponWeight } from '../engine/BalaBattleScene';

const muteKey = 'djinns.audio.muted';
const audioDirectory = `${import.meta.env.BASE_URL}audio/`;
const footstepFiles = ['bala-sand-step-1.wav', 'bala-sand-step-2.wav', 'bala-sand-step-3.wav'];

export type MusicTrack = 'exploration' | 'battle' | 'damascus';
export type BattleUiSound = 'confirm' | 'cancel';

const musicFiles: Record<MusicTrack, string> = {
  damascus: 'damascus-sands-of-battle.mp3',
  exploration: 'exploration-desert-avant-bala.mp3',
  battle: 'battle-sabre-et-basse.mp3',
};

const musicGainByTrack: Record<MusicTrack, number> = {
  damascus: 0.22,
  exploration: 0.36,
  battle: 0.24,
};

const MUSIC_FADE_IN_TAU = 0.38;
const MUSIC_FADE_OUT_TAU = 0.28;
const MUSIC_FADE_OUT_STOP_MS = 1200;
const WIND_BASE_GAIN = 0.62;
const VOICE_GAIN = 0.78;
const VOICE_DUCK_FACTOR = 0.75;
const VOICE_DUCK_IN_TAU = 0.15;
const VOICE_DUCK_OUT_TAU = 0.35;

const fieldRecordings = {
  wind: 'bala-wind.mp3', camel: 'camel.wav', exhale: 'exhale.wav',
  cloth: 'cloth.wav', rustle: 'rustle.wav',
  hoof1: 'hoof1.wav', hoof2: 'hoof2.wav', hoof3: 'hoof3.wav',
  swing1: 'swing1.wav', swing2: 'swing2.wav', clash: 'clash.wav',
  hitLight1: 'hit-light-1.wav', hitLight2: 'hit-light-2.wav', hitLight3: 'hit-light-3.wav',
  hitMedium1: 'hit-medium-1.wav', hitMedium2: 'hit-medium-2.wav', hitMedium3: 'hit-medium-3.wav',
  hitHeavy1: 'hit-heavy-1.wav', hitHeavy2: 'hit-heavy-2.wav', hitHeavy3: 'hit-heavy-3.wav',
  uiConfirm: 'ui-confirm.wav', uiCancel: 'ui-cancel.wav',
  cryCassim1: 'voices/battle-cassim-1.wav', cryCassim2: 'voices/battle-cassim-2.wav', cryCassim3: 'voices/battle-cassim-3.wav',
  cryMahdi1: 'voices/battle-mahdi-1.wav', cryMahdi2: 'voices/battle-mahdi-2.wav', cryMahdi3: 'voices/battle-mahdi-3.wav',
  cryAlRas1: 'voices/battle-alras-1.wav', cryAlRas2: 'voices/battle-alras-2.wav', cryAlRas3: 'voices/battle-alras-3.wav',
} as const;
type Recording = keyof typeof fieldRecordings;

const criesByFighter: Record<string, { keys: readonly [Recording, Recording, Recording]; volume: number; baseRate: number }> = {
  cassim: { keys: ['cryCassim1', 'cryCassim2', 'cryCassim3'], volume: 0.52, baseRate: 0.98 },
  mahdi: { keys: ['cryMahdi1', 'cryMahdi2', 'cryMahdi3'], volume: 0.52, baseRate: 0.98 },
  'al-ras-leader': { keys: ['cryAlRas1', 'cryAlRas2', 'cryAlRas3'], volume: 0.48, baseRate: 0.97 },
  'al-ras-left': { keys: ['cryAlRas1', 'cryAlRas2', 'cryAlRas3'], volume: 0.48, baseRate: 0.89 },
};

const hitByWeight: Record<WeaponWeight, readonly [Recording, Recording, Recording]> = {
  light: ['hitLight1', 'hitLight2', 'hitLight3'],
  medium: ['hitMedium1', 'hitMedium2', 'hitMedium3'],
  heavy: ['hitHeavy1', 'hitHeavy2', 'hitHeavy3'],
};

const hitGainByWeight: Record<WeaponWeight, number> = {
  light: 0.42,
  medium: 0.56,
  heavy: 0.70,
};

const swingProfileByWeight: Record<WeaponWeight, { volume: number; rate: number }> = {
  light: { volume: 0.15, rate: 1.04 },
  medium: { volume: 0.19, rate: 0.88 },
  heavy: { volume: 0.24, rate: 0.74 },
};

// Overlap the last second with the intro before looping back to the end of
// the overlap. This also keeps encoder padding out of the repeating section.
export function blendWindSeam(samples: Float32Array, overlap: number): void {
  for (let i = 0; i < overlap; i++) {
    const phase = i / (overlap - 1) * Math.PI / 2;
    const tail = samples.length - overlap + i;
    samples[tail] = samples[tail] * Math.cos(phase) + samples[i] * Math.sin(phase);
  }
}

interface MusicChannel {
  element: HTMLAudioElement;
  gain: GainNode;
  fadingOut: boolean;
  stopTimer?: ReturnType<typeof setTimeout>;
}

interface AudioMix {
  context: AudioContext;
  music: Partial<Record<MusicTrack, MusicChannel>>;
  footsteps: AudioBuffer[];
  breath: AudioBuffer;
  recordings: Partial<Record<Recording, AudioBuffer>>;
  voices: Map<string, AudioBuffer>;
  voice?: { source: AudioBufferSourceNode; started: number; track: MouthPose[] };
  wind?: AudioBufferSourceNode;
  windGain?: GainNode;
  effects: Set<AudioBufferSourceNode>;
}

export class GameAudio {
  private active = false;
  private mix: AudioMix | null = null;
  private track: MusicTrack = 'exploration';
  private hoof = 0;
  private strike = 0;
  private cloth = false;
  private lastFootstep = -1;
  private lastCryByFighter = new Map<string, number>();
  private readonly articulations = new WeakMap<AudioBuffer, MouthPose[]>();
  private voiceToken = 0;
  private voiceOnly = false;
  private scored = false;
  private voiceDucking = false;
  private soundMuted = platformStorage.getItem(muteKey) === 'true';

  public get muted(): boolean {
    return this.soundMuted;
  }

  public get currentTrack(): MusicTrack {
    return this.track;
  }

  public setMusicTrack(track: MusicTrack): void {
    if (this.track === track) return;
    const previous = this.track;
    this.track = track;
    if (!this.mix) return;
    if (this.active && !this.soundMuted && !document.hidden) {
      this.fadeOutTrack(this.mix, previous);
    } else {
      this.silenceTrack(this.mix, previous, true);
    }
    this.syncPlayback();
  }

  public start(mode: 'game' | 'voice-only' = 'game'): void {
    this.voiceOnly = mode === 'voice-only';
    if (!this.active) {
      this.active = true;
      document.addEventListener('visibilitychange', this.syncPlayback);
      window.addEventListener('pointerdown', this.syncPlayback, true);
      window.addEventListener('keydown', this.syncPlayback, true);
    }
    this.syncPlayback();
  }

  public stop(): void {
    this.scored = false;
    this.active = false;
    document.removeEventListener('visibilitychange', this.syncPlayback);
    window.removeEventListener('pointerdown', this.syncPlayback, true);
    window.removeEventListener('keydown', this.syncPlayback, true);
    this.syncPlayback();
    if (this.mix) {
      for (const channel of Object.values(this.mix.music)) {
        if (channel?.element.readyState) channel.element.currentTime = 0;
      }
    }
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

  public playBattleUi(cue: BattleUiSound): void {
    const mix = this.mix;
    if (!mix) return;
    if (cue === 'confirm') {
      this.sample(mix, 'uiConfirm', 0.28, 1);
    } else {
      this.sample(mix, 'uiCancel', 0.26, 1);
    }
  }

  public playWeapon(cue: WeaponCue, weight: WeaponWeight = 'medium'): void {
    const mix = this.mix;
    if (!mix) return;
    if (cue === 'hit') {
      const hits = hitByWeight[weight];
      const key = hits[this.strike];
      this.strike = (this.strike + 1 + Math.floor(Math.random() * 2)) % hits.length;
      const rate = (weight === 'light' ? 0.96 : weight === 'heavy' ? 0.91 : 0.94) + 0.11 * Math.random();
      this.sample(mix, mix.recordings[key] ? key : hits[0], hitGainByWeight[weight], rate);
    } else if (cue === 'clash') {
      const baseRate = weight === 'light' ? 1.0 : weight === 'heavy' ? 0.84 : 0.90;
      this.sample(mix, 'clash', 0.34, baseRate + 0.14 * Math.random());
    } else {
      const profile = swingProfileByWeight[weight];
      this.sample(mix, Math.random() < 0.5 ? 'swing1' : 'swing2', profile.volume, profile.rate + 0.16 * Math.random());
    }
  }

  public playBattleCry(actorId: string): void {
    const mix = this.mix;
    const profile = criesByFighter[actorId];
    if (!mix || !profile) return;
    const previous = this.lastCryByFighter.get(actorId) ?? -1;
    const count = profile.keys.length;
    const index = previous < 0
      ? Math.floor(Math.random() * count)
      : (previous + 1 + Math.floor(Math.random() * (count - 1))) % count;
    this.lastCryByFighter.set(actorId, index);
    const key = profile.keys[index];
    this.sample(mix, mix.recordings[key] ? key : profile.keys[0], profile.volume, profile.baseRate + Math.random() * 0.05);
  }

  public voicePose(): MouthPose | undefined | null {
    if (this.soundMuted || !this.mix) return null;
    const { context, voice } = this.mix;
    if (!voice || context.state !== 'running') return undefined;
    const output = context.getOutputTimestamp?.().contextTime;
    return sampleVoice(voice.track, (output || context.currentTime) - voice.started);
  }

  public silentPose(filename: string, offset: number): MouthPose | undefined {
    const buffer = this.mix?.voices.get(filename);
    return buffer && sampleVoice(this.voiceTrack(buffer), offset);
  }

  public async prepareVoice(filename: string): Promise<number | undefined> {
    const mix = this.mix ?? (this.active ? this.createMix() : null);
    if (!mix) return;
    const cached = mix.voices.get(filename);
    if (cached) return cached.duration;
    const buffer = await this.loadSound(mix.context, `voices/${filename}`);
    if (buffer) mix.voices.set(filename, buffer);
    return buffer?.duration;
  }

  public playVoice(filename: string, offset = 0): void {
    this.stopVoice();
    if (!this.active || this.soundMuted || document.hidden) return;
    const mix = this.mix ?? this.createMix();
    if (!mix) return;
    const token = ++this.voiceToken;
    const cached = mix.voices.get(filename);
    if (cached) {
      this.startVoiceBuffer(mix, cached, token, offset);
      return;
    }
    void this.prepareVoice(filename).then(() => {
      if (this.voiceToken !== token || this.mix !== mix) return;
      const buffer = mix.voices.get(filename);
      if (buffer) this.startVoiceBuffer(mix, buffer, token, offset);
    });
  }

  public stopVoice(): void {
    this.voiceToken++;
    const mix = this.mix;
    if (!mix) return;
    if (mix.voice) {
      const current = mix.voice.source;
      mix.voice = undefined;
      current.stop();
    }
    if (this.voiceDucking) {
      this.voiceDucking = false;
      this.applyVoiceDucking(mix);
    }
  }

  private voiceTrack(buffer: AudioBuffer) {
    let track = this.articulations.get(buffer);
    if (!track) {
      track = analyseVoice(buffer.getChannelData(0), buffer.sampleRate);
      this.articulations.set(buffer, track);
    }
    return track;
  }

  private startVoiceBuffer(mix: AudioMix, buffer: AudioBuffer, token: number, offset: number): void {
    if (!this.active || this.soundMuted || document.hidden || this.voiceToken !== token || offset >= buffer.duration) return;
    if (mix.context.state !== 'running') void mix.context.resume().catch(() => undefined);
    const source = mix.context.createBufferSource();
    const gain = mix.context.createGain();
    source.buffer = buffer;
    gain.gain.value = VOICE_GAIN;
    source.connect(gain).connect(mix.context.destination);
    const track = this.voiceTrack(buffer);
    mix.voice = { source, started: mix.context.currentTime - offset, track };
    this.voiceDucking = true;
    this.applyVoiceDucking(mix);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      if (mix.voice?.source === source) {
        mix.voice = undefined;
        this.voiceDucking = false;
        this.applyVoiceDucking(mix);
      }
    };
    source.start(0, offset);
  }

  private targetMusicGain(track: MusicTrack): number {
    return musicGainByTrack[track] * (this.voiceDucking ? VOICE_DUCK_FACTOR : 1);
  }

  private targetWindGain(): number {
    return WIND_BASE_GAIN * (this.voiceDucking ? VOICE_DUCK_FACTOR : 1);
  }

  private applyVoiceDucking(mix: AudioMix): void {
    if (!this.active || this.soundMuted || document.hidden) return;
    const now = mix.context.currentTime ?? 0;
    const tau = this.voiceDucking ? VOICE_DUCK_IN_TAU : VOICE_DUCK_OUT_TAU;
    const channel = mix.music[this.track];
    if (channel && !channel.element.paused && !channel.fadingOut) {
      channel.gain.gain.cancelScheduledValues?.(now);
      channel.gain.gain.setTargetAtTime(this.targetMusicGain(this.track), now, tau);
    }
    if (mix.windGain) {
      mix.windGain.gain.cancelScheduledValues?.(now);
      mix.windGain.gain.setTargetAtTime(this.targetWindGain(), now, tau);
    }
  }

  private startWind(mix: AudioMix): void {
    const buffer = mix.recordings.wind;
    if (!buffer || mix.wind || this.voiceOnly || !this.active || this.soundMuted || document.hidden) return;
    const source = mix.context.createBufferSource();
    const gain = mix.context.createGain();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = 1;
    source.connect(gain).connect(mix.context.destination);
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(this.targetWindGain(), mix.context.currentTime, 0.6);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      if (mix.windGain === gain) mix.windGain = undefined;
    };
    source.start(0, 1);
    mix.wind = source;
    mix.windGain = gain;
  }

  public setDamascusScore(enabled: boolean): void {
    if (this.track !== 'damascus' || this.scored === enabled) return;
    this.scored = enabled;
    if (!enabled && this.mix) this.silenceTrack(this.mix, 'damascus', true);
    else this.syncPlayback();
  }

  public playDamascusSound(key: 'cloth' | 'rustle' | 'clash' | 'swing1' | 'swing2' | 'hitHeavy1' | 'hitLight2' | 'hitMedium1', volume: number, rate: number): void {
    if (this.mix) this.sample(this.mix, key, volume, rate);
  }

  public playOpeningSound(cue: OpeningSound, intensity: number): void {
    const mix = this.mix;
    if (!mix) return;
    if (cue === 'hoof' && mix.recordings.hoof1) {
      const keys = ['hoof1', 'hoof2', 'hoof3'] as const;
      this.hoof = (this.hoof + 1 + Math.floor(Math.random() * 2)) % keys.length;
      const contact = mix.recordings[keys[this.hoof]] ?? mix.recordings.hoof1;
      this.playEffect(mix, contact, intensity * 0.105, 0.74 + Math.random() * 0.10, 850);
      const sand = mix.footsteps[this.hoof];
      if (sand) this.playEffect(mix, sand, intensity * 0.052, 0.68, 1550);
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
      this.stopVoice();
      if (!this.mix) return;
      const { effects } = this.mix;
      for (const track of Object.keys(this.mix.music) as MusicTrack[]) {
        this.silenceTrack(this.mix, track, false);
      }
      this.mix.wind?.stop();
      this.mix.wind = undefined;
      this.mix.windGain = undefined;
      for (const effect of effects) effect.stop();
      effects.clear();
      return;
    }

    const mix = this.mix ?? this.createMix();
    if (!mix) return;
    const { context } = mix;
    if (context.state !== 'running') void context.resume().catch(() => undefined);
    if (this.voiceOnly && !this.scored) return;
    this.startWind(mix);
    const channel = this.getMusicChannel(mix, this.track);
    this.clearStopTimer(channel);
    const now = context.currentTime ?? 0;
    if (channel.element.paused) {
      channel.fadingOut = false;
      channel.gain.gain.cancelScheduledValues?.(now);
      channel.gain.gain.setValueAtTime(0, now);
      channel.gain.gain.setTargetAtTime(this.targetMusicGain(this.track), now, MUSIC_FADE_IN_TAU);
      // The first play request must stay in the gesture handler for mobile browsers.
      void channel.element.play().catch(() => undefined);
    } else if (channel.fadingOut) {
      channel.fadingOut = false;
      channel.gain.gain.cancelScheduledValues?.(now);
      channel.gain.gain.setTargetAtTime(this.targetMusicGain(this.track), now, MUSIC_FADE_IN_TAU);
    }
  };

  private getMusicChannel(mix: AudioMix, track: MusicTrack): MusicChannel {
    const existing = mix.music[track];
    if (existing) return existing;
    const element = new Audio();
    element.preload = 'none';
    element.loop = true;
    element.src = `${audioDirectory}${musicFiles[track]}`;
    const gain = mix.context.createGain();
    gain.gain.value = 0;
    mix.context.createMediaElementSource(element).connect(gain);
    gain.connect(mix.context.destination);
    const channel: MusicChannel = { element, gain, fadingOut: false };
    mix.music[track] = channel;
    return channel;
  }

  private clearStopTimer(channel: MusicChannel): void {
    if (channel.stopTimer !== undefined) {
      clearTimeout(channel.stopTimer);
      channel.stopTimer = undefined;
    }
  }

  private fadeOutTrack(mix: AudioMix, track: MusicTrack): void {
    const channel = mix.music[track];
    if (!channel || channel.element.paused) return;
    this.clearStopTimer(channel);
    channel.fadingOut = true;
    const now = mix.context.currentTime ?? 0;
    channel.gain.gain.cancelScheduledValues?.(now);
    channel.gain.gain.setTargetAtTime(0, now, MUSIC_FADE_OUT_TAU);
    channel.stopTimer = setTimeout(() => {
      channel.stopTimer = undefined;
      if (this.track === track) return;
      this.silenceTrack(mix, track, true);
    }, MUSIC_FADE_OUT_STOP_MS);
  }

  private silenceTrack(mix: AudioMix, track: MusicTrack, resetTime: boolean): void {
    const channel = mix.music[track];
    if (!channel) return;
    this.clearStopTimer(channel);
    channel.fadingOut = false;
    const now = mix.context.currentTime ?? 0;
    channel.gain.gain.cancelScheduledValues?.(now);
    channel.gain.gain.setValueAtTime(0, now);
    channel.element.pause();
    if (resetTime && channel.element.readyState) channel.element.currentTime = 0;
  }

  private createMix(): AudioMix | null {
    if (typeof AudioContext === 'undefined') return null;
    try {
      const context = new AudioContext();
      const mix: AudioMix = {
        context, music: {}, footsteps: [], recordings: {}, voices: new Map(),
        breath: this.createBreath(context), effects: new Set(),
      };
      this.getMusicChannel(mix, this.track);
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
