import { expect, it } from 'vitest';
import { sequence } from '../core/damascusSequence';
import { camera, panelTwoShadowPose } from './DamascusScene';

const { shots } = sequence();

it('keeps the pulley wheel and the screen base visible through the rope break', () => {
  // Landmark bounds in the renderer’s 1600 × 900 coordinate system.
  for (const [id, top, bottom] of [['02', 16, 830], ['07a', 25, 808], ['07b', 25, 815]] as const) {
    const shot = shots.find(s => s.id === id)!;
    for (let time = 0; time <= shot.length; time += 1 / 60) {
      const { zoom, dx, dy } = camera({ shot, time }, false);
      expect(top * zoom + dy).toBeGreaterThanOrEqual(0);
      expect(bottom * zoom + dy).toBeLessThan(900);
      expect(dx).toBeLessThanOrEqual(0);
      expect(dy).toBeLessThanOrEqual(0);
      expect(dx + zoom * 1600).toBeGreaterThanOrEqual(1600);
      expect(dy + zoom * 900).toBeGreaterThanOrEqual(900);
    }
  }
});

it('opens on the merchant at right and reveals Cassim and the purse on the wall side', () => {
  const shot = shots.find(s => s.id === '05')!;
  const screenX = (time: number, x: number) => {
    const { zoom, dx } = camera({ shot, time }, false);
    return x * zoom + dx;
  };
  const cassim = 360, purse = 590, merchant = 1325;
  expect(screenX(0, merchant)).toBeGreaterThan(800);
  expect(screenX(0, merchant)).toBeLessThan(1500);
  expect(screenX(0, purse)).toBeLessThan(0);
  expect(screenX(1.31, cassim)).toBeGreaterThan(0);
  expect(screenX(1.31, purse)).toBeGreaterThan(screenX(1.31, cassim));
  expect(screenX(1.31, purse)).toBeLessThan(800);
  expect(screenX(1.31, merchant)).toBeGreaterThan(800);
});

it('keeps Mahdi’s hair inside the frame at the end of his close-up', () => {
  const shot = shots.find(s => s.id === '09')!;
  const { zoom, dy } = camera({ shot, time: shot.length }, false);
  expect(60 * 900 / 756 * zoom + dy).toBeGreaterThan(30);
});

it('holds during the merchant’s breath and closes in as he calls the guards', () => {
  const shot = shots.find(s => s.id === '10')!;
  const zoom = (offset: number) => camera({ shot, time: shot.cues[0].at + offset }, false).zoom;
  expect(zoom(3.7)).toBeCloseTo(zoom(3.2));
  expect(zoom(4.1)).toBeGreaterThan(zoom(3.7));
});

it('pulls back to the full sunrise with both riders in frame', () => {
  const shot = shots.find(s => s.id === '13')!;
  const start = camera({ shot, time: 0 }, false);
  expect(start.zoom).toBeGreaterThan(1);
  expect(130 * start.zoom + start.dy).toBeGreaterThan(0);
  const end = camera({ shot, time: shot.length }, false);
  expect(end.zoom).toBe(1);
  expect(camera({ shot, time: 0 }, true)).toEqual(end);
});

it('pans panel 02 across the courtyard from the shadow setup to the merchant', () => {
  const shot = shots.find(s => s.id === '02')!;
  const start = camera({ shot, time: 0 }, false);
  const end = camera({ shot, time: shot.length }, false);
  expect(start.dx).toBe(0);
  expect(end.dx).toBeLessThan(-60);
  expect(camera({ shot, time: shot.length / 2 }, true)).toEqual({ zoom: 1, dx: 0, dy: 0 });
});

it('animates the projected demon shadow on panel 02 and freezes it for reduced motion', () => {
  const shot = shots.find(s => s.id === '02')!;
  const samples = Array.from({ length: 40 }, (_, i) => panelTwoShadowPose((i / 39) * shot.length, false));
  const span = (key: 'arm' | 'head' | 'rise' | 'tilt') =>
    Math.max(...samples.map(s => s[key])) - Math.min(...samples.map(s => s[key]));
  expect(span('arm')).toBeGreaterThan(0.2);
  expect(span('head')).toBeGreaterThan(0.12);
  expect(span('rise')).toBeGreaterThan(18);
  expect(span('tilt')).toBeGreaterThan(0.05);
  expect(panelTwoShadowPose(2.4, true)).toEqual({ tilt: 0, rise: 0, head: 0, arm: 0, opacity: 0.9 });
});

it('matches framing on the cut and removes the impact shake for reduced motion', () => {
  const before = shots.find(s => s.id === '07a')!;
  const after = shots.find(s => s.id === '07b')!;
  expect(camera({ shot: before, time: before.length }, false)).toEqual(camera({ shot: after, time: 0 }, false));
  expect(camera({ shot: after, time: 0.1 }, true)).toEqual({ zoom: 1, dx: 0, dy: 0 });
});
