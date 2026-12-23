import { scene12Timeline } from '../core/exploration/opening';
import * as THREE from 'three';
import { BalaCinematicActing } from './BalaCinematicActing';
import type { BalaCinematicProps, DromedaryTravel } from './BalaCinematicProps';
import type { OpeningSound } from './BalaOpeningScene';
import { balaGate } from './BalaSkyline';
import type { Actor, ActorMotion } from './DesertScene';

type JourneyBeat = 'mount' | 'bala' | 'departure' | 'crest' | 'hand';

interface Direction {
  play(actor: Actor, motion: ActorMotion, speed: number): void;
  sound(cue: OpeningSound, intensity: number): void;
}

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const mahdiSeat = v(0, 0.067, 0.19);
const cassimSeat = v(0, 0.076, -0.30);
const fullGrip = 0.78;
const upright = new THREE.Quaternion();
const up = v(0, 1, 0);

function turn(from: number, to: number, amount: number): number {
  const delta = to - from;
  return from + Math.atan2(Math.sin(delta), Math.cos(delta)) * amount;
}

function pulse(p: number, start: number, peak: number, end: number): number {
  return smoothstep(p, start, peak) - smoothstep(p, peak, end);
}

function newTravel(x: number, y: number, z: number, heading: number): DromedaryTravel {
  return { position: v(x, y, z), heading, distance: 0, speed: 0 };
}

/** Positions the foot without shortening or stretching the shin or thigh. */
class MountLeg {
  private readonly thigh: THREE.Object3D;
  private readonly knee: THREE.Object3D;
  private readonly ankle: THREE.Object3D;
  private readonly toe: THREE.Object3D;
  private readonly savedThigh = new THREE.Quaternion();
  private readonly savedKnee = new THREE.Quaternion();
  private readonly savedAnkle = new THREE.Quaternion();
  private readonly parent = new THREE.Quaternion();
  private readonly turn = new THREE.Quaternion();
  private readonly hip = v();
  private readonly kneePosition = v();
  private readonly anklePosition = v();
  private readonly reach = v();
  private readonly bend = v();
  private readonly joint = v();
  private readonly end = v();
  private readonly from = v();
  private readonly to = v();
  private posed = false;

  constructor(private readonly actor: Actor, private readonly side: 'Left' | 'Right') {
    this.thigh = actor.root.getObjectByName(`mixamorig${side}UpLeg`)!;
    this.knee = actor.root.getObjectByName(`mixamorig${side}Leg`)!;
    this.ankle = actor.root.getObjectByName(`mixamorig${side}Foot`)!;
    this.toe = actor.root.getObjectByName(`mixamorig${side}ToeBase`)!;
  }

  restore(): void {
    if (!this.posed) return;
    this.thigh.quaternion.copy(this.savedThigh);
    this.knee.quaternion.copy(this.savedKnee);
    this.ankle.quaternion.copy(this.savedAnkle);
    this.posed = false;
  }

  anklePoint(target: THREE.Vector3): THREE.Vector3 {
    return this.ankle.getWorldPosition(target);
  }

  apply(target: THREE.Vector3, weight: number, toeHeading: number, flank = 0): void {
    if (weight <= 0) return;
    this.savedThigh.copy(this.thigh.quaternion);
    this.savedKnee.copy(this.knee.quaternion);
    this.savedAnkle.copy(this.ankle.quaternion);
    this.posed = true;

    this.thigh.getWorldPosition(this.hip);
    this.knee.getWorldPosition(this.kneePosition);
    this.ankle.getWorldPosition(this.anklePosition);
    const upper = this.hip.distanceTo(this.kneePosition);
    const lower = this.kneePosition.distanceTo(this.anklePosition);
    this.end.copy(this.anklePosition).lerp(target, weight);
    this.reach.subVectors(this.end, this.hip);
    const raw = this.reach.length();
    if (raw < 0.01) return;
    this.reach.divideScalar(raw);
    const distance = clamp(raw, Math.abs(upper - lower) + 0.06, upper + lower - 0.016);
    const along = (upper * upper + distance * distance - lower * lower) / (2 * distance);
    const height = Math.sqrt(Math.max(0, upper * upper - along * along));
    const yaw = this.actor.root.rotation.y;
    const side = (this.side === 'Left' ? 1 : -1) * flank;
    this.bend.set(Math.sin(yaw) + Math.cos(yaw) * side, 0.22, Math.cos(yaw) - Math.sin(yaw) * side);
    this.bend.addScaledVector(this.reach, -this.bend.dot(this.reach)).normalize();
    this.joint.copy(this.hip).addScaledVector(this.reach, along).addScaledVector(this.bend, height);
    this.end.copy(this.hip).addScaledVector(this.reach, distance);
    this.swing(this.thigh, this.kneePosition, this.joint);
    this.knee.getWorldPosition(this.kneePosition);
    this.ankle.getWorldPosition(this.anklePosition);
    this.swing(this.knee, this.anklePosition, this.end);
    this.ankle.getWorldPosition(this.anklePosition);
    this.toe.getWorldPosition(this.end);
    this.from.subVectors(this.end, this.anklePosition).normalize();
    this.to.set(Math.sin(toeHeading), -0.47, Math.cos(toeHeading)).normalize();
    this.joint.copy(this.from).lerp(this.to, weight * 0.83).normalize().add(this.anklePosition);
    this.swing(this.ankle, this.end, this.joint);
  }

