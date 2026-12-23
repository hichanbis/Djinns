import * as THREE from 'three';
import { scene12Timeline, type Scene12Beat } from '../core/exploration/opening';
import { prepareListeningPose, BalaCinematicActing } from './BalaCinematicActing';
import { BalaGroundContact } from './BalaGroundContact';
import type { Actor } from './DesertScene';

interface WoundDirection {
  place(actor: Actor, x: number, z: number): void;
  heightAt?(x: number, z: number): number;
  footstep(intensity: number): void;
  sound(cue: 'scrape' | 'knee' | 'gasp'): void;
}


interface GroundSamples {
  mesh: THREE.SkinnedMesh;
  indices: number[];
}

const { smoothstep, lerp } = THREE.MathUtils;
const up = new THREE.Vector3(0, 1, 0);
const ahead = new THREE.Vector3(0, 0, 1);

/** The supported return remains on the ground until the mount sequence takes over. */
export class BalaWoundActing {
  private readonly cassimPose: BalaCinematicActing;
  private readonly mahdiPose: BalaCinematicActing;
  private readonly wound?: THREE.Object3D;
  private readonly cassimMark = new THREE.Vector3();
  private readonly mahdiMark = new THREE.Vector3();
  private readonly saddleFoot = new THREE.Vector3();
  private readonly companionFoot = new THREE.Vector3();
  private readonly walkingStart = new THREE.Vector3();
  private readonly walkingDirection = new THREE.Vector3();
  private trail = new THREE.Vector3();
  private readonly chaseMark = new THREE.Vector3();
  private readonly crouchMark = new THREE.Vector3();
  private readonly facing = new THREE.Vector3();
  private readonly position = new THREE.Vector3();
  private readonly headA = new THREE.Vector3();
  private readonly headB = new THREE.Vector3();
  private readonly chest = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly left = new THREE.Vector3();
  private readonly cordGrip = new THREE.Vector3();
  private readonly woundCenter = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  private readonly fingers = new THREE.Vector3();
  private readonly woundNormal = new THREE.Vector3();
  private readonly woundFingers = new THREE.Vector3();
  private readonly supportingElbow = new THREE.Vector3();
  private readonly facingForward = new THREE.Vector3();
  private readonly mahdiLegs: readonly BalaGroundContact[];
  private readonly cassimLegs: readonly BalaGroundContact[];
  private readonly vertex = new THREE.Vector3();
  private readonly hingeAxis = new THREE.Vector3();
  private readonly hinge = new THREE.Quaternion();
  private readonly spine: THREE.Object3D | undefined;
  private readonly ground: [GroundSamples | undefined, GroundSamples | undefined];
  private readonly lowestPoint = new THREE.Vector3();
  private beat: Scene12Beat | null = null;
  private lastElapsed = 0;
  private footfall = 0;
  private readonly pivot = Array.from({ length: 4 }, () => ({
    point: new THREE.Vector3(), rotation: new THREE.Quaternion(),
  }));
  private readonly soleRotation = new THREE.Quaternion();
  private cordVisible = false;

  constructor(
    private readonly cassim: Actor,
    private readonly mahdi: Actor,
    private readonly direction: WoundDirection,
  ) {
    prepareListeningPose(cassim.clips);
    prepareListeningPose(mahdi.clips);
    this.cassimPose = new BalaCinematicActing(cassim.terrainPivot.children[0]);
    this.mahdiPose = new BalaCinematicActing(mahdi.terrainPivot.children[0]);
    this.wound = mahdi.root.getObjectByName('BattleWound');
    if (this.wound) this.wound.frustumCulled = false;
    this.spine = mahdi.root.getObjectByName('mixamorigSpine');
    this.ground = [this.groundSamples(cassim), this.groundSamples(mahdi)];
    this.mahdiLegs = (['Left', 'Right'] as const).map((side) => new BalaGroundContact(mahdi.root, side));
    this.cassimLegs = (['Left', 'Right'] as const).map((side) => new BalaGroundContact(cassim.root, side));
  }

  public get cordHand(): THREE.Vector3 | undefined {
    return this.cordVisible ? this.cordGrip : undefined;
  }

