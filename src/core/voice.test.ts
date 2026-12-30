import { expect, it } from 'vitest';
import { analyseVoice, sampleVoice } from './voice';

it('distinguishes rounded, open and sibilant sounds and rests during gaps', () => {
  const rate = 24000;
  const samples = Float32Array.from({ length: rate }, (_, i) => {
    const frequency = [320, 780, 5500, 0][Math.floor(i * 4 / rate)];
    return 0.3 * Math.sin(2 * Math.PI * frequency * i / rate);
  });
  const track = analyseVoice(samples, rate);
  const rounded = sampleVoice(track, 0.1)!;
  const open = sampleVoice(track, 0.35)!;
  expect(rounded.round).toBeGreaterThan(0.8);
  expect(open.round).toBeLessThan(0.1);
  expect(open.open).toBeGreaterThan(rounded.open);
  expect(sampleVoice(track, 0.6)!.open).toBeLessThan(0.25);
  expect(sampleVoice(track, 0.85)).toEqual({ open: 0, round: 0 });
  expect(sampleVoice(track, 1)).toBeUndefined();
});
