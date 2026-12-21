import { readFile } from 'node:fs/promises';
import { Box3, Group, PerspectiveCamera, Raycaster, Scene, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import { BalaCinematicProps } from './BalaCinematicProps';
import { BalaOpeningCamera } from './BalaOpeningCamera';
import { balaGate, buildBalaSkyline } from './BalaSkyline';
import { buildBalaVistaTerrain } from './BalaVistaTerrain';
import { BalaWoundCamera } from './BalaWoundCamera';

async function loadRoadGeometry() {
  const asset = await readFile(new URL('../../public/models/bala-road.glb', import.meta.url));
  const chunkEnd = 20 + asset.readUInt32LE(12);
  const document = JSON.parse(asset.toString('utf8', 20, chunkEnd));
  // Node tests check geometry and sightlines without decoding packed PNG textures.
  delete document.materials;
  for (const mesh of document.meshes ?? []) {
    for (const primitive of mesh.primitives ?? []) delete primitive.material;
  }
  const json = Buffer.from(JSON.stringify(document));
  const padding = Buffer.alloc((4 - json.length % 4) % 4, ' ');
  const glb = Buffer.concat([asset.subarray(0, 20), json, padding, asset.subarray(chunkEnd)]);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(json.length + padding.length, 12);
  return new GLTFLoader().parseAsync(new Uint8Array(glb).buffer, '');
}

it('keeps Bala’s gate in view across both scenes on the exported road', async () => {
  const { scene: road } = await loadRoadGeometry();
  const ground = road.getObjectByName('WalkableGround');
  const scene = new Scene();
  scene.add(road);
  scene.updateMatrixWorld(true);
  const height = new Raycaster();
  const groundY = (x, z) => {
    height.set(new Vector3(x, 30, z), new Vector3(0, -1, 0));
    return height.intersectObject(ground, false)[0].point.y;
  };
  const props = new BalaCinematicProps(road, scene, { root: new Group(), animations: [] }, groundY);
  const skyline = buildBalaSkyline();
  const vista = buildBalaVistaTerrain(balaGate, groundY);
  scene.add(skyline, vista);
  const campMark = new Vector3(0.52, groundY(0.52, -9.72), -9.72);
  expect(campMark.distanceTo(balaGate)).toBeCloseTo(2000, -1);
  expect(groundY(0.7, -23)).toBeGreaterThan(groundY(0.52, -9.72) + 0.6);
  const townBounds = new Box3().setFromObject(skyline);
  expect(townBounds.containsPoint(balaGate)).toBe(true);
  const wallTop = balaGate.clone().add(new Vector3(0, 20, 0));

  const sightline = new Raycaster();
  const camp = scene.getObjectByName('Bala roadside camp');
  const isVisible = (camera, target, label, terrain = [road, camp]) => {
    camera.updateMatrixWorld(true);
    const imagePoint = target.clone().project(camera);
    expect(Math.abs(imagePoint.x), label).toBeLessThan(0.92);
    expect(Math.abs(imagePoint.y), label).toBeLessThan(0.75);
    const direction = target.clone().sub(camera.position);
    sightline.far = direction.length() - 0.05;
    sightline.set(camera.position, direction.normalize());
    expect(sightline.intersectObjects(terrain, true), label).toHaveLength(0);
  };
  for (const aspect of [1280 / 720, 390 / 844]) {
    const camera = new PerspectiveCamera(50, aspect, 0.1, 3500);
    const framing = new BalaOpeningCamera(camera, true);
    for (const [time, expected] of [[0.8, 'arrivee'], [3.05, 'halte']]) {
      props.update(1 / 60, time / 5.2, 0);
      scene.updateMatrixWorld(true);
      const shot = framing.update('arrival', time, time / 5.2, 1 / 60, props.mounts, new Group());
      expect(shot).toBe(expected);
      isVisible(camera, wallTop, `${expected} at ${aspect}`, [road, camp, vista]);
      const west = new Vector3(townBounds.min.x, wallTop.y, balaGate.z).project(camera);
      const east = new Vector3(townBounds.max.x, wallTop.y, balaGate.z).project(camera);
      const frameWidth = (east.x - west.x) / 2;
      expect(frameWidth).toBeGreaterThan(0.075);
      expect(frameWidth, `${expected} at ${aspect}`).toBeLessThan(aspect > 1 ? 0.16 : 0.40);
    }

    expect(framing.update('new-city', 0.9, 0.8, 1 / 60, props.mounts, new Group())).toBe('bala');
    isVisible(camera, wallTop, `Bala dialogue at ${aspect}`, [road, camp, vista]);

    const mount = new Group();
    mount.rotation.y = Math.PI;
    const approach = new BalaWoundCamera(camera, {}, {}, {}, {}, { mount }, true);
    for (const [x, z] of [[1.35, -7.55], [0.52, -9.72], [0.46, -14.6]]) {
      mount.position.set(x, groundY(x, z), z);
      expect(approach.update('departure', 1, 0.4, 1 / 60)).toBe('piste-de-bala');
      isVisible(camera, mount.position.clone().add(new Vector3(0, 1.7, 0)), `rider at ${x}, ${z}, ${aspect}`);
    }

    mount.position.set(0.78, groundY(0.78, -21.5), -21.5);
    expect(approach.update('crest', 3, 0.80, 1 / 60)).toBe('remparts-de-bala');
    isVisible(camera, wallTop, `ridge at ${aspect}`, [road, camp, vista]);
  }
  props.dispose();
});
