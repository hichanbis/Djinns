import * as THREE from 'three';
import { ThreeVfxRenderer, type ThreeVfxEffectInstance } from 'nixie-fx/three';
import { glassFragment, glassVertex } from './rendering/VialFire';
import {
  getSharedFireVialVfxBundle,
  type LoadedFireVialBundle,
} from './vfx/nixieVfxBundle';

export const fastThrow = { plant: 26 / 30, release: 32 / 30, impact: 39 / 30, duration: 55 / 30 };

const up = new THREE.Vector3(0, 1, 0);
const burnDelay = 0.06;
const flightFadeTail = 0.36;

export function sampleFlight(out: THREE.Vector3, launch: THREE.Vector3, end: THREE.Vector3, t: number) {
  out.lerpVectors(launch, end, t);
  out.y += .22 * t * (1 - t);
}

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

/** One reusable prop and NixieFX emitter suite for the current battle beat. */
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
  private readonly cork = new THREE.Mesh(new THREE.CylinderGeometry(.023, .019, .032, 12),
    new THREE.MeshMatcapMaterial({ color: 0x9a5525 }));
  private readonly vial = bottle(new THREE.ShaderMaterial({
    uniforms: this.uniforms, vertexShader: glassVertex, fragmentShader: glassFragment, transparent: true,
  }), this.cork);
  private readonly stopper = this.cork.clone();
  private readonly light = new THREE.PointLight(0xff7020, 0, 3.4);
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

  private readonly scene: THREE.Scene;
  private activeCamera: THREE.Camera = new THREE.PerspectiveCamera();
  private vfx: ThreeVfxRenderer | null = null;
  private flightFx: ThreeVfxEffectInstance | null = null;
  private impactFx: ThreeVfxEffectInstance | null = null;
  private burnFx: ThreeVfxEffectInstance | null = null;
  private flightPositioned = false;
  private lastFlightElapsed = 0;
  private readonly prevFlightPos = new THREE.Vector3();
  private readonly stepFlightPos = new THREE.Vector3();
  private disposed = false;

  constructor(scene: THREE.Scene, preloadedBundle?: LoadedFireVialBundle | null) {
    this.scene = scene;
    this.root.visible = false;
    this.light.name = 'VialLight';
    this.root.add(this.vial, this.stopper);
    // Keep a constant light count to avoid shader recompilation at release.
    scene.add(this.root, this.light);

    if (preloadedBundle !== undefined) {
      if (preloadedBundle) this.mountVfx(preloadedBundle);
    } else {
      void getSharedFireVialVfxBundle().then((loaded) => {
        if (loaded && !this.disposed) this.mountVfx(loaded);
      });
    }
  }

  private mountVfx(loaded: LoadedFireVialBundle) {
    if (this.vfx || this.disposed) return;
    const { bundle, textures } = loaded;
    const flightDef = bundle.effectsById.get('fire-vial-flight');
    const impactDef = bundle.effectsById.get('fire-vial-impact');
    const burnDef = bundle.effectsById.get('fire-vial-burn');
    if (!flightDef || !impactDef || !burnDef) return;

    const renderer = new ThreeVfxRenderer({
      scene: this.scene,
      camera: this.activeCamera,
      textureProvider: textures ?? undefined,
    });
    renderer.root.name = 'FireVialVfx';

    const createPaused = (def: typeof flightDef, name: string, seed: number, renderOrder: number) => {
      const fx = renderer.createEffect(def, { seed, autoStart: false });
      fx.root.name = name;
      fx.setRenderOrder(renderOrder);
      fx.setVisible(false);
      fx.pause();
      return fx;
    };

    this.vfx = renderer;
    this.flightFx = createPaused(flightDef, 'VialFlightVfx', 42, 3);
    this.impactFx = createPaused(impactDef, 'VialImpactVfx', 108, 4);
    this.burnFx = createPaused(burnDef, 'VialBurnVfx', 216, 4);
  }

  prepare(actor: THREE.Object3D, target: THREE.Vector3, chest?: THREE.Object3D) {
    this.anchor = chest;
    this.flightPositioned = false;
    this.lastFlightElapsed = 0;
    this.resetEffects();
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
    this.root.visible = true;
    void elapsed;
  }

  update(elapsed: number, camera: THREE.Camera, amplified: boolean, reduced: boolean) {
    if (!this.root.visible) return;
    if (this.vfx && this.activeCamera !== camera) {
      this.activeCamera = camera;
      this.vfx.setCamera(camera);
    }

    const { plant, release, impact } = fastThrow;
    const flight = THREE.MathUtils.clamp((elapsed - release) / (impact - release), 0, 1);
    const t = elapsed - impact;
    const age = t / .5;
    const size = amplified ? 1.2 : 1;
    const impactScale = size * (reduced ? .66 : 1);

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

    this.forward.subVectors(camera.position, this.end).normalize();
    if (this.anchor) this.anchor.getWorldPosition(this.chest).addScaledVector(this.forward, .17);
    else this.chest.copy(this.end);
    this.origin.copy(this.end).addScaledVector(this.forward, .18);

    // 1. NixieFX Flight aura + sub-stepped world-space flame/smoke/spark comet wake
    if (this.flightFx) {
      const flightActive = t < flightFadeTail;
      this.flightFx.setVisible(flightActive);
      if (flightActive) {
        const emittingAura = t < 0;
        const emittingWake = !reduced && this.flightPositioned && elapsed >= plant && t < 0;
        const wakeRate = emittingWake ? (amplified ? 1.25 : 1) : 0;
        const auraScale = size * this.vial.scale.x;
        this.flightFx.setEmitterRuntimeParameters('vial-aura', {
          emissionRateMultiplier: emittingAura ? 1 : 0,
          sizeMultiplier: auraScale,
        });
        this.flightFx.setEmitterRuntimeParameters('flight-smoke', {
          emissionRateMultiplier: wakeRate,
          sizeMultiplier: size,
        });
        this.flightFx.setEmitterRuntimeParameters('flight-flames', {
          emissionRateMultiplier: wakeRate,
          sizeMultiplier: size,
        });
        this.flightFx.setEmitterRuntimeParameters('flight-wisps', {
          emissionRateMultiplier: wakeRate,
          sizeMultiplier: size,
        });
        this.flightFx.setEmitterRuntimeParameters('flight-sparks', {
          emissionRateMultiplier: wakeRate,
          sizeMultiplier: size,
        });
        const pos = t < 0 ? this.vial.position : this.end;
        const dtFlight = elapsed - this.lastFlightElapsed;
        const dist = this.flightPositioned ? this.prevFlightPos.distanceTo(pos) : 0;
        if (emittingWake && dtFlight > 0 && dist > 0.08) {
          // Sub-step fast arc traversal so rateOverDistance lays a continuous comet trail.
          const steps = Math.min(8, Math.max(2, Math.ceil(dist / 0.09)));
          for (let s = 1; s <= steps; s++) {
            const alpha = s / steps;
            const stepTime = THREE.MathUtils.lerp(this.lastFlightElapsed, elapsed, alpha);
            if (stepTime >= release) {
              const f = THREE.MathUtils.clamp((stepTime - release) / (impact - release), 0, 1);
              sampleFlight(this.stepFlightPos, this.launch, this.end, f);
            } else {
              this.stepFlightPos.lerpVectors(this.prevFlightPos, pos, alpha);
            }
            this.flightFx.setTransform({
              position: [this.stepFlightPos.x, this.stepFlightPos.y, this.stepFlightPos.z],
            });
            this.flightFx.advanceTo(stepTime);
          }
        } else {
          this.flightFx.setTransform({ position: [pos.x, pos.y, pos.z] });
          this.flightFx.advanceTo(elapsed);
        }
        this.prevFlightPos.copy(pos);
        this.lastFlightElapsed = elapsed;
        this.flightPositioned = true;
      }
    }

    // 2. NixieFX Multi-layered JRPG impact detonation (epsilon ensures t=0 bursts emit on the exact impact frame)
    if (this.impactFx) {
      const impactActive = t >= 0 && t < .85;
      this.impactFx.setVisible(impactActive);
      if (impactActive) {
        const detailScale = reduced ? 0 : (amplified ? 1.15 : 1);
        this.impactFx.setEmitterRuntimeParameters('impact-sparks', {
          emissionRateMultiplier: reduced ? 0 : 1,
          sizeMultiplier: detailScale,
        });
        this.impactFx.setEmitterRuntimeParameters('impact-glass', {
          emissionRateMultiplier: reduced ? 0 : 1,
          sizeMultiplier: detailScale,
        });
        this.impactFx.setEmitterRuntimeParameters('impact-ring', {
          sizeMultiplier: reduced ? .65 : 1,
        });
        this.impactFx.setEmitterRuntimeParameters('impact-flash', {
          sizeMultiplier: reduced ? .6 : 1,
        });
        this.impactFx.setTransform({
          position: [this.origin.x, this.origin.y, this.origin.z],
          scale: [impactScale, impactScale, impactScale],
        });
        this.impactFx.advanceTo(t + 1 / 60);
      }
    }

    // 3. NixieFX Lingering chest flames & rising embers tracking target recoil
    if (this.burnFx) {
      const burnTime = t - burnDelay;
      const burnActive = burnTime >= 0 && burnTime < .8;
      this.burnFx.setVisible(burnActive);
      if (burnActive) {
        this.burnFx.setEmitterRuntimeParameters('burn-embers', {
          emissionRateMultiplier: reduced ? 0 : 1,
          sizeMultiplier: reduced ? 0 : 1,
        });
        this.burnFx.setEmitterRuntimeParameters('burn-smoke', {
          emissionRateMultiplier: reduced ? .4 : 1,
        });
        this.burnFx.setTransform({
          position: [this.chest.x, this.chest.y, this.chest.z],
          scale: [impactScale, impactScale, impactScale],
        });
        this.burnFx.advanceTo(burnTime + 1 / 60);
      }
    }

    // Flying cork prop on shatter
    this.stopper.visible = age >= 0 && age < 1 && !reduced;
    if (this.stopper.visible) {
      this.stopper.position.copy(this.end).addScaledVector(this.spin, t).addScaledVector(this.forward, t * 1.7);
      this.stopper.position.y += t * (4.1 - 4.9 * t);
      this.stopper.rotation.set(t * 19, t * 8, t * 16);
      this.stopper.scale.setScalar(1 - THREE.MathUtils.smoothstep(age, .7, 1));
    }

    // Dynamic fire illumination on the ground and combatants
    this.light.position.copy(this.vial.position);
    if (t >= 0) {
      this.light.position.lerp(this.chest, THREE.MathUtils.smoothstep(age, .15, .55))
        .addScaledVector(this.forward, .52);
    }
    this.light.intensity = reduced ? 0 : size * (t < 0
      ? this.vial.scale.x * (.12 + .22 * flight)
      : (8.5 * Math.exp(-t * 12) + 1.35) * (1 - THREE.MathUtils.smoothstep(age, .48, .97)));

    // Post-process heat shimmer aligned with the flight wake & rising fire plume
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

  private resetEffects() {
    for (const fx of [this.flightFx, this.impactFx, this.burnFx]) {
      if (!fx) continue;
      fx.stop();
      fx.setVisible(false);
    }
  }

  clear() {
    this.light.intensity = this.heat.strength = 0;
    this.anchor = undefined;
    this.root.visible = false;
    this.flightPositioned = false;
    this.lastFlightElapsed = 0;
    this.hand = this.index = this.pinky = undefined;
    this.resetEffects();
  }

  dispose() {
    this.disposed = true;
    this.clear();
    this.vfx?.destroy();
    this.vfx = this.flightFx = this.impactFx = this.burnFx = null;
    this.light.removeFromParent();
    this.root.removeFromParent();
    this.root.traverse(node => {
      if (node instanceof THREE.Mesh && node !== this.stopper) {
        node.geometry.dispose();
        node.material.dispose();
      }
    });
  }
}
