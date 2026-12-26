import * as THREE from 'three';
import { scene11Timeline, type Scene11Beat } from '../core/exploration/opening';
import { prepareListeningPose, BalaCinematicActing, retargetBalaMotion } from './BalaCinematicActing';
import type { BalaCinematicProps } from './BalaCinematicProps';
import { BalaOpeningCamera } from './BalaOpeningCamera';
import { balaGate } from './BalaSkyline';
import type { Actor, ActorMotion } from './DesertScene';

export type OpeningSound = 'hoof' | 'camel' | 'breath' | 'gravel' | 'scrape' | 'knee' | 'gasp';

interface Direction {
  place(actor: Actor, x: number, z: number): void;
  play(actor: Actor, motion: ActorMotion, speed: number): void;
  sound(cue: OpeningSound, intensity: number): void;
  finish(beat: Scene11Beat): void;
}

const { smoothstep, lerp } = THREE.MathUtils;
const point = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const up = point(0, 1, 0);
const gripAt = 0.42;
const reinTaken = 0.36;
const captainRelease = 10 / 48;
const leaveTreeAt = 0.08;

const roadBehind = point(0.25, 1.8, 1);
const noiseSource = point(3.65, 1.28, -12.56);
const lookoutBeats = new Set<Scene11Beat>(['halt', 'return', 'relief', 'banter']);
const leadOfferBeats = new Set<Scene11Beat>(['offer-rein', 'dry-reply']);
const leadHeldBeats = new Set<Scene11Beat>(['ridge', 'new-city', 'gravel', 'fresh-start', 'offscreen',
  'flank', 'captain-draw', 'demand']);

export function setCaptainSwordVisibility(root: THREE.Object3D | undefined, state: 'sheathed' | 'drawing' | 'drawn'): void {
  const drawn = root?.getObjectByName('AlRasWeapon');
  const sheathed = root?.getObjectByName('AlRasSheathedWeapon');
  const drawing = root?.getObjectByName('AlRasDrawWeapon');
  if (!drawn || !sheathed) return;
  drawn.visible = state === 'drawn' || state === 'drawing' && !drawing;
  sheathed.visible = state === 'sheathed';
  if (drawing) drawing.visible = state === 'drawing';
}

export class BalaOpeningScene {
  private readonly acting: BalaCinematicActing[];
  private readonly shot: BalaOpeningCamera;
  private readonly actors: readonly Actor[];
  private readonly targets = Array.from({ length: 11 }, () => new THREE.Vector3());
  private readonly leadEnds: [THREE.Vector3 | null, THREE.Vector3 | null] = [null, null];
  private readonly purse: THREE.Object3D;
  private readonly sword?: THREE.Object3D;
  private readonly swordGrip = new THREE.Vector3();
  private readonly drawRotation = new THREE.Quaternion();
  private readonly wristRotation = new THREE.Quaternion();
  private readonly bladeAngles = new THREE.Euler();
  private beat: Scene11Beat = 'halt';
  private time = 0;
  private finished = false;

  constructor(
    camera: THREE.PerspectiveCamera,
    private readonly props: BalaCinematicProps,
    private readonly cassim: Actor,
    private readonly mahdi: Actor,
    private readonly captain: Actor,
    private readonly guard: Actor,
    private readonly direct: Direction,
    reducedMotion: boolean,
  ) {
    prepareListeningPose(cassim.clips);
    prepareListeningPose(mahdi.clips);
    this.actors = [cassim, mahdi, captain, guard];
    this.acting = this.actors.map(actor => new BalaCinematicActing(
      actor.terrainPivot.children[0],
      actor === cassim || actor === mahdi ? actor.clips.get('BattleIdle') : undefined,
    ));
    this.shot = new BalaOpeningCamera(camera, reducedMotion);
    this.purse = props.attachPurse(mahdi.root);
    this.sword = cassim.root.getObjectByName('BattleSword');
    if (this.sword) this.sword.visible = false;

    this.adapt(cassim, mahdi, 'Walk', 'Walk');
    this.adapt(captain, cassim, 'Ride', 'Ride');
    this.adapt(captain, mahdi, 'Ride', 'Ride');
    cassim.root.rotation.y = Math.PI;
    mahdi.root.rotation.y = Math.PI;
    captain.root.rotation.y = -1;
    guard.root.rotation.y = 1.2;
  }

