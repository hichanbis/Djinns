import * as THREE from 'three';

type ClipCollection = Iterable<THREE.AnimationClip> | Map<string, THREE.AnimationClip>;

interface SampledVectorChannel {
  target: THREE.Object3D;
  times: ArrayLike<number>;
  values: ArrayLike<number>;
  saved: THREE.Vector3;
  sampled: THREE.Vector3;
}

interface SampledQuatChannel {
  target: THREE.Object3D;
  times: ArrayLike<number>;
  values: ArrayLike<number>;
  saved: THREE.Quaternion;
  sampled: THREE.Quaternion;
  next: THREE.Quaternion;
}

function findClip(clips: ClipCollection | undefined, name: string): THREE.AnimationClip | undefined {
  if (!clips) return undefined;
  if (clips instanceof Map) return clips.get(name);
  for (const clip of clips) {
    if (clip.name === name) return clip;
  }
  return undefined;
}

function sampleInterval(times: ArrayLike<number>, time: number): [number, number, number] {
  const last = times.length - 1;
  if (last <= 0 || time <= times[0]) return [0, 0, 0];
  if (time >= times[last]) return [last, last, 0];

  let lo = 0;
  let hi = last;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= time) lo = mid;
    else hi = mid;
  }
  const span = times[hi] - times[lo];
  const alpha = span > 1e-6 ? (time - times[lo]) / span : 0;
  return [lo, hi, alpha];
}

/**
 * Drives the dromedary's kneeling pose from the Blender-baked `CrouchDown` animation clip
 * without distorting the legs via procedural 2-bone IK.
 */
export class CrouchingDromedary {
  private readonly duration: number;
  private readonly positionChannels: SampledVectorChannel[] = [];
  private readonly quaternionChannels: SampledQuatChannel[] = [];
  private crouched = false;

  constructor(root: THREE.Object3D, clips?: ClipCollection) {
    const crouchClip = findClip(clips, 'CrouchDown');
    this.duration = crouchClip?.duration ?? 0;
    if (!crouchClip) return;

    for (const track of crouchClip.tracks) {
      const dot = track.name.lastIndexOf('.');
      if (dot <= 0) continue;
      const nodeName = track.name.slice(0, dot);
      const property = track.name.slice(dot + 1);
      const target = root.getObjectByName(nodeName);
      if (!target) continue;

      if (property === 'position') {
        this.positionChannels.push({
          target,
          times: track.times,
          values: track.values,
          saved: new THREE.Vector3(),
          sampled: new THREE.Vector3(),
        });
      } else if (property === 'quaternion') {
        this.quaternionChannels.push({
          target,
          times: track.times,
          values: track.values,
          saved: new THREE.Quaternion(),
          sampled: new THREE.Quaternion(),
          next: new THREE.Quaternion(),
        });
      }
    }
  }

  public get hasBakedClip(): boolean {
    return this.duration > 0 && (this.positionChannels.length > 0 || this.quaternionChannels.length > 0);
  }

  public restore(): void {
    if (!this.crouched) return;
    for (const channel of this.positionChannels) {
      channel.target.position.copy(channel.saved);
    }
    for (const channel of this.quaternionChannels) {
      channel.target.quaternion.copy(channel.saved);
    }
    this.crouched = false;
  }

  public apply(crouch: number): void {
    if (!this.hasBakedClip || crouch <= 0.0001) return;
    const progress = THREE.MathUtils.clamp(crouch, 0, 1);
    const time = progress * this.duration;
    // Blend cleanly from the live Idle/Walk pose into the baked CrouchDown curve.
    const weight = THREE.MathUtils.smoothstep(progress, 0, 0.16);

    for (const channel of this.positionChannels) {
      channel.saved.copy(channel.target.position);
      const [i0, i1, alpha] = sampleInterval(channel.times, time);
      const o0 = i0 * 3;
      const o1 = i1 * 3;
      channel.sampled.set(
        THREE.MathUtils.lerp(channel.values[o0], channel.values[o1], alpha),
        THREE.MathUtils.lerp(channel.values[o0 + 1], channel.values[o1 + 1], alpha),
        THREE.MathUtils.lerp(channel.values[o0 + 2], channel.values[o1 + 2], alpha),
      );
      channel.target.position.lerp(channel.sampled, weight);
    }

    for (const channel of this.quaternionChannels) {
      channel.saved.copy(channel.target.quaternion);
      const [i0, i1, alpha] = sampleInterval(channel.times, time);
      const o0 = i0 * 4;
      const o1 = i1 * 4;
      channel.sampled.set(
        channel.values[o0],
        channel.values[o0 + 1],
        channel.values[o0 + 2],
        channel.values[o0 + 3],
      );
      if (i1 !== i0) {
        channel.next.set(
          channel.values[o1],
          channel.values[o1 + 1],
          channel.values[o1 + 2],
          channel.values[o1 + 3],
        );
        channel.sampled.slerp(channel.next, alpha);
      }
      channel.target.quaternion.slerp(channel.sampled, weight);
    }

    this.crouched = true;
  }
}
