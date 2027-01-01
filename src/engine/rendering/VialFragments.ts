import * as THREE from 'three';
import { sampleFlight } from './VialWake';

const up = new THREE.Vector3(0, 1, 0);
const gold = new THREE.Color(0xff801a);
const hot = new THREE.Color(0xfff6af);
const count = 88;
const shards = 18;
const inFlight = 11;

// The glass and the sparks share one draw. Thin facets reflect a bright
// rim while their centres pick up the sky, sand and the fire below them.
const fragmentMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  vertexShader: /* glsl */ `
    attribute float shard;
    varying vec3 tint, facet;
    varying float glass;
    void main() {
      tint = instanceColor;
      glass = shard;
      facet = position;
      vec3 p = position;
      if(glass > .5){
        // Offset the fracture corners and vary the long edge per shard.
        p.y += .47*p.x + .33*abs(p.x);
        p.x *= .55+fract(shard);
      }
      gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.);
    }
  `,
  fragmentShader: /* glsl */ `
    varying vec3 tint, facet;
    varying float glass;
    void main() {
      vec3 color = tint;
      float alpha = 1.;
      if(glass > .5){
        float width = abs(facet.z);
        float edge = 1.-smoothstep(.0,.32,width);
        float sky = smoothstep(-.8,.72,facet.y-facet.x*.62);
        color *= mix(vec3(.58,.26,.092),vec3(.72,.86,1.),sky);
        color += vec3(1.3,1.1,.88)*edge;
        alpha = .48+.5*edge;
      }
      gl_FragColor = vec4(color,alpha);
      #include <colorspace_fragment>
    }
  `,
});

// Fixed trajectories keep the same splash on a skipped frame or replay.
export class VialFragments {
  readonly mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),
    fragmentMaterial(), count);
  private readonly shard = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  private readonly particle = new THREE.Object3D();
  private readonly velocity = new THREE.Vector3();
  private readonly colour = new THREE.Color();

  constructor() {
    this.mesh.geometry.setAttribute('shard', this.shard.setUsage(THREE.DynamicDrawUsage));
    // Bind instanceColor before the first frame, even on an empty batch.
    this.mesh.setColorAt(0, hot);
    this.mesh.name = 'VialFragments';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }

  update(time: number, flightDuration: number, launch: THREE.Vector3, end: THREE.Vector3, size: number) {
    const { mesh, particle, velocity, colour } = this;
    mesh.count = 0;
    for (let i = 0; i < count; i++) {
      const wake = i < inFlight;
      const glass = !wake && i < inFlight + shards;
      const phase = i / inFlight;
      const seed = i * .618034 % 1;
      const energy = i * .754877 % 1;
      const t = wake ? time + flightDuration * (1 - phase) : time - seed * .048;
      const life = wake ? .09 + energy * .09 : .21 + energy * .28;
      if (t <= 0 || t >= life) continue;
      const fade = 1 - THREE.MathUtils.smoothstep(t / life, .38, 1);
      const angle = seed * Math.PI * 2;
      const speed = (.52 + (i * .414214 % 1)) * size;
      velocity.set(Math.cos(angle), Math.sin(angle), Math.sin(i * 42.7) * .68);
      velocity.multiplyScalar(speed * (wake ? 1.15 : glass ? 4.8 : 7.6));
      velocity.y += wake ? .45 : 1.5;
      if (wake) sampleFlight(particle.position, launch, end, phase);
      else particle.position.copy(end);
      // Air resistance arrests the sparks. Heavier glass keeps its momentum.
      const drag = glass ? 1.8 : 5;
      const gravity = glass ? 9.81 : 4;
      particle.position.addScaledVector(velocity, (1 - Math.exp(-t * drag)) / drag);
      particle.position.y -= .5 * gravity * t * t;
      if (particle.position.y < .015) continue;
      if (glass) {
        particle.rotation.set(angle + t * 13, i + t * 9, angle - t * 19);
        particle.scale.set(.027, .054, .005).multiplyScalar(speed * fade);
        const glint = THREE.MathUtils.smoothstep(Math.sin(i + t * 32), .25, .79);
        colour.setHex(0x9ca5b8).lerp(hot, glint).multiplyScalar(1 + .58 * glint);
      } else {
        velocity.multiplyScalar(Math.exp(-t * drag));
        velocity.y -= gravity * t;
        particle.quaternion.setFromUnitVectors(up, velocity.normalize());
        const width = wake ? .009 : .0075 + energy * .005;
        particle.scale.set(width, wake ? .016 : .014 + .136 * Math.exp(-15 * t), width)
          .multiplyScalar(speed * fade);
        colour.copy(hot).lerp(gold, Math.min(1, t / life + .27)).multiplyScalar(wake ? 1 : 1.12);
      }
      particle.updateMatrix();
      this.shard.setX(mesh.count, glass ? 1 + seed : 0);
      mesh.setMatrixAt(mesh.count, particle.matrix);
      mesh.setColorAt(mesh.count++, colour);
    }
    this.shard.needsUpdate = true;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
}
