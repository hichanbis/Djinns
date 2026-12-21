import * as THREE from 'three';
import { getBattleTargets, type AmbushBattleState } from '../core/battle/ambush';
import { BalaBattleCamera, type BattleCameraBeat } from './BalaBattleCamera';
import type { Actor } from './DesertScene';
import { SandDust } from './SandDust';

export const cassimAttackContactPhase = 11 / 29;

const combatantIds = ['cassim', 'mahdi', 'al-ras-leader', 'al-ras-left'];
const rowOffset = 1.94;
const fighterOffset = 1.25;
const arenaZ = -4.5;
const formation = [
  [-rowOffset, -fighterOffset, Math.PI / 2], [-rowOffset, fighterOffset, Math.PI / 2],
  [rowOffset, -fighterOffset, -Math.PI / 2], [rowOffset, fighterOffset, -Math.PI / 2],
] as const;

interface Fighter {
  actor: Actor;
  home: THREE.Vector3;
  head?: THREE.Object3D;
  heading: number;
  motion?: THREE.AnimationAction;
}

type BattleAction = NonNullable<AmbushBattleState['lastAction']>;

interface AnimationBeat {
  action: BattleAction;
  attacker: Fighter;
  target: Fighter;
  startedAt: number;
  timing: { impact: number; duration: number };
  approach: Approach | null;
  impacted: boolean;
  braced: boolean;
  earlyReaction: boolean;
}

interface Approach {
  forward: THREE.Vector2;
  distance: number;
  pathLength: number;
  pathSamples: readonly number[];
  sidestep: number;
  arrivesAt: number;
  returnsAt: number;
  clip: 'Attack' | 'Ability';
  contactPhase: number;
  contactHold: number;
  yawOffset: number;
  marker?: THREE.Object3D;
  phase: 'advance' | 'strike' | 'return' | null;
  step: number;
}

interface BattlePresentationEvents {
  onImpact: (sequence: number) => void;
  onComplete: (sequence: number) => void;
  onFootstep: (intensity: number) => void;
  onHudAnchors?: (anchors: BattleHudAnchors | null) => void;
}

interface HudPoint {
  x: number;
  y: number;
}

export interface BattleHudAnchors {
  actor: HudPoint;
  target: HudPoint;
}

const sparkCount = 10;
const sparkTime = 0.21;
const ease = THREE.MathUtils.smoothstep;
const defaultStride = { advance: 2, retreat: 1.5 };
const leaderStride = { advance: 2.7, retreat: 1.25 };
const pathSteps = 16;

