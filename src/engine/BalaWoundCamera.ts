import * as THREE from 'three';
import type { Scene12Beat } from '../core/exploration/opening';
import type { Actor } from './DesertScene';
import { balaGate } from './BalaSkyline';
import type { BalaWoundActing } from './BalaWoundActing';
import type { BalaWoundJourney } from './BalaWoundJourney';
import type { BalaWoundRetreat } from './BalaWoundRetreat';

type Point = readonly [number, number, number];

export class BalaWoundCamera {
  private readonly aim = new THREE.Vector3();
  private readonly lens = new THREE.Vector3();
  private readonly anchor = new THREE.Vector3();
  private readonly second = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private shot = '';
  private fov = 43;
  private portrait = 0;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly cassim: Actor,
    private readonly mahdi: Actor,
    private readonly rescue: BalaWoundActing,
    private readonly flight: BalaWoundRetreat,
    private readonly journey: BalaWoundJourney,
    private readonly reducedMotion: boolean,
  ) {}

  public update(beat: Scene12Beat, time: number, progress: number, dt: number): string {
    const { camera, flight, journey, mahdi, cassim } = this;
    const { lerp } = THREE.MathUtils;
    this.portrait = 1 - THREE.MathUtils.smoothstep(camera.aspect, 0.53, 1.53);
    const movement = this.reducedMotion ? 0 : progress;
    let shot: string = beat;

    switch (beat) {
      case 'retreat':
        if (progress < 0.56) {
          shot = 'decrochage';
          this.anchor.copy(cassim.root.position).lerp(flight.fleeAim, 0.47);
          this.anchor.y += 1.05;
          this.frame(this.anchor, [-4.35, 1.16, 5.85], 49, 0.55);
        } else {
          shot = 'montures-fuyards';
          flight.mountingMark(this.anchor).add(this.second.set(lerp(-0.25, -0.62, this.portrait), 1.30, 0));
          this.frame(this.anchor, [-0.52 + 0.20 * movement, 0.35, 4.75], 47, 0.48);
        }
        break;
      case 'purse':
        shot = 'bourse-volee';
        flight.purse.getWorldPosition(this.anchor);
        const heading = flight.purseHeading;
        this.frame(this.anchor, [
          Math.cos(heading) * 1.90 - Math.sin(heading) * 0.72,
          0.27,
          -Math.sin(heading) * 1.90 - Math.cos(heading) * 0.72,
        ], 40, 0.24);
        break;
      case 'stumble':
        shot = time < 0.54 ? 'poursuite-interrompue' : 'genou-au-sol';
        this.anchor.copy(mahdi.root.position).lerp(cassim.root.position, time < 0.54 ? 0.59 : 0.36);
        if (time < 0.54) {
          this.anchor.x = lerp(this.anchor.x, flight.fleeAim.x, 0.30);
          this.anchor.z = lerp(this.anchor.z, flight.fleeAim.z, 0.16);
          this.anchor.y += 1.22;
          this.frame(this.anchor, [-1.95, 0.72, 4.15], 49, 0.60);
        } else {
          this.anchor.y += 0.69;
          this.frame(this.anchor, [lerp(1.54, 1.84, this.portrait), 0.53, lerp(1.66, 0.12, this.portrait)], 46, 0.56);
        }
        break;
      case 'reveal':
        if (progress < 0.46) {
          shot = 'cassim-s-accroupit';
          this.groundPair(0.82, [lerp(1.62, 1.84, this.portrait), 0.49, lerp(1.55, 0.11, this.portrait)], 43);
        } else {
          shot = 'entaille';
          this.rescue.woundPoint(this.anchor);
          const heading = mahdi.root.rotation.y;
          const across = lerp(0.36, 0.30, this.portrait);
          this.frame(this.anchor, [
            Math.sin(heading) * 0.83 - Math.cos(heading) * across,
            0.12,
            Math.cos(heading) * 0.83 + Math.sin(heading) * across,
          ], 36 + 6 * this.portrait, 0.19);
        }
        break;
      case 'burn':
        shot = 'brulure';
        this.head(mahdi, this.anchor);
        this.anchor.y -= 0.18;
        this.frame(this.anchor, [1.7, 0.17, 0.86], 40, 0.25);
        break;
      case 'catch':
      case 'venom':
        shot = 'soutien-au-sol';
        this.groundPair(0.73, [1.83, 0.56, lerp(1.04, 0.10, this.portrait)], 44);
        break;
      case 'cord':
      case 'apology':
        shot = 'cordon';
        this.head(mahdi, this.anchor);
        this.anchor.y -= 0.21;
        if (this.rescue.cordHand) this.anchor.lerp(this.rescue.cordHand, 0.37);
        this.frame(this.anchor, [1.54, 0.28, 1.15], 42, 0.27);
        break;
      case 'support':
        shot = 'vers-la-selle';
        this.groundPair(0.79 + progress * 0.22, [lerp(-3.02, -2.15, this.portrait), 0.62, 0.68], 47);
        break;
      case 'mount':
        if (progress < 0.43) {
          shot = 'etrier';
          // Look past Cassim's shoulder, along the line of the supporting leg.
          this.anchor.copy(journey.mountFoot);
          this.anchor.y += 1.15 + 0.48 * THREE.MathUtils.smoothstep(progress, 0.22, 0.36);
          this.frame(this.anchor, [-2.18, 0.28, 1.92], 48, 0.56);
          break;
        }
        shot = 'mise-en-selle';
        this.anchor.copy(journey.mount.position).lerp(mahdi.root.getWorldPosition(this.second), 0.52);
        this.anchor.y = journey.mount.position.y + 1.58;
        this.frame(this.anchor, [-3.40, 0.34, -0.57], 47, 0.48);
        break;
      case 'bala':
        shot = 'tiens-toi-a-moi';
        journey.armContact(this.anchor);
        // Frame the grasp on the riders’ right, above the subtitle panel.
        this.mountAxes();
        this.aim.copy(this.anchor);
        this.aim.y -= 0.12;
        // The spare camel stands alongside. Move forward instead of backing into its head.
        this.lens.copy(this.aim).addScaledVector(this.side, lerp(1.98, 1.65, this.portrait))
          .addScaledVector(this.forward, lerp(0.82, 1.35, this.portrait));
        this.lens.y += 0.26;
        this.fov = 42 + 7 * this.portrait;
        break;
      case 'departure':
        shot = 'piste-de-bala';
        this.anchor.copy(journey.mount.position);
        this.anchor.y += 1.54;
        this.lens.copy(this.anchor).add(this.second.set(lerp(-2.8, -2.02, this.portrait), 1.08, lerp(4.7, 8.15, this.portrait)));
        this.frameAlongRoad(5.2, 0.16);
        this.fov = 46 + this.portrait * 10;
        break;
      case 'crest':
        this.anchor.copy(journey.mount.position);
        this.mountAxes();
        if (progress < 0.55) {
          shot = 'vers-la-crete';
          this.lens.copy(this.anchor).addScaledVector(this.side, 4.65 + this.portrait * 2.8).addScaledVector(this.forward, 1.34);
          this.lens.y += 2.04;
          this.aim.copy(this.anchor).add(this.second.set(0, 1.42, 0));
          this.fov = 44 + this.portrait * 9;
        } else {
          shot = 'remparts-de-bala';
          this.lens.copy(this.anchor).add(this.second.set(lerp(-1.8, -0.78, this.portrait), 2.80, lerp(7.5, 10.1, this.portrait)));
          this.frameAlongRoad(11.8, 2.3);
          this.fov = 43 + this.portrait * 9;
        }
        break;
      case 'hand':
        shot = 'main-retenue';
        journey.armContact(this.anchor);
        this.mountAxes();
        this.lens.copy(this.anchor).addScaledVector(this.side, 1.18 + this.portrait * 0.42)
          .addScaledVector(this.forward, 0.44);
        this.lens.y += 0.22;
        this.aim.copy(this.anchor);
        this.fov = 37 + this.portrait * 8;
        break;
    }

    const focalLength = shot === 'entaille' ? 65 : shot === 'main-retenue' ? 52
      : shot === 'brulure' || shot === 'cordon' ? 50 : 0;
    if (focalLength) {
      this.fov = THREE.MathUtils.radToDeg(2 * Math.atan(camera.getFilmHeight() / (2 * focalLength)));
      if (shot === 'main-retenue') this.lens.sub(this.aim).multiplyScalar(1.19).add(this.aim);
    }
    const blend = shot !== this.shot || this.reducedMotion ? 1 : 1 - Math.exp(-13 * dt);
    this.shot = shot;
    camera.position.lerp(this.lens, blend);
    camera.lookAt(this.aim);
    if (camera.fov !== this.fov) {
      camera.fov = this.fov;
      camera.updateProjectionMatrix();
    }
    return shot;
  }

  private frameAlongRoad(distance: number, height: number): void {
    // Keep the riders composed against the horizon independently of where
    // the city sits along the route.
    this.aim.copy(balaGate).sub(this.anchor).setY(0).setLength(distance).add(this.anchor);
    this.aim.y += height;
  }

  private frame(target: THREE.Vector3, offset: Point, fov: number, pullBack: number): void {
    this.aim.copy(target);
    this.lens.set(...offset).multiplyScalar(1 + this.portrait * pullBack).add(target);
    this.fov = fov + this.portrait * 7;
  }

  private groundPair(height: number, offset: Point, fov: number): void {
    this.anchor.copy(this.mahdi.root.position).lerp(this.cassim.root.position, 0.48);
    this.anchor.y += height;
    this.frame(this.anchor, offset, fov, 0.60);
  }

  private head(actor: Actor, target: THREE.Vector3): void {
    const bone = actor.root.getObjectByName('mixamorigHead');
    if (bone) bone.getWorldPosition(target).add(this.second.set(0, 0.14, 0));
    else target.copy(actor.root.position).add(this.second.set(0, 1.25, 0));
  }

  private mountAxes(): void {
    this.forward.set(0, 0, 1).applyQuaternion(this.journey.mount.quaternion).setY(0).normalize();
    this.side.set(-this.forward.z, 0, this.forward.x);
  }
}
