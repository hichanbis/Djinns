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
