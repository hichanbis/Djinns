import * as THREE from 'three';
import { clone as cloneRig, retargetClip } from 'three/addons/utils/SkeletonUtils.js';

type Side = 'Left' | 'Right';
type Landmark = 'head' | 'waist' | 'leftHand' | 'rightHand' | 'leftForearm' | 'rightForearm' | 'leftPalm' | 'rightPalm' | 'rightShoulder';

interface HandCue {
  /** World-space wrist position, or middle knuckle for a riding grip. */
  target: THREE.Vector3;
  grip?: number;
  /** Curl a relaxed riding hand around a narrow strap, including thumb opposition. */
  ridingGrip?: boolean;
  /** A rigid prop can constrain wrist orientation as the fingers close. */
  wristRotation?: THREE.Quaternion;
  wristWeight?: number;
  /** Track a mounted moving contact in the same frame once its pose has blended in. */
  followContact?: boolean;
  /** A cut opens on an established hold, without a reach from the previous shot. */
  planted?: boolean;
  /** Outward normal of the contacted surface. The palm faces into it. */
  surfaceNormal?: THREE.Vector3;
  /** Preferred world-space direction from the wrist toward the fingers. */
  fingersToward?: THREE.Vector3;
  /** Keep the palm in line with the solved forearm while orienting its grip. */
  followForearm?: boolean;
  /** World-space direction for bending an elbow away from the torso. */
  elbowToward?: THREE.Vector3;
}

export interface BalaActingCues {
  lookAt?: THREE.Vector3;
  /** A brief glance can precede a head turn or keep the head still. */
  eyeTarget?: THREE.Vector3;
  leftHand?: HandCue;
  rightHand?: HandCue;
  torsoTurn?: number;
  torsoLean?: number;
  speaking?: boolean;
}

interface FingerJoint {
  bone: THREE.Bone;
  curlAxis: THREE.Vector3;
  curl: number;
  closed?: THREE.Quaternion;
  relaxed?: THREE.Quaternion;
}

interface Arm {
  upper: THREE.Bone;
  elbow: THREE.Bone;
  wrist: THREE.Bone;
  knuckle: THREE.Bone;
  palmFrame: THREE.Quaternion;
  fingers: FingerJoint[];
  side: number;
  weight: number;
  target: THREE.Vector3;
  grip: number;
  previousNormal: THREE.Vector3;
}

const up = new THREE.Vector3(0, 1, 0);
const right = new THREE.Vector3(1, 0, 0);

function bone(root: THREE.Object3D, name: string): THREE.Bone {
  const joint = root.getObjectByName(`mixamorig${name}`);
  if (!(joint instanceof THREE.Bone)) throw new Error(`Missing Mixamo joint: ${name}`);
  return joint;
}

function createArm(root: THREE.Object3D, side: Side, gripPose?: THREE.AnimationClip, ride?: THREE.AnimationClip): Arm {
  const wrist = bone(root, `${side}Hand`);
  const middle = bone(root, `${side}HandMiddle1`);
  const wristPosition = wrist.getWorldPosition(new THREE.Vector3());
  const knuckle = (digit: string) => bone(root, `${side}Hand${digit}1`).getWorldPosition(new THREE.Vector3());
  const palmForward = knuckle('Middle').sub(wristPosition).normalize();
  const palmAcross = knuckle('Index').sub(knuckle('Pinky'));
  const palmNormal = palmAcross.cross(palmForward).normalize().multiplyScalar(side === 'Left' ? -1 : 1);
  const frame = new THREE.Matrix4().makeBasis(
    palmNormal.clone().cross(palmForward).normalize(),
    palmNormal,
    palmForward,
  );
  // The wrist's bind axes differ across the imported hands. Calibrate from the
  // finger roots so a contact pose has the same meaning on every character.
  const palmFrame = new THREE.Quaternion().setFromRotationMatrix(frame).invert()
    .multiply(wrist.getWorldQuaternion(new THREE.Quaternion())).normalize();
  const digits = ['Index', 'Middle', 'Ring', 'Pinky'];
  if (gripPose || ride) digits.push('Thumb');
  const fingers = digits.flatMap((digit) => {
    // The riding clip supplies a neutral base even while the mixer is still
    // fading out a combat clip. Convert the palm hinge to each joint's space once.
    const thumb = digit === 'Thumb';
    const local = wrist.getWorldQuaternion(new THREE.Quaternion());
    const hinge = thumb ? palmForward : palmForward.clone().cross(palmNormal).normalize();
    return [1, 2, 3].map((segment) => {
      const joint = bone(root, `${side}Hand${digit}${segment}`);
      const name = joint.name + '.quaternion';
      const track = gripPose?.tracks.find(t => t.name === name);
      const neutral = ride?.tracks.find(t => t.name === name);
      const relaxed = neutral && new THREE.Quaternion().fromArray(neutral.values);
      if (relaxed) local.multiply(relaxed);
      else joint.getWorldQuaternion(local);
      const curlAxis = hinge.clone().applyQuaternion(local.clone().invert());
      const curl = thumb ? 0 : segment === 1 ? 0.62 : segment === 2 ? 0.82 : 0.42;
      let closed = track && new THREE.Quaternion().fromArray(track.values);
      if (relaxed) {
        const angle = thumb ? (side === 'Left' ? 1 : -1) * [0.2, 0.28, 0.39][segment - 1]
          : [0.9, 1.12, 0.73][segment - 1];
        closed = relaxed.clone().multiply(new THREE.Quaternion().setFromAxisAngle(curlAxis, angle));
      }
      return { bone: joint, curlAxis, curl, closed, relaxed };
    });
  });
  return {
    upper: bone(root, `${side}Arm`),
    elbow: bone(root, `${side}ForeArm`),
    wrist,
    knuckle: middle,
    palmFrame,
    fingers,
    side: side === 'Left' ? 1 : -1,
    weight: 0,
    target: new THREE.Vector3(),
    grip: 0,
    previousNormal: new THREE.Vector3(),
  };
}

