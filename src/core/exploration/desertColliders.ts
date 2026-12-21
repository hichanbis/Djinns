/**
 * Single source of truth for static obstacle colliders along the Road to Bala.
 *
 * Coordinates are in Three.js world space (X = East/West, Z = South/North,
 * where -Z runs toward Bala and +Z runs back toward Damascus).
 * Consumed by:
 *   - BalaCinematicProps.ts (exact placement of the 5 lay-by cover rocks)
 *   - scripts/project/Inspect-Visuals.mjs (30 Hz actor-vs-rock collision monitor)
 *   - Phase 5.2 BalaExplorationPhase.ts (player/companion movement & milestone interaction)
 */

export type ColliderKind = 'cliff' | 'boulder' | 'arch-pier' | 'milestone' | 'post' | 'trunk';

export interface RockCollider {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly rx: number;
  readonly rz: number;
  readonly yaw: number;
  readonly kind: ColliderKind;
  readonly scale?: readonly [number, number, number];
}

export const DEFAULT_ACTOR_RADIUS = 0.28;
export const REQUIRED_CLEARANCE_M = 0.35;

/** Interactive milestone on the upstream exploration canyon shoulder. */
export const BALA_MILESTONE_SPOT = {
  id: 'bala-milestone',
  x: -3.15,
  z: 6.5,
  interactRadius: 1.85,
} as const;

/**
 * The 5 lay-by cover & shade rocks placed by BalaCinematicProps.ts.
 * Shifted cleanly east of the Scene 1.1 ambush path (x = 1.66..2.26, z = -13.45..-11.76)
 * so every actor maintains > 0.60 m clearance while preserving the rocky alcove silhouette.
 */
export const LAYBY_COVER_ROCKS: readonly RockCollider[] = [
  { id: 'cover-main', x: 4.75, z: -12.65, rx: 1.65, rz: 1.65, yaw: 0.28, kind: 'boulder', scale: [3.3, 3.22, 3.3] },
  { id: 'cover-side-1', x: 5.45, z: -13.45, rx: 1.20, rz: 1.05, yaw: -0.57, kind: 'boulder', scale: [2.4, 2.51, 2.1] },
  { id: 'cover-side-2', x: 5.85, z: -11.65, rx: 0.90, rz: 1.10, yaw: 1.14, kind: 'boulder', scale: [1.8, 1.26, 2.2] },
  { id: 'shade-main', x: 6.70, z: -5.15, rx: 2.25, rz: 1.50, yaw: -0.34, kind: 'boulder', scale: [4.5, 4.65, 3.0] },
  { id: 'shade-side', x: 7.25, z: -6.95, rx: 1.48, rz: 1.54, yaw: 0.56, kind: 'boulder', scale: [2.96, 2.72, 3.08] },
] as const;

/** Static boulders, canyon gateway piers, narrative props, and trunks baked into bala-road.glb. */
export const ROAD_STATIC_COLLIDERS: readonly RockCollider[] = [
  // Zone 1 — Exploration Canyon (z = +30..0)
  { id: 'canyon-boulder-w1', x: -5.8, z: 25.0, rx: 1.50, rz: 1.80, yaw: 0.20, kind: 'boulder' },
  { id: 'canyon-boulder-e1', x: 6.2, z: 24.5, rx: 1.70, rz: 1.90, yaw: -0.30, kind: 'boulder' },
  { id: 'arch-pier-west', x: -6.4, z: 19.5, rx: 1.65, rz: 1.85, yaw: 0.12, kind: 'arch-pier' },
  { id: 'arch-pier-east', x: 6.8, z: 19.5, rx: 1.75, rz: 1.90, yaw: -0.15, kind: 'arch-pier' },
  { id: 'canyon-boulder-w2', x: -6.4, z: 12.2, rx: 1.50, rz: 1.70, yaw: 0.35, kind: 'boulder' },
  { id: 'canyon-boulder-e2', x: 6.4, z: 11.4, rx: 1.60, rz: 1.80, yaw: -0.25, kind: 'boulder' },
  { id: 'bala-milestone', x: BALA_MILESTONE_SPOT.x, z: BALA_MILESTONE_SPOT.z, rx: 0.42, rz: 0.42, yaw: 0.25, kind: 'milestone' },
  { id: 'canyon-boulder-w3', x: -6.9, z: 4.8, rx: 1.35, rz: 1.55, yaw: -0.18, kind: 'boulder' },
  { id: 'canyon-boulder-e3', x: 7.4, z: 2.2, rx: 1.65, rz: 1.85, yaw: 0.40, kind: 'boulder' },

  // Zone 2 — Lay-by props & outer canyon shoulders (kept clear of Scene 1.2 west camel escape x=-8.4..-4.3)
  { id: 'layby-acacia-trunk', x: -4.5, z: -8.65, rx: 0.26, rz: 0.26, yaw: 0.0, kind: 'trunk' },
  { id: 'caravan-post', x: 4.35, z: -8.1, rx: 0.24, rz: 0.24, yaw: 0.0, kind: 'post' },
  { id: 'west-shoulder-1', x: -10.5, z: -2.0, rx: 1.30, rz: 1.80, yaw: -0.17, kind: 'boulder' },
  { id: 'west-shoulder-2', x: -11.2, z: -8.0, rx: 1.80, rz: 2.10, yaw: -0.12, kind: 'boulder' },
  { id: 'west-shoulder-3', x: -10.4, z: -14.2, rx: 1.40, rz: 1.40, yaw: 0.30, kind: 'boulder' },
  { id: 'west-shoulder-4', x: -11.8, z: -21.8, rx: 2.30, rz: 2.20, yaw: 0.06, kind: 'boulder' },
  { id: 'east-shoulder-1', x: 10.2, z: -6.1, rx: 1.50, rz: 2.00, yaw: 0.30, kind: 'boulder' },
  { id: 'east-shoulder-2', x: 10.7, z: -16.8, rx: 1.30, rz: 2.00, yaw: 0.79, kind: 'boulder' },
  { id: 'east-shoulder-3', x: 9.5, z: -25.9, rx: 1.50, rz: 1.50, yaw: -0.23, kind: 'boulder' },
] as const;

