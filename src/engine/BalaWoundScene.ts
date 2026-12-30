import type { MouthPose } from '../core/voice';
import * as THREE from 'three';
import { scene12Timeline, type Scene12Beat } from '../core/exploration/opening';
import { BalaWoundActing } from './BalaWoundActing';
import { BalaWoundCamera } from './BalaWoundCamera';
import type { BalaWoundJourney } from './BalaWoundJourney';
import type { BalaWoundRetreat } from './BalaWoundRetreat';
import type { Actor } from './DesertScene';

export class BalaWoundScene {
  private beat: Scene12Beat = 'final-slash';
  private elapsed = 0;
  private finished = false;
  private readonly camera: BalaWoundCamera;
  private readonly cassimSword?: THREE.Object3D;

  constructor(
    camera: THREE.PerspectiveCamera,
    private readonly cassim: Actor,
    private readonly mahdi: Actor,
    private readonly groundActing: BalaWoundActing,
    private readonly retreat: BalaWoundRetreat,
    private readonly journey: BalaWoundJourney,
    private readonly finish: (beat: Scene12Beat) => void,
    reducedMotion: boolean,
  ) {
    this.cassimSword = cassim.root.getObjectByName('BattleSword');
    retreat.begin();
    journey.settleCamp(0);
    groundActing.begin(cassim.root.position, mahdi.root.position, journey.mountFoot, retreat.fleeAim);
    this.camera = new BalaWoundCamera(camera, cassim, mahdi, groundActing, retreat, journey, reducedMotion);
  }

  public enter(beat: Scene12Beat): void {
    if (beat === this.beat) return;
    if (beat === 'mount') this.journey.beginBoarding();
    this.beat = beat;
    this.elapsed = 0;
    this.finished = false;
  }

  public update(dt: number, pose?: MouthPose | null): string {
    const { beat } = this;
    const duration = scene12Timeline[beat].duration;
    this.elapsed = duration === undefined ? this.elapsed + dt : Math.min(this.elapsed + dt, duration);
    const progress = duration === undefined ? 0 : this.elapsed / duration;

    if (this.cassimSword) this.cassimSword.visible = beat === 'final-slash';

    const line = scene12Timeline[beat].line;
    this.cassim.animator.setDialogue(line?.speaker === 'Cassim' ? line : undefined, this.elapsed, pose);
    this.mahdi.animator.setDialogue(line?.speaker === 'Mahdi' ? line : undefined, this.elapsed, pose);
    this.retreat.accomplice.animator.setDialogue(beat === 'taunt' ? line : undefined, this.elapsed, pose);
    this.retreat.update(beat, progress, dt);
    if (beat === 'mount' || beat === 'bala' || beat === 'departure' || beat === 'title-card') {
      if (beat === 'mount') this.groundActing.release();
      this.journey.update(beat, this.elapsed, progress, dt);
    } else {
      this.journey.settleCamp(dt);
      this.groundActing.update(beat, this.elapsed, progress, dt);
    }
    this.retreat.cordInHand(this.groundActing.cordHand);
    const shot = this.camera.update(beat, this.elapsed, progress, dt);
    if (duration !== undefined && this.elapsed >= duration && !this.finished) {
      this.finished = true;
      this.finish(beat);
    }
    return shot;
  }
}