  private adapt(donor: Actor, recipient: Actor, clipName: string, name: string): void {
    const clip = donor.clips.get(clipName);
    if (!clip || recipient.clips.has(name)) return;
    recipient.clips.set(name, retargetBalaMotion(
      donor.terrainPivot.children[0], recipient.terrainPivot.children[0], clip, name,
    ));
  }

  public enter(beat: Scene11Beat): void {
    this.beat = beat;
    this.time = 0;
    this.finished = false;
  }

  public get coinPurse(): THREE.Object3D {
    return this.purse;
  }

  public leave(): void {
    for (const pose of this.acting) pose.restore();
    setCaptainSwordVisibility(this.captain.root, 'drawn');
    this.props.update(0, 1, 0);
  }

  public update(dt: number): string {
    const { beat, cassim, mahdi } = this;
    const duration = scene11Timeline[beat].duration;
    const speaker = scene11Timeline[beat].line?.speaker;
    const speaking = this.time < Math.max(1.2, (scene11Timeline[beat].line?.text.length ?? 0) / 15);
    const speechText = scene11Timeline[beat].line?.text;
    const speechProgress = this.time / Math.max(1.2, (speechText?.length ?? 0) / 15);
    cassim.animator.setSpeaking(speaking && speaker === 'Cassim', speechText, speechProgress);
    mahdi.animator.setSpeaking(speaking && speaker === 'Mahdi', speechText, speechProgress);
    this.captain.animator.setSpeaking(speaking && speaker === 'Homme d’Al Ras', speechText, speechProgress);
    const resolve = beat === 'principle' ? 0.5 + 0.5 * smoothstep(this.time, 0.12, 0.65)
      : beat === 'warning' ? 0.55 + 0.45 * smoothstep(this.time, 0.16, 0.44) : 1;
    cassim.animator.setExpression(beat === 'relief' || beat === 'banter' ? 'neutral' : 'serious', 0, resolve);
    const smiles = ['relief', 'banter', 'new-city', 'gravel', 'fresh-start'].includes(beat)
      || beat === 'ridge' && this.time > 0.35;
    // A moment of surprise before Mahdi understands the interruption.
    const realization = beat === 'offscreen' ? smoothstep(this.time, 0.23, 0.66) : 1;
    mahdi.animator.setExpression(smiles ? 'smile' : 'serious', 0, realization);
    this.captain.animator.setExpression('serious');

    const previous = this.time;
    this.time += dt;
    const elapsed = this.time;
    const progress = duration ? THREE.MathUtils.clamp(elapsed / duration, 0, 1) : 0;
    const alert = beat === 'gravel' ? smoothstep(progress, 0.06, 0.8)
      : beat === 'fresh-start' || beat === 'offscreen' || beat === 'flank' ? 1 : 0;

    for (const pose of this.acting) pose.restore();
    // Camels are already stopped at the shade of the rocks.
    this.props.update(dt, 1, alert, this.leadEnds);

    this.restoreGroundParent(cassim);
    this.restoreGroundParent(mahdi);
    this.stageBrothers(progress, dt);
    this.stageAttackers(progress, dt);
    this.stageActing(progress, dt);

    const drawn = beat === 'warning' || beat === 'battle-transition' || beat === 'draw-blade' && progress >= gripAt;
    if (this.sword) this.sword.visible = drawn;
    this.sound(previous);

    const face = beat === 'fresh-start' || beat === 'offscreen'
      ? this.acting[1].landmark('head', this.targets[9]) : undefined;
    const id = this.shot.update(beat, elapsed, progress, dt, this.props.mounts, this.purse, face);
    if (duration && elapsed >= duration && !this.finished) {
      this.finished = true;
      this.direct.finish(beat);
    }
    return id;
  }

  private restoreGroundParent(actor: Actor): void {
    if (actor.root.parent?.type === 'Scene') return;
    let scene = actor.root.parent;
    while (scene?.parent) scene = scene.parent;
    scene?.add(actor.root);
    actor.root.rotation.y = Math.PI;
  }

