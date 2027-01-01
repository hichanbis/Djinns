import * as THREE from 'three';
import { effectVertex, wakeFragment } from './VialFire';

const segments = 24;
const lifetime = .125;

// Keep the arc swept by the palm, then sample the ballistic path at the
// same time intervals even if the renderer skips the release frame.
export class VialWake {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly history = Array.from({ length: 32 }, () => ({ time: 0, point: new THREE.Vector3() }));
  private count = 0;
  private readonly path = Array.from({ length: segments + 1 }, () => new THREE.Vector3());
  private readonly tangent = new THREE.Vector3();
  private readonly side = new THREE.Vector3();

  constructor(uniforms: Record<string, THREE.IUniform>) {
    const geometry = new THREE.PlaneGeometry(1, 1, segments, 1);
    (geometry.attributes.position as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    const material = new THREE.ShaderMaterial({
      uniforms, vertexShader: effectVertex, fragmentShader: wakeFragment,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'VialWake';
    this.mesh.frustumCulled = false;
  }

  reset() {
    this.count = 0;
  }

  record(time: number, position: THREE.Vector3) {
    if (this.count === this.history.length) {
      this.history.push(this.history.shift()!);
      this.count--;
    }
    const sample = this.history[this.count++];
    sample.time = time;
    sample.point.copy(position);
  }

  update(time: number, camera: THREE.Camera, width: number, release: number, impact: number,
    launch: THREE.Vector3, end: THREE.Vector3) {
    const { path, history, side, tangent } = this;
    const tail = Math.max(time - lifetime, history[0].time);
    const head = Math.min(time, impact);
    const positions = this.mesh.geometry.attributes.position;
    let j = this.count - 1;
    for (let i = 0; i <= segments; i++) {
      const t = THREE.MathUtils.lerp(head, tail, i / segments);
      if (t >= release) {
        sampleFlight(path[i], launch, end, (t - release) / (impact - release));
      } else {
        while (j > 0 && history[j - 1].time >= t) j--;
        const a = history[Math.max(0, j - 1)], b = history[j];
        path[i].lerpVectors(a.point, b.point, (t - a.time) / Math.max(.001, b.time - a.time));
      }
    }
    for (let i = 0; i <= segments; i++) {
      const p = path[i];
      tangent.subVectors(path[Math.max(0, i - 1)], path[Math.min(segments, i + 1)]);
      side.subVectors(camera.position, p).cross(tangent).normalize().multiplyScalar(width);
      positions.setXYZ(i, p.x + side.x, p.y + side.y, p.z + side.z);
      positions.setXYZ(i + segments + 1, p.x - side.x, p.y - side.y, p.z - side.z);
    }
    positions.needsUpdate = true;
  }
}

export function sampleFlight(out: THREE.Vector3, launch: THREE.Vector3, end: THREE.Vector3, t: number) {
  out.lerpVectors(launch, end, t);
  out.y += .22 * t * (1 - t);
}
