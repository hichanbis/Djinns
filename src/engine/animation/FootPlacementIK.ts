import { MathUtils, Mesh, Object3D, Quaternion, Raycaster, Triangle, Vector3 } from 'three';
import { BalaGroundContact } from '../BalaGroundContact';

/** WalkableGround is a static height field. Reuse its last triangle under each
 * foot so standing still doesn't cost two full terrain raycasts per frame. */
class GroundProbe {
  private readonly raycaster = new Raycaster();
  private readonly triangle = new Triangle();
  private readonly hit = new Vector3();
  readonly normal = new Vector3();

  constructor(private readonly ground: Mesh) {
    this.raycaster.ray.direction.set(0, -1, 0);
  }

  height(point: Vector3): number | undefined {
    const { ray } = this.raycaster;
    ray.origin.copy(point).y += 0.4;
    const { a, b, c } = this.triangle;
    if (!ray.intersectTriangle(a, b, c, false, this.hit)) {
      const contact = this.raycaster.intersectObject(this.ground, false)[0];
      if (!contact?.face) return;
      const { face, point } = contact;
      const positions = this.ground.geometry.getAttribute('position');
      a.fromBufferAttribute(positions, face.a).applyMatrix4(this.ground.matrixWorld);
      b.fromBufferAttribute(positions, face.b).applyMatrix4(this.ground.matrixWorld);
      c.fromBufferAttribute(positions, face.c).applyMatrix4(this.ground.matrixWorld);
      this.hit.copy(point);
    }
    this.triangle.getNormal(this.normal);
    if (this.normal.y < 0) this.normal.negate();
    if (this.normal.y >= 0.8) return this.hit.y;
  }
}

class Foot {
  private readonly contact: BalaGroundContact;
  private readonly probe: GroundProbe;
  private readonly clearance: number;
  private readonly ankle: Object3D;
  private readonly hip: Object3D;
  private readonly knee: Object3D;
  private readonly position = new Vector3();
  private readonly target = new Vector3();
  private readonly pin = new Vector3();
  private readonly pole = new Vector3();
  private readonly reach = new Vector3();
  private readonly bend = new Vector3();
  private readonly tilt = new Quaternion();
  private readonly rotation = new Quaternion();
  private readonly parent = new Quaternion();
  private pinned = false;
  private readonly stopPoint = new Vector3();
  private readonly stopRotation = new Quaternion();
  private stopTime = Infinity;

  captureStop(): number {
    this.ankle.getWorldPosition(this.stopPoint);
    this.ankle.getWorldQuaternion(this.stopRotation);
    this.stopTime = 0;
    return this.stopPoint.y - this.clearance;
  }

  delayLanding(): void {
    this.stopTime = -0.2;
  }

  constructor(root: Object3D, ground: Mesh, side: 'Left' | 'Right') {
    this.contact = new BalaGroundContact(root, side);
    this.contact.calibrate();
    this.clearance = this.contact.neutral.y;
    this.probe = new GroundProbe(ground);
    this.ankle = root.getObjectByName(`mixamorig${side}Foot`)!;
    this.hip = root.getObjectByName(`mixamorig${side}UpLeg`)!;
    this.knee = root.getObjectByName(`mixamorig${side}Leg`)!;
  }

  restore(): void {
    this.contact.restore();
  }

  reset(): void {
    this.restore();
    this.pinned = false;
    this.tilt.identity();
    this.stopTime = Infinity;
  }

