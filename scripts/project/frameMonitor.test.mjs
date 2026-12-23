import { expect, it } from 'vitest';
import { measureFrameIntervals } from './frameMonitor.mjs';

it('measures elapsed time and long frames per phase without averaging frame rates', () => {
  const intervals = { exploration: [110, ...Array(19).fill(10)], menu: [50] };
  const result = measureFrameIntervals(intervals);
  expect(result.exploration).toEqual({
    samples: 20, durationMs: 300, averageFps: 66.67, p95Ms: 10, maxMs: 110, over50Ms: 1,
  });
  expect(result.menu).toMatchObject({ averageFps: 20, over50Ms: 0 });
  expect(intervals.exploration[0]).toBe(110);
  expect(() => measureFrameIntervals({ battle: [0] })).toThrow();
});
