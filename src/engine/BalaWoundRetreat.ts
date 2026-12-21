import * as THREE from 'three';
import { crossedFootfall } from '../core/exploration/locomotion';
import { BalaCinematicActing } from './BalaCinematicActing';
import { Lead } from './BalaCinematicProps';
import { BalaGroundContact } from './BalaGroundContact';
import { setCaptainSwordVisibility, type OpeningSound } from './BalaOpeningScene';
import { CrouchingDromedary } from './CrouchingDromedary';
import type { Actor, ActorMotion } from './DesertScene';
import { createDjinnsCelMaterial } from './rendering/DjinnsCelMaterial';

interface RetreatDirection {
  scene: THREE.Scene;
  fugitives: readonly Actor[];
  mounts: readonly Actor[];
  mahdi: Actor;
  purse: THREE.Object3D;
  place(actor: Actor, x: number, z: number): void;
  play(actor: Actor, motion: ActorMotion, speed: number, dt: number): void;
  sound?(cue: OpeningSound, intensity: number): void;
  dust?(origin: THREE.Vector3, strength: number): void;
}

const paths = [
  {
    onFoot: [[2.26, -11.76], [1.35, -12.06], [0.74, -13.6], [0.20, -14.9], [0.40, -15.56]],
    riding: [[0.22, -16.30], [-2.4, -16.30], [-5.8, -14.6], [-7.3, -10.0], [-7.8, -4.7], [-8.4, 2.8]],
    move: [0.02, 0.52],
    seated: 0.86,
  },
  {
    onFoot: [[0.66, -7.81], [1.22, -9.83], [1.41, -12.25], [1.47, -14.45], [2.53, -16.61]],
    riding: [[2.28, -17.35], [-0.3, -17.35], [-4.3, -15.8], [-5.6, -11.1], [-5.8, -6.5], [-5.9, 2.0]],
    move: [0.055, 0.62],
    seated: 0.98,
  },
] as const;

const { lerp, smoothstep } = THREE.MathUtils;
const up = new THREE.Vector3(0, 1, 0);
const mountHeading = -Math.PI / 2;
const climbYaw = mountHeading - Math.PI / 2;

function makeRoute(marks: readonly (readonly [number, number])[]): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3(marks.map(([x, z]) => new THREE.Vector3(x, 0, z)));
}

function makeBrokenCord(): THREE.Group {
  const cord = new THREE.Group();
  cord.name = 'Torn purse cord';
  const linen = createDjinnsCelMaterial({ color: 0xb99d72, roughness: 0.91, rimIntensity: 0.16 });
  const points = [
    new THREE.Vector3(0, 0.015, 0), new THREE.Vector3(-0.027, -0.023, 0.009),
    new THREE.Vector3(-0.029, -0.081, 0.018), new THREE.Vector3(0.007, -0.137, 0.027),
    new THREE.Vector3(0.031, -0.166, 0.015),
  ];
  cord.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 22, 0.0065, 6), linen));
  const end = points[points.length - 1];
  for (let strand = -1; strand <= 1; strand++) {
    const tip = end.clone().add(new THREE.Vector3(0.008 + strand * 0.008, -0.018, strand * 0.006));
    const fiber = new THREE.LineCurve3(end, tip);
    cord.add(new THREE.Mesh(new THREE.TubeGeometry(fiber, 3, 0.0016, 4), linen));
  }
  cord.visible = false;
  return cord;
}

function rigContact(root: THREE.Object3D, name: string) {
  const mesh = root.getObjectByName(name);
  if (!(mesh instanceof THREE.Mesh)) throw new Error(`Dromadaire des fuyards sans ${name}`);
  mesh.geometry.computeBoundingBox();
  return { mesh, center: mesh.geometry.boundingBox!.getCenter(new THREE.Vector3()) };
}

