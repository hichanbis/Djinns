import { PerspectiveCamera, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { BalaBattleCamera } from './BalaBattleCamera';

const cassim = new Vector3(-1.45, 0, 1.05);
const mahdi = new Vector3(-2.4, 0, -0.25);
const captain = new Vector3(1.25, 0, -0.6);
const henchman = new Vector3(2.55, 0, 0.32);

it.each([
  { aspect: 16 / 9, actor: cassim, target: captain },
  { aspect: 16 / 9, actor: mahdi, target: henchman },
  { aspect: 9 / 16, actor: cassim, target: henchman },
  { aspect: 9 / 16, actor: mahdi, target: captain },
])('frames the active fighter and target at aspect $aspect', ({ aspect, actor, target }) => {
  const camera = new PerspectiveCamera(50, aspect);
  const shot = new BalaBattleCamera(camera, true);
  shot.reset(new Vector3());
  shot.update(0, { actor, target }, null);
  camera.updateMatrixWorld();

  const forward = target.clone().sub(actor).setY(0).normalize();
  const behind = camera.position.clone().sub(actor).setY(0).normalize();
  expect(behind.dot(forward)).toBeLessThan(-0.75);

  const torso = actor.clone().add(new Vector3(0, 1.1, 0)).project(camera);
  const targetCenter = target.clone().add(new Vector3(0, 1.1, 0)).project(camera);
  expect(torso.x).toBeGreaterThan(-0.58);
  expect(torso.x).toBeLessThan(-0.18);
  expect(Math.abs(torso.y)).toBeLessThan(0.7);
  expect(Math.abs(targetCenter.x)).toBeLessThan(0.23);
  expect(Math.abs(targetCenter.y)).toBeLessThan(0.2);
});

it('reframes a different target from behind the same fighter', () => {
  const camera = new PerspectiveCamera(50, 16 / 9);
  const shot = new BalaBattleCamera(camera, false);
  shot.reset(new Vector3());
  for (let frame = 0; frame < 60; frame++) shot.update(1 / 60, { actor: cassim, target: captain }, null);
  const initialPosition = camera.position.clone();
  for (let frame = 0; frame < 60; frame++) shot.update(1 / 60, { actor: cassim, target: henchman }, null);
  camera.updateMatrixWorld();

  expect(camera.position.distanceTo(initialPosition)).toBeGreaterThan(0.1);
  expect(Math.abs(henchman.clone().add(new Vector3(0, 1.1, 0)).project(camera).x)).toBeLessThan(0.23);
});

it('uses the overview when actor and target share the same ground position', () => {
  const camera = new PerspectiveCamera(50, 16 / 9);
  const shot = new BalaBattleCamera(camera, true);
  shot.reset(new Vector3());
  const overview = camera.position.clone();
  shot.update(0, { actor: cassim, target: cassim.clone().add(new Vector3(0, 1, 0)) }, null);

  expect(camera.position).toEqual(overview);
});
