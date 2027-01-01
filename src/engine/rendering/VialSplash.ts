import * as THREE from 'three';
import { splashFragment, splashVertex } from './VialFire';

const pockets = 13;
const drops = 17;
const tongues = 7;
const capacity = pockets + drops + tongues;
const up = new THREE.Vector3(0, 1, 0);
const { smoothstep } = THREE.MathUtils;

// One instanced draw. The blast and the ejected liquid move in world
// space, while the last patches of fire travel with the enemy's recoil.
export class VialSplash {
  private readonly fuel = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
  private readonly piece = new THREE.Object3D();
  private readonly direction = new THREE.Vector3();
  readonly mesh: THREE.InstancedMesh;

  constructor(uniforms: Record<string, THREE.IUniform>) {
    const geometry = new THREE.SphereGeometry(1, 20, 14);
    geometry.setAttribute('fuel', this.fuel.setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.ShaderMaterial({
      vertexShader: splashVertex, fragmentShader: splashFragment, uniforms,
      transparent: true, depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.name = 'VialSplash';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }

  private emit(seed: number, progress: number, shape: number) {
    this.piece.updateMatrix();
    this.mesh.setMatrixAt(this.mesh.count, this.piece.matrix);
    this.fuel.setXYZ(this.mesh.count++, seed, progress, shape);
  }

  update(t: number, hit: THREE.Vector3, chest: THREE.Vector3, size: number, reduced: boolean) {
    const { piece, direction, mesh } = this;
    mesh.count = 0;
    for (let i = 0; i < pockets; i++) {
      const seed = i * .618034 % 1;
      const age = (t - seed * .04) / (.24 + .13 * (i * .41421 % 1));
      if (age < 0 || age >= 1) continue;
      const radius = size * (.164 + .045 * Math.sin(i * 35.4)) * (.43 + .57 * smoothstep(age, 0, .26));
      const angle = seed * Math.PI * 2;
      const spread = i === 0 ? 0 : size * (.16 + .098 * (i % 3) / 2) * (1 - Math.exp(-age * 8));
      piece.position.set(spread * Math.cos(angle), spread * Math.sin(angle) + .24 * size * age * age,
        spread * Math.sin(i * 11.6)).add(hit);
      piece.rotation.set(0, angle, .44 * Math.sin(angle + age * 3));
      piece.scale.set(radius, radius * (1 + age * .43), radius);
      this.emit(seed, age, 0);
    }
    for (let i = 0; !reduced && i < drops; i++) {
      const seed = i * .754877 % 1;
      const time = t - seed * .034;
      const age = time / (.2 + .19 * (i * .38197 % 1));
      if (age <= 0 || age >= 1) continue;
      const angle = i * 2.4;
      direction.set(Math.cos(angle), Math.sin(angle) + .24, Math.sin(i * 4.12) * .85).normalize();
      const speed = size * (4 + 3.65 * seed);
      const distance = speed * (1 - Math.exp(-4.6 * time)) / 4.6;
      piece.position.copy(hit).addScaledVector(direction, distance);
      piece.position.y -= 4.905 * time * time;
      if (piece.position.y < .05) continue;
      direction.multiplyScalar(speed * Math.exp(-time * 4.6));
      direction.y -= 9.81 * time;
      piece.quaternion.setFromUnitVectors(up, direction.normalize());
      const radius = size * (.029 + .035 * (i % 4) / 3) * (1 - age * .68);
      const length = Math.min(distance, size * (.03 + .33 * (1 - age) ** 2));
      piece.scale.set(radius, length, radius);
      this.emit(seed, age, 1);
    }
    for (let i = 0; i < tongues; i++) {
      const seed = i * .618034 % 1;
      const age = (t - .09 - .07 * seed) / (.35 + .026 * (i % 3));
      if (age <= 0 || age >= 1) continue;
      const scale = .8 * size * smoothstep(age, 0, .25) * (1 - .8 * smoothstep(age, .52, 1));
      const radius = .075 + .048 * seed;
      const height = (.135 + .13 * seed) * (1 + .21 * Math.sin(i + t * 38));
      piece.position.copy(chest);
      piece.position.x += (seed - .5) * .47 * size;
      piece.position.y += .14 * Math.sin(i * 1.8) + height * scale * .64;
      piece.position.z += Math.cos(i * 2.4) * .16 * size;
      piece.rotation.set(0, i, .33 * Math.sin(i * 13 + age * 6));
      piece.scale.set(radius, height, radius).multiplyScalar(scale);
      this.emit(seed, age, 2);
    }
    mesh.instanceMatrix.needsUpdate = true;
    this.fuel.needsUpdate = true;
  }
}