/** Idle scans both sides of the road. Keep its breathing and weight shifts
 * small enough for a fixed eyeline and planted feet during dialogue. */
export function prepareListeningPose(clips: Map<string, THREE.AnimationClip>): void {
  if (clips.has('Listening')) return;
  const clip = clips.get('Idle')?.clone();
  if (!clip) return;
  clip.name = 'Listening';
  const base = new THREE.Quaternion();
  const pose = new THREE.Quaternion();
  for (const track of clip.tracks) {
    const values = track.values;
    if (track.name.endsWith('.quaternion')) {
      base.fromArray(values);
      for (let i = 4; i < values.length; i += 4) {
        pose.fromArray(values, i).slerp(base, 0.88).toArray(values, i);
      }
    } else if (track.name.endsWith('.position')) {
      for (let i = 3; i < values.length; i++) {
        values[i] = THREE.MathUtils.lerp(values[i], values[i % 3], 0.88);
      }
    }
  }
  clips.set(clip.name, clip);
}

/** Adds eye lines and prop contacts to the current authored animation. */
export class BalaCinematicActing {
  private readonly head: THREE.Bone;
  private readonly neck: THREE.Bone;
  private readonly torso: THREE.Bone;
  private readonly hips: THREE.Bone;
  private readonly gazeAngles = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly left: Arm;
  private readonly right: Arm;
  private readonly joints = new Map<THREE.Bone, THREE.Quaternion>();
  private readonly actorRotation = new THREE.Quaternion();
  private readonly rotation = new THREE.Quaternion();
  private readonly parentRotation = new THREE.Quaternion();
  private readonly sourceDirection = new THREE.Vector3();
  private readonly aimDirection = new THREE.Vector3();
  private readonly shoulder = new THREE.Vector3();
  private readonly elbow = new THREE.Vector3();
  private readonly wrist = new THREE.Vector3();
  private readonly elbowTarget = new THREE.Vector3();
  private readonly wristTarget = new THREE.Vector3();
  private readonly reachDirection = new THREE.Vector3();
  private readonly elbowDirection = new THREE.Vector3();
  private readonly palm = new THREE.Vector3();
  private readonly contactFrame = new THREE.Matrix4();
  private readonly contactNormal = new THREE.Vector3();
  private readonly contactForward = new THREE.Vector3();
  private readonly contactAcross = new THREE.Vector3();
  private readonly contactRotation = new THREE.Quaternion();
  private yaw = 0;
  private pitch = 0;
  private gazeWeight = 0;
  private eyeX = 0;
  private eyeY = 0;
  private torsoTurn = 0;
  private torsoLean = 0;
  private speechClock = 0;
  private speechWeight = 0;
  private acting = false;
  private readonly shade = {
    target: new THREE.Vector3(), elbowToward: new THREE.Vector3(),
    fingersToward: new THREE.Vector3(), surfaceNormal: new THREE.Vector3(),
  };

