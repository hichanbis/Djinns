import { camelStride } from './animation/CamelGait';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clone as cloneRig } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { LAYBY_COVER_ROCKS } from '../core/exploration/desertColliders';
import { CrouchingDromedary } from './CrouchingDromedary';
import { convertObjectToCelShading, type LoadedModel } from './modelLoader';
import { createDjinnsCelMaterial } from './rendering/DjinnsCelMaterial';

type GroundHeight = (x: number, z: number) => number;
type Leads = readonly [THREE.Vector3 | null, THREE.Vector3 | null];
type Place = readonly [x: number, z: number];

export interface DromedaryTravel {
  position: THREE.Vector3;
  heading: number;
  distance: number;
  speed: number;
  crouch?: number;
}

const camp = {
  tree: [-4.5, -8.65],
} satisfies Record<string, Place>;

const arrivals = [
  { start: [0.1, 2.3], end: [1.35, -7.55] },
  { start: [2.67, 3.78], end: [3.45, -7.3] },
] as const;

const ropeSides = 6;
const ropeSections = 23;
const ropeRadius = 0.0065;
const forward = new THREE.Vector3(0, 0, 1);
const side = new THREE.Vector3(1, 0, 0);

function randomSource(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

function staticMesh(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function taperedBranch(points: readonly THREE.Vector3[], start: number, end: number, phase: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([...points]);
  const sections = 12;
  const sides = 14;
  const frames = curve.computeFrenetFrames(sections, false);
  const vertices: number[] = [];
  const colors: number[] = [];
  const triangles: number[] = [];
  const darkBark = new THREE.Color(0x5d4938);
  const lightBark = new THREE.Color(0x8e7250);
  const tint = new THREE.Color();
  for (let row = 0; row <= sections; row += 1) {
    const time = row / sections;
    const center = curve.getPointAt(time);
    for (let column = 0; column < sides; column += 1) {
      const angle = column / sides * Math.PI * 2;
      const ridge = 0.5 + 0.5 * Math.sin(angle * 7 + phase + 1.7 * time + 0.4 * Math.sin(time * 6));
      const radius = THREE.MathUtils.lerp(start, end, time ** 0.73)
        * (0.94 + 0.075 * ridge + 0.11 * Math.sin(angle * 3 + phase + time * 1.6));
      const vertex = center.clone()
        .addScaledVector(frames.normals[row], radius * Math.cos(angle))
        .addScaledVector(frames.binormals[row], radius * Math.sin(angle));
      vertices.push(vertex.x, vertex.y, vertex.z);
      const weathering = THREE.MathUtils.clamp(ridge * 0.68 + 0.11 * Math.sin(time * 15 + phase), 0, 1);
      tint.copy(darkBark).lerp(lightBark, weathering);
      colors.push(tint.r, tint.g, tint.b);
      if (row === sections) continue;
      const a = row * sides + column;
      const b = row * sides + (column + 1) % sides;
      triangles.push(a, b, a + sides, b, b + sides, a + sides);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  return geometry;
}

/** Wind-pruned desert tree with open space between the separate boughs. */
function buildTree(heightAt: GroundHeight): THREE.Group {
  const root = new THREE.Group();
  root.name = 'Acacia at the lay-by';
  root.position.set(camp.tree[0], heightAt(...camp.tree) - 0.03, camp.tree[1]);
  const rng = randomSource(407);
  const vector = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const bark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97 });
  const wood = [
    taperedBranch([
      vector(0, -0.12, 0), vector(0.06, 0.46, 0.03),
      vector(-0.15, 1.25, 0.07), vector(-0.06, 1.9, 0.22), vector(0.17, 2.37, 0.33),
    ], 0.27, 0.065, 0.2),
  ];
  const leafPositions: number[] = [];
  const leafColors: number[] = [];
  const palette = [0x6d754c, 0x879256, 0xa2a66c, 0x4c603e].map((tone) => new THREE.Color(tone));
  const boughs = [
    [-1.52, 2.93, -0.25], [1.48, 3.14, 0.32], [-0.31, 3.26, 1.32],
    [0.75, 3.08, -1.02], [-1.14, 2.52, 0.87], [0.38, 3.48, 0.55],
  ];
  for (let index = 0; index < 5; index += 1) {
    const angle = index * Math.PI * 2 / 5 + rng() * 0.43;
    const direction = vector(Math.cos(angle), 0, Math.sin(angle));
    const toe = direction.clone().multiplyScalar(0.43 + rng() * 0.31);
    toe.y = heightAt(toe.x + camp.tree[0], toe.z + camp.tree[1]) - root.position.y - 0.06;
    wood.push(taperedBranch([vector(0, 0.23 + rng() * 0.16, 0), direction.multiplyScalar(0.29), toe],
      0.145, 0.017, angle));
  }
  for (const [index, [x, y, z]] of boughs.entries()) {
    const base = vector(-0.13, 1.18 + (index % 3) * 0.24, 0.08);
    const end = vector(x, y, z);
    const fork = base.clone().lerp(end, 0.63).add(vector(0, 0.21, 0));
    wood.push(taperedBranch([base, fork, end], 0.115 - index * 0.008, 0.014, index));
    for (let limb = 0; limb < 4; limb += 1) {
      const angle = (limb / 4 + rng() * 0.1) * Math.PI * 2;
      const reach = 0.29 + rng() * 0.49;
      const tip = end.clone().add(vector(Math.cos(angle) * reach, (rng() - 0.25) * 0.37, Math.sin(angle) * reach));
      const branch = fork.clone().lerp(end, 0.25 + rng() * 0.5);
      wood.push(taperedBranch([branch, branch.clone().lerp(tip, 0.58), tip], 0.028, 0.004, angle));
      for (let leaf = 0; leaf < 160; leaf += 1) {
        const origin = branch.clone().lerp(tip, 0.5 + rng() * 0.54)
          .add(vector((rng() - 0.5) * 0.92, (rng() - 0.4) * 0.36, (rng() - 0.5) * 0.82));
        const angle = rng() * Math.PI * 2;
        const length = 0.048 + rng() * 0.102;
        const axis = vector(Math.cos(angle), (rng() - 0.47) * 1.2, Math.sin(angle)).multiplyScalar(length);
        const cross = vector(-Math.sin(angle), 0.23 * (rng() - 0.5), Math.cos(angle)).multiplyScalar(length * 0.27);
        const back = origin.clone().sub(axis);
        const front = origin.clone().add(axis);
        const left = origin.clone().add(cross);
        const right = origin.clone().sub(cross);
        const ridge = origin.clone().add(vector(0, length * 0.18, 0));
        const color = palette[Math.floor(rng() * palette.length)];
        for (const point of [back, left, ridge, left, front, ridge, front, right, ridge, right, back, ridge]) {
          leafPositions.push(point.x, point.y, point.z);
          leafColors.push(color.r, color.g, color.b);
        }
      }
    }
  }
  const branches = mergeGeometries(wood);
  for (const geometry of wood) geometry.dispose();
  if (branches) root.add(staticMesh(branches, bark));
  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute('position', new THREE.Float32BufferAttribute(leafPositions, 3));
  leaves.setAttribute('color', new THREE.Float32BufferAttribute(leafColors, 3));
  leaves.computeVertexNormals();
  root.add(staticMesh(leaves, new THREE.MeshStandardMaterial({
    side: THREE.DoubleSide, vertexColors: true, roughness: 1,
  })));
  return root;
}

/**
 * Extract a complete sandstone island from the shipped landscape. The export can
 * split vertices at bedding seams, so trace neighboring triangles by position.
 */
function sampleSandstone(outcrops: THREE.Mesh): THREE.BufferGeometry | undefined {
  const source = outcrops.geometry;
  const positions = source.getAttribute('position');
  const index = source.getIndex();
  const trianglesByPosition = new Map<string, number[]>();
  const positionKeys = Array.from({ length: positions.count }, (_, vertex) =>
    `${positions.getX(vertex)}/${positions.getY(vertex)}/${positions.getZ(vertex)}`);
  const vertexAt = (i: number) => index ? index.getX(i) : i;
  const count = index?.count ?? positions.count;
  let peak = -Infinity;
  let seed = -1;
  for (let i = 0; i < count; i += 1) {
    const vertex = vertexAt(i);
    const key = positionKeys[vertex];
    const triangle = Math.floor(i / 3);
    const neighbors = trianglesByPosition.get(key);
    if (neighbors) neighbors.push(triangle);
    else trianglesByPosition.set(key, [triangle]);
    const x = positions.getX(vertex);
    const y = positions.getY(vertex);
    const z = positions.getZ(vertex);
    if (x > -16 && x < -11 && z > -14 && z < -9 && y > peak) {
      peak = y;
      seed = triangle;
    }
  }
  if (seed < 0) return undefined;
  const island = new Set([seed]);
  const visited = new Set<string>();
  for (const triangle of island) {
    for (let corner = 0; corner < 3; corner += 1) {
      const key = positionKeys[vertexAt(triangle * 3 + corner)];
      if (visited.has(key)) continue;
      visited.add(key);
      for (const neighbor of trianglesByPosition.get(key) ?? []) island.add(neighbor);
    }
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) {
    const data: number[] = [];
    for (const triangle of island) {
      for (let corner = 0; corner < 3; corner += 1) {
        const vertex = vertexAt(triangle * 3 + corner);
        for (let component = 0; component < attribute.itemSize; component += 1) {
          data.push(attribute.getComponent(vertex, component));
        }
      }
    }
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, attribute.itemSize));
  }
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  geometry.translate(-center.x, -box.min.y, -center.z);
  geometry.scale(1 / size.x, 1 / size.y, 1 / size.z);
  return geometry;
}

