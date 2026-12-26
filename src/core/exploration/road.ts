import { BALA_MILESTONE_SPOT, resolveHorizontalCollision } from './desertColliders';
import { updateVelocity, type MovementVector } from './locomotion';

const campTrigger = -6.5;

export function createRoad(intro = false) {
  const z = intro ? 24.6 : 22;
  return {
    cassim: { x: 0, z }, mahdi: { x: 1.15, z: z + 0.75 },
    velocity: { x: 0, z: 0 }, side: 1,
  };
}
export type Road = ReturnType<typeof createRoad>;

function place(point: MovementVector, x: number, z: number) {
  // Keep the entire playable strip inside the canyon, including the camera's near bank.
  const safe = resolveHorizontalCollision(Math.max(-4, Math.min(4, x)), Math.max(campTrigger, Math.min(26, z)), 0.72);
  point.x = safe.x;
  point.z = safe.z;
}

export function validCheckpoint(point: unknown): point is MovementVector {
  if (!point || typeof point !== 'object' || !('x' in point) || !('z' in point)) return false;
  return typeof point.x === 'number' && Math.abs(point.x) <= 4
    && typeof point.z === 'number' && point.z > -7.49 && point.z <= 26;
}

export function restoreRoad(road: Road, point: MovementVector) {
  if (!validCheckpoint(point)) return;
  // Saves made in the former last metre still load on the playable side.
  place(road.cassim, point.x, Math.max(campTrigger + 0.05, point.z));
  road.side = point.x > 2.45 ? -1 : 1;
  place(road.mahdi, road.cassim.x + road.side * 1.15, road.cassim.z + 0.75);
  road.velocity.x = road.velocity.z = 0;
}

export function atMilestone({ cassim }: Road) {
  const marker = BALA_MILESTONE_SPOT;
  return Math.hypot(cassim.x - marker.x, cassim.z - marker.z) <= marker.interactRadius;
}

export function stepRoad(road: Road, target: MovementVector, seconds: number) {
  const { cassim, mahdi, velocity } = road;
  // Limit displacement per step even on a slow frame or when changing direction.
  const count = Math.ceil(seconds * 60);
  for (let i = 0; i < count; i++) {
    const dt = seconds / count;
    updateVelocity(velocity, target, dt);
    place(cassim, cassim.x + velocity.x * dt, cassim.z + velocity.z * dt);
    if (cassim.x > 2.45) road.side = -1;
    if (cassim.x < -2.45) road.side = 1;
    const dx = cassim.x + road.side * 1.15 - mahdi.x;
    const dz = cassim.z + 0.75 - mahdi.z;
    const amount = Math.min(1 - Math.exp(-5 * dt), 5.3 * dt / Math.max(0.01, Math.hypot(dx, dz)));
    place(mahdi, mahdi.x + dx * amount, mahdi.z + dz * amount);
    const gap = Math.hypot(mahdi.x - cassim.x, mahdi.z - cassim.z);
    if (gap < 0.85) {
      const bearing = Math.atan2(mahdi.x - cassim.x, mahdi.z - cassim.z);
      place(mahdi, cassim.x + 0.85 * Math.sin(bearing), cassim.z + 0.85 * Math.cos(bearing));
    }
  }
  return cassim.z <= campTrigger;
}