  public begin(cassimCamp: THREE.Vector3, mahdiCamp: THREE.Vector3, mountFoot: THREE.Vector3, trail: THREE.Vector3): void {
    this.cassimMark.copy(cassimCamp);
    this.mahdiMark.copy(mahdiCamp);
    this.saddleFoot.copy(mountFoot);
    this.companionFoot.copy(mountFoot).add(this.position.set(-0.4, 0, -0.32));
    this.walkingDirection.subVectors(this.saddleFoot, this.mahdiMark).setY(0).normalize();
    this.walkingStart.copy(this.mahdiMark).add(this.position
      .set(this.walkingDirection.z, 0, -this.walkingDirection.x).multiplyScalar(0.55))
      .addScaledVector(this.walkingDirection, -0.12);
    this.trail = trail;
    this.facing.subVectors(this.cassimMark, this.mahdiMark).setY(0).normalize();
    this.crouchMark.copy(this.mahdiMark).addScaledVector(this.facing, 0.85);
    this.crouchMark.x -= this.facing.z * 0.16;
    this.crouchMark.z += this.facing.x * 0.16;
    this.beat = null;
    this.cordVisible = false;
    if (this.wound) this.wound.visible = false;
    for (const actor of [this.cassim, this.mahdi]) {
      actor.animator.reset();
      actor.animator.sample([['Idle', 0.1]], 0);
    }
    this.calibrateSoles(this.mahdi, this.mahdiLegs, this.ground[1]);
    this.calibrateSoles(this.cassim, this.cassimLegs, this.ground[0]);
  }

  public release(): void {
    this.cassimPose.restore();
    this.mahdiPose.restore();
    this.mahdiLegs.forEach((leg) => leg.restore());
    this.cassimLegs.forEach((leg) => leg.restore());
    this.cordVisible = false;
  }

  public woundPoint(out: THREE.Vector3): THREE.Vector3 {
    if (!(this.wound instanceof THREE.SkinnedMesh)) {
      return this.mahdiPose.landmark('waist', out);
    }
    // Refresh the attached bind matrix and the sibling armature after posing.
    this.mahdi.root.updateMatrixWorld(true);
    out.set(0, 0, 0);
    const count = this.wound.geometry.getAttribute('position').count;
    const step = Math.max(1, Math.floor(count / 12));
    let samples = 0;
    for (let index = 0; index < count; index += step) {
      this.wound.getVertexPosition(index, this.vertex).applyMatrix4(this.wound.matrixWorld);
      out.add(this.vertex);
      samples++;
    }
    return out.divideScalar(Math.max(1, samples));
  }

