import { readFile } from 'node:fs/promises';
import { AnimationClip, AnimationMixer, Group, LoopOnce, Object3D, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, expect, it } from 'vitest';
import { bindCassimAnimations } from './DesertScene';

const locomotionClips = ['PilotWalk', 'PilotRun'];
const retargetedClips = [...locomotionClips, 'PilotSwordAttack', 'RokokoCalame'];

async function loadAsset(name) {
  const asset = await readFile(new URL(`../../public/models/${name}.glb`, import.meta.url));
  const binaryOffset = 20 + asset.readUInt32LE(12);
  const document = JSON.parse(asset.toString('utf8', 20, binaryOffset));

  // Keep the actual skinned meshes and clips while skipping texture decoding in Node.
  for (const mesh of document.meshes) {
    for (const primitive of mesh.primitives) delete primitive.material;
  }
  const json = Buffer.from(JSON.stringify(document));
  const padding = Buffer.alloc((4 - json.length % 4) % 4, ' ');
  const glb = Buffer.concat([asset.subarray(0, 20), json, padding, asset.subarray(binaryOffset)]);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(json.length + padding.length, 12);

  const { scene, animations } = await new GLTFLoader().parseAsync(new Uint8Array(glb).buffer, '');
  let skin;
  scene.traverse((object) => {
    if (object.isSkinnedMesh) skin = object;
  });
  if (!skin) throw new Error(`Missing Cassim skin in ${name}`);
  return { scene, skin, clips: new Map(animations.map((clip) => [clip.name, clip])) };
}

function numbersMatch(expected, actual, tolerance = 0) {
  return expected.length === actual.length
    && expected.every((value, index) => Math.abs(value - actual[index]) <= tolerance);
}

let original;
let pilot;
beforeAll(async () => {
  [original, pilot] = await Promise.all([
    loadAsset('cassim-opening'),
    loadAsset('cassim-retargeted'),
  ]);
});

it('preserves the exported skeleton, skin weights and original animations', () => {
  const boneTree = ({ bones }) => bones.map((bone) => [bone.name, bone.parent?.name]);
  expect(boneTree(pilot.skin.skeleton)).toEqual(boneTree(original.skin.skeleton));
  for (const [index, inverse] of original.skin.skeleton.boneInverses.entries()) {
    const pilotInverse = pilot.skin.skeleton.boneInverses[index];
    expect(numbersMatch(inverse.elements, pilotInverse.elements, 1e-5), `inverse bind matrix ${index}`).toBe(true);
  }
  for (const name of ['skinIndex', 'skinWeight']) {
    const baseline = original.skin.geometry.getAttribute(name).array;
    const exported = pilot.skin.geometry.getAttribute(name).array;
    expect(numbersMatch(baseline, exported, 1e-6), name).toBe(true);
  }
  expect(pilot.scene.getObjectByName('BattleSword')?.parent?.name).toBe('HandR');
  const originalContact = original.scene.getObjectByName('AbilityContact');
  const retainedContact = pilot.scene.getObjectByName('AbilityContact');
  const pilotContact = pilot.scene.getObjectByName('PilotSwordAttackContact');
  expect(retainedContact.position.distanceTo(originalContact.position)).toBeLessThan(1e-5);
  expect(pilotContact?.parent).toBe(retainedContact.parent);

  const rokokoContact = pilot.scene.getObjectByName('RokokoCalameContact');
  expect(rokokoContact?.parent).toBe(retainedContact.parent);
  expect([...pilot.clips.keys()].sort()).toEqual([...original.clips.keys(), ...retargetedClips].sort());
  for (const [name, baseline] of original.clips) {
    const retained = pilot.clips.get(name);
    expect(retained.duration, name).toBeCloseTo(baseline.duration, 5);
    const retainedTracks = new Map(retained.tracks.map((track) => [track.name, track]));
    expect(retainedTracks.size, name).toBe(baseline.tracks.length);
    for (const track of baseline.tracks) {
      const retainedTrack = retainedTracks.get(track.name);
      expect(retainedTrack, `${name} ${track.name}`).toBeDefined();
      expect(numbersMatch(track.times, retainedTrack.times, 1e-5), `${name} ${track.name} times`).toBe(true);
      expect(numbersMatch(track.values, retainedTrack.values, 1e-4), `${name} ${track.name} values`).toBe(true);
    }
  }
});