function placeSandstone(environment: THREE.Group, heightAt: GroundHeight): THREE.Group {
  const root = new THREE.Group();
  const source = environment.getObjectByName('SandstoneOutcrops');
  if (!(source instanceof THREE.Mesh)) return root;
  const rock = sampleSandstone(source);
  if (!rock) return root;
  for (const collider of LAYBY_COVER_ROCKS) {
    const scale = collider.scale ?? [collider.rx * 2, Math.max(collider.rx, collider.rz) * 1.6, collider.rz * 2];
    const mesh = staticMesh(rock, source.material as THREE.Material);
    mesh.name = collider.id;
    mesh.position.set(collider.x, heightAt(collider.x, collider.z) - scale[1] * 0.12, collider.z);
    mesh.rotation.y = collider.yaw;
    mesh.scale.set(scale[0], scale[1], scale[2]);
    root.add(mesh);
  }
  return root;
}

function makeLeadGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((ropeSections + 1) * ropeSides * 3), 3)
    .setUsage(THREE.DynamicDrawUsage));
  const triangles: number[] = [];
  for (let row = 0; row < ropeSections; row += 1) {
    for (let column = 0; column < ropeSides; column += 1) {
      const a = row * ropeSides + column;
      const b = row * ropeSides + (column + 1) % ropeSides;
      triangles.push(a, b, a + ropeSides, b, b + ropeSides, a + ropeSides);
    }
  }
  geometry.setIndex(triangles);
  return geometry;
}