  public update(beat: Scene12Beat, elapsed: number, progress: number, dt: number): void {
    if (this.beat !== beat) {
      this.beat = beat;
      this.lastElapsed = 0;
      this.footfall = 0;
      if (beat === 'support') {
        // Read the last displayed contacts before release restores the mixer pose.
        [...this.mahdiLegs, ...this.cassimLegs].forEach((leg, index) => {
          const { point, rotation } = this.pivot[index];
          leg.captureStance(point, rotation);
        });
      }
      if (beat === 'stumble') {
        this.facing.subVectors(this.trail, this.cassimMark).setY(0).normalize();
        this.chaseMark.copy(this.cassimMark).addScaledVector(this.facing, 0.51);
      }
    }
    this.release();
    const p = progress;
    const beforeWound = beat === 'retreat' || beat === 'purse';
    const stumble = beat === 'stumble';
    const reveal = beat === 'reveal';
    const rise = beat === 'support';
    const catchBeat = beat === 'catch';
    const showCord = beat === 'cord' || beat === 'apology';
    const plant = catchBeat ? smoothstep(p, 0.06, 0.24) * (1 - smoothstep(p, 0.49, 0.75)) : 0;
    const catchLift = catchBeat ? 0.12 * (smoothstep(p, 0.53, 0.68) - smoothstep(p, 0.68, 0.91)) : 0;
    const standing = rise ? smoothstep(p, 0.15, 0.41) : catchLift;
    const walk = rise ? smoothstep(p, 0.36, 1) : 0;
    const travel = Math.min(1, walk * 7 / 6);
    const expose = reveal ? smoothstep(p, 0.66, 0.93) : 0;
    const reachSide = rise ? smoothstep(p, 0.03, 0.255) : 0;
    const lean = catchBeat ? 0.91 * (smoothstep(p, 0.03, 0.26) - smoothstep(p, 0.51, 0.96)) : 0;

    this.place(this.mahdi, this.position.copy(this.mahdiMark).lerp(this.saddleFoot, travel));
    const chase = stumble ? smoothstep(p, 0, 0.28) : 0;
    const back = stumble ? smoothstep(p, 0.52, 1) : 0;
    const towardMount = rise ? smoothstep(p, 0.12, 0.42) : 0;
    if (stumble) this.position.copy(this.cassimMark).lerp(this.chaseMark, chase).lerp(this.crouchMark, back);
    else if (beforeWound) this.position.copy(this.cassimMark);
    else this.position.copy(this.crouchMark).lerp(this.walkingStart, reachSide).lerp(this.companionFoot, travel);
    const closeSupport = catchBeat ? smoothstep(p, 0.31, 0.75) : beat === 'venom' ? 1
      : beat === 'cord' ? 1 - smoothstep(p, 0, 0.55) : 0;
    this.position.lerp(this.mahdiMark, closeSupport * 0.15 * (1 - walk));
    this.place(this.cassim, this.position);

    this.facing.copy(this.crouchMark);
    if (towardMount > 0) this.facing.lerp(this.position.copy(this.mahdi.root.position)
      .addScaledVector(this.walkingDirection, 1.65), towardMount);
    this.face(this.mahdi, this.facing, dt);
    this.facing.copy(beforeWound || stumble && p < 0.45 ? this.trail : this.mahdi.root.position);
    if (towardMount > 0) this.facing.lerp(this.position.copy(this.cassim.root.position)
      .addScaledVector(this.walkingDirection, 1.65), towardMount);
    this.face(this.cassim, this.facing, dt);

    const line = scene12Timeline[beat].line;
    const speaking = line && elapsed < line.text.length / 16;
    this.mahdi.animator.setExpression(beforeWound ? 'serious' : 'pain');
    this.cassim.animator.setExpression('serious');
    this.mahdi.animator.setSpeaking(!!speaking && line.speaker === 'Mahdi');
    this.cassim.animator.setSpeaking(!!speaking && line.speaker === 'Cassim');
    const breath = (elapsed * 0.35) % 1;
    if (beforeWound) {
      this.mahdi.animator.sample([['Listening', breath]], dt);
      this.cassim.animator.sample([['Listening', breath]], dt);
    } else if (stumble) {
      this.mahdi.animator.sample([['WoundStumbleKneel', smoothstep(p, 0, 0.91)]], dt);
      const stepWeight = (smoothstep(p, 0, 0.07) - smoothstep(p, 0.24, 0.36))
        + (smoothstep(p, 0.53, 0.62) - smoothstep(p, 0.88, 1));
      const step = p < 0.43 ? 0.41 + chase * 0.5 : 0.39 + back * 0.58;
      this.cassim.animator.sample([['Listening', breath, 1 - stepWeight], ['Walk', step, stepWeight]], dt);
    } else {
      const gait = smoothstep(walk, 0, 0.13) * (1 - smoothstep(walk, 0.88, 1));
      const collapse = catchBeat ? smoothstep(p, 0, 0.40) * (1 - smoothstep(p, 0.47, 1)) : 0;
      const inspect = reveal ? smoothstep(p, 0, 0.49) : 1;
      const catchWeight = catchBeat ? smoothstep(p, 0.03, 0.55) : beat === 'venom' ? 1
        : beat === 'cord' ? 1 - smoothstep(p, 0, 0.52) : 0;
      const kneel = 1 - standing;
      this.mahdi.animator.sample([
        ['WoundRevealFlank', expose, kneel * (1 - collapse)],
        ['WoundArmGiveOut', collapse, kneel * collapse],
        ['Listening', breath, standing * (1 - gait)],
        ['SupportedWalkLoop', (0.25 + walk * 3.5) % 1, standing * gait],
      ], dt);
      this.cassim.animator.sample([
        ['Listening', breath, 1 - inspect * kneel - gait],
        ['CrouchInspectWound', inspect, inspect * kneel * (1 - catchWeight)],
        ['CatchShoulders', catchWeight, kneel * catchWeight],
        ['SupportedWalkLoop', (0.75 + walk * 3.5) % 1, gait],
      ], dt);
    }

    if (lean > 0) this.bendOverPlantedHand(lean);
    if (!beforeWound) this.anchorToFloor(this.mahdi, this.ground[1]);
    this.mahdi.root.position.y -= 0.031 * plant;
    if (stumble) this.anchorToFloor(this.cassim, this.ground[0]);
    if (!beforeWound && !stumble) {
      const crouch = (reveal ? smoothstep(p, 0, 0.42) : 1) * (1 - standing);
      this.anchorToFloor(this.cassim, this.ground[0]);
      if (rise) {
        this.plantWalk(this.mahdi, this.mahdiLegs, this.mahdiMark, this.saddleFoot, walk, 0, p);
        this.plantWalk(this.cassim, this.cassimLegs, this.walkingStart, this.companionFoot, walk, 1, p);
      } else {
        this.plantStand(crouch);
        this.facingForward.copy(ahead).applyAxisAngle(up, this.mahdi.root.rotation.y);
        const leg = this.mahdiLegs[1];
        this.target.set(-0.19, 0, lerp(0.105, leg.neutral.z, standing))
          .applyAxisAngle(up, this.mahdi.root.rotation.y).add(this.mahdiMark);
        this.target.y = this.floor(this.target) + leg.neutral.y;
        leg.plant(this.target, this.facingForward, 1 - standing * 0.45);
      }
    }
    if (this.wound) {
      this.wound.visible = !beforeWound && !stumble && (!reveal || p > 0.46);
      if (this.wound instanceof THREE.Mesh && this.wound.material.color) {
        const stain = reveal ? smoothstep(p, 0.46, 0.65) : 1;
        this.wound.material.color.setHex(0xe74431).multiplyScalar(1 - 0.43 * stain);
      }
    }
    this.mahdiPose.landmark('head', this.headB);
    this.cassimPose.landmark('head', this.headA);
    this.woundPoint(this.woundCenter);
    const looksBelt = beat === 'purse' || stumble && p < 0.33;
    if (looksBelt) this.mahdiPose.landmark('waist', this.chest);
    else this.chest.copy(this.headA);
    if (beat === 'burn') this.chest.lerp(this.trail, (1 - smoothstep(elapsed, 0.22, 1.28)) * 0.62);
    if (beforeWound && !looksBelt) this.chest.copy(this.trail);
    if (rise) {
      // Follow the saddle ahead rather than the fleeing men behind Mahdi.
      this.target.copy(this.saddleFoot).addScaledVector(this.walkingDirection, 0.8);
      this.target.y += 0.98;
      this.chest.lerp(this.target, smoothstep(p, 0.23, 0.43));
    }
    if (showCord) this.mahdiPose.landmark('waist', this.chest).addScaledVector(up, 0.09);
    if (catchBeat) {
      this.target.copy(this.mahdiMark).add(this.position.set(0.07, 0.04, 0.63)
        .applyAxisAngle(up, this.mahdi.root.rotation.y));
      this.chest.lerp(this.target, smoothstep(p, 0.03, 0.2) * (1 - smoothstep(p, 0.57, 0.93)));
    }

    // At first the authored pose presses into the cut. Lift only the hand to reveal it.
    const holdsCut = !beforeWound && (!stumble || p > 0.20);
    this.right.set(lerp(-0.102, -0.19, expose), 0.005 - expose * 0.105, lerp(0.024, 0.15, expose))
      .applyAxisAngle(up, this.mahdi.root.rotation.y).add(this.woundCenter);
    this.woundNormal.set(-0.65, 0, 0.76).applyAxisAngle(up, this.mahdi.root.rotation.y);
    this.woundFingers.set(0.72, -0.30, 0.68).applyAxisAngle(up, this.mahdi.root.rotation.y);
    if (catchBeat) {
      this.joint(this.mahdi, 'Spine', this.target).add(this.position.set(-0.17, -0.075, 0.085)
        .applyAxisAngle(up, this.mahdi.root.rotation.y));
      this.right.lerp(this.target, plant);
      this.woundNormal.set(-0.9, 0, 0.26).applyAxisAngle(up, this.mahdi.root.rotation.y);
      this.woundFingers.set(0.06, 0.63, 0.77).applyAxisAngle(up, this.mahdi.root.rotation.y);
    }
    const freeHand = this.mahdiPose.landmark('waist', this.left);
    this.position.set(0.12, -0.02, 0.14).applyAxisAngle(up, this.mahdi.root.rotation.y);
    if (showCord) {
      const lift = beat === 'cord' ? smoothstep(p, 0.08, 0.76) : 1;
      this.position.set(lerp(0.02, 0.24, lift), lerp(-0.04, 0.25, lift), lerp(0.13, 0.30, lift))
        .applyAxisAngle(up, this.mahdi.root.rotation.y);
      this.position.y += Math.sin(elapsed * 3.4) * 0.003 * lift;
    }
    freeHand.add(this.position);
    if (catchBeat) {
      this.target.set(0.24, 0, 0.36).applyAxisAngle(up, this.mahdi.root.rotation.y).add(this.mahdiMark);
      this.target.y = this.floor(this.target) + 0.044;
      freeHand.lerp(this.target, smoothstep(p, 0.02, 0.23) * (1 - smoothstep(p, 0.49, 0.9)));
    }
    const supported = rise && p > 0.12;
    if (supported) {
      this.joint(this.cassim, 'RightArm', this.target);
      this.position.set(0.045, 0.075, 0.13).applyAxisAngle(up, this.cassim.root.rotation.y);
      freeHand.lerp(this.target.add(this.position), smoothstep(p, 0.12, 0.42));
      this.supportingElbow.set(0.74, lerp(-0.42, 0.62, towardMount), 0.72)
        .applyAxisAngle(up, this.mahdi.root.rotation.y);
    }
    this.normal.copy(ahead).applyAxisAngle(up, this.mahdi.root.rotation.y);
    this.fingers.copy(this.normal);
    this.mahdiPose.apply({
      lookAt: this.chest,
      torsoLean: rise ? 0.14 * standing : 0,
      rightHand: holdsCut ? { target: this.right, grip: 0.16,
        surfaceNormal: this.woundNormal, fingersToward: this.woundFingers } : undefined,
      leftHand: looksBelt || showCord || supported || catchBeat
        ? { target: freeHand, grip: showCord ? 0.38 : supported ? 0.24 : 0,
          surfaceNormal: plant > 0 ? up : undefined, fingersToward: this.fingers,
          elbowToward: supported ? this.supportingElbow : undefined } : undefined,
    }, dt);
    this.cordVisible = showCord;
    if (showCord) this.mahdiPose.landmark('leftPalm', this.cordGrip);

    const catching = catchBeat && p > 0.40 || beat === 'venom' || supported;
    this.normal.subVectors(this.cassim.root.position, this.mahdi.root.position).setY(0).normalize();
    this.joint(this.mahdi, 'LeftArm', this.right).addScaledVector(this.normal, 0.07).addScaledVector(up, -0.055);
    this.joint(this.mahdi, 'RightArm', this.left).addScaledVector(this.normal, 0.07).addScaledVector(up, -0.055);
    if (supported) {
      this.mahdiPose.landmark('leftHand', this.left).addScaledVector(up, 0.02);
      this.joint(this.mahdi, 'Spine1', this.right).add(this.target.set(-0.07, -0.035, -0.155)
        .applyAxisAngle(up, this.mahdi.root.rotation.y));
    }
    this.fingers.set(0, -1, 0);
    const inspecting = reveal && p > 0.41 || rise && p < 0.14;
    this.cassimPose.apply({
      lookAt: beforeWound || stumble && p < 0.45 ? this.trail
        : inspecting ? this.woundCenter : showCord ? this.cordGrip : this.headB,
      torsoLean: catching ? 0.20 : beforeWound || stumble ? 0 : 0.19,
      rightHand: catching ? { target: this.right, grip: 0.22,
        surfaceNormal: this.normal, fingersToward: this.fingers } : undefined,
      leftHand: catching ? { target: this.left, grip: 0.24,
        surfaceNormal: this.normal, fingersToward: this.fingers } : undefined,
    }, dt);

    this.cues(beat, elapsed, p);
    this.lastElapsed = elapsed;
  }