  private stageBrothers(progress: number, dt: number): void {
    const { beat, cassim, mahdi } = this;
    const halting = beat === 'halt';
    const returning = beat === 'return';
    // Short final approach from the tree edge instead of a long walk across the camp.
    const approach = returning ? smoothstep(progress, leaveTreeAt, 1) : halting ? 0 : 1;
    const readyForBattle = beat === 'draw-blade' || beat === 'warning' || beat === 'battle-transition';
    const flank = beat === 'flank' ? progress
      : beat === 'captain-draw' || beat === 'demand' || readyForBattle ? 1 : 0;

    const mahdiX = lerp(-2.65, -0.73, approach);
    const mahdiZ = lerp(-9.57, -9.63, approach) + (readyForBattle ? 0.34 : 0);
    const pace = dt > 0 ? Math.hypot(mahdiX - mahdi.root.position.x, mahdiZ - mahdi.root.position.z) / dt : 0;
    const cassimX = readyForBattle ? 0.21 : 0.04;
    const cassimZ = readyForBattle ? -10.35 : -10.23;

    this.direct.place(cassim, cassimX, cassimZ);
    this.direct.place(mahdi, mahdiX, mahdiZ);
    cassim.root.visible = true;
    mahdi.root.visible = !halting;

    const offeringRein = beat === 'principle' || beat === 'debt' || beat === 'remount-order'
      || leadOfferBeats.has(beat) || beat === 'ridge';
    const hearsThreat = beat === 'gravel' || beat === 'fresh-start' || beat === 'offscreen';
    const mahdiLook = returning && approach < 0.85 ? this.targets[8].set(0.08, 0, -9.53)
      : beat === 'ridge' && progress <= reinTaken ? cassim.root.position
        : beat === 'ridge' || beat === 'new-city' || beat === 'gravel' ? balaGate
          : flank > 0 ? this.targets[8].set(flank > 0.55 ? 0.61 : 2.26, 0, flank > 0.55 ? -8.67 : -11.76)
            : cassim.root.position;

    const cassimHeading = readyForBattle ? 1.25
      : flank > 0 ? 1.04 : hearsThreat ? 0.55 : offeringRein ? -0.56 : 0.24;
    this.turn(cassim, cassimHeading, dt, 6);
    this.face(mahdi, mahdiLook, dt, 6);

    if (readyForBattle) {
      cassim.animator.play('cinematic', 'BattleIdle');
    } else if (beat === 'principle' || beat === 'debt' || beat === 'remount-order') {
      cassim.animator.play('cinematic', 'TalkCalm');
    } else {
      cassim.animator.play('cinematic', 'Listening');
    }

    if (returning && pace > 0.1 && approach > 0 && approach < 0.98) {
      this.direct.play(mahdi, 'Walk', Math.min(2.2, pace));
    } else if (readyForBattle) {
      mahdi.animator.play('cinematic', 'BattleIdle');
    } else if (beat === 'banter' || beat === 'new-city') {
      mahdi.animator.play('cinematic', 'TalkUpbeat');
    } else if (beat === 'dry-reply') {
      mahdi.animator.play('cinematic', 'TalkShrug', { once: true });
    } else if (beat === 'relief') {
      mahdi.animator.play('cinematic', 'TalkThumbsUp', { once: true });
    } else {
      mahdi.animator.play('cinematic', 'Listening');
    }

    cassim.animator.update(dt, { grounded: true });
    mahdi.animator.update(dt, { grounded: true });
  }

