import { readFile } from 'node:fs/promises';
import { AnimationMixer, LoopOnce, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';

function readAsset(name) {
  return readFile(new URL(`../../public/models/${name}.glb`, import.meta.url));
}

function assetDocument(asset) {
  return JSON.parse(asset.toString('utf8', 20, 20 + asset.readUInt32LE(12)));
}

async function loadAsset(name) {
  return assetDocument(await readAsset(name));
}

async function loadAnimatedRig(name) {
  const asset = await readAsset(name);
  const document = assetDocument(asset);
  const binaryOffset = 20 + asset.readUInt32LE(12);

  // Keep the skin and its geometry while skipping texture decoding in Node.
  for (const mesh of document.meshes) {
    for (const primitive of mesh.primitives) delete primitive.material;
  }
  const json = Buffer.from(JSON.stringify(document));
  const padding = Buffer.alloc((4 - json.length % 4) % 4, ' ');
  const glb = Buffer.concat([asset.subarray(0, 20), json, padding, asset.subarray(binaryOffset)]);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(json.length + padding.length, 12);
  return new GLTFLoader().parseAsync(new Uint8Array(glb).buffer, '');
}

it.each([
  ['cassim-retargeted', [['BattleSword', 'Hand.R'], ['BattleCalame', 'Hand.L']]],
  ['mahdi-opening', [['BattleSword', 'Hand.R']]],
  ['al-ras-leader-bala', [['AlRasWeapon', 'Hand.R']]],
  ['al-ras-axe-bala', [['AlRasWeapon', 'Hand.R']]],
])('%s exports separate finger chains and keeps each weapon attached to its gripping hand', async (name, grips) => {
  const { nodes, skins } = await loadAsset(name);
  const joints = new Set(skins[0].joints);
  const digitNames = ['Thumb', 'Index', 'Middle', 'Ring', 'Little'];
  for (const side of ['L', 'R']) {
    for (const digit of digitNames) {
      let parent = nodes.find(({ name }) => name === `Hand.${side}`);
      for (let segment = 1; segment <= 3; segment++) {
        const index = parent.children.find((index) =>
          [`${digit}.0${segment}.${side}`, `${digit}${segment}.${side}`].includes(nodes[index].name),
        );
        expect(joints.has(index), `${side} ${digit} ${segment}`).toBe(true);
        parent = nodes[index];
      }
    }
  }

  for (const [weaponName, handName] of grips) {
    const hand = nodes.find(({ name }) => name === handName);
    expect(hand.children.map((index) => nodes[index].name)).toContain(weaponName);
  }
  expect(nodes.find(({ name }) => name === 'AttackContact')?.translation[2]).toBeGreaterThan(0.35);
});

it('keeps Mahdi’s eye geometry behind the wire rims', async () => {
  const { nodes, meshes, accessors } = await loadAsset('mahdi-opening');
  const eyes = nodes.find(({ name }) => name === 'MahdiEyes');
  const rims = nodes.find(({ name }) => name === 'MahdiGlassRims');
  const depths = (node) => meshes[node.mesh].primitives.map((primitive) => accessors[primitive.attributes.POSITION]);

  expect(eyes.skin).toBe(rims.skin);
  const eyeFront = Math.max(...depths(eyes).map(({ max }) => max[2]));
  const backOfRims = Math.min(...depths(rims).map(({ min }) => min[2]));
  expect(backOfRims - eyeFront).toBeGreaterThan(0.003);
});

it.each(['al-ras-leader-bala', 'al-ras-axe-bala'])('%s keeps its boots above the terrain in combat', async (name) => {
  const { scene, animations } = await loadAnimatedRig(name);
  const mixer = new AnimationMixer(scene);
  let body;
  scene.traverse((object) => {
    if (object.isSkinnedMesh) body = object;
  });
  if (!body) throw new Error(`${name} is missing the skinned body`);

  const vertex = new Vector3();
  const vertexCount = body.geometry.getAttribute('position').count;
  for (const clipName of ['Guard', 'BattleIdle', 'Attack', 'Dodge']) {
    const clip = animations.find((animation) => animation.name === clipName);
    if (!clip) throw new Error(`${name} is missing ${clipName}`);
    mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
    for (const phase of [0, 0.25, 0.5, 0.75]) {
      mixer.setTime(phase * clip.duration);
      scene.updateMatrixWorld(true);
      let lowest = Infinity;
      for (let index = 0; index < vertexCount; index++) {
        body.getVertexPosition(index, vertex).applyMatrix4(body.matrixWorld);
        lowest = Math.min(lowest, vertex.y);
      }
      expect(lowest, `${clipName} phase ${phase}`).toBeGreaterThan(-0.005);
    }
    mixer.stopAllAction();
  }
});

it.each(['al-ras-leader-bala', 'al-ras-axe-bala'])('%s settles its Defeat clip on one knee and one boot', async (name) => {
  const { scene, animations } = await loadAnimatedRig(name);
  const defeat = animations.find((clip) => clip.name === 'Defeat');
  if (!defeat) throw new Error(`${name} is missing the Defeat clip`);

  const mixer = new AnimationMixer(scene);
  const action = mixer.clipAction(defeat);
  action.setLoop(LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  mixer.update(defeat.duration);
  scene.updateMatrixWorld(true);

  const [downKnee, raisedKnee, plantedBoot] = ['ShinR', 'ShinL', 'FootL'].map((jointName) => {
    const joint = scene.getObjectByName(jointName);
    if (!joint) throw new Error(`${name} is missing the ${jointName} joint`);
    return joint.getWorldPosition(new Vector3());
  });

  expect(downKnee.y).toBeGreaterThan(0.025);
  expect(downKnee.y).toBeLessThan(0.15);
  expect(raisedKnee.y - downKnee.y).toBeGreaterThan(0.24);
  expect(plantedBoot.z - downKnee.z).toBeGreaterThan(0.20);

  let lowestVertex = Infinity;
  let kneeContact = Infinity;
  let bootContact = Infinity;
  const point = new Vector3();
  scene.traverse((mesh) => {
    if (!mesh.isSkinnedMesh) return;
    const vertexCount = mesh.geometry.getAttribute('position').count;
    for (let index = 0; index < vertexCount; index++) {
      mesh.getVertexPosition(index, point).applyMatrix4(mesh.matrixWorld);
      lowestVertex = Math.min(lowestVertex, point.y);
      if (Math.hypot(point.x - downKnee.x, point.z - downKnee.z) < 0.15) {
        kneeContact = Math.min(kneeContact, point.y);
      }
      if (Math.hypot(point.x - plantedBoot.x, point.z - plantedBoot.z) < 0.15) {
        bootContact = Math.min(bootContact, point.y);
      }
    }
  });

  expect(lowestVertex).toBeGreaterThan(-0.02);
  expect(kneeContact).toBeLessThan(0.035);
  expect(bootContact).toBeLessThan(0.035);
});