  private place(actor: Actor, position: THREE.Vector3): void {
    actor.root.visible = true;
    this.direction.place(actor, position.x, position.z);
  }

  private joint(actor: Actor, name: string, out: THREE.Vector3): THREE.Vector3 {
    return actor.root.getObjectByName(`mixamorig${name}`)!.getWorldPosition(out);
  }

  private floor(point: THREE.Vector3): number {
    return this.direction.heightAt?.(point.x, point.z) ?? 0;
  }

  private calibrateSoles(actor: Actor, legs: readonly BalaGroundContact[], samples: GroundSamples | undefined): void {
    actor.root.updateMatrixWorld(true);
    for (const leg of legs) {
      leg.calibrate();
      if (!samples) continue;
      let soleY = Infinity;
      for (const index of samples.indices) {
        samples.mesh.getVertexPosition(index, this.vertex).applyMatrix4(samples.mesh.matrixWorld);
        actor.root.worldToLocal(this.vertex);
        if (Math.abs(this.vertex.x - leg.neutral.x) < 0.13 && Math.abs(this.vertex.z - leg.neutral.z) < 0.23) {
          soleY = Math.min(soleY, this.vertex.y);
        }
      }
      if (Number.isFinite(soleY)) leg.neutral.y -= THREE.MathUtils.clamp(soleY + 0.005, -0.018, 0.045);
    }
  }

