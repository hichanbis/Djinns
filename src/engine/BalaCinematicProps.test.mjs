import { readFile } from 'node:fs/promises';
import { Group, Scene, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import { BalaCinematicProps } from './BalaCinematicProps';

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
