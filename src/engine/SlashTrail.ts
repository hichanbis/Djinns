import * as THREE from 'three';

const segments = 14;
const lifetime = 0.125;

/** A short, tapered ribbon swept by the actual animated blade or calame. */
export class SlashTrail {
  private readonly positions = new THREE.BufferAttribute(new Float32Array(segments * 6), 3);
  private readonly colors = new THREE.BufferAttribute(new Float32Array(segments * 6), 3);
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material = new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide, vertexColors: true, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  private readonly ribbon = new THREE.Mesh(this.geometry, this.material);
  private readonly samples = Array.from({ length: segments }, () => ({
    tip: new THREE.Vector3(), grip: new THREE.Vector3(), age: Infinity,
  }));
  private readonly bladeTips = new WeakMap<THREE.Mesh, THREE.Vector3>();
  private readonly edge = new THREE.Vector3();
  private weapon?: THREE.Mesh;

  constructor(scene: THREE.Scene) {
    const indices = [];
    for (let i = 0; i < (segments - 1) * 2; i += 2) indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
    this.geometry.setIndex(indices);
    this.geometry.setAttribute('position', this.positions);
    this.geometry.setAttribute('color', this.colors);
    this.ribbon.frustumCulled = false;
    this.ribbon.visible = false;
    scene.add(this.ribbon);
  }

  worldTip(weapon: THREE.Mesh, out: THREE.Vector3): THREE.Vector3 {
    return weapon.localToWorld(out.copy(this.localTip(weapon)));
  }

  private localTip(weapon: THREE.Mesh): THREE.Vector3 {
    const cached = this.bladeTips.get(weapon);
    if (cached) return cached;
    // The calame's writing point is +Y. Its counterweight is actually
    // further from the wrist, so the sword heuristic would trail the butt.
    const vertices = weapon.geometry.getAttribute('position');
    const tip = new THREE.Vector3();
    weapon.updateMatrix();
    const calame = weapon.name === 'BattleCalame';
    let longest = -Infinity;
    for (let i = 0; i < vertices.count; i++) {
      const length = calame ? vertices.getY(i) : this.edge.fromBufferAttribute(vertices, i).applyMatrix4(weapon.matrix).lengthSq();
      if (length > longest) {
        longest = length;
        tip.fromBufferAttribute(vertices, i);
      }
    }
    this.bladeTips.set(weapon, tip);
    return tip;
  }

  update(dt: number, weapon?: THREE.Object3D): void {
    for (const sample of this.samples) sample.age += dt;
    if (weapon instanceof THREE.Mesh && weapon.parent) {
      if (weapon !== this.weapon) {
        this.clear();
        this.weapon = weapon;
        this.material.color.setHex(weapon.name === 'BattleCalame' ? 0x54faff : 0xffc167);
      }
      const front = this.samples.pop()!;
      front.age = 0;
      weapon.parent.getWorldPosition(front.grip);
      this.worldTip(weapon, front.tip);
      this.samples.unshift(front);
    }
    let count = 0;
    for (const { tip, grip, age } of this.samples) {
      if (age >= lifetime) break;
      const strength = 1 - age / lifetime;
      const i = count++ * 2;
      this.edge.copy(tip).lerp(grip, strength * 0.46);
      this.positions.setXYZ(i, tip.x, tip.y, tip.z);
      this.positions.setXYZ(i + 1, this.edge.x, this.edge.y, this.edge.z);
      this.colors.setXYZ(i, 2 * strength, 2 * strength, 2 * strength);
      this.colors.setXYZ(i + 1, 0, 0, 0);
    }
    this.ribbon.visible = count >= 2;
    if (!this.ribbon.visible) return;
    this.geometry.setDrawRange(0, (count - 1) * 6);
    this.positions.needsUpdate = this.colors.needsUpdate = true;
  }

  clear(): void {
    this.ribbon.visible = false;
    this.weapon = undefined;
    for (const sample of this.samples) sample.age = Infinity;
  }

  dispose(): void {
    this.ribbon.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