export class Lead {
  readonly mesh: THREE.Mesh;
  private readonly droppedEnd = new THREE.Vector3();
  private readonly point = new THREE.Vector3();
  private readonly slope = new THREE.Vector3();
  private readonly cross = new THREE.Vector3();
  private readonly vertical = new THREE.Vector3();
  private readonly vertex = new THREE.Vector3();
  private hasEnd = false;
  private wasHeld = false;
  private groundEnd = 0;

  constructor(material: THREE.Material) {
    this.mesh = staticMesh(makeLeadGeometry(), material);
    this.mesh.name = 'Leather lead';
    this.mesh.frustumCulled = false;
  }

  update(dt: number, start: THREE.Vector3, held: THREE.Vector3 | null, sourceGround: number, heightAt: GroundHeight,
    tension: number, droppedMark?: THREE.Vector3): void {
    if (held) {
      this.droppedEnd.copy(held);
      this.hasEnd = true;
    } else {
      if (!this.hasEnd) {
        this.droppedEnd.set(start.x - 0.64, start.y, start.z - 0.37);
      }
      if (droppedMark) {
        this.droppedEnd.x = THREE.MathUtils.damp(this.droppedEnd.x, droppedMark.x, 3.8, dt);
        this.droppedEnd.z = THREE.MathUtils.damp(this.droppedEnd.z, droppedMark.z, 3.8, dt);
      }
      if (!this.hasEnd || this.wasHeld || droppedMark) this.groundEnd = heightAt(this.droppedEnd.x, this.droppedEnd.z) + ropeRadius;
      this.hasEnd = true;
      this.droppedEnd.y = THREE.MathUtils.damp(this.droppedEnd.y, this.groundEnd, 10, dt);
    }
    this.wasHeld = held !== null;
    const end = this.droppedEnd;
    const sag = held ? THREE.MathUtils.lerp(Math.min(0.31, start.distanceTo(end) * 0.21), 0.045, tension) : 0.42;
    const geometry = this.mesh.geometry;
    const positions = geometry.getAttribute('position');
    for (let row = 0; row <= ropeSections; row += 1) {
      const t = row / ropeSections;
      this.point.copy(start).lerp(end, t);
      // Use endpoint tangents so the lead hangs naturally before its slack runs out.
      this.point.y -= 4 * sag * t * (1 - t);
      if (!held) this.point.y = Math.max(this.point.y, THREE.MathUtils.lerp(sourceGround + ropeRadius, this.groundEnd, t));
      this.slope.subVectors(end, start);
      this.slope.y -= 4 * sag * (1 - 2 * t);
      this.cross.crossVectors(this.slope, forward).normalize();
      if (this.cross.lengthSq() < 0.01) this.cross.copy(side);
      this.vertical.crossVectors(this.slope, this.cross).normalize();
      for (let column = 0; column < ropeSides; column += 1) {
        const angle = column / ropeSides * Math.PI * 2;
        this.vertex.copy(this.point)
          .addScaledVector(this.cross, Math.cos(angle) * ropeRadius)
          .addScaledVector(this.vertical, Math.sin(angle) * ropeRadius);
        positions.setXYZ(row * ropeSides + column, this.vertex.x, this.vertex.y, this.vertex.z);
      }
    }
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
  }