export const desertRockColliders: readonly RockCollider[] = [
  ...LAYBY_COVER_ROCKS,
  ...ROAD_STATIC_COLLIDERS,
];

export const BALA_ROCK_COLLIDERS = desertRockColliders;

/**
 * Signed horizontal clearance (metres) from an actor disc at (px, pz) to an oriented ellipse collider.
 * Negative values indicate penetration; values >= 0.35 m satisfy the Djinns clearance rule.
 */
export function signedClearanceToCollider(
  px: number,
  pz: number,
  collider: RockCollider,
  actorRadius = DEFAULT_ACTOR_RADIUS,
): number {
  const dx = px - collider.x;
  const dz = pz - collider.z;
  const cos = Math.cos(-collider.yaw);
  const sin = Math.sin(-collider.yaw);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  const rx = Math.max(0.05, collider.rx);
  const rz = Math.max(0.05, collider.rz);
  const norm = Math.hypot(lx / rx, lz / rz);
  const approxRadius = Math.min(rx, rz);
  return (norm - 1) * approxRadius - actorRadius;
}

export function minColliderClearance(
  px: number,
  pz: number,
  actorRadius = DEFAULT_ACTOR_RADIUS,
  colliders: readonly RockCollider[] = desertRockColliders,
): { clearance: number; collider: RockCollider | null } {
  let best = Infinity;
  let closest: RockCollider | null = null;
  for (const collider of colliders) {
    const clearance = signedClearanceToCollider(px, pz, collider, actorRadius);
    if (clearance < best) {
      best = clearance;
      closest = collider;
    }
  }
  return { clearance: best, collider: closest };
}

/**
 * Projects a candidate horizontal position outside any penetrated rock/prop collider.
 * Deterministic and stateless for exploration movement in Phase 5.2.
 */
export function resolveHorizontalCollision(
  px: number,
  pz: number,
  actorRadius = DEFAULT_ACTOR_RADIUS,
  colliders: readonly RockCollider[] = desertRockColliders,
): { x: number; z: number; collided: boolean } {
  let x = px;
  let z = pz;
  let collided = false;

  for (let pass = 0; pass < 3; pass += 1) {
    let pushed = false;
    for (const collider of colliders) {
      const dx = x - collider.x;
      const dz = z - collider.z;
      const cos = Math.cos(-collider.yaw);
      const sin = Math.sin(-collider.yaw);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      const ex = collider.rx + actorRadius;
      const ez = collider.rz + actorRadius;
      const norm = Math.hypot(lx / ex, lz / ez);
      if (norm < 1) {
        collided = true;
        pushed = true;
        const safeNorm = norm > 1e-5 ? norm : 1e-5;
        const scale = 1.002 / safeNorm;
        const nlx = (norm > 1e-5 ? lx : ex) * scale;
        const nlz = (norm > 1e-5 ? lz : 0) * scale;
        const invCos = Math.cos(collider.yaw);
        const invSin = Math.sin(collider.yaw);
        x = collider.x + nlx * invCos - nlz * invSin;
        z = collider.z + nlx * invSin + nlz * invCos;
      }
    }
    if (!pushed) break;
  }

  return { x, z, collided };
}

export default desertRockColliders;
