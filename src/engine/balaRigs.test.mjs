import { minColliderClearance } from '../core/exploration/desertColliders';
import { BalaExplorationPhase } from './BalaExplorationPhase';
import { CharacterAnimator, motionProfiles } from './animation/CharacterAnimator';
import { readFile } from 'node:fs/promises';
import { AnimationMixer, Group, Line3, LoopOnce, Object3D, PerspectiveCamera, Quaternion, Scene, Triangle, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import { setCaptainSwordVisibility } from './DesertScene';
import { BalaCinematicActing, retargetBalaMotion } from './BalaCinematicActing';
import { SlashTrail } from './SlashTrail';
import { fastThrow, FireVial } from './FireVial';
import { BalaOpeningScene } from './BalaOpeningScene';
import { BalaWoundActing } from './BalaWoundActing';
import { BalaWoundCamera } from './BalaWoundCamera';
import { BalaWoundRetreat } from './BalaWoundRetreat';

async function readAsset(name) {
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

it.each(['cassim', 'mahdi'])('%s drives FastThrow from the left foot and releases over the braced right leg', async id => {
  const { scene, animations } = await loadAnimatedRig(id + '-mixamo');
  const clip = animations.find(c => c.name === 'FastThrow');
  expect(clip.duration).toBeCloseTo(fastThrow.duration);
  const mixer = new AnimationMixer(scene);
  const action = mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
  action.clampWhenFinished = true;
  const joint = name => scene.getObjectByName('mixamorig' + name);
  const position = name => joint(name).getWorldPosition(new Vector3());
  const world = new Scene();
  const camera = new PerspectiveCamera();
  const prop = new FireVial(world);
  prop.prepare(scene, new Vector3(0, 0, 4));
  const bottle = world.getObjectByName('FireVial');
  const poses = [];
  const rotations = new Map();
  for (let frame = 0; frame <= 55; frame++) {
    mixer.setTime(frame / 30);
    if (frame >= 10 && frame <= 26) {
      prop.hold(frame / 30);
      prop.update(frame / 30, camera, false, false);
      // +Z is the throwing direction. Check the actual grip throughout
      // the knee lift and stride, including the smallest rig.
      expect(position('LeftArm').z - bottle.position.z).toBeGreaterThan(.2);
      expect(position('Spine2').z - bottle.position.z).toBeGreaterThan(.35);
    }
    poses.push({ left: position('LeftFoot'), right: position('RightFoot'), hand: position('LeftHand') });
    for (const name of ['LeftFoot', 'RightFoot', 'LeftLeg', 'RightLeg', 'Head', 'LeftArm', 'LeftForeArm', 'LeftHand']) {
      const rotation = joint(name).quaternion;
      if (frame) expect(rotation.angleTo(rotations.get(name)), name + ' at ' + frame).toBeLessThan(Math.PI / 3);
      rotations.set(name, rotation.clone());
    }
  }
  for (const [foot, start, end] of [['left', 9, 25], ['right', 26, 44]]) {
    for (const pose of poses.slice(start, end + 1)) {
      expect(pose[foot].distanceTo(poses[start][foot])).toBeLessThan(.005);
    }
    expect(poses.at(-1)[foot].distanceTo(poses[0][foot])).toBeLessThan(.005);
  }
  expect(poses[17].right.y).toBeGreaterThan(.7);
  const release = Math.round(fastThrow.release * 30);
  expect(poses[release].hand.y).toBeGreaterThan(1.35);
  expect(poses[release].hand.z - poses[release - 2].hand.z).toBeGreaterThan(.4);
  expect(poses[39].hand.y).toBeLessThan(.95);
  prop.dispose();
});

it.each(['cassim', 'mahdi', 'al-ras-leader', 'al-ras-axe'])('transfers the baked quarter turns to %s without doubling yaw', async id => {
  const { scene, animations } = await loadAnimatedRig(id + '-mixamo');
  const root = new Group();
  root.add(scene);
  const animator = new CharacterAnimator(scene, new Map(animations.map(clip => [clip.name, clip])), root);
  const hips = scene.getObjectByName('mixamorigHips');
  for (const sign of [1, -1]) {
    animator.reset();
    root.rotation.y = 0;
    animator.locomote(0, sign * Math.PI / 2);
    animator.update(0);
    const duration = animator.action.getClip().duration;
    const start = hips.getWorldDirection(new Vector3()).setY(0).normalize();
    animator.update(duration);
    const end = hips.getWorldDirection(new Vector3()).setY(0).normalize();
    expect(start.cross(end).y * sign).toBeGreaterThan(0.98);
    animator.update(0.3);
    expect(root.rotation.y).toBeCloseTo(sign * Math.PI / 2);
    expect(animator.state.clip).toBe('Idle');
  }
});

it.each(['pointer', 'movement'])('holds the lookout pose until %s input, then returns to idle before walking', async input => {
  const actors = await Promise.all(['cassim', 'mahdi'].map(async name => {
    const { scene, animations } = await loadAnimatedRig(name + '-mixamo');
    const root = new Group();
    root.add(scene);
    const clips = new Map(animations.map(clip => [clip.name, clip]));
    if (name === 'cassim') {
      const walk = clips.get('PilotWalk').clone();
      walk.name = 'Walk';
      clips.set('Walk', walk);
    }
    return { root, clips, animator: new CharacterAnimator(scene, clips, root, undefined, motionProfiles[name]) };
  }));
  const idle = { x: 0, z: 0 };
  const completed = [];
  const road = new BalaExplorationPhase(new PerspectiveCamera(), actors,
    (actor, x, z) => actor.root.position.set(x, 0, z), () => {}, intro => completed.push(intro), () => {}, true, false);
  road.update(0, idle, true);
  road.update(1 / 30, idle, true);
  expect(actors[0].animator.state.clip).toBe('Idle');
  expect(actors[0].root.rotation.y).toBe(0);
  expect(actors[1].root.position.x).toBeCloseTo(-4.32, 2);
  expect(actors[1].root.position.z).toBeCloseTo(-9.15, 2);
  expect(actors[1].animator.state.clip).toBe('Listening');
  expect(Math.sin(actors[1].root.rotation.y)).toBeLessThan(-0.95);
  const head = actors[0].root.getObjectByName('mixamorigHead');
  const hand = actors[0].root.getObjectByName('mixamorigRightHand');
  const relative = () => head.worldToLocal(hand.getWorldPosition(new Vector3()));
  for (let frame = 0; frame < 90; frame++) road.update(1 / 30, idle, true);
  expect(completed).toEqual([]);
  expect(relative().y).toBeGreaterThan(0.16);
  expect(relative().y).toBeLessThan(0.22);
  const knuckle = actors[0].root.getObjectByName('mixamorigRightHandMiddle1');
  const visor = head.worldToLocal(knuckle.getWorldPosition(new Vector3()));
  expect(visor.x).toBeGreaterThan(relative().x + 0.05);
  expect(visor.y).toBeGreaterThan(0.14);
  expect(relative().z).toBeGreaterThan(0.13);
  const start = road.checkpoint();
  const walk = { x: 0, z: -2 };
  if (input === 'pointer') road.releaseLookout();
  let last = hand.getWorldPosition(new Vector3());
  for (let frame = 0; frame < 16; frame++) {
    road.update(1 / 30, input === 'pointer' ? idle : walk, true);
    const current = hand.getWorldPosition(new Vector3());
    expect(current.distanceTo(last)).toBeLessThan(0.20);
    last = current;
    if (frame < 13) expect(completed).toEqual([]);
  }
  expect(completed).toEqual([true]);
  expect(relative().y).toBeLessThan(-0.3);
  expect(road.checkpoint()).toEqual(start);
  expect(actors[0].animator.state.clip).toBe('Idle');
  road.update(1 / 30, walk, false);
  expect(road.checkpoint().z).toBeLessThan(start.z);
  road.leave();
});

it('tracks behind the shoulder without rolling even when initialized mid-Idle', async () => {
  const { scene, animations } = await loadAnimatedRig('mahdi-mixamo');
  const mixer = new AnimationMixer(scene);
  mixer.clipAction(animations.find(clip => clip.name === 'Idle')).play();
  mixer.update(0.9);
  const head = scene.getObjectByName('mixamorigHead');
  const chest = scene.getObjectByName('mixamorigSpine2');
  const acting = new BalaCinematicActing(scene);
  const chestRotation = chest.getWorldQuaternion(new Quaternion());
  let previous;
  for (const x of [0.01, -0.01, 0.01, -0.01, -2]) {
    const lookAt = new Vector3(x, 0, -1).applyQuaternion(chestRotation).add(head.getWorldPosition(new Vector3()));
    acting.apply({ lookAt }, previous ? 1 / 30 : 1);
    const local = head.getWorldQuaternion(new Quaternion()).premultiply(chestRotation.clone().invert());
    expect(new Vector3(0, 1, 0).applyQuaternion(local).y).toBeGreaterThan(0.95);
    expect(new Vector3(0, 0, 1).applyQuaternion(local).x).toBeGreaterThan(0.8);
    if (previous) expect(previous.angleTo(local)).toBeLessThan(0.16);
    previous = local;
    acting.restore();
  }
});

it.each(['cassim-mixamo', 'mahdi-mixamo'])('%s can glance without moving the head and releases the gaze', async name => {
  const { scene } = await loadAnimatedRig(name);
  const acting = new BalaCinematicActing(scene);
  const head = scene.getObjectByName('mixamorigHead');
  const authored = head.quaternion.clone();
  const target = head.localToWorld(new Vector3(3, -2, 1));
  acting.apply({ eyeTarget: target }, 0.1);
  expect(head.userData.eyeX).toBeGreaterThan(3);
  expect(head.userData.eyeX).toBeLessThanOrEqual(4.1);
  expect(head.userData.eyeY).toBeLessThan(-2);
  expect(head.quaternion.angleTo(authored)).toBeLessThan(0.001);
  acting.restore();
  expect([head.userData.eyeX, head.userData.eyeY]).toEqual([0, 0]);
});

it('keeps gaze and a held prop on their marks while preserving the mixed pose when released', async () => {
  const { scene, animations } = await loadAnimatedRig('mahdi-mixamo');
  const acting = new BalaCinematicActing(scene);
  const mixer = new AnimationMixer(scene);
  mixer.clipAction(animations.find(({ name }) => name === 'Idle')).play();
  mixer.update(0.6);
  const neck = scene.getObjectByName('mixamorigNeck');
  const authoredNeck = neck.quaternion.clone();
  const lookAt = new Vector3(1, 1.65, 3);
  const wrist = new Vector3(-0.2, 0.9, 0.22);
  acting.apply({ lookAt, rightHand: { target: wrist, grip: 0.5 } }, 1);
  expect(neck.quaternion.angleTo(authoredNeck)).toBeGreaterThan(0.05);
  expect(acting.landmark('rightHand', new Vector3()).distanceTo(wrist)).toBeLessThan(0.002);
  acting.restore();
  expect(neck.quaternion.angleTo(authoredNeck)).toBeLessThan(0.001);
});

it('keeps Cassim’s grip in front as he turns and passes a lead to Mahdi', async () => {
  const stage = new Scene();
  const [cassim, mahdi, captain, guard] = await Promise.all([
    'cassim-mixamo', 'mahdi-mixamo', 'al-ras-leader-mixamo', 'al-ras-axe-mixamo',
  ].map(async (name) => {
    const { scene, animations } = await loadAnimatedRig(name);
    const root = new Group();
    const terrainPivot = new Group();
    terrainPivot.add(scene);
    root.add(terrainPivot);
    stage.add(root);
    const clips = new Map(animations.map(clip => [clip.name, clip]));
    return { root, terrainPivot, clips, animator: new CharacterAnimator(scene, clips, root) };
  }));
  let leadEnds;
  const camera = new PerspectiveCamera(50, 16 / 9);
  const opening = new BalaOpeningScene(camera, {
    mounts: [new Group(), new Group()],
    attachPurse(actor) {
      const purse = new Object3D();
      actor.add(purse);
      return purse;
    },
    update(_dt, _arrival, _alert, leads) { leadEnds = leads.map(end => end?.clone() ?? null); },
  }, cassim, mahdi, captain, guard, {
    place: (actor, x, z) => actor.root.position.set(x, 0, z),
    play(actor, name) { actor.animator.play('cinematic', name); },
    sound() {},
    finish() {},
  }, true);

  const pose = (actor, bone) => actor.root.getObjectByName(`mixamorig${bone}`).getWorldPosition(new Vector3());
  const palm = (actor, side) => pose(actor, `${side}Hand`).lerp(pose(actor, `${side}HandMiddle1`), 0.6);
  const sword = cassim.root.getObjectByName('BattleSword');
  expect(cassim.root.getObjectByName('OpeningStowedSword')).toBeUndefined();
  expect(sword.visible).toBe(false);
  const playBeat = (beat, frames) => {
    opening.enter(beat);
    for (let frame = 0; frame < frames; frame++) opening.update(1 / 60);
  };
  const expectFront = (end, label) => {
    const hips = cassim.root.worldToLocal(pose(cassim, 'Hips'));
    const localGrip = cassim.root.worldToLocal(end.clone());
    expect(localGrip.z - hips.z, label).toBeGreaterThan(0.13);
  };

  for (const beat of ['relief', 'banter', 'principle', 'debt', 'remount-order', 'offer-rein']) {
    playBeat(beat, 60);
    expect(sword.visible).toBe(false);
    expectFront(leadEnds[0], `${beat} left hand`);
    expectFront(leadEnds[1], `${beat} offering hand`);
  }
  playBeat('ridge', 15);
  const gaze = mahdi.root.getObjectByName('mixamorigHead');
  expect(gaze.getWorldDirection(new Vector3()).y).toBeLessThan(-0.2);
  const handGap = palm(cassim, 'Right').distanceTo(palm(mahdi, 'Right'));
  expect(handGap).toBeLessThan(0.14);
  expect(pose(cassim, 'RightHand').distanceTo(pose(mahdi, 'RightHand'))).toBeGreaterThan(0.1);
  for (let frame = 0; frame < 60; frame++) opening.update(1 / 60);
  expect(leadEnds[1].distanceTo(palm(mahdi, 'Right'))).toBeLessThan(0.02);
  expect(gaze.getWorldDirection(new Vector3()).y).toBeGreaterThan(-0.2);
  for (const beat of ['fresh-start', 'offscreen']) {
    opening.enter(beat);
    const bone = mahdi.root.getObjectByName('mixamorigHead');
    for (let frame = 0; frame < 30; frame++) {
      const before = bone.getWorldQuaternion(new Quaternion());
      opening.update(1 / 30);
      const after = bone.getWorldQuaternion(new Quaternion());
      expect(new Vector3(0, 1, 0).applyQuaternion(after).y).toBeGreaterThan(0.6);
      expect(after.angleTo(before)).toBeLessThan(0.8);
    }
    const face = mahdi.root.getObjectByName('Mahdi_Mixamo');
    const smile = face.morphTargetInfluences[face.morphTargetDictionary.expr_smile];
    expect(smile).toBeCloseTo(beat === 'fresh-start' ? 1 : 0, 2);
    camera.updateMatrixWorld(true);
    const head = pose(mahdi, 'Head').project(camera);
    expect(Math.abs(head.x), beat).toBeLessThan(0.35);
    expect(Math.abs(head.y), beat).toBeLessThan(0.45);
  }
  playBeat('demand', 60);
  expectFront(leadEnds[0], 'Cassim’s remaining lead under tension');

  expect(sword.visible).toBe(false);
  // Compare the first visible frame with the expected grip pose in Cassim's local space.
  const stowed = new Object3D();
  stowed.position.set(-0.31, 0.84, 0.10);
  stowed.rotation.set(0.16, 0.58, -0.10);
  stowed.scale.copy(sword.getWorldScale(new Vector3()));
  cassim.root.add(stowed);
  const tip = blade => blade.localToWorld(new Vector3(0, -0.69, -0.15));
  let previousTip = tip(stowed);
  let previousHilt = stowed.getWorldPosition(new Vector3());
  let transferred = false;
  opening.enter('draw-blade');
  for (let frame = 1; frame <= 30; frame++) {
    opening.update(1 / 30);
    expect(mahdi.animator.state.clip).not.toBe('BattleRetreat');
    expect(sword.visible).toBe(frame / 30 >= 0.95 * 0.42);
    const blade = sword.visible ? sword : stowed;
    const hilt = blade.getWorldPosition(new Vector3());
    if (!transferred && sword.visible) {
      expect(hilt.distanceTo(previousHilt)).toBeLessThan(0.05);
      expect(tip(blade).distanceTo(previousTip)).toBeLessThan(0.06);
      transferred = true;
    }
    if (sword.visible) {
      for (const digit of ['Middle', 'Thumb']) {
        const joint = cassim.root.getObjectByName('mixamorigRightHand' + digit + '2');
        const track = cassim.clips.get('BattleIdle').tracks.find(t => t.name === joint.name + '.quaternion');
        expect(joint.quaternion.angleTo(new Quaternion().fromArray(track.values).normalize())).toBeLessThan(0.002);
      }
      const arm = pose(cassim, 'RightHand').sub(pose(cassim, 'RightForeArm'));
      const hand = pose(cassim, 'RightHandMiddle1').sub(pose(cassim, 'RightHand'));
      expect(arm.angleTo(hand)).toBeLessThan(1.35);
    }
    previousTip = tip(blade);
    previousHilt = hilt;
  }
  expect(transferred).toBe(true);
  expect(previousTip.y).toBeGreaterThan(previousHilt.y);
  expect(leadEnds).toEqual([null, null]);
  playBeat('warning', 30);
  expect(sword.visible).toBe(true);
  playBeat('battle-transition', 30);
  expect(cassim.root.position.x).toBeCloseTo(0.21);
  expect(mahdi.root.position.z).toBeCloseTo(-9.29);
});

it('sweeps the writing point of Cassim’s calame through its authored impact', async () => {
  const { scene, animations } = await loadAnimatedRig('cassim-mixamo');
  const mixer = new AnimationMixer(scene);
  mixer.clipAction(animations.find(clip => clip.name === 'RokokoCalame')).play();
  mixer.update(19 / 30);
  const weapon = scene.getObjectByName('BattleCalame');
  const trail = new SlashTrail(new Scene());
  const tip = trail.worldTip(weapon, new Vector3());
  expect(weapon.worldToLocal(tip.clone()).y).toBeGreaterThan(0.17);
  const marker = scene.getObjectByName('RokokoCalameContact').getWorldPosition(new Vector3());
  expect(tip.distanceTo(marker)).toBeLessThan(0.05);
  trail.dispose();
});

it('boards both riders, takes the purse into the desert and leaves the broken cord with Mahdi', async () => {
  const stage = new Scene();
  const [captain, guard, mahdi, first, second] = await Promise.all([
    'al-ras-leader-mixamo', 'al-ras-axe-mixamo', 'mahdi-mixamo', 'bala-camel', 'bala-camel',
  ].map(async (name) => {
    const { scene, animations } = await loadAnimatedRig(name);
    const root = new Group();
    const terrainPivot = new Group();
    terrainPivot.add(scene);
    root.add(terrainPivot);
    stage.add(root);
    const clips = new Map(animations.map(clip => [clip.name, clip]));
    return { root, terrainPivot, clips, animator: new CharacterAnimator(scene, clips, root) };
  }));
  const purse = new Object3D();
  mahdi.root.getObjectByName('mixamorigHips').add(purse);
  purse.position.set(-0.215, 0.079, 0.076);
  const retreat = new BalaWoundRetreat({
    scene: stage, fugitives: [captain, guard], mounts: [first, second], mahdi, purse,
    place: (actor, x, z) => actor.root.position.set(x, 0, z),
    play(actor, name) { actor.animator.play('cinematic', name); },
  });
  retreat.begin();
  expect(retreat.purse).toBe(purse);
  expect(purse.parent === stage).toBe(true);
  expect(purse.visible).toBe(false);
  expect(retreat.brokenCord.visible).toBe(true);
  // Hidden during Cassim's front-facing sword strike cut.
  retreat.update('final-slash', 0.5, 1 / 60);
  expect(first.root.visible).toBe(false);
  expect(second.root.visible).toBe(false);
  // Both fugitives cut in already mounted on their camels and galloping away fast.
  expect(captain.root.parent === first.root.getObjectByName('RiderSocket')).toBe(true);
  expect(guard.root.parent === second.root.getObjectByName('RiderSocket')).toBe(true);
  const mounts = [first, second];
  const starts = mounts.map(({ root }) => root.position.clone());
  for (let frame = 1; frame <= 20; frame++) {
    retreat.update('flee', frame / 20, 1 / 60);
  }
  expect(first.root.visible).toBe(true);
  expect(second.root.visible).toBe(true);
  mounts.forEach(({ root }, index) => {
    expect(starts[index].z).toBeGreaterThan(-7);
    expect(root.position.z - starts[index].z).toBeGreaterThan(4);
  });
  const joint = (actor, name) => actor.root.getObjectByName('mixamorig' + name).getWorldPosition(new Vector3());
  for (let frame = 1; frame <= 48; frame++) retreat.update('purse', frame / 48, 1 / 60);
  const camera = new PerspectiveCamera(45, 16 / 9, 0.01, 100);
  const shots = new BalaWoundCamera(camera, null, mahdi, null, retreat, null, false);
  expect(shots.update('purse', 0.8, 1, 1 / 60)).toBe('bourse-volee');
  camera.updateMatrixWorld();
  expect(Math.abs(purse.getWorldPosition(new Vector3()).project(camera).y)).toBeLessThan(0.65);
  for (let frame = 1; frame <= 240; frame++) {
    for (const { root } of mounts) {
      expect(minColliderClearance(root.position.x, root.position.z, 0.65).clearance).toBeGreaterThan(0.35);
    }
    retreat.update('taunt', 0, 1 / 60);
    expect(shots.update('taunt', frame / 60, 0, 1 / 60)).toBe('raillerie');
    camera.updateMatrixWorld();
    const face = joint(guard, 'Head').add(new Vector3(0, 0.11, 0)).project(camera);
    expect(Math.abs(face.y)).toBeLessThan(0.4);
    expect(Math.abs(face.x)).toBeLessThan(0.25);
  }
  expect(purse.visible).toBe(true);
  for (const digit of ['Middle1', 'Middle3', 'Thumb3']) {
    expect(purse.position.distanceTo(joint(guard, 'LeftHand' + digit))).toBeLessThan(0.07);
  }
  retreat.update('empty-belt', 0.1, 1 / 60);
  expect(second.root.visible).toBe(false);
  expect(purse.visible).toBe(false);
  const offered = new Vector3(-1, 0.7, -9);
  retreat.cordInHand(offered);
  expect(retreat.brokenCord.position).toEqual(offered);
  retreat.cordInHand();
  expect(retreat.brokenCord.position.distanceTo(offered)).toBeGreaterThan(1);
});

it('reuses the resident walk and ride without changing the source or recipient rigs', async () => {
  const [{ scene: cassim, animations: cassimClips }, { scene: mahdi }, { scene: captain, animations: captainClips }] = await Promise.all([
    loadAnimatedRig('cassim-mixamo'),
    loadAnimatedRig('mahdi-mixamo'),
    loadAnimatedRig('al-ras-leader-mixamo'),
  ]);
  const joint = (scene, label) => scene.getObjectByName(`mixamorig${label}`);
  const position = (scene, label) => joint(scene, label).getWorldPosition(new Vector3());
  const restKnee = joint(mahdi, 'LeftLeg').position.clone();
  const restHips = position(mahdi, 'Hips');
  const donorHips = position(cassim, 'Hips');
  const walk = retargetBalaMotion(cassim, mahdi, cassimClips.find(({ name }) => name === 'PilotWalk'), 'Walk');
  const ride = retargetBalaMotion(captain, mahdi, captainClips.find(({ name }) => name === 'Ride'), 'Ride');
  expect(position(cassim, 'Hips').distanceTo(donorHips)).toBe(0);
  expect(position(mahdi, 'Hips').distanceTo(restHips)).toBe(0);
  const mixer = new AnimationMixer(mahdi);
  const cycle = mixer.clipAction(walk).play();
  const body = mahdi.getObjectByName('Mahdi_Mixamo');
  const vertex = new Vector3();
  for (const phase of [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875]) {
    mixer.setTime(phase * walk.duration);
    mahdi.updateMatrixWorld(true);
    let lowest = Infinity;
    for (let index = 0; index < body.geometry.getAttribute('position').count; index++) {
      body.getVertexPosition(index, vertex).applyMatrix4(body.matrixWorld);
      lowest = Math.min(lowest, vertex.y);
    }
    expect(lowest, `retargeted walk phase ${phase}`).toBeGreaterThan(-0.02);
    expect(lowest, `retargeted walk phase ${phase}`).toBeLessThan(0.03);
  }
  mixer.setTime(0.1);
  const firstStep = position(mahdi, 'LeftFoot');
  mixer.setTime(0.6);
  expect(position(mahdi, 'LeftFoot').distanceTo(firstStep)).toBeGreaterThan(0.25);
  expect(joint(mahdi, 'LeftLeg').position.distanceTo(restKnee)).toBe(0);
  cycle.stop();
  mixer.clipAction(ride).play();
  mixer.setTime(0.1);
  expect(position(mahdi, 'LeftLeg').x - position(mahdi, 'RightLeg').x).toBeGreaterThan(0.38);
  expect(position(mahdi, 'Hips').y - position(mahdi, 'LeftLeg').y).toBeLessThan(0.29);
});

it('holds the wounded kneel through the reveal and lifts Mahdi to the saddle mark', async () => {
  const stage = new Scene();
  const [cassim, mahdi] = await Promise.all(['cassim-mixamo', 'mahdi-mixamo'].map(async (name) => {
    const { scene, animations } = await loadAnimatedRig(name);
    const root = new Group();
    const terrainPivot = new Group();
    terrainPivot.add(scene);
    root.add(terrainPivot);
    stage.add(root);
    const clips = new Map(animations.map(clip => [clip.name, clip]));
    return { root, terrainPivot, clips, animator: new CharacterAnimator(scene, clips, root) };
  }));
  const walk = cassim.clips.get('PilotWalk');
  cassim.clips.set('Walk', walk);
  mahdi.clips.set('Walk', retargetBalaMotion(cassim.terrainPivot.children[0], mahdi.terrainPivot.children[0], walk, 'Walk'));
  const sounds = [];
  const scene = new BalaWoundActing(cassim, mahdi, {
    place: (actor, x, z) => actor.root.position.set(x, 0, z),
    footstep() {},
    sound: cue => sounds.push(cue),
  });
  const mount = new Vector3(0.62, 0, -7.5);
  scene.begin(new Vector3(0.21, 0, -10.53), new Vector3(-1.01, 0, -9.29), mount,
    new Vector3(-4, 1.8, -20));
  const playBeat = (beat, duration) => {
    const frames = Math.ceil(duration * 60);
    for (let frame = 1; frame <= frames; frame++) {
      scene.update(beat, duration * frame / frames, frame / frames, duration / frames);
    }
  };
  const joint = (actor, name) => actor.root.getObjectByName(`mixamorig${name}`).getWorldPosition(new Vector3());
  const height = (actor) => joint(actor, 'Hips').y;
  const wound = mahdi.root.getObjectByName('BattleWound');
  playBeat('flee', 0.6);
  const standing = height(mahdi);
  const cassimStanding = height(cassim);
  playBeat('empty-belt', 0.9);
  const heading = mahdi.root.rotation.y;
  playBeat('stumble', 1.85);
  expect(mahdi.root.rotation.y).toBeCloseTo(heading, 2);
  expect(wound.visible).toBe(false);
  expect(height(mahdi)).toBeLessThan(standing - 0.15);
  expect(sounds).toEqual(['knee']);
  const handGap = () => joint(mahdi, 'RightHandMiddle1').distanceTo(scene.woundPoint(new Vector3()));
  for (let frame = 1; frame <= 21; frame++) scene.update('reveal', frame / 30, frame / 45, 1 / 30);
  expect(wound.visible).toBe(true);
  const initialRed = wound.material.color.r;
  const covered = handGap();
  for (let frame = 22; frame <= 28; frame++) scene.update('reveal', frame / 30, frame / 45, 1 / 30);
  expect(wound.material.color.r).toBeLessThan(initialRed * 0.8);
  for (let frame = 29; frame <= 45; frame++) scene.update('reveal', frame / 30, frame / 45, 1 / 30);
  expect(handGap()).toBeGreaterThan(covered + 0.06);
  expect(height(mahdi)).toBeLessThan(standing - 0.15);
  expect(height(cassim)).toBeLessThan(cassimStanding - 0.14);
  const head = actor => actor.root.getObjectByName('mixamorigHead').getWorldPosition(new Vector3());
  expect(head(cassim).distanceTo(head(mahdi))).toBeGreaterThan(0.25);
  expect(scene.woundPoint(new Vector3()).distanceTo(mahdi.root.position)).toBeLessThan(1.05);
  const plantedAnkle = joint(mahdi, 'RightFoot');
  for (let frame = 1; frame <= 27; frame++) {
    scene.update('catch', frame / 60, frame / 60, 1 / 60);
    expect(joint(mahdi, 'RightFoot').distanceTo(plantedAnkle)).toBeLessThan(0.05);
  }
  const supportPalm = joint(mahdi, 'LeftHandMiddle1');
  expect(supportPalm.y).toBeLessThan(0.12);
  playBeat('cord', 0.7);
  expect(scene.cordHand.distanceTo(mahdi.root.position)).toBeLessThan(1.12);
  for (let frame = 1; frame <= 69; frame++) {
    scene.update('support', frame / 60, frame / 69, 1 / 60);
    const shoulder = joint(cassim, 'RightArm');
    const elbow = joint(mahdi, 'LeftForeArm');
    expect(elbow.y - shoulder.y).toBeGreaterThan(0.05);
    expect(elbow.distanceTo(shoulder)).toBeLessThan(0.16);
    expect(joint(cassim, 'LeftHandMiddle1').distanceTo(joint(mahdi, 'LeftHand'))).toBeLessThan(0.10);
    expect(joint(cassim, 'RightHand').distanceTo(joint(mahdi, 'Spine1'))).toBeLessThan(0.20);
  }
  expect(height(mahdi)).toBeGreaterThan(standing - 0.08);
  expect(scene.cordHand).toBeUndefined();
});

function distanceToPropSurface(prop, point) {
  let distance = Infinity;
  const triangle = new Triangle();
  const nearest = new Vector3();
  prop.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const positions = mesh.geometry.getAttribute('position');
    const index = mesh.geometry.getIndex();
    const count = index?.count ?? positions.count;
    const local = mesh.worldToLocal(point.clone());
    for (let vertex = 0; vertex < count; vertex += 3) {
      const [a, b, c] = [vertex, vertex + 1, vertex + 2].map((i) => index ? index.getX(i) : i);
      triangle.a.fromBufferAttribute(positions, a);
      triangle.b.fromBufferAttribute(positions, b);
      triangle.c.fromBufferAttribute(positions, c);
      triangle.closestPointToPoint(local, nearest);
      distance = Math.min(distance, mesh.localToWorld(nearest).distanceTo(point));
    }
  });
  return distance;
}