  getEnd(target: THREE.Vector3): THREE.Vector3 {
    return target.copy(this.droppedEnd);
  }
}

class RestingDromedary {
  readonly root = new THREE.Group();
  private readonly mixer: THREE.AnimationMixer;
  private readonly run?: THREE.AnimationAction;
  private readonly walk?: THREE.AnimationAction;
  private readonly idle?: THREE.AnimationAction;
  private readonly head?: THREE.Object3D;
  private readonly ears: THREE.Object3D[];
  private readonly crouching: CrouchingDromedary;
  private readonly ridingReins: THREE.Object3D[] = [];
  private readonly pose = new Map<THREE.Object3D, THREE.Quaternion>();
  private readonly halter?: THREE.Mesh;
  private readonly halterCenter = new THREE.Vector3();
  private readonly curve: THREE.CatmullRomCurve3;
  private readonly offset: number;
  private readonly sample = new THREE.Vector3();
  private readonly tangent = new THREE.Vector3();
  private readonly axis = new THREE.Vector3(0, 1, 0);
  private readonly alertTurn = new THREE.Quaternion();
  private previousArrival = -1;

  constructor(model: LoadedModel, index: number) {
    this.root.add(model.root);
    this.root.name = index === 0 ? 'Cassim’s dromedary' : 'Mahdi’s dromedary';
    this.mixer = new THREE.AnimationMixer(model.root);
    this.offset = index * 0.37;
    const play = (name: string, rate: number) => {
      const clip = model.animations.find((item) => item.name === name);
      return clip ? this.mixer.clipAction(clip).setEffectiveTimeScale(rate).play() : undefined;
    };
    this.run = play('Run', 0);
    this.walk = play('Walk', 0);
    this.idle = play('Idle', 1);
    if (this.idle) this.idle.time = this.offset;
    this.head = model.root.getObjectByName('head');
    this.crouching = new CrouchingDromedary(this.root, model.animations);
    this.ears = ['head_03', 'head_06']
      .map((name) => model.root.getObjectByName(name))
      .filter((object): object is THREE.Object3D => Boolean(object));
    for (const name of ['Left_rein', 'Right_rein']) {
      const rein = model.root.getObjectByName(name);
      if (rein) this.ridingReins.push(rein);
    }
    const halter = model.root.getObjectByName('Right_halter_ring');
    if (halter instanceof THREE.Mesh) {
      this.halter = halter;
      halter.geometry.computeBoundingBox();
      halter.geometry.boundingBox?.getCenter(this.halterCenter);
    }
    const { start, end } = arrivals[index];
    this.curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(start[0], 0, start[1]),
      new THREE.Vector3(start[0] + 0.15, 0, start[1] * 0.4 - 1.5),
      new THREE.Vector3(end[0] + 0.27, 0, end[1] + 2.5),
      new THREE.Vector3(end[0], 0, end[1]),
    ]);
  }

  update(dt: number, arrival: number, alert: number, heightAt: GroundHeight): void {
    const time = THREE.MathUtils.clamp(arrival - this.offset * Math.sin(arrival * Math.PI) * 0.16, 0, 1);
    const progress = 1 - (1 - time) ** 2;
    if (this.previousArrival !== arrival) {
      this.curve.getPointAt(progress, this.sample);
      this.curve.getTangentAt(progress, this.tangent);
      this.root.position.set(this.sample.x, heightAt(this.sample.x, this.sample.z), this.sample.z);
      this.root.rotation.y = Math.atan2(this.tangent.x, this.tangent.z);
      for (const rein of this.ridingReins) rein.visible = arrival < 0.8;
    }
    const idle = THREE.MathUtils.smoothstep(time, 0.73, 1);
    const walk = THREE.MathUtils.smoothstep(time, 0.32, 0.68);
    const distance = this.curve.getLength() * progress;
    if (this.idle && this.previousArrival > arrival) this.idle.time = this.offset;
    this.previousArrival = arrival;
    this.poseAt(dt, distance, idle, walk, alert);
  }

  travel(dt: number, { position, heading, distance, speed, crouch = 0 }: DromedaryTravel): void {
    this.root.position.copy(position);
    this.root.rotation.y = heading;
    for (const rein of this.ridingReins) rein.visible = false;
    const idle = 1 - THREE.MathUtils.smoothstep(speed, 0.01, 0.55);
    const walk = 1 - THREE.MathUtils.smoothstep(speed, 1.8, 3.8);
    this.poseAt(dt, distance, idle, walk, 0);
    this.crouching.apply(crouch);
  }

  private poseAt(dt: number, distance: number, idle: number, walk: number, alert: number): void {
    this.crouching.restore();
    if (this.run) {
      this.run.time = THREE.MathUtils.euclideanModulo(distance / camelStride, 1) * this.run.getClip().duration;
      this.run.setEffectiveWeight((1 - walk) * (1 - idle));
    }
    if (this.walk) {
      this.walk.time = THREE.MathUtils.euclideanModulo(distance / 2.34, 1) * this.walk.getClip().duration;
      this.walk.setEffectiveWeight(walk * (1 - idle));
    }
    this.idle?.setEffectiveWeight(idle);
    for (const [bone, quaternion] of this.pose) bone.quaternion.copy(quaternion);
    this.mixer.update(dt);
    if (this.head) this.rotateBone(this.head, this.axis.set(0, 1, 0), alert * 0.14);
    for (let index = 0; index < this.ears.length; index += 1) {
      this.rotateBone(this.ears[index], this.axis.set(0, 0, 1), alert * (index ? -0.31 : 0.24));
    }
  }

  private rotateBone(bone: THREE.Object3D, axis: THREE.Vector3, radians: number): void {
    let pose = this.pose.get(bone);
    if (!pose) {
      pose = new THREE.Quaternion();
      this.pose.set(bone, pose);
    }
    pose.copy(bone.quaternion);
    bone.quaternion.multiply(this.alertTurn.setFromAxisAngle(axis, radians));
  }

  getLeadAnchor(target: THREE.Vector3): THREE.Vector3 {
    if (this.halter) return this.halter.localToWorld(target.copy(this.halterCenter));
    return this.root.localToWorld(target.set(-0.14, 1.91, 1.35));
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
  }
}

