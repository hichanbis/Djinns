import { describe, expect, it } from 'vitest';
import { BALA_MILESTONE_SPOT, minColliderClearance, resolveHorizontalCollision } from './desertColliders';
import { atMilestone, createRoad, restoreRoad, stepRoad } from './road';

describe('Bala canyon', () => {
  it('tracks both actors from arrival through the lay-by at different frame rates', () => {
    for (const fps of [10, 30, 60]) {
      const road = createRoad(true);
      stepRoad(road, { x: 0, z: -1.1 }, 2.4);
      expect(road.cassim.z).toBeCloseTo(22, 1);
      let reached = false;
      for (let frame = 0; frame < 9 * fps && !reached; frame++) {
        reached = stepRoad(road, { x: 0, z: -4.1 }, 1 / fps);
        expect(road.mahdi.z - road.cassim.z).toBeLessThan(2);
        expect(minColliderClearance(road.mahdi.x, road.mahdi.z).clearance).toBeGreaterThan(0.35);
      }
      expect(reached).toBe(true);
      expect(road.cassim.z).toBeCloseTo(-6.5, 1);
    }
  });

  it('permits examining the stone from the path without crossing its collision volume', () => {
    const road = createRoad();
    expect(atMilestone(road)).toBe(false);
    stepRoad(road, { x: 0, z: -4.1 }, 3.8);
    stepRoad(road, { x: -4, z: 0 }, 0.6);
    expect(atMilestone(road)).toBe(true);
    for (const actor of [road.cassim, road.mahdi]) {
      expect(minColliderClearance(actor.x, actor.z).clearance).toBeGreaterThan(0.35);
    }
    const { x, z } = BALA_MILESTONE_SPOT;
    const result = resolveHorizontalCollision(x, z);
    expect(result.collided).toBe(true);
    expect(Math.hypot(result.x - x, result.z - z)).toBeLessThan(1);
  });
});

it('restores a legacy save just before the new trigger without starting the scene', () => {
  const road = createRoad();
  restoreRoad(road, { x: 0, z: -7.2 });
  expect(stepRoad(road, { x: 0, z: 0 }, 0.1)).toBe(false);
  expect(stepRoad(road, { x: 0, z: -2 }, 0.1)).toBe(true);
});

it('repositions the companion and stops motion on load', () => {
  const road = createRoad();
  stepRoad(road, { x: 0, z: -3 }, 1);
  restoreRoad(road, { x: 3, z: 12 });
  expect(road.velocity).toEqual({ x: 0, z: 0 });
  expect(road.cassim).toEqual({ x: 3, z: 12 });
  expect(road.mahdi.x).toBeLessThan(road.cassim.x);
  expect(road.mahdi.z).toBeCloseTo(12.75);
});
