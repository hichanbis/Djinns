import { damascusShot, shotTiming, type damascusLines } from './damascus';

export type LineId = keyof ReturnType<typeof damascusLines>;
export const panels = ['01', '02', '03', '04', '05', '06', '07a', '07b', '08', '09', '10', '11', '12a', '12b', '13'] as const;
export type Panel = typeof panels[number];
export const hoofInterval = 0.24;
export const panelFile = (id: Panel) => id === '04' ? damascusShot.image : 'panel-' + id + '.jpg';

export interface Shot {
  id: Panel;
  at: number;
  length: number;
  dissolve: number;
  cues: { line: LineId; at: number; length: number }[];
}

export function sequence(dub: Partial<Record<LineId, number | undefined>> = {}) {
  const closeup = shotTiming(dub.warning, dub.price);
  const shots: Shot[] = [];
  let duration = 0;
  function add(id: Panel, length: number, dissolve = 0, cues: Shot['cues'] = []) {
    shots.push({ id, at: duration, length, dissolve, cues });
    duration += length;
  }
  function speak(id: Panel, line: LineId, fallback: number, lead: number, hold: number, dissolve = 0) {
    const length = dub[line] ?? fallback;
    add(id, lead + length + hold, dissolve, [{ line, at: lead, length }]);
  }

  add('01', 3.8);
  add('02', 4.65, 0.86);
  speak('03', 'plea', 5, 0.32, 0.45);
  add('04', closeup.duration - damascusShot.fadeOut, 0, [
    { line: 'warning', at: closeup.warningAt, length: closeup.priceAt - closeup.warningAt - damascusShot.pause },
    { line: 'price', at: closeup.priceAt, length: closeup.duration - closeup.priceAt - damascusShot.hold - damascusShot.fadeOut },
  ]);
  speak('05', 'purse', 3.58, 0.21, 0.32);
  speak('06', 'flame', 2.441, 0.5, 0.18);
  add('07a', 2.25);
  add('07b', 1.15);
  const crash = duration;
  add('08', 2.12);
  speak('09', 'banished', 9.555, 0.8, 0.72, 0.45);
  speak('10', 'guards', 4.655, 0.16, 0.32);
  speak('11', 'knot', 4.011, 0.34, 0.28);
  add('12a', 3.08, 0.46);
  add('12b', 5.28, 0.94);
  add('13', 4.8, 1.12);
  return { shots, duration, closeup, crash };
}

export type Sequence = ReturnType<typeof sequence>;

export function sampleSequence(scene: Sequence, elapsed: number) {
  const index = scene.shots.findIndex(shot => elapsed < shot.at + shot.length);
  if (index < 0) return null;
  const shot = scene.shots[index];
  const time = elapsed - shot.at;
  const cue = shot.cues.find((item, i) => elapsed >= shot.at + item.at &&
    (!shot.cues[i + 1] || elapsed < shot.at + shot.cues[i + 1].at));
  const next = shot.cues.find(item => shot.at + item.at > elapsed);
  const following = scene.shots[index + 1];
  // Advance through adjacent lines but retain the silent action and escape.
  const advance = next ? shot.at + next.at : following ? following.at + (following.cues[0]?.at ?? 0) : scene.duration;
  return {
    shot, time, cue, advance,
    opacity: Math.min(1, elapsed / 0.9, (scene.duration - elapsed) / 1.05),
    score: elapsed < scene.crash,
  };
}

export type Frame = NonNullable<ReturnType<typeof sampleSequence>>;

// A late render must never eat the first syllable. Start each take at its cue,
// then follow wall time while audio is running. Preserve silent cuts on slow devices.
export function advanceClock(previous: Frame, elapsed: number, delta: number) {
  const { shot, cue, time } = previous;
  const playing = cue && time < cue.at + cue.length;
  const next = shot.cues.find(item => shot.at + item.at > elapsed);
  const boundary = shot.at + (next?.at ?? shot.length);
  return Math.min(boundary, elapsed + (playing ? delta : Math.min(delta, 0.1)));
}