function makePurse(): THREE.Group {
  const purse = new THREE.Group();
  purse.name = 'Mahdi’s coin purse';
  const leather = createDjinnsCelMaterial({ vertexColors: true, roughness: 0.88, rimIntensity: 0.22 });
  const cord = createDjinnsCelMaterial({ color: 0xc3a785, roughness: 0.94, rimIntensity: 0.16 });
  const rings = [
    [0.013, -0.186], [0.058, -0.177], [0.093, -0.145], [0.098, -0.1],
    [0.082, -0.066], [0.054, -0.036], [0.043, -0.028], [0.054, -0.011], [0.039, 0.003],
    [0.026, -0.008], [0.001, -0.023],
  ];
  const vertices: number[] = [];
  const colors: number[] = [];
  const faces: number[] = [];
  const sides = 36;
  const shade = new THREE.Color(0x56372a);
  const light = new THREE.Color(0x987052);
  const tint = new THREE.Color();
  for (let row = 0; row < rings.length; row += 1) {
    const [radius, y] = rings[row];
    for (let i = 0; i < sides; i += 1) {
      const theta = i / sides * Math.PI * 2;
      const fold = Math.cos(theta * 8 + 0.48 * row) * THREE.MathUtils.smoothstep(row, 2, 7);
      const r = radius * (1 + 0.15 * fold) + Math.cos(theta * 3 - row * 0.3) * 0.004;
      vertices.push(Math.cos(theta) * r, y + 0.0025 * fold, Math.sin(theta) * r * 0.64);
      tint.copy(shade).lerp(light, 0.32 + fold * 0.18 + Math.sin(theta * 5 + row * 0.3) * 0.08);
      colors.push(tint.r, tint.g, tint.b);
      if (row + 1 < rings.length) {
        const a = row * sides + i;
        const b = row * sides + (i + 1) % sides;
        faces.push(a, a + sides, b, b, a + sides, b + sides);
      }
    }
  }
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  body.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  body.setIndex(faces);
  body.computeVertexNormals();
  purse.add(staticMesh(body, leather));

  const wrap = new THREE.TorusGeometry(0.045, 0.0047, 7, 24);
  wrap.rotateX(Math.PI * 0.5);
  wrap.scale(1, 1, 0.7);
  wrap.translate(0, -0.028, 0);
  purse.add(staticMesh(wrap, cord));
  const knot = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.035, -0.03, 0.015), new THREE.Vector3(0.072, -0.011, 0.031),
    new THREE.Vector3(0.076, 0.011, 0.033), new THREE.Vector3(0.049, 0.009, 0.03),
    new THREE.Vector3(0.043, -0.027, 0.022), new THREE.Vector3(0.067, -0.061, 0.035),
  ]);
  purse.add(staticMesh(new THREE.TubeGeometry(knot, 18, 0.0041, 6), cord));
  return purse;
}

