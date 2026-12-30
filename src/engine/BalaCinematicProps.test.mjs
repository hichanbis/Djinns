import { smoothCamelRun } from './animation/CamelGait';
import { CharacterAnimator } from './animation/CharacterAnimator';
import { readFile } from 'node:fs/promises';
import { Box3, Group, Line3, PerspectiveCamera, Ray, Scene, Triangle, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import { BalaCinematicProps } from './BalaCinematicProps';
import { retargetBalaMotion } from './BalaCinematicActing';
import { BalaWoundCamera } from './BalaWoundCamera';
import { BalaWoundJourney } from './BalaWoundJourney';

async function load(name) {
  const asset = await readFile(new URL(`../../public/models/${name}.glb`, import.meta.url));
  const chunkEnd = 20 + asset.readUInt32LE(12);
  const document = JSON.parse(asset.toString('utf8', 20, chunkEnd));
  // Node can read the original geometry and rig without decoding the texture images.
  delete document.materials;
  for (const mesh of document.meshes) {
    for (const primitive of mesh.primitives) delete primitive.material;
  }
  const json = Buffer.from(JSON.stringify(document));
  const padding = Buffer.alloc((4 - json.length % 4) % 4, ' ');
  const glb = Buffer.concat([asset.subarray(0, 20), json, padding, asset.subarray(chunkEnd)]);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(json.length + padding.length, 12);
  return new GLTFLoader().parseAsync(new Uint8Array(glb).buffer, '');
}

it('reuses the desert and dromedary rig while keeping the halter, the lead and the ear aligned', async () => {
  const [road, camel] = await Promise.all([load('bala-road'), load('bala-camel')]);
  const scene = new Scene();
  const props = new BalaCinematicProps(road.scene, scene, { root: camel.scene, animations: camel.animations }, () => 0);
  expect(props.root.children[1].children).toHaveLength(5);
  const first = props.mounts[0];
  const second = props.mounts[1];
  const ridingRein = first.getObjectByName('Right_rein');
  expect(first.getObjectByName('RiderSocket')).toBeDefined();
  expect(second.getObjectByName('RiderSocket')).toBeDefined();
  const leads = props.root.children.filter(({ name }) => name === 'Leather lead');
  props.update(0, 0, 0);
  expect(first.position.z).toBeCloseTo(2.3);
  expect(ridingRein.visible).toBe(true);
  expect(leads[0].visible).toBe(false);
  props.update(0.1, 0.53, 0);
  expect(first.position.z).toBeLessThan(0);
  expect(first.position.z).toBeGreaterThan(-7.55);
  const hand = new Vector3(0, 1, -9.95);
  props.update(0.1, 1, 0, [hand, null]);
  expect(first.position.z).toBeCloseTo(-7.55);
  expect(second.position.z).toBeCloseTo(-7.3);
  expect(leads[0].visible).toBe(true);
  expect(ridingRein.visible).toBe(false);

  const ring = first.getObjectByName('Right_halter_ring');
  const positions = leads[0].geometry.getAttribute('position');
  const begin = new Vector3().fromBufferAttribute(positions, 0);
  expect(begin.distanceTo(ring.localToWorld(ring.geometry.boundingBox.getCenter(new Vector3())))).toBeCloseTo(0.0065, 4);
  const ropeEnd = positions.count - 1;
  expect(new Vector3().fromBufferAttribute(positions, ropeEnd).distanceTo(hand)).toBeCloseTo(0.0065, 4);

  const ear = first.getObjectByName('head_06');
  const earAtEase = ear.quaternion.clone();
  props.update(0, 1, 1, [hand, null]);
  expect(ear.quaternion.angleTo(earAtEase)).toBeCloseTo(0.31, 2);
  props.update(0, 1, 1, [hand, null]);
  expect(ear.quaternion.angleTo(earAtEase)).toBeCloseTo(0.31, 2);
  props.update(0.6, 1, 0);
  expect(positions.getY(ropeEnd)).toBeLessThan(0.06);
  props.dispose();
});

it('keeps the coin purse attached to Mahdi’s waist in any staging pose', () => {
  const mahdi = new Group();
  const hips = new Group();
  hips.name = 'mixamorigHips';
  mahdi.add(hips);
  const props = new BalaCinematicProps(new Group(), new Scene(), { root: new Group(), animations: [] }, () => 0);
  const purse = props.attachPurse(mahdi);
  expect(purse.parent).toBe(hips);
  hips.position.set(1, 1, -2);
  expect(purse.getWorldPosition(new Vector3()).distanceTo(hips.position)).toBeLessThan(0.28);
  props.dispose();
});

// Restrict triangle checks to the contact area on the two deformed skins.
function wristSurfaces(actor, wrist) {
  actor.root.updateMatrixWorld(true);
  const surfaces = [];
  const point = new Vector3();
  actor.root.traverseVisible(mesh => {
    if (!mesh.isSkinnedMesh) return;
    const { attributes, index } = mesh.geometry;
    const vertices = [];
    for (let i = 0; i < attributes.position.count; i++) {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
      if (point.distanceTo(wrist) < 0.20) vertices[i] = point.clone();
    }
    const vertex = i => vertices[index ? index.getX(i) : i];
    const count = index?.count ?? attributes.position.count;
    for (let i = 0; i < count; i += 3) {
      const a = vertex(i);
      if (!a) continue;
      const b = vertex(i + 1);
      const c = vertex(i + 2);
      if (b && c) surfaces.push({ face: new Triangle(a, b, c), box: new Box3().setFromPoints([a, b, c]) });
    }
  });
  expect(surfaces.length).toBeGreaterThan(0);
  return surfaces;
}

function wristsIntersect(cassim, mahdi, wrist) {
  const first = wristSurfaces(cassim, wrist);
  const second = wristSurfaces(mahdi, wrist);
  const ray = new Ray();
  const hit = new Vector3();
  function crosses({ a, b, c }, face) {
    return [[a, b], [b, c], [c, a]].some(([start, end]) => {
      ray.origin.copy(start);
      ray.direction.subVectors(end, start).normalize();
      return ray.intersectTriangle(face.a, face.b, face.c, false, hit)
        && start.distanceToSquared(hit) < start.distanceToSquared(end);
    });
  }
  return first.some(a => second.some(b => a.box.intersectsBox(b.box)
    && (crosses(a.face, b.face) || crosses(b.face, a.face))));
}

it('boards the injured rider before Cassim and keeps both saddled on the road to Bala', async () => {
  const [road, camel, cassimModel, mahdiModel, captain] = await Promise.all([
    'bala-road', 'bala-camel', 'cassim-mixamo', 'mahdi-mixamo', 'al-ras-leader-mixamo',
  ].map(load));
  const scene = new Scene();
  const props = new BalaCinematicProps(road.scene, scene, { root: camel.scene, animations: camel.animations }, (x) => Math.max(0, x - 8) * 0.4);
  props.update(0, 1, 0);
  const ride = captain.animations.find(clip => clip.name === 'Ride');
  const buildHero = ({ scene: model, animations }) => {
    const root = new Group();
    const terrainPivot = new Group();
    scene.add(root);
    root.add(terrainPivot);
    terrainPivot.add(model);
    const clips = new Map(animations.map(clip => [clip.name, clip]));
    clips.set('Ride', retargetBalaMotion(captain.scene, model, ride, 'Ride'));
    return { root, terrainPivot, clips, animator: new CharacterAnimator(model, clips, root) };
  };
  const cassim = buildHero(cassimModel);
  const mahdi = buildHero(mahdiModel);
  const contacts = [];
  const journey = new BalaWoundJourney(props, cassim, mahdi, {
    play(actor, name) { actor.animator.play('cinematic', name); },
    sound(cue, gain) { if (cue === 'hoof') contacts.push(gain); },
  });
  journey.settleCamp(0);
  mahdi.root.position.copy(journey.mountFoot);
  mahdi.root.rotation.y = Math.PI / 2;
  cassim.root.position.set(journey.mountFoot.x - 0.4, journey.mountFoot.y, journey.mountFoot.z - 0.32);
  cassim.root.rotation.y = Math.PI / 2;
  const world = (actor, name) => actor.root.getObjectByName(`mixamorig${name}`).getWorldPosition(new Vector3());
  const saddle = journey.mount.getObjectByName('RiderSocket');
  const saddleAtRest = saddle.getWorldPosition(new Vector3()).y;
  const hoof = journey.mount.getObjectByName('frontFootL');
  const hoofAtRest = hoof.getWorldPosition(new Vector3()).y;
  const local = actor => saddle.worldToLocal(world(actor, 'Hips'));
  const beat = (name, first, last, duration = 1) => {
    for (let frame = first; frame <= last; frame++) journey.update(name, duration * frame / 60, frame / 60, duration / 60);
  };
  journey.beginBoarding();
  // Cut 1 of mount (stirrup hoist): camel crouched, Mahdi's foot at stirrup.
  const up = new Vector3(0, 1, 0);
  const fromBelt = (joint) => world(cassim, joint).sub(world(mahdi, 'Hips'))
    .applyAxisAngle(up, -mahdi.root.rotation.y);
  for (let frame = 1; frame <= 24; frame++) {
    beat('mount', frame, frame, 3.2);
    for (const [side, sign] of [['Left', 1], ['Right', -1]]) {
      const palm = fromBelt(side + 'HandMiddle1');
      expect(palm.x * sign).toBeGreaterThan(0.155);
      expect(palm.x * sign).toBeLessThan(0.23);
      expect(Math.abs(palm.z)).toBeLessThan(0.07);
      expect(fromBelt(side + 'ForeArm').x * sign).toBeGreaterThan(0.17);
    }
    expect(fromBelt('Head').z).toBeLessThan(-0.2);
  }
  expect(journey.stirrupContact(new Vector3()).y - journey.mountFoot.y).toBeLessThan(0.65);
  expect(saddleAtRest - saddle.getWorldPosition(new Vector3()).y).toBeGreaterThan(0.60);
  expect(Math.abs(hoof.getWorldPosition(new Vector3()).y - hoofAtRest)).toBeLessThan(0.075);
  expect(world(mahdi, 'LeftFoot').distanceTo(journey.stirrupContact(new Vector3()))).toBeLessThan(0.16);
  // Cut 2 of mount (>= 0.48): both riders seated on the saddle as camel rises.
  beat('mount', 25, 60, 3.2);
  const checkSeat = () => {
    for (const actor of [mahdi, cassim]) {
      for (const side of ['Left', 'Right']) {
        const joint = name => saddle.worldToLocal(world(actor, side + name));
        const hip = joint('UpLeg');
        const knee = joint('Leg');
        const ankle = joint('Foot');
        const toe = joint('ToeBase');
        // Thigh slopes forward, shin drops close to the flank, sole points ahead.
        expect(knee.z - hip.z).toBeGreaterThan(0.115);
        expect(hip.y - knee.y).toBeGreaterThan(0.11);
        expect(knee.y - ankle.y).toBeGreaterThan(0.265);
        expect(Math.hypot(knee.x - ankle.x, knee.z - ankle.z)).toBeLessThan(0.085);
        expect(Math.abs(ankle.x)).toBeGreaterThan(0.31);
        expect(Math.abs(ankle.x)).toBeLessThan(0.41);
        expect(toe.z - ankle.z).toBeGreaterThan(0.11);
        if (actor === mahdi) {
          const ring = journey.mount.getObjectByName(side + '_brass_stirrup');
          const center = saddle.worldToLocal(ring.localToWorld(ring.geometry.boundingBox.getCenter(new Vector3())));
          expect(center.z).toBeGreaterThan(ankle.z);
          expect(center.z).toBeLessThan(toe.z);
          expect(Math.abs(center.x - ankle.x)).toBeLessThan(0.025);
          expect(Math.abs(center.y - ankle.y)).toBeLessThan(0.05);
        }
      }
    }
  };
  checkSeat();
  const wrist = actor => saddle.worldToLocal(world(actor, 'RightHand'));
  expect(wrist(cassim).y).toBeLessThan(0.31);
  expect(wrist(mahdi).z).toBeGreaterThan(saddle.worldToLocal(world(mahdi, 'RightForeArm')).z + 0.1);
  expect(world(cassim, 'RightHandMiddle1').distanceTo(world(mahdi, 'RightForeArm'))).toBeLessThan(0.16);
  expect(local(mahdi).z - local(cassim).z).toBeCloseTo(0.49);
  const views = [16 / 9, 9 / 16].map(aspect => {
    const camera = new PerspectiveCamera(45, aspect, 0.01, 100);
    return { camera, director: new BalaWoundCamera(camera, cassim, mahdi, null, null, journey, false) };
  });
  for (let frame = 0; frame <= 60; frame++) {
    beat('bala', frame, frame, 1.35);
    for (const { camera, director } of views) {
      director.update('bala', frame / 40, frame / 60, 1 / 40);
      camera.updateMatrixWorld();
      expect(camera.position.x).toBeLessThan(3.9);
      if (camera.aspect < 1) expect(camera.position.x).toBeLessThan(3.6);
      for (const actor of [cassim, mahdi]) {
        for (const name of ['RightHand', 'RightHandMiddle1', 'Head']) {
          const point = world(actor, name).project(camera);
          expect(Math.abs(point.x)).toBeLessThan(0.95);
          expect(point.y).toBeLessThan(0.9);
          expect(point.y).toBeGreaterThan(-0.3);
        }
      }
    }
  }
  expect(Math.abs(saddleAtRest - saddle.getWorldPosition(new Vector3()).y)).toBeLessThan(0.12);
  for (let frame = 1; frame <= 60; frame++) {
    beat('departure', frame, frame, 6);
    checkSeat();
  }
  const atCut = journey.mount.position.clone();
  expect(atCut.z).toBeLessThan(-33);
  beat('title-card', 1, 1, 4);
  expect(atCut.distanceTo(journey.mount.position)).toBeCloseTo(0.35, 1);
  beat('title-card', 2, 60, 4);
  expect(journey.mount.position.z).toBeCloseTo(-57);
  expect(contacts.length).toBeGreaterThan(14);
  expect(contacts.length).toBeLessThan(20);
  expect(contacts.at(-1)).toBeLessThan(contacts[0] / 2);
  expect(journey.mount.position.x).toBeGreaterThan(-1);
  expect(journey.mount.position.x).toBeLessThan(2);
  expect(local(mahdi).z - local(cassim).z).toBeCloseTo(0.49);
  checkSeat();
  props.dispose();
});

it('closes the dromedary gait loop without a pose jump', async () => {
  const { animations } = await load('bala-camel');
  const raw = animations.find(c => c.name === 'Run');
  const run = smoothCamelRun(raw);
  expect(run.duration).toBe(raw.duration);
  for (const track of run.tracks.filter(t => t.times.length > 2)) {
    const n = track.getValueSize();
    expect(track.times.length).toBeGreaterThan(30);
    expect(track.values.slice(-n)).toEqual(track.values.slice(0, n));
    if (n === 4) {
      for (let i = 0; i < track.values.length; i += n) {
        expect(Math.hypot(...track.values.slice(i, i + n))).toBeCloseTo(1, 5);
      }
    }
  }
});