  private plantStand(crouch: number): void {
    const yaw = this.cassim.root.rotation.y;
    this.facingForward.copy(ahead).applyAxisAngle(up, yaw);
    for (const leg of this.cassimLegs) {
      this.target.copy(leg.neutral);
      this.target.x *= 1 + crouch * 0.38;
      this.target.z += crouch * (leg.neutral.x < 0 ? 0.16 : 0.09);
      this.target.applyAxisAngle(up, yaw).add(this.crouchMark);
      this.target.y = this.floor(this.target) + leg.neutral.y;
      leg.plant(this.target, this.facingForward, smoothstep(crouch, 0, 0.23));
    }
  }

  private plantWalk(
    actor: Actor,
    legs: readonly BalaGroundContact[],
    from: THREE.Vector3,
    to: THREE.Vector3,
    progress: number,
    lead: number,
    rise: number,
  ): void {
    // Alternate between a stationary world-space sole and a lightly lifted
    // swing foot. The last step gathers the trailing foot at the stirrup.
    const steps = 7;
    const phase = progress * steps;
    const index = Math.min(steps - 1, Math.floor(phase));
    const swing = phase - index;
    const yaw = Math.atan2(this.walkingDirection.x, this.walkingDirection.z);
    const weightBearing = smoothstep(progress, 0, 0.13) * (1 - smoothstep(progress, 0.90, 1));
    actor.root.position.y -= (lead ? 0.081 : 0.089) * weightBearing;
    // Knees follow the body through the pivot. Interpolate directions
    // across the angle wrap (Cassim's heading passes through 2π).
    this.facingForward.copy(ahead).applyAxisAngle(up, actor.root.rotation.y)
      .lerp(this.walkingDirection, smoothstep(rise, 0.28, 0.48)).normalize();
    for (const [side, leg] of legs.entries()) {
      const stepping = (index + lead) % 2 === side;
      const stance = stepping
        ? lerp(Math.max(0, index - 1), index + 1, smoothstep(swing, 0, 1)) : index;
      const fraction = Math.min(1, stance / (steps - 1));
      this.target.copy(leg.neutral).applyAxisAngle(up, yaw).add(this.position.copy(from).lerp(to, fraction));
      this.target.y = this.floor(this.target) + leg.neutral.y + (stepping ? 0.087 * Math.sin(swing * Math.PI) : 0);
      // Reorient each sole only while that foot is lifted. The second
      // landing coincides with the start of the first supported stride.
      const start = this.pivot[lead * 2 + side];
      const turn = side === 1 ? smoothstep(rise, 0.035, 0.20) : smoothstep(rise, 0.20, 0.36);
      this.soleRotation.setFromAxisAngle(up, yaw);
      if (turn < 1) {
        this.target.lerp(start.point, 1 - turn);
        this.target.y += 0.075 * Math.sin(Math.PI * turn);
        this.soleRotation.slerp(start.rotation, 1 - turn);
      }
      leg.plant(this.target, this.facingForward, 1, this.soleRotation);
    }
  }

