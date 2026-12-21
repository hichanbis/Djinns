import * as THREE from 'three';
import { clone as cloneRig, retargetClip } from 'three/addons/utils/SkeletonUtils.js';

type Side = 'Left' | 'Right';
type Landmark = 'head' | 'waist' | 'leftHand' | 'rightHand' | 'leftForearm' | 'rightForearm' | 'leftPalm' | 'rightPalm' | 'rightShoulder';

interface HandCue {
  /** World-space position of the wrist joint. */
  target: THREE.Vector3;
  grip?: number;
  /** Track a mounted moving contact in the same frame once its pose has blended in. */
  followContact?: boolean;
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
  leftHand?: HandCue;
  rightHand?: HandCue;
  torsoTurn?: number;
  torsoLean?: number;
}

interface FingerJoint {
  bone: THREE.Bone;
  curlAxis: THREE.Vector3;
  curl: number;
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
}

const forward = new THREE.Vector3(0, 0, 1);
const up = new THREE.Vector3(0, 1, 0);
const right = new THREE.Vector3(1, 0, 0);

function bone(root: THREE.Object3D, name: string): THREE.Bone {
  const joint = root.getObjectByName(`mixamorig${name}`);
  if (!(joint instanceof THREE.Bone)) throw new Error(`Missing Mixamo joint: ${name}`);
  return joint;
}

function createArm(root: THREE.Object3D, side: Side): Arm {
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
  const fingers = ['Index', 'Middle', 'Ring', 'Pinky'].flatMap((digit) => [1, 2, 3].map((segment) => {
    const joint = bone(root, `${side}Hand${digit}${segment}`);
    const axis = joint.getWorldQuaternion(new THREE.Quaternion()).invert();
    const localCurlAxis = palmForward.clone().cross(palmNormal).normalize().applyQuaternion(axis);
    return { bone: joint, curlAxis: localCurlAxis, curl: segment === 1 ? 0.62 : segment === 2 ? 0.82 : 0.42 };
  }));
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
  };
}

/** Adds eye lines and prop contacts to the current authored animation. */
export class BalaCinematicActing {
  private readonly head: THREE.Bone;
  private readonly neck: THREE.Bone;
  private readonly torso: THREE.Bone;
  private readonly hips: THREE.Bone;
  private readonly headForward: THREE.Vector3;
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
  private torsoTurn = 0;
  private torsoLean = 0;
  private acting = false;

  constructor(private readonly root: THREE.Object3D) {
    this.head = bone(root, 'Head');
    this.neck = bone(root, 'Neck');
    this.torso = bone(root, 'Spine1');
    this.hips = bone(root, 'Hips');
    this.headForward = forward.clone()
      .applyQuaternion(root.getWorldQuaternion(this.actorRotation))
      .applyQuaternion(this.head.getWorldQuaternion(this.rotation).invert());
    this.left = createArm(root, 'Left');
    this.right = createArm(root, 'Right');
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

  /** Restore authored joints before updating the mixer. */
  restore(): void {
    if (!this.acting) return;
    for (const [joint, original] of this.joints) joint.quaternion.copy(original);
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
    this.aimHead(cues.lookAt, dt);
    this.placeHand(this.left, cues.leftHand, dt);
    this.placeHand(this.right, cues.rightHand, dt);
  }

  private rotate(bone: THREE.Bone, worldRotation: THREE.Quaternion): void {
    // Convert a world-space swing to the joint's parent space.
    bone.parent!.getWorldQuaternion(this.parentRotation);
    bone.quaternion.premultiply(worldRotation.multiply(this.parentRotation).premultiply(this.parentRotation.invert())).normalize();
  }

  private aimHead(target: THREE.Vector3 | undefined, dt: number): void {
    const weight = this.gazeWeight;
    this.gazeWeight = THREE.MathUtils.damp(weight, target ? 1 : 0, 13, dt);
    if (this.gazeWeight < 0.001) return;
    if (target) {
      const direction = this.aimDirection.copy(target).sub(this.head.getWorldPosition(this.shoulder));
      direction.applyQuaternion(this.rotation.copy(this.actorRotation).invert());
      const yaw = THREE.MathUtils.clamp(Math.atan2(direction.x, direction.z), -1.15, 1.15);
      const pitch = THREE.MathUtils.clamp(Math.atan2(direction.y, Math.hypot(direction.x, direction.z)), -0.82, 0.46);
      this.yaw = weight < 0.001 ? yaw : THREE.MathUtils.damp(this.yaw, yaw, 12, dt);
      this.pitch = weight < 0.001 ? pitch : THREE.MathUtils.damp(this.pitch, pitch, 12, dt);
    }
    const pitchCos = Math.cos(this.pitch);
    this.aimDirection.set(Math.sin(this.yaw) * pitchCos, Math.sin(this.pitch), Math.cos(this.yaw) * pitchCos);
    this.aimDirection.applyQuaternion(this.actorRotation);
    this.sourceDirection.copy(this.headForward).applyQuaternion(this.head.getWorldQuaternion(this.rotation));
    this.aimDirection.lerp(this.sourceDirection, 1 - this.gazeWeight).normalize();
    this.rotation.identity().slerp(this.parentRotation.setFromUnitVectors(this.sourceDirection, this.aimDirection), 0.31);
    this.rotate(this.neck, this.rotation);
    this.sourceDirection.copy(this.headForward).applyQuaternion(this.head.getWorldQuaternion(this.rotation));
    this.rotate(this.head, this.rotation.setFromUnitVectors(this.sourceDirection, this.aimDirection));
  }

  private placeHand(arm: Arm, cue: HandCue | undefined, dt: number): void {
    const wasReleased = arm.weight < 0.001;
    const blend = 1 - Math.exp(-14 * dt);
    arm.weight = THREE.MathUtils.lerp(arm.weight, cue ? 1 : 0, blend);
    arm.grip = THREE.MathUtils.lerp(arm.grip, THREE.MathUtils.clamp(cue?.grip ?? 0, 0, 1), blend);
    if (arm.weight < 0.001) return;
    if (cue) arm.target.lerp(cue.target, wasReleased || cue.followContact ? 1 : blend);

    arm.upper.getWorldPosition(this.shoulder);
    arm.elbow.getWorldPosition(this.elbow);
    arm.wrist.getWorldPosition(this.wrist);
    const upperLength = this.shoulder.distanceTo(this.elbow);
    const lowerLength = this.wrist.distanceTo(this.elbow);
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
    for (const finger of arm.fingers) {
      finger.bone.quaternion.multiply(this.rotation.setFromAxisAngle(finger.curlAxis, finger.curl * arm.grip));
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
