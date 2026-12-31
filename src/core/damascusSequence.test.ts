import { expect, it } from 'vitest';
import { damascusLines } from './damascus';
import { advanceClock, panels, sampleSequence, sequence } from './damascusSequence';

it('plays all fifteen storyboard panels and all eight lines exactly once', () => {
  const scene = sequence();
  expect(scene.shots.map(s => s.id)).toEqual(panels);
  expect(scene.shots.flatMap(s => s.cues.map(c => c.line))).toEqual(Object.keys(damascusLines('fr')));
  for (const shot of scene.shots) {
    expect(sampleSequence(scene, shot.at)?.shot).toBe(shot);
    for (const cue of shot.cues) {
      expect(sampleSequence(scene, shot.at + cue.at)?.cue).toBe(cue);
      expect(shot.length).toBeGreaterThan(cue.at + cue.length);
    }
  }
  expect(sampleSequence(scene, 0)?.opacity).toBe(0);
  expect(sampleSequence(scene, scene.crash - 0.01)).toMatchObject({ score: true, shot: { id: '07b' } });
  expect(sampleSequence(scene, scene.crash)).toMatchObject({ score: false, shot: { id: '08' } });
  expect(sampleSequence(scene, scene.duration)).toBeNull();
});

it('dissolves from the moon to the sunrise before fading to Bala', () => {
  const scene = sequence({ guards: 4.655375 });
  const dawn = scene.shots[scene.shots.length - 1];
  expect(dawn).toMatchObject({ id: '13', cues: [] });
  expect(dawn.dissolve).toBeGreaterThan(0);
  expect(sampleSequence(scene, dawn.at - 0.01)).toMatchObject({ shot: { id: '12b' }, opacity: 1 });
  expect(sampleSequence(scene, dawn.at + dawn.dissolve)).toMatchObject({ shot: dawn, opacity: 1, score: false });
  expect(sampleSequence(scene, scene.duration - 0.1)?.opacity).toBeLessThan(0.1);
});

it('advances to the next voice without dropping the two silent action sequences', () => {
  const scene = sequence();
  const next = scene.shots.flatMap(shot => shot.cues.map(cue => {
    const frame = sampleSequence(scene, shot.at + cue.at + 0.1)!;
    const jump = sampleSequence(scene, frame.advance)!;
    return jump.cue?.line ?? jump.shot.id;
  }));
  expect(next).toEqual(['warning', 'price', 'purse', 'flame', '07a', 'guards', 'knot', '12a']);
});

it('retimes the whole sequence and keeps the crash on the cut if only part of the dub loads', () => {
  const base = sequence();
  const longer = sequence({ warning: 8.148, price: undefined, knot: 5.011 });
  expect(longer.crash - base.crash).toBeCloseTo(3);
  expect(longer.duration - base.duration).toBeCloseTo(4);
  expect(longer.closeup.smileAt - base.closeup.smileAt).toBeCloseTo(3);
  expect(sampleSequence(longer, longer.crash)?.shot.id).toBe('08');
});

it('starts the full take after a slow animation frame and preserves a playing voice clock', () => {
  const scene = sequence();
  const shot = scene.shots[3];
  const start = shot.at + shot.cues[0].at;
  expect(advanceClock(sampleSequence(scene, start - 0.04)!, start - 0.04, 0.31)).toBe(start);
  expect(advanceClock(sampleSequence(scene, start)!, start, 0.31)).toBeCloseTo(start + 0.31);
  const price = shot.at + shot.cues[1].at;
  expect(advanceClock(sampleSequence(scene, price - 0.02)!, price - 0.02, 0.08)).toBe(price);
});
