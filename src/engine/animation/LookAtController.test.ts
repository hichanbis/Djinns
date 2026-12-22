import { Bone, Group, MathUtils, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { LookAtController } from './LookAtController';

function rig() {
  const root = new Group();
  const chest = new Bone();
  const neck = new Bone();
  const head = new Bone();
  chest.name = 'mixamorigSpine2';
  neck.name = 'mixamorigNeck';
  head.name = 'mixamorigHead';
  root.add(chest);
  chest.add(neck);
  neck.add(head);
  root.position.set(1, 0.3, -2);
  root.rotation.y = -1.2;
  chest.position.y = 1.4;
  neck.position.y = 0.2;
  head.position.y = 0.1;
  chest.rotation.x = 0.15;
  neck.rotation.z = -0.07;
  head.rotation.y = 0.3;
  const target = (local: Vector3) => head.localToWorld(local);
  return { chest, neck, head, target, gaze: new LookAtController(root) };
}

describe('LookAtController', () => {
  it('distributes a world-space gaze correction over the animated chest, neck and head', () => {
    const { chest, neck, head, target, gaze } = rig();
    const aim = target(new Vector3(1, 0.4, 2));
    const direction = aim.clone().sub(head.getWorldPosition(new Vector3())).normalize();
    const angle = head.getWorldDirection(new Vector3()).angleTo(direction);
    const joints = [chest, neck, head];
    const poses = joints.map(joint => joint.quaternion.clone());

    gaze.update(2, aim);

    for (const [i, weight] of [0.20, 0.25, 0.55].entries()) {
      expect(joints[i].quaternion.angleTo(poses[i])).toBeCloseTo(angle * weight, 6);
    }
    expect(head.getWorldDirection(new Vector3()).angleTo(direction)).toBeLessThan(1e-6);
    gaze.restore();
    joints.forEach((joint, i) => expect(joint.quaternion.equals(poses[i])).toBe(true));
  });

  it('eases in and out at the same speed across frame rates and restores the latest mixed pose', () => {
    const { head, target, gaze } = rig();
    const aim = target(new Vector3(1, 0, 1));
    const pose = head.quaternion.clone();
    gaze.update(0.1, aim);
    const singleStep = head.quaternion.clone();
    expect(singleStep.angleTo(pose)).toBeGreaterThan(0);
    expect(singleStep.angleTo(pose)).toBeLessThan(Math.PI / 4 * 0.55);
    gaze.reset();
    for (let i = 0; i < 6; i++) gaze.update(1 / 60, aim);
    expect(head.quaternion.angleTo(singleStep)).toBeLessThan(1e-6);
    gaze.restore();
    head.rotation.x = 0.4;
    const nextPose = head.quaternion.clone();
    gaze.update(0.1, undefined);
    expect(head.quaternion.angleTo(nextPose)).toBeGreaterThan(0);
    expect(head.quaternion.angleTo(nextPose)).toBeLessThan(singleStep.angleTo(pose));
    gaze.update(2, undefined);
    expect(head.quaternion.equals(nextPose)).toBe(true);
  });

  it('limits extreme targets and avoids drift over repeated identical frames', () => {
    const { head, target, gaze } = rig();
    const pose = head.getWorldQuaternion(new Quaternion());
    const behind = target(new Vector3(-1, 0, -2));
    for (let i = 0; i < 120; i++) gaze.update(1 / 60, behind);
    expect(head.getWorldQuaternion(new Quaternion()).angleTo(pose)).toBeCloseTo(MathUtils.degToRad(85), 5);
    gaze.reset();
    gaze.update(2, target(new Vector3(0, -5, 0)));
    expect(head.getWorldQuaternion(new Quaternion()).angleTo(pose)).toBeCloseTo(Math.PI / 4, 5);
    gaze.reset();
    gaze.update(1, head.getWorldPosition(new Vector3()));
    expect(head.getWorldQuaternion(new Quaternion()).angleTo(pose)).toBeLessThan(1e-6);
  });
});