export class BalaCinematicProps {
  readonly root = new THREE.Group();
  readonly mounts: readonly [THREE.Group, THREE.Group];
  readonly tree: THREE.Group;
  private readonly dromedaries: readonly [RestingDromedary, RestingDromedary];
  private readonly leads: readonly [Lead, Lead];
  private readonly leadAnchor = new THREE.Vector3();
  private readonly spareLeadMark = new THREE.Vector3();
  private readonly spareLeadOffset = new THREE.Vector3(0.58, 0, -0.78);

  constructor(environment: THREE.Group, scene: THREE.Scene, camel: LoadedModel, private readonly heightAt: GroundHeight) {
    this.root.name = 'Bala roadside camp';
    this.tree = buildTree(heightAt);
    this.dromedaries = [
      new RestingDromedary({ root: cloneRig(camel.root) as THREE.Group, animations: camel.animations }, 0),
      new RestingDromedary({ root: cloneRig(camel.root) as THREE.Group, animations: camel.animations }, 1),
    ];
    this.mounts = [this.dromedaries[0].root, this.dromedaries[1].root];
    const leather = createDjinnsCelMaterial({ color: 0x6b4532, roughness: 0.88, rimIntensity: 0.18 });
    this.leads = [new Lead(leather), new Lead(leather)];
    convertObjectToCelShading(this.tree, { attachOutlines: false, rimIntensity: 0.14 });
    this.root.add(
      this.tree, placeSandstone(environment, heightAt),
      ...this.mounts, ...this.leads.map((lead) => lead.mesh),
    );
    scene.add(this.root);
  }