  private stageActing(progress: number, dt: number): void {
    const { beat, guard, captain } = this;
    const [cassimPose, mahdiPose] = this.acting;
    const [cassimHead, mahdiHead, cassimWaist, mahdiWaist, leadMeet, hand, otherHand, , wrist] = this.targets;
    cassimPose.landmark('head', cassimHead);
    mahdiPose.landmark('head', mahdiHead);
    cassimPose.landmark('waist', cassimWaist);
    mahdiPose.landmark('waist', mahdiWaist);

    const behind = lookoutBeats.has(beat);
    const offer = leadOfferBeats.has(beat);
    const transferring = beat === 'ridge';
    const handoff = transferring ? smoothstep(progress, 0.22, reinTaken) : 0;
    const readyForBattle = beat === 'draw-blade' || beat === 'warning' || beat === 'battle-transition';
    const mahdiHoldsLead = leadHeldBeats.has(beat);
    const cassimHoldsLead = !readyForBattle;
    const afterReveal = beat === 'flank' || beat === 'captain-draw' || beat === 'demand' || readyForBattle;
    const belt = beat === 'return' && progress > leaveTreeAt && progress < 0.55;
    const speaker = scene11Timeline[beat].line?.speaker;
    const towardsNoise = beat === 'gravel' || beat === 'fresh-start' || beat === 'offscreen';

    const cassimLook = behind ? roadBehind
      : towardsNoise ? noiseSource
        : afterReveal ? this.head(captain, this.targets[9]) : mahdiHead;
    leadMeet.copy(cassimWaist).lerp(mahdiWaist, 0.49);
    leadMeet.y += 0.20;
    leadMeet.z += 0.055;
    const mahdiLook = transferring && progress < reinTaken ? leadMeet
      : transferring || beat === 'new-city' || beat === 'gravel' ? balaGate
        : beat === 'offscreen' && this.time > 0.2 ? noiseSource
          : beat === 'flank' && progress < 0.52 ? this.head(captain, this.targets[10])
            : afterReveal ? this.head(guard, this.targets[10]) : cassimHead;

    this.reinHand(this.mahdi, mahdiWaist, hand, -0.25, 0.08, 0.26);
    if (belt) this.reinHand(this.mahdi, mahdiWaist, hand, -0.12, 0.035, 0.1);
    if (transferring) {
      const reachRein = smoothstep(progress, 0, 0.22) * (1 - smoothstep(progress, 0.40, 0.85));
      hand.lerp(wrist.set(-0.073, -0.074, 0.076).add(leadMeet), reachRein);
    }
    const speakingNow = this.time < Math.max(1.2, (scene11Timeline[beat].line?.text.length ?? 0) / 15);
    mahdiPose.apply({
      lookAt: mahdiLook,
      eyeTarget: beat === 'offscreen' ? noiseSource
        : beat === 'dry-reply' && this.time < 0.32 ? leadMeet : undefined,
      torsoTurn: speaker === 'Mahdi' ? 0.10 : 0,
      torsoLean: beat === 'offscreen' ? 0.08 : 0,
      speaking: speakingNow && speaker === 'Mahdi',
      rightHand: belt || mahdiHoldsLead ? { target: hand, grip: belt ? 0.55 : 0.86 } : undefined,
    }, dt);

    this.reinHand(this.cassim, cassimWaist, hand, -0.13, 0.10, 0.37);
    this.reinHand(this.cassim, cassimWaist, otherHand, 0.14, 0.12, 0.34);
    if (offer || transferring) {
      hand.lerp(leadMeet, beat === 'offer-rein' ? smoothstep(progress, 0, 1) : 1);
    }
    const draw = beat === 'draw-blade' ? progress : beat === 'warning' || beat === 'battle-transition' ? 1 : 0;
    const swordHand = draw > 0 ? this.drawSword(draw) : undefined;
    cassimPose.apply({
      lookAt: cassimLook,
      eyeTarget: beat === 'warning' && this.time < 0.38 ? mahdiHead
        : beat === 'remount-order' ? leadMeet : undefined,
      torsoTurn: towardsNoise ? -0.14 : 0,
      speaking: speakingNow && speaker === 'Cassim',
      leftHand: cassimHoldsLead ? { target: otherHand, grip: 0.88 } : undefined,
      rightHand: swordHand ?? (cassimHoldsLead && (!mahdiHoldsLead || transferring && handoff < 1)
        ? { target: hand, grip: 0.83 * (1 - handoff) } : undefined),
    }, dt);

    this.leadEnds[0] = cassimHoldsLead ? cassimPose.landmark('leftPalm', this.targets[0]) : null;
    if (transferring) {
      this.leadEnds[1] = cassimPose.landmark('rightPalm', this.targets[1])
        .lerp(mahdiPose.landmark('rightPalm', wrist), handoff);
    } else {
      this.leadEnds[1] = mahdiHoldsLead ? mahdiPose.landmark('rightPalm', this.targets[1])
        : cassimHoldsLead ? cassimPose.landmark('rightPalm', this.targets[1]) : null;
    }
  }

  private drawSword(progress: number) {
    if (!this.sword) return;
    const { root } = this.cassim;
    const reach = smoothstep(progress, 0.08, gripAt);
    const lift = smoothstep(progress, gripAt, 0.78);
    const guard = smoothstep(progress, 0.68, 1);
    this.swordGrip.set(-0.31, 0.84, 0.10);
    this.swordGrip.x -= 0.13 * lift;
    this.swordGrip.y += 0.32 * lift - 0.13 * guard;
    this.swordGrip.z += 0.18 * lift + 0.12 * guard;
    root.localToWorld(this.swordGrip);
    this.bladeAngles.set(0.16 - 2.28 * smoothstep(progress, 0.52, 0.96), 0.58 - 2.2 * smoothstep(progress, 0.58, 0.96), -0.10);
    root.getWorldQuaternion(this.wristRotation)
      .multiply(this.drawRotation.setFromEuler(this.bladeAngles))
      .multiply(this.drawRotation.copy(this.sword.quaternion).invert());
    this.swordGrip.sub(this.targets[5].copy(this.sword.position).applyQuaternion(this.wristRotation));
    this.acting[0].landmark('rightHand', this.targets[5]).lerp(this.swordGrip, reach);
    return { target: this.targets[5], followContact: true, grip: reach * 0.86,
      wristRotation: this.wristRotation, wristWeight: reach };
  }

