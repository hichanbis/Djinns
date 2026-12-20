import { describe, expect, it } from 'vitest';
import { ambushFormation, arrivalDuration, sampleAmbushWalk } from './BalaAmbushApproach';

describe.each(ambushFormation)('Al Ras approach with delay $delay', (mark) => {
  it('starts on the original mark and arrives at rest before dialogue', () => {
    expect(sampleAmbushWalk(mark, mark.delay - 0.1)).toMatchObject({
      x: mark.startX,
      z: mark.startZ,
      speed: 0,
    });
    const arrival = sampleAmbushWalk(mark, arrivalDuration - 0.25);
    expect(arrival.x).toBeCloseTo(mark.x);
    expect(arrival.z).toBeCloseTo(mark.z);
    expect(arrival).toMatchObject({ speed: 0, walkPhase: 0 });
  });

  it('advances the walk cycle by distance at a steady walking pace', () => {
    const previous = sampleAmbushWalk(mark, mark.delay + 1.4);
    const next = sampleAmbushWalk(mark, mark.delay + 1.5);
    const shift = Math.hypot(next.x - previous.x, next.z - previous.z);
    const cycleFraction = (next.walkPhase - previous.walkPhase + 1) % 1;

    expect(previous.speed).toBeLessThan(1.5);
    expect(shift / 0.1).toBeCloseTo(previous.speed);
    expect(cycleFraction * mark.cycleDistance).toBeCloseTo(shift);
  });
});
