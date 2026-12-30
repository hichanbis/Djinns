import {
  AnimationAction, AnimationClip, AnimationMixer, LoopOnce, LoopRepeat, MathUtils, Mesh, Object3D, Quaternion, Vector3,
} from 'three';
import { gaitAtSpeed, runSpeed, walkSpeed, type Gait } from '../../core/exploration/locomotion';
import { FacialAnimation, type Expression } from './FacialAnimation';
import { FootPlacementIK } from './FootPlacementIK';
import { LookAtController } from './LookAtController';
import { inPlaceTurns } from './TurnClips';

type Mode = 'locomotion' | 'combat' | 'cinematic';
type Marker = { phase: number; type: 'leftFoot' | 'rightFoot' | 'impact' };
export type PhaseEvent = { clip: string; phase: number; type: Marker['type'] | 'finished' };
interface Playback {
  once?: boolean;
  restart?: boolean;
  fade?: number;
  rate?: number;
  markers?: readonly Marker[];
}
export type PoseFrame = [clip: string, fraction: number, weight?: number];
interface GaitTiming { speed: number; contacts: readonly Marker[] }
const timing = (speed: number, right = 0.5): GaitTiming => ({
  speed, contacts: [{ phase: right, type: 'rightFoot' }, { phase: 1, type: 'leftFoot' }],
});

// Travel and foot contacts measured on the exported cycles, in m/s and normalized time.
export const motionProfiles = {
  default: { Walk: timing(walkSpeed), Run: timing(runSpeed), blinkOffset: 0 },
  cassim: { Walk: timing(1.518, 15 / 31), Run: timing(4.038, 10 / 21), blinkOffset: 0 },
  mahdi: { Walk: timing(1.46), Run: timing(runSpeed), blinkOffset: 0.85 },
  leader: { Walk: timing(0.85), Run: timing(runSpeed), blinkOffset: 1.7 },
  axe: { Walk: timing(0.85), Run: timing(runSpeed), blinkOffset: 2.6 },
};
const stride = (name?: string): name is 'Walk' | 'Run' => name === 'Walk' || name === 'Run';
const { clamp, smoothstep, damp } = MathUtils;

/** One mixer per glTF root. The outer actor owns heading, the terrain pivot owns slope. */
export class CharacterAnimator {
  readonly mixer: AnimationMixer;
  private readonly face: FacialAnimation;
  private readonly gaze: LookAtController;
  private readonly feet?: FootPlacementIK;
  private readonly turns: Map<string, AnimationClip>;
  // Snapshot at the start of the fade, including all interrupted actions.
  private readonly weights = new Map<AnimationAction, number>();
  private readonly base = new Quaternion();
  private bank = 0;
  private frozen = 0;
  private fadeTime = 0;
  private fadeDuration = 0;
  private mode?: Mode;
  private current?: AnimationAction;
  private gait: Gait = 'Idle';
  private stoppedFor = 0;
  private turn?: { start: number; angle: number };
  private movement?: { speed: number; heading: number };
  private markers: readonly Marker[] = [];
  private target?: Vector3;
  onPhase?: (event: PhaseEvent) => void;

  constructor(
    private readonly model: Object3D,
    private readonly clips: ReadonlyMap<string, AnimationClip>,
    private readonly actor: Object3D,
    ground?: Mesh,
    private readonly profile = motionProfiles.default,
  ) {
    this.mixer = new AnimationMixer(model);
    this.face = new FacialAnimation(model, profile.blinkOffset);
    this.gaze = new LookAtController(model);
    this.turns = inPlaceTurns(model, clips);
    if (ground) this.feet = new FootPlacementIK(model, ground);
  }

  get action() { return this.current; }
  get state() { return { mode: this.mode, clip: this.current?.getClip().name }; }

  setExpression(value: Expression, wince = 0, intensity = 1) {
    this.face.expression = value;
    this.face.wince = wince;
    this.face.intensity = MathUtils.clamp(intensity, 0, 1);
  }
  get speaking() { return Boolean(this.face.speech); }
  setDialogue(...args: Parameters<FacialAnimation['setDialogue']>) { this.face.setDialogue(...args); }
  setSpeaking(value: boolean, text?: string, progress?: number) { this.face.setSpeaking(value, text, progress); }
  lookAt(worldTarget?: Vector3) { this.target = worldTarget; }
  freeze(durationSec: number) { this.frozen = Math.max(this.frozen, durationSec); }