  private swing(bone: THREE.Object3D, current: THREE.Vector3, desired: THREE.Vector3): void {
    bone.getWorldPosition(this.hip);
    this.from.subVectors(current, this.hip).normalize();
    this.to.subVectors(desired, this.hip).normalize();
    this.turn.setFromUnitVectors(this.from, this.to);
    bone.parent!.getWorldQuaternion(this.parent);
    this.turn.multiply(this.parent).premultiply(this.parent.invert());
    bone.quaternion.premultiply(this.turn).normalize();
  }
}

interface Rider {
  actor: Actor;
  hips: THREE.Object3D;
  leftLeg: MountLeg;
  rightLeg: MountLeg;
  start: THREE.Vector3;
  startLeft: THREE.Vector3;
  startRight: THREE.Vector3;
  heading: number;
}

function makeRider(actor: Actor): Rider {
  return {
    actor,
    hips: actor.root.getObjectByName('mixamorigHips')!,
    leftLeg: new MountLeg(actor, 'Left'),
    rightLeg: new MountLeg(actor, 'Right'),
    start: v(),
    startLeft: v(),
    startRight: v(),
    heading: 0,
  };
}

export class BalaWoundJourney {
  readonly mount: THREE.Group;
  readonly mountFoot: THREE.Vector3;
  private readonly saddle: THREE.Object3D;
  private readonly stirrup: THREE.Mesh;
  private readonly saddleBow: THREE.Mesh;
  private readonly stirrupCenter = v();
  private readonly bowCenter = v();
  private readonly acting: readonly [BalaCinematicActing, BalaCinematicActing];
  private readonly riders: readonly [Rider, Rider];
  private readonly travel: readonly [DromedaryTravel, DromedaryTravel];
  private readonly road: THREE.CatmullRomCurve3;
  private readonly roadLength: number;
  private readonly tangent = v();
  private readonly seat = v();
  private readonly cassimHand = v();
  private readonly mahdiHand = v();
  private readonly brace = v();
  private readonly head = v();
  private readonly wrist = v();
  private readonly reins = v();
  private readonly leadOnGround = v();
  private readonly stirrupTarget = v();
  private readonly footTarget = v();
  private readonly hips = v();
  private readonly crewOffset = v();
  private readonly cassimLeft = v();
  private readonly gaze = v();
  private readonly palm = v();
  private readonly rightPalmNormal = v();
  private readonly leftPalmNormal = v();
  private readonly fingerDirection = v();
  private readonly mahdiElbow = v();
  private readonly cassimElbow = v();
  private readonly mountTurn = new THREE.Quaternion();
  private readonly supportPose = new Map<THREE.Object3D, THREE.Quaternion>();
  private mounting = false;
  private campTime = 0;
  private lastHoof = 0;
  private hasReins = false;

