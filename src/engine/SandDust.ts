import * as THREE from 'three';

const capacity = 40;

export class SandDust {
  private readonly positions = new Float32Array(capacity * 3);
  private readonly sizes = new Float32Array(capacity);
  private readonly opacity = new Float32Array(capacity);
  private readonly particles = Array.from({ length: capacity }, () => ({ age: 1, life: 0.6, x: 0, z: 0, strength: 0 }));
  private readonly geometry = new THREE.BufferGeometry()
    .setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage))
    .setAttribute('radius', new THREE.BufferAttribute(this.sizes, 1).setUsage(THREE.DynamicDrawUsage))
    .setAttribute('opacity', new THREE.BufferAttribute(this.opacity, 1).setUsage(THREE.DynamicDrawUsage));
  private readonly material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { viewportHeight: { value: 720 } },
    vertexShader: `
      uniform float viewportHeight;
      attribute float radius;
      attribute float opacity;
      varying float density;
      varying float seed;
      void main() {
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        density = opacity;
        seed = position.x + position.z * 1.7;
        gl_Position = projectionMatrix * viewPosition;
        gl_PointSize = clamp(radius * viewportHeight * projectionMatrix[1][1] / max(0.1, -viewPosition.z), 1.0, 96.0);
      }
    `,
    fragmentShader: `
      varying float density;
      varying float seed;
      void main() {
        vec2 point = gl_PointCoord * 2.0 - 1.0;
        float scallop = 0.12 * sin(point.x * 17.0 + point.y * 11.0 + seed)
          + 0.09 * sin(point.y * 27.0 - point.x * 15.0 - seed);
        float edge = length(point * vec2(0.93, 1.22)) + scallop;
        float alpha = (1.0 - smoothstep(0.2, 0.96, edge)) * density;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(mix(vec3(0.61, 0.37, 0.18), vec3(0.83, 0.63, 0.35), 0.6 - point.y * 0.38), alpha);
        #include <colorspace_fragment>
      }
    `,
  });
  private readonly points = new THREE.Points(this.geometry, this.material);
  private cursor = 0;

  constructor(scene: THREE.Scene) {
    this.points.frustumCulled = false;
    this.points.visible = false;
    scene.add(this.points);
  }

  public emit(origin: THREE.Vector3, driftX: number, driftZ: number, strength: number): void {
    for (let index = 0; index < 3; index++) {
      const slot = this.cursor++ % capacity;
      const particle = this.particles[slot];
      particle.age = -index * 0.027;
      particle.life = 0.38 + strength * 0.32 + index * 0.075;
      particle.x = driftX + (index - 1) * 0.52;
      particle.z = driftZ + index * 0.24;
      particle.strength = strength * (1 - 0.15 * index);
      this.positions[slot * 3] = origin.x + (index - 1) * 0.12;
      this.positions[slot * 3 + 1] = origin.y + 0.075;
      this.positions[slot * 3 + 2] = origin.z - (index - 1) * 0.14;
    }
  }

  public update(dt: number, height: number): void {
    let active = false;
    this.particles.forEach((particle, slot) => {
      if (particle.age >= particle.life) return;
      particle.age += dt;
      const elapsed = Math.max(0, particle.age);
      const progress = elapsed / particle.life;
      const visible = Math.max(0, 1 - progress);
      this.positions[slot * 3] += dt * particle.x * visible;
      this.positions[slot * 3 + 1] += dt * (0.10 + particle.strength * 0.18) * visible;
      this.positions[slot * 3 + 2] += dt * particle.z * visible;
      this.sizes[slot] = 0.075 + progress * (0.18 + particle.strength * 0.30);
      this.opacity[slot] = 0.62 * particle.strength * visible**2 * Math.min(elapsed * 24, 1);
      active ||= visible > 0;
    });
    this.points.visible = active;
    if (active) {
      this.material.uniforms.viewportHeight.value = height;
      for (const name of ['position', 'radius', 'opacity']) this.geometry.getAttribute(name).needsUpdate = true;
    }
  }

  public clear(): void {
    this.particles.forEach((particle) => { particle.age = particle.life; });
    this.opacity.fill(0);
    this.points.visible = false;
  }

  public dispose(): void {
    this.points.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