  /** Speed in m/s, desired heading in radians about +Y. Translation stays with exploration. */
  locomote(speed: number, heading: number): void {
    this.movement = { speed, heading };
  }

  gaitRate(name: 'Walk' | 'Run', speed: number): number {
    return clamp(speed / this.profile[name].speed, 0, 2.1);
  }

  play(mode: Mode, name: string, options: Playback = {}): AnimationAction | undefined {
    const clip = (mode === 'locomotion' ? this.turns.get(name) : undefined) ?? this.clips.get(name)
      ?? (mode === 'combat' ? this.clips.get('BattleIdle') : undefined) ?? this.clips.get('Idle');
    if (!clip?.duration) return;
    const next = this.mixer.clipAction(clip);
    const previous = this.current;
    if (mode !== 'locomotion') {
      this.turn = this.movement = undefined;
      this.gait = 'Idle';
      this.stoppedFor = 0;
    }
    if (next === previous && mode === this.mode && !options.restart) {
      next.setEffectiveTimeScale(options.rate ?? 1);
      return next;
    }
    if (mode !== this.mode) {
      this.feet?.reset();
      this.gaze.reset();
    }
    this.mode = mode;
    this.fadeTime = 0;
    this.fadeDuration = this.weights.size && options.fade !== 0 ? clamp(options.fade ?? 0.2, 0.16, 0.28) : 0;
    for (const action of this.weights.keys()) this.weights.set(action, action.getEffectiveWeight());
    const from = previous?.getClip();
    const phase = previous && previous !== next && stride(from?.name) && stride(clip.name)
      ? previous.time / previous.getClip().duration : 0;
    const once = !!options.once;
    next.reset().setLoop(once ? LoopOnce : LoopRepeat, once ? 1 : Infinity);
    next.clampWhenFinished = once;
    next.time = phase * clip.duration;
    const weight = this.weights.get(next) ?? 0;
    next.setEffectiveTimeScale(options.rate ?? 1).setEffectiveWeight(weight).play();
    this.weights.set(next, weight);
    this.current = next;
    this.markers = options.markers ?? (stride(clip.name) ? this.profile[clip.name].contacts : []);
    this.blend(0);
    return next;
  }

  private blend(dt: number, manual?: number): void {
    this.fadeTime += dt;
    const t = manual ?? (this.fadeDuration ? smoothstep(this.fadeTime, 0, this.fadeDuration) : 1);
    const current = this.current;
    if (!current) return;
    for (const [action, initial] of this.weights) {
      if (action !== current && t === 1) {
        action.stop();
        this.weights.delete(action);
      } else {
        action.setEffectiveWeight(MathUtils.lerp(initial, Number(action === current), t));
        if (action !== current && stride(action.getClip().name) && stride(current.getClip().name)) {
          action.setEffectiveTimeScale(current.timeScale * action.getClip().duration / current.getClip().duration);
        }
      }
    }
  }

  private steer(dt: number): void {
    if (!this.movement) return;
    const { speed, heading } = this.movement;
    const difference = heading - this.actor.rotation.y;
    const angle = Math.atan2(Math.sin(difference), Math.cos(difference));
    const next = gaitAtSpeed(speed, this.gait);
    // Finish the run-to-walk blend before discarding the stride on a
    // momentary stop. Translation and cycle rate still stop immediately.
    this.stoppedFor = next === 'Idle' ? this.stoppedFor + dt : 0;
    this.gait = next === 'Idle' && this.gait !== 'Idle' && this.stoppedFor < 0.18
      && Math.abs(angle) < Math.PI / 4 ? 'Walk' : next;
    if (this.gait === 'Idle' && stride(this.current?.getClip().name) && Math.abs(angle) < Math.PI / 4) {
      this.feet?.beginStop();
    }
    const moving = this.gait !== 'Idle';
    if (moving || this.current?.paused) this.turn = undefined;
    let lean = 0;
    if (!moving && !this.turn && Math.abs(angle) > MathUtils.degToRad(50)) {
      const name = angle > 0 ? 'TurnLeft90' : 'TurnRight90';
      if (this.turns.has(name)) {
        this.turn = { start: this.actor.rotation.y, angle: clamp(angle, -Math.PI / 2, Math.PI / 2) };
        this.play('locomotion', name, { once: true, restart: true });
      }
    }
    if (this.turn && this.current) {
      const fraction = smoothstep(this.current.time + dt, 0, this.current.getClip().duration);
      this.actor.rotation.y = this.turn.start + this.turn.angle * fraction;
    } else {
      const rotation = angle * (1 - Math.exp(-12 * dt));
      this.actor.rotation.y += rotation;
      if (moving && dt) lean = clamp(-rotation / dt * speed * 0.009, -0.15, 0.15);
      const rate = this.gait === 'Idle' ? 1 : this.gaitRate(this.gait, speed);
      this.play('locomotion', this.gait, { rate });
    }
    this.bank = damp(this.bank, lean, 10, dt);
  }