  constructor(
    private readonly props: BalaCinematicProps,
    cassim: Actor,
    mahdi: Actor,
    private readonly direct: Direction,
  ) {
    this.mount = props.mounts[0];
    const saddle = this.mount.getObjectByName('RiderSocket');
    const stirrup = this.mount.getObjectByName('Left_brass_stirrup');
    const bow = this.mount.getObjectByName('Front_saddle_bow');
    if (!saddle || !(stirrup instanceof THREE.Mesh) || !(bow instanceof THREE.Mesh)) {
      throw new Error('Dromadaire sans selle ou étrier pour la scène 1.2');
    }
    this.saddle = saddle;
    this.stirrup = stirrup;
    this.saddleBow = bow;
    this.stirrup.geometry.computeBoundingBox();
    this.stirrup.geometry.boundingBox!.getCenter(this.stirrupCenter);
    this.saddleBow.geometry.computeBoundingBox();
    this.saddleBow.geometry.boundingBox!.getCenter(this.bowCenter);
    this.mountFoot = v(0.62, props.groundY(0.62, -7.50), -7.50);
    this.acting = [new BalaCinematicActing(cassim.terrainPivot.children[0]), new BalaCinematicActing(mahdi.terrainPivot.children[0])];
    this.riders = [makeRider(cassim), makeRider(mahdi)];
    this.travel = [
      newTravel(1.35, props.groundY(1.35, -7.55), -7.55, -3.25),
      newTravel(3.45, props.groundY(3.45, -7.3), -7.3, -3.25),
    ];
    this.road = new THREE.CatmullRomCurve3([
      v(1.35, 0, -7.55), v(1.14, 0, -8.67), v(0.52, 0, -9.72),
      v(0.18, 0, -12.15), v(0.55, 0, -15.45), v(0.86, 0, -19.4), v(0.62, 0, -24),
    ]);
    this.roadLength = this.road.getLength();
  }

