export const ambushFormation = [
  { x: 0.1, z: -3.2, startX: 2.9, startZ: -7.5, delay: 0, cycleDistance: 0.82 },
  { x: -0.7, z: -4.9, startX: 1.6, startZ: -8.7, delay: 0.24, cycleDistance: 1 },
] as const;

const walkDuration = 4.2;
const ramp = 0.18;
export const arrivalDuration = walkDuration + 0.55;

export function sampleAmbushWalk(mark: (typeof ambushFormation)[number], elapsed: number) {
  const time = Math.max(0, Math.min(1, (elapsed - mark.delay) / walkDuration));
  const edge = Math.min(time, 1 - time);
  // Ease in and out while keeping an even pace through the middle of the approach.
  const halfDistance = (edge < ramp ? edge * edge / (2 * ramp) : edge - ramp / 2) / (1 - ramp);
  const progress = time <= 0.5 ? halfDistance : 1 - halfDistance;
  const dx = mark.x - mark.startX;
  const dz = mark.z - mark.startZ;
  const distance = Math.hypot(dx, dz);
  const speed = distance / (walkDuration * (1 - ramp)) * Math.min(edge / ramp, 1);
  // Drive the authored cycles by distance and finish on their contact pose.
  const cycles = (progress - 1) * distance / mark.cycleDistance;
  return {
    x: mark.startX + dx * progress,
    z: mark.startZ + dz * progress,
    time,
    speed,
    heading: Math.atan2(dx, dz),
    walkPhase: cycles - Math.floor(cycles),
  };
}