  private bendOverPlantedHand(weight: number): void {
    const spine = this.spine;
    if (!spine?.parent) return;
    // The support arm can't reach the ground from an upright kneel. Hinge at
    // the lower back and keep the planted foot and knee in the authored clip.
    spine.parent.getWorldQuaternion(this.hinge).invert();
    this.hingeAxis.set(1, 0, 0).applyAxisAngle(up, this.mahdi.root.rotation.y).applyQuaternion(this.hinge);
    spine.quaternion.premultiply(this.hinge.setFromAxisAngle(this.hingeAxis, weight * 0.63));
    spine.parent.getWorldQuaternion(this.hinge).invert();
    this.hingeAxis.copy(ahead).applyAxisAngle(up, this.mahdi.root.rotation.y).applyQuaternion(this.hinge);
    spine.quaternion.premultiply(this.hinge.setFromAxisAngle(this.hingeAxis, -weight * 0.12));
  }

  private groundSamples(actor: Actor): GroundSamples | undefined {
    let mesh: THREE.SkinnedMesh | undefined;
    actor.root.traverse((object) => {
      if (object instanceof THREE.SkinnedMesh && (!mesh
        || object.geometry.getAttribute('position').count > mesh.geometry.getAttribute('position').count)) mesh = object;
    });
    if (!mesh) return undefined;
    const positions = mesh.geometry.getAttribute('position');
    const lowerBody: number[] = [];
    for (let index = 0; index < positions.count; index++) {
      if (positions.getY(index) < 0.50) lowerBody.push(index);
    }
    const stride = Math.max(1, Math.floor(lowerBody.length / 120));
    return { mesh, indices: lowerBody.filter((_index, offset) => offset % stride === 0) };
  }