/** Continues the retreat where the battle left off, with the original purse transferred to the rider. */
export class BalaWoundRetreat {
  readonly captain: Actor;
  readonly accomplice: Actor;
  readonly purse: THREE.Object3D;
  readonly brokenCord = makeBrokenCord();
  readonly fleeAim = new THREE.Vector3();
  private readonly acting: readonly BalaCinematicActing[];
  private readonly saddle: readonly THREE.Object3D[];
  private readonly crouching: readonly CrouchingDromedary[];
  private readonly leftLeg: readonly BalaGroundContact[];
  private readonly rightLeg: readonly BalaGroundContact[];
  private readonly stirrup: readonly ReturnType<typeof rigContact>[];
  private readonly bow: readonly ReturnType<typeof rigContact>[];
  private readonly reins: readonly (readonly { line: Lead; ring: ReturnType<typeof rigContact> }[])[];
  private readonly approaches = paths.map(({ onFoot }) => makeRoute(onFoot));
  private readonly escapeRoutes = paths.map(({ riding }) => makeRoute(riding));
  private readonly cordHip: THREE.Object3D;
  private readonly cordOffset: THREE.Vector3;
  private readonly point = new THREE.Vector3();
  private readonly tangent = new THREE.Vector3();
  private readonly seat = new THREE.Vector3();
  private readonly support = new THREE.Vector3();
  private readonly extraSupport = new THREE.Vector3();
  private readonly boot = new THREE.Vector3();
  private readonly mountingForward = new THREE.Vector3();
  private readonly startHip: THREE.Vector3[] = [];
  private readonly purseWrist = new THREE.Vector3();
  private readonly reinWrist = new THREE.Vector3();
  private readonly shape = new THREE.Quaternion();
  private readonly seatRotation = new THREE.Quaternion();
  private readonly climbHeading = new THREE.Quaternion().setFromAxisAngle(up, climbYaw);
  private readonly offset = new THREE.Vector3();
  private readonly palm = new THREE.Vector3();
  private readonly dustOrigin = new THREE.Vector3();
  private time = 0;
  private started = false;
  private departed = false;

  constructor(private readonly direction: RetreatDirection) {
    [this.captain, this.accomplice] = direction.fugitives;
    this.purse = direction.purse;
    this.cordHip = this.purse.parent ?? direction.mahdi.root;
    this.cordOffset = this.purse.position.clone();
    this.cordOffset.x -= 0.022;
    this.cordOffset.y += 0.018;
    this.cordOffset.z += 0.032;
    direction.scene.add(this.brokenCord);
    this.acting = direction.fugitives.map((actor) => new BalaCinematicActing(actor.terrainPivot.children[0]));
    this.crouching = direction.mounts.map((mount) => new CrouchingDromedary(mount.root, mount.clips));
    this.leftLeg = direction.fugitives.map((actor) => new BalaGroundContact(actor.root, 'Left'));
    this.rightLeg = direction.fugitives.map((actor) => new BalaGroundContact(actor.root, 'Right'));
    this.stirrup = direction.mounts.map((mount) => rigContact(mount.root, 'Left_brass_stirrup'));
    this.bow = direction.mounts.map((mount) => rigContact(mount.root, 'Front_saddle_bow'));
    const leather = createDjinnsCelMaterial({ color: 0x623f2c, roughness: 0.86, rimIntensity: 0.18 });
    this.reins = direction.mounts.map((mount) => ['Left_halter_ring', 'Right_halter_ring'].map((name) => {
      const line = new Lead(leather);
      line.mesh.visible = false;
      direction.scene.add(line.mesh);
      return { line, ring: rigContact(mount.root, name) };
    }));
    this.saddle = direction.mounts.map((mount) => {
      const socket = mount.root.getObjectByName('RiderSocket');
      if (!socket) throw new Error('Dromadaire des fuyards sans point de selle');
      return socket;
    });

    // Both fighters already use this Mixamo motion for their rapid advance in battle.
    for (const actor of direction.fugitives) {
      const advance = actor.clips.get('BattleAdvance');
      if (advance && !actor.clips.has('Run')) {
        const run = advance.clone();
        run.name = 'Run';
        actor.clips.set(run.name, run);
      }
    }
  }

  begin(): void {
    this.time = 0;
    this.started = true;
    this.departed = false;
    this.direction.scene.add(this.purse);
    this.purse.visible = false;
    this.brokenCord.visible = true;
    this.cordInHand();
    setCaptainSwordVisibility(this.captain.root, 'sheathed');
    this.direction.fugitives.forEach((rider, index) => {
      const route = paths[index];
      const mount = this.direction.mounts[index];
      const [riderX, riderZ] = route.onFoot[0];
      const [mountX, mountZ] = route.riding[0];
      this.direction.scene.add(rider.root);
      this.direction.place(rider, riderX, riderZ);
      rider.root.visible = true;
      mount.root.rotation.y = mountHeading;
      this.direction.place(mount, mountX, mountZ);
      mount.root.visible = true;
      for (const name of ['Left_rein', 'Right_rein']) {
        const builtIn = mount.root.getObjectByName(name);
        if (builtIn) builtIn.visible = false;
      }
      this.direction.play(rider, 'Idle', 0, 0.2);
      this.direction.play(mount, 'Idle', 0, 0.2);
      rider.mixer.update(0);
      mount.mixer.update(0);
      this.leftLeg[index].calibrate();
      this.rightLeg[index].calibrate();
      this.startHip[index] = rider.root.worldToLocal(this.acting[index].landmark('waist', new THREE.Vector3()));
    });
    this.fleeAim.copy(this.direction.mounts[0].root.position).lerp(this.direction.mounts[1].root.position, 0.5);
  }