  /** A cinematic can drive clip time directly while blends and expressions still advance. */
  update(dt: number, options: { sampled?: boolean; blend?: number; grounded?: boolean } = {}): void {
    const held = Math.min(dt, this.frozen);
    this.frozen -= held;
    dt -= held;
    if (held && !dt) return;
    this.restore();
    this.steer(dt);
    this.blend(dt, options.blend);
    const action = this.current;
    const clip = action?.getClip();
    const delta = options.sampled ? 0 : dt;
    const from = action && clip ? action.time / clip.duration : 0;
    const advance = action && clip && !action.paused ? delta * action.timeScale / clip.duration : 0;
    this.mixer.update(delta);
    const stationary = clip?.name === 'Idle' || clip?.name === 'Listening';
    if (this.mode === 'locomotion') {
      this.base.copy(this.model.quaternion);
      this.model.rotateZ(this.bank);
      this.feet?.update(dt, clip?.name === 'Idle' && !this.turn);
    } else if (options.grounded && (stationary || stride(clip?.name))) {
      this.feet?.update(dt, stationary);
    } else {
      this.feet?.reset();
    }
    this.gaze.update(dt, this.target);
    this.face.update(dt);
    if (action && clip && advance && this.onPhase) {
      const once = action.loop === LoopOnce;
      const to = once ? Math.min(1, from + advance) : from + advance;
      for (let cycle = 0; cycle <= Math.floor(to); ++cycle) {
        for (const marker of this.markers) {
          const at = cycle + marker.phase;
          if (at > from && at <= to) this.onPhase({ clip: clip.name, ...marker });
        }
      }
      if (once && action.paused) this.onPhase({ clip: clip.name, phase: 1, type: 'finished' });
    }
  }

  /** Explicit multi-clip poses for the wound choreography, with its own contact solver. */
  sample(frames: PoseFrame[], dt: number): void {
    this.movement = undefined;
    this.restore();
    this.mode = 'cinematic';
    this.current = this.turn = undefined;
    this.feet?.reset();
    for (const action of this.weights.keys()) {
      if (!frames.some(([name, , weight = 1]) => weight > 0.002 && this.clips.get(name) === action.getClip())) {
        action.stop();
        this.weights.delete(action);
      }
    }
    for (const [name, fraction, weight = 1] of frames) {
      const clip = this.clips.get(name);
      if (!clip || weight <= 0.002) continue;
      const action = this.mixer.clipAction(clip);
      if (!this.weights.has(action)) action.reset().setLoop(LoopOnce, 1).play();
      action.paused = true;
      action.time = clamp(fraction, 0, 1) * clip.duration;
      action.setEffectiveWeight(weight);
      this.weights.set(action, weight);
    }
    this.mixer.update(0);
    this.face.update(dt);
  }

  private restore(): void {
    this.gaze.restore();
    this.feet?.restore();
    if (this.bank) this.model.quaternion.copy(this.base);
    if (!this.movement) this.bank = 0;
  }

  reset(): void {
    this.restore();
    this.feet?.reset();
    this.gaze.reset();
    this.face.reset();
    this.mixer.stopAllAction();
    this.weights.clear();
    this.current = this.mode = this.target = this.movement = this.turn = undefined;
    this.stoppedFor = this.frozen = this.bank = 0;
    this.gait = 'Idle';
  }
}
