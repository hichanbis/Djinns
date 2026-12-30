export interface MouthPose { open: number; round: number }

const fps = 100;
const clamp = (x: number) => Math.min(1, Math.max(0, x));

// A bank of broad band-pass filters. Measure energy every 10 ms, independently
// of render cadence, using the decoded dialogue alone (no music or effects).
function energy(samples: Float32Array, rate: number, center: number, q: number) {
  const w = 2 * Math.PI * center / rate;
  const alpha = Math.sin(w) / (2 * q);
  const a = 2 * Math.cos(w) / (1 + alpha);
  const b = (alpha - 1) / (alpha + 1);
  const c = alpha / (1 + alpha);
  const bands = new Float32Array(Math.ceil(samples.length * fps / rate));
  let prev = 0, older = 0, index = 0;
  for (let frame = 0; frame < bands.length; frame++) {
    let power = 0;
    const end = Math.min(samples.length, Math.round((frame + 1) * rate / fps));
    for (; index < end; index++) {
      const y = c * (samples[index] - (samples[index - 2] ?? 0)) + a * prev + b * older;
      power += y * y;
      older = prev;
      prev = y;
    }
    bands[frame] = power;
  }
  return bands;
}

export function analyseVoice(samples: Float32Array, rate: number): MouthPose[] {
  const low = energy(samples, rate, 320, 1.3);
  const mid = energy(samples, rate, 780, 1.5);
  const high = energy(samples, rate, 2300, 1.4);
  const hiss = energy(samples, rate, 5500, 1.2);
  const power = low.map((v, i) => v + mid[i] + high[i] + hiss[i]);
  // Use a percentile so a single loud plosive cannot flatten the whole line.
  const reference = Math.max(1e-6, power.slice().sort()[Math.floor(power.length * 0.94)]);
  const poses: MouthPose[] = [];
  for (let i = 0; i < power.length; i++) {
    const total = power[i] + 1e-9;
    const level = clamp((Math.sqrt(total / reference) - 0.055) * 1.45);
    // Approximate open vowels from the first formant, rounded vowels from
    // low-frequency dominance. Sibilants keep the teeth close together.
    const aperture = clamp((mid[i] / total - 0.10) * 2.4);
    const rounded = clamp((low[i] / total - 0.34) * 2.5);
    const voiced = clamp(1.2 - 1.6 * hiss[i] / total);
    poses.push({
      open: Math.sqrt(level) * (0.15 + voiced * (0.32 + 0.53 * aperture)),
      round: Math.sqrt(level) * rounded,
    });
  }
  return poses;
}

export function sampleVoice(track: MouthPose[], seconds: number): MouthPose | undefined {
  // Lead the sound slightly to compensate for the facial spring.
  const position = (seconds + 0.035) * fps;
  const index = Math.floor(position);
  const from = track[index];
  if (!from) return undefined;
  const to = track[index + 1] ?? from;
  const t = position - index;
  return { open: from.open + (to.open - from.open) * t, round: from.round + (to.round - from.round) * t };
}
