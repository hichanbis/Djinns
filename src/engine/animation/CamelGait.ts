import { AnimationClip, Quaternion, Vector3 } from 'three';

// The source has ten distinct samples, including the last frame. Join that
// frame back to the first over a real interval instead of snapping at wrap.
export function smoothCamelRun(clip: AnimationClip): AnimationClip {
  const count = 10;
  const steps = count * 5;
  const tracks = clip.tracks.map(track => {
    if (track.times.length !== count || track.name.endsWith('.scale')) return track;
    const size = track.getValueSize();
    const times = new Float32Array(steps + 1);
    const values = new Float32Array(times.length * size);
    const sample = (i: number) => {
      const index = ((i + count) % count) * size;
      return size === 4 ? new Quaternion().fromArray(track.values, index)
        : new Vector3().fromArray(track.values, index);
    };
    for (let frame = 0; frame <= steps; frame++) {
      const phase = frame * count / steps;
      const i = Math.floor(phase);
      const t = phase - i;
      const points = [sample(i - 1), sample(i), sample(i + 1), sample(i + 2)];
      const center = points[1];
      if (center instanceof Quaternion) {
        for (const q of points) {
          if (q instanceof Quaternion && center.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
        }
      }
      const offsets = points.map(p => p.toArray());
      // Cyclic Catmull-Rom with hemisphere-corrected unit rotations.
      for (let k = 0; k < size; k++) {
        const [a, b, c, d] = offsets.map(p => p[k]);
        values[frame * size + k] = b + t * 0.5 * (c - a + t * (2*a - 5*b + 4*c - d + t * (3*(b-c) + d-a)));
      }
      if (center instanceof Quaternion) center.fromArray(values, frame * size).normalize().toArray(values, frame * size);
      times[frame] = clip.duration * frame / steps;
    }
    const result = track.clone();
    result.times = times;
    result.values = values;
    return result;
  });
  return new AnimationClip(clip.name, clip.duration, tracks);
}

// Distance covered by a full gait cycle. Contact pairs are grouped rather
// than triggering a hard impact on every padded foot.
export const camelStride = 5.65;
export const camelContacts = [0.48, 0.79];