  attachPurse(mahdi: THREE.Object3D): THREE.Group {
    const purse = makePurse();
    const hips = mahdi.getObjectByName('mixamorigHips');
    (hips ?? mahdi).add(purse);
    purse.position.set(-0.215, hips ? 0.079 : 0.89, 0.076);
    purse.rotation.z = -0.17;
    purse.rotation.y = -0.71;
    return purse;
  }

  update(dt: number, arrival: number, alert: number, leads?: Leads): void {
    for (let index = 0; index < this.dromedaries.length; index += 1) {
      const mount = this.dromedaries[index];
      mount.update(dt, arrival, alert, this.heightAt);
      const lead = this.leads[index];
      lead.mesh.visible = arrival >= 0.995;
      if (!lead.mesh.visible) continue;
      lead.update(dt, mount.getLeadAnchor(this.leadAnchor), leads?.[index] ?? null, mount.root.position.y, this.heightAt, alert);
    }
  }

  updateJourney(dt: number, mounts: readonly [DromedaryTravel, DromedaryTravel], lead: THREE.Vector3 | null): void {
    this.poseJourneyMounts(dt, mounts);
    this.updateJourneyLeads(dt, lead);
  }

  poseJourneyMounts(dt: number, mounts: readonly [DromedaryTravel, DromedaryTravel]): void {
    this.dromedaries.forEach((mount, index) => mount.travel(dt, mounts[index]));
  }

  journeyLeadEnd(target: THREE.Vector3): THREE.Vector3 {
    return this.leads[0].getEnd(target);
  }

  updateJourneyLeads(dt: number, lead: THREE.Vector3 | null): void {
    for (let index = 0; index < this.dromedaries.length; index += 1) {
      const mount = this.dromedaries[index];
      const line = this.leads[index];
      line.mesh.visible = true;
      const dropped = index === 1 ? this.spareLeadMark.copy(mount.root.position).add(this.spareLeadOffset) : undefined;
      line.update(dt, mount.getLeadAnchor(this.leadAnchor), index === 0 ? lead : null,
        mount.root.position.y, this.heightAt, 0, dropped);
    }
  }

  groundY(x: number, z: number): number {
    return this.heightAt(x, z);
  }

  dispose(): void {
    for (const mount of this.dromedaries) mount.dispose();
  }
}
