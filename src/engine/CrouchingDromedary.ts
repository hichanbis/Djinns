import * as THREE from 'three';

class CrouchingLeg {
  private readonly origin = new THREE.Vector3();
  private readonly knee = new THREE.Vector3();
  private readonly foot = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly bend = new THREE.Vector3();
  private readonly reach = new THREE.Vector3();
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly rotation = new THREE.Quaternion();
  private readonly parent = new THREE.Quaternion();
  private readonly swingRotation = new THREE.Quaternion();
  private readonly upperPose = new THREE.Quaternion();
  private readonly lowerPose = new THREE.Quaternion();
  private readonly anklePose = new THREE.Quaternion();

  constructor(
    private readonly upper: THREE.Object3D,
    private readonly lower: THREE.Object3D,
    private readonly ankle: THREE.Object3D,
    private readonly foldsForward: boolean,
  ) {}

  remember(): void {
    this.upperPose.copy(this.upper.quaternion);
    this.lowerPose.copy(this.lower.quaternion);
    this.anklePose.copy(this.ankle.quaternion);
    this.ankle.getWorldPosition(this.foot);
    this.ankle.getWorldQuaternion(this.rotation);
  }

  restore(): void {
    this.upper.quaternion.copy(this.upperPose);
    this.lower.quaternion.copy(this.lowerPose);
    this.ankle.quaternion.copy(this.anklePose);
  }

  plant(root: THREE.Object3D, crouch: number): void {
    this.upper.getWorldPosition(this.origin);
    this.lower.getWorldPosition(this.knee);
    this.ankle.getWorldPosition(this.target);
    const upperLength = this.origin.distanceTo(this.knee);
    const lowerLength = this.knee.distanceTo(this.target);
    this.reach.subVectors(this.foot, this.origin);
    const length = THREE.MathUtils.clamp(this.reach.length(), Math.abs(upperLength - lowerLength) + 0.02, upperLength + lowerLength - 0.002);
    this.reach.normalize();
    const along = (upperLength ** 2 + length ** 2 - lowerLength ** 2) / (2 * length);
    root.getWorldQuaternion(this.parent);
    this.bend.set(0, 0, this.foldsForward ? 1 : -1).applyQuaternion(this.parent);
    this.bend.addScaledVector(this.reach, -this.bend.dot(this.reach)).normalize();
    this.target.copy(this.origin).addScaledVector(this.reach, along)
      .addScaledVector(this.bend, Math.sqrt(Math.max(0, upperLength ** 2 - along ** 2)));
    const weight = THREE.MathUtils.smoothstep(crouch, 0, 0.18);
    this.swing(this.upper, this.knee, this.target, weight);
    this.lower.getWorldPosition(this.knee);
    this.ankle.getWorldPosition(this.target);
    this.swing(this.lower, this.target, this.foot, weight);
    this.ankle.parent!.getWorldQuaternion(this.parent).invert();
    this.ankle.quaternion.slerp(this.rotation.premultiply(this.parent), weight);
  }

  private swing(bone: THREE.Object3D, previous: THREE.Vector3, next: THREE.Vector3, weight: number): void {
    bone.getWorldPosition(this.origin);
    this.from.subVectors(previous, this.origin).normalize();
    this.to.subVectors(next, this.origin).normalize();
    bone.parent!.getWorldQuaternion(this.parent);
    this.swingRotation.setFromUnitVectors(this.from, this.to).multiply(this.parent).premultiply(this.parent.invert());
    this.parent.identity().slerp(this.swingRotation, weight);
    bone.quaternion.premultiply(this.parent).normalize();
  }
}

/** Lowers the dromedary for a rider while keeping the four hooves supported. */
export class CrouchingDromedary {
  private readonly body?: THREE.Object3D;
  private readonly legs: CrouchingLeg[] = [];
  private readonly bodyPosition = new THREE.Vector3();
  private readonly loweredBody = new THREE.Vector3();
  private crouched = false;

  constructor(private readonly root: THREE.Object3D) {
    this.body = root.getObjectByName('root');
    for (const [prefix, knee, ankle, forward] of [
      ['frontLwr', 'frontHorselink', 'frontFoot', false],
      ['rearLwr', 'rearHorselink', 'rearFoot', true],
    ] as const) {
      for (const side of ['L', 'R']) {
        const upper = root.getObjectByName(prefix + side);
        const lower = root.getObjectByName(knee + side);
        const foot = root.getObjectByName(ankle + side);
        if (upper && lower && foot) this.legs.push(new CrouchingLeg(upper, lower, foot, forward));
      }
    }
  }

  restore(): void {
    if (!this.crouched || !this.body) return;
    this.body.position.copy(this.bodyPosition);
    for (const leg of this.legs) leg.restore();
    this.crouched = false;
  }

  apply(crouch: number): void {
    if (!this.body?.parent || crouch <= 0.0001) return;
    for (const leg of this.legs) leg.remember();
    this.bodyPosition.copy(this.body.position);
    this.body.getWorldPosition(this.loweredBody);
    this.loweredBody.y -= 0.68 * crouch;
    this.body.position.copy(this.body.parent.worldToLocal(this.loweredBody));
    for (const leg of this.legs) leg.plant(this.root, crouch);
    this.crouched = true;
  }
}