  update(beat: string, progress: number, dt: number): void {
    if (!this.started || this.departed) return;
    this.time += dt;
    if (beat === 'retreat') {
      paths.forEach((_, index) => this.remount(index, progress, dt));
      this.trackActors();
      return;
    }
    if (beat !== 'purse' && beat !== 'stumble' && beat !== 'reveal'
      || beat === 'reveal' && progress > 0.78) {
      this.hideMountedFugitives();
      return;
    }

    // The pair is still moving during the cut back to Cassim and Mahdi.
    const distance = beat === 'purse' ? 1.24 * progress ** 2
      : beat === 'stumble' ? 1.24 + 6.35 * progress : 7.59 + 8.3 * progress;
    const speed = beat === 'purse' ? progress * 2.6 : beat === 'stumble' ? 4.38 : 5.53;
    // Swing west around the camp, then turn away from the city into open desert.
    this.escapeRoutes.forEach((route, index) => {
      const mount = this.direction.mounts[index];
      const pace = index ? 0.95 : 1;
      const traveled = Math.min(distance * pace, route.getLength());
      const progress = traveled / route.getLength();
      route.getPointAt(progress, this.point);
      route.getTangentAt(progress, this.tangent);
      mount.root.rotation.y = Math.atan2(this.tangent.x, this.tangent.z);
      this.direction.place(mount, this.point.x, this.point.z);
      this.ride(index, speed * pace, traveled, dt);
    });
    this.acting[1].apply({
      leftHand: { target: this.positionPurseHand(beat === 'purse' ? 1 : 1 - smoothstep(distance, 1.6, 4.2)), grip: 0.93 },
      rightHand: { target: this.reinTarget(1), grip: 0.7 },
      torsoTurn: 0.09,
    }, dt);
    this.positionReins(1, dt);
    this.positionPurse();
    this.fleeAim.copy(this.direction.mounts[0].root.position).lerp(this.direction.mounts[1].root.position, 0.5);
  }

  mountingMark(out: THREE.Vector3): THREE.Vector3 {
    return this.direction.mounts[1].root.getWorldPosition(out).add(this.point.set(-0.65, 0, 0.28));
  }

  get purseHeading(): number {
    return this.direction.mounts[1].root.rotation.y;
  }

  cordInHand(hand?: THREE.Vector3): void {
    if (!this.started) return;
    if (hand) {
      this.brokenCord.position.copy(hand);
      this.brokenCord.rotation.set(0.14, 0.2, -0.18);
    } else {
      this.brokenCord.position.copy(this.cordHip.localToWorld(this.point.copy(this.cordOffset)));
      this.brokenCord.rotation.set(0, this.direction.mahdi.root.rotation.y, 0.26);
    }
  }