it.each(['cassim', 'mahdi', 'al-ras-leader', 'al-ras-axe'])('curls %s’s fingers into the palm throughout the clip library', async id => {
  const { scene, animations } = await loadAnimatedRig(id + '-mixamo');
  const mixer = new AnimationMixer(scene);
  for (const clip of animations) {
    const action = mixer.clipAction(clip).play();
    mixer.update(clip.duration / 2);
    for (const side of ['Right', 'Left']) {
      const joint = suffix => scene.getObjectByName('mixamorig' + side + 'Hand' + suffix).getWorldPosition(new Vector3());
      const forward = joint('Middle1').sub(joint('')).normalize();
      const inward = joint('Index1').sub(joint('Pinky1')).cross(forward).normalize().multiplyScalar(side === 'Left' ? -1 : 1);
      const armed = side === 'Right' || id === 'cassim' || id === 'al-ras-leader';
      const holding = armed && ['BattleIdle', 'Guard', 'Attack'].includes(clip.name);
      const label = clip.name + ' ' + side;
      for (const digit of ['Index', 'Middle', 'Ring', 'Pinky']) {
        const base = joint(digit + '1');
        const mid = joint(digit + '2');
        const end = joint(digit + '3');
        expect(mid.clone().sub(base).normalize().dot(inward), label + digit).toBeGreaterThan(holding ? 0.45 : 0);
        expect(end.clone().sub(mid).normalize().dot(inward), label + digit).toBeGreaterThan(0);
        if (clip.name === 'RideIdle') expect(end.clone().sub(mid).dot(forward), label).toBeGreaterThan(0);
        if (holding && clip.name === 'BattleIdle') {
          const prop = scene.getObjectByName(id.startsWith('al-ras') ? 'AlRasWeapon' : side === 'Left' ? 'BattleCalame' : 'BattleSword');
          expect(distanceToPropSurface(prop, end), label + digit).toBeLessThan(0.03);
        }
      }
    }
    action.stop();
  }
});

