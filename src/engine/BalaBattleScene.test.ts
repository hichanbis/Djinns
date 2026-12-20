import { AnimationClip, AnimationMixer, Group, MathUtils, Object3D, PerspectiveCamera, Scene, Vector3 } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { createAmbushBattle } from '../core/battle/ambush';
import { BalaBattleScene } from './BalaBattleScene';
import type { Actor } from './DesertScene';

function fighter(clips: AnimationClip[] = []): Actor {
  const root = new Group();
  const terrainPivot = new Group();
  root.add(terrainPivot);
  return {
    root,
    terrainPivot,
    terrainNormal: new Vector3(0, 1, 0),
    mixer: new AnimationMixer(terrainPivot),
    clips: new Map([new AnimationClip('BattleIdle', 1), ...clips].map(clip => [clip.name, clip])),
    playing: new Set(),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  { commandId: 'attack', hasAbility: true, clipName: 'Attack', contactPhase: 11 / 29, contactHold: 0.033 },
  { commandId: 'ability', hasAbility: true, clipName: 'Ability', contactPhase: 19 / 31, contactHold: 0.052 },
  { commandId: 'ability', hasAbility: false, clipName: 'Attack', contactPhase: 11 / 29, contactHold: 0.052 },
] as const)('plays $clipName at its authored cadence for $commandId (ability available: $hasAbility)', ({
  commandId, hasAbility, clipName, contactPhase, contactHold,
}) => {
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
  const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
  const onImpact = vi.fn();
  const onComplete = vi.fn();
  const scene = new BalaBattleScene(new PerspectiveCamera(), new Scene(),
    (actor, x, z) => actor.root.position.set(x, 0, z), { onImpact, onComplete, onFootstep: vi.fn() });

  const attack = new AnimationClip('Attack', 29 / 30);
  const ability = new AnimationClip('Ability', 31 / 30);
  const advance = new AnimationClip('BattleAdvance', 0.6);
  const retreat = new AnimationClip('BattleRetreat', 2 / 3);
  const cassim = fighter([attack, advance, retreat, ...(hasAbility ? [ability] : [])]);
  const marker = new Object3D();
  marker.name = 'AttackContact';
  marker.position.set(0, 1, 0.82);
  cassim.terrainPivot.add(marker);
  if (hasAbility) cassim.abilityContact = { marker, phase: 19 / 31 };

  const captain = fighter();
  scene.enter(cassim, fighter(), [captain, fighter()]);
  const home = cassim.root.position.clone();
  const pathLength = home.distanceTo(captain.root.position) - 1;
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
      sequence: 1, actorId: 'cassim', commandId, targetId: 'al-ras-leader',
      kind: 'damage', amount: 10, defeated: false, blocked: false,
    },
  }, null);

  updateAt(0);
  updateAt(impact - 0.001);
  const strikeAction = cassim.mixer.existingAction(strike);
  expect(strikeAction?.time).toBeCloseTo(strike.duration * contactPhase - 0.001, 6);
  expect(onImpact).not.toHaveBeenCalled();

  updateAt(impact + 0.001);
  expect(strikeAction?.time).toBeCloseTo(strike.duration * contactPhase, 6);
  expect(onImpact).toHaveBeenCalledExactlyOnceWith(1);

  updateAt(recovery - 0.01);
  expect(strikeAction?.time).toBeCloseTo(strike.duration - 0.01, 6);
  expect(cassim.mixer.existingAction(retreat)).toBeNull();

  updateAt(recovery + 0.001);
  expect(strikeAction?.time).toBeCloseTo(strike.duration, 6);
  expect(cassim.mixer.existingAction(retreat)?.isScheduled()).toBe(true);
  expect(onComplete).not.toHaveBeenCalled();

  updateAt(completion + 0.001);
  expect(cassim.root.position).toEqual(home);
  expect(onImpact).toHaveBeenCalledExactlyOnceWith(1);
  expect(onComplete).toHaveBeenCalledExactlyOnceWith(1);
  scene.dispose();
});
