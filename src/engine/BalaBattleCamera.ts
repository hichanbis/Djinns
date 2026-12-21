import * as THREE from 'three';

export interface BattleCameraBeat {
  origin: THREE.Vector3;
  actor: THREE.Vector3;
  target: THREE.Vector3;
  progress: number;
  impact: number;
  kind: 'attack' | 'ability' | 'guard' | 'heal';
  player: boolean;
}

const { lerp, smoothstep } = THREE.MathUtils;

export class BalaBattleCamera {
  private readonly center = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();
  private readonly positionGoal = new THREE.Vector3();
  private readonly aimGoal = new THREE.Vector3();
  private readonly contact = new THREE.Vector3();
  private aspect = 0;

  constructor(private readonly camera: THREE.PerspectiveCamera, private readonly reducedMotion: boolean) {}

  public reset(center: THREE.Vector3): void {
    this.center.copy(center);
    this.aspect = 0;
    this.update(0, null);
  }

  public update(dt: number, beat: BattleCameraBeat | null, commandTarget?: THREE.Vector3): void {
    const aspect = this.camera.aspect;
    const portrait = 1 - smoothstep(aspect, 0.52, 1.42);
    const wide = 1 - portrait;
    const framingFov = lerp(50, 59, portrait);
    if (this.camera.fov !== framingFov) {
      this.camera.fov = framingFov;
      this.camera.updateProjectionMatrix();
    }
    const horizontalFrustum = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * aspect;
    this.frameAction(beat, portrait, wide, horizontalFrustum);
    if (!beat && commandTarget) {
      // Follow the target along its line without losing the other fighters.
      const lead = (commandTarget.z - this.center.z) * lerp(0.13, 0.08, portrait);
      this.aimGoal.z += lead;
      this.positionGoal.z += lead;
    }

    const resized = aspect !== this.aspect;
    const response = beat ? 13 : 10;
    const blend = resized || this.reducedMotion ? 1 : 1 - Math.exp(-response * Math.min(dt, 0.1));
    this.aspect = aspect;
    this.camera.position.lerp(this.positionGoal, blend);
    this.aim.lerp(this.aimGoal, blend);
    this.camera.lookAt(this.aim);
  }

  private frameAction(beat: BattleCameraBeat | null, portrait: number, wide: number, horizontalFrustum: number): void {
    // Keep an oblique view across the two rows for the entire command phase.
    let angle = -0.60;
    let distance = (5.7 + 4.8 * portrait) * Math.max(1, (0.54 / this.camera.aspect) ** 0.82);
    let height = lerp(2.44, 3.64, portrait);
    this.aimGoal.copy(this.center);
    this.aimGoal.x += 0.08;
    this.aimGoal.y += lerp(0.77, 0.86, portrait);
    this.aimGoal.z += 0.1;

    if (beat && !this.reducedMotion) {
      const { progress, impact, actor, target, origin, kind, player } = beat;
      const strike = kind === 'attack' || kind === 'ability';
      const anticipation = smoothstep(progress, 0.02, impact * 0.58);
      const release = 1 - smoothstep(progress, impact + 0.1, 0.98);
      const weight = anticipation * release * lerp(0.29, strike ? 0.86 : 0.52, wide);

      if (strike) {
        // Lead the attacker during the step and settle the cut on the point of contact.
        const closing = smoothstep(progress, impact * 0.24, impact + 0.06);
        this.contact.copy(actor).lerp(target, lerp(0.23, 0.53, closing));
        this.contact.y += 0.94;
        const span = Math.hypot(actor.x - target.x, actor.z - target.z);
        const recoil = smoothstep(progress, impact, impact + 0.055)
          * (1 - smoothstep(progress, impact + 0.08, impact + 0.21));
        const ability = kind === 'ability';
        const closeDistance = 3.12 + Math.max(0, span - 1.08) * 0.48 + portrait * 2.45;
        distance = lerp(distance, closeDistance - (ability ? 0.27 : 0) + recoil * 0.17, weight);
        angle = lerp(angle, player ? (ability ? -0.48 : -0.38) : -0.29, weight * wide);
        height = lerp(height, lerp(1.40, 1.13, closing) + portrait * 1.05, weight);
      } else {
        this.contact.copy(origin).lerp(target, kind === 'heal' ? 0.55 : 0);
        this.contact.y += 0.94;
        distance = lerp(distance, 4.02 + portrait * 3.2, weight);
        height = lerp(height, 1.48 + portrait, weight);
      }

      this.aimGoal.lerp(this.contact, weight);
    }

    const side = Math.sin(angle);
    const forward = Math.cos(angle);
    if (beat && !this.reducedMotion && this.camera.aspect < 1.45) {
      distance = Math.max(distance,
        this.distanceFor(beat.actor, side, forward, horizontalFrustum),
        this.distanceFor(beat.target, side, forward, horizontalFrustum),
      );
    }
    this.positionGoal.set(
      this.aimGoal.x + side * distance,
      this.center.y + height,
      this.aimGoal.z + forward * distance,
    );
  }

  private distanceFor(point: THREE.Vector3, side: number, forward: number, horizontalFrustum: number): number {
    const dx = point.x - this.aimGoal.x;
    const dz = point.z - this.aimGoal.z;
    const width = Math.abs(dx * forward - dz * side) + 0.54;
    return width / (horizontalFrustum * 0.92) + dx * side + dz * forward + 0.12;
  }
}
