import * as THREE from 'three';
import { camelStride, camelContacts } from './animation/CamelGait';
import { scene12Timeline } from '../core/exploration/opening';
import { crossedFootfall } from '../core/exploration/locomotion';
import { BalaCinematicActing } from './BalaCinematicActing';
import { Lead } from './BalaCinematicProps';
import { setCaptainSwordVisibility, type OpeningSound } from './BalaOpeningScene';
import type { Actor, ActorMotion } from './DesertScene';
import { createDjinnsCelMaterial } from './rendering/DjinnsCelMaterial';

interface RetreatDirection {
  scene: THREE.Scene;
  fugitives: readonly Actor[];
  mounts: readonly Actor[];
  mahdi: Actor;
  purse: THREE.Object3D;
  place(actor: Actor, x: number, z: number): void;
  play(actor: Actor, motion: ActorMotion, speed: number): void;
  sound?(cue: OpeningSound, intensity: number): void;
  dust?(origin: THREE.Vector3, strength: number): void;
}

// The fugitives are already south of camp. Keep the purse carrier on
// the east side of the road, clear of the milestone and of the other rider.
const escapePaths = [
  [[-1.10, -3.4], [-1.25, 2], [-0.95, 8], [-1.45, 16], [-1.25, 27]],
  [[1.05, -5.0], [1.32, 1], [1.18, 8], [0.98, 16], [1.35, 27]],
] as const;

const { lerp } = THREE.MathUtils;
const up = new THREE.Vector3(0, 1, 0);
const mountHeading = 0;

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

