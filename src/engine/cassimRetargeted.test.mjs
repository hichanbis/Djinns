import { readFile } from 'node:fs/promises';
import { AnimationClip, AnimationMixer, Group, LoopOnce, Object3D, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { beforeAll, expect, it } from 'vitest';
import { bindCassimAnimations } from './DesertScene';

const locomotionClips = ['PilotWalk', 'PilotRun'];
const retargetedClips = [...locomotionClips, 'PilotSwordAttack', 'RokokoCalame'];
const replacementClips = new Set([...locomotionClips, 'PilotSwordAttack']);

async function loadAsset(name) {
  let asset;
  try {
    asset = await readFile(new URL(`../../public/models/${name}.glb`, import.meta.url));
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
    asset = await readFile(new URL(`../../sources/3d/archives/${name}.glb`, import.meta.url));
  }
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

let original;
let pilot;
beforeAll(async () => {
  [original, pilot] = await Promise.all([
    loadAsset('cassim-retargeted'),
    loadAsset('cassim-mixamo'),
  ]);
});

it('exports Cassim on the Phase 3 Mixamo skin with twist bones, 4-bone coat, facial morphs and gear', () => {
  const { skeleton, geometry } = pilot.skin;
  expect(skeleton.bones).toHaveLength(71);
  expect(skeleton.getBoneByName('mixamorigHips')).toBeDefined();
  expect(skeleton.getBoneByName('mixamorigHead')).toBeDefined();
  const coatBones = ['CoatFrontL', 'CoatFrontR', 'CoatBackL', 'CoatBackR'];
  const twistBones = ['ForeArmTwistL', 'ForeArmTwistR'];
  for (const name of [...coatBones, ...twistBones]) {
    expect(skeleton.getBoneByName(name), name).toBeDefined();
  }
  expect(Object.keys(pilot.skin.morphTargetDictionary ?? {})).toEqual(
    expect.arrayContaining(['blink', 'mouth_talk', 'expr_serious', 'expr_pain', 'expr_smile']),
  );
  const deformBones = [...coatBones, ...twistBones];
  for (const [side, weapon] of [['Right', 'BattleSword'], ['Left', 'BattleCalame']]) {
    const hand = skeleton.getBoneByName(`mixamorig${side}Hand`);
    expect(hand).toBeDefined();
    expect(pilot.scene.getObjectByName(weapon)?.parent).toBe(hand);
    for (const digit of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) {
      let parent = hand;
      for (let segment = 1; segment <= 3; segment++) {
        const name = `mixamorig${side}Hand${digit}${segment}`;
        const bone = skeleton.getBoneByName(name);
        expect(bone, name).toBeDefined();
        expect(bone.parent, name).toBe(parent);
        deformBones.push(name);
        parent = bone;
      }
    }
    const toeName = `mixamorig${side}ToeBase`;
    const toes = skeleton.getBoneByName(toeName);
    expect(toes, toeName).toBeDefined();
    expect(toes.parent, toeName).toBe(skeleton.getBoneByName(`mixamorig${side}Foot`));
    deformBones.push(toeName);
  }

  const weights = geometry.getAttribute('skinWeight');
  const indices = geometry.getAttribute('skinIndex');
  expect(weights.count).toBe(geometry.getAttribute('position').count);
  expect(weights.itemSize).toBe(4);
  let worstWeightError = 0;
  const usedBones = new Set();
  for (let vertex = 0; vertex < weights.count; vertex++) {
    let total = 0;
    for (let channel = 0; channel < weights.itemSize; channel++) {
      const weight = weights.getComponent(vertex, channel);
      total += weight;
      if (weight > 1e-6) usedBones.add(skeleton.bones[indices.getComponent(vertex, channel)]?.name);
    }
    worstWeightError = Math.max(worstWeightError, Math.abs(total - 1));
  }
  expect(worstWeightError).toBeLessThan(1e-4);
  expect(usedBones).not.toContain(undefined);
  expect([...usedBones]).toEqual(expect.arrayContaining(deformBones));
});

it('retains the legacy motion names, adds the Phase 3 catalog and keeps contact references valid', () => {
  for (const [name] of original.clips) {
    const clip = pilot.clips.get(name);
    expect(clip, name).toBeDefined();
    expect(clip.validate(), name).toBe(true);
    expect(clip.duration, name).toBeGreaterThan(0);
  }
  const phase3Clips = [
    'IdleVariant', 'WalkStart', 'WalkStop', 'RunStart', 'RunStop', 'TurnLeft90', 'TurnRight90',
    'TalkCalm', 'TalkEmphatic', 'TalkArmsCrossed', 'DrawWeapon', 'FocusLoop', 'DashIn', 'LeapBack',
    'DefeatLoop', 'Victory', 'RideIdle', 'RideTrot', 'RideGallop', 'MountCamelRear', 'DismountCamel',
    'ProtectMahdi', 'CrouchInspectWound', 'CatchShoulders', 'SupportedWalkLoop',
  ];
  for (const name of phase3Clips) {
    const clip = pilot.clips.get(name);
    expect(clip, name).toBeDefined();
    expect(clip.validate(), name).toBe(true);
    expect(clip.duration, name).toBeGreaterThan(0);
  }
  const contactParent = pilot.scene.getObjectByName('AbilityContact')?.parent;
  expect(contactParent).toBeDefined();
  for (const name of ['AttackContact', 'AbilityContact', 'PilotSwordAttackContact', 'RokokoCalameContact']) {
    const contact = pilot.scene.getObjectByName(name);
    expect(contact?.parent, name).toBe(contactParent);
    expect(contact.getWorldPosition(new Vector3()).z, name).toBeGreaterThan(0.25);
  }
});

it('keeps Cassim’s right-hand cimeterre clear of his head in RokokoCalame and ProtectMahdi', () => {
  const sword = pilot.scene.getObjectByName('BattleSword');
  const head = pilot.skin.skeleton.getBoneByName('mixamorigHead');
  expect(sword).toBeDefined();
  expect(head).toBeDefined();

  const mixer = new AnimationMixer(pilot.scene);
  const headPos = new Vector3();
  const swordPos = new Vector3();
  for (const clipName of ['RokokoCalame', 'ProtectMahdi']) {
    const clip = pilot.clips.get(clipName);
    const action = mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
    action.clampWhenFinished = true;
    for (let sample = 0; sample <= 20; sample++) {
      mixer.setTime(clip.duration * sample / 20);
      pilot.scene.updateMatrixWorld(true);
      head.getWorldPosition(headPos);
      sword.getWorldPosition(swordPos);
      expect(swordPos.distanceTo(headPos), `${clipName} sample ${sample}`).toBeGreaterThan(0.22);
    }
    mixer.stopAllAction();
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

it.each([
  { hasClip: true, hasMarker: true },
  { hasClip: true, hasMarker: false },
  { hasClip: false, hasMarker: true },
])('uses the cimeterre take only with its contact marker (clip=$hasClip marker=$hasMarker)', ({ hasClip, hasMarker }) => {
  const root = new Group();
  const attack = new AnimationClip('Attack', 1);
  const sword = new AnimationClip('PilotSwordAttack', 0.8);
  const ability = new AnimationClip('Ability', 1.1);
  const originalContact = new Object3D();
  originalContact.name = 'AttackContact';
  root.add(originalContact);
  const swordContact = new Object3D();
  swordContact.name = 'PilotSwordAttackContact';
  if (hasMarker) root.add(swordContact);
  const clips = new Map([attack, ability, ...(hasClip ? [sword] : [])].map(clip => [clip.name, clip]));
  const actor = { root, clips };

  bindCassimAnimations(actor);

  if (hasClip && hasMarker) {
    expect(actor.attackContact).toBe(swordContact);
    expect(clips.get('Attack')).toMatchObject({ name: 'Attack', duration: sword.duration });
    expect(clips.get('OriginalAttack')).toBe(attack);
  } else {
    expect(actor.attackContact).toBeUndefined();
    expect(clips.get('Attack')).toBe(attack);
  }
  expect(clips.get('Ability')).toMatchObject({ name: 'Ability', duration: attack.duration });
  expect(actor.abilityContact?.marker).toBe(originalContact);
});

it.each(retargetedClips)('plays %s on the Mixamo skin without moving the actor root', (name) => {
  const clip = pilot.clips.get(name);
  expect(clip?.duration).toBeGreaterThan(0);

  const hips = pilot.skin.skeleton.getBoneByName('mixamorigHips');
  const forearm = pilot.skin.skeleton.getBoneByName(name === 'RokokoCalame' ? 'mixamorigLeftForeArm' : 'mixamorigRightForeArm');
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

it('keeps the ankles and knees within a narrow stride throughout PilotRun', () => {
  const { skeleton } = pilot.skin;
  const hips = ['Left', 'Right'].map((side) => skeleton.getBoneByName(`mixamorig${side}UpLeg`));
  const knees = ['Left', 'Right'].map((side) => skeleton.getBoneByName(`mixamorig${side}Leg`));
  const ankles = ['Left', 'Right'].map((side) => skeleton.getBoneByName(`mixamorig${side}Foot`));
  const leftPosition = new Vector3();
  const rightPosition = new Vector3();
  const width = ([left, right]) => Math.abs(left.getWorldPosition(leftPosition).x - right.getWorldPosition(rightPosition).x);

  const clip = pilot.clips.get('PilotRun');
  const mixer = new AnimationMixer(pilot.scene);
  const action = mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
  action.clampWhenFinished = true;
  const samples = 120;
  let maxAnkleWidth = 0;
  let maxKneeWidthRelativeToHips = 0;
  for (let frame = 0; frame <= samples; frame++) {
    mixer.setTime(clip.duration * frame / samples);
    maxAnkleWidth = Math.max(maxAnkleWidth, width(ankles));
    maxKneeWidthRelativeToHips = Math.max(maxKneeWidthRelativeToHips, width(knees) / width(hips));
  }
  mixer.stopAllAction();

  expect(maxAnkleWidth, 'maximum ankle width in meters').toBeLessThan(0.20);
  expect(maxKneeWidthRelativeToHips, 'maximum knee width relative to the hip width').toBeLessThanOrEqual(1.13);
});

it('keeps Cassim’s soles aligned through support and recovery', () => {
  const { scene, skin, clips } = pilot;
  const run = clips.get('PilotRun');
  const position = skin.geometry.getAttribute('position');
  const weights = skin.geometry.getAttribute('skinWeight');
  const joints = skin.geometry.getAttribute('skinIndex');
  const mixer = new AnimationMixer(scene);
  const point = new Vector3();

  function center(indices) {
    const sum = new Vector3();
    for (const index of indices) sum.add(skin.getVertexPosition(index, point));
    return skin.localToWorld(sum.multiplyScalar(1 / indices.length));
  }

  mixer.clipAction(run).play();
  for (const [side, first, last] of [['Left', 0.48, 0.71], ['Right', 0, 0.23]]) {
    const footJoints = new Set(['Foot', 'ToeBase'].map((name) => (
      skin.skeleton.bones.indexOf(skin.skeleton.getBoneByName(`mixamorig${side}${name}`))
    )));
    const sole = [];
    for (let vertex = 0; vertex < position.count; vertex++) {
      if (position.getY(vertex) > 0.04) continue;
      let weight = 0;
      for (let channel = 0; channel < joints.itemSize; channel++) {
        if (footJoints.has(joints.getComponent(vertex, channel))) weight += weights.getComponent(vertex, channel);
      }
      if (weight >= 0.15) sole.push(vertex);
    }
    sole.sort((a, b) => position.getZ(a) - position.getZ(b));
    const groupSize = Math.floor(sole.length * 0.23);
    expect(groupSize, side).toBeGreaterThan(10);
    const heel = sole.slice(0, groupSize);
    const toe = sole.slice(-groupSize);
    function bootAxis(phase) {
      mixer.setTime(run.duration * phase);
      scene.updateMatrixWorld(true);
      return center(toe).sub(center(heel));
    }

    for (let sample = 0; sample <= 12; sample++) {
      const phase = first + (last - first) * sample / 12;
      const boot = bootAxis(phase);
      expect(Math.abs(Math.atan2(boot.x, boot.z)) * 180 / Math.PI, `${side} at ${phase.toFixed(3)}`).toBeLessThan(10);
    }
    for (let sample = 0; sample < 60; sample++) {
      const phase = sample / 60;
      const boot = bootAxis(phase);
      // When the boot rolls up in recovery, compare with the vertical plane of travel.
      const deviation = Math.atan2(Math.abs(boot.x), Math.hypot(boot.y, boot.z)) * 180 / Math.PI;
      expect(deviation, `${side} deviation from the plane of travel at ${phase.toFixed(3)}`).toBeLessThan(10);
    }
  }
  mixer.stopAllAction();
});