  update(dt: number, stationary: boolean, origin: Vector3, up: Vector3, forward: Vector3): void {
    this.ankle.getWorldPosition(this.position);
    // Measure lift above the actor's tangent plane, including terrainPivot's
    // existing slope correction. Leave airborne feet and the baked toe roll alone.
    const height = this.target.subVectors(this.position, origin).dot(up);
    const lift = height - this.clearance;
    if (!stationary) this.stopTime = Infinity;
    this.stopTime += dt;
    const landing = MathUtils.smoothstep(this.stopTime, 0, 0.2);
    const settling = landing < 1;
    const weight = settling ? 1 : 1 - MathUtils.smoothstep(lift, 0.025, 0.10);
    if (!weight) return this.reset();
    if (!stationary || lift > 0.025 || this.position.distanceToSquared(this.pin) > 0.12 ** 2) {
      this.pinned = false;
    }
    this.target.copy(this.pinned ? this.pin : this.position);
    if (settling) this.target.lerp(this.stopPoint, 1 - landing);
    const groundY = this.probe.height(this.target);
    if (groundY === undefined) return this.reset();
    const lock = stationary && !settling && lift <= 0.025;
    this.target.y = groundY + (lock ? this.clearance : height) / this.probe.normal.y;
    if (settling) {
      this.target.y = MathUtils.lerp(this.stopPoint.y, groundY + this.clearance / this.probe.normal.y, landing)
        + 0.065 * Math.sin(Math.PI * landing);
    } else if (Math.abs(this.target.y - this.position.y) > 0.16) return this.reset();
    if (lock) {
      this.pin.copy(this.target);
      this.pinned = true;
    }
    this.target.lerp(this.position, 1 - weight);

    // Preserve the animated knee plane, with a forward pole for a straight leg.
    this.hip.getWorldPosition(this.pole);
    this.reach.subVectors(this.position, this.pole).normalize();
    this.knee.getWorldPosition(this.bend).sub(this.pole);
    this.bend.addScaledVector(this.reach, -this.bend.dot(this.reach));
    if (this.bend.lengthSq() < 0.0001) this.bend.copy(forward);
    this.rotation.setFromUnitVectors(up, this.probe.normal);
    this.tilt.slerp(this.rotation, 1 - Math.exp(-25 * dt));
    this.rotation.identity().slerp(this.tilt, weight);
    this.ankle.getWorldQuaternion(this.parent);
    this.rotation.multiply(this.parent);
    if (settling) this.rotation.slerp(this.stopRotation, 1 - landing);
    // Use this frame's mixed foot and toe as the solver's neutral pose.
    this.contact.calibrate();
    this.contact.plant(this.target, this.bend, 1);
    this.knee.getWorldQuaternion(this.parent).invert();
    this.ankle.quaternion.multiplyQuaternions(this.parent, this.rotation);
  }
}

/** Construct on the bind pose, then apply after the mixer for grounded clips. */
export class FootPlacementIK {
  private readonly feet: Foot[] = [];
  private readonly origin = new Vector3();
  private readonly up = new Vector3();
  private readonly forward = new Vector3();

  constructor(private readonly modelRoot: Object3D, private readonly ground: Mesh) {
    for (const side of ['Left', 'Right'] as const) {
      if (['UpLeg', 'Leg', 'Foot', 'ToeBase'].every(joint => modelRoot.getObjectByName(`mixamorig${side}${joint}`))) {
        this.feet.push(new Foot(modelRoot, ground, side));
      }
    }
  }

  /** Land the airborne foot first, then gather the supporting foot. */
  beginStop(): void {
    if (this.feet.length !== 2) return;
    const [left, right] = this.feet;
    const support = left.captureStop() < right.captureStop() ? left : right;
    support.delayLanding();
  }

  /** Undo the previous solution before mixing, keeping stationary world pins. */
  restore(): void {
    for (const foot of this.feet) foot.restore();
  }

  reset(): void {
    for (const foot of this.feet) foot.reset();
  }

  update(dt: number, stationary: boolean): void {
    this.ground.updateWorldMatrix(true, false);
    this.modelRoot.getWorldPosition(this.origin);
    this.up.setFromMatrixColumn(this.modelRoot.matrixWorld, 1).normalize();
    this.forward.setFromMatrixColumn(this.modelRoot.matrixWorld, 2).normalize();
    for (const foot of this.feet) foot.update(dt, stationary, this.origin, this.up, this.forward);
  }
}