  /** Preserve the final assisted pose before the ground solver restores the clip. */
  beginBoarding(): void {
    for (const { actor } of this.riders) {
      for (const name of ['Neck', 'Head', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand']) {
        const joint = actor.root.getObjectByName(`mixamorig${name}`)!;
        this.supportPose.set(joint, joint.getWorldQuaternion(new THREE.Quaternion()));
      }
    }
  }

  settleCamp(dt: number): void {
    this.campTime += dt;
    const backing = smoothstep(this.campTime, 2.10, 3.65);
    const spare = this.travel[1];
    const distance = -0.51 * backing;
    spare.speed = dt > 0 ? Math.abs(distance - spare.distance) / dt : 0;
    spare.distance = distance;
    // The spare camel yields under the sandstone while Cassim stays close to the track.
    spare.position.x = 3.45 + 0.20 * backing;
    spare.position.z = -7.30 + 0.47 * backing;
    spare.position.y = this.props.groundY(spare.position.x, spare.position.z);
    this.props.updateJourney(dt, this.travel, null);
  }

  armContact(target: THREE.Vector3): THREE.Vector3 {
    this.acting[0].landmark('rightForearm', target);
    return target.lerp(this.acting[0].landmark('rightHand', this.wrist), 0.79);
  }

  stirrupContact(target: THREE.Vector3): THREE.Vector3 {
    return this.stirrup.localToWorld(target.copy(this.stirrupCenter));
  }

  update(beat: JourneyBeat, time: number, progress: number, dt: number): void {
    const line = scene12Timeline[beat].line;
    this.riders[0].actor.animator.setSpeaking(line?.speaker === 'Cassim' && time < line.text.length / 16);
    const mount = this.travel[0];
    if (beat === 'mount') {
      if (!this.mounting) {
        this.mounting = true;
        this.props.journeyLeadEnd(this.leadOnGround);
        for (const rider of this.riders) {
          rider.hips.getWorldPosition(rider.start);
          rider.leftLeg.anklePoint(rider.startLeft);
          rider.rightLeg.anklePoint(rider.startRight);
          for (const foot of [rider.startLeft, rider.startRight]) {
            foot.y = this.props.groundY(foot.x, foot.z) + 0.091;
          }
          rider.heading = rider.actor.root.rotation.y;
        }
      }
      mount.crouch = smoothstep(progress, 0, 0.16);
    } else {
      mount.crouch = beat === 'bala' ? 1 - smoothstep(time, 0.78, 1.43) : 0;
    }
    const trip = beat === 'departure' ? lerp(0, 0.42, progress ** 1.65)
      : beat === 'crest' ? lerp(0.42, 0.94, progress * (1.33 - progress * 0.33))
        : beat === 'hand' ? lerp(0.94, 1, progress) : 0;
    if (trip > 0) {
      this.road.getPointAt(trip, mount.position);
      mount.position.y = this.props.groundY(mount.position.x, mount.position.z);
      this.road.getTangentAt(trip, this.tangent);
      const heading = Math.atan2(this.tangent.x, this.tangent.z);
      mount.heading = turn(mount.heading, heading, 1 - Math.exp(-7 * dt));
      const distance = trip * this.roadLength;
      mount.speed = dt > 0 ? (distance - mount.distance) / dt : 0;
      mount.distance = distance;
      const footfall = Math.floor(distance / 0.57);
      if (footfall > this.lastHoof) {
        this.lastHoof = footfall;
        this.direct.sound('hoof', beat === 'hand' ? 0.37 : 0.64);
      }
    }
    this.travel[1].speed = 0;
    this.props.poseJourneyMounts(dt, this.travel);
    this.poseHeroes(beat, time, progress, dt);
    this.props.updateJourneyLeads(dt, this.hasReins ? this.reins : null);
  }

  private poseHeroes(beat: JourneyBeat, time: number, progress: number, dt: number): void {
    const [cassimPose, mahdiPose] = this.acting;
    for (const pose of this.acting) pose.restore();
    for (const { leftLeg, rightLeg } of this.riders) {
      leftLeg.restore();
      rightLeg.restore();
    }
    if (beat === 'mount') {
      this.board(progress, dt);
      const support = 1 - smoothstep(time, 0, 0.90);
      // Convert the previous pose into the new torso frame, parents first.
      for (const [joint, rotation] of this.supportPose) {
        joint.parent!.getWorldQuaternion(this.mountTurn).invert().multiply(rotation);
        joint.quaternion.slerp(this.mountTurn, support);
      }
      if (!support) this.supportPose.clear();
      return;
    }

    const assent = beat === 'bala' ? smoothstep(time, 0.12, 0.63) : 1;
    const reinsUp = beat === 'bala' ? smoothstep(time, 0.57, 0.98) : 1;
    const looksUp = beat === 'crest' ? pulse(progress, 0.20, 0.67, 1) : 0;
    const release = beat === 'hand' ? smoothstep(progress, 0.12, 0.49) : 0;
    const reachForHand = beat === 'hand' ? smoothstep(progress, 0.45, 0.81) : 0;
    const recatch = beat === 'hand' ? smoothstep(progress, 0.59, 0.82) : 0;
    const fatigue = beat === 'crest' ? smoothstep(progress, 0.62, 1) : beat === 'hand' ? 1 : 0;
    this.seatRider(this.riders[1], mahdiSeat, 0.07 - fatigue * 0.19 - looksUp * 0.06, dt);
    this.seatRider(this.riders[0], cassimSeat, 0.055 + 0.136 * assent + 0.022 * reachForHand, dt);
    this.saddle.getWorldQuaternion(this.mountTurn);

    // Let Mahdi lower and open the hand in front of his body. Keep the elbow
    // below the shoulder as the hand moves along the sleeve and slips off.
    const shoulderDepth = this.saddle.worldToLocal(mahdiPose.landmark('rightShoulder', this.palm)).z;
    const gripDepth = Math.max(0.184, shoulderDepth + 0.048);
    // Approach the sleeve from outside and clear the thumb on release.
    this.saddle.localToWorld(this.mahdiHand.set(lerp(-0.318, -0.298, release) - 0.045 * Math.sin(Math.PI * release),
      0.329 - 0.064 * release + 0.024 * recatch, gripDepth + 0.068 * release));
    this.mahdiHand.lerp(this.saddle.localToWorld(this.palm.set(-0.24, 0.22, 0.32)), 1 - assent);
    this.mahdiHand.add(this.palm.set(-0.075 * Math.sin(Math.PI * assent), 0, 0).applyQuaternion(this.mountTurn));
    this.saddle.localToWorld(this.brace.set(0.23, 0.22, 0.31));
    this.mahdiElbow.set(-0.28, -1, -0.33).applyQuaternion(this.mountTurn);
    this.rightPalmNormal.set(-0.74, -0.66, 0).applyQuaternion(this.mountTurn);
    const gaze = this.saddle.localToWorld(this.head.set(0, lerp(0.07, 0.88, looksUp), 2.1));
    mahdiPose.apply({
      lookAt: gaze,
      torsoLean: 0.09 - looksUp * 0.12 - 0.08 * fatigue,
      rightHand: {
        target: this.mahdiHand, grip: lerp(fullGrip * assent, 0.12, release), followContact: true,
        surfaceNormal: this.rightPalmNormal, followForearm: true, elbowToward: this.mahdiElbow,
      },
      leftHand: { target: this.brace, grip: 0.36, followContact: true },
    }, dt);

    // Cassim leaves his forearm in reach until he sees the grip fail. His
    // right palm then comes down onto Mahdi's wrist while his left holds the reins.
    this.saddle.localToWorld(this.cassimHand.set(-0.270, lerp(0.34, 0.422, assent), lerp(0.30, 0.292, assent)));
    mahdiPose.landmark('rightHand', this.mahdiHand);
    this.palm.set(-0.07, 0.015, -0.078).applyQuaternion(this.mountTurn);
    this.cassimHand.lerp(this.mahdiHand.add(this.palm), reachForHand);
    // Clear the thumb before settling the fingers around the sleeve.
    this.cassimHand.add(this.palm.set(-0.066, 0.105, 0).applyQuaternion(this.mountTurn)
      .multiplyScalar(Math.sin(Math.PI * reachForHand)));
    this.saddle.localToWorld(this.cassimLeft.set(0.32, lerp(0.20, 0.38, reinsUp), lerp(0.22, 0.36, reinsUp)));
    if (beat === 'hand') mahdiPose.landmark('rightHand', this.gaze);
    else if (beat === 'bala') mahdiPose.landmark('head', this.gaze);
    else this.gaze.copy(balaGate).add(this.palm.set(0, 2.8, 0));
    this.rightPalmNormal.set(lerp(-0.85, 0, reachForHand), lerp(-0.95, 1, reachForHand), 0).applyQuaternion(this.mountTurn);
    this.leftPalmNormal.set(0.7, 0.7, 0).applyQuaternion(this.mountTurn);
    this.cassimElbow.set(-0.70, -0.64, -0.12).applyQuaternion(this.mountTurn);
    this.fingerDirection.set(0, -0.22, 1).applyQuaternion(this.mountTurn);
    cassimPose.apply({
      lookAt: this.gaze,
      rightHand: {
        target: this.cassimHand, grip: 0.07 + 0.23 * recatch, followContact: true,
        surfaceNormal: this.rightPalmNormal, followForearm: true, elbowToward: this.cassimElbow,
      },
      leftHand: {
        target: this.cassimLeft, grip: fullGrip, followContact: true,
        surfaceNormal: this.leftPalmNormal, fingersToward: this.fingerDirection,
      },
      torsoLean: 0.024 + 0.06 * recatch,
    }, dt);

    this.hasReins = true;
    cassimPose.landmark('leftPalm', this.reins);
  }

  private board(p: number, dt: number): void {
    const [cassimRider, mahdiRider] = this.riders;
    const [cassimPose, mahdiPose] = this.acting;
    const mahdi = clamp((p - 0.13) / 0.35, 0, 1);
    const cassim = clamp((p - 0.55) / 0.45, 0, 1);
    const tip = pulse(p, 0.40, 0.49, 0.59);
    const shift = smoothstep(p, 0.49, 0.65);
    const assist = smoothstep(p, 0.24, 0.40);
    this.mountRider(mahdiRider, mahdiSeat, mahdi, 0, tip, 0, dt);
    this.mountRider(cassimRider, cassimSeat, cassim, shift, 0, pulse(p, 0.16, 0.24, 0.41), dt, assist);

    // Both hands support the pelvis during the push, then travel up to steady the forward fall.
    const brace = smoothstep(p, 0.39, 0.51);
    mahdiPose.landmark('waist', this.hips);
    this.saddle.localToWorld(this.head.set(0.34, 0.30, 0.35));
    this.cassimHand.copy(this.hips).add(this.crewOffset.set(-0.095, 0.055 + 0.09 * brace, 0.11));
    this.cassimLeft.copy(this.hips).add(this.crewOffset.set(-0.11, 0.025 + 0.11 * brace, -0.15));
    const transfer = smoothstep(p, 0.51, 0.68);
    this.cassimHand.lerp(this.saddle.localToWorld(this.palm.set(0.20, 0.09, -0.24)), transfer);
    this.cassimLeft.lerp(this.saddle.localToWorld(this.palm.set(0.16, 0.07, 0.17)), transfer);
    const settle = smoothstep(p, 0.85, 1);
    this.cassimHand.lerp(this.saddle.localToWorld(this.palm.set(-0.32, 0.34, 0.30)), settle);
    this.cassimLeft.lerp(this.saddle.localToWorld(this.palm.set(0.32, 0.20, 0.22)), settle);
    cassimPose.apply({
      lookAt: p < 0.55 ? mahdiPose.landmark('head', this.gaze) : this.head,
      rightHand: { target: this.cassimHand, followContact: true, grip: 0.42 - 0.24 * settle },
      leftHand: { target: this.cassimLeft, followContact: true, grip: 0.40 },
      torsoLean: 0.12 - 0.09 * settle,
    }, dt);

    this.saddleBow.localToWorld(this.brace.copy(this.bowCenter));
    this.saddle.getWorldQuaternion(this.mountTurn);
    this.brace.add(this.palm.set(0.13, 0.10, 0.01).applyQuaternion(this.mountTurn));
    this.mahdiHand.copy(this.brace).add(this.palm.set(-0.22, -0.016, 0.028).applyQuaternion(this.mountTurn));
    this.palm.set(0.23, 0.22, 0.31);
    this.brace.lerp(this.saddle.localToWorld(this.palm), settle);
    this.palm.set(-0.24, 0.22, 0.32);
    this.mahdiHand.lerp(this.saddle.localToWorld(this.palm), settle);
    this.leftPalmNormal.set(0, 1, 0).applyQuaternion(this.mountTurn);
    this.fingerDirection.set(0, 0.02, 1).applyQuaternion(this.mountTurn);
    mahdiPose.apply({
      lookAt: this.saddle.localToWorld(this.gaze.set(0, 0.18, 1.3)),
      leftHand: { target: this.brace, grip: 0.51, surfaceNormal: this.leftPalmNormal, fingersToward: this.fingerDirection },
      rightHand: { target: this.mahdiHand, grip: 0.48, surfaceNormal: this.leftPalmNormal, fingersToward: this.fingerDirection },
      torsoLean: 0.12 + 0.09 * tip,
    }, dt);
    this.hasReins = p > 0.68;
    this.saddle.localToWorld(this.reins.set(0.20, 0.07, 0.17));
    this.reins.lerp(this.leadOnGround, 1 - smoothstep(p, 0.68, 0.91));
  }

  private mountRider(rider: Rider, seat: THREE.Vector3, p: number, shift: number, tip: number, load: number, dt: number, assist = 0): void {
    const front = seat === mahdiSeat;
    // Transfer weight over the stirrup during extension, before the free leg crosses.
    const lift = front ? smoothstep(p, 0.28, 0.71) : smoothstep(p, 0.26, 0.61);
    const swing = front ? smoothstep(p, 0.35, 0.91) : smoothstep(p, 0.51, 0.90);
    const stirrup = smoothstep(p, 0.10, 0.29);
    const standing = this.travel[0].heading - 2.04;
    const onSeat = smoothstep(p, 0.45, 0.99);
    const rise = front ? 0.17 * pulse(p, 0.30, 0.69, 0.98) : 0.29 * pulse(p, 0.26, 0.61, 0.98);
    this.saddle.localToWorld(this.seat.set(lerp(0.57, seat.x, swing), seat.y + rise, seat.z - 0.10 * (1 - swing)));
    this.hips.copy(rider.start);
    // Cassim steps under the load as Mahdi rises, then turns to board.
    if (assist > 0) {
      this.hips.x += 0.45 * assist;
      this.hips.z += 0.13 * assist;
      this.hips.y = lerp(this.hips.y, rider.startLeft.y + 0.655, assist);
    }
    if (shift > 0) {
      this.hips.lerp(this.saddle.localToWorld(this.crewOffset.set(0.68, -0.77, seat.z + 0.17)), shift);
    }
    const crouching = rider === this.riders[0] && shift === 0;
    this.hips.y -= 0.085 * pulse(p, 0.08, 0.27, 0.55) + 0.13 * load;
    this.hips.lerp(this.seat, lift);
    const prepare = smoothstep(p + shift * 0.21, 0, 0.23);
    const stepping = !crouching && shift > 0.08 && shift < 0.95;
    this.poseRider(rider, this.hips, turn(turn(rider.heading, standing, prepare), this.travel[0].heading, onSeat),
      0.03 + 0.14 * pulse(p, 0.16, 0.43, 0.92) + 0.34 * tip + 0.10 * load,
      stepping ? 'Walk' : crouching ? 'Support' : 'Idle', dt, stepping ? 0.82 : 0, p);
    const settling = smoothstep(p, 0.68, 0.99);
    if (stirrup > 0) {
      this.stirrupContact(this.stirrupTarget);
      this.stirrupTarget.y += 0.025;
      this.stirrupTarget.add(this.crewOffset.set(0, 0, -0.075).applyAxisAngle(up, this.travel[0].heading));
      this.stirrupTarget.lerp(this.seatFoot(front, 1), settling);
      rider.leftLeg.apply(this.stirrupTarget, stirrup, this.travel[0].heading, settling * 0.70);
    }

    // Let the free boot push from the ground, pass behind the cantle, and come down on the far side.
    const footSwing = smoothstep(p, 0.36, 0.63);
    const free = smoothstep(p, 0.16, 0.36);
    if (free > 0) {
      const clearance = pulse(p, 0.38, 0.69, 0.99);
      this.saddle.localToWorld(this.stirrupTarget.set(lerp(0.81, -0.41, smoothstep(p, 0.53, 0.89)),
        lerp(-1.39, -0.37, footSwing) + 0.54 * clearance, seat.z - 0.45 * clearance - 0.04));
      this.stirrupTarget.y = Math.max(this.stirrupTarget.y, this.props.groundY(this.stirrupTarget.x, this.stirrupTarget.z) + 0.08);
      this.stirrupTarget.lerp(this.seatFoot(front, -1), settling);
      rider.rightLeg.apply(this.stirrupTarget, free, turn(standing, this.travel[0].heading, footSwing), settling * 0.70);
    }
    if (!front && p === 0) {
      const planted = 1 - smoothstep(shift, 0, 0.30);
      rider.leftLeg.apply(rider.startLeft, planted, rider.heading);
      this.stirrupTarget.copy(rider.startRight);
      this.stirrupTarget.x = lerp(rider.startRight.x, rider.start.x + 0.51, assist);
      this.stirrupTarget.z = lerp(rider.startRight.z, rider.start.z + 0.28, assist);
      this.stirrupTarget.y += 0.13 * Math.sin(Math.PI * assist);
      rider.rightLeg.apply(this.stirrupTarget, planted, rider.heading);
    }
  }

  private seatRider(rider: Rider, seat: THREE.Vector3, pitch: number, dt: number): void {
    this.saddle.localToWorld(this.hips.copy(seat));
    this.poseRider(rider, this.hips, this.travel[0].heading, pitch, 'Ride', dt);
    const heading = this.travel[0].heading;
    rider.leftLeg.apply(this.seatFoot(seat === mahdiSeat, 1), 1, heading, 0.70);
    rider.rightLeg.apply(this.seatFoot(seat === mahdiSeat, -1), 1, heading, 0.70);
  }

  private seatFoot(front: boolean, sign: -1 | 1): THREE.Vector3 {
    const x = front ? 0.51 : 0.47;
    const y = front ? -0.438 : -0.465;
    const z = front ? 0.12 : -0.43;
    return this.saddle.localToWorld(this.footTarget.set(sign * x, y, z));
  }

  private poseRider(rider: Rider, hips: THREE.Vector3, heading: number, pitch: number, motion: ActorMotion, dt: number, speed = 0, boardPhase?: number): void {
    const { actor } = rider;
    actor.root.rotation.set(pitch, heading, 0, 'YXZ');
    actor.terrainPivot.quaternion.slerp(upright, 1 - Math.exp(-13 * dt));
    const front = rider === this.riders[1];
    if (boardPhase !== undefined && (front || boardPhase > 0)) {
      actor.animator.sample([[front ? 'MountCamelFront' : 'MountCamelRear', boardPhase]], dt);
    } else {
      if (motion === 'Ride') {
        actor.animator.play('cinematic', front ? 'RideWoundedLoop' : this.travel[0].speed > 1 ? 'RideTrot' : 'RideIdle');
      } else {
        this.direct.play(actor, motion, speed);
      }
      actor.animator.update(dt);
    }
    rider.hips.getWorldPosition(this.crewOffset);
    actor.root.position.add(this.crewOffset.subVectors(hips, this.crewOffset));
  }
}
