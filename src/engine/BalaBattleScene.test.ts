import { AnimationClip, Group, MathUtils, Object3D, PerspectiveCamera, Scene, Vector3 } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { createAmbushBattle } from '../core/battle/ambush';
import { BalaBattleScene } from './BalaBattleScene';
import { CharacterAnimator } from './animation/CharacterAnimator';
import type { Actor } from './DesertScene';

function fighter(clips: AnimationClip[] = []): Actor {
  const root = new Group();
  const terrainPivot = new Group();
  root.add(terrainPivot);
  const motions = new Map([new AnimationClip('BattleIdle', 1), ...clips].map(clip => [clip.name, clip]));
  return {
    root,
    terrainPivot,
    terrainNormal: new Vector3(0, 1, 0),
    clips: motions,
    animator: new CharacterAnimator(terrainPivot, motions, root),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('places both teams in facing rows and restores that formation on retry', () => {
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
  const scene = new BalaBattleScene(new PerspectiveCamera(), new Scene(),
    (actor, x, z) => actor.root.position.set(x, 0, z),
    { onImpact: vi.fn(), onComplete: vi.fn(), onFootstep: vi.fn() });
  const [cassim, mahdi, captain, retainer] = [fighter(), fighter(), fighter(), fighter()];
  [cassim, mahdi, captain, retainer].forEach((actor, index) => {
    actor.root.position.set(index + 0.2, 0, -9 - index * 0.6);
  });
  scene.enter(cassim, mahdi, [captain, retainer]);

  const marks = [cassim, mahdi, captain, retainer].map(actor => actor.root.position.clone());
  expect(marks[0].x).toBe(marks[1].x);
  expect(marks[2].x).toBe(marks[3].x);
  expect(marks[0].z).toBe(marks[2].z);
  expect(marks[1].z).toBe(marks[3].z);
  expect(marks[2].x - marks[0].x).toBeGreaterThan(3.5);
  expect(marks[1].z - marks[0].z).toBeGreaterThan(2);
  expect(cassim.root.rotation.y).toBeCloseTo(Math.PI / 2);
  expect(captain.root.rotation.y).toBeCloseTo(-Math.PI / 2);

  const freshBattle = createAmbushBattle();
  scene.sync({
    ...freshBattle,
    lastAction: { sequence: 1, actorId: 'cassim', commandId: 'defend', targetId: 'cassim',
      kind: 'guard', amount: 0, defeated: false, blocked: false },
  }, null);
  cassim.root.position.set(0, 0, -4.5);
  cassim.root.rotation.y = Math.PI;
  scene.sync(freshBattle, null);

  expect([cassim, mahdi, captain, retainer].map(actor => actor.root.position)).toEqual(marks);
  expect(cassim.root.rotation.y).toBeCloseTo(Math.PI / 2);
  scene.dispose();
});

it.each([16 / 9, 390 / 844])('anchors the sight to the selected chest at aspect %s', aspect => {
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
  const camera = new PerspectiveCamera(50, aspect);
  const onHudAnchors = vi.fn();
  const scene = new BalaBattleScene(camera, new Scene(),
    (actor, x, z) => actor.root.position.set(x, 0, z),
    { onImpact: vi.fn(), onComplete: vi.fn(), onFootstep: vi.fn(), onHudAnchors });
  const [cassim, mahdi, leader, guard] = [fighter(), fighter(), fighter(), fighter()];
  scene.enter(cassim, mahdi, [leader, guard]);
  const command = { ...createAmbushBattle(), phase: 'command' as const, activeId: 'cassim' };
  for (const [id, marked] of [['al-ras-leader', leader], ['al-ras-left', guard], ['cassim', cassim], ['mahdi', mahdi]] as const) {
    scene.sync(command, id);
    for (let frame = 0; frame < 24; frame++) scene.update(1 / 30, 720);
    const { chest, target } = onHudAnchors.mock.lastCall![0];
    const expected = marked.root.position.clone().add(new Vector3(0, 1.11, 0)).project(camera);
    expect(chest.x).toBeCloseTo(50 + 50 * expected.x);
    expect(chest.y).toBeCloseTo(50 - 50 * expected.y);
    expect(chest.y).toBeGreaterThan(target.y);
    expect(Math.abs(expected.x)).toBeLessThan(1);
    expect(Math.abs(expected.y)).toBeLessThan(1);
  }
  scene.dispose();
});

it('keeps every combatant visible when a companion crosses the command sight line', () => {
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
  const camera = new PerspectiveCamera(50, 16 / 9);
  const scene = new BalaBattleScene(camera, new Scene(),
    (actor, x, z) => actor.root.position.set(x, 0, z),
    { onImpact: vi.fn(), onComplete: vi.fn(), onFootstep: vi.fn() });
  const [cassim, mahdi, captain, guard] = [fighter(), fighter(), fighter(), fighter()];
  scene.enter(cassim, mahdi, [captain, guard]);
  scene.sync({ ...createAmbushBattle(), phase: 'command', activeId: 'cassim' }, 'al-ras-leader');
  for (let frame = 0; frame < 60; frame++) {
    mahdi.root.position.copy(camera.position).lerp(captain.root.position, 0.45).setY(0);
    scene.update(1 / 30, 720);
    expect(mahdi.root.visible).toBe(true);
  }
  scene.dispose();
});

it.each([
  { actorId: 'cassim', commandId: 'attack', hasAbility: true, swordMarker: false, clipName: 'Attack', contactPhase: 11 / 29, contactHold: 0.048 },
  { actorId: 'cassim', commandId: 'attack', hasAbility: true, swordMarker: true, clipName: 'Attack', contactPhase: 11 / 29, contactHold: 0.048 },
  { actorId: 'cassim', commandId: 'ability', hasAbility: true, swordMarker: true, clipName: 'Ability', contactPhase: 19 / 31, contactHold: 0.078 },
  { actorId: 'cassim', commandId: 'ability', hasAbility: false, swordMarker: false, clipName: 'Attack', contactPhase: 11 / 29, contactHold: 0.078 },
  { actorId: 'mahdi', commandId: 'attack', hasAbility: false, swordMarker: false, clipName: 'Attack', contactPhase: 14 / 29, contactHold: 0.048 },
  { actorId: 'al-ras-leader', commandId: 'attack', hasAbility: false, swordMarker: false, clipName: 'Attack', contactPhase: 13 / 29, contactHold: 0.048 },
  { actorId: 'al-ras-left', commandId: 'attack', hasAbility: false, swordMarker: false, clipName: 'Attack', contactPhase: 19 / 42, contactHold: 0.066 },
] as const)('plays $actorId $clipName at its authored cadence for $commandId (ability: $hasAbility, sword marker: $swordMarker)', ({
  actorId, commandId, hasAbility, swordMarker, clipName, contactPhase, contactHold,
}) => {
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
  const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
  const onImpact = vi.fn();
  const onWeapon = vi.fn();
  const onComplete = vi.fn();
  const scene = new BalaBattleScene(new PerspectiveCamera(), new Scene(),
    (actor, x, z) => actor.root.position.set(x, 0, z), { onImpact, onComplete, onWeapon, onFootstep: vi.fn() });

  const attack = new AnimationClip('Attack', 29 / 30);
  const ability = new AnimationClip('Ability', 31 / 30);
  const advance = new AnimationClip('DashIn', 0.6);
  const retreat = new AnimationClip('LeapBack', 2 / 3);
  const attacker = fighter([attack, advance, retreat, ...(hasAbility ? [ability] : [])]);
  const marker = new Object3D();
  marker.name = clipName === 'Ability' ? 'RokokoCalameContact' : 'AttackContact';
  marker.position.set(0, 1, clipName === 'Ability' ? 0.51 : 0.82);
  attacker.terrainPivot.add(marker);
  if (hasAbility) attacker.abilityContact = { marker, phase: 19 / 31 };
  if (swordMarker) {
    const swordContact = new Object3D();
    swordContact.name = 'PilotSwordAttackContact';
    swordContact.position.set(0, 1, 1.06);
    attacker.terrainPivot.add(swordContact);
    attacker.attackContact = swordContact;
  }

  const playerAttack = actorId === 'cassim' || actorId === 'mahdi';
  const cassim = actorId === 'cassim' ? attacker : fighter();
  const mahdi = actorId === 'mahdi' ? attacker : fighter();
  const captain = actorId === 'al-ras-leader' ? attacker : fighter();
  const target = playerAttack ? captain : mahdi;
  scene.enter(cassim, mahdi, [captain, actorId === 'al-ras-left' ? attacker : fighter()]);
  const home = attacker.root.position.clone();
  const freeze = vi.spyOn(target.animator, 'freeze');
  const reach = clipName === 'Ability' ? 0.885 : swordMarker ? 1.24 : 1;
  const pathLength = home.distanceTo(target.root.position) - reach;
  const arrival = MathUtils.clamp(pathLength * 0.18, 0.35, 0.72);
  const strike = clipName === 'Ability' ? ability : attack;
  const impact = arrival + strike.duration * contactPhase;
  const recovery = arrival + strike.duration + contactHold;
  const completion = recovery + MathUtils.clamp(pathLength * 0.16, 0.38, 0.68);
  const updateAt = (seconds: number) => {
    clock.mockReturnValue(seconds * 1000);
    scene.update(1 / 60, 720);
  };
  scene.sync({
    ...createAmbushBattle(),
    phase: 'resolving',
    activeId: null,
    lastAction: {
      sequence: 1, actorId, commandId, targetId: playerAttack ? 'al-ras-leader' : 'mahdi',
      kind: 'damage', amount: 10, defeated: false, blocked: false,
    },
  }, null);

  updateAt(0);
  updateAt(arrival * 0.4);
  const stride = actorId === 'al-ras-leader' ? 2.7 : 2;
  const approachCycle = pathLength * MathUtils.smoothstep(0.4, 0, 1) / stride;
  expect(attacker.animator.mixer.existingAction(advance)?.time).toBeCloseTo(((approachCycle + 0.10) % 1) * advance.duration, 6);

  const expectedWeight = actorId === 'mahdi' ? 'light' : actorId === 'cassim' ? 'medium' : 'heavy';
  updateAt(impact - 0.001);
  const strikeAction = attacker.animator.mixer.existingAction(strike);
  expect(strikeAction?.time).toBeCloseTo(strike.duration * contactPhase - 0.001, 6);
  expect(onImpact).not.toHaveBeenCalled();
  expect(onWeapon.mock.calls).toEqual([['swing', expectedWeight, actorId]]);

  updateAt(impact + 0.001);
  expect(strikeAction?.time).toBeCloseTo(strike.duration * contactPhase, 6);
  expect(onImpact).toHaveBeenCalledExactlyOnceWith(1);
  expect(freeze).toHaveBeenCalledWith(expect.closeTo(contactHold - 0.001 + (clipName === 'Ability' ? 0.1 : 0), 5));
  expect(attacker.root.position.distanceTo(target.root.position)).toBeCloseTo(reach, 5);

  updateAt(recovery - 0.01);
  expect(strikeAction?.time).toBeCloseTo(strike.duration - 0.01, 6);
  expect(attacker.animator.mixer.existingAction(retreat)).toBeNull();

  updateAt(recovery + 0.001);
  expect(strikeAction?.time).toBeCloseTo(strike.duration, 6);
  expect(attacker.animator.mixer.existingAction(retreat)?.isScheduled()).toBe(true);
  expect(onComplete).not.toHaveBeenCalled();

  updateAt((recovery + completion) / 2);
  expect(attacker.animator.action?.time).toBeCloseTo(retreat.duration / 2);

  updateAt(completion + 0.001);
  expect(attacker.root.position).toEqual(home);
  expect(onImpact).toHaveBeenCalledExactlyOnceWith(1);
  expect(onComplete).toHaveBeenCalledExactlyOnceWith(1);
  expect(onWeapon.mock.calls).toEqual([['swing', expectedWeight, actorId], ['hit', expectedWeight]]);
  scene.dispose();
});

it('plays the Item animation in place and triggers target recoil for Fiole de Feu', () => {
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
  const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
  const onImpact = vi.fn();
  const onComplete = vi.fn();
  const onWeapon = vi.fn();
  const scene = new BalaBattleScene(new PerspectiveCamera(), new Scene(),
    (actor, x, z) => actor.root.position.set(x, 0, z), { onImpact, onComplete, onWeapon, onFootstep: vi.fn() });

  const itemClip = new AnimationClip('Item', 0.69);
  const hitClip = new AnimationClip('Hit', 0.38);
  const cassim = fighter([itemClip]);
  const mahdi = fighter([itemClip]);
  const leader = fighter([hitClip]);
  const guard = fighter([hitClip]);
  scene.enter(cassim, mahdi, [leader, guard]);
  const home = mahdi.root.position.clone();

  scene.sync({
    ...createAmbushBattle(),
    phase: 'resolving',
    activeId: null,
    lastAction: {
      sequence: 1,
      actorId: 'mahdi',
      commandId: 'ability',
      abilityId: 'objet_amplifie',
      itemId: 'fire_vial',
      amplified: true,
      element: 'fire',
      targetId: 'al-ras-leader',
      kind: 'damage',
      amount: 24,
      defeated: false,
      blocked: false,
    },
  }, null);

  clock.mockReturnValue(200);
  scene.update(1 / 60, 720);
  expect(mahdi.root.position).toEqual(home);
  expect(onImpact).not.toHaveBeenCalled();

  clock.mockReturnValue(340);
  scene.update(1 / 60, 720);
  expect(mahdi.root.position).toEqual(home);
  expect(onImpact).toHaveBeenCalledExactlyOnceWith(1);
  expect(onWeapon).toHaveBeenCalledWith('hit', 'light');
  expect(leader.animator.action?.getClip().name).toBe('Hit');

  clock.mockReturnValue(700);
  scene.update(1 / 60, 720);
  expect(onComplete).toHaveBeenCalledExactlyOnceWith(1);
  scene.dispose();
});
