import { PerspectiveCamera, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { BalaBattleCamera, type BattleCameraBeat } from './BalaBattleCamera';

const center = new Vector3(0, 0, -4.5);
const cassim = new Vector3(-1.94, 0, -5.75);
const mahdi = new Vector3(-1.94, 0, -3.25);
const captain = new Vector3(1.94, 0, -5.75);
const henchman = new Vector3(1.94, 0, -3.25);

it.each([16 / 9, 1, 390 / 844])('frames both opposing rows with separated silhouettes at aspect %s', (aspect) => {
  const camera = new PerspectiveCamera(50, aspect);
  const shot = new BalaBattleCamera(camera, true);
  shot.reset(center);
  for (const target of [captain, henchman]) {
    shot.update(0, null, target);
    camera.updateMatrixWorld();
    const [leftFar, leftNear, rightFar, rightNear] = [cassim, mahdi, captain, henchman].map(position => {
      const feet = position.clone().project(camera);
      const head = position.clone().add(new Vector3(0, 1.8, 0)).project(camera);
      expect(feet.y).toBeGreaterThan(-0.74);
      expect(head.y).toBeLessThan(0.7);
      expect(Math.abs(head.x)).toBeLessThan(0.82);
      return head.x;
    });
    expect(leftNear - leftFar).toBeGreaterThan(0.11);
    expect(rightFar - leftNear).toBeGreaterThan(0.11);
    expect(rightNear - rightFar).toBeGreaterThan(0.11);
  }
});

it.each([16 / 9, 1, 390 / 844])('frames the active shoulder and chosen enemy at aspect %s', aspect => {
  const camera = new PerspectiveCamera(50, aspect);
  const shot = new BalaBattleCamera(camera, true);
  shot.reset(center);
  for (const actor of [cassim, mahdi]) {
    for (const target of [captain, henchman]) {
      shot.update(0, null, target, actor);
      camera.updateMatrixWorld();
      expect(camera.position.clone().sub(actor).dot(target.clone().sub(actor))).toBeLessThan(0);
      const head = actor.clone().add(new Vector3(0, 1.65, 0)).project(camera);
      const cursor = target.clone().add(new Vector3(0, 1.95, 0)).project(camera);
      expect(head.x).toBeLessThan(-0.15);
      expect(head.x).toBeGreaterThan(-0.7);
      expect(cursor.x).toBeGreaterThan(0.1);
      expect(cursor.x).toBeLessThan(0.75);
      expect(Math.abs(cursor.y)).toBeLessThan(0.72);
    }
  }
});

it('pivots smoothly and rises over an intervening silhouette', () => {
  const camera = new PerspectiveCamera(50, 16 / 9);
  const shot = new BalaBattleCamera(camera, false);
  shot.reset(center);
  for (let i = 0; i < 80; i++) shot.update(1 / 60, null, captain, cassim);
  const before = camera.position.clone();
  shot.update(1 / 60, null, henchman, cassim);
  const first = camera.position.distanceTo(before);
  for (let i = 0; i < 80; i++) shot.update(1 / 60, null, henchman, cassim);
  expect(first).toBeGreaterThan(0);
  expect(first).toBeLessThan(camera.position.distanceTo(before) / 3);
  const baseline = camera.position.clone();
  const obstacle = baseline.clone().lerp(henchman, 0.55).setY(0);
  shot.reset(center, [cassim, henchman, obstacle]);
  for (let i = 0; i < 80; i++) shot.update(1 / 60, null, henchman, cassim);
  expect(camera.position.y).toBeGreaterThan(baseline.y + 0.5);
  obstacle.copy(henchman).lerp(baseline, -0.5);
  for (let i = 0; i < 80; i++) shot.update(1 / 60, null, henchman, cassim);
  expect(camera.position.distanceTo(baseline)).toBeLessThan(0.001);
});

it.each([16 / 9, 390 / 844])('shows the left hand from the side for both calame targets at aspect %s', aspect => {
  const camera = new PerspectiveCamera(50, aspect);
  const shot = new BalaBattleCamera(camera, false);
  for (const target of [captain, henchman]) {
    shot.reset(center, [cassim, mahdi, captain, henchman]);
    const axis = target.clone().sub(cassim).normalize();
    const actor = target.clone().addScaledVector(axis, -0.88);
    const beat: BattleCameraBeat = {
      actor, target, origin: cassim, progress: 0.53, impact: 0.53, kind: 'ability', player: true, calame: true,
    };
    shot.update(1 / 30, beat);
    camera.updateMatrixWorld();
    const right = axis.clone().cross(camera.up);
    expect(camera.position.clone().sub(actor).dot(right)).toBeLessThan(-1.7);
    for (const point of [actor, target]) {
      const chest = point.clone().setY(1.2).project(camera);
      expect(Math.abs(chest.x)).toBeLessThan(0.85);
      expect(Math.abs(chest.y)).toBeLessThan(0.5);
    }
    const reduced = new PerspectiveCamera(50, aspect);
    const still = new BalaBattleCamera(reduced, true);
    still.reset(center);
    const before = reduced.position.clone();
    still.update(1 / 30, beat);
    expect(reduced.position.distanceTo(before)).toBeLessThan(0.001);
  }
});

it.each([16 / 9, 390 / 844])('shows the left-handed wind-up and the full throw at aspect %s', aspect => {
  for (const actor of [cassim, mahdi]) {
    for (const target of [captain, henchman]) {
      const camera = new PerspectiveCamera(50, aspect);
      const shot = new BalaBattleCamera(camera, false);
      shot.reset(center, [cassim, mahdi, captain, henchman]);
      const beat: BattleCameraBeat = {
        actor, origin: actor, target, progress: .25, impact: 39 / 55, kind: 'throw', player: true,
      };
      shot.update(1 / 30, beat);
      const right = target.clone().sub(actor).normalize().cross(camera.up);
      expect(camera.position.clone().sub(actor).dot(right)).toBeLessThan(-1);
      shot.update(1 / 30, { ...beat, progress: 32 / 55 });
      camera.updateMatrixWorld();
      for (const point of [actor, target]) {
        const chest = point.clone().setY(1.2).project(camera);
        expect(Math.abs(chest.x)).toBeLessThan(.9);
        expect(Math.abs(chest.y)).toBeLessThan(.6);
      }
      const start = camera.position.distanceTo(target);
      for (let frame = 33; frame <= 54; frame++) {
        shot.update(1 / 30, { ...beat, progress: frame / 55 });
        camera.updateMatrixWorld();
        const hit = target.clone().setY(1.1).project(camera);
        expect(Math.abs(hit.x)).toBeLessThan(.9);
        expect(Math.abs(hit.y)).toBeLessThan(.6);
        if (frame === 43) expect(camera.position.distanceTo(target)).toBeLessThan(start);
      }
      expect(Math.abs(actor.clone().setY(1.2).project(camera).x)).toBeLessThan(.9);
    }
  }
});

it('returns from a strike to the same view of the two rows', () => {
  const camera = new PerspectiveCamera(50, 16 / 9);
  const shot = new BalaBattleCamera(camera, false);
  shot.reset(center);
  const overview = camera.position.clone();
  const beat: BattleCameraBeat = {
    origin: cassim,
    actor: new Vector3(0.35, 0, -5.75),
    target: captain,
    progress: 0.53,
    impact: 0.52,
    kind: 'attack',
    player: true,
  };
  for (let frame = 0; frame < 60; frame++) shot.update(1 / 60, beat);
  expect(camera.position.distanceTo(overview)).toBeGreaterThan(0.7);
  for (let frame = 0; frame < 60; frame++) shot.update(1 / 60, null);
  expect(camera.position.distanceTo(overview)).toBeLessThan(0.002);
});