  private reinHand(actor: Actor, hips: THREE.Vector3, target: THREE.Vector3, side: number, height: number, forward: number): void {
    target.set(side, height, forward).applyAxisAngle(up, actor.root.rotation.y).add(hips);
  }

  private stageAttackers(progress: number, dt: number): void {
    const { beat, captain, guard, cassim, mahdi } = this;
    const entering = beat === 'flank';
    const drawing = beat === 'captain-draw';
    const drawn = beat === 'demand' || beat === 'draw-blade' || beat === 'warning' || beat === 'battle-transition';
    const active = entering || drawing || drawn;
    captain.root.visible = active;
    guard.root.visible = active && (!entering || progress >= 0.48);
    if (!active) return;

    // Two crisp beats inside flank: first man rounds the rock, then cut to second man stepping between them and the camels.
    const along = entering ? smoothstep(progress, 0, 0.52) : 1;
    const behind = entering ? smoothstep(progress, 0.48, 0.96) : 1;
    this.direct.place(captain, lerp(1.72, 2.26, along), lerp(-13.1, -11.76, along));
    this.direct.place(guard, lerp(-1.2, 0.61, behind), lerp(-7.55, -8.35, behind));
    this.face(captain, cassim.root.position, dt, 10);
    this.face(guard, mahdi.root.position, dt, 10);

    this.direct.play(captain, entering && along < 0.98 ? 'ApproachSheathed' : drawing ? 'DrawGreatSword' : 'Guard', 0);
    this.direct.play(guard, entering && behind > 0 && behind < 0.98 ? 'Walk' : 'Guard', 1.38);
    if (drawing && captain.animator.action) {
      captain.animator.action.time = captain.animator.action.getClip().duration * progress;
      captain.animator.update(dt, { sampled: true });
    } else {
      captain.animator.update(dt);
    }
    guard.animator.update(dt, { grounded: true });
    setCaptainSwordVisibility(captain.root, drawn ? 'drawn' : drawing && progress >= captainRelease ? 'drawing' : 'sheathed');
    const captainSpeaking = beat === 'demand' && this.time < Math.max(1.2, (scene11Timeline[beat].line?.text.length ?? 0) / 15);
    this.acting[2].apply({ lookAt: this.head(cassim, this.targets[6]), speaking: captainSpeaking }, dt);
    this.acting[3].apply({ lookAt: this.head(mahdi, this.targets[7]) }, dt);
  }

  private head(actor: Actor, target: THREE.Vector3): THREE.Vector3 {
    return target.copy(actor.root.position).setY(actor.root.position.y + 1.47);
  }

  private face(actor: Actor, target: THREE.Vector3, dt: number, rate = 7): void {
    const dx = target.x - actor.root.position.x;
    const dz = target.z - actor.root.position.z;
    this.turn(actor, Math.atan2(dx, dz), dt, rate);
  }

  private turn(actor: Actor, heading: number, dt: number, rate: number): void {
    const desired = heading - actor.root.rotation.y;
    actor.root.rotation.y += Math.atan2(Math.sin(desired), Math.cos(desired)) * (1 - Math.exp(-rate * dt));
  }

  private sound(previous: number): void {
    if (this.beat === 'halt') {
      if (previous < 0.25 && this.time >= 0.25) this.direct.sound('breath', 0.7);
      if (previous < 0.95 && this.time >= 0.95) this.direct.sound('camel', 0.65);
    }
    if (this.beat === 'gravel' && previous <= 0.10 && this.time > 0.10) this.direct.sound('gravel', 0.83);
    if (this.beat === 'flank' && Math.floor(this.time / 0.45) > Math.floor(previous / 0.45)) this.direct.sound('gravel', 0.22);
    if (this.beat === 'return' && this.time > 0.25 && Math.floor(this.time / 0.48) > Math.floor(previous / 0.48)) {
      this.direct.sound('gravel', 0.25);
    }
  }
}
