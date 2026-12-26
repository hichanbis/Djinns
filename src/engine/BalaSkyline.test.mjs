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
    props.update(1 / 60, 1, 0);
    scene.updateMatrixWorld(true);
    const shot = framing.update('halt', 0.5, 0.33, 1 / 60, props.mounts, new Group());
    expect(shot).toBe('halte');
    isVisible(camera, wallTop, `halte at ${aspect}`, [road, camp, vista]);
    const west = new Vector3(townBounds.min.x, wallTop.y, balaGate.z).project(camera);
    const east = new Vector3(townBounds.max.x, wallTop.y, balaGate.z).project(camera);
    const frameWidth = (east.x - west.x) / 2;
    expect(frameWidth).toBeGreaterThan(0.075);
    expect(frameWidth, `halte at ${aspect}`).toBeLessThan(aspect > 1 ? 0.16 : 0.40);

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

    const finale = new BalaWoundCamera(camera, {}, {}, {}, {}, { mount }, false);
    let lastHeight = 0;
    let locked;
    let lastSize = Infinity;
    for (const t of [1, 1.5, 2, 2.5, 2.75, 3, 3.1, 5.99, 6, 7, 10]) {
      const z = -10.65 - (t - 1) * 5.15;
      mount.position.set(0.4, groundY(0.4, z), z);
      if (t < 6) finale.update('departure', t, t / 6, 1 / 30);
      else finale.update('title-card', t - 6, (t - 6) / 4, 1 / 60);
      camera.updateMatrixWorld(true);
      if (t <= 3) expect(camera.position.y).toBeGreaterThan(lastHeight);
      lastHeight = camera.position.y;
      const feet = mount.position.clone().project(camera).y;
      expect(feet).toBeGreaterThan(-0.94);
      if (t < 3) continue;
      const frame = [...camera.matrixWorld.elements, ...camera.projectionMatrix.elements];
      locked ??= frame;
      expect(frame).toEqual(locked);
      expect(Math.abs(camera.position.x - mount.position.x)).toBeLessThan(0.5);
      const head = mount.position.clone().add(new Vector3(0, 3.4, 0)).project(camera).y;
      expect(head - feet).toBeLessThan(lastSize);
      lastSize = head - feet;
    }

    mount.position.set(0.4, groundY(0.4, -57), -57);
    expect(approach.update('title-card', 2.4, 0.70, 1 / 60)).toBe('logo-titre');
    isVisible(camera, wallTop, `title-card at ${aspect}`, [road, camp, vista]);
    expect(mount.position.clone().project(camera).y).toBeGreaterThan(-0.94);
    expect(mount.position.clone().add(new Vector3(0, 3.4, 0)).project(camera).y).toBeLessThan(0.08);
  }
  props.dispose();
});
