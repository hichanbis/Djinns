import * as THREE from 'three';

export interface BattleCameraBeat {
  origin: THREE.Vector3;
  actor: THREE.Vector3;
  target: THREE.Vector3;
  progress: number;
  impact: number;
  kind: 'attack' | 'ability' | 'guard' | 'heal' | 'item' | 'throw';
  player: boolean;
  calame?: boolean;
}

const { lerp, smoothstep } = THREE.MathUtils;

export class BalaBattleCamera {
  private readonly center = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();
  private readonly positionGoal = new THREE.Vector3();
  private readonly aimGoal = new THREE.Vector3();
  private readonly contact = new THREE.Vector3();
  private readonly axis = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly sight = new THREE.Vector3();
  private readonly obstruction = new THREE.Vector3();
  private aspect = 0;
  private insert = false;
  private windup = false;
  private participants: readonly THREE.Vector3[] = [];

  constructor(private readonly camera: THREE.PerspectiveCamera, private readonly reducedMotion: boolean) {}

  public reset(center: THREE.Vector3, participants: readonly THREE.Vector3[] = []): void {
    this.participants = participants;
    this.insert = false;
    this.windup = false;
    this.center.copy(center);
    this.aspect = 0;
    this.update(0, null);
  }

  public update(dt: number, beat: BattleCameraBeat | null, commandTarget?: THREE.Vector3, active?: THREE.Vector3): void {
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
    if (!beat && commandTarget && active) {
      // The active shoulder sits left of the sight line, the chosen target to the right.
      this.axis.subVectors(commandTarget, active).setY(0).normalize();
      this.right.crossVectors(this.axis, THREE.Object3D.DEFAULT_UP);
      const back = lerp(1.74, 3.05, portrait);
      const side = lerp(1.62, 0.88, portrait);
      this.positionGoal.copy(active).addScaledVector(this.axis, -back).addScaledVector(this.right, side);
      this.positionGoal.y += lerp(1.54, 2.15, portrait);
      this.aimGoal.copy(active).lerp(commandTarget, 0.38);
      this.aimGoal.y += 1.06;
    }

    // Cassim strikes with the far hand. Cut to the other side for the
    // thrust, staying inside the opposite row rather than flying through it.
    const pitch = beat?.kind === 'throw' && !this.reducedMotion;
    const insert = pitch || !!beat?.calame && !this.reducedMotion && beat.progress >= beat.impact - 0.19
      && beat.progress < beat.impact + 0.15;
    const windup = pitch && beat.progress < .42;
    if (windup) {
      // See the left palm and the raised knee from the target's side.
      this.axis.subVectors(beat.target, beat.actor).setY(0).normalize();
      this.right.crossVectors(this.axis, THREE.Object3D.DEFAULT_UP);
      this.aimGoal.copy(beat.actor);
      this.aimGoal.y += .94;
      const back = 1.78 + portrait * .72 - .16 * smoothstep(beat.progress, 0, .42);
      const orbit = smoothstep(beat.progress, 0, .42);
      this.positionGoal.copy(this.aimGoal).addScaledVector(this.axis, back * (1 - .38 * orbit))
        .addScaledVector(this.right, -back * (1 + .21 * orbit));
      this.positionGoal.x = Math.max(this.positionGoal.x, beat.actor.x + 1.15);
      this.positionGoal.y += .2;
    } else if (pitch) {
      // Cut on the stride. Let the projectile cross the full width of the shot.
      const follow = smoothstep(beat.progress, beat.impact - .135, beat.impact + .015)
        * (1 - smoothstep(beat.progress, beat.impact + .025, .94));
      this.aimGoal.copy(beat.actor).lerp(beat.target, .5 + .064 * follow);
      this.aimGoal.y += .92 + .08 * follow;
      const span = beat.actor.distanceTo(beat.target);
      const distance = Math.max(3.35, (span / 2 + .76) / horizontalFrustum);
      this.positionGoal.copy(this.aimGoal);
      this.positionGoal.x += .12;
      this.positionGoal.z += (distance + Math.abs(beat.target.z - beat.actor.z) * .44) * (1 - .095 * follow);
      this.positionGoal.y += .24 + portrait * .85;
      this.clearForeground(beat.actor, beat.target);
    } else if (insert) {
      this.axis.subVectors(beat.target, beat.actor).setY(0).normalize();
      this.right.crossVectors(this.axis, THREE.Object3D.DEFAULT_UP);
      this.aimGoal.copy(beat.actor).lerp(beat.target, 0.53);
      this.aimGoal.y += 1.31;
      this.positionGoal.copy(this.aimGoal).addScaledVector(this.right, -2.03 - portrait * 0.65);
      this.positionGoal.y += 0.30;
    } else {
      const subject = beat?.actor ?? active;
      const focus = beat?.target ?? commandTarget;
      if (subject && focus) this.clearForeground(subject, focus);
    }
    const resized = aspect !== this.aspect || this.insert !== insert || this.windup !== windup;
    this.windup = windup;
    this.insert = insert;
    const response = beat ? 13 : 10;
    const blend = resized || this.reducedMotion ? 1 : 1 - Math.exp(-response * Math.min(dt, 0.1));
    this.aspect = aspect;
    this.camera.position.lerp(this.positionGoal, blend);
    this.aim.lerp(this.aimGoal, blend);
    this.camera.lookAt(this.aim);
    if (beat && !this.reducedMotion && (beat.kind === 'attack' || beat.kind === 'ability' || pitch)) {
      const age = beat.progress - beat.impact;
      if (age >= 0 && age < 0.083) {
        const envelope = (1 - age / 0.083) ** 2;
        this.camera.rotateZ(0.009 * envelope * Math.cos(age * 156));
        this.camera.rotateX(0.006 * envelope * Math.sin(age * 185));
      }
    }
  }

  /** Lift the shot over intervening silhouettes without hiding actors. */
  private clearForeground(actor: THREE.Vector3, target: THREE.Vector3): void {
    let lift = 0;
    for (const extra of this.participants) {
      if (extra === actor || extra === target) continue;
      lift = Math.max(lift, this.clearanceLift(extra, actor), this.clearanceLift(extra, target));
    }
    this.positionGoal.y += lift;
  }

  private clearanceLift(extra: THREE.Vector3, subject: THREE.Vector3): number {
    this.sight.subVectors(subject, this.positionGoal).setY(0);
    this.obstruction.subVectors(extra, this.positionGoal).setY(0);
    const depth = this.obstruction.dot(this.sight) / Math.max(this.sight.lengthSq(), 0.001);
    if (depth <= 0 || depth >= 1) return 0;
    const distance = this.obstruction.addScaledVector(this.sight, -depth).length();
    const weight = (1 - smoothstep(distance, 0.35, 0.95)) * smoothstep(depth, 0, 0.15)
      * (1 - smoothstep(depth, 0.82, 1));
    const height = lerp(this.positionGoal.y, subject.y + 1.05, depth);
    return weight * THREE.MathUtils.clamp((extra.y + 1.90 - height) / (1 - depth), 0, 2.4);
  }

  private frameAction(beat: BattleCameraBeat | null, portrait: number, wide: number, horizontalFrustum: number): void {
    // Overview between beats and for reduced-motion action shots.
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
        this.contact.copy(origin).lerp(target, kind === 'heal' || kind === 'item' ? 0.55 : 0);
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