it.each([
  { hasClip: true, hasMarker: true, source: 'RokokoCalame', marker: 'RokokoCalameContact', phase: 19 / 31 },
  { hasClip: true, hasMarker: false, source: 'Attack', marker: 'AttackContact', phase: 11 / 29 },
  { hasClip: false, hasMarker: true, source: 'Attack', marker: 'AttackContact', phase: 11 / 29 },
  { hasClip: false, hasMarker: false, source: 'Attack', marker: 'AttackContact', phase: 11 / 29 },
])('uses $source for Ability when Rokoko clip=$hasClip and marker=$hasMarker', ({ hasClip, hasMarker, source, marker, phase }) => {
  const root = new Group();
  const attackContact = new Object3D();
  attackContact.name = 'AttackContact';
  root.add(attackContact);
  if (hasMarker) {
    const rokokoContact = new Object3D();
    rokokoContact.name = 'RokokoCalameContact';
    root.add(rokokoContact);
  }
  const names = ['Attack', 'Ability', 'PilotSwordAttack'];
  if (hasClip) names.push('RokokoCalame');
  const original = new Map(names.map((name, index) => [name, new AnimationClip(name, index + 1, [])]));
  const actor = { root, clips: new Map(original) };

  bindCassimAnimations(actor);

  const ability = actor.clips.get('Ability');
  expect(ability).toMatchObject({ name: 'Ability', duration: original.get(source).duration });
  expect(ability.uuid).not.toBe(original.get(source).uuid);
  expect(actor.abilityContact).toEqual({ marker: root.getObjectByName(marker), phase });
  expect(actor.clips.get('Attack')).toBe(original.get('Attack'));
  expect(actor.clips.get('OriginalAbility')).toBe(original.get('Ability'));
  expect(actor.clips.get('PilotSwordAttack')).toBe(original.get('PilotSwordAttack'));
});

it.each(retargetedClips)('plays %s on the existing skin without moving the actor root', (name) => {
  const clip = pilot.clips.get(name);
  expect(clip?.duration).toBeGreaterThan(0);

  const hips = pilot.scene.getObjectByName('Pelvis');
  const forearm = pilot.scene.getObjectByName(name === 'RokokoCalame' ? 'ForearmL' : 'ForearmR');
  const rig = hips.parent;
  const mixer = new AnimationMixer(pilot.scene);
  const action = mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
  action.clampWhenFinished = true;
  mixer.setTime(0);
  const rigStart = rig.position.clone();
  const hipsStart = hips.getWorldPosition(new Vector3());
  const startingPose = pilot.skin.skeleton.bones.map((bone) => bone.quaternion.clone());
  const armStart = forearm.getWorldQuaternion(new Quaternion());
  let armTravel = 0;
  for (let frame = 1; frame <= 30; frame++) {
    mixer.setTime(clip.duration * frame / 30);
    expect(rig.position.distanceTo(rigStart)).toBeLessThan(1e-5);
    armTravel = Math.max(armTravel, forearm.getWorldQuaternion(new Quaternion()).angleTo(armStart));
  }
  expect(armTravel).toBeGreaterThan(0.10);

  if (locomotionClips.includes(name)) {
    expect(hips.getWorldPosition(new Vector3()).distanceTo(hipsStart)).toBeLessThan(0.005);
    for (const [index, bone] of pilot.skin.skeleton.bones.entries()) {
      expect(bone.quaternion.angleTo(startingPose[index]), bone.name).toBeLessThan(0.015);
    }
  }
  mixer.stopAllAction();
});
