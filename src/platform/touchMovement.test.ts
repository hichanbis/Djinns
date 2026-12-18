import { describe, expect, it } from 'vitest';
import { readTouchMovement } from './touchMovement';

describe('readTouchMovement', () => {
  it('ignores small offsets near the center', () => {
    expect(readTouchMovement(0, 0, 40)).toEqual({ x: 0, z: 0, thumbX: 0, thumbY: 0 });
    expect(readTouchMovement(-2, 4, 40)).toMatchObject({ x: 0, z: 0 });
  });

  it('preserves partial input and maps up to the forward axis', () => {
    const movement = readTouchMovement(0, -20, 40);
    expect(movement.x).toBe(0);
    expect(movement.z).toBeCloseTo(-0.4186);
    expect(movement.thumbY).toBe(-20);
  });

  it('limits diagonal speed and thumb travel beyond the joystick radius', () => {
    const movement = readTouchMovement(60, -80, 40);
    expect(movement).toEqual({ x: 0.6, z: -0.8, thumbX: 24, thumbY: -32 });
  });
});