  constructor(private readonly root: THREE.Object3D, rightGrip?: THREE.AnimationClip, ride?: THREE.AnimationClip) {
    this.head = bone(root, 'Head');
    this.neck = bone(root, 'Neck');
    this.torso = bone(root, 'Spine1');
    this.hips = bone(root, 'Hips');
    this.left = createArm(root, 'Left', undefined, ride);
    this.right = createArm(root, 'Right', rightGrip, ride);
    for (const joint of [
      this.neck, this.head, this.torso,
      this.left.upper, this.left.elbow, this.left.wrist, this.right.upper, this.right.elbow, this.right.wrist,
      ...[...this.left.fingers, ...this.right.fingers].map(({ bone }) => bone),
    ]) this.joints.set(joint, joint.quaternion.clone());
  }

  landmark(name: Landmark, out: THREE.Vector3): THREE.Vector3 {
    if (name === 'leftPalm' || name === 'rightPalm') {
      const arm = name === 'leftPalm' ? this.left : this.right;
      return arm.wrist.getWorldPosition(out).lerp(arm.knuckle.getWorldPosition(this.palm), 0.6);
    }
    const points = {
      head: this.head,
      waist: this.hips,
      leftHand: this.left.wrist,
      rightHand: this.right.wrist,
      leftForearm: this.left.elbow,
      rightForearm: this.right.elbow,
      rightShoulder: this.right.upper,
    };
    return points[name].getWorldPosition(out);
  }

  /** Centre of the closed grip, inside the knuckles rather than on the metacarpals. */
  gripPoint(side: Side, out: THREE.Vector3): THREE.Vector3 {
    const arm = side === 'Left' ? this.left : this.right;
    arm.wrist.getWorldQuaternion(this.rotation).multiply(this.parentRotation.copy(arm.palmFrame).invert());
    return arm.knuckle.getWorldPosition(out).add(this.palm.set(0, 0.032, -0.006).applyQuaternion(this.rotation));
  }

  /** Restore authored joints before updating the mixer. */
  restore(): void {
    if (!this.acting) return;
    for (const [joint, original] of this.joints) joint.quaternion.copy(original);
    this.head.userData.eyeX = this.head.userData.eyeY = 0;
    this.acting = false;
  }

  apply(cues: BalaActingCues, dt: number): void {
    for (const [joint, original] of this.joints) original.copy(joint.quaternion);
    this.acting = true;
    this.root.getWorldQuaternion(this.actorRotation);
    this.torsoTurn = THREE.MathUtils.damp(this.torsoTurn, THREE.MathUtils.clamp(cues.torsoTurn ?? 0, -0.4, 0.4), 9, dt);
    this.torsoLean = THREE.MathUtils.damp(this.torsoLean, THREE.MathUtils.clamp(cues.torsoLean ?? 0, -0.22, 0.22), 9, dt);
    if (Math.abs(this.torsoTurn) > 0.001) {
      this.rotation.setFromAxisAngle(this.aimDirection.copy(up).applyQuaternion(this.actorRotation), this.torsoTurn);
      this.rotate(this.torso, this.rotation);
    }
    if (Math.abs(this.torsoLean) > 0.001) {
      this.rotation.setFromAxisAngle(this.aimDirection.copy(right).applyQuaternion(this.actorRotation), this.torsoLean);
      this.rotate(this.torso, this.rotation);
    }
    this.speechClock += dt;
    this.speechWeight = THREE.MathUtils.damp(this.speechWeight, cues.speaking ? 1 : 0, 8, dt);
    this.aimHead(cues.lookAt, dt);
    this.aimEyes(cues.eyeTarget ?? cues.lookAt, dt);
    this.placeHand(this.left, cues.leftHand, dt);
    this.placeHand(this.right, cues.rightHand, dt);
  }

  private rotate(bone: THREE.Bone, worldRotation: THREE.Quaternion): void {
    // Convert a world-space swing to the joint's parent space.
    bone.parent!.getWorldQuaternion(this.parentRotation);
    bone.quaternion.premultiply(worldRotation.multiply(this.parentRotation).premultiply(this.parentRotation.invert())).normalize();
  }

