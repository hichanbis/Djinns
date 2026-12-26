import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import type { Actor } from './DesertScene';
import { BalaCinematicActing, prepareListeningPose } from './BalaCinematicActing';
import { atMilestone, createRoad, restoreRoad, stepRoad, type Road } from '../core/exploration/road';
import { type MovementVector } from '../core/exploration/locomotion';

// Mahdi stands in profile behind the acacia trunk at [-4.5, -8.65] relieving himself discreetly.
const TREE_HIDE_SPOT = { x: -4.32, z: -9.15, heading: -1.78 };
const up = new Vector3(0, 1, 0);

export class BalaExplorationPhase {
  private readonly road: Road;
  private readonly focus = new Vector3();
  private readonly lookout?: BalaCinematicActing;
  private lowering = -1;
  private released = false;
  private readonly mahdiPose?: BalaCinematicActing;
  private readonly waist = new Vector3();
  private readonly leftHand = new Vector3();
  private readonly rightHand = new Vector3();
  private readonly treeLook = new Vector3();
  private elapsed = 0;
  private nearby = false;
  private finished = false;
  private readonly headings = [0, Math.PI];

  constructor(
    private readonly camera: PerspectiveCamera,
    private readonly actors: [Actor, Actor],
    private readonly place: (actor: Actor, x: number, z: number) => void,
    private readonly notify: (near: boolean) => void,
    private readonly finish: (intro: boolean) => void,
    footstep: (intensity: number) => void,
    intro: boolean,
    private readonly reduceMotion: boolean,
    private readonly mahdiAtTree = intro,
  ) {
    this.road = createRoad(intro);
    for (const actor of actors) {
      actor.animator.reset();
      actor.root.visible = true;
    }
    if (intro) {
      const visual = actors[0].terrainPivot?.children[0] ?? actors[0].root.children[0];
      if (visual?.getObjectByName('mixamorigHead')) this.lookout = new BalaCinematicActing(visual);
    }
    if (mahdiAtTree) {
      if (actors[1].clips) prepareListeningPose(actors[1].clips);
      const visual = actors[1].terrainPivot?.children[0] ?? actors[1].root.children[0];
      if (visual?.getObjectByName('mixamorigHead')) {
        this.mahdiPose = new BalaCinematicActing(visual);
      }
    }
    // In story mode, Cassim starts looking back down the road while Mahdi is behind the acacia tree.
    this.headings[0] = intro ? 0 : Math.PI;
    actors[0].root.rotation.y = this.headings[0];
    actors[1].root.rotation.y = mahdiAtTree ? TREE_HIDE_SPOT.heading : Math.PI;
    actors[0].animator.onPhase = event => {
      if (event.type === 'leftFoot' || event.type === 'rightFoot') footstep(event.clip === 'Run' ? 0.8 : 0.42);
    };
  }

  releaseLookout() {
    if (this.lowering < 0) this.lowering = 0;
  }

  update(dt: number, input: MovementVector, intro: boolean) {
    if (this.finished) return;
    this.elapsed += dt;
    this.lookout?.restore();
    if (intro && (input.x || input.z)) this.releaseLookout();
    if (intro && this.lowering >= 0) this.lowering += dt;
    const lowered = MathUtils.smoothstep(this.lowering, 0, 0.48);
    const { cassim, mahdi } = this.road;
    const reached = stepRoad(this.road, intro ? { x: 0, z: 0 } : input, dt);
    const near = atMilestone(this.road);
    if (near !== this.nearby) this.notify(this.nearby = near);

    // Update Cassim
    const cassimActor = this.actors[0];
    const dx = cassim.x - cassimActor.root.position.x;
    const dz = cassim.z - cassimActor.root.position.z;
    const speed = dt ? Math.hypot(dx, dz) / dt : 0;
    if (speed > 0.09) this.headings[0] = Math.atan2(dx, dz);
    this.place(cassimActor, cassim.x, cassim.z);
    if (intro) {
      cassimActor.root.rotation.y = 0;
      cassimActor.animator.play('locomotion', 'Idle');
    } else {
      cassimActor.animator.locomote(speed, this.headings[0]);
    }
    cassimActor.animator.update(dt);
    if (intro) this.lookout?.shadeEyes(1 - lowered);

    // Update Mahdi: in story mode he is discreetly relieving himself in profile behind the acacia trunk.
    const mahdiActor = this.actors[1];
    if (this.mahdiAtTree) {
      this.mahdiPose?.restore();
      this.place(mahdiActor, TREE_HIDE_SPOT.x, TREE_HIDE_SPOT.z);
      mahdiActor.root.rotation.y = TREE_HIDE_SPOT.heading;
      mahdiActor.animator.play('cinematic', 'Listening');
      mahdiActor.animator.update(dt);
      if (this.mahdiPose) {
        this.mahdiPose.landmark('waist', this.waist);
        this.leftHand.set(0.08, -0.10, 0.20).applyAxisAngle(up, TREE_HIDE_SPOT.heading).add(this.waist);
        this.rightHand.set(-0.08, -0.10, 0.20).applyAxisAngle(up, TREE_HIDE_SPOT.heading).add(this.waist);
        this.treeLook.set(0, -0.35, 0.95).applyAxisAngle(up, TREE_HIDE_SPOT.heading).add(this.waist);
        this.mahdiPose.apply({
          lookAt: this.treeLook,
          torsoLean: 0.08,
          leftHand: { target: this.leftHand, grip: 0.45 },
          rightHand: { target: this.rightHand, grip: 0.45 },
        }, dt);
      }
    } else {
      const mdx = mahdi.x - mahdiActor.root.position.x;
      const mdz = mahdi.z - mahdiActor.root.position.z;
      const mspeed = dt ? Math.hypot(mdx, mdz) / dt : 0;
      if (mspeed > 0.09) this.headings[1] = Math.atan2(mdx, mdz);
      this.place(mahdiActor, mahdi.x, mahdi.z);
      mahdiActor.animator.locomote(mspeed, this.headings[1]);
      mahdiActor.animator.update(dt);
    }

    const sweep = intro && !this.reduceMotion ? (1 - lowered) * (1 - MathUtils.smoothstep(this.elapsed, 0, 1.8)) : 0;
    const y = cassimActor.root.position.y;
    const follow = dt ? 1 - Math.exp(-9 * dt) : 1;
    this.focus.lerp(cassimActor.root.position, follow);
    const { camera, focus } = this;
    camera.fov = 49;
    camera.updateProjectionMatrix();
    camera.position.set(focus.x * 0.82 + 0.38 + sweep * 1.4, focus.y + 2.4 + sweep * 1.2,
      focus.z + (camera.aspect < 0.85 ? 5.5 : 4.85) + sweep * 0.8);
    camera.lookAt(focus.x + 0.15, y + 1.05, focus.z - 1.45);
    if (intro && lowered === 1 && !this.released) {
      this.released = true;
      this.finish(true);
    }
    if (reached) {
      this.finished = true;
      this.finish(false);
    }
  }

  checkpoint() { return { ...this.road.cassim }; }

  restore(point: MovementVector) {
    restoreRoad(this.road, point);
    this.headings[0] = Math.PI;
    this.headings[1] = this.mahdiAtTree ? TREE_HIDE_SPOT.heading : Math.PI;
    this.update(0, this.road.velocity, false);
  }

  leave() {
    this.lookout?.restore();
    this.mahdiPose?.restore();
    this.actors[0].animator.onPhase = undefined;
    for (const actor of this.actors) actor.animator.reset();
    this.notify(false);
  }
}
