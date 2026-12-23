import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import type { Actor } from './DesertScene';
import { atMilestone, createRoad, restoreRoad, stepRoad, type Road } from '../core/exploration/road';
import { walkSpeed, type MovementVector } from '../core/exploration/locomotion';

export class BalaExplorationPhase {
  private readonly road: Road;
  private readonly focus = new Vector3();
  private elapsed = 0;
  private nearby = false;
  private finished = false;
  private readonly headings = [Math.PI, Math.PI];

  constructor(
    private readonly camera: PerspectiveCamera,
    private readonly actors: [Actor, Actor],
    private readonly place: (actor: Actor, x: number, z: number) => void,
    private readonly notify: (near: boolean) => void,
    private readonly finish: (intro: boolean) => void,
    footstep: (intensity: number) => void,
    intro: boolean,
    private readonly reduceMotion: boolean,
  ) {
    this.road = createRoad(intro);
    for (const actor of actors) {
      actor.animator.reset();
      actor.root.visible = true;
      actor.root.rotation.y = Math.PI;
    }
    actors[0].animator.onPhase = event => {
      if (event.type === 'leftFoot' || event.type === 'rightFoot') footstep(event.clip === 'Run' ? 0.8 : 0.42);
    };
  }

  update(dt: number, input: MovementVector, intro: boolean) {
    if (this.finished) return;
    this.elapsed += dt;
    const { cassim, mahdi } = this.road;
    const reached = stepRoad(this.road, intro ? { x: 0, z: -walkSpeed } : input, dt);
    const near = atMilestone(this.road);
    if (near !== this.nearby) this.notify(this.nearby = near);
    this.actors.forEach((actor, index) => {
      const point = index ? mahdi : cassim;
      const dx = point.x - actor.root.position.x;
      const dz = point.z - actor.root.position.z;
      const speed = dt ? Math.hypot(dx, dz) / dt : 0;
      if (speed > 0.09) this.headings[index] = Math.atan2(dx, dz);
      this.place(actor, point.x, point.z);
      // The opening starts mid-stride. Seed both cycles on the contact at
      // phase zero, including the follower while its velocity catches up.
      if (intro) {
        actor.animator.play('locomotion', 'Walk', { rate: actor.animator.gaitRate('Walk', speed) });
      } else {
        actor.animator.locomote(speed, this.headings[index]);
      }
      actor.animator.update(dt);
    });
    const sweep = intro && !this.reduceMotion ? 1 - MathUtils.smoothstep(this.elapsed, 0, 2.4) : 0;
    const y = this.actors[0].root.position.y;
    const follow = dt ? 1 - Math.exp(-9 * dt) : 1;
    this.focus.lerp(this.actors[0].root.position, follow);
    const { camera, focus } = this;
    camera.fov = 49;
    camera.updateProjectionMatrix();
    camera.position.set(focus.x * 0.82 + 0.38 + sweep * 1.7, focus.y + 2.4 + sweep * 1.6,
      focus.z + (camera.aspect < 0.85 ? 5.5 : 4.85) + sweep);
    camera.lookAt(focus.x + 0.15, y + 1.05, focus.z - 1.45);
    if (intro && this.elapsed >= 2.4) this.finish(true);
    if (reached) {
      this.finished = true;
      this.finish(false);
    }
  }

  checkpoint() { return { ...this.road.cassim }; }

  restore(point: MovementVector) {
    restoreRoad(this.road, point);
    this.headings.fill(Math.PI);
    this.update(0, this.road.velocity, false);
  }

  leave() {
    this.actors[0].animator.onPhase = undefined;
    for (const actor of this.actors) actor.animator.reset();
    this.notify(false);
  }
}