  /** Solve the sun shade against the moving head, then blend back to the
   * authored idle rotations without pulling the wrist through the face. */
  shadeEyes(weight: number): void {
    if (weight <= 0) return;
    for (const [joint, original] of this.joints) original.copy(joint.quaternion);
    this.acting = true;
    this.root.getWorldQuaternion(this.actorRotation);
    // Lift the chin slightly against the sun. The hand follows the brow
    // through the idle breathing cycle, leaving the eyes clear in the high shot.
    this.head.rotateX(-0.105);
    this.head.getWorldQuaternion(this.rotation);
    this.shade.target.set(-0.115, 0.194, 0.158).applyQuaternion(this.rotation)
      .add(this.head.getWorldPosition(this.shoulder));
    this.shade.elbowToward.set(-1, 0.18, 0.64).applyQuaternion(this.actorRotation);
    this.shade.fingersToward.set(1, 0.08, 0.12).applyQuaternion(this.rotation);
    this.shade.surfaceNormal.set(-0.17, 1, 0.15).applyQuaternion(this.rotation);
    this.right.weight = 1;
    this.right.target.copy(this.shade.target);
    this.placeHand(this.right, this.shade, 0);
    for (const [joint, original] of this.joints) joint.quaternion.slerp(original, 1 - weight);
  }

  private aimEyes(target: THREE.Vector3 | undefined, dt: number): void {
    let x = 0, y = 0;
    if (target) {
      // Solve the residual angle after the neck and head have moved. The
      // eyes settle faster and recenter as the head catches up.
      this.head.getWorldQuaternion(this.parentRotation).invert();
      const direction = this.aimDirection.copy(target).sub(this.head.getWorldPosition(this.shoulder))
        .applyQuaternion(this.parentRotation);
      const yaw = Math.atan2(direction.x, Math.max(0.08, direction.z));
      const pitch = Math.atan2(direction.y, Math.hypot(direction.x, direction.z));
      x = THREE.MathUtils.clamp(yaw * 11, -4.1, 4.1);
      y = THREE.MathUtils.clamp(pitch * 10, -2.7, 2.2);
    }
    this.eyeX = THREE.MathUtils.damp(this.eyeX, x, 32, dt);
    this.eyeY = THREE.MathUtils.damp(this.eyeY, y, 32, dt);
    this.head.userData.eyeX = this.eyeX;
    this.head.userData.eyeY = this.eyeY;
  }

  private aimHead(target: THREE.Vector3 | undefined, dt: number): void {
    const weight = this.gazeWeight;
    this.gazeWeight = THREE.MathUtils.damp(weight, target ? 1 : 0, 13, dt);
    if (this.gazeWeight < 0.001) return;
    if (target) {
      // The four Mixamo faces look along +Z. Measure the target in the
      // chest frame, independent of the clip playing at construction time.
      this.neck.parent!.getWorldQuaternion(this.parentRotation).invert();
      const direction = this.aimDirection.copy(target).sub(this.head.getWorldPosition(this.shoulder))
        .applyQuaternion(this.parentRotation);
      const horizontal = Math.hypot(direction.x, direction.z);
      let yaw = horizontal > 1e-5 ? Math.atan2(direction.x, direction.z) : this.yaw;
      // Keep the chosen shoulder when a target passes directly behind us.
      if (weight && Math.abs(yaw) > 2.65 && this.yaw * yaw < 0) yaw = -yaw;
      yaw = THREE.MathUtils.clamp(yaw, -1.15, 1.15);
      const pitch = THREE.MathUtils.clamp(Math.atan2(direction.y, horizontal), -0.82, 0.46);
      // A cue change can cross the entire field of view in one frame.
      const limit = 4.5 * dt;
      const blend = 1 - Math.exp(-10 * dt);
      this.yaw = weight < 0.001 ? yaw : this.yaw + THREE.MathUtils.clamp((yaw - this.yaw) * blend, -limit, limit);
      this.pitch = weight < 0.001 ? pitch : this.pitch + THREE.MathUtils.clamp((pitch - this.pitch) * blend, -limit, limit);
    }
    // Split a bounded local orientation instead of swinging between
    // potentially antiparallel vectors. Retain the clip's small head tilt.
    this.rotation.multiplyQuaternions(this.neck.quaternion, this.head.quaternion);
    const speechNod = this.speechWeight * (0.032 * Math.sin(4.6 * this.speechClock) + 0.016 * Math.sin(7.9 * this.speechClock));
    const speechTilt = this.speechWeight * (0.026 * Math.sin(2.1 * this.speechClock + 0.7));
    const roll = THREE.MathUtils.clamp(this.gazeAngles.setFromQuaternion(this.rotation).z + speechTilt, -0.22, 0.22);
    this.rotation.setFromEuler(this.gazeAngles.set(-(this.pitch + speechNod), this.yaw, roll));
    this.parentRotation.identity().slerp(this.rotation, 0.31);
    this.neck.quaternion.slerp(this.parentRotation, this.gazeWeight);
    this.head.quaternion.slerp(this.rotation.premultiply(this.parentRotation.invert()), this.gazeWeight);
  }

