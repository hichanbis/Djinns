import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';

async function loadAsset(name) {
  const asset = await readFile(new URL(`../../public/models/${name}.glb`, import.meta.url));
  return JSON.parse(asset.toString('utf8', 20, 20 + asset.readUInt32LE(12)));
}

it.each([
  ['cassim-opening', [['BattleSword', 'Hand.R'], ['BattleCalame', 'Hand.L']]],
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
