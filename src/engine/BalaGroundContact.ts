import * as THREE from 'three';

type Side = 'Left' | 'Right';

function joint(root: THREE.Object3D, name: string): THREE.Object3D {
  const bone = root.getObjectByName(`mixamorig${name}`);
  if (!bone) throw new Error(`Missing leg joint: ${name}`);
  return bone;
}

/** Repositions a leg from its animated pose while keeping both segment lengths. */
export class BalaGroundContact {
  private readonly thigh: THREE.Object3D;
  private readonly shin: THREE.Object3D;
  private readonly ankle: THREE.Object3D;
  private readonly toe: THREE.Object3D;
  private readonly hip = new THREE.Vector3();
  private readonly knee = new THREE.Vector3();
  private readonly foot = new THREE.Vector3();
  private readonly reach = new THREE.Vector3();
  private readonly pole = new THREE.Vector3();
  private readonly point = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();
  private readonly parent = new THREE.Quaternion();
  private readonly rotation = new THREE.Quaternion();
  private readonly footRotation = new THREE.Quaternion();
  private readonly neutralRotation = new THREE.Quaternion();
  private readonly originalThigh = new THREE.Quaternion();
  private readonly originalShin = new THREE.Quaternion();
  private readonly originalAnkle = new THREE.Quaternion();
  private readonly originalToe = new THREE.Quaternion();
  private readonly neutralToe = new THREE.Quaternion();
  private planted = false;
  readonly neutral = new THREE.Vector3();

  constructor(private readonly root: THREE.Object3D, side: Side) {
    this.thigh = joint(root, `${side}UpLeg`);
    this.shin = joint(root, `${side}Leg`);
    this.ankle = joint(root, `${side}Foot`);
    this.toe = joint(root, `${side}ToeBase`);
  }

  calibrate(): void {
    this.root.worldToLocal(this.ankle.getWorldPosition(this.neutral));
    this.root.getWorldQuaternion(this.parent).invert();
    this.ankle.getWorldQuaternion(this.neutralRotation).premultiply(this.parent);
    this.neutralToe.copy(this.toe.quaternion);
  }

  restore(): void {
    if (!this.planted) return;
    this.thigh.quaternion.copy(this.originalThigh);
    this.shin.quaternion.copy(this.originalShin);
    this.ankle.quaternion.copy(this.originalAnkle);
    this.toe.quaternion.copy(this.originalToe);
    this.planted = false;
  }

  /** Capture the displayed ankle and its orientation relative to the calibrated stance. */
  captureStance(point: THREE.Vector3, rotation: THREE.Quaternion): void {
    this.ankle.getWorldPosition(point);
    this.ankle.getWorldQuaternion(rotation).multiply(this.parent.copy(this.neutralRotation).invert());
  }

  plant(target: THREE.Vector3, forward: THREE.Vector3, weight: number, soleRotation?: THREE.Quaternion): void {
    if (weight <= 0) return;
    if (!this.planted) {
      this.originalThigh.copy(this.thigh.quaternion);
      this.originalShin.copy(this.shin.quaternion);
      this.originalAnkle.copy(this.ankle.quaternion);
      this.originalToe.copy(this.toe.quaternion);
      this.planted = true;
    }
    this.thigh.getWorldPosition(this.hip);
    this.shin.getWorldPosition(this.knee);
    this.ankle.getWorldPosition(this.foot);
    this.ankle.getWorldQuaternion(this.footRotation);
    const upper = this.hip.distanceTo(this.knee);
    const lower = this.knee.distanceTo(this.foot);
    this.point.copy(this.foot).lerp(target, weight);
    this.reach.subVectors(this.point, this.hip);
    const length = this.reach.length();
    if (length < 0.0001) return;
    this.reach.divideScalar(length);
    const distance = THREE.MathUtils.clamp(length, Math.abs(upper - lower) + 0.01, upper + lower - 0.006);
    const projection = (upper * upper + distance * distance - lower * lower) / (2 * distance);
    this.pole.copy(forward).addScaledVector(this.reach, -forward.dot(this.reach)).normalize();
    this.point.copy(this.hip).addScaledVector(this.reach, projection)
      .addScaledVector(this.pole, Math.sqrt(Math.max(0, upper * upper - projection * projection)));
    this.align(this.thigh, this.direction.subVectors(this.knee, this.hip), this.point.sub(this.hip));
    this.shin.getWorldPosition(this.knee);
    this.ankle.getWorldPosition(this.foot);
    this.point.copy(this.hip).addScaledVector(this.reach, distance).sub(this.knee);
    this.align(this.shin, this.direction.subVectors(this.foot, this.knee), this.point);
    if (soleRotation) this.rotation.copy(soleRotation);
    else this.root.getWorldQuaternion(this.rotation);
    this.rotation.multiply(this.neutralRotation);
    this.footRotation.slerp(this.rotation, weight);
    this.ankle.parent!.getWorldQuaternion(this.parent).invert();
    this.ankle.quaternion.copy(this.footRotation.premultiply(this.parent));
    this.toe.quaternion.slerp(this.neutralToe, weight);
  }

  private align(bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3): void {
    bone.parent!.getWorldQuaternion(this.parent);
    this.rotation.setFromUnitVectors(from.normalize(), to.normalize())
      .multiply(this.parent).premultiply(this.parent.invert());
    bone.quaternion.premultiply(this.rotation).normalize();
  }
}
