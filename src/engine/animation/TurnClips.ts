import { AnimationClip, MathUtils, Object3D, Quaternion, Vector3 } from 'three';

/** Transfer the net pivot to the actor so the following idle keeps its heading.
 * Keep the mocap's weight shifts. The leader's two takes have reversed labels. */
export function inPlaceTurns(model: Object3D, clips: ReadonlyMap<string, AnimationClip>) {
  const turns = new Map<string, AnimationClip>();
  const hips = model.getObjectByName('mixamorigHips');
  const relative = model.getWorldQuaternion(new Quaternion()).invert();
  if (hips?.parent) relative.multiply(hips.parent.getWorldQuaternion(new Quaternion()));
  const up = new Vector3(0, 1, 0).applyQuaternion(relative.invert());
  for (const name of ['TurnLeft90', 'TurnRight90']) {
    const source = clips.get(name);
    if (!source) continue;
    const track = source.tracks.find(t => t.name === 'mixamorigHips.quaternion');
    if (!track) {
      turns.set(name, source);
      continue;
    }
    const first = new Quaternion().fromArray(track.values);
    const delta = new Quaternion().fromArray(track.values, track.values.length - 4).multiply(first.invert());
    const twist = new Vector3(delta.x, delta.y, delta.z).dot(up);
    const angle = 2 * Math.atan2(twist * Math.sign(delta.w), Math.abs(delta.w));
    const corrected = track.clone();
    const q = new Quaternion();
    const offset = new Quaternion();
    for (let i = 0; i < track.times.length; ++i) {
      const t = MathUtils.smoothstep(track.times[i], 0, source.duration);
      q.fromArray(track.values, i * 4).premultiply(offset.setFromAxisAngle(up, -angle * t));
      q.toArray(corrected.values, i * 4);
    }
    const direction = Math.abs(angle) < 0.1 ? name : angle > 0 ? 'TurnLeft90' : 'TurnRight90';
    turns.set(direction, new AnimationClip(direction, source.duration, source.tracks.map(t => t === track ? corrected : t)));
  }
  return turns;
}
