import * as THREE from 'three';
import type { Scene11Beat } from '../core/exploration/opening';

type Point = readonly [number, number, number];

interface Shot {
  position: Point;
  target: Point;
  fov: number;
  drift?: Point;
}

const shots = {
  'arrivee': { position: [-5.45, 1.18, 0.55], target: [0.8, 1.67, -0.5], fov: 50, drift: [-0.25, 0.13, 0.68] },
  'halte': { position: [-4.6, 2.29, -1.4], target: [1.01, 1.49, -8.1], fov: 52, drift: [0.2, 0.06, -0.4] },
  'souffle': { position: [-0.5, 1.76, -9.5], target: [1.35, 1.99, -8.5], fov: 42 },
  'arbre': { position: [-5.64, 1.71, -5.34], target: [-2.55, 1.13, -9.62], fov: 44, drift: [0.12, 0, -0.15] },
  'freres': { position: [-3.45, 1.76, -11.4], target: [-0.34, 1.16, -9.89], fov: 44, drift: [-0.11, 0.03, -0.07] },
  'bourse': { position: [0.48, 1.22, -9.03], target: [-0.82, 0.91, -9.13], fov: 34 },
  'cassim': { position: [-1.47, 1.56, -8.8], target: [-0.03, 1.38, -10.27], fov: 39 },
  'longe': { position: [-2.56, 1.55, -11.73], target: [-0.4, 1.09, -9.83], fov: 39 },
  'passage': { position: [-2.17, 1.31, -10.88], target: [-0.36, 1.04, -9.92], fov: 34 },
  'bala': { position: [-1.22, 1.81, -7.18], target: [-0.25, 1.39, -11.9], fov: 44 },
  'oreille': { position: [-0.32, 2.15, -9.65], target: [1.35, 2.01, -8.5], fov: 36 },
  'mahdi': { position: [0.53, 1.56, -10.88], target: [-0.83, 1.33, -9.22], fov: 37, drift: [-0.05, 0.025, -0.1] },
  'embuscade': { position: [-2.45, 2.19, -7.15], target: [1.0, 1.04, -9.86], fov: 48 },
  'lame': { position: [0.64, 1.12, -9.68], target: [2.28, 1.14, -11.69], fov: 43 },
  'protection': { position: [-2.78, 1.72, -11.87], target: [-0.36, 1.07, -9.93], fov: 43 },
  'combat': { position: [-3.75, 3.05, -5.8], target: [0.64, 1.04, -9.65], fov: 48 },
} satisfies Record<string, Shot>;

const beatShots = {
  arrival: 'arrivee',
  return: 'arbre',
  relief: 'freres',
  banter: 'freres',
  purse: 'bourse',
  principle: 'cassim',
  'offer-rein': 'longe',
  debt: 'longe',
  'dry-reply': 'freres',
  ridge: 'bala',
  'new-city': 'bala',
  gravel: 'oreille',
  'fresh-start': 'mahdi',
  offscreen: 'mahdi',
  flank: 'embuscade',
  'captain-draw': 'lame',
  demand: 'lame',
  protect: 'protection',
  warning: 'protection',
  'battle-reframe': 'combat',
} as const satisfies Record<Scene11Beat, keyof typeof shots>;

export class BalaOpeningCamera {
  public readonly aim = new THREE.Vector3();
  private readonly position = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly from = new THREE.Vector3();
  private readonly fromAim = new THREE.Vector3();
  private readonly anchor = new THREE.Vector3();
  private shot: keyof typeof shots | null = null;
  private fromFov = 45;
  private elapsed = 0;

  constructor(private readonly camera: THREE.PerspectiveCamera, private readonly reducedMotion: boolean) {}

  public update(
    beat: Scene11Beat, time: number, progress: number, dt: number,
    mounts: readonly [THREE.Group, THREE.Group], purse: THREE.Object3D,
  ): string {
    let key: keyof typeof shots = beatShots[beat];
    if (beat === 'arrival') key = time >= 4.49 ? 'souffle' : time >= 2.06 ? 'halte' : 'arrivee';
    if (beat === 'ridge' && time < 0.58) key = 'passage';
    if (key !== this.shot) {
      this.shot = key;
      this.elapsed = 0;
      this.from.copy(this.camera.position);
      this.fromAim.copy(this.aim);
      this.fromFov = this.camera.fov;
    }

    const shot: Shot = shots[key];
    const { lerp, smoothstep } = THREE.MathUtils;
    const portrait = 1 - smoothstep(this.camera.aspect, 0.54, 1.46);
    this.elapsed += dt;
    const motion = this.reducedMotion ? 0 : smoothstep(this.elapsed, 0, 3.25);
    const [dx, dy, dz] = shot.drift ?? [0, 0, 0];
    this.target.set(...shot.target);
    this.position.set(...shot.position);
    if (key === 'arrivee') {
      this.anchor.copy(mounts[0].position).lerp(mounts[1].position, 0.5);
      this.anchor.y += 1.72;
      this.anchor.z -= 0.48;
      this.position.sub(this.target).add(this.anchor);
      this.target.copy(this.anchor);
    }
    if (key === 'bourse') {
      purse.getWorldPosition(this.anchor);
      this.anchor.y -= 0.085;
      this.position.sub(this.target).add(this.anchor);
      this.target.copy(this.anchor);
    }
    if (key === 'oreille' || key === 'souffle') {
      const feature = mounts[0].getObjectByName(key === 'oreille' ? 'head_06' : 'head');
      if (feature) {
        feature.getWorldPosition(this.anchor);
        this.position.sub(this.target).add(this.anchor);
        this.target.copy(this.anchor);
      }
    }
    // At the draw, pulling the lens back on portrait crosses the retainer’s axe.
    const portraitDolly = key === 'lame' ? 0.12 : 0.54;
    this.position.sub(this.target).multiplyScalar(1 + portrait * portraitDolly).add(this.target);
    this.position.x += dx * motion;
    this.position.y += dy * motion + portrait * 0.22;
    this.position.z += dz * motion;

    const transition = key === 'combat' && !this.reducedMotion ? smoothstep(progress, 0, 1) : 1;
    this.camera.position.copy(this.from).lerp(this.position, transition);
    this.aim.copy(this.fromAim).lerp(this.target, transition);
    this.camera.lookAt(this.aim);
    const fov = lerp(this.fromFov, shot.fov + portrait * 7, transition);
    if (Math.abs(fov - this.camera.fov) > 0.005) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    return key;
  }
}