/** Cuts straight to the two Al Ras men already mounted and galloping away with the stolen purse. */
export class BalaWoundRetreat {
  readonly captain: Actor;
  readonly accomplice: Actor;
  readonly purse: THREE.Object3D;
  readonly brokenCord = makeBrokenCord();
  readonly fleeAim = new THREE.Vector3();
  private readonly acting: readonly BalaCinematicActing[];
  private readonly saddle: readonly THREE.Object3D[];
  private readonly reins: readonly (readonly { line: Lead; ring: ReturnType<typeof rigContact> }[])[];
  private readonly escapeRoutes = escapePaths.map((marks) => makeRoute(marks));
  private readonly cordHip: THREE.Object3D;
  private readonly cordOffset: THREE.Vector3;
  private readonly point = new THREE.Vector3();
  private readonly tangent = new THREE.Vector3();
  private readonly support = new THREE.Vector3();
  private readonly extraSupport = new THREE.Vector3();
  private readonly purseWrist = new THREE.Vector3();
  private readonly rightNormal = new THREE.Vector3();
  private readonly leftElbow = new THREE.Vector3();
  private readonly leftNormal = new THREE.Vector3();
  private readonly leftPalm = new THREE.Vector3();
  private readonly offset = new THREE.Vector3();
  private readonly palm = new THREE.Vector3();
  private readonly dustOrigin = new THREE.Vector3();
  private time = 0;
  private tauntTime = 0;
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
    this.acting = direction.fugitives.map((actor) => new BalaCinematicActing(
      actor.terrainPivot.children[0], undefined, actor.clips.get('Ride'),
    ));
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
  }

  begin(): void {
    this.time = 0;
    this.tauntTime = 0;
    this.started = true;
    this.departed = false;
    this.direction.scene.add(this.purse);
    this.purse.visible = false;
    this.brokenCord.visible = true;
    this.cordInHand();
    setCaptainSwordVisibility(this.captain.root, 'sheathed');
    this.direction.fugitives.forEach((rider, index) => {
      const mount = this.direction.mounts[index];
      const [mountX, mountZ] = escapePaths[index][0];
      mount.root.rotation.y = mountHeading;
      this.direction.place(mount, mountX, mountZ);
      mount.root.visible = false;
      for (const name of ['Left_rein', 'Right_rein']) {
        const builtIn = mount.root.getObjectByName(name);
        if (builtIn) builtIn.visible = false;
      }
      this.attachRider(index);
      rider.root.position.set(0, 0, 0);
      rider.root.rotation.set(0, 0, 0);
      rider.root.visible = true;
      this.direction.play(rider, 'Ride', 4);
      this.direction.play(mount, 'Run', 4);
      rider.animator.update(0.1, { sampled: true });
      mount.animator.update(0.1, { sampled: true });
    });
    this.fleeAim.copy(this.direction.mounts[0].root.position).lerp(this.direction.mounts[1].root.position, 0.5);
  }

  update(beat: string, progress: number, dt: number): void {
    if (!this.started || this.departed) return;
    this.time += dt;
    if (beat === 'final-slash') {
      // Hidden during the front-facing Cassim sword finish cut.
      this.direction.mounts.forEach(({ root }) => { root.visible = false; });
      for (const pair of this.reins) for (const { line } of pair) line.mesh.visible = false;
      this.purse.visible = false;
      return;
    }
    if (beat !== 'flee' && beat !== 'purse' && beat !== 'taunt') {
      this.hideMountedFugitives();
      return;
    }

    this.direction.mounts.forEach(({ root }) => { root.visible = true; });
    if (beat === 'taunt') this.tauntTime += dt;
    this.accomplice.animator.setExpression(beat === 'taunt' ? 'smile' : 'serious');
    this.captain.animator.setExpression('serious');
    // Continuous gallop through the insert. Ease out at the far end of
    // the canyon if the player leaves the dialogue open.
    const t = this.tauntTime;
    const gallop = 5.6;
    const flee = scene12Timeline.flee.duration!;
    const insert = scene12Timeline.purse.duration!;
    const travelTime = beat === 'flee' ? flee * progress
      : beat === 'purse' ? flee + insert * progress
      : flee + insert + 3.2 * (1 - Math.exp(-t / 3.2));
    const distance = 0.6 + gallop * travelTime;
    const speed = beat === 'taunt' ? gallop * Math.exp(-t / 3.2) : gallop;
    this.escapeRoutes.forEach((route, index) => {
      const mount = this.direction.mounts[index];
      const pace = index ? 0.96 : 1;
      const traveled = Math.min(distance * pace, route.getLength());
      const u = traveled / route.getLength();
      route.getPointAt(u, this.point);
      route.getTangentAt(u, this.tangent);
      mount.root.rotation.y = Math.atan2(this.tangent.x, this.tangent.z);
      this.direction.place(mount, this.point.x, this.point.z);
      this.ride(index, speed * pace, traveled, dt);
    });
    const lift = beat === 'flee' ? THREE.MathUtils.smoothstep(progress, 0.55, 1)
      : beat === 'purse' ? 1 : 1 - THREE.MathUtils.smoothstep(t, 0, 0.55);
    this.riderHands(1, lift, dt);
    this.positionPurse();
    this.fleeAim.copy(this.direction.mounts[0].root.position).lerp(this.direction.mounts[1].root.position, 0.5);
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

  private riderHands(index: number, reveal: number, dt: number): void {
    const socket = this.saddle[index];
    const pose = this.acting[index];
    const yaw = this.direction.mounts[index].root.rotation.y;
    socket.localToWorld(this.support.set(index ? -0.15 : -0.125, 0.36, 0.56));
    this.extraSupport.copy(index ? this.positionPurseHand(reveal)
      : socket.localToWorld(this.point.set(0.125, 0.34, 0.55)));
    this.rightNormal.set(-1, 0.25, 0).applyAxisAngle(up, yaw);
    this.leftNormal.set(1, 0.32, 0).applyAxisAngle(up, yaw);
    this.leftElbow.set(0.78, -0.8, -0.21).applyAxisAngle(up, yaw);
    const action = this.direction.mounts[index].animator.action;
    const phase = action ? action.time / action.getClip().duration : 0;
    pose.apply({
      rightHand: { target: this.support, surfaceNormal: this.rightNormal, followForearm: true,
        followContact: true, ridingGrip: true, grip: 1 },
      leftHand: { target: this.extraSupport, elbowToward: this.leftElbow, surfaceNormal: this.leftNormal, followForearm: true,
        followContact: true, ridingGrip: true, grip: index ? 0.86 : 1 },
      torsoLean: 0.08 + 0.046 * Math.sin(phase * 2 * Math.PI - 0.6),
      torsoTurn: index ? 0.28 - 0.14 * reveal : 0,
      speaking: index === 1 && this.accomplice.animator.speaking,
      lookAt: index ? socket.localToWorld(this.point.set(2.2, 0.58, 0.75)) : undefined,
    }, dt);
    this.positionReins(index, dt);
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
    this.attachRider(index);
    rider.root.position.set(0, 0, 0);
    rider.root.rotation.set(0, 0, 0);
    this.direction.play(mount, 'Run', speed);
    this.direction.play(rider, 'Ride', speed);
    const motion = mount.animator.action;
    const period = motion?.getClip().duration ?? 1;
    const previous = motion ? motion.time / period : 0;
    const cycle = (distance / camelStride + index * 0.31) % 1;
    if (motion) motion.time = period * cycle;
    mount.animator.update(dt, { sampled: true });
    rider.animator.update(dt);
    if (index === 0) this.riderHands(index, 0, dt);
    if (crossedFootfall(previous, cycle, camelContacts)) {
      const strength = Math.max(0.18, 0.82 - distance * 0.04);
      this.direction.sound?.('hoof', strength);
      this.dustOrigin.copy(mount.root.position)
        .add(this.offset.set(0, 0, -0.64).applyAxisAngle(up, mount.root.rotation.y));
      this.direction.dust?.(this.dustOrigin, strength);
    }
  }

  private positionPurseHand(reveal: number): THREE.Vector3 {
    this.acting[1].landmark('waist', this.purseWrist);
    this.point.set(lerp(0.34, 0.48, reveal), lerp(0.22, 0.46, reveal), lerp(0.38, 0.29, reveal));
    return this.purseWrist.add(this.point.applyAxisAngle(up, this.direction.mounts[1].root.rotation.y));
  }

  private positionPurse(): void {
    this.purse.visible = true;
    this.purse.position.copy(this.acting[1].gripPoint('Left', this.palm));
    this.purse.rotation.set(Math.sin(this.time * 6.8) * 0.22, this.direction.mounts[1].root.rotation.y, -0.08);
  }

  private positionReins(index: number, dt: number): void {
    const right = this.acting[index].gripPoint('Right', this.palm);
    const left = index === 0 ? this.acting[index].gripPoint('Left', this.leftPalm) : right;
    for (const [side, { line, ring }] of this.reins[index].entries()) {
      line.mesh.visible = true;
      ring.mesh.localToWorld(this.point.copy(ring.center));
      line.update(dt, this.point, side === 0 ? left : right, 0, () => 0, 0.37);
    }
  }

  private hideMountedFugitives(): void {
    this.direction.mounts.forEach(({ root }) => { root.visible = false; });
    for (const pair of this.reins) for (const { line } of pair) line.mesh.visible = false;
    this.purse.visible = false;
    this.departed = true;
  }
}