  private placeHand(arm: Arm, cue: HandCue | undefined, dt: number): void {
    const wasReleased = arm.weight < 0.001;
    const blend = cue?.planted ? 1 : 1 - Math.exp(-14 * dt);
    arm.weight = THREE.MathUtils.lerp(arm.weight, cue ? 1 : 0, blend);
    arm.grip = THREE.MathUtils.lerp(arm.grip, THREE.MathUtils.clamp(cue?.grip ?? 0, 0, 1), blend);
    if (arm.weight < 0.001) return;
    if (cue) arm.target.lerp(cue.target, wasReleased || cue.followContact || cue.planted ? 1 : blend);

    arm.upper.getWorldPosition(this.shoulder);
    arm.elbow.getWorldPosition(this.elbow);
    arm.wrist.getWorldPosition(this.wrist);
    const upperLength = this.shoulder.distanceTo(this.elbow);
    // A straight wrist extends the forearm to the knuckles. The two riders'
    // hand bones are about 18 cm long, enough to miss the saddle entirely.
    const handLength = cue?.ridingGrip ? arm.knuckle.getWorldPosition(this.palm).distanceTo(this.wrist) : 0;
    const lowerLength = this.wrist.distanceTo(this.elbow) + handLength * arm.weight;
    this.wristTarget.copy(this.wrist).lerp(arm.target, arm.weight);
    this.reachDirection.subVectors(this.wristTarget, this.shoulder);
    const distance = this.reachDirection.length();
    if (distance < 0.0001) return;
    this.reachDirection.divideScalar(distance);
    const reach = THREE.MathUtils.clamp(distance, Math.abs(upperLength - lowerLength) + 0.025, upperLength + lowerLength - 0.003);
    const along = (upperLength ** 2 + reach ** 2 - lowerLength ** 2) / (2 * reach);
    const bend = Math.sqrt(Math.max(0, upperLength ** 2 - along ** 2));
    this.wristTarget.copy(this.shoulder).addScaledVector(this.reachDirection, reach);
    // An outward, low elbow keeps the hand clear of the coat even on cross-body reaches.
    this.elbowDirection.set(arm.side * 0.75, -1, -0.21).applyQuaternion(this.actorRotation);
    if (cue?.elbowToward) this.elbowDirection.copy(cue.elbowToward);
    this.elbowDirection.addScaledVector(this.reachDirection, -this.elbowDirection.dot(this.reachDirection)).normalize();
    this.sourceDirection.subVectors(this.elbow, this.shoulder);
    this.sourceDirection.addScaledVector(this.reachDirection, -this.sourceDirection.dot(this.reachDirection));
    if (this.sourceDirection.lengthSq() > 0.00001) {
      this.elbowDirection.lerp(this.sourceDirection.normalize(), 1 - arm.weight).normalize();
    }
    this.elbowTarget.copy(this.shoulder).addScaledVector(this.reachDirection, along).addScaledVector(this.elbowDirection, bend);
    this.sourceDirection.subVectors(this.elbow, this.shoulder).normalize();
    this.aimDirection.subVectors(this.elbowTarget, this.shoulder).normalize();
    this.rotate(arm.upper, this.rotation.setFromUnitVectors(this.sourceDirection, this.aimDirection));

    arm.elbow.getWorldPosition(this.elbow);
    arm.wrist.getWorldPosition(this.wrist);
    this.sourceDirection.subVectors(this.wrist, this.elbow).normalize();
    this.aimDirection.subVectors(this.wristTarget, this.elbow).normalize();
    this.rotate(arm.elbow, this.rotation.setFromUnitVectors(this.sourceDirection, this.aimDirection));
    const fingersToward = cue?.fingersToward;
    if (cue?.surfaceNormal && (fingersToward || cue.followForearm)) {
      this.contactNormal.copy(cue.surfaceNormal).normalize().negate();
      this.aimDirection.subVectors(this.wristTarget, this.elbow).normalize();
      if (cue.followForearm) {
        this.contactForward.copy(this.aimDirection);
        this.contactNormal.addScaledVector(this.contactForward, -this.contactNormal.dot(this.contactForward)).normalize();
        if (cue.ridingGrip) {
          // Near a vertical forearm the projected saddle normal can flip.
          // Transport the last palm orientation before rolling toward the strap.
          const previous = arm.previousNormal;
          previous.addScaledVector(this.contactForward, -previous.dot(this.contactForward));
          if (!wasReleased && previous.lengthSq() > 0.01) {
            previous.normalize();
            const roll = Math.atan2(this.contactAcross.crossVectors(previous, this.contactNormal).dot(this.contactForward),
              previous.dot(this.contactNormal));
            this.contactNormal.copy(previous).applyAxisAngle(this.contactForward, THREE.MathUtils.clamp(roll, -7 * dt, 7 * dt));
          }
          previous.copy(this.contactNormal);
        }
      } else if (fingersToward) {
        this.contactForward.copy(fingersToward)
          .addScaledVector(this.contactNormal, -fingersToward.dot(this.contactNormal)).normalize();
        const bend = this.contactForward.angleTo(this.aimDirection);
        if (bend > 0.96) {
          this.contactForward.lerp(this.aimDirection, 1 - 0.96 / bend).normalize();
          this.contactNormal.addScaledVector(this.contactForward, -this.contactNormal.dot(this.contactForward)).normalize();
        }
      }
      this.contactAcross.crossVectors(this.contactNormal, this.contactForward);
      if (this.contactAcross.lengthSq() > 0.00001) {
        this.contactFrame.makeBasis(this.contactAcross, this.contactNormal, this.contactForward);
        arm.elbow.getWorldQuaternion(this.parentRotation).invert();
        this.contactRotation.setFromRotationMatrix(this.contactFrame)
          .multiply(arm.palmFrame).premultiply(this.parentRotation).normalize();
        // Blend the contact with the clip. Avoid an instantaneous palm flip.
        arm.wrist.quaternion.slerp(this.contactRotation, arm.weight);
      }
    }
    if (cue?.wristRotation) {
      arm.elbow.getWorldQuaternion(this.parentRotation).invert();
      arm.wrist.quaternion.slerp(this.parentRotation.multiply(cue.wristRotation), cue.wristWeight ?? arm.weight);
    }
    for (const finger of arm.fingers) {
      // Match the authored grip even if the source clip already closes the hand.
      if (cue?.ridingGrip && finger.relaxed && finger.closed) {
        this.rotation.copy(finger.relaxed).slerp(finger.closed, arm.grip);
        finger.bone.quaternion.slerp(this.rotation, arm.weight);
      } else if (finger.closed) finger.bone.quaternion.slerp(finger.closed, cue?.wristWeight ?? arm.grip);
      else finger.bone.quaternion.multiply(this.rotation.setFromAxisAngle(finger.curlAxis, finger.curl * arm.grip));
    }
  }
}

