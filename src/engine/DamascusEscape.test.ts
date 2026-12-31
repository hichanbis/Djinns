import { expect, it } from 'vitest';
import { sequence } from '../core/damascusSequence';
import { backdrops, recede, ride } from './DamascusEscape';

it('keeps the escape in storyboard order and the strides on opposite contacts at the cut', () => {
  const end = sequence().shots.slice(-3);
  expect(end.map(s => s.id)).toEqual(['12a', '12b', '13']);
  for (const shot of end) expect(backdrops).toHaveProperty(shot.id);
  for (const right of [true, false]) {
    const start = ride(0, right);
    const cut = ride(end[1].length, right);
    expect(cut.lift).toBeCloseTo(start.lift);
    expect(cut.pitch).toBeCloseTo(start.pitch);
    expect(cut.swing).toBeCloseTo(start.swing);
    expect(ride(0.24, !right).lift).toBeCloseTo(start.lift);
  }
  expect(ride(0, true).lift - ride(0, false).lift).toBeCloseTo(1);
});

it('carries the brothers along separate tracks towards the pass without crossing the horizon', () => {
  for (const right of [true, false]) {
    let last = 1.01;
    for (let frame = 0; frame <= 120; frame++) {
      const { scale, x, y } = recede(frame / 120, right);
      expect(scale).toBeLessThan(last);
      expect(y + scale * 711).toBeGreaterThan(389);
      if (right) expect(x + scale * 780).toBeGreaterThan(672);
      else expect(x + scale * 580).toBeLessThan(672);
      last = scale;
    }
    expect(last).toBeLessThan(0.55);
  }
});
