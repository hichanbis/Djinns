import { MathUtils, Object3D, Quaternion, Vector3 } from 'three';

const forward = new Vector3(0, 0, 1);
const maxYaw = MathUtils.degToRad(85);
const minPitch = MathUtils.degToRad(-45);
const maxPitch = MathUtils.degToRad(30);

/** Additive gaze on top of the current clip. The four exported heads face local +Z. */
export class LookAtController {
  private readonly head?: Object3D;
  private readonly joints: { joint: Object3D; weight: number; pose: Quaternion }[] = [];
  private readonly direction = new Vector3();
  private readonly headWorld = new Quaternion();
  private readonly parentWorld = new Quaternion();
  private readonly swing = new Quaternion();
  private readonly part = new Quaternion();
  private yaw = 0;
  private pitch = 0;
  private applied = false;

  constructor(root: Object3D) {
    const find = (name: string) => root.getObjectByName('mixamorig' + name) ?? root.getObjectByName(name);
    this.head = find('Head');
    const chest = find('Spine2') ?? find('Spine1') ?? find('Spine');
    const neck = find('Neck');
    if (chest) this.joints.push({ joint: chest, weight: 0.20, pose: new Quaternion() });
    if (neck) this.joints.push({ joint: neck, weight: 0.25, pose: new Quaternion() });
    if (this.head) this.joints.push({ joint: this.head, weight: 0.55, pose: new Quaternion() });
  }

  /** Call before the next mixer evaluation, including when a track does not change. */
  restore(): void {
    if (!this.applied) return;
    for (const { joint, pose } of this.joints) joint.quaternion.copy(pose);
    this.applied = false;
  }

  reset(): void {
    this.restore();
    this.yaw = this.pitch = 0;
  }

  /** World-space target. Releasing it blends back to the authored gaze. */
  update(dt: number, target: Vector3 | undefined): void {
    this.restore();
    if (!this.head || (!target && !this.yaw && !this.pitch)) return;
    this.head.getWorldQuaternion(this.headWorld);
    let yaw = 0;
    let pitch = 0;
    if (target) {
      // Bound the correction relative to the animated face, even when the clip
      // already turns the character's head away from the locomotion heading.
      const direction = this.head.getWorldPosition(this.direction).negate().add(target);
      direction.applyQuaternion(this.swing.copy(this.headWorld).invert());
      const horizontal = Math.hypot(direction.x, direction.z);
      if (horizontal > 1e-6) yaw = MathUtils.clamp(Math.atan2(direction.x, direction.z), -maxYaw, maxYaw);
      if (direction.lengthSq() > 1e-12) {
        pitch = MathUtils.clamp(Math.atan2(direction.y, horizontal), minPitch, maxPitch);
      }
    }
    this.yaw = MathUtils.damp(this.yaw, yaw, 12, dt);
    this.pitch = MathUtils.damp(this.pitch, pitch, 12, dt);
    if (Math.abs(this.yaw) + Math.abs(this.pitch) < 1e-5) {
      this.yaw = this.pitch = 0;
      return;
    }

    const cos = Math.cos(this.pitch);
    this.direction.set(Math.sin(this.yaw) * cos, Math.sin(this.pitch), Math.cos(this.yaw) * cos);
    this.swing.setFromUnitVectors(forward, this.direction)
      .premultiply(this.headWorld).multiply(this.headWorld.invert());
    // Share a single world-space swing, converting it into each updated parent
    // frame from the chest up. Each percentage applies to the *full* angle.
    for (const { joint, weight, pose } of this.joints) {
      pose.copy(joint.quaternion);
      joint.parent!.getWorldQuaternion(this.parentWorld);
      this.part.identity().slerp(this.swing, weight)
        .multiply(this.parentWorld).premultiply(this.parentWorld.invert());
      joint.quaternion.premultiply(this.part).normalize();
    }
    this.applied = true;
  }
}