  private remount(index: number, progress: number, dt: number): void {
    const rider = this.direction.fugitives[index];
    const mount = this.direction.mounts[index];
    const socket = this.saddle[index];
    const route = paths[index];
    const pose = this.acting[index];
    pose.restore();
    this.leftLeg[index].restore();
    this.rightLeg[index].restore();
    const climbing = THREE.MathUtils.clamp((progress - route.move[1]) / (route.seated - route.move[1]), 0, 1);
    this.crouching[index].restore();
    mount.mixer.update(dt);
    const settle = 1 - smoothstep(climbing, 0.7, 1);
    this.crouching[index].apply(0.94 * smoothstep(progress, 0.02, 0.36) * settle);
    if (progress < route.move[1]) {
      this.runToSaddle(index, progress, dt);
      return;
    }
    this.attachRider(index);
    this.direction.play(rider, 'Ride', 0, Math.min(dt, 0.06));
    const ride = rider.currentAction;
    if (ride) {
      ride.setEffectiveWeight(smoothstep(climbing, 0.29, 0.89));
      for (const action of rider.playing) {
        if (action !== ride) action.setEffectiveWeight(1 - ride.getEffectiveWeight());
      }
    }
    const arrival = route.onFoot[route.onFoot.length - 1];
    const rise = smoothstep(climbing, 0.23, 0.70);
    const cross = smoothstep(climbing, 0.52, 0.94);
    socket.getWorldQuaternion(this.seatRotation);
    this.shape.copy(this.climbHeading).slerp(this.seatRotation, cross);
    rider.root.quaternion.copy(this.seatRotation.invert().multiply(this.shape));
    rider.mixer.update(dt);
    // Load the stirrup, lift the pelvis to the seat, then cross the cantle.
    // The saddle's last rise carries the rider rather than lifting him in space.
    this.seat.copy(socket.getWorldPosition(this.point));
    const groundY = this.startHip[index].y + mount.root.position.y;
    const seatedHip = this.seat.y + 0.10;
    this.point.set(lerp(arrival[0], this.seat.x, cross), lerp(groundY, seatedHip, rise),
      lerp(arrival[1], this.seat.z, cross));
    this.point.y -= 0.075 * (smoothstep(climbing, 0, 0.25) - smoothstep(climbing, 0.25, 0.43));
    this.point.y += 0.095 * (smoothstep(climbing, 0.33, 0.60) - smoothstep(climbing, 0.60, 0.89));
    pose.landmark('waist', this.support);
    this.point.sub(this.support).add(rider.root.getWorldPosition(this.boot));
    rider.root.position.copy(socket.worldToLocal(this.point)).lerp(this.boot.set(0, 0, 0), smoothstep(climbing, 0.84, 1));

    this.mountingForward.set(0, 0, 1).applyQuaternion(this.shape).setY(0).normalize();
    const stirrup = this.stirrup[index];
    stirrup.mesh.localToWorld(this.boot.copy(stirrup.center));
    this.boot.add(this.offset.set(0, 0.032, -0.058).applyAxisAngle(up, mountHeading));
    this.leftLeg[index].plant(this.boot, this.mountingForward,
      smoothstep(climbing, 0.02, 0.26) * (1 - smoothstep(climbing, 0.55, 0.83)));
    const clear = smoothstep(climbing, 0.25, 0.64) - smoothstep(climbing, 0.64, 0.93);
    this.boot.copy(this.seat).add(this.offset.set(-0.43, 0, -0.39).applyAxisAngle(up, mountHeading));
    this.boot.lerp(this.offset.set(-0.12, 0, -0.12).applyAxisAngle(up, mountHeading)
      .add(this.point.set(arrival[0], this.seat.y, arrival[1])), 1 - cross);
    this.boot.y = mount.root.position.y + 0.12 + clear * 0.98 + (this.seat.y - mount.root.position.y - 0.38) * cross;
    this.rightLeg[index].plant(this.boot, this.mountingForward,
      smoothstep(climbing, 0.03, 0.19) * (1 - smoothstep(climbing, 0.80, 0.99)));

    const gathersReins = smoothstep(climbing, 0.77, 0.98);
    const holdsPurse = index === 1 && climbing > 0.69;
    const bow = this.bow[index];
    bow.mesh.localToWorld(this.support.copy(bow.center));
    this.support.add(this.offset.set(0.12, 0.07, 0).applyAxisAngle(up, mountHeading));
    pose.apply({
      rightHand: { target: this.support.lerp(this.reinTarget(index), gathersReins), grip: 0.7 },
      leftHand: holdsPurse ? { target: this.positionPurseHand(smoothstep(climbing, 0.75, 1)), grip: 0.81 }
        : gathersReins < 0.7 ? { target: this.extraSupport.copy(this.support)
          .add(this.offset.set(0.02, -0.04, -0.22).applyAxisAngle(up, mountHeading)), grip: 0.5 } : undefined,
      torsoLean: 0.17 * (1 - gathersReins),
    }, dt);
    if (holdsPurse) this.positionPurse();
    if (climbing > 0.85) this.positionReins(index, dt);
  }

  private runToSaddle(index: number, progress: number, dt: number): void {
    const rider = this.direction.fugitives[index];
    const route = paths[index];
    const curve = this.approaches[index];
    const time = THREE.MathUtils.clamp((progress - route.move[0]) / (route.move[1] - route.move[0]), 0, 1);
    // A mostly even stride, eased only near each end of the run.
    const edge = Math.min(time, 1 - time);
    const ramp = 0.14;
    const distance = (edge < ramp ? edge * edge / (2 * ramp) : edge - ramp * 0.5) / (1 - ramp);
    const travel = time <= 0.5 ? distance : 1 - distance;
    curve.getPointAt(travel, this.point);
    curve.getTangentAt(travel, this.tangent);
    const heading = Math.atan2(this.tangent.x, this.tangent.z);
    const intoSaddle = Math.atan2(Math.sin(climbYaw - heading), Math.cos(climbYaw - heading));
    const facing = heading + intoSaddle * smoothstep(time, 0.93, 1);
    const turn = Math.atan2(Math.sin(facing - rider.root.rotation.y), Math.cos(facing - rider.root.rotation.y));
    rider.root.rotation.y += turn * (1 - Math.exp(-13 * dt));
    this.direction.place(rider, this.point.x, this.point.z);
    const stride = curve.getLength() * travel;
    this.direction.play(rider, time > 0.02 ? 'Run' : 'Idle', 3.2, dt);
    const action = rider.currentAction;
    const previous = action ? action.time / action.getClip().duration : 0;
    const cadence = index ? 1.5 : 2.05;
    const cycle = stride / cadence % 1;
    if (action && time > 0.02) action.time = cycle * action.getClip().duration;
    rider.mixer.update(0);
    if (time > 0.02 && crossedFootfall(previous, cycle, [0, 0.5])) {
      this.direction.sound?.('gravel', 0.3);
      this.direction.dust?.(rider.root.position, 0.28);
    }
  }

