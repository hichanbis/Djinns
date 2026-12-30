import { camelStride, camelContacts } from './animation/CamelGait';
import { crossedFootfall } from '../core/exploration/locomotion';
import { scene12Timeline } from '../core/exploration/opening';
import * as THREE from 'three';
import { BalaCinematicActing } from './BalaCinematicActing';
import type { BalaCinematicProps, DromedaryTravel } from './BalaCinematicProps';
import type { OpeningSound } from './BalaOpeningScene';
import { balaGate } from './BalaSkyline';
import type { Actor, ActorMotion } from './DesertScene';

type JourneyBeat = 'mount' | 'bala' | 'departure' | 'title-card';

interface Direction {
  play(actor: Actor, motion: ActorMotion, speed: number): void;
  sound(cue: OpeningSound, intensity: number): void;
}

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const mahdiSeat = v(0, 0.067, 0.19);
const cassimSeat = v(0, 0.076, -0.30);
// Ankle marks in saddle space. The riders share a saddle but only
// the front rider has stirrups. The rear boots hang free of the packs.
const frontAnkle = v(0.348, -0.47, 0.354);
const rearAnkle = v(0.39, -0.49, -0.11);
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
  private readonly coat: { panel: THREE.Object3D; back: boolean; saved: THREE.Quaternion }[] = [];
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
    for (const part of ['Front', 'Back']) {
      const panel = actor.root.getObjectByName('Coat' + part + side[0]);
      if (panel) this.coat.push({ panel, back: part === 'Back', saved: new THREE.Quaternion() });
    }
    this.thigh = actor.root.getObjectByName(`mixamorig${side}UpLeg`)!;
    this.knee = actor.root.getObjectByName(`mixamorig${side}Leg`)!;
    this.ankle = actor.root.getObjectByName(`mixamorig${side}Foot`)!;
    this.toe = actor.root.getObjectByName(`mixamorig${side}ToeBase`)!;
  }

  restore(): void {
    if (!this.posed) return;
    for (const { panel, saved } of this.coat) panel.quaternion.copy(saved);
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
    for (const { panel, saved } of this.coat) saved.copy(panel.quaternion);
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
    const incline = flank ? -0.83 : -0.47;
    this.to.set(Math.sin(toeHeading), incline, Math.cos(toeHeading)).normalize();
    this.joint.copy(this.from).lerp(this.to, weight * 0.83).normalize().add(this.anklePosition);
    this.swing(this.ankle, this.end, this.joint);
    if (flank) this.drapeCoat(yaw);
  }

  // The baked coat follows the original wide riding stance. Let the front
  // panels cover the new knees and the back panels fall beside the bedroll.
  private drapeCoat(yaw: number): void {
    const sign = this.side === 'Left' ? 1 : -1;
    this.knee.getWorldPosition(this.kneePosition);
    for (const { panel, back } of this.coat) {
      panel.localToWorld(this.end.set(0, 0.42, 0));
      this.joint.set(sign * 0.065, back ? -0.085 : 0, back ? -0.31 : 0.045)
        .applyAxisAngle(up, yaw).add(this.kneePosition);
      this.swing(panel, this.end, this.joint);
    }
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

function stirrupRig(mount: THREE.Group, side: 'Left' | 'Right') {
  const ring = mount.getObjectByName(side + '_brass_stirrup');
  const leather = mount.getObjectByName(side + '_stirrup_leather');
  if (!(ring instanceof THREE.Mesh) || !(leather instanceof THREE.Mesh)) throw new Error('Étrier manquant');
  ring.geometry.computeBoundingBox();
  leather.geometry.computeBoundingBox();
  return { ring, leather, rest: ring.position.clone(), strap: leather.matrix.clone(),
    center: ring.geometry.boundingBox!.getCenter(v()), sign: side === 'Left' ? 1 : -1 };
}

/** Cut-driven mounting & departure toward Bala: brief stirrup hoist -> cut to both seated -> ride toward Bala. */
export class BalaWoundJourney {
  readonly mount: THREE.Group;
  readonly mountFoot: THREE.Vector3;
  private readonly saddle: THREE.Object3D;
  private readonly stirrups: ReturnType<typeof stirrupRig>[];
  private stirrupPose?: 'boarding' | 'riding';
  private readonly saddleBow: THREE.Mesh;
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
  private readonly outsideElbow = v();
  private readonly mountTurn = new THREE.Quaternion();
  private mounting = false;
  private campTime = 0;
  private hasReins = false;

  constructor(
    private readonly props: BalaCinematicProps,
    cassim: Actor,
    mahdi: Actor,
    private readonly direct: Direction,
  ) {
    this.mount = props.mounts[0];
    const saddle = this.mount.getObjectByName('RiderSocket');
    const bow = this.mount.getObjectByName('Front_saddle_bow');
    if (!saddle || !(bow instanceof THREE.Mesh)) throw new Error('Dromadaire sans selle pour la scène 1.2');
    this.saddle = saddle;
    this.stirrups = [stirrupRig(this.mount, 'Left'), stirrupRig(this.mount, 'Right')];
    this.saddleBow = bow;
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
      v(0.24, 0, -32), v(0.95, 0, -41), v(0.68, 0, -49), v(0.40, 0, -57),
    ]);
    this.roadLength = this.road.getLength();
  }

  // Adjust only this camel's tack, leaving the shared GLB geometry intact.
  // The leather follows the ring at its lower end and stays pinned at the top.
  private setStirrups(pose: 'boarding' | 'riding'): void {
    if (pose === this.stirrupPose) return;
    this.stirrupPose = pose;
    for (const { ring, leather, rest, strap, center, sign } of this.stirrups) {
      ring.position.copy(rest);
      const shift = v(0, sign === 1 ? -0.49 : 0, 0);
      if (pose === 'riding') {
        const parent = ring.parent!;
        const contact = v(sign * frontAnkle.x, frontAnkle.y - 0.025, frontAnkle.z + 0.085);
        parent.worldToLocal(this.saddle.localToWorld(contact));
        shift.subVectors(contact, parent.worldToLocal(ring.localToWorld(center.clone())));
      }
      ring.position.add(shift);
      const { min, max } = leather.geometry.boundingBox!;
      const slope = shift.divideScalar(max.y - min.y);
      leather.matrixAutoUpdate = false;
      leather.matrix.copy(strap).multiply(new THREE.Matrix4().set(
        1, -slope.x, 0, slope.x * max.y,
        0, 1 - slope.y, 0, slope.y * max.y,
        0, -slope.z, 1, slope.z * max.y,
        0, 0, 0, 1,
      ));
      leather.matrixWorldNeedsUpdate = true;
    }
  }

  beginBoarding(): void {
    this.mounting = false;
  }

  settleCamp(dt: number): void {
    this.campTime += dt;
    const backing = smoothstep(this.campTime, 2.10, 3.65);
    const spare = this.travel[1];
    const distance = -0.51 * backing;
    spare.speed = dt > 0 ? Math.abs(distance - spare.distance) / dt : 0;
    spare.distance = distance;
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
    const { ring, center } = this.stirrups[0];
    return ring.localToWorld(target.copy(center));
  }

  update(beat: JourneyBeat, time: number, progress: number, dt: number): void {
    this.riders[0].actor.animator.setExpression('serious');
    this.riders[1].actor.animator.setExpression('pain');
    const mount = this.travel[0];

    if (beat === 'mount') {
      if (!this.mounting) {
        this.mounting = true;
        // Position both cleanly at the stirrup for Cut 1 without needing a prior walk.
        this.riders[1].actor.root.position.copy(this.mountFoot);
        this.riders[1].actor.root.position.z += 0.18;
        const yaw = mount.heading - 2.04;
        this.riders[1].actor.root.rotation.y = yaw;
        this.riders[0].actor.root.position.copy(this.riders[1].actor.root.position)
          .add(this.crewOffset.set(0, 0, -0.46).applyAxisAngle(up, yaw));
        this.riders[0].actor.root.rotation.y = yaw;
        for (const rider of this.riders) {
          rider.actor.animator.sample([['Idle', 0]], 0);
          rider.actor.root.updateMatrixWorld(true);
          rider.hips.getWorldPosition(rider.start);
          rider.leftLeg.anklePoint(rider.startLeft);
          rider.rightLeg.anklePoint(rider.startRight);
          for (const foot of [rider.startLeft, rider.startRight]) {
            foot.y = this.props.groundY(foot.x, foot.z) + 0.091;
          }
          rider.heading = rider.actor.root.rotation.y;
        }
      }
      // Cut 1 (< 0.48): camel crouched at stirrup; Cut 2 (>= 0.48): cut directly to both seated as camel rises.
      mount.crouch = progress < 0.48 ? 1 : 1 - smoothstep(progress, 0.56, 0.96);
    } else {
      mount.crouch = 0;
    }

    // Integrate a smooth acceleration, then keep the same pace across the cut.
    const departure = scene12Timeline.departure.duration!;
    const title = scene12Timeline['title-card'].duration!;
    const seconds = beat === 'departure' ? departure * progress
      : beat === 'title-card' ? departure + title * progress : 0;
    const ramp = 0.8;
    const u = Math.min(1, seconds / ramp);
    const traveled = seconds < ramp ? ramp * u ** 3 * (1 - 0.5 * u) : seconds - ramp / 2;
    const trip = traveled / (departure + title - ramp / 2);
    if (trip > 0) {
      this.road.getPointAt(trip, mount.position);
      mount.position.y = this.props.groundY(mount.position.x, mount.position.z);
      this.road.getTangentAt(trip, this.tangent);
      const heading = Math.atan2(this.tangent.x, this.tangent.z);
      mount.heading = turn(mount.heading, heading, 1 - Math.exp(-7 * dt));
      const distance = trip * this.roadLength;
      mount.speed = dt > 0 ? (distance - mount.distance) / dt : 0;
      const previous = mount.distance / camelStride % 1;
      mount.distance = distance;
      if (crossedFootfall(previous, distance / camelStride % 1, camelContacts)) {
        const gain = lerp(0.56, 0.19, smoothstep(seconds, 3, departure + title));
        this.direct.sound('hoof', gain);
      }
    }
    this.travel[1].speed = 0;
    this.props.poseJourneyMounts(dt, this.travel);
    this.setStirrups(beat === 'mount' && progress < 0.48 ? 'boarding' : 'riding');
    this.poseHeroes(beat, time, progress, dt);
    this.props.updateJourneyLeads(dt, this.hasReins ? this.reins : null);
  }

  private poseHeroes(beat: JourneyBeat, _time: number, progress: number, dt: number): void {
    const [cassimPose, mahdiPose] = this.acting;
    for (const pose of this.acting) pose.restore();
    for (const { leftLeg, rightLeg } of this.riders) {
      leftLeg.restore();
      rightLeg.restore();
    }

    // Cut 1 of mount: brief stirrup hoist. Cut 2 (>= 0.48): straight to seated riders!
    if (beat === 'mount' && progress < 0.48) {
      this.stirrupCut(progress / 0.48, dt);
      return;
    }

    const settling = beat === 'mount' ? smoothstep(progress, 0.48, 0.72) : 1;
    const tipForward = beat === 'mount' ? pulse(progress, 0.48, 0.62, 0.85) : 0;
    const cycle = this.travel[0].distance / camelStride * 2 * Math.PI;
    const riding = smoothstep(this.travel[0].speed, 1.8, 4.5);
    // Stagger the riders' response to the saddle instead of locking both torsos upright.
    this.seatRider(this.riders[1], mahdiSeat, 0.14 + 0.11 * tipForward + riding * 0.042 * Math.sin(cycle - 0.9), dt);
    this.seatRider(this.riders[0], cassimSeat, 0.17 + riding * 0.045 * Math.sin(cycle - 0.42), dt);
    this.saddle.getWorldQuaternion(this.mountTurn);

    // Cassim supports the elbow from behind. Mahdi keeps his hand
    // against his wounded side, with the forearm pointing forward.
    this.saddle.localToWorld(this.cassimHand.set(-0.245, 0.205, 0.138));
    this.saddle.localToWorld(this.mahdiHand.set(-0.165, 0.194, 0.355));
    this.saddle.localToWorld(this.brace.set(0.145, 0.135, 0.405));
    this.mahdiElbow.set(-0.6, -1, -0.55).applyQuaternion(this.mountTurn);
    this.rightPalmNormal.set(-0.85, 0.15, 0.52).applyQuaternion(this.mountTurn);
    this.fingerDirection.set(0.9, -0.15, 0.42).applyQuaternion(this.mountTurn);
    const gaze = this.saddle.localToWorld(this.head.set(0, -0.25, 1.48));
    mahdiPose.apply({
      lookAt: gaze,
      torsoLean: 0.14 + 0.08 * tipForward,
      rightHand: {
        target: this.mahdiHand, grip: 0.38 * settling, followContact: true,
        surfaceNormal: this.rightPalmNormal, fingersToward: this.fingerDirection, elbowToward: this.mahdiElbow,
      },
      leftHand: { target: this.brace, grip: 0.38, followContact: true },
    }, dt);

    this.saddle.localToWorld(this.cassimLeft.set(0.225, lerp(0.24, 0.28, settling), lerp(0.16, 0.27, settling)));
    if (beat === 'bala' || beat === 'mount') mahdiPose.landmark('head', this.gaze);
    else this.gaze.copy(balaGate).add(this.palm.set(0, 2.8, 0));
    this.rightPalmNormal.set(-0.65, -0.75, 0).applyQuaternion(this.mountTurn);
    this.leftPalmNormal.set(0.7, 0.7, 0).applyQuaternion(this.mountTurn);
    this.cassimElbow.set(-0.48, -1, -0.3).applyQuaternion(this.mountTurn);
    this.fingerDirection.set(0, -0.22, 1).applyQuaternion(this.mountTurn);
    cassimPose.apply({
      lookAt: this.gaze,
      rightHand: {
        target: this.cassimHand, grip: 0.22, followContact: true,
        surfaceNormal: this.rightPalmNormal, followForearm: true, elbowToward: this.cassimElbow,
      },
      leftHand: {
        target: this.cassimLeft, grip: fullGrip, followContact: true,
        surfaceNormal: this.leftPalmNormal, fingersToward: this.fingerDirection,
      },
      torsoLean: 0.04,
    }, dt);

    this.hasReins = true;
    cassimPose.landmark('leftPalm', this.reins);
  }

  /** Brief Cut 1 of mount: Cassim helps Mahdi step onto the stirrup and hoist up. */
  private stirrupCut(cutProgress: number, dt: number): void {
    const [cassimRider, mahdiRider] = this.riders;
    const [cassimPose, mahdiPose] = this.acting;
    const load = smoothstep(cutProgress, 0, 0.30);
    const drive = smoothstep(cutProgress, 0.29, 0.89);
    const lift = smoothstep(cutProgress, 0.36, 1);
    const standing = this.travel[0].heading - 2.04;

    this.saddle.localToWorld(this.seat.set(0.50, mahdiSeat.y, mahdiSeat.z - 0.08));
    this.hips.copy(mahdiRider.start).lerp(this.seat, lift * 0.63);
    this.poseRider(mahdiRider, this.hips, standing, 0.20, 'Idle', dt, 0, lerp(0.14, 0.33, lift));

    this.stirrupContact(this.stirrupTarget);
    this.stirrupTarget.y += 0.025;
    this.stirrupTarget.add(this.crewOffset.set(0, 0, -0.075).applyAxisAngle(up, this.travel[0].heading));
    mahdiRider.leftLeg.apply(this.stirrupTarget, smoothstep(cutProgress, 0, 0.35), this.travel[0].heading, 0);

    // Cassim loads both legs before Mahdi leaves the ground. Keep his
    // feet planted and his chest back as he straightens under the load.
    this.hips.copy(cassimRider.start).add(this.crewOffset
      .set(0, -0.045 - 0.125 * (load - drive), 0.065 * drive).applyAxisAngle(up, standing));
    this.poseRider(cassimRider, this.hips, standing, lerp(0.13, 0.025, drive), 'Idle', dt);
    cassimRider.leftLeg.apply(cassimRider.startLeft, 1, cassimRider.heading);
    cassimRider.rightLeg.apply(cassimRider.startRight, 1, cassimRider.heading);

    // Hands straddle the pelvis instead of converging on the belt buckle.
    // The wrists trail the palms, with the elbows below and outside the grip.
    mahdiPose.landmark('waist', this.hips);
    this.cassimHand.copy(this.hips).add(this.crewOffset.set(-0.185, 0.035, -0.08).applyAxisAngle(up, standing));
    this.cassimLeft.copy(this.hips).add(this.crewOffset.set(0.168, 0.088, -0.096).applyAxisAngle(up, standing));
    this.rightPalmNormal.set(-0.93, -0.33, -0.13).applyAxisAngle(up, standing);
    this.leftPalmNormal.set(0.84, -0.28, -0.38).applyAxisAngle(up, standing);
    this.fingerDirection.set(0, 0.32, 1).applyAxisAngle(up, standing);
    this.cassimElbow.set(-0.52, -1, -0.28).applyAxisAngle(up, standing);
    this.outsideElbow.set(0.52, -1, -0.28).applyAxisAngle(up, standing);
    cassimPose.apply({
      lookAt: mahdiPose.landmark('head', this.gaze),
      rightHand: { target: this.cassimHand, planted: true, elbowToward: this.cassimElbow,
        surfaceNormal: this.rightPalmNormal, fingersToward: this.fingerDirection, grip: 0.18 },
      leftHand: { target: this.cassimLeft, planted: true, elbowToward: this.outsideElbow,
        surfaceNormal: this.leftPalmNormal, fingersToward: this.fingerDirection, grip: 0.20 },
      torsoLean: lerp(0.10, 0.015, drive),
    }, dt);

    this.saddleBow.localToWorld(this.brace.copy(this.bowCenter));
    this.saddle.getWorldQuaternion(this.mountTurn);
    this.brace.add(this.palm.set(0.18, -0.043, 0.012).applyQuaternion(this.mountTurn));
    // Only the sound arm pulls on the bow. Keep the injured side guarded
    // through the lift, matching the seated pose across the cut.
    this.mahdiHand.copy(this.hips).add(this.palm.set(-0.16, 0.13, 0.18).applyAxisAngle(up, standing));
    this.rightPalmNormal.set(-0.8, 0, 0.6).applyAxisAngle(up, standing);
    this.mahdiElbow.set(-0.7, -1, -0.65).applyAxisAngle(up, standing);
    this.leftPalmNormal.set(0, 1, 0).applyQuaternion(this.mountTurn);
    this.fingerDirection.set(0.7, -0.15, 0.8).applyAxisAngle(up, standing);
    mahdiPose.apply({
      lookAt: this.saddle.localToWorld(this.gaze.set(0, 0.18, 1.3)),
      leftHand: { target: this.brace, grip: 0.51, planted: true,
        surfaceNormal: this.leftPalmNormal, followForearm: true, ridingGrip: true },
      rightHand: { target: this.mahdiHand, grip: 0.18, followContact: true,
        elbowToward: this.mahdiElbow, surfaceNormal: this.rightPalmNormal, fingersToward: this.fingerDirection },
      torsoLean: 0.14,
    }, dt);
    this.hasReins = false;
  }

  private seatRider(rider: Rider, seat: THREE.Vector3, pitch: number, dt: number): void {
    this.saddle.localToWorld(this.hips.copy(seat));
    this.poseRider(rider, this.hips, this.travel[0].heading, pitch, 'Ride', dt);
    const heading = this.travel[0].heading;
    rider.leftLeg.apply(this.seatFoot(seat === mahdiSeat, 1), 1, heading, 1.37);
    rider.rightLeg.apply(this.seatFoot(seat === mahdiSeat, -1), 1, heading, 1.37);
  }

  private seatFoot(front: boolean, sign: -1 | 1): THREE.Vector3 {
    const { x, y, z } = front ? frontAnkle : rearAnkle;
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
        const clip = front ? 'RideWoundedLoop' : this.travel[0].speed > 1 ? 'RideTrot' : 'RideIdle';
        actor.animator.play('cinematic', clip, { fade: this.travel[0].crouch === 1 ? 0 : undefined });
      } else {
        this.direct.play(actor, motion, speed);
      }
      actor.animator.update(dt);
    }
    rider.hips.getWorldPosition(this.crewOffset);
    actor.root.position.add(this.crewOffset.subVectors(hips, this.crewOffset));
  }
}
