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
const gripAt = 0.46;
const reinTaken = 0.38;
const captainRelease = 10 / 48;
const leaveTreeAt = 0.21;

const roadBehind = point(0.25, 1.8, 1);
const noiseSource = point(3.65, 1.28, -12.56);
const lookoutBeats = new Set<Scene11Beat>(['arrival', 'return', 'relief', 'banter']);
const leadOfferBeats = new Set<Scene11Beat>(['offer-rein', 'debt', 'dry-reply']);
const leadHeldBeats = new Set<Scene11Beat>(['ridge', 'new-city', 'gravel', 'fresh-start', 'offscreen',
  'flank', 'captain-draw', 'demand', 'protect']);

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
  private readonly stowedSword?: THREE.Object3D;
  private readonly swordGrip = new THREE.Vector3();
  private readonly drawRotation = new THREE.Quaternion();
  private readonly wristRotation = new THREE.Quaternion();
  private readonly bladeAngles = new THREE.Euler();
  private beat: Scene11Beat = 'arrival';
  private time = 0;
  private finished = false;
  private cue = 0;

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
    if (this.sword) {
      this.stowedSword = this.sword.clone();
      this.stowedSword.name = 'OpeningStowedSword';
      this.stowedSword.position.set(-0.31, 0.84, 0.10);
      this.stowedSword.scale.copy(this.sword.getWorldScale(point(0, 0, 0)));
      this.stowedSword.rotation.set(0.16, 0.58, -0.10);
      cassim.root.add(this.stowedSword);
    }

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
    this.cue = 0;
  }

  public get coinPurse(): THREE.Object3D {
    return this.purse;
  }

  public leave(): void {
    for (const pose of this.acting) pose.restore();
    this.stowedSword?.removeFromParent();
    setCaptainSwordVisibility(this.captain.root, 'drawn');
    this.props.update(0, 1, 0);
  }

  public update(dt: number): string {
    const { beat, cassim, mahdi } = this;
    const duration = scene11Timeline[beat].duration;
    const speaker = scene11Timeline[beat].line?.speaker;
    const speaking = this.time < (scene11Timeline[beat].line?.text.length ?? 0) / 16;
    cassim.animator.setSpeaking(speaking && speaker === 'Cassim');
    mahdi.animator.setSpeaking(speaking && speaker === 'Mahdi');
    this.captain.animator.setSpeaking(speaking && speaker === 'Homme d’Al Ras');
    cassim.animator.setExpression('serious');
    const smiles = ['relief', 'banter', 'new-city', 'gravel', 'fresh-start'].includes(beat)
      || beat === 'ridge' && this.time > 0.45;
    mahdi.animator.setExpression(smiles ? 'smile' : 'serious');
    this.captain.animator.setExpression('serious');
    const previous = this.time;
    this.time += dt;
    const elapsed = this.time;
    const progress = duration ? THREE.MathUtils.clamp(elapsed / duration, 0, 1) : 0;
    const alert = beat === 'gravel' ? smoothstep(progress, 0.06, 0.8)
      : beat === 'fresh-start' || beat === 'offscreen' || beat === 'flank' ? 1 : 0;
    const arrival = beat === 'arrival' ? progress : 1;
    for (const pose of this.acting) pose.restore();
    // Refresh the mounts before posing their riders and the rein endpoints.
    this.props.update(dt, arrival, alert, this.leadEnds);

    const riding = beat === 'arrival' && elapsed < 4.49;
    if (riding) {
      for (const [index, rider] of [cassim, mahdi].entries()) {
        const saddle = this.props.mounts[index]?.getObjectByName('RiderSocket');
        if (!saddle || !rider.clips.has('Ride')) {
          rider.root.visible = false;
          continue;
        }
        saddle.add(rider.root);
        rider.root.position.set(0, 0, 0);
        rider.root.rotation.set(0, 0, 0);
        rider.terrainPivot.quaternion.identity();
        rider.root.visible = true;
        rider.animator.play('cinematic', arrival < 0.68 ? 'RideTrot' : 'RideIdle');
        rider.animator.update(dt);
      }
    } else {
      this.restoreGroundParent(cassim);
      this.restoreGroundParent(mahdi);
      this.stageBrothers(progress, dt);
    }
    this.stageAttackers(progress, dt);
    if (!riding) this.stageActing(progress, dt);
    const drawn = beat === 'warning' || beat === 'battle-reframe' || beat === 'protect' && progress >= gripAt;
    if (this.sword) this.sword.visible = drawn;
    if (this.stowedSword) this.stowedSword.visible = !drawn;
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
    const arriving = beat === 'arrival';
    const returning = beat === 'return';
    const approach = returning ? smoothstep(progress, leaveTreeAt, 1) : arriving ? 0 : 1;
    const beforeTalk = arriving || returning;
    const protect = beat === 'protect' ? progress : beat === 'warning' || beat === 'battle-reframe' ? 1 : 0;
    const close = smoothstep(protect, 0.28, 0.80);
    const regroup = beat === 'battle-reframe' ? smoothstep(progress, 0, 0.86) : 0;
    const shelter = close * (1 - regroup);
    const giveGround = smoothstep(protect, 0, 0.28) - smoothstep(protect, 0.28, 0.7);
    const flank = beat === 'flank' ? progress : beat === 'captain-draw' || beat === 'demand' || protect > 0 ? 1 : 0;
    const mahdiX = lerp(-4.23, -0.73, approach) + giveGround * 0.18 - close * 0.28 - shelter * 0.16;
    const mahdiZ = lerp(-9.57, -9.63, approach) + flank * 0.09 + giveGround * 0.29 + close * 0.25 - shelter * 1.10;
    const pace = dt > 0 ? Math.hypot(mahdiX - mahdi.root.position.x, mahdiZ - mahdi.root.position.z) / dt : 0;
    const reach = smoothstep(protect, 0, 0.27) * (1 - smoothstep(protect, 0.40, 0.95));
    const braceStep = beat === 'battle-reframe' ? smoothstep(progress, 0.1, 0.64) : 0;
    const cassimX = lerp(0.04, 0.36, close) - reach * 0.22 - braceStep * 0.15 - shelter * 0.59;
    const cassimZ = lerp(-10.23, -10.53, close) + reach * 0.58 + shelter * 0.37;
    const cassimPace = dt > 0 ? Math.hypot(cassimX - cassim.root.position.x, cassimZ - cassim.root.position.z) / dt : 0;
    this.direct.place(cassim, cassimX, cassimZ);
    this.direct.place(mahdi, mahdiX, mahdiZ);
    cassim.root.visible = true;
    // Keep Mahdi fully behind the tree in both landscape and portrait.
    mahdi.root.visible = !arriving && (!returning || approach > 0);

    const offeringRein = beat === 'principle' || leadOfferBeats.has(beat) || beat === 'ridge';
    const hearsThreat = beat === 'gravel' || beat === 'fresh-start' || beat === 'offscreen';
    const mahdiLook = beforeTalk && approach < 0.85 ? this.targets[8].set(0.08, 0, -9.53)
      : beat === 'ridge' && progress <= reinTaken ? cassim.root.position
        : beat === 'ridge' || beat === 'new-city' || beat === 'gravel' ? balaGate
        : flank > 0 ? this.targets[8].set(flank > 0.72 ? 0.1 : 3.65, 0, flank > 0.72 ? -7.7 : -12.56)
          : cassim.root.position;
    if (protect > 0) {
      // Reach across with the left arm while keeping the sword side clear.
      this.turn(cassim, lerp(0.12, 2.15, smoothstep(protect, 0.32, 0.78)), dt, 6);
    } else {
      // Keep Cassim open to the mounts until he drops his rope. His gaze can
      // follow the road, Mahdi or the attackers independently of his stance.
      const heading = flank > 0 ? 1.04 : hearsThreat ? 0.55 : offeringRein ? -0.56 : 0.24;
      this.turn(cassim, heading, dt, 4.5);
    }
    this.face(mahdi, mahdiLook, dt, 5);

    const cassimMotion = protect > 0.43 ? 'Cover' : protect > 0 && cassimPace > 0.25 ? 'Walk' : 'Idle';
    const stepping = (beat === 'protect' && protect < 0.72) || (beat === 'battle-reframe' && pace > 0.1);
    const mahdiMotion = protect >= 0.72 ? 'Cover'
      : returning && pace > 0.1 && approach > 0 ? 'Walk'
        : beat === 'relief' || beat === 'new-city' ? 'Talk' : 'Idle';
    if (cassimMotion === 'Cover') cassim.animator.play('cinematic', 'ProtectMahdi', { once: true });
    else if (beat === 'principle') cassim.animator.play('cinematic', 'TalkCalm');
    else if (cassimMotion === 'Idle') cassim.animator.play('cinematic', 'Listening');
    else this.direct.play(cassim, cassimMotion, Math.min(2.42, cassimPace));
    if (stepping) {
      // The combat retreat is a leap. Reverse the grounded stride while
      // Cassim pulls Mahdi back, then resume forward travel to the battle mark.
      const backward = beat === 'protect' && protect > 0.28;
      const rate = mahdi.animator.gaitRate('Walk', pace);
      mahdi.animator.play('cinematic', 'Walk', { rate: backward ? -rate : rate });
    } else if (mahdiMotion === 'Cover') mahdi.animator.play('cinematic', 'ProtectedStepBack', { once: true });
    else if (beat === 'banter' || beat === 'new-city') mahdi.animator.play('cinematic', 'TalkUpbeat');
    else if (beat === 'dry-reply') mahdi.animator.play('cinematic', 'TalkShrug', { once: true });
    else if (mahdiMotion === 'Idle') mahdi.animator.play('cinematic', 'Listening');
    else this.direct.play(mahdi, mahdiMotion, Math.min(2.42, pace));
    cassim.animator.update(dt, { grounded: true });
    mahdi.animator.update(dt, { grounded: true });
  }

  private stageActing(progress: number, dt: number): void {
    const { beat, guard, captain } = this;
    const [cassimPose, mahdiPose] = this.acting;
    const [cassimHead, mahdiHead, cassimWaist, mahdiWaist, leadMeet, hand, otherHand, purse, wrist] = this.targets;
    cassimPose.landmark('head', cassimHead);
    mahdiPose.landmark('head', mahdiHead);
    cassimPose.landmark('waist', cassimWaist);
    mahdiPose.landmark('waist', mahdiWaist);
    this.purse.getWorldPosition(purse);

    const behind = lookoutBeats.has(beat);
    const offer = leadOfferBeats.has(beat);
    const transferring = beat === 'ridge';
    const handoff = transferring ? smoothstep(progress, 0.28, reinTaken) : 0;
    const mahdiHoldsLead = leadHeldBeats.has(beat) && (beat !== 'protect' || progress < 0.47);
    const cassimHoldsLead = beat !== 'protect' && beat !== 'warning' && beat !== 'battle-reframe';
    const afterReveal = beat === 'flank' || beat === 'captain-draw' || beat === 'demand'
      || beat === 'protect' || beat === 'warning' || beat === 'battle-reframe';
    const protectContact = beat === 'protect' && progress > 0.08 && progress < 0.62;
    const belt = beat === 'return' && progress > leaveTreeAt && progress < 0.44;
    const speaker = scene11Timeline[beat].line?.speaker;
    const towardsNoise = beat === 'gravel' || beat === 'fresh-start' || beat === 'offscreen';

    const checksRein = beat === 'flank' && progress > 0.56 && progress < 0.7;
    const checksFlank = beat === 'battle-reframe' && progress > 0.18 && progress < 0.44;
    const cassimLook = beat === 'purse' ? purse : behind ? roadBehind
      : checksFlank ? this.head(guard, this.targets[9])
      : towardsNoise ? noiseSource : afterReveal ? this.head(captain, this.targets[9]) : mahdiHead;
    leadMeet.copy(cassimWaist).lerp(mahdiWaist, 0.49);
    leadMeet.y += 0.20;
    leadMeet.z += 0.055;
    const mahdiLook = transferring && progress < reinTaken ? leadMeet
      : transferring || beat === 'new-city' || beat === 'gravel' ? balaGate
        : beat === 'offscreen' && this.time > 0.22 ? noiseSource
          : checksRein ? mahdiPose.landmark('rightPalm', this.targets[10])
            : beat === 'flank' && progress < 0.73 ? noiseSource
              : afterReveal ? this.head(guard, this.targets[10]) : cassimHead;

    this.reinHand(this.mahdi, mahdiWaist, hand, -0.25, 0.08, 0.26);
    if (belt) this.reinHand(this.mahdi, mahdiWaist, hand, -0.12, 0.035, 0.1);
    if (transferring) {
      const reachRein = smoothstep(progress, 0, 0.25) * (1 - smoothstep(progress, 0.41, 0.85));
      // Mahdi takes the lead just below Cassim's fist, leaving room for both wrists.
      hand.lerp(wrist.set(-0.073, -0.074, 0.076).add(leadMeet), reachRein);
    }
    otherHand.copy(mahdiWaist).add(wrist.set(-0.2, -0.02, -0.11));
    if (protectContact) otherHand.copy(mahdiWaist).lerp(cassimWaist, 0.5).add(wrist.set(0, 0.18, 0));
    mahdiPose.apply({
      lookAt: mahdiLook,
      torsoTurn: speaker === 'Mahdi' ? 0.12 : 0,
      torsoLean: beat === 'offscreen' ? 0.1 : 0,
      rightHand: belt || mahdiHoldsLead ? { target: hand, grip: belt ? 0.55 : 0.86 } : undefined,
      leftHand: protectContact ? { target: otherHand } : undefined,
    }, dt);

    this.reinHand(this.cassim, cassimWaist, hand, -0.13, 0.10, 0.37);
    this.reinHand(this.cassim, cassimWaist, otherHand, 0.14, 0.12, 0.34);
    if (offer || transferring) {
      hand.lerp(leadMeet, beat === 'offer-rein' ? smoothstep(progress, 0, 1) : 1);
    }
    if (protectContact) {
      mahdiPose.landmark('leftForearm', wrist);
      wrist.lerp(mahdiPose.landmark('leftHand', otherHand), 0.5).lerp(cassimWaist, 0.06);
    }
    const draw = beat === 'protect' ? progress : beat === 'warning' || beat === 'battle-reframe' ? 1 : 0;
    const swordHand = draw > 0 ? this.drawSword(draw) : undefined;
    cassimPose.apply({
      lookAt: cassimLook,
      torsoTurn: towardsNoise ? -0.14 : 0,
      leftHand: protectContact ? { target: wrist, grip: 0.93, followContact: progress >= 0.24 }
        : cassimHoldsLead ? { target: otherHand, grip: 0.88 } : undefined,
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
    if (!this.sword || !this.stowedSword) return;
    const { root } = this.cassim;
    const reach = smoothstep(progress, 0.12, gripAt);
    const lift = smoothstep(progress, gripAt, 0.8);
    const guard = smoothstep(progress, 0.68, 1);
    // Keep the tip down until the hilt clears the belt, then sweep outside
    // the right leg. Solve the wrist backwards from the hand's weapon socket.
    this.swordGrip.copy(this.stowedSword.position);
    this.swordGrip.x -= 0.13 * lift;
    this.swordGrip.y += 0.32 * lift - 0.13 * guard;
    this.swordGrip.z += 0.18 * lift + 0.12 * guard;
    root.localToWorld(this.swordGrip);
    this.bladeAngles.set(0.16 - 2.28 * smoothstep(progress, 0.55, 0.96), 0.58 - 2.2 * smoothstep(progress, 0.60, 0.96), -0.10);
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
    const drawn = beat === 'demand' || beat === 'protect' || beat === 'warning' || beat === 'battle-reframe';
    const active = entering || drawing || drawn;
    captain.root.visible = active;
    guard.root.visible = active && (!entering || progress > 0.34);
    if (!active) return;

    const along = entering ? smoothstep(progress, 0, 0.9) : 1;
    const behind = entering ? smoothstep(progress, 0.34, 1) : 1;
    const flankAdvance = beat === 'battle-reframe' ? smoothstep(progress, 0.1, 0.93) : 0;
    const roundCorner = Math.min(1, along * 2);
    const crossPath = Math.max(0, along * 2 - 1);
    this.direct.place(captain, lerp(lerp(2.03, 1.66, roundCorner), 2.26, crossPath), lerp(-13.45, -11.76, along));
    this.direct.place(guard, lerp(-3.06, 0.61, behind) + flankAdvance * 0.05,
      lerp(-7.12, -8.67, behind) + flankAdvance * 0.86);
    this.face(captain, cassim.root.position, dt, 9);
    this.face(guard, mahdi.root.position, dt, 8);

    this.direct.play(captain, entering ? 'ApproachSheathed' : drawing ? 'DrawGreatSword' : 'Guard', 0);
    this.direct.play(guard, entering && behind < 0.99 || beat === 'battle-reframe' && flankAdvance < 0.99
      ? 'Walk' : 'Guard', entering ? 1.38 : 0.70);
    if (drawing && captain.animator.action) {
      captain.animator.action.time = captain.animator.action.getClip().duration * progress;
      captain.animator.update(dt, { sampled: true });
    } else {
      captain.animator.update(dt);
    }
    guard.animator.update(dt, { grounded: true });
    setCaptainSwordVisibility(captain.root, drawn ? 'drawn' : drawing && progress >= captainRelease ? 'drawing' : 'sheathed');
    this.acting[2].apply({ lookAt: drawing && progress < 0.29
      ? this.purse.getWorldPosition(this.targets[6]) : this.head(cassim, this.targets[6]) }, dt);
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
    if (this.beat === 'arrival') {
      const stepTimes = [0.02, 0.185, 0.35, 0.61, 0.78, 1.04, 1.31, 1.54, 1.85,
        2.15, 2.5, 2.79, 3.18, 3.53, 3.94, 4.36];
      if (this.cue < stepTimes.length && this.time >= stepTimes[this.cue]) {
        this.direct.sound('hoof', lerp(0.97, 0.42, this.cue / stepTimes.length));
        this.cue++;
      }
      if (previous < 3.8 && this.time >= 3.8) this.direct.sound('breath', 0.7);
      if (previous < 4.67 && this.time >= 4.67) this.direct.sound('camel', 0.7);
    }
    if (this.beat === 'gravel' && previous <= 0.12 && this.time > 0.12) this.direct.sound('gravel', 0.83);
    if (this.beat === 'flank' && Math.floor(this.time / 0.48) > Math.floor(previous / 0.48)) this.direct.sound('gravel', 0.19);
    if (this.beat === 'return' && this.time > 0.93 && Math.floor(this.time / 0.52) > Math.floor(previous / 0.52)) {
      this.direct.sound('gravel', 0.28);
    }
  }
}