  private attachRider(index: number): void {
    const rider = this.direction.fugitives[index];
    const socket = this.saddle[index];
    if (rider.root.parent === socket) return;
    socket.attach(rider.root);
    rider.terrainPivot.quaternion.identity();
    const weapon = rider.root.getObjectByName('AlRasWeapon');
    if (weapon) weapon.visible = false;
  }

  private ride(index: number, speed: number, distance: number, dt: number): void {
    const rider = this.direction.fugitives[index];
    const mount = this.direction.mounts[index];
    this.acting[index].restore();
    this.leftLeg[index].restore();
    this.rightLeg[index].restore();
    this.attachRider(index);
    rider.root.position.set(0, 0, 0);
    rider.root.rotation.set(0, 0, 0);
    this.direction.play(mount, speed < 1.1 ? 'Idle' : speed < 2.05 ? 'Walk' : 'Run', speed, dt);
    this.direction.play(rider, 'Ride', speed, dt);
    const motion = mount.currentAction;
    const period = motion?.getClip().duration ?? 1;
    const previous = motion ? motion.time / period : 0;
    const cycle = distance / (speed < 2.05 ? 1.12 : 1.73) % 1;
    if (motion && speed >= 1.1) motion.time = period * cycle;
    mount.mixer.update(speed < 1.1 ? dt : 0);
    rider.mixer.update(dt);
    if (index === 0) {
      this.acting[index].apply({ rightHand: { target: this.reinTarget(index), grip: 0.7 } }, dt);
      this.positionReins(index, dt);
    }
    if (speed >= 1.1 && crossedFootfall(previous, cycle, [0, 0.5])) {
      const strength = Math.max(0.13, 0.78 - distance * 0.045);
      this.direction.sound?.('hoof', strength);
      this.dustOrigin.copy(mount.root.position)
        .add(this.offset.set(0, 0, -0.64).applyAxisAngle(up, mount.root.rotation.y));
      this.direction.dust?.(this.dustOrigin, strength);
    }
  }

  private positionPurseHand(reveal: number): THREE.Vector3 {
    this.acting[1].landmark('waist', this.purseWrist);
    this.point.set(lerp(0.33, 0.58, reveal), lerp(0.16, 0.24, reveal), lerp(0.16, 0.38, reveal));
    return this.purseWrist.add(this.point.applyAxisAngle(up, this.direction.mounts[1].root.rotation.y));
  }

  private positionPurse(): void {
    this.purse.visible = true;
    this.purse.position.copy(this.acting[1].landmark('leftPalm', this.palm));
    this.purse.rotation.set(Math.sin(this.time * 6.8) * 0.22, this.direction.mounts[1].root.rotation.y, -0.08);
  }

  private trackActors(): void {
    this.captain.root.getWorldPosition(this.fleeAim);
    this.fleeAim.lerp(this.accomplice.root.getWorldPosition(this.point), 0.5);
    this.fleeAim.y = (this.direction.mounts[0].root.position.y + this.direction.mounts[1].root.position.y) * 0.5;
  }

  private reinTarget(index: number): THREE.Vector3 {
    return this.saddle[index].localToWorld(this.reinWrist.set(-0.20, 0.50, 0.51));
  }

  private positionReins(index: number, dt: number): void {
    const palm = this.acting[index].landmark('rightPalm', this.palm);
    for (const { line, ring } of this.reins[index]) {
      line.mesh.visible = true;
      ring.mesh.localToWorld(this.point.copy(ring.center));
      line.update(dt, this.point, palm, 0, () => 0, 0.37);
    }
  }

  private hideMountedFugitives(): void {
    this.direction.mounts.forEach(({ root }) => { root.visible = false; });
    for (const pair of this.reins) for (const { line } of pair) line.mesh.visible = false;
    this.purse.visible = false;
    this.departed = true;
  }
}