  private anchorToFloor(actor: Actor, samples: GroundSamples | undefined): void {
    if (!samples?.indices.length) return;
    actor.root.updateMatrixWorld(true);
    this.lowestPoint.set(0, Infinity, 0);
    for (const index of samples.indices) {
      samples.mesh.getVertexPosition(index, this.vertex).applyMatrix4(samples.mesh.matrixWorld);
      if (this.vertex.y < this.lowestPoint.y) this.lowestPoint.copy(this.vertex);
    }
    const floor = this.direction.heightAt?.(this.lowestPoint.x, this.lowestPoint.z) ?? actor.root.position.y;
    actor.root.position.y += THREE.MathUtils.clamp(floor - 0.006 - this.lowestPoint.y, -0.035, 0.16);
  }

  private face(actor: Actor, point: THREE.Vector3, dt: number): void {
    const dx = point.x - actor.root.position.x;
    const dz = point.z - actor.root.position.z;
    if (Math.hypot(dx, dz) < 0.04) return;
    const angle = Math.atan2(dx, dz) - actor.root.rotation.y;
    actor.root.rotation.y += Math.atan2(Math.sin(angle), Math.cos(angle)) * (1 - Math.exp(-8 * dt));
  }

  private cues(beat: Scene12Beat, elapsed: number, progress: number): void {
    const reaches = (time: number) => this.lastElapsed < time && elapsed >= time;
    if (beat === 'stumble') {
      if (reaches(0.12)) this.direction.footstep(0.42);
      if (reaches(0.34)) this.direction.sound('scrape');
      if (reaches(1.0)) this.direction.sound('knee');
    }
    if (beat === 'reveal' && reaches(0.18) || beat === 'catch' && reaches(0.55)) this.direction.sound('gasp');
    if (beat === 'support' && progress > 0.36) {
      const step = Math.floor(smoothstep(progress, 0.36, 1) * 7);
      if (step > this.footfall) {
        this.footfall = step;
        this.direction.footstep(0.31);
      }
    }
  }
}
