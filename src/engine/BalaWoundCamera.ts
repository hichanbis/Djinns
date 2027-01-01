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
    const { lerp, smoothstep } = THREE.MathUtils;
    this.portrait = 1 - smoothstep(camera.aspect, 0.53, 1.53);
    let shot: string = beat;

    switch (beat) {
      case 'final-slash':
        // Front-facing dramatic shot on Cassim finishing his sword strike.
        shot = 'coup-final';
        this.head(cassim, this.anchor);
        this.anchor.y -= 0.22;
        this.frame(this.anchor, [0.42, -0.04, 1.85], 40, 0.25);
        break;
      case 'flee':
        // Both Al Ras men already mounted and galloping away fast.
        shot = 'fuite-chameaux';
        this.anchor.copy(flight.fleeAim);
        this.anchor.y += 1.60;
        this.frame(this.anchor, [3.15, 0.86, -5.6], 43, 0.45);
        break;
      case 'purse':
        // Tight close-up on the stolen purse in the second man's hand.
        shot = 'bourse-volee';
        flight.purse.getWorldPosition(this.anchor);
        this.anchor.y -= 0.09;
        const heading = flight.purseHeading;
        this.frame(this.anchor, [
          Math.cos(heading) * 0.99 + Math.sin(heading) * 0.32,
          0.06,
          -Math.sin(heading) * 0.99 + Math.cos(heading) * 0.32,
        ], 38, 0.22);
        break;
      case 'taunt':
        shot = 'raillerie';
        this.head(flight.accomplice, this.anchor);
        this.anchor.y -= 0.08;
        this.frame(this.anchor, [1.48, 0.04, 1.02], 38, 0.28);
        break;
      case 'empty-belt':
        // Cut to Mahdi touching his belt and finding only the broken cord.
        shot = 'ceinture-vide';
        this.head(mahdi, this.anchor);
        this.anchor.y -= 0.50;
        this.frame(this.anchor, [1.35, 0.14, 1.15], 40, 0.28);
        break;
      case 'stumble':
        if (progress < 0.60) {
          shot = 'genou-au-sol';
          this.anchor.copy(mahdi.root.position);
          this.anchor.y += 0.97 - 0.30 * smoothstep(progress, 0.22, 0.60);
          this.frame(this.anchor, [1.36, 0.13, lerp(1.13, 0.95, this.portrait)], 39, 0.50);
        } else {
          shot = 'cassim-accourt';
          this.groundPair(0.72, [lerp(1.62, 1.85, this.portrait), 0.38, lerp(1.48, 0.65, this.portrait)], 44);
        }
        break;
      case 'reveal':
        if (progress < 0.45) {
          shot = 'regard-mahdi';
          this.head(mahdi, this.anchor);
          this.anchor.y -= 0.12;
          this.frame(this.anchor, [1.55, 0.18, 0.92], 40, 0.25);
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
        shot = 'soutien-au-sol';
        this.groundPair(0.73, [1.83, 0.56, lerp(1.04, 0.10, this.portrait)], 44);
        break;
      case 'venom':
        shot = 'venin-cassim';
        this.head(cassim, this.anchor);
        this.anchor.y -= 0.14;
        this.frame(this.anchor, [-1.45, 0.16, 1.05], 40, 0.25);
        break;
      case 'cord':
      case 'apology':
        shot = 'cordon';
        this.head(mahdi, this.anchor);
        this.anchor.y -= 0.21;
        if (this.rescue.cordHand) this.anchor.lerp(this.rescue.cordHand, 0.37);
        this.frame(this.anchor, [1.54, 0.28, 1.15], 42, 0.27);
        break;
      case 'reassure':
        shot = 'cassim-ferme';
        this.head(cassim, this.anchor);
        this.anchor.y -= 0.14;
        this.frame(this.anchor, [-1.25, 0.18, 1.32], 39, 0.25);
        break;
      case 'support':
        shot = 'relever';
        this.head(mahdi, this.anchor);
        this.head(cassim, this.second);
        this.anchor.lerp(this.second, 0.5).y -= 0.19;
        this.frame(this.anchor, [0.58, 0.11, 2.08], 33, 0.52);
        break;
      case 'mount':
        if (progress < 0.48) {
          shot = 'etrier';
          if (progress < 0.19) {
            journey.stirrupContact(this.anchor);
            this.frame(this.anchor, [-0.57, -0.015, 1.08], 37, 0.42);
          } else {
            shot = 'hisser';
            this.head(mahdi, this.anchor);
            this.anchor.y -= 0.34;
            this.frame(this.anchor, [-1.24, 0.11, 1.78], 38, 0.45);
          }
          break;
        }
        shot = 'en-selle';
        journey.armContact(this.anchor);
        this.mountAxes();
        this.aim.copy(this.anchor);
        this.aim.y -= 0.06;
        this.lens.copy(this.aim).addScaledVector(this.side, lerp(2.23, 1.72, this.portrait))
          .addScaledVector(this.forward, lerp(1.48, 1.35, this.portrait));
        this.lens.y += 0.28;
        this.fov = 43 + 7 * this.portrait;
        break;
      case 'bala':
        shot = 'route-de-bala';
        journey.armContact(this.anchor);
        this.mountAxes();
        this.aim.copy(this.anchor);
        this.aim.y += 0.095;
        this.lens.copy(this.aim).addScaledVector(this.side, lerp(1.86, 1.65, this.portrait))
          .addScaledVector(this.forward, lerp(1.38, 1.35, this.portrait));
        this.lens.y += 0.26;
        this.fov = 30 + 13 * this.portrait;
        break;
      case 'departure':
      case 'title-card': {
        shot = beat === 'departure' ? 'piste-de-bala' : 'logo-titre';
        const lift = beat === 'title-card' ? 1 : smoothstep(time, 1, 3);
        // Elevated wide crane frame held for the last three seconds and throughout the title.
        this.lens.set(0.55, 5.95, -9.1 + 3.45 * this.portrait);
        this.aim.set(0.58, 4.04, -36);
        this.fov = 43 + this.portrait * 9;
        if (lift < 1) {
          this.anchor.copy(journey.mount.position);
          this.anchor.y += 1.54;
          this.second.copy(this.lens);
          this.lens.copy(this.anchor);
          this.lens.x += this.reducedMotion ? -0.75 : lerp(-2.25, -1.6, this.portrait);
          this.lens.y += 1.25;
          this.lens.z += 6.4 + 3.45 * this.portrait;
          // Ease forward speed to zero as the boom swings behind the riders.
          const coast = Math.max(0, time - 1) / 2;
          this.lens.z += 5.1 * coast * coast;
          this.lens.lerp(this.second, lift);
          // Blend directions so the distant horizon only takes over once the riders recede.
          this.second.subVectors(this.aim, this.second).normalize();
          this.frameAlongRoad(1.5, 0);
          this.aim.sub(this.lens).normalize().lerp(this.second, smoothstep(time, 2, 3)).add(this.lens);
          this.fov = lerp(46 + this.portrait * 10, this.fov, lift);
        }
        break;
      }
    }

    const focalLength = shot === 'entaille' ? 65
      : shot === 'bourse-volee' || shot === 'raillerie' ? 56
        : ['coup-final', 'ceinture-vide', 'regard-mahdi', 'brulure', 'venin-cassim', 'cordon', 'cassim-ferme'].includes(shot) ? 50
          : 0;
    if (focalLength) {
      this.fov = THREE.MathUtils.radToDeg(2 * Math.atan(camera.getFilmHeight() / (2 * focalLength)));
    }
    const blend = shot !== this.shot || this.reducedMotion ? 1 : 1 - Math.exp(-13 * dt);
    this.shot = shot;
    if (beat === 'departure' || beat === 'title-card' || beat === 'purse' || beat === 'taunt') camera.position.copy(this.lens);
    else camera.position.lerp(this.lens, blend);
    camera.lookAt(this.aim);
    camera.focus = focalLength ? camera.position.distanceTo(this.aim) : 0;
    if (camera.fov !== this.fov) {
      camera.fov = this.fov;
      camera.updateProjectionMatrix();
    }
    return shot;
  }

  private frameAlongRoad(distance: number, height: number): void {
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
    if (bone) bone.getWorldPosition(target);
    else target.copy(actor.root.position);
    target.y += bone ? 0.14 : 1.25;
  }

  private mountAxes(): void {
    this.forward.set(0, 0, 1).applyQuaternion(this.journey.mount.quaternion).setY(0).normalize();
    this.side.set(-this.forward.z, 0, this.forward.x);
  }
}
