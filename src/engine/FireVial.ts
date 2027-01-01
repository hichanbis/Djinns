import * as THREE from 'three';
import { auraFragment, detonationFragment, effectVertex, glassFragment, glassVertex } from './rendering/VialFire';
import { VialSplash } from './rendering/VialSplash';
import { VialFragments } from './rendering/VialFragments';
import { sampleFlight, VialWake } from './rendering/VialWake';

export const fastThrow = { plant: 26 / 30, release: 32 / 30, impact: 39 / 30, duration: 55 / 30 };

const up = new THREE.Vector3(0, 1, 0);

function bottle(glass: THREE.ShaderMaterial, cork: THREE.Mesh) {
  const group = new THREE.Group();
  group.name = 'FireVial';
  function lathe(profile: number[][], material: THREE.Material) {
    const geometry = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 16);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 2;
    group.add(mesh);
  }
  lathe([[0, -.061], [.041, -.061], [.052, -.05], [.059, .018], [.055, .035],
    [.024, .061], [.021, .068], [.021, .1], [0, .1]], glass);
  // Keep the vial's own point light off the fittings at centimetre range.
  const gold = new THREE.MeshMatcapMaterial({ color: 0xffb345 });
  lathe([[.046, -.06], [.052, -.055], [.052, -.05]], gold);
  lathe([[.02, .076], [.029, .079], [.029, .091], [.02, .095]], gold);
  group.add(cork);
  cork.position.y = .107;
  return group;
}

/** One reusable prop and emitter for the current battle beat. */
export class FireVial {
  private readonly root = new THREE.Group();
  readonly heat = { head: new THREE.Vector3(), tail: new THREE.Vector3(), radius: 0, strength: 0 };
  private readonly uniforms = {
    seconds: { value: 0 }, age: { value: 0 }, boost: { value: 0 }, liquidUp: { value: up.clone() },
  };
  private readonly inverse = new THREE.Quaternion();
  private readonly chest = new THREE.Vector3();
  private readonly origin = new THREE.Vector3();
  private anchor?: THREE.Object3D;
  private readonly splash = new VialSplash(this.uniforms);
  private readonly cork = new THREE.Mesh(new THREE.CylinderGeometry(.023, .019, .032, 12),
    new THREE.MeshMatcapMaterial({ color: 0x9a5525 }));
  private readonly vial = bottle(new THREE.ShaderMaterial({
    uniforms: this.uniforms, vertexShader: glassVertex, fragmentShader: glassFragment, transparent: true,
  }), this.cork);
  private readonly stopper = this.cork.clone();
  private readonly fire = this.effect(detonationFragment, THREE.AdditiveBlending);
  private readonly aura = this.effect(auraFragment, THREE.AdditiveBlending);
  private readonly trail = new VialWake(this.uniforms);
  private readonly fragments = new VialFragments();
  private readonly light = new THREE.PointLight(0xff7020, 0, 3);
  private readonly launch = new THREE.Vector3();
  private readonly end = new THREE.Vector3();
  private readonly spin = new THREE.Vector3();
  private readonly across = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly wrist = new THREE.Vector3();
  private readonly tip = new THREE.Vector3();
  private readonly grip = new THREE.Quaternion();
  private hand?: THREE.Object3D;
  private index?: THREE.Object3D;
  private pinky?: THREE.Object3D;

  constructor(scene: THREE.Scene) {
    this.root.visible = false;
    this.fire.name = 'VialFlame';
    this.fire.renderOrder = 3;
    this.light.name = 'VialLight';
    this.root.add(this.splash.mesh, this.vial, this.aura, this.fire, this.trail.mesh, this.fragments.mesh, this.stopper);
    // Keep a constant light count to avoid shader recompilation at release.
    scene.add(this.root, this.light);
  }

