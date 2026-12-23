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
  const journey = new BalaWoundJourney(props, cassim, mahdi, {
    play(actor, name) { actor.animator.play('cinematic', name); },
    sound() {},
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
  const head = mahdi.root.getObjectByName('mixamorigHead');
  head.rotation.y += 0.85;
  const before = head.getWorldDirection(new Vector3());
  journey.beginBoarding();
  head.rotation.y -= 0.85;
  journey.update('mount', 1 / 30, 1 / 168, 1 / 30);
  expect(head.getWorldDirection(new Vector3()).angleTo(before)).toBeLessThan(0.06);
  beat('mount', 1, 14, 5.6);
  const backFoot = world(cassim, 'RightFoot');
  expect(backFoot.y).toBeCloseTo(0.091, 1);
  beat('mount', 15, 17, 5.6);
  expect(saddleAtRest - saddle.getWorldPosition(new Vector3()).y).toBeGreaterThan(0.60);
  expect(Math.abs(hoof.getWorldPosition(new Vector3()).y - hoofAtRest)).toBeLessThan(0.075);
  expect(world(mahdi, 'LeftFoot').distanceTo(journey.stirrupContact(new Vector3()))).toBeLessThan(0.16);
  expect(world(cassim, 'LeftFoot').y).toBeCloseTo(0.091, 1);
  expect(world(cassim, 'RightFoot').y).toBeGreaterThan(backFoot.y + 0.045);
  const loaded = local(mahdi);
  beat('mount', 18, 21, 5.6);
  const pushing = local(mahdi);
  expect(loaded.x - pushing.x).toBeGreaterThan(0.15);
  expect(pushing.y - loaded.y).toBeGreaterThan(0.4);
  expect(world(mahdi, 'LeftFoot').distanceTo(journey.stirrupContact(new Vector3()))).toBeLessThan(0.13);
  beat('mount', 22, 25, 5.6);
  expect(world(cassim, 'RightFoot').distanceTo(backFoot)).toBeGreaterThan(0.40);
  expect(world(cassim, 'RightFoot').y).toBeCloseTo(0.091, 1);
  beat('mount', 26, 33, 5.6);
  expect(local(mahdi).y).toBeGreaterThan(0.06);
  expect(local(cassim).y).toBeLessThan(-0.49);
  beat('mount', 34, 60, 5.6);
  expect(local(mahdi).z - local(cassim).z).toBeCloseTo(0.49);
  const views = [16 / 9, 9 / 16].map(aspect => {
    const camera = new PerspectiveCamera(45, aspect, 0.01, 100);
    return { camera, director: new BalaWoundCamera(camera, cassim, mahdi, null, null, journey, false) };
  });
  for (let frame = 0; frame <= 60; frame++) {
    beat('bala', frame, frame, 1.5);
    for (const { camera, director } of views) {
      director.update('bala', frame / 40, frame / 60, 1 / 40);
      camera.updateMatrixWorld();
      // Leave space for the spare mount by the trail.
      expect(camera.position.x).toBeLessThan(3.9);
      if (camera.aspect < 1) expect(camera.position.x).toBeLessThan(3.6);
      for (const actor of [cassim, mahdi]) {
        for (const name of ['RightHand', 'RightHandMiddle1', 'Head']) {
          const point = world(actor, name).project(camera);
          expect(Math.abs(point.x)).toBeLessThan(0.95);
          expect(point.y).toBeLessThan(0.9);
          // Keep the bottom 35% free for a wrapped line and its advance button.
          expect(point.y).toBeGreaterThan(-0.3);
        }
      }
    }
  }
  expect(Math.abs(saddleAtRest - saddle.getWorldPosition(new Vector3()).y)).toBeLessThan(0.12);
  beat('departure', 1, 60, 3.2);
  expect(journey.mount.position.distanceTo(journey.mountFoot)).toBeGreaterThan(4);
  beat('crest', 1, 60, 3.8);
  expect(journey.mount.position.z).toBeLessThan(-18);
  expect(journey.mount.position.x).toBeGreaterThan(-1);
  expect(journey.mount.position.x).toBeLessThan(2);
  expect(local(mahdi).z - local(cassim).z).toBeCloseTo(0.49);
  for (const actor of [cassim, mahdi]) {
    for (const side of ['Left', 'Right']) {
      const ankle = saddle.worldToLocal(world(actor, `${side}Foot`));
      const knee = saddle.worldToLocal(world(actor, `${side}Leg`));
      expect(ankle.y).toBeLessThan(-0.33);
      expect(Math.abs(ankle.x)).toBeGreaterThan(0.38);
      expect(knee.y).toBeGreaterThan(ankle.y + 0.19);
    }
  }
  const palm = actor => world(actor, 'RightHand').lerp(world(actor, 'RightHandMiddle1'), 0.6);
  let startHandHeight = 0;
  let previousElbow;
  for (let frame = 1; frame <= 60; frame++) {
    beat('hand', frame, frame, 1.9);
    if ([4, 27, 43, 48, 59].includes(frame)) {
      expect(wristsIntersect(cassim, mahdi, world(mahdi, 'RightHand')), `wrist contact at ${frame}`).toBe(false);
    }
    const pose = (actor, name) => saddle.worldToLocal(world(actor, name));
    const shoulder = pose(mahdi, 'RightArm');
    const elbow = pose(mahdi, 'RightForeArm');
    const wrist = pose(mahdi, 'RightHand');
    const knuckle = pose(mahdi, 'RightHandMiddle1');
    const forearm = wrist.clone().sub(elbow);
    expect(shoulder.y - elbow.y, `elbow below shoulder at ${frame}`).toBeGreaterThan(0.13);
    expect(wrist.z - elbow.z, `forearm points forward at ${frame}`).toBeGreaterThan(0.09);
    expect(wrist.z - shoulder.z, `hand in front at ${frame}`).toBeGreaterThan(0.033);
    expect(forearm.angleTo(knuckle.sub(wrist)), `neutral wrist at ${frame}`).toBeLessThan(0.25);
    const elbowOffset = elbow.sub(shoulder);
    if (previousElbow) {
      expect(elbowOffset.distanceTo(previousElbow), `continuous elbow at ${frame}`).toBeLessThan(0.035);
    }
    previousElbow = elbowOffset;

    if (frame === 1) {
      startHandHeight = wrist.y;
      const sleeve = new Line3(world(cassim, 'RightForeArm'), world(cassim, 'RightHand'));
      const nearestFinger = Math.min(...['Thumb2', 'Index2', 'Middle2', 'Ring2'].map(finger => {
        const joint = world(mahdi, `RightHand${finger}`);
        return sleeve.closestPointToPoint(joint, true, new Vector3()).distanceTo(joint);
      }));
      expect(nearestFinger).toBeLessThan(0.073);
    }
    if (frame === 12) {
      // The wrist travels around Cassim's thumb before dropping off the sleeve.
      expect(wrist.x).toBeLessThan(-0.33);
    }
    if (frame === 30) {
      expect(startHandHeight - wrist.y).toBeGreaterThan(0.052);
      expect(palm(cassim).distanceTo(world(mahdi, 'RightHand'))).toBeGreaterThan(0.07);
    }
    if (frame >= 49) {
      // The fingers close on the sleeve. The palm must stay outside the wrist.
      const contact = world(mahdi, 'RightHand');
      const sleeve = new Line3(contact, world(mahdi, 'RightForeArm'));
      const distances = ['Index2', 'Middle2', 'Ring2', 'Pinky2'].map(finger => {
        const joint = world(cassim, `RightHand${finger}`);
        return sleeve.closestPointToPoint(joint, true, new Vector3()).distanceTo(joint);
      });
      expect(Math.min(...distances)).toBeGreaterThan(0.035);
      expect(Math.min(...distances)).toBeLessThan(0.073);
      expect(palm(cassim).distanceTo(contact)).toBeLessThan(0.082);
    }
  }
  props.dispose();
});
