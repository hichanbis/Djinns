import { describe, expect, it } from 'vitest';
import {
  BALA_MILESTONE_SPOT,
  DEFAULT_ACTOR_RADIUS,
  LAYBY_COVER_ROCKS,
  REQUIRED_CLEARANCE_M,
  desertRockColliders,
  minColliderClearance,
  resolveHorizontalCollision,
} from './desertColliders';

describe('desertColliders — Route de Bala manifest & clearance guarantees', () => {
  it('declares unique, well-formed colliders including the 5 lay-by cover rocks', () => {
    // Arrange
    const ids = desertRockColliders.map((c) => c.id);

    // Act
    const uniqueIds = new Set(ids);

    // Assert
    expect(LAYBY_COVER_ROCKS).toHaveLength(5);
    expect(uniqueIds.size).toBe(desertRockColliders.length);
    for (const collider of desertRockColliders) {
      expect(collider.rx, collider.id).toBeGreaterThan(0.1);
      expect(collider.rz, collider.id).toBeGreaterThan(0.1);
    }
  });

  it('guarantees > 0.35 m clearance along the Scene 1.1 ambush corridor and brother marks', () => {
    // Arrange — Scene 1.1 actor tracks (BalaOpeningScene.ts)
    const scene11Points: ReadonlyArray<readonly [string, number, number]> = [
      ['cassim-idle', 0.04, -10.23],
      ['cassim-protect', 0.36, -10.53],
      ['mahdi-tree-start', -4.23, -9.57],
      ['mahdi-talk', -0.73, -9.63],
      ['captain-start', 2.03, -13.45],
      ['captain-corner', 1.66, -12.60],
      ['captain-draw', 2.26, -11.76],
      ['guard-start', -3.06, -7.12],
      ['guard-flank', -0.06, -7.91],
      ['guard-reframe', 0.66, -7.81],
    ];

    // Act & Assert
    for (const [label, x, z] of scene11Points) {
      const result = minColliderClearance(x, z, DEFAULT_ACTOR_RADIUS);
      expect(
        result.clearance,
        `${label} (${x}, ${z}) vs ${result.collider?.id}`,
      ).toBeGreaterThan(REQUIRED_CLEARANCE_M);
    }
  });

  it('keeps the Focus Time Battle arena completely obstacle-free', () => {
    // Arrange — BalaBattleScene.ts arena centered at (0, -4.5) with combatants at x=±1.94, z=-4.5±1.25
    const samples: Array<readonly [number, number]> = [];
    for (let x = -2.8; x <= 2.81; x += 0.7) {
      for (let z = -6.5; z <= -2.49; z += 0.8) {
        samples.push([x, z]);
      }
    }

    // Act & Assert
    for (const [x, z] of samples) {
      const result = minColliderClearance(x, z, DEFAULT_ACTOR_RADIUS);
      expect(
        result.clearance,
        `arena (${x.toFixed(1)}, ${z.toFixed(1)}) vs ${result.collider?.id}`,
      ).toBeGreaterThan(REQUIRED_CLEARANCE_M);
    }
  });

  it('keeps the upstream exploration road centerline and Scene 1.2 retreat/journey paths clear', () => {
    // Arrange
    const explorationCenterline = Array.from({ length: 16 }, (_, idx) => {
      const z = 24 - idx * 2;
      const y = -z;
      const x = 0.8 * Math.sin((y - 5) * 0.16);
      return [`explore-z${z}`, x, z] as const;
    });
    const scene12Waypoints: ReadonlyArray<readonly [string, number, number]> = [
      ['captain-retreat-1', 2.26, -11.76],
      ['captain-retreat-2', 1.35, -12.06],
      ['captain-retreat-3', 0.74, -13.6],
      ['captain-retreat-4', 0.20, -14.9],
      ['captain-retreat-5', 0.40, -15.56],
      ['guard-retreat-1', 0.66, -7.81],
      ['guard-retreat-2', 1.41, -12.25],
      ['guard-retreat-3', 2.53, -16.61],
      ['camel-escape-w1', -5.8, -14.6],
      ['camel-escape-w2', -7.3, -10.0],
      ['camel-escape-w3', -7.8, -4.7],
      ['camel-escape-w4', -8.4, 2.8],
      ['hero-crest-1', 0.52, -9.72],
      ['hero-crest-2', 0.86, -19.4],
      ['hero-crest-3', 0.62, -24.0],
    ];

    // Act & Assert
    for (const [label, x, z] of [...explorationCenterline, ...scene12Waypoints]) {
      const result = minColliderClearance(x, z, DEFAULT_ACTOR_RADIUS);
      expect(
        result.clearance,
        `${label} (${x.toFixed(2)}, ${z.toFixed(2)}) vs ${result.collider?.id}`,
      ).toBeGreaterThan(REQUIRED_CLEARANCE_M);
    }
  });

  it('resolves horizontal collisions by pushing the actor outside the milestone collider', () => {
    // Arrange
    const insideX = BALA_MILESTONE_SPOT.x + 0.1;
    const insideZ = BALA_MILESTONE_SPOT.z;

    // Act
    const resolved = resolveHorizontalCollision(insideX, insideZ, DEFAULT_ACTOR_RADIUS);
    const after = minColliderClearance(resolved.x, resolved.z, DEFAULT_ACTOR_RADIUS);

    // Assert
    expect(resolved.collided).toBe(true);
    expect(after.clearance).toBeGreaterThanOrEqual(-0.001);
  });
});
