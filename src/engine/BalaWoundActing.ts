import * as THREE from 'three';
import { type Scene12Beat } from '../core/exploration/opening';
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

/** Cut-driven ground acting for Scene 1.2: final sword strike, kneel, wound reveal, catch, and lift. */
export class BalaWoundActing {
  private readonly cassimPose: BalaCinematicActing;
  private readonly mahdiPose: BalaCinematicActing;
  private readonly wound?: THREE.Object3D;
  private readonly cassimMark = new THREE.Vector3();
  private readonly mahdiMark = new THREE.Vector3();
  private readonly saddleFoot = new THREE.Vector3();
  private readonly walkingDirection = new THREE.Vector3();
  private readonly walkingStart = new THREE.Vector3();
  private trail = new THREE.Vector3();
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
    this.walkingDirection.subVectors(this.saddleFoot, this.mahdiMark).setY(0).normalize();
    this.walkingStart.copy(this.mahdiMark).add(this.position
      .set(this.walkingDirection.z, 0, -this.walkingDirection.x).multiplyScalar(0.435))
      .addScaledVector(this.walkingDirection, -0.075);
    this.trail = trail;
    this.facing.subVectors(this.cassimMark, this.mahdiMark).setY(0).normalize();
    this.crouchMark.copy(this.mahdiMark).addScaledVector(this.facing, 0.96);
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
    }
    this.release();
    const p = progress;
    const finalSlash = beat === 'final-slash';
    const beforeWound = finalSlash || beat === 'flee' || beat === 'purse' || beat === 'taunt' || beat === 'empty-belt';
    const stumble = beat === 'stumble';
    const reveal = beat === 'reveal';
    const rise = beat === 'support';
    const catchBeat = beat === 'catch';
    const showCord = beat === 'cord' || beat === 'apology';
    const looksBelt = beat === 'empty-belt';

    const plant = catchBeat ? smoothstep(p, 0.06, 0.24) * (1 - smoothstep(p, 0.49, 0.75)) : 0;
    const catchLift = catchBeat ? 0.12 * (smoothstep(p, 0.53, 0.68) - smoothstep(p, 0.68, 0.91)) : 0;
    const riseProgress = smoothstep(p, 0.06, 0.91);
    const standing = rise ? lerp(0.26, 1, riseProgress) : catchLift;
    const expose = reveal ? smoothstep(p, 0.52, 0.90) : 0;
    const lean = catchBeat ? 0.91 * (smoothstep(p, 0.03, 0.26) - smoothstep(p, 0.51, 0.96)) : 0;

    // Place Mahdi (never walks across the desert — cut straight to mount after standing up!)
    this.place(this.mahdi, this.mahdiMark);

    // Place Cassim cleanly without pushing into Mahdi's torso during catch/venom.
    if (beforeWound) {
      this.position.copy(this.cassimMark);
    } else if (stumble) {
      const rush = smoothstep(p, 0.38, 0.73);
      this.position.copy(this.cassimMark).lerp(this.crouchMark, rush);
    } else {
      this.position.copy(rise ? this.walkingStart : this.crouchMark);
      if (rise) {
        this.position.addScaledVector(this.walkingDirection, 0.135 * (1 - riseProgress));
        this.position.addScaledVector(this.target.set(this.walkingDirection.z, 0, -this.walkingDirection.x),
          -0.115 * (1 - riseProgress));
      }
    }
    this.place(this.cassim, this.position);

    // Cut to the brothers already shoulder to shoulder, facing the saddle.
    if (rise) {
      const yaw = Math.atan2(this.walkingDirection.x, this.walkingDirection.z);
      this.mahdi.root.rotation.y = yaw;
      this.cassim.root.rotation.y = yaw;
    } else if (finalSlash) {
      this.cassim.root.rotation.y = 0.22;
      this.face(this.mahdi, this.trail, dt);
    } else {
      this.facing.copy(this.crouchMark);
      // The belt insert cuts back to Mahdi already turning towards Cassim.
      // Keep that heading throughout the weight transfer onto the knee.
      if (looksBelt) this.mahdi.root.rotation.y = Math.atan2(
        this.facing.x - this.mahdiMark.x, this.facing.z - this.mahdiMark.z);
      else this.face(this.mahdi, beforeWound ? this.trail : this.facing, dt);
      this.facing.copy(beforeWound || stumble && p < 0.31 ? this.trail : this.mahdi.root.position);
      this.face(this.cassim, this.facing, dt);
    }

    // Expressions & lip-sync
    // Tighten the eyes on the first cry, then ease into the strained reply.
    const wince = beat === 'burn' ? Math.exp(-(((elapsed - 0.20) / 0.18) ** 2)) : 0;
    this.mahdi.animator.setExpression(beforeWound ? 'serious' : 'pain', wince);
    const tension = beat === 'venom' ? 0.35 + 0.65 * smoothstep(elapsed, 0.14, 0.54)
      : beat === 'reassure' ? 1 - 0.78 * smoothstep(elapsed, 0.10, 0.56) : 1;
    this.cassim.animator.setExpression('serious', 0, tension);

    const breath = (elapsed * 0.35) % 1;
    if (finalSlash) {
      // End of Cassim's sword strike facing camera.
      const strikePhase = lerp(0.58, 0.94, smoothstep(p, 0, 1));
      this.cassim.animator.sample([['Attack', strikePhase]], dt);
      this.mahdi.animator.sample([['BattleIdle', breath]], dt);
    } else if (beforeWound) {
      this.mahdi.animator.sample([['Listening', breath]], dt);
      this.cassim.animator.sample([['Listening', breath]], dt);
    } else if (stumble) {
      // The baked stagger already eases into the drop. Keep its original
      // cadence and blend out of the belt pose before the knee takes weight.
      const phase = Math.min(1, p / 0.76);
      const weight = smoothstep(phase, 0, 0.18);
      this.mahdi.animator.sample([
        ['Listening', breath, 1 - weight],
        ['WoundStumbleKneel', phase, weight],
      ], dt);
      const kneelIn = smoothstep(p, 0.54, 0.97);
      this.cassim.animator.sample([
        ['Listening', breath, 1 - kneelIn],
        ['CrouchInspectWound', kneelIn, kneelIn],
      ], dt);
    } else {
      const collapse = catchBeat ? smoothstep(p, 0, 0.40) * (1 - smoothstep(p, 0.47, 1)) : 0;
      const catchWeight = catchBeat ? smoothstep(p, 0.03, 0.55) : beat === 'venom' ? 1
        : beat === 'cord' ? 1 - smoothstep(p, 0, 0.52) : 0;
      const kneel = 1 - standing;
      this.mahdi.animator.sample([
        ['WoundRevealFlank', expose, kneel * (1 - collapse)],
        ['WoundArmGiveOut', collapse, kneel * collapse],
        ['Listening', breath, standing],
      ], dt);
      // Stay lower than Mahdi so the shoulder carries his arm as he rises.
      const brace = rise ? 1 - 0.77 * riseProgress : kneel;
      this.cassim.animator.sample([
        ['Listening', breath, 1 - brace],
        ['CrouchInspectWound', 1, brace * (1 - catchWeight)],
        ['CatchShoulders', catchWeight, brace * catchWeight],
      ], dt);
    }

    if (lean > 0) this.bendOverPlantedHand(lean);
    if (!beforeWound) this.anchorToFloor(this.mahdi, this.ground[1]);
    this.mahdi.root.position.y -= 0.031 * plant;
    if (stumble) this.anchorToFloor(this.cassim, this.ground[0]);
    if (!beforeWound && !stumble) {
      const crouch = 1 - standing;
      this.anchorToFloor(this.cassim, this.ground[0]);
      if (rise) {
        this.cassim.root.position.y -= 0.085 * smoothstep(riseProgress, 0.08, 0.74);
        this.plantStand(1 - 0.77 * riseProgress, this.walkingStart);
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
      this.wound.visible = !beforeWound && !stumble && (!reveal || p > 0.45);
      if (this.wound instanceof THREE.Mesh && this.wound.material.color) {
        const stain = reveal ? smoothstep(p, 0.45, 0.65) : 1;
        this.wound.material.color.setHex(0xe74431).multiplyScalar(1 - 0.43 * stain);
      }
    }

    if (finalSlash) {
      this.cues(beat, elapsed, p);
      this.lastElapsed = elapsed;
      return;
    }

    this.mahdiPose.landmark('head', this.headB);
    this.cassimPose.landmark('head', this.headA);
    this.woundPoint(this.woundCenter);

    if (looksBelt || stumble && p < 0.68) this.mahdiPose.landmark('waist', this.chest);
    else this.chest.copy(this.headA);
    if (beforeWound && !looksBelt) this.chest.copy(this.trail);
    if (showCord) this.mahdiPose.landmark('waist', this.chest).addScaledVector(up, 0.09);
    if (catchBeat) {
      this.target.copy(this.mahdiMark).add(this.position.set(0.07, 0.04, 0.63)
        .applyAxisAngle(up, this.mahdi.root.rotation.y));
      this.chest.lerp(this.target, smoothstep(p, 0.03, 0.2) * (1 - smoothstep(p, 0.57, 0.93)));
    }

    const holdsCut = !beforeWound && (!stumble || p > 0.16);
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
    const yaw = this.mahdi.root.rotation.y;
    if (rise) {
      // Mahdi's upper arm rests across the back of Cassim's right shoulder.
      // His wrist hangs in front of Cassim's collar, clear of the neck.
      this.joint(this.cassim, 'RightArm', freeHand);
      freeHand.add(this.position.set(0.075, -0.035, 0.17).applyAxisAngle(up, yaw));
      this.supportingElbow.set(0.1, 1, -0.45).applyAxisAngle(up, yaw);
      this.chest.copy(this.saddleFoot);
    }
    this.normal.copy(ahead).applyAxisAngle(up, yaw);
    this.fingers.copy(rise ? up : this.normal);
    if (rise) this.fingers.negate();
    this.mahdiPose.apply({
      lookAt: this.chest,
      eyeTarget: beat === 'burn' && elapsed < 0.55 ? this.woundCenter
        : beat === 'apology' && elapsed > 0.48 ? this.headA : undefined,
      torsoLean: rise ? 0.12 * standing : stumble ? 0.19 * (1 - smoothstep(p, 0.66, 0.94)) : 0,
      speaking: this.mahdi.animator.speaking,
      rightHand: holdsCut ? { target: this.right, grip: 0.16,
        surfaceNormal: this.woundNormal, fingersToward: this.woundFingers } : undefined,
      leftHand: looksBelt || showCord || rise || catchBeat
        ? { target: freeHand, grip: showCord ? 0.38 : rise ? 0.24 : 0,
          planted: rise, surfaceNormal: rise ? this.normal : plant > 0 ? up : undefined, fingersToward: this.fingers,
          elbowToward: rise ? this.supportingElbow : undefined } : undefined,
    }, dt);
    this.cordVisible = showCord;
    if (showCord) this.mahdiPose.landmark('leftPalm', this.cordGrip);

    // Let the authored CatchShoulders clip drive Cassim's arms cleanly during catch/venom
    // without procedural arm IK folding his elbows backward through his torso.
    if (rise) {
      // Brace the back with the inside arm and secure Mahdi's wrist
      // with the outside hand. Keep the two elbows on opposite sides.
      this.mahdiPose.landmark('leftHand', this.left)
        .add(this.position.set(0.058, -0.005, 0.05).applyAxisAngle(up, yaw));
      this.joint(this.mahdi, 'Spine1', this.right)
        .add(this.target.set(0.015, 0, -0.13).applyAxisAngle(up, yaw));
      this.supportingElbow.set(-0.2, -0.7, -1).applyAxisAngle(up, yaw);
      this.normal.set(0, 0, -1).applyAxisAngle(up, yaw);
      this.fingers.set(-1, 0.1, 0).applyAxisAngle(up, yaw);
      this.target.set(0, -1, 0.75).applyAxisAngle(up, yaw);
    }
    const inspecting = reveal && p > 0.35 || beat === 'reassure';
    this.cassimPose.apply({
      lookAt: beforeWound || stumble && p < 0.31 ? this.trail
        : inspecting ? this.woundCenter : showCord ? this.cordGrip : this.headB,
      eyeTarget: beat === 'venom' && elapsed < 0.46 ? this.woundCenter
        : beat === 'reassure' && elapsed > 0.32 ? this.headB : undefined,
      torsoLean: rise ? 0.14 : beforeWound || stumble ? 0 : 0.12,
      speaking: this.cassim.animator.speaking,
      rightHand: rise ? { target: this.right, grip: 0.22, planted: true, elbowToward: this.supportingElbow,
        surfaceNormal: this.normal, fingersToward: this.fingers } : undefined,
      leftHand: rise ? { target: this.left, grip: 0.46, planted: true,
        surfaceNormal: this.target, fingersToward: this.fingers } : undefined,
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

  private plantStand(crouch: number, anchor = this.crouchMark): void {
    const yaw = this.cassim.root.rotation.y;
    this.facingForward.copy(ahead).applyAxisAngle(up, yaw);
    for (const leg of this.cassimLegs) {
      this.target.copy(leg.neutral);
      this.target.x *= 1 + crouch * 0.38;
      this.target.z += crouch * (leg.neutral.x < 0 ? 0.16 : 0.09);
      this.target.applyAxisAngle(up, yaw).add(anchor);
      this.target.y = this.floor(this.target) + leg.neutral.y;
      leg.plant(this.target, this.facingForward, smoothstep(crouch, 0, 0.23));
    }
  }

  private bendOverPlantedHand(weight: number): void {
    const spine = this.spine;
    if (!spine?.parent) return;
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

  private cues(beat: Scene12Beat, elapsed: number, _progress: number): void {
    const reaches = (time: number) => this.lastElapsed < time && elapsed >= time;
    if (beat === 'stumble') {
      if (reaches(1.16)) this.direction.sound('knee');
      if (reaches(0.88)) this.direction.footstep(0.45);
    }
    if (beat === 'reveal' && reaches(0.18) || beat === 'catch' && reaches(0.45)) this.direction.sound('gasp');
  }
}
