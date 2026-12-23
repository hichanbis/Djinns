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
  'arrivee': { position: [-1.22, 2.77, 6.05], target: [0.8, 1.67, -1.55], fov: 48, drift: [-0.23, 0.16, 0.5] },
  'halte': { position: [-0.35, 2.85, -0.38], target: [0.84, 1.72, -8.5], fov: 47, drift: [-0.18, 0.12, -0.28] },
  'souffle': { position: [-0.5, 1.76, -9.5], target: [1.35, 1.99, -8.5], fov: 42 },
  'arbre': { position: [-5.64, 1.71, -5.34], target: [-2.55, 1.13, -9.62], fov: 44, drift: [0.12, 0, -0.15] },
  'freres': { position: [-3.45, 1.76, -11.4], target: [-0.34, 1.16, -9.89], fov: 44, drift: [-0.11, 0.03, -0.07] },
  'bourse': { position: [0.21, 1.28, -8.73], target: [-0.82, 0.91, -9.13], fov: 34 },
  'cassim': { position: [-1.65, 1.58, -9.64], target: [-0.03, 1.38, -10.27], fov: 39 },
  'longe': { position: [-2.56, 1.55, -11.73], target: [-0.4, 1.09, -9.83], fov: 39 },
  'passage': { position: [-2.17, 1.31, -10.88], target: [-0.36, 1.04, -9.92], fov: 34 },
  'bala': { position: [-1.42, 1.91, -6.68], target: [-0.33, 1.53, -11.76], fov: 43 },
  'oreille': { position: [-0.32, 2.15, -9.65], target: [1.35, 2.01, -8.5], fov: 36 },
  'mahdi': { position: [-0.60, 1.64, -11.09], target: [-0.83, 1.33, -9.22], fov: 37, drift: [-0.05, 0.025, -0.1] },
  'embuscade': { position: [-2.45, 2.19, -7.15], target: [1.0, 1.04, -9.86], fov: 48 },
  'lame': { position: [0.64, 1.12, -9.68], target: [2.28, 1.14, -11.69], fov: 43 },
  'protection': { position: [-0.27, 1.65, -13.49], target: [-0.46, 1.02, -10.02], fov: 37 },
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
    mounts: readonly [THREE.Group, THREE.Group], purse: THREE.Object3D, mahdiHead?: THREE.Vector3,
  ): string {
    let key: keyof typeof shots = beatShots[beat];
    if (beat === 'arrival') key = time >= 4.49 ? 'souffle' : time >= 2.06 ? 'halte' : 'arrivee';
    if (beat === 'ridge' && time < 0.58) key = 'passage';
    const cut = key !== this.shot;
    if (cut) {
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
    if (key === 'mahdi' && mahdiHead) {
      // Smooth the close-up across both lines without following every nod.
      this.anchor.lerp(mahdiHead, cut ? 1 : 1 - Math.exp(-5 * dt));
      this.target.copy(this.anchor);
      this.target.y -= 0.045;
      this.position.z -= 0.24;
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
    const portraitDolly = key === 'lame' ? 0.12 : key === 'halte' ? 0.84 : 0.54;
    this.position.sub(this.target).multiplyScalar(1 + portrait * portraitDolly).add(this.target);
    if (key === 'arrivee') {
      this.target.x -= portrait * 1.12;
      this.position.x += portrait * 0.22;
    }
    if (key === 'halte') this.target.x += 0.28 + portrait * 0.47;
    if (key === 'bala') this.target.x -= portrait * 0.6;
    this.position.x += dx * motion;
    this.position.y += dy * motion + portrait * 0.22;
    this.position.z += dz * motion;

    const transition = key === 'combat' && !this.reducedMotion ? smoothstep(progress, 0, 1) : 1;
    this.camera.position.copy(this.from).lerp(this.position, transition);
    if (key === 'combat') {
      // Arc around the brothers rather than crossing their positions.
      this.camera.position.x -= 2.45 * Math.sin(Math.PI * transition);
    }
    this.aim.copy(this.fromAim).lerp(this.target, transition);
    this.camera.lookAt(this.aim);
    const portraitFov = key === 'halte' ? 19 : key === 'arrivee' ? 15 : key === 'bala' ? 12 : 7;
    const focalLength = key === 'bourse' ? 56 : key === 'mahdi' || key === 'cassim' ? 50 : 0;
    const fov = focalLength
      ? THREE.MathUtils.radToDeg(2 * Math.atan(this.camera.getFilmHeight() / (2 * focalLength)))
      : lerp(this.fromFov, shot.fov + portrait * portraitFov, transition);
    if (Math.abs(fov - this.camera.fov) > 0.005) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    return key;
  }
}