export class BalaBattleScene {
  private fighters = new Map<string, Fighter>();
  private battle: AmbushBattleState | null = null;
  private highlightedTarget: string | null = null;
  private cameraTarget: string | null = null;
  private beat: AnimationBeat | null = null;
  private sequence = 0;
  private readonly center = new THREE.Vector3();
  private readonly groundUp = new THREE.Vector3();
  private readonly hudPoint = new THREE.Vector3();
  private readonly sparkOrigin = new THREE.Vector3();
  private readonly sparkPositions = new Float32Array(sparkCount * 2 * 3);
  private sparkGeometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(this.sparkPositions, 3));
  private sparks = new THREE.LineSegments(this.sparkGeometry, new THREE.LineBasicMaterial({
    color: 0xffe2b9, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  private activeRing = this.makeRing(0xffdf83);
  private targetRing = this.makeRing(0xf9a17c);
  private reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly shot: BalaBattleCamera;
  private readonly dust: SandDust;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    scene: THREE.Scene,
    private place: (actor: Actor, x: number, z: number) => void,
    private readonly events: BattlePresentationEvents,
  ) {
    this.shot = new BalaBattleCamera(camera, this.reduceMotion);
    this.dust = new SandDust(scene);
    this.sparks.frustumCulled = false;
    this.sparks.visible = false;
    scene.add(this.sparks, this.activeRing, this.targetRing);
  }

  private makeRing(color: number) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.39, 0.416, 52),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.87, depthWrite: false, side: THREE.DoubleSide }),
    );
    ring.visible = false;
    return ring;
  }

  public enter(cassim: Actor | null, mahdi: Actor | null, enemies: readonly Actor[]): void {
    if (!cassim || !mahdi || enemies.length !== 2) return;
    this.center.set(0, 0, arenaZ);
    [cassim, mahdi, ...enemies].forEach((actor, index) => {
      const [x, z, heading] = formation[index];
      const fighter = {
        actor,
        home: new THREE.Vector3(this.center.x + x, 0, this.center.z + z),
        head: actor.root.getObjectByName('Head') ?? actor.root.getObjectByName('mixamorigHead'),
        heading,
      };
      this.fighters.set(combatantIds[index], fighter);
      actor.root.visible = true;
      this.setGear(actor, true);
      this.position(fighter, fighter.home.x, fighter.home.z, fighter.heading);
      fighter.home.copy(actor.root.position);
      this.center.y += fighter.home.y / formation.length;
      this.play(fighter, 'BattleIdle', 0);
    });
    this.shot.reset(this.center);
  }

  public sync(battle: AmbushBattleState, highlightedTarget: string | null): void {
    this.battle = battle;
    const defaultTarget = getBattleTargets(battle, 'attack')[0]?.id ?? null;
    const selectedTarget = battle.combatants.find(({ id, hp }) => id === highlightedTarget && hp > 0);
    this.highlightedTarget = battle.phase === 'command' ? selectedTarget?.id ?? defaultTarget : null;
    this.cameraTarget = this.highlightedTarget === battle.activeId ? defaultTarget : this.highlightedTarget;
    const action = battle.lastAction;
    if (!action) {
      if (this.sequence > 0) this.resetFighters();
      this.sequence = 0;
      return;
    }
    if (action.sequence === this.sequence) return;
    const attacker = this.fighters.get(action.actorId);
    const target = this.fighters.get(action.targetId);
    if (!attacker || !target) return;

    this.sequence = action.sequence;
    const approach = action.kind === 'damage' || action.kind === 'miss'
      ? this.planApproach(attacker, target, action) : null;
    const timing = approach ? {
      impact: THREE.MathUtils.lerp(approach.arrivesAt, approach.returnsAt - approach.contactHold, approach.contactPhase),
      duration: approach.returnsAt + THREE.MathUtils.clamp(approach.pathLength * 0.16, 0.38, 0.68),
    } : action.kind === 'heal' ? { impact: 0.33, duration: 0.69 } : { impact: 0.23, duration: 0.45 };
    this.beat = {
      action, attacker, target, startedAt: performance.now(), timing, approach,
      impacted: false, braced: false, earlyReaction: false,
    };
    if (!approach) this.play(attacker, action.kind === 'guard' ? 'Guard' : 'Item', 0.1, timing.duration, action.kind === 'heal');
  }

  private planApproach(attacker: Fighter, target: Fighter, action: BattleAction): Approach {
    const x = target.home.x - attacker.home.x;
    const z = target.home.z - attacker.home.z;
    const gap = Math.hypot(x, z);
    const forward = new THREE.Vector2(x / gap, z / gap);
    const { clips, root, attackContact, abilityContact } = attacker.actor;
    const ability = action.commandId === 'ability';
    const clip = ability && clips.has('Ability') ? 'Ability' : 'Attack';
    const contact = clip === 'Ability' ? abilityContact : undefined;
    const marker = (clip === 'Attack' ? attackContact : contact?.marker) ?? root.getObjectByName(`${clip}Contact`);
    let reach = action.actorId === 'cassim' && clip === 'Attack' ? 0.89 : 1.16;
    let yawOffset = 0;
    if (marker) {
      const local = root.worldToLocal(marker.getWorldPosition(new THREE.Vector3()));
      reach = THREE.MathUtils.clamp(Math.hypot(local.x, local.z) + 0.18, 0.83, 1.28);
      yawOffset = THREE.MathUtils.clamp(-Math.atan2(local.x, local.z), -0.62, 0.62);
    }
    const distance = Math.max(0, gap - reach);
    let sidestep = 0;
    for (const fighter of this.fighters.values()) {
      if (fighter === attacker || fighter === target) continue;
      const dx = fighter.home.x - attacker.home.x;
      const dz = fighter.home.z - attacker.home.z;
      const along = dx * forward.x + dz * forward.y;
      const cross = dz * forward.x - dx * forward.y;
      if (along > 0.48 && along < distance - 0.26 && Math.abs(cross) < 0.66) {
        sidestep = cross >= 0 ? -0.75 : 0.75;
        break;
      }
    }
    // Measure the detour as well as the forward displacement. Tying the cycle
    // to actual distance keeps planted feet from skating around another actor.
    const pathSamples = [0];
    let pathLength = 0;
    let lastLateral = 0;
    for (let step = 1; step <= pathSteps; step++) {
      const lateral = sidestep * Math.sin(step * Math.PI / pathSteps);
      pathLength += Math.hypot(distance / pathSteps, lateral - lastLateral);
      pathSamples.push(pathLength);
      lastLateral = lateral;
    }
    const arrivesAt = THREE.MathUtils.clamp(pathLength * 0.18, 0.35, 0.72);
    const contactHold = this.reduceMotion ? 0 : ability ? 0.052 : 0.033;
    const strikeDuration = clips.get(clip)?.duration || (ability ? 0.83 : 0.66);
    const returnsAt = arrivesAt + strikeDuration + contactHold;
    const contactPhase = contact?.phase ?? (action.actorId === 'cassim'
      ? (clip === 'Ability' ? 19 / 31 : cassimAttackContactPhase) : action.actorId === 'mahdi' ? 14 / 29 : 13 / 29);
    return {
      forward, distance, pathLength, pathSamples, sidestep, arrivesAt, returnsAt, clip, marker,
      contactPhase, contactHold, yawOffset,
      phase: null, step: 0,
    };
  }

  private fractionAlongPath(approach: Approach, distanceFraction: number): number {
    if (approach.sidestep === 0 || distanceFraction <= 0 || distanceFraction >= 1) return distanceFraction;
    const length = distanceFraction * approach.pathLength;
    const index = approach.pathSamples.findIndex((sample) => sample >= length);
    const from = approach.pathSamples[index - 1];
    const to = approach.pathSamples[index];
    return (index - 1 + (length - from) / (to - from)) / pathSteps;
  }

  private position(fighter: Fighter, x: number, z: number, heading: number): void {
    const { actor } = fighter;
    this.place(actor, x, z);
    this.orient(fighter, heading);
  }

  private orient({ actor }: Fighter, heading: number): void {
    actor.root.rotation.y = heading;
    this.groundUp.copy(actor.terrainNormal).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -heading);
    actor.terrainPivot.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, this.groundUp);
  }

  private play(fighter: Fighter, name: string, blend = 0.15, duration?: number, once = false): void {
    const { actor } = fighter;
    const clip = actor.clips.get(name) ?? actor.clips.get('BattleIdle') ?? actor.clips.get('Idle');
    if (!clip) return;
    const action = actor.mixer.clipAction(clip);
    if (fighter.motion === action && !once) return;

    if (!fighter.motion || blend === 0) {
      actor.mixer.stopAllAction();
      actor.playing.clear();
      actor.currentAction = undefined;
    } else if (fighter.motion !== action) {
      fighter.motion.fadeOut(blend);
    }
    action.reset();
    action.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    action.clampWhenFinished = once;
    action.setEffectiveTimeScale(duration ? clip.duration / duration : 1);
    action.setEffectiveWeight(1);
    if (blend) action.fadeIn(blend);
    action.play();
    fighter.motion = action;
  }

  private setGear(actor: Actor, visible: boolean): void {
    for (const name of ['BattleSword', 'BattleCalame']) {
      const object = actor.root.getObjectByName(name);
      if (object) object.visible = visible;
    }
  }

  private resetFighters(): void {
    this.beat = null;
    this.sparks.visible = false;
    this.dust.clear();
    for (const [index, id] of combatantIds.entries()) {
      const fighter = this.fighters.get(id);
      if (!fighter) continue;
      fighter.actor.root.visible = true;
      fighter.motion = undefined;
      fighter.heading = formation[index][2];
      this.position(fighter, fighter.home.x, fighter.home.z, fighter.heading);
      this.play(fighter, 'BattleIdle', 0);
    }
    this.shot.reset(this.center);
  }

  private updateRing(ring: THREE.Mesh, id: string | null | undefined): void {
    const fighter = id ? this.fighters.get(id) : undefined;
    ring.visible = Boolean(fighter?.actor.root.visible) && this.battle?.phase === 'command';
    if (!ring.visible || !fighter) return;
    ring.position.copy(fighter.actor.root.position).addScaledVector(fighter.actor.terrainNormal, 0.027);
    ring.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, fighter.actor.terrainNormal);
    ring.rotateX(-Math.PI / 2);
  }

  private faceTarget(active: Fighter, target: Fighter, dt: number): void {
    const heading = Math.atan2(target.home.x - active.home.x, target.home.z - active.home.z);
    const difference = heading - active.heading;
    const turn = Math.atan2(Math.sin(difference), Math.cos(difference));
    const blend = this.reduceMotion ? 1 : 1 - Math.exp(-13 * dt);
    active.heading += turn * blend;
    this.orient(active, active.heading);
  }

  private projectHudPoint(fighter: Fighter, headOffset: number): HudPoint {
    if (fighter.head) fighter.head.getWorldPosition(this.hudPoint);
    else {
      this.hudPoint.copy(fighter.actor.root.position);
      this.hudPoint.y += 1.53;
    }
    this.hudPoint.y += headOffset;
    this.hudPoint.project(this.camera);
    return { x: 50 + 50 * this.hudPoint.x, y: 50 - 50 * this.hudPoint.y };
  }

  private updateTraversal(beat: AnimationBeat, approach: Approach, elapsed: number): void {
    const { action, attacker, timing } = beat;
    const { home, heading } = attacker;
    const { distance, forward, sidestep, arrivesAt, returnsAt, contactPhase, contactHold, yawOffset } = approach;
    const advancing = elapsed < arrivesAt;
    const striking = !advancing && elapsed < returnsAt;
    const phase = advancing ? 'advance' : striking ? 'strike' : 'return';
    const phaseStart = advancing ? 0 : striking ? arrivesAt : returnsAt;
    const phaseEnd = advancing ? arrivesAt : striking ? returnsAt : timing.duration;
    const holdElapsed = striking ? THREE.MathUtils.clamp(elapsed - timing.impact, 0, contactHold) : 0;
    const fraction = Math.min(1, (elapsed - phaseStart - holdElapsed) / (phaseEnd - phaseStart - (striking ? contactHold : 0)));
    const eased = ease(fraction, 0, 1);
    const lunge = approach.marker ? 0 : (ease(fraction, 0.18, contactPhase) - ease(fraction, contactPhase, 0.90)) * 0.09;
    const groundFraction = advancing ? eased : 1 - eased;
    const pathFraction = striking ? 1 : this.fractionAlongPath(approach, groundFraction);
    const traveled = distance * pathFraction + (striking ? lunge : 0);
    const arc = striking ? 0 : Math.sin(pathFraction * Math.PI) * sidestep;
    const toward = Math.atan2(forward.x, forward.y);
    const turn = Math.atan2(Math.sin(toward - heading), Math.cos(toward - heading));
    const trim = advancing ? ease(fraction, 0.55, 1) : striking ? 1 : 1 - ease(fraction, 0, 0.5);
    const bank = Math.atan2(-sidestep * Math.PI * Math.cos(pathFraction * Math.PI), Math.max(distance, 0.01));
    const followCurve = ease(fraction, 0.04, 0.24) * (1 - ease(fraction, 0.66, 0.94));
    const facing = yawOffset * trim + bank * followCurve * Number(!striking) + (advancing ? toward - turn * (1 - ease(fraction, 0, 0.24))
      : striking ? toward : toward - turn * ease(fraction, 0.70, 1));
    this.position(attacker, home.x + forward.x * traveled - forward.y * arc,
      home.z + forward.y * traveled + forward.x * arc, facing);

    if (approach.phase !== phase) {
      if (approach.phase === 'strike' && attacker.motion) {
        // The paused action supplies the outgoing pose during the retreat blend.
        attacker.motion.time = attacker.motion.getClip().duration;
      }
      approach.phase = phase;
      approach.step = 0;
      const motion = striking ? approach.clip : advancing ? 'BattleAdvance' : 'BattleRetreat';
      const fallback = striking ? 'Attack' : 'Walk';
      this.play(attacker, attacker.actor.clips.has(motion) ? motion : fallback, 0.075, undefined, striking);
      if (attacker.motion) attacker.motion.paused = true;
    }
    if (attacker.motion) {
      const stride = action.actorId === 'al-ras-leader' ? leaderStride : defaultStride;
      const phaseDistance = approach.pathLength * (advancing ? groundFraction : 1 - groundFraction);
      const cycle = phaseDistance / (advancing ? stride.advance : stride.retreat);
      const clipTime = striking ? fraction : (cycle + 0.10) % 1;
      attacker.motion.time = clipTime * attacker.motion.getClip().duration;
      if (!striking && Math.floor(cycle * 2) > approach.step) {
        approach.step = Math.floor(cycle * 2);
        this.events.onFootstep(advancing ? 0.72 : 0.47);
        if (!this.reduceMotion) {
          const drift = advancing ? -0.75 : 0.55;
          this.dust.emit(attacker.actor.root.position, drift * forward.x, drift * forward.y, advancing ? 0.58 : 0.36);
        }
      }
    }
  }

  private updateBeat(beat: AnimationBeat, now: number): BattleCameraBeat {
    const elapsed = Math.min(beat.timing.duration, (now - beat.startedAt) / 1000);
    const { attacker, target, action, timing, approach } = beat;
    if (approach) {
      this.updateTraversal(beat, approach, elapsed);
      if (!beat.braced && elapsed >= approach.arrivesAt * 0.38) {
        beat.braced = true;
        this.play(target, target.actor.clips.has('Brace') ? 'Brace' : 'Guard', 0.12);
      }
      if (!beat.earlyReaction && elapsed >= timing.impact - 0.09 && !action.defeated) {
        if (action.kind === 'miss' || action.blocked && target.actor.clips.has('Block')) {
          beat.earlyReaction = true;
          this.play(target, action.kind === 'miss' ? 'Dodge' : 'Block', 0.055, 0.47, true);
        }
      }
    }

    if (!beat.impacted && elapsed >= timing.impact) {
      beat.impacted = true;
      if (approach && !beat.earlyReaction) {
        const recoil = action.defeated ? 'Defeat' : action.kind === 'miss' ? 'Dodge' : 'Hit';
        this.play(target, target.actor.clips.has(recoil) ? recoil : 'Hit', 0.045, action.defeated ? 0.67 : 0.38, true);
      }
      if (approach?.marker) {
        approach.marker.getWorldPosition(this.sparkOrigin);
      } else {
        this.sparkOrigin.copy(target.actor.root.position).lerp(attacker.actor.root.position, approach ? 0.29 : 0);
        this.sparkOrigin.y += action.kind === 'heal' ? 0.70 : 1.06;
      }
      this.sparks.material.color.setHex(action.kind === 'heal' ? 0x9fe5ba : 0xffddb4);
      this.events.onImpact(action.sequence);
    }

    const sparkAge = elapsed - timing.impact;
    this.sparks.visible = !this.reduceMotion && (action.kind === 'damage' || action.kind === 'heal') && sparkAge >= 0 && sparkAge < sparkTime;
    if (this.sparks.visible) this.updateSparks(sparkAge);

    if (elapsed === timing.duration) {
      this.position(attacker, attacker.home.x, attacker.home.z, attacker.heading);
      this.beat = null;
      this.events.onComplete(action.sequence);
    }
    const kind = approach ? (action.commandId === 'ability' ? 'ability' : 'attack') : action.kind === 'heal' ? 'heal' : 'guard';
    return {
      origin: attacker.home, actor: attacker.actor.root.position, target: target.actor.root.position,
      progress: elapsed / timing.duration, impact: timing.impact / timing.duration,
      kind, player: !action.actorId.startsWith('al-ras'),
    };
  }

  private updateSparks(age: number): void {
    this.sparks.position.copy(this.sparkOrigin);
    this.sparks.material.opacity = 1 - age / sparkTime;
    for (let index = 0; index < sparkCount; index++) {
      const angle = index * 2.399963;
      const speed = 0.66 + (index % 5) * 0.41;
      const tip = age + 0.027 * (1 - age / sparkTime);
      for (const [vertex, length] of [[0, age], [1, tip]]) {
        const start = index * 6 + vertex * 3;
        this.sparkPositions[start] = length * speed * Math.cos(angle);
        this.sparkPositions[start + 1] = length * (0.25 + 2 * Math.sin(angle)) - age * age * 3;
        this.sparkPositions[start + 2] = length * speed * Math.sin(angle * 0.67);
      }
    }
    this.sparkGeometry.getAttribute('position').needsUpdate = true;
  }

  public update(dt: number, viewportHeight = window.innerHeight * Math.min(window.devicePixelRatio, 2)): void {
    if (this.fighters.size === 0) return;
    const beat = this.beat ? this.updateBeat(this.beat, performance.now()) : null;
    const active = this.battle?.activeId ? this.fighters.get(this.battle.activeId) : undefined;
    const cameraTarget = this.cameraTarget ? this.fighters.get(this.cameraTarget) : undefined;
    const target = this.highlightedTarget ? this.fighters.get(this.highlightedTarget) : undefined;
    const command = !beat && active && cameraTarget;
    if (command) this.faceTarget(active, cameraTarget, dt);
    this.shot.update(dt, beat, command ? cameraTarget.actor.root.position : undefined);
    this.dust.update(dt, viewportHeight);
    this.updateRing(this.activeRing, this.battle?.activeId);
    this.updateRing(this.targetRing, this.highlightedTarget);

    for (const combatant of this.battle?.combatants ?? []) {
      const fighter = this.fighters.get(combatant.id);
      if (!fighter) continue;
      if (combatant.hp > 0 && fighter !== this.beat?.attacker && fighter !== this.beat?.target) {
        this.play(fighter, combatant.isGuarding ? 'Guard' : 'BattleIdle');
      }
      fighter.actor.mixer.update(dt);
    }

    if (this.events.onHudAnchors && command && target) {
      this.camera.updateMatrixWorld();
      this.events.onHudAnchors({
        actor: this.projectHudPoint(active, -0.39),
        target: this.projectHudPoint(target, 0.3),
      });
    }
  }

  public leave(): void {
    for (const { actor } of this.fighters.values()) {
      this.setGear(actor, false);
      actor.mixer.stopAllAction();
      actor.currentAction = undefined;
      actor.playing.clear();
      actor.root.visible = true;
    }
    this.fighters.clear();
    this.battle = null;
    this.cameraTarget = this.highlightedTarget = null;
    this.beat = null;
    this.sequence = 0;
    this.dust.clear();
    this.sparks.visible = this.activeRing.visible = this.targetRing.visible = false;
    this.events.onHudAnchors?.(null);
  }

  public dispose(): void {
    this.leave();
    this.sparks.removeFromParent();
    this.sparkGeometry.dispose();
    this.sparks.material.dispose();
    this.dust.dispose();
  }
}