function quarterFrameSamples(clip) {
  // Arm and prop tracks can separate between baked keys, even when every keyframe is correct.
  const { times: keys } = clip.tracks.reduce((dense, track) => track.times.length > dense.times.length ? track : dense);
  return Array.from(keys).flatMap((time, index) => {
    if (index === keys.length - 1) return [time];
    const interval = keys[index + 1] - time;
    return [time, time + interval / 4, time + interval / 2, time + 3 * interval / 4];
  });
}

const captainWristBendLimit = 95 * Math.PI / 180;

function wristBend(scene, side) {
  const joint = (part) => scene.getObjectByName(`mixamorig${side}${part}`).getWorldPosition(new Vector3());
  const wrist = joint('Hand');
  return wrist.clone().sub(joint('ForeArm')).angleTo(joint('HandMiddle1').sub(wrist));
}

function expectPalmRestOnPommel(scene, pommelTop, label) {
  const joint = (part) => scene.getObjectByName(`mixamorigRight${part}`).getWorldPosition(new Vector3());
  const fingers = ['Index', 'Middle', 'Ring', 'Pinky'];
  const knuckles = fingers.map((digit) => joint(`Hand${digit}1`));
  const wrist = joint('Hand');
  const center = knuckles.reduce((point, knuckle) => point.add(knuckle), new Vector3()).multiplyScalar(0.25);
  const palmForward = center.clone().sub(wrist).normalize();
  const palmNormal = knuckles[0].clone().sub(knuckles[3]).cross(palmForward).normalize();
  const palm = wrist.clone().lerp(center, 0.58);
  const contact = pommelTop.getWorldPosition(new Vector3());
  const palmContact = scene.getObjectByName('RightPalmContact').getWorldPosition(new Vector3());

  expect(wrist.clone().sub(joint('ForeArm')).angleTo(palmForward), `${label} wrist bend`).toBeLessThan(25 * Math.PI / 180);
  expect(palmNormal.y, `${label} palm facing down`).toBeLessThan(-0.85);
  expect(Math.hypot(palm.x - contact.x, palm.z - contact.z), `${label} palm over cap`).toBeLessThan(0.04);
  expect(palm.y - contact.y, `${label} palm above cap`).toBeGreaterThan(-0.008);
  expect(palm.y - contact.y, `${label} palm near cap`).toBeLessThan(0.05);
  expect(palmContact.distanceTo(contact), `${label} palm surface touching cap`).toBeLessThan(0.008);
  expect(palmContact.y - contact.y, `${label} palm surface stays on top of cap`).toBeGreaterThan(-0.004);

  for (const [index, digit] of fingers.entries()) {
    const middle = joint(`Hand${digit}2`);
    const tip = joint(`Hand${digit}3`);
    const proximal = middle.clone().sub(knuckles[index]);
    const distal = tip.sub(middle);
    expect(proximal.angleTo(palmForward), `${label} ${digit} open at knuckle`).toBeLessThan(0.75);
    expect(proximal.angleTo(distal), `${label} ${digit} open between joints`).toBeLessThan(0.70);
  }
}