  private effect(fragmentShader: string, blending: THREE.Blending) {
    return new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: effectVertex, fragmentShader,
      transparent: true, depthWrite: false, blending,
    }));
  }

  prepare(actor: THREE.Object3D, target: THREE.Vector3, chest?: THREE.Object3D) {
    this.anchor = chest;
    this.trail.reset();
    this.hand = actor.getObjectByName('mixamorigLeftHand');
    this.index = actor.getObjectByName('mixamorigLeftHandIndex1');
    this.pinky = actor.getObjectByName('mixamorigLeftHandPinky1');
    this.end.copy(target).sub(actor.position).setY(0).normalize();
    this.spin.crossVectors(up, this.end);
    this.end.multiplyScalar(-.22).add(target);
    this.end.y += 1.1;
  }

  hold(elapsed: number) {
    const { hand, index, pinky } = this;
    if (!hand || !index || !pinky) return;
    hand.getWorldPosition(this.wrist);
    index.getWorldPosition(this.tip);
    pinky.getWorldPosition(this.across);
    this.forward.copy(this.across).lerp(this.tip, .5).sub(this.wrist).normalize();
    this.across.subVectors(this.tip, this.across).normalize();
    this.launch.copy(this.wrist).addScaledVector(this.forward, .085)
      .addScaledVector(this.forward.cross(this.across), .052);
    this.grip.setFromUnitVectors(up, this.across);
    if (elapsed >= fastThrow.plant) this.trail.record(elapsed, this.launch);
    this.root.visible = true;
  }

  update(elapsed: number, camera: THREE.Camera, amplified: boolean, reduced: boolean) {
    if (!this.root.visible) return;
    const { release, impact } = fastThrow;
    const flight = THREE.MathUtils.clamp((elapsed - release) / (impact - release), 0, 1);
    const t = elapsed - impact;
    const age = t / .5;
    const size = amplified ? 1.18 : 1;
    this.uniforms.seconds.value = elapsed;
    this.uniforms.age.value = age;
    this.uniforms.boost.value = Number(amplified);
    this.vial.visible = t < 0;
    this.vial.scale.setScalar(THREE.MathUtils.smoothstep(elapsed, .04, .19) * (1 + .19 * Math.sin(Math.PI * flight)));
    sampleFlight(this.vial.position, this.launch, this.end, flight);
    this.vial.quaternion.setFromAxisAngle(this.spin, flight * Math.PI * 2).multiply(this.grip);
    this.inverse.copy(this.vial.quaternion).invert();
    this.uniforms.liquidUp.value.copy(up).applyQuaternion(this.inverse)
      .lerp(up, reduced ? 1 : .24 + .47 * Math.sin(Math.PI * flight)).normalize();
    this.aura.visible = t < 0;
    this.aura.position.copy(this.vial.position);
    this.aura.quaternion.copy(camera.quaternion);
    this.aura.scale.setScalar(size * (.44 - .13 * flight) * this.vial.scale.x);

    this.trail.mesh.visible = !reduced && elapsed > fastThrow.plant && t < .055;
    if (this.trail.mesh.visible) {
      this.trail.update(elapsed, camera, size * .14, release, impact, this.launch, this.end);
    }
    this.fragments.mesh.visible = !reduced && flight > 0 && age < 1;
    if (this.fragments.mesh.visible) this.fragments.update(t, impact - release, this.launch, this.end, size);
    this.fire.visible = age >= 0 && age < 1;
    this.forward.subVectors(camera.position, this.end).normalize();
    this.splash.mesh.visible = this.fire.visible;
    if (this.fire.visible) {
      if (this.anchor) this.anchor.getWorldPosition(this.chest).addScaledVector(this.forward, .17);
      else this.chest.copy(this.end);
      this.origin.copy(this.end).addScaledVector(this.forward, .15);
      this.splash.update(t, this.origin, this.chest, size * (reduced ? .56 : 1), reduced);
    }
    this.fire.position.copy(this.end).addScaledVector(this.forward, .55);
    this.fire.quaternion.copy(camera.quaternion);
    this.fire.scale.setScalar(size * (reduced ? 1.28 : 2.46));
    this.stopper.visible = this.fire.visible && !reduced;
    if (this.stopper.visible) {
      this.stopper.position.copy(this.end).addScaledVector(this.spin, t).addScaledVector(this.forward, t * 1.7);
      this.stopper.position.y += t * (4.1 - 4.9 * t);
      this.stopper.rotation.set(t * 19, t * 8, t * 16);
      this.stopper.scale.setScalar(1 - THREE.MathUtils.smoothstep(age, .7, 1));
    }

    this.light.position.copy(this.vial.position);
    if (t >= 0) this.light.position.lerp(this.chest, THREE.MathUtils.smoothstep(age, .15, .55))
      .addScaledVector(this.forward, .52);
    this.light.intensity = reduced ? 0 : size * (t < 0 ? this.vial.scale.x * (.105 + .18 * flight)
      : (10 * Math.exp(-t * 14) + 1.24) * (1 - THREE.MathUtils.smoothstep(age, .46, .97)));

    const heat = this.heat;
    heat.strength = 0;
    if (!reduced && flight > 0 && age < 1) {
      heat.head.copy(this.vial.position);
      if (t < 0) {
        sampleFlight(heat.tail, this.launch, this.end, Math.max(0, flight - .42));
        heat.head.lerp(heat.tail, .13);
        heat.radius = .145 * size;
        heat.strength = 1.55 * THREE.MathUtils.smoothstep(flight, 0, .22);
      } else {
        heat.head.lerp(this.chest, age);
        heat.tail.copy(heat.head);
        heat.tail.y += .48;
        heat.radius = (.31 + .4 * THREE.MathUtils.smoothstep(age, 0, .21)) * size;
        heat.strength = 3.1 * (1 - THREE.MathUtils.smoothstep(age, .16, .95));
      }
    }
  }

  clear() {
    this.light.intensity = this.heat.strength = 0;
    this.anchor = undefined;
    this.root.visible = false;
    this.hand = this.index = this.pinky = undefined;
  }

  dispose() {
    this.light.removeFromParent();
    this.root.removeFromParent();
    this.splash.mesh.dispose();
    this.fragments.mesh.dispose();
    this.root.traverse(node => {
      if (node instanceof THREE.Mesh && node !== this.stopper) {
        node.geometry.dispose();
        node.material.dispose();
      }
    });
  }
}
