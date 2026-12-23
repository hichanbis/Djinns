import { Bone, Group, Mesh, PlaneGeometry, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { FootPlacementIK } from './FootPlacementIK';

function fixture() {
  const root = new Group();
  const ground = new Mesh(new PlaneGeometry(4, 4).rotateX(-Math.PI / 2));
  ground.name = 'WalkableGround';
  const joint = (name: string, y: number, z: number) => {
    const bone = new Bone();
    bone.name = 'mixamorigLeft' + name;
    bone.position.set(0, y, z);
    return bone;
  };
  const hip = joint('UpLeg', 1, 0);
  const knee = joint('Leg', -0.45, 0.15);
  const foot = joint('Foot', -0.45, -0.15);
  root.add(hip);
  hip.add(knee);
  knee.add(foot);
  foot.add(joint('ToeBase', -0.08, 0.11));
  const position = () => foot.getWorldPosition(new Vector3());
  return { root, ground, hip, knee, foot, position, ik: new FootPlacementIK(root, ground) };
}

describe('FootPlacementIK', () => {
  it('adapts a planted ankle to height and slope and restores the authored pose', () => {
    const { ground, hip, knee, foot, position, ik } = fixture();
    ground.rotation.z = 0.15;
    ground.position.y = 0.06;
    ik.update(1, true);
    expect(position().y).toBeCloseTo(0.06 + 0.1 / Math.cos(0.15), 5);
    expect(new Vector3(0, 1, 0).applyQuaternion(foot.getWorldQuaternion(foot.quaternion.clone())).x)
      .toBeCloseTo(-Math.sin(0.15), 5);
    ik.restore();
    expect(position().y).toBeCloseTo(0.1);
    for (const joint of [hip, knee, foot]) expect(joint.quaternion.w).toBe(1);
  });

  it('pins in world space until walking, reset or relocation', () => {
    const { ik, root, position } = fixture();
    ik.update(0.1, true);
    ik.restore();
    root.position.x = 0.05;
    ik.update(0.1, true);
    expect(position().x).toBeCloseTo(0, 5);
    ik.restore();
    ik.update(0.1, false);
    expect(position().x).toBeCloseTo(0.05);
    ik.restore();
    ik.update(0.1, true);
    ik.reset();
    root.position.x = 0.08;
    ik.update(0.1, true);
    expect(position().x).toBeCloseTo(0.08);
    ik.restore();
    root.position.x = 1;
    ik.update(0.1, true);
    expect(position().x).toBeCloseTo(1);
  });

  it('gathers the feet one at a time when blending to a wide idle stance', () => {
    const { root, hip, ground, position } = fixture();
    const right = hip.clone();
    right.traverse(bone => { bone.name = bone.name.replace('Left', 'Right'); });
    root.add(right);
    const ik = new FootPlacementIK(root, ground);
    const other = root.getObjectByName('mixamorigRightFoot')!;
    right.position.y += 0.06;
    ik.beginStop();
    right.position.y -= 0.06;
    hip.position.x = 0.13;
    right.position.x = -0.13;
    ik.update(0.1, true);
    expect(position().x).toBeCloseTo(0);
    expect(other.getWorldPosition(new Vector3()).y).toBeGreaterThan(0.15);
    ik.restore();
    ik.update(0.2, true);
    expect(position().y).toBeGreaterThan(0.15);
    expect(other.getWorldPosition(new Vector3()).x).toBeCloseTo(-0.13);
    ik.restore();
    ik.update(0.1, true);
    expect(position().x).toBeCloseTo(0.13);
    expect(position().y).toBeCloseTo(0.1);
  });

  it('leaves lifted feet and gaps alone', () => {
    const { root, hip, ik, position } = fixture();
    hip.position.y += 0.2;
    ik.update(1, false);
    expect(position().y).toBeCloseTo(0.3);
    hip.position.y -= 0.2;
    root.position.x = 3;
    ik.update(1, true);
    expect(position().toArray()).toEqual([3, expect.closeTo(0.1), 0]);
  });
});