function expectMixamoFingers(skeleton) {
  for (const side of ['Left', 'Right']) {
    const hand = skeleton.getBoneByName(`mixamorig${side}Hand`);
    expect(hand, side).toBeDefined();
    for (const digit of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) {
      let parent = hand;
      for (let segment = 1; segment <= 3; segment++) {
        const joint = `mixamorig${side}Hand${digit}${segment}`;
        const bone = skeleton.getBoneByName(joint);
        expect(bone?.parent, joint).toBe(parent);
        parent = bone;
      }
    }
  }
}

it.each([
  ['cassim-mixamo', [['BattleSword', 'mixamorig:RightHand'], ['BattleCalame', 'mixamorig:LeftHand']]],
  ['mahdi-mixamo', [['BattleSword', 'mixamorig:RightHand']]],
  ['al-ras-leader-mixamo', [['AlRasWeapon', 'mixamorig:RightHand']]],
  ['al-ras-axe-mixamo', [['AlRasWeapon', 'mixamorig:RightHand']]],
])('%s exports separate finger chains and keeps each weapon attached to its gripping hand', async (name, grips) => {
  const { nodes, skins } = await loadAsset(name);
  const joints = new Set(skins[0].joints);
  const digitNames = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'];
  for (const side of ['Left', 'Right']) {
    for (const digit of digitNames) {
      let parent = nodes.find(({ name }) => name === `mixamorig:${side}Hand`);
      for (let segment = 1; segment <= 3; segment++) {
        const index = parent.children.find((index) =>
          nodes[index].name === `mixamorig:${side}Hand${digit}${segment}`,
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

it.each(['mahdi-mixamo'])('%s keeps Mahdi’s eye geometry behind the wire rims', async (name) => {
  const { nodes, meshes, accessors } = await loadAsset(name);
  const eyes = nodes.find(({ name }) => name === 'MahdiEyes');
  const rims = nodes.find(({ name }) => name === 'MahdiGlassRims');
  const depths = (node) => meshes[node.mesh].primitives.map((primitive) => accessors[primitive.attributes.POSITION]);

  expect(eyes.skin).toBe(rims.skin);
  const eyeFront = Math.max(...depths(eyes).map(({ max }) => max[2]));
  const backOfRims = Math.min(...depths(rims).map(({ min }) => min[2]));
  expect(backOfRims - eyeFront).toBeGreaterThan(0.003);
});

const combatClips = ['Idle', 'Talk', 'Walk', 'BattleIdle', 'BattleAdvance', 'BattleRetreat',
  'Attack', 'Guard', 'Brace', 'Hit', 'Dodge', 'Defeat', 'DashIn', 'LeapBack', 'DefeatLoop', 'FocusLoop'];
const swordRigs = [
  ['mahdi-mixamo', 'BattleSword', 14 / 29],
  ['al-ras-leader-mixamo', 'AlRasWeapon', 13 / 29],
];

it.each(swordRigs)('%s keeps the Bala clips and equipment on the playable rig', async (name, weaponName) => {
  const { scene, animations } = await loadAnimatedRig(name);
  const clips = new Map(animations.map((clip) => [clip.name, clip]));
  const extra = name === 'mahdi-mixamo' ? ['Block', 'Item', 'Cover', 'Wound', 'Poisoned', 'ProtectedStepBack',
    'WoundStumbleKneel', 'WoundRevealFlank', 'WoundArmGiveOut', 'SupportedWalkLoop', 'MountCamelFront', 'RideWoundedLoop'] : ['Ride'];
  for (const clipName of [...combatClips, ...extra]) {
    expect(clips.get(clipName)?.validate(), clipName).toBe(true);
    expect(clips.get(clipName)?.duration, clipName).toBeGreaterThan(0);
  }

  const skins = new Set();
  scene.traverse((node) => {
    if (node.isSkinnedMesh) skins.add(node.skeleton);
  });
  const skeleton = [...skins].find((skin) => skin.getBoneByName('mixamorigHips'));
  expect(skeleton).toBeDefined();
  expect(skeleton.bones).toHaveLength(67);
  expect(skeleton.getBoneByName('mixamorigHead')).toBeDefined();
  expect(skeleton.getBoneByName('ForeArmTwistL')).toBeDefined();
  expect(skeleton.getBoneByName('ForeArmTwistR')).toBeDefined();
  expectMixamoFingers(skeleton);
  expect(scene.getObjectByName(weaponName)?.parent).toBe(skeleton.getBoneByName('mixamorigRightHand'));
  if (name === 'mahdi-mixamo') expect(scene.getObjectByName('BattleWound')).toBeDefined();
});

it.each(['cassim-mixamo', 'mahdi-mixamo', 'al-ras-leader-mixamo', 'al-ras-axe-mixamo'])(
  '%s preserves PBR textures and the shared facial morph targets',
  async (name) => {
    const doc = await loadAsset(name);
    const bodyMat = doc.materials.find((m) => m.pbrMetallicRoughness?.baseColorTexture && m.normalTexture);
    expect(bodyMat, `${name} PBR material with normalTexture`).toBeDefined();
    expect(bodyMat.pbrMetallicRoughness?.metallicRoughnessTexture, `${name} metallicRoughnessTexture`).toBeDefined();

    const { scene } = await loadAnimatedRig(name);
    let mainMesh;
    scene.traverse((node) => {
      if (node.isSkinnedMesh && (!mainMesh || node.geometry.getAttribute('position').count > mainMesh.geometry.getAttribute('position').count)) {
        mainMesh = node;
      }
    });
    expect(mainMesh).toBeDefined();
    expect(Object.keys(mainMesh.morphTargetDictionary ?? {})).toEqual(
      expect.arrayContaining(['blink', 'mouth_talk', 'expr_serious', 'expr_pain', 'expr_smile']),
    );
    expect(scene.getObjectByName('DentalArch')?.parent).toBe(mainMesh.skeleton.getBoneByName('mixamorigHead'));
    expect(scene.getObjectByName('MouthOverlay')).toBeUndefined();
    const position = mainMesh.geometry.getAttribute('position');
    const morph = key => mainMesh.geometry.morphAttributes.position[mainMesh.morphTargetDictionary[key]];
    for (const side of [-1, 1]) {
      let lid = 0, jaw = 0, rounding = 0, brow = 0;
      for (let i = 0; i < position.count; i++) {
        if (position.getX(i) * side <= 0) continue;
        lid = Math.max(lid, -morph('blink').getY(i));
        jaw = Math.max(jaw, -morph('mouth_talk').getY(i));
        rounding = Math.max(rounding, morph('mouth_round').getZ(i));
        brow = Math.max(brow, morph('expr_pain').getY(i));
      }
      expect(lid).toBeGreaterThan(0.004);
      expect(jaw).toBeGreaterThan(0.008);
      expect(rounding).toBeGreaterThan(0.002);
      expect(brow).toBeGreaterThan(0.001);
    }
    if (name === 'al-ras-axe-mixamo') {
      // The rider looks back over his shoulder. Neck influence here separates
      // the front of the lips from the teeth, which follow only the head.
      const { skinIndex, skinWeight } = mainMesh.geometry.attributes;
      const head = scene.getObjectByName('DentalArch').parent;
      for (let i = 0; i < position.count; i++) {
        if (morph('mouth_round').getZ(i) <= .002) continue;
        expect(mainMesh.skeleton.bones[skinIndex.getX(i)] === head).toBe(true);
        expect(skinWeight.getX(i)).toBeCloseTo(1, 5);
      }
    }
    if (name === 'mahdi-mixamo') {
      expect(scene.getObjectByName('MahdiEyes').morphTargetDictionary.blink).toBeDefined();
    }
  },
);

it('equips Mahdi with his ~42 cm curved scimitar and widened readable BattleWound', async () => {
  const { scene } = await loadAnimatedRig('mahdi-mixamo');
  const sword = scene.getObjectByName('BattleSword');
  const wound = scene.getObjectByName('BattleWound');
  expect(sword).toBeDefined();
  expect(wound).toBeDefined();
  sword.geometry.computeBoundingBox();
  const sSize = sword.geometry.boundingBox.getSize(new Vector3());
  const sLen = Math.max(sSize.x, sSize.y, sSize.z);
  expect(sLen).toBeGreaterThan(0.36);
  expect(sLen).toBeLessThan(0.48);
  wound.geometry.computeBoundingBox();
  const wSize = wound.geometry.boundingBox.getSize(new Vector3());
  expect(Math.hypot(wSize.x, wSize.y, wSize.z)).toBeGreaterThan(0.11);
});

it.each(swordRigs)('%s lands the blade on the battle contact at the impact phase',
  async (name, weaponName, phase) => {
    const { scene, animations } = await loadAnimatedRig(name);
    const weapon = scene.getObjectByName(weaponName);
    const marker = scene.getObjectByName('AttackContact');
    const attack = animations.find((clip) => clip.name === 'Attack');
    expect(weapon).toBeDefined();
    expect(marker).toBeDefined();
    expect(attack?.duration).toBeCloseTo(29 / 30, 5);

    const mixer = new AnimationMixer(scene);
    mixer.clipAction(attack).setLoop(LoopOnce, 1).play();
    mixer.setTime(0);
    const contact = marker.getWorldPosition(new Vector3());
    mixer.setTime(attack.duration * phase);
    scene.updateMatrixWorld(true);
    expect(marker.getWorldPosition(new Vector3()).distanceTo(contact)).toBeLessThan(0.001);

    expect(distanceToPropSurface(weapon, contact)).toBeLessThan(0.015);
    expect(weapon.parent.getWorldPosition(new Vector3()).distanceTo(contact)).toBeGreaterThan(0.15);
  },
);

it('leads the captain’s impact with the modeled cutting edge', async () => {
  const { scene, animations } = await loadAnimatedRig('al-ras-leader-mixamo');
  const sword = scene.getObjectByName('AlRasWeapon');
  const edge = sword.getObjectByName('SwordEdgeContact');
  const spine = sword.getObjectByName('SwordSpineContact');
  expect(edge).toBeDefined();
  expect(spine).toBeDefined();
  // The convex edge lies on the positive-X side of this cross-section of the sword mesh.
  expect(edge.position.x - spine.position.x).toBeGreaterThan(0.045);
  expect(Math.abs(edge.position.y - spine.position.y)).toBeLessThan(0.015);

  const mixer = new AnimationMixer(scene);
  const attack = animations.find((clip) => clip.name === 'Attack');
  mixer.clipAction(attack).setLoop(LoopOnce, 1).play();
  const impactTime = attack.duration * 13 / 29;
  const approachTime = 1 / 60;
  const midpoint = (time) => {
    mixer.setTime(time);
    scene.updateMatrixWorld(true);
    return edge.getWorldPosition(new Vector3()).lerp(spine.getWorldPosition(new Vector3()), 0.5);
  };
  const previous = midpoint(impactTime - approachTime);
  const impact = midpoint(impactTime);
  const edgePosition = edge.getWorldPosition(new Vector3());
  const spinePosition = spine.getWorldPosition(new Vector3());
  expect(distanceToPropSurface(sword, edgePosition)).toBeLessThan(0.012);
  expect(distanceToPropSurface(sword, spinePosition)).toBeLessThan(0.012);

  const movement = impact.sub(previous);
  expect(movement.length() / approachTime).toBeGreaterThan(1);
  const cuttingDirection = edgePosition.sub(spinePosition).normalize();
  // The blade mesh is thin along local Z in the exported model.
  const flatNormal = new Vector3(0, 0, 1).transformDirection(sword.matrixWorld);
  movement.normalize();
  expect(cuttingDirection.dot(movement)).toBeGreaterThan(0.45);
  expect(Math.abs(flatNormal.dot(movement))).toBeLessThan(0.55);
});

it('keeps the captain’s sword sheathed at the waist and his right hand on the pommel before the draw', async () => {
  const { scene, animations } = await loadAnimatedRig('al-ras-leader-mixamo');
  const scabbard = scene.getObjectByName('AlRasScabbard');
  const mouth = scene.getObjectByName('ScabbardMouth');
  const sword = scene.getObjectByName('AlRasSheathedWeapon');
  const pommel = scene.getObjectByName('SheathedSwordPommel');
  const pommelTop = scene.getObjectByName('PommelTop');
  const target = scene.getObjectByName('PommelHandGrip');
  const hand = scene.getObjectByName('mixamorigRightHand');
  const hips = scene.getObjectByName('mixamorigHips');
  expect(scabbard?.parent).toBe(hips);
  expect(scabbard.isMesh || scabbard.children.some((node) => node.isMesh && node !== sword)).toBe(true);
  expect(sword?.parent).toBe(scabbard);
  expect(mouth).toBeDefined();
  expect(pommel).toBeDefined();
  expect(target).toBeDefined();
  expect(pommelTop?.parent).toBe(sword);
  expect(scene.getObjectByName('RightPalmContact')?.parent).toBe(hand);
  expect(distanceToPropSurface(sword, pommelTop.getWorldPosition(new Vector3()))).toBeLessThan(0.012);

  const mixer = new AnimationMixer(scene);
  const position = (node) => node.getWorldPosition(new Vector3());
  for (const name of ['ApproachSheathed', 'GuardSheathed', 'TalkSheathed']) {
    const clip = animations.find((animation) => animation.name === name);
    expect(clip?.validate(), name).toBe(true);
    const action = mixer.clipAction(clip).setLoop(LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    for (const [sample, time] of quarterFrameSamples(clip).entries()) {
      mixer.setTime(time);
      scene.updateMatrixWorld(true);
      const pelvis = position(hips);
      const opening = position(mouth);
      expect(Math.abs(opening.y - pelvis.y), name).toBeLessThan(0.22);
      expect(opening.distanceTo(pelvis), name).toBeLessThan(0.45);
      expect(opening.z - pelvis.z, `forward scabbard placement during ${name}`).toBeGreaterThan(0.08);
      expect(position(pommel).distanceTo(position(target)), name).toBeLessThan(0.18);
      expect(position(hand).distanceTo(position(target)), `${name} sample ${sample}`).toBeLessThan(0.04);
      expectPalmRestOnPommel(scene, pommelTop, `${name} sample ${sample}`);
    }
    mixer.stopAllAction();
  }
});

it('gives the sheathed captain an upright walk with a free arm swing', async () => {
  const { scene, animations } = await loadAnimatedRig('al-ras-leader-mixamo');
  const approach = animations.find((clip) => clip.name === 'ApproachSheathed');
  const mixer = new AnimationMixer(scene);
  mixer.clipAction(approach).setLoop(LoopOnce, 1).play();
  const world = (part) => scene.getObjectByName(`mixamorig${part}`).getWorldPosition(new Vector3());
  let forward = -Infinity;
  let back = Infinity;
  for (let sample = 0; sample < 30; sample++) {
    mixer.setTime(approach.duration * sample / 30);
    scene.updateMatrixWorld(true);
    const hips = world('Hips');
    const head = world('Head');
    const leftShoulder = world('LeftArm');
    const shoulderLine = leftShoulder.clone().sub(world('RightArm'));
    const freeHand = world('LeftHand');
    const shoulderYaw = Math.atan2(shoulderLine.z, shoulderLine.x);
    const lean = Math.atan2(head.z - hips.z, head.y - hips.y);
    expect(Math.abs(shoulderYaw), `shoulder yaw at sample ${sample}`).toBeLessThan(0.30);
    expect(Math.abs(lean), `forward lean at sample ${sample}`).toBeLessThan(0.30);
    expect(freeHand.x - hips.x, `free wrist lateral space at sample ${sample}`).toBeGreaterThan(0.16);
    const swing = freeHand.z - leftShoulder.z;
    forward = Math.max(forward, swing);
    back = Math.min(back, swing);
  }
  expect(back).toBeLessThan(0.05);
  expect(forward - back).toBeGreaterThan(0.12);
});

it('shows only the captain’s currently held or sheathed sword', () => {
  const root = new Group();
  const swordNames = {
    sheathed: 'AlRasSheathedWeapon',
    drawing: 'AlRasDrawWeapon',
    drawn: 'AlRasWeapon',
  };
  for (const name of [...Object.values(swordNames), 'AlRasScabbard']) {
    const node = new Object3D();
    node.name = name;
    root.add(node);
  }
  for (const [state, expected] of Object.entries(swordNames)) {
    setCaptainSwordVisibility(root, state);
    expect(Object.values(swordNames).filter((name) => root.getObjectByName(name).visible)).toEqual([expected]);
    expect(root.getObjectByName('AlRasScabbard').visible).toBe(true);
  }
});

it('draws the captain’s sword with the left hand and hands it off without a visible jump', async () => {
  const { scene, animations } = await loadAnimatedRig('al-ras-leader-mixamo');
  const combatSword = scene.getObjectByName('AlRasWeapon');
  const drawn = scene.getObjectByName('AlRasDrawWeapon');
  const seated = scene.getObjectByName('AlRasSheathedWeapon');
  const combatPommel = scene.getObjectByName('DrawSwordPommel');
  const drawnPommel = scene.getObjectByName('LeftDrawSwordPommel');
  const seatedPommel = scene.getObjectByName('SheathedSwordPommel');
  const mouth = scene.getObjectByName('ScabbardMouth');
  const tip = scene.getObjectByName('LeftDrawSwordTip');
  const pommelHandGrip = scene.getObjectByName('PommelHandGrip');
  const pommelTop = scene.getObjectByName('PommelTop');
  const scabbardHandGrip = scene.getObjectByName('ScabbardHandGrip');
  const rightHand = scene.getObjectByName('mixamorigRightHand');
  const leftHand = scene.getObjectByName('mixamorigLeftHand');
  const drawnGrip = scene.getObjectByName('LeftDrawGrip');
  const leftKnuckle = scene.getObjectByName('mixamorigLeftHandMiddle1');
  const supportGrip = scene.getObjectByName('LeftHandGrip');
  const draw = animations.find((clip) => clip.name === 'DrawGreatSword');
  expect(draw?.validate()).toBe(true);
  expect(draw.duration).toBeCloseTo(48 / 30, 5);
  expect(drawn?.parent).toBe(leftHand);
  expect(drawnGrip?.parent).toBe(drawn);
  expect(combatSword?.parent).toBe(rightHand);
  expect(drawnPommel?.parent).toBe(drawn);
  expect(seatedPommel?.parent).toBe(seated);
  expect(combatPommel?.parent).toBe(combatSword);
  expect(tip?.parent).toBe(drawn);

  const world = (node) => node.getWorldPosition(new Vector3());
  const checkHandoff = (from, fromPommel, to, toPommel) => {
    expect(world(fromPommel).distanceTo(world(toPommel))).toBeLessThan(0.025);
    expect(from.getWorldQuaternion(new Quaternion()).angleTo(to.getWorldQuaternion(new Quaternion())))
      .toBeLessThan(0.13);
    expect(from.getWorldScale(new Vector3()).distanceTo(to.getWorldScale(new Vector3()))).toBeLessThan(0.02);
  };
  const checkLeftHand = () => {
    expect(world(leftHand).distanceTo(world(drawnGrip))).toBeLessThan(0.04);
    const handle = new Line3(drawn.localToWorld(new Vector3(0, 0.32, 0)), drawn.localToWorld(new Vector3(0, 0.45, 0)));
    const knuckle = world(leftKnuckle);
    expect(handle.closestPointToPoint(knuckle, true, new Vector3()).distanceTo(knuckle)).toBeLessThan(0.08);
    expect(wristBend(scene, 'Left')).toBeLessThan(captainWristBendLimit);
  };

  const mixer = new AnimationMixer(scene);
  const action = mixer.clipAction(draw).setLoop(LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  mixer.setTime(0);
  scene.updateMatrixWorld(true);
  expect(world(rightHand).distanceTo(world(pommelHandGrip))).toBeLessThan(0.04);
  expectPalmRestOnPommel(scene, pommelTop, 'DrawGreatSword first pose');

  const swapPhase = 10 / 48;
  const clearPhase = 30 / 48;
  mixer.setTime(draw.duration * swapPhase);
  scene.updateMatrixWorld(true);
  checkHandoff(seated, seatedPommel, drawn, drawnPommel);
  checkLeftHand();

  // The blade runs along local Y in glTF; the curved pommel is offset from that axis.
  const extractionAxis = () => new Vector3(0, 1, 0).transformDirection(seated.matrixWorld);
  const tipAlongSheath = () => {
    return world(tip).sub(world(mouth)).dot(extractionAxis());
  };
  expect(tipAlongSheath()).toBeLessThan(-0.45);

  let extracted = 0;
  for (let sample = 1; sample <= 40; sample++) {
    const phase = swapPhase + (clearPhase - swapPhase) * sample / 40;
    mixer.setTime(draw.duration * phase);
    scene.updateMatrixWorld(true);
    const axis = extractionAxis();
    const displacement = world(drawnPommel).sub(world(seatedPommel));
    const depth = displacement.dot(axis);
    const sideways = displacement.addScaledVector(axis, -depth).length();
    expect(depth - extracted, `draw progress at sample ${sample}`).toBeGreaterThan(-0.005);
    expect(depth - extracted, `draw step at sample ${sample}`).toBeLessThan(0.055);
    expect(sideways, `draw alignment at sample ${sample}`).toBeLessThan(0.04);
    expect(drawn.getWorldQuaternion(new Quaternion()).angleTo(seated.getWorldQuaternion(new Quaternion())))
      .toBeLessThan(0.15);
    expect(world(rightHand).distanceTo(world(scabbardHandGrip)), `right brace at sample ${sample}`).toBeLessThan(0.045);
    expect(wristBend(scene, 'Right'), `right brace at sample ${sample}`).toBeLessThan(captainWristBendLimit);
    checkLeftHand();
    extracted = depth;
  }
  expect(tipAlongSheath()).toBeGreaterThan(0.003);

  for (const time of quarterFrameSamples(draw)) {
    if (time <= draw.duration * clearPhase) continue;
    mixer.setTime(time);
    scene.updateMatrixWorld(true);
    checkLeftHand();
  }
  expect(world(tip).y - world(mouth).y).toBeGreaterThan(0.25);
  checkHandoff(drawn, drawnPommel, combatSword, combatPommel);
  expect(world(leftHand).distanceTo(world(supportGrip))).toBeLessThan(0.04);
});

it('raises the captain’s cleared sword directly into guard with room for his head and hands', async () => {
  const { scene, animations } = await loadAnimatedRig('al-ras-leader-mixamo');
  const blade = scene.getObjectByName('AlRasDrawWeapon');
  const tip = scene.getObjectByName('LeftDrawSwordTip');
  const combatSword = scene.getObjectByName('AlRasWeapon');
  const head = scene.getObjectByName('mixamorigHead');
  const arms = ['Left', 'Right'].map((side) => ({
    elbow: scene.getObjectByName(`mixamorig${side}ForeArm`),
    wrist: scene.getObjectByName(`mixamorig${side}Hand`),
  }));
  const draw = animations.find((clip) => clip.name === 'DrawGreatSword');
  const mixer = new AnimationMixer(scene);
  const action = mixer.clipAction(draw).setLoop(LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();

  const bladeSpan = new Line3();
  const distanceFromBlade = (point) => bladeSpan.closestPointToPoint(point, true, new Vector3()).distanceTo(point);
  const bladeClear = draw.duration * 30 / 48;
  const samples = quarterFrameSamples(draw).filter((time) => time >= bladeClear - 1e-6).map((time, index) => {
    mixer.setTime(time);
    scene.updateMatrixWorld(true);
    const rotation = blade.getWorldQuaternion(new Quaternion());
    // The local −Y axis runs towards the tip. Start at the guard to exclude the hilt.
    bladeSpan.set(blade.localToWorld(new Vector3(0, 0.248, 0)), tip.getWorldPosition(new Vector3()));
    expect(distanceFromBlade(head.getWorldPosition(new Vector3())), `head clearance at sample ${index}`).toBeGreaterThan(0.15);
    for (const { elbow, wrist } of arms) {
      const hand = wrist.getWorldPosition(new Vector3());
      const forearm = elbow.getWorldPosition(new Vector3());
      expect(distanceFromBlade(hand), `${wrist.name} clearance at sample ${index}`).toBeGreaterThan(0.08);
      // The tip can miss both joints and still cross the sleeve between them.
      for (let segment = 0; segment < 8; segment++) {
        const point = new Vector3().lerpVectors(forearm, hand, segment / 8);
        expect(distanceFromBlade(point), `${elbow.name} clearance at sample ${index}`).toBeGreaterThan(0.07);
      }
    }
    return {
      time,
      rotation,
      shaft: new Vector3(0, -1, 0).applyQuaternion(rotation),
      edge: new Vector3(1, 0, 0).applyQuaternion(rotation),
    };
  });
  const first = samples[0];
  const final = samples.at(-1);
  const radians = (degrees) => degrees * Math.PI / 180;
  const rollBetween = (begin, end) => {
    // Carry the edge along the shortest shaft turn before measuring any roll about the new shaft.
    const shaftTurn = new Quaternion().setFromUnitVectors(begin.shaft, end.shaft);
    const carried = begin.edge.clone().applyQuaternion(shaftTurn);
    return Math.atan2(end.shaft.dot(carried.clone().cross(end.edge)), carried.dot(end.edge));
  };
  let angularTravel = 0;
  let shaftTravel = 0;
  let retreatFromGuard = 0;
  let shaftRetreat = 0;
  let roll = 0;
  let absoluteRoll = 0;
  for (let index = 1; index < samples.length; index++) {
    const prior = samples[index - 1];
    const current = samples[index];
    const turn = prior.rotation.angleTo(current.rotation);
    expect(turn / (current.time - prior.time), `angular speed at sample ${index}`).toBeLessThan(20);
    angularTravel += turn;
    shaftTravel += prior.shaft.angleTo(current.shaft);
    retreatFromGuard += Math.max(0, current.rotation.angleTo(final.rotation) - prior.rotation.angleTo(final.rotation));
    shaftRetreat += Math.max(0, current.shaft.angleTo(final.shaft) - prior.shaft.angleTo(final.shaft));
    const twist = rollBetween(prior, current);
    roll += twist;
    absoluteRoll += Math.abs(twist);
  }
  expect(angularTravel - first.rotation.angleTo(final.rotation)).toBeLessThan(radians(35));
  expect(shaftTravel - first.shaft.angleTo(final.shaft)).toBeLessThan(radians(25));
  expect(retreatFromGuard).toBeLessThan(radians(10));
  expect(shaftRetreat).toBeLessThan(radians(10));
  expect(absoluteRoll - Math.abs(roll)).toBeLessThan(radians(20));
  expect(absoluteRoll - Math.abs(rollBetween(first, final))).toBeLessThan(radians(30));

  mixer.stopAllAction();
  const guard = animations.find((clip) => clip.name === 'BattleIdle');
  mixer.clipAction(guard).play();
  mixer.setTime(0);
  scene.updateMatrixWorld(true);
  expect(final.rotation.angleTo(combatSword.getWorldQuaternion(new Quaternion()))).toBeLessThan(radians(7));
});

it('keeps the captain’s right wrist from folding back along the forearm', async () => {
  const { scene, animations } = await loadAnimatedRig('al-ras-leader-mixamo');
  const mixer = new AnimationMixer(scene);
  const clips = [
    'ApproachSheathed', 'DrawGreatSword', 'BattleIdle', 'Guard', 'Walk',
    'BattleAdvance', 'BattleRetreat', 'Attack', 'Brace', 'Hit', 'Dodge', 'Ride',
  ];
  for (const name of clips) {
    const clip = animations.find((animation) => animation.name === name);
    const action = mixer.clipAction(clip).setLoop(LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    for (const [sample, time] of quarterFrameSamples(clip).entries()) {
      mixer.setTime(time);
      scene.updateMatrixWorld(true);
      expect(wristBend(scene, 'Right'), `${name} sample ${sample}`).toBeLessThan(85 * Math.PI / 180);
    }
    mixer.stopAllAction();
  }
});

it('keeps the captain’s support wrist on the two-handed grip during his attack and guard', async () => {
  const { scene, animations } = await loadAnimatedRig('al-ras-leader-mixamo');
  const grip = scene.getObjectByName('LeftHandGrip');
  const hand = scene.getObjectByName('mixamorigLeftHand');
  const tip = scene.getObjectByName('SwordTip');
  const pommel = scene.getObjectByName('DrawSwordPommel');
  expect(grip?.parent.name).toBe('AlRasWeapon');
  expect(hand).toBeDefined();

  const mixer = new AnimationMixer(scene);
  const target = new Vector3();
  const wrist = new Vector3();
  for (const name of ['Guard', 'BattleIdle', 'Attack']) {
    const clip = animations.find((animation) => animation.name === name);
    const action = mixer.clipAction(clip).setLoop(LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    for (const [sample, time] of quarterFrameSamples(clip).entries()) {
      mixer.setTime(time);
      scene.updateMatrixWorld(true);
      expect(hand.getWorldPosition(wrist).distanceTo(grip.getWorldPosition(target)), `${name} sample ${sample}`)
        .toBeLessThan(0.035);
      if (name !== 'Attack') {
        const height = tip.getWorldPosition(wrist).y - pommel.getWorldPosition(target).y;
        expect(height, `${name} sample ${sample}`).toBeGreaterThan(0.25);
      }
    }
    mixer.stopAllAction();
  }
});

it.each([
  ['mahdi-mixamo', ['BattleIdle', 'Guard', 'BattleAdvance', 'Attack', 'BattleRetreat']],
  ['al-ras-leader-mixamo', ['Walk', 'ApproachSheathed', 'DrawGreatSword', 'BattleIdle', 'Guard', 'BattleAdvance', 'Attack', 'BattleRetreat']],
])('%s keeps the deformed body at ground level during combat and travel', async (name, clipNames) => {
  const { scene, animations } = await loadAnimatedRig(name);
  const bodies = [];
  scene.traverse((node) => {
    if (node.isSkinnedMesh) bodies.push(node);
  });
  expect(bodies.length).toBeGreaterThan(0);

  const mixer = new AnimationMixer(scene);
  const vertex = new Vector3();
  for (const clipName of clipNames) {
    const clip = animations.find((animation) => animation.name === clipName);
    const action = mixer.clipAction(clip).setLoop(LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    let closestFloor = Infinity;
    for (const phase of [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1]) {
      mixer.setTime(phase * clip.duration);
      scene.updateMatrixWorld(true);
      let lowest = Infinity;
      for (const body of bodies) {
        const vertexCount = body.geometry.getAttribute('position').count;
        for (let index = 0; index < vertexCount; index++) {
          body.getVertexPosition(index, vertex).applyMatrix4(body.matrixWorld);
          lowest = Math.min(lowest, vertex.y);
        }
      }
      expect(lowest, `${clipName} phase ${phase}`).toBeGreaterThan(-0.02);
      closestFloor = Math.min(closestFloor, lowest);
    }
    expect(closestFloor, clipName).toBeLessThan(0.03);
    mixer.stopAllAction();
  }
});

it('keeps the axe retainer’s Bala clips, Phase 3 mocap catalog and weapon attachment on the Mixamo skin', async () => {
  const { scene, animations } = await loadAnimatedRig('al-ras-axe-mixamo');
  const clips = new Map(animations.map((clip) => [clip.name, clip]));
  for (const name of [...combatClips, 'Ride', 'IdleVariant', 'RideIdle', 'SnatchPurse']) {
    const clip = clips.get(name);
    expect(clip, name).toBeDefined();
    expect(clip.validate(), name).toBe(true);
    expect(clip.duration, name).toBeGreaterThan(0);
  }

  let body;
  scene.traverse((node) => {
    if (node.isSkinnedMesh) body = node;
  });
  expect(body).toBeDefined();
  const { skeleton } = body;
  expect(skeleton.bones).toHaveLength(67);
  expect(skeleton.getBoneByName('mixamorigHips')).toBeDefined();
  expect(skeleton.getBoneByName('mixamorigHead')).toBeDefined();
  expect(skeleton.getBoneByName('ForeArmTwistL')).toBeDefined();
  expect(skeleton.getBoneByName('ForeArmTwistR')).toBeDefined();
  expectMixamoFingers(skeleton);
  expect(scene.getObjectByName('AlRasWeapon')?.parent).toBe(skeleton.getBoneByName('mixamorigRightHand'));
});

it('brings the Mixamo heavy 42-frame axe blade down to its battle impact marker at interval 19', async () => {
  const { scene, animations } = await loadAnimatedRig('al-ras-axe-mixamo');
  const weapon = scene.getObjectByName('AlRasWeapon');
  const marker = scene.getObjectByName('AttackContact');
  const attack = animations.find((clip) => clip.name === 'Attack');
  expect(weapon).toBeDefined();
  expect(marker).toBeDefined();
  expect(attack?.duration).toBeCloseTo(42 / 30, 5);

  const mixer = new AnimationMixer(scene);
  const action = mixer.clipAction(attack).setLoop(LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  const edge = new Vector3();
  const sampleEdge = (interval) => {
    mixer.setTime((interval / 42) * attack.duration);
    scene.updateMatrixWorld(true);
    // The modeled striking edge in the weapon’s glTF-local coordinates.
    return weapon.localToWorld(edge.set(-0.164, 0.574, 0));
  };

  const guard = sampleEdge(0).clone();
  const contact = marker.getWorldPosition(new Vector3());
  const windupHeight = Math.max(...[6, 9, 12, 15, 17].map((interval) => sampleEdge(interval).y));
  const before = sampleEdge(18).clone();
  const impact = sampleEdge(19).clone();
  const after = sampleEdge(20);
  expect(marker.getWorldPosition(new Vector3()).distanceTo(contact)).toBeLessThan(0.001);
  expect(contact.z).toBeGreaterThan(0.35);
  expect(impact.distanceTo(contact)).toBeLessThan(0.015);
  expect(windupHeight - impact.y).toBeGreaterThan(0.38);
  expect(before.y - after.y).toBeGreaterThan(Math.hypot(before.x - after.x, before.z - after.z));
  expect(sampleEdge(42).distanceTo(guard)).toBeLessThan(0.015);
});

it.each(['al-ras-leader-mixamo', 'al-ras-axe-mixamo'])('%s keeps its boots above the terrain in combat', async (name) => {
  const { scene, animations } = await loadAnimatedRig(name);
  const mixer = new AnimationMixer(scene);
  let body;
  scene.traverse((object) => {
    if (object.isSkinnedMesh) body = object;
  });
  if (!body) throw new Error(`${name} is missing the skinned body`);

  const vertex = new Vector3();
  const vertexCount = body.geometry.getAttribute('position').count;
  const groundedClips = ['Guard', 'BattleIdle', 'Attack', 'Dodge'];
  if (name === 'al-ras-axe-mixamo') groundedClips.push('Walk', 'BattleAdvance', 'BattleRetreat');
  for (const clipName of groundedClips) {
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

it.each([
  ['al-ras-axe-mixamo', ['mixamorigRightLeg', 'mixamorigLeftLeg', 'mixamorigLeftFoot']],
  ['al-ras-leader-mixamo', ['mixamorigRightLeg', 'mixamorigLeftLeg', 'mixamorigLeftFoot']],
])('%s settles its Defeat clip on one knee and one boot', async (name, joints) => {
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

  const [downKnee, raisedKnee, plantedBoot] = joints.map((jointName) => {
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

  const joint = part => scene.getObjectByName('mixamorig' + part).getWorldPosition(new Vector3());
  // Weight settles back above the rear heel, with a near-vertical front shin.
  const hips = joint('Hips');
  const heel = joint('RightFoot');
  expect(hips.y).toBeLessThan(raisedKnee.y);
  expect(Math.abs(hips.z - heel.z)).toBeLessThan(0.13);
  expect(Math.abs(raisedKnee.z - plantedBoot.z)).toBeLessThan(0.14);
  expect(joint('Head').y - hips.y).toBeGreaterThan(0.15);
  for (const phase of [0.58, 0.7, 0.82, 0.94, 1]) {
    action.reset().play();
    mixer.setTime(defeat.duration * phase);
    expect(joint('LeftFoot').distanceTo(plantedBoot)).toBeLessThan(0.01);
    if (phase >= 0.82) expect(joint('RightLeg').distanceTo(downKnee)).toBeLessThan(0.014);
  }
  const palm = joint('LeftHand');
  const blade = scene.getObjectByName('AlRasWeapon');
  const loop = animations.find(clip => clip.name === 'DefeatLoop');
  action.stop();
  mixer.clipAction(loop).play();
  for (let frame = 0; frame <= 36; frame++) {
    mixer.setTime(loop.duration * frame / 36);
    scene.updateMatrixWorld(true);
    expect(joint('LeftHand').distanceTo(palm)).toBeLessThan(0.012);
    expect(joint('LeftHand').y).toBeLessThan(0.08);
    expect(joint('LeftHandMiddle3').y).toBeLessThan(0.05);
    expect(joint('RightHand').distanceTo(joint('RightUpLeg'))).toBeLessThan(0.28);
    expect(joint('Head').y).toBeLessThan(0.8);
    const head = joint('Head');
    const vertices = blade.geometry.attributes.position;
    let clearance = Infinity;
    for (let i = 0; i < vertices.count; i++) {
      point.fromBufferAttribute(vertices, i).applyMatrix4(blade.matrixWorld);
      clearance = Math.min(clearance, point.distanceTo(head));
    }
    expect(clearance).toBeGreaterThan(0.15);
  }
});

it('drives the point of Mahdi\'s blade forward and retracts along the same axis', async () => {
  const { scene, animations } = await loadAnimatedRig('mahdi-mixamo');
  const blade = scene.getObjectByName('BattleSword');
  const attack = animations.find(c => c.name === 'Attack');
  const mixer = new AnimationMixer(scene);
  mixer.clipAction(attack).play();
  const vertices = blade.geometry.attributes.position;
  let tip = 0;
  for (let i = 1; i < vertices.count; i++) if (vertices.getY(i) < vertices.getY(tip)) tip = i;
  const point = frame => {
    mixer.setTime(attack.duration * frame / 29);
    return blade.localToWorld(new Vector3().fromBufferAttribute(vertices, tip));
  };
  const contact = point(14);
  expect(contact.distanceTo(scene.getObjectByName('AttackContact').getWorldPosition(new Vector3()))).toBeLessThan(0.006);
  const extension = contact.clone().sub(point(8));
  expect(extension.z).toBeGreaterThan(0.48);
  expect(Math.hypot(extension.x, extension.y)).toBeLessThan(0.16);
  expect(point(10).distanceTo(point(19))).toBeLessThan(0.02);
  expect(point(21).z).toBeLessThan(contact.z - 0.45);
});
