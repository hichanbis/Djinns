export interface MovementVector {
  x: number;
  z: number;
}

export type Gait = 'Idle' | 'Walk' | 'Run';

export const walkSpeed = 1.1;
export const runSpeed = 4.1;

export function movementTarget(keys: ReadonlySet<string>, touch: MovementVector): MovementVector {
  const right = keys.has('KeyD') || keys.has('ArrowRight');
  const left = keys.has('KeyA') || keys.has('KeyQ') || keys.has('ArrowLeft');
  const backward = keys.has('KeyS') || keys.has('ArrowDown');
  const forward = keys.has('KeyW') || keys.has('KeyZ') || keys.has('ArrowUp');
  const x = Number(right) - Number(left) + touch.x;
  const z = Number(backward) - Number(forward) + touch.z;
  const length = Math.hypot(x, z);
  if (length === 0) return { x: 0, z: 0 };

  const effort = Math.min(length, 1);
  const walking = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const speed = walking
    ? walkSpeed * effort
    : walkSpeed * Math.min(effort * 2, 1) + (runSpeed - walkSpeed) * Math.max(effort * 2 - 1, 0);
  return { x: (x / length) * speed, z: (z / length) * speed };
}

export function updateVelocity(velocity: MovementVector, target: MovementVector, dt: number): void {
  const braking = target.x === 0 && target.z === 0;
  const blend = 1 - Math.exp(-(braking ? 30 : 22) * dt);
  velocity.x += (target.x - velocity.x) * blend;
  velocity.z += (target.z - velocity.z) * blend;
  if (braking && Math.hypot(velocity.x, velocity.z) < 0.04) {
    velocity.x = 0;
    velocity.z = 0;
  }
}

export function gaitAtSpeed(speed: number, previous: Gait): Gait {
  if (speed < 0.08) return 'Idle';
  const runThreshold = previous === 'Run' ? 1.48 : 1.75;
  return speed >= runThreshold ? 'Run' : 'Walk';
}

export function crossedFootfall(from: number, to: number, contacts: readonly number[]): boolean {
  if (from === to) return false;
  return contacts.some((contact) => from < to
    ? from < contact && contact <= to
    : from < contact || contact <= to);
}
