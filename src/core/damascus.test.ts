import { expect, it } from 'vitest';
import { damascusLines, damascusShot, localizedLine, sampleShot, shotTiming } from './damascus';

it('plays the warning and price in sequence before the final fade', () => {
  const shot = damascusShot;
  const { warningAt, priceAt, smileAt, duration } = shotTiming();
  expect(sampleShot(0, false)).toMatchObject({ opacity: 0, line: null, zoom: 1 });
  expect(sampleShot(warningAt, false)).toMatchObject({ opacity: 1, line: 'warning', smiling: false });
  expect(sampleShot(smileAt, false).blinking).toBe(true);
  expect(sampleShot(priceAt, false)).toMatchObject({ line: 'price', smiling: true, blinking: false });
  expect(sampleShot(priceAt + 3.649, false).opacity).toBe(1);
  const fade = sampleShot(duration - shot.fadeOut / 2, false);
  expect(fade.opacity).toBeCloseTo(0.5);
  expect(fade.line).toBe('price');
  expect(fade.finished).toBe(false);
  expect(sampleShot(duration + 0.1, false)).toMatchObject({ opacity: 0, finished: true, line: null });
});

it('holds the reference silhouette together and changes expression during the blink', () => {
  const timing = shotTiming();
  for (let frame = 0; frame < timing.duration * 60; frame++) {
    const time = frame / 60;
    const { shadow, blinking, smiling } = sampleShot(time, false);
    // Radians around the shoulder and neck joints of the traced panel 02 puppet.
    expect(Math.abs(shadow.tilt)).toBeLessThan(0.06);
    expect(Math.abs(shadow.head)).toBeLessThan(0.18);
    expect(Math.abs(shadow.arm)).toBeLessThan(0.25);
    if (time >= timing.priceAt) {
      expect(smiling).toBe(true);
      expect(blinking).toBe(false);
    }
    if (smiling !== sampleShot(time - 1 / 60, false).smiling) expect(blinking).toBe(true);
  }
});

it('retimes the expression and cut for a longer dub', () => {
  const timing = shotTiming(8, 6);
  expect(sampleShot(7, false, timing)).toMatchObject({ smiling: false, line: 'warning' });
  expect(sampleShot(10, false, timing)).toMatchObject({ smiling: true, line: 'price' });
  expect(timing.duration).toBeGreaterThan(timing.priceAt + 6);
});

it('keeps the shot still when motion is reduced, with the same dialogue timing', () => {
  const moving = sampleShot(4, false);
  expect(moving.zoom).toBeGreaterThan(1);
  expect(sampleShot(4, true)).toMatchObject({ zoom: 1, line: moving.line, shadow: sampleShot(0, true).shadow });
  expect(sampleShot(3, false).shadow.arm).not.toEqual(moving.shadow.arm);
  expect(sampleShot(7, true)).toMatchObject({ smiling: true, blinking: false });
});

it('selects subtitle and dub independently with regional and French fallbacks', () => {
  const cue = {
    subtitles: { fr: { speaker: 'Cassim', text: 'Reculez.' }, en: { speaker: 'Cassim', text: 'Step back.' } },
    voices: { fr: 'fr.wav', de: 'de.wav' },
  };
  expect(localizedLine(cue, 'en-GB', 'de-AT')).toMatchObject({ text: 'Step back.', voice: 'de.wav' });
  expect(localizedLine(cue, 'it')).toMatchObject({ text: 'Reculez.', voice: 'fr.wav' });
  const lines = damascusLines('fr-FR');
  expect(lines.warning).toMatchObject({ speaker: 'Cassim', voice: 's10-step-back.wav' });
  expect(lines.warning.text).not.toContain('prix');
  expect(lines.price).toMatchObject({ text: 'Mais rappelez-vous, le travail a un prix.', voice: 's10-price.wav' });
});
