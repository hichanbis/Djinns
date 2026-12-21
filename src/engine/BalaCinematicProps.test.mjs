import { readFile } from 'node:fs/promises';
import { AnimationMixer, Group, Line3, Scene, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import { BalaCinematicProps } from './BalaCinematicProps';
import { retargetBalaMotion } from './BalaCinematicActing';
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
  expect(begin.distanceTo(ring.localToWorld(ring.geometry.boundingBox.getCenter(new Vector3())))).toBeCloseTo(0.012, 3);
  const ropeEnd = positions.count - 1;
  expect(new Vector3().fromBufferAttribute(positions, ropeEnd).distanceTo(hand)).toBeCloseTo(0.012, 3);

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
    return { root, terrainPivot, clips, mixer: new AnimationMixer(model) };
  };
  const cassim = buildHero(cassimModel);
  const mahdi = buildHero(mahdiModel);
  const journey = new BalaWoundJourney(props, cassim, mahdi, {
    play(actor, name) {
      const clip = actor.clips.get(name);
      if (actor.action?.getClip() === clip) return;
      actor.mixer.stopAllAction();
      actor.action = actor.mixer.clipAction(clip).reset().play();
    },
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
  beat('mount', 0, 17, 5.6);
  expect(saddleAtRest - saddle.getWorldPosition(new Vector3()).y).toBeGreaterThan(0.60);
  expect(Math.abs(hoof.getWorldPosition(new Vector3()).y - hoofAtRest)).toBeLessThan(0.075);
  expect(world(mahdi, 'LeftFoot').distanceTo(journey.stirrupContact(new Vector3()))).toBeLessThan(0.16);
  expect(world(cassim, 'LeftFoot').y).toBeCloseTo(0.091, 1);
  expect(world(cassim, 'RightFoot').y).toBeCloseTo(0.091, 1);
  beat('mount', 18, 33, 5.6);
  expect(local(mahdi).y).toBeGreaterThan(0.06);
  expect(local(cassim).y).toBeLessThan(-0.49);
  beat('mount', 34, 60, 5.6);
  expect(local(mahdi).z - local(cassim).z).toBeCloseTo(0.49);
  beat('bala', 0, 60, 1.5);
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
    if (frame === 30) {
      expect(startHandHeight - wrist.y).toBeGreaterThan(0.052);
      expect(palm(cassim).distanceTo(world(mahdi, 'RightHand'))).toBeGreaterThan(0.07);
    }
    if (frame >= 49) {
      expect(palm(cassim).distanceTo(world(mahdi, 'RightHand')), `Cassim retains the wrist at ${frame}`).toBeLessThan(0.057);
    }
  }
  props.dispose();
});
