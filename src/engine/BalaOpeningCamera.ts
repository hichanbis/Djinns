import * as THREE from 'three';
import type { Scene11Beat } from '../core/exploration/opening';

type Point = readonly [number, number, number];

interface Shot {
  position: Point;
  target: Point;
  fov: number;
  focalLength?: number;
}

// Locked-off JRPG cinematic cuts with clean shot/reverse-shot coverage and minimal camera drift.
const shots = {
  'halte': { position: [-0.35, 2.85, -0.38], target: [0.84, 1.72, -8.5], fov: 47 },
  'arbre': { position: [-4.6, 1.65, -6.4], target: [-1.85, 1.18, -9.6], fov: 42 },
  'mahdi-plan': { position: [0.35, 1.48, -8.45], target: [-0.73, 1.32, -9.63], fov: 38, focalLength: 50 },
  'freres': { position: [-3.45, 1.76, -11.4], target: [-0.34, 1.16, -9.89], fov: 44 },
  'cassim': { position: [-1.65, 1.58, -9.64], target: [-0.03, 1.38, -10.27], fov: 39, focalLength: 50 },
  'cassim-large': { position: [-2.35, 1.68, -11.2], target: [0.1, 1.24, -10.1], fov: 43 },
  'longe': { position: [-2.56, 1.55, -11.73], target: [-0.4, 1.09, -9.83], fov: 39 },
  'passage': { position: [-2.17, 1.31, -10.88], target: [-0.36, 1.04, -9.92], fov: 34, focalLength: 56 },
  'bala': { position: [-1.42, 1.91, -6.68], target: [-0.33, 1.53, -11.76], fov: 43 },
  'oreille': { position: [-0.32, 2.15, -9.65], target: [1.35, 2.01, -8.5], fov: 36, focalLength: 56 },
  'mahdi': { position: [-0.60, 1.64, -11.09], target: [-0.83, 1.33, -9.22], fov: 37, focalLength: 50 },
  'capitaine-arrive': { position: [-0.15, 1.66, -9.15], target: [2.1, 1.25, -12.1], fov: 44 },
  'second-flanc': { position: [-2.2, 1.78, -10.8], target: [0.55, 1.18, -8.2], fov: 45 },
  'lame': { position: [0.64, 1.18, -9.68], target: [2.26, 1.16, -11.74], fov: 42 },
  'degaine': { position: [1.35, 1.46, -9.55], target: [0.18, 1.18, -10.35], fov: 38, focalLength: 50 },
  'cassim-garde': { position: [1.22, 1.54, -9.65], target: [0.15, 1.28, -10.35], fov: 38, focalLength: 50 },
  'combat': { position: [-3.75, 3.05, -5.8], target: [0.64, 1.04, -9.65], fov: 48 },
} satisfies Record<string, Shot>;

const beatShots = {
  halt: 'halte',
  return: 'arbre',
  relief: 'mahdi-plan',
  banter: 'freres',
  principle: 'cassim',
  debt: 'cassim',
  'remount-order': 'cassim-large',
  'offer-rein': 'longe',
  'dry-reply': 'mahdi-plan',
  ridge: 'bala',
  'new-city': 'bala',
  gravel: 'oreille',
  'fresh-start': 'mahdi',
  offscreen: 'mahdi',
  flank: 'capitaine-arrive',
  'captain-draw': 'lame',
  demand: 'lame',
  'draw-blade': 'degaine',
  warning: 'cassim-garde',
  'battle-transition': 'combat',
} as const satisfies Record<Scene11Beat, keyof typeof shots>;

export class BalaOpeningCamera {
  public readonly aim = new THREE.Vector3();
  private readonly position = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly anchor = new THREE.Vector3();
  private shot: keyof typeof shots | null = null;

  constructor(private readonly camera: THREE.PerspectiveCamera, _reducedMotion: boolean) {}

  public update(
    beat: Scene11Beat, time: number, progress: number, dt: number,
    mounts: readonly [THREE.Group, THREE.Group], _purse: THREE.Object3D, mahdiHead?: THREE.Vector3,
  ): string {
    let key: keyof typeof shots = beatShots[beat];
    if (beat === 'ridge' && time < 0.42) key = 'passage';
    if (beat === 'flank' && progress >= 0.48) key = 'second-flanc';
    const cut = key !== this.shot;
    if (cut) this.shot = key;

    const shot: Shot = shots[key];
    const { smoothstep } = THREE.MathUtils;
    const portrait = 1 - smoothstep(this.camera.aspect, 0.54, 1.46);

    this.target.set(...shot.target);
    this.position.set(...shot.position);

    if (key === 'mahdi' && mahdiHead) {
      this.anchor.lerp(mahdiHead, cut ? 1 : 1 - Math.exp(-5 * dt));
      this.target.copy(this.anchor);
      this.target.y -= 0.045;
      this.position.z -= 0.24;
    }
    if (key === 'oreille') {
      const feature = mounts[0].getObjectByName('head_06');
      if (feature) {
        feature.getWorldPosition(this.anchor);
        this.position.sub(this.target).add(this.anchor);
        this.target.copy(this.anchor);
      }
    }

    const portraitDolly = key === 'lame' ? 0.12 : key === 'halte' ? 0.84 : 0.50;
    this.position.sub(this.target).multiplyScalar(1 + portrait * portraitDolly).add(this.target);
    if (key === 'halte') this.target.x += 0.28 + portrait * 0.47;
    if (key === 'bala') this.target.x -= portrait * 0.6;
    this.position.y += portrait * 0.22;

    // Crisp hard cuts between every shot.
    this.camera.position.copy(this.position);
    this.aim.copy(this.target);
    this.camera.lookAt(this.aim);
    this.camera.focus = shot.focalLength ? this.position.distanceTo(this.aim) : 0;

    const portraitFov = key === 'halte' ? 19 : key === 'bala' ? 12 : 7;
    const fov = shot.focalLength
      ? THREE.MathUtils.radToDeg(2 * Math.atan(this.camera.getFilmHeight() / (2 * shot.focalLength)))
      : shot.fov + portrait * portraitFov;
    if (Math.abs(fov - this.camera.fov) > 0.005) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    return key;
  }
}
