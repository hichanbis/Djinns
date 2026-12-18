import { describe, expect, it } from 'vitest';
import { crossedFootfall, gaitAtSpeed, movementTarget, runSpeed, updateVelocity, walkSpeed } from './locomotion';

const noTouch = { x: 0, z: 0 };

describe('Cassim’s locomotion', () => {
  it('runs by default on keyboard, including diagonals and AZERTY controls', () => {
    expect(movementTarget(new Set(['ArrowUp']), noTouch)).toEqual({ x: 0, z: -runSpeed });
    const diagonal = movementTarget(new Set(['KeyZ', 'KeyQ']), noTouch);
    expect(diagonal.x).toBeLessThan(0);
    expect(diagonal.z).toBeLessThan(0);
    expect(Math.hypot(diagonal.x, diagonal.z)).toBeCloseTo(runSpeed);
  });

  it('walks with either Shift key or a small joystick deflection', () => {
    for (const shift of ['ShiftLeft', 'ShiftRight']) {
      expect(movementTarget(new Set(['KeyD', shift]), noTouch)).toEqual({ x: walkSpeed, z: 0 });
    }
    expect(movementTarget(new Set(), { x: 0, z: -0.5 })).toEqual({ x: 0, z: -walkSpeed });
    expect(movementTarget(new Set(), { x: 0, z: -1 })).toEqual({ x: 0, z: -runSpeed });
  });

  it('accelerates with the same timing across frame rates and settles at rest', () => {
    const velocity = { x: 0, z: 0 };
    const target = { x: runSpeed, z: 0 };
    const coarse = { ...velocity };
    updateVelocity(coarse, target, 0.1);
    for (let frame = 0; frame < 6; frame++) updateVelocity(velocity, target, 1 / 60);
    expect(velocity.x).toBeCloseTo(coarse.x);
    expect(velocity.x).toBeGreaterThan(runSpeed * 0.85);

    let brakingDistance = 0;
    for (let frame = 0; frame < 12; frame++) {
      updateVelocity(velocity, noTouch, 1 / 60);
      brakingDistance += velocity.x / 60;
    }
    expect(velocity).toEqual({ x: 0, z: 0 });
    expect(brakingDistance).toBeLessThan(0.13);
  });

  it('keeps the previous gait near the run threshold', () => {
    expect(gaitAtSpeed(1.6, 'Walk')).toBe('Walk');
    expect(gaitAtSpeed(1.6, 'Run')).toBe('Run');
    expect(gaitAtSpeed(runSpeed, 'Idle')).toBe('Run');
    expect(gaitAtSpeed(0, 'Run')).toBe('Idle');
  });

  it('triggers once on contact, including when the animation loops', () => {
    const contacts = [0, 0.5];
    expect(crossedFootfall(0.47, 0.5, contacts)).toBe(true);
    expect(crossedFootfall(0.5, 0.52, contacts)).toBe(false);
    expect(crossedFootfall(0.98, 0.03, contacts)).toBe(true);
    expect(crossedFootfall(0.5, 0.5, contacts)).toBe(false);
  });
});