function cloneSkin(visual: THREE.Object3D): THREE.SkinnedMesh {
  const rig = cloneRig(visual);
  rig.updateMatrixWorld(true);
  let mesh: THREE.SkinnedMesh | undefined;
  rig.traverse((object) => {
    if (!mesh && object instanceof THREE.SkinnedMesh && object.skeleton.getBoneByName('mixamorigHips')) mesh = object;
  });
  if (!mesh) throw new Error('Bala motion requires a Mixamo skin');
  mesh.skeleton.pose();
  rig.updateMatrixWorld(true);
  return mesh;
}

/** Retarget an existing in-place motion onto another Bala rig, keeping its bone lengths. */
export function retargetBalaMotion(
  donorVisual: THREE.Object3D,
  recipientVisual: THREE.Object3D,
  motion: THREE.AnimationClip,
  name: string,
): THREE.AnimationClip {
  const donor = cloneSkin(donorVisual);
  const recipient = cloneSkin(recipientVisual);
  const hips = 'mixamorigHips';
  const sourceHeight = donor.skeleton.getBoneByName(hips)!.getWorldPosition(new THREE.Vector3()).y;
  const targetHeight = recipient.skeleton.getBoneByName(hips)!.getWorldPosition(new THREE.Vector3()).y;
  const result = retargetClip(recipient, donor.skeleton, motion, {
    getBoneName: (joint) => joint.name,
    hip: hips,
    preserveBoneMatrix: false,
    scale: targetHeight / sourceHeight,
  });
  // The mixer is bound to the glTF group, so address its joints directly.
  for (const track of result.tracks) track.name = track.name.replace(/^\.bones\[([^\]]+)\]/, '$1');
  result.name = name;
  return result;
}
