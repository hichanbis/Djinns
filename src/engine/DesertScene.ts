import * as THREE from 'three';
import { crossedFootfall, gaitAtSpeed, movementTarget, runSpeed, updateVelocity, type Gait } from '../core/exploration/locomotion';
import { disposeModel, loadCelModel, loadEnvironment, type LoadedModel } from './modelLoader';

export type SceneStatus = 'loading' | 'ready' | 'error';
type ScenePhase = 'exploring' | 'dialogue' | 'complete';
type ActorMotion = Gait | 'Talk';

interface SceneEvents {
  onStatus: (status: SceneStatus) => void;
  onProximity: (canTalk: boolean) => void;
  onFootstep: (intensity: number) => void;
}

interface Actor {
  root: THREE.Group;
  terrainPivot: THREE.Group;
  terrainNormal: THREE.Vector3;
  mixer: THREE.AnimationMixer;
  clips: Map<string, THREE.AnimationClip>;
  playing: Set<THREE.AnimationAction>;
  currentAction?: THREE.AnimationAction;
}

const movementKeys = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyZ', 'KeyQ',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);
const walkKeys = new Set(['ShiftLeft', 'ShiftRight']);
const gaitTiming = new Map([
  ['Walk', { speed: 0.85, contacts: [0, 0.5] }],
  ['Run', { speed: runSpeed, contacts: [0, 0.5] }],
]);

const mahdiPosition = { x: -1.6, z: -8.5 };
const talkDistance = 2;
const up = new THREE.Vector3(0, 1, 0);

export class DesertScene {
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private waypoint = document.createElement('span');
  private animationFrameId = 0;
  private clock = new THREE.Clock();
  private keys = new Set<string>();
  private touchMovement = { x: 0, z: 0 };
  private velocity = { x: 0, z: 0 };
  private gait: Gait = 'Idle';
  private compactRendering = window.matchMedia('(pointer: coarse)').matches;
  private resizeObserver: ResizeObserver;
  private raycaster = new THREE.Raycaster();
  private terrainNormalMatrix = new THREE.Matrix3();
  private localTerrainNormal = new THREE.Vector3();
  private terrainTilt = new THREE.Quaternion();
  private cameraPosition = new THREE.Vector3();
  private cameraTarget = new THREE.Vector3();
  private cameraAim = new THREE.Vector3(0, 1.13, 0);
  private waypointPosition = new THREE.Vector3();
  private ground: THREE.Mesh | null = null;
  private cassim: Actor | null = null;
  private mahdi: Actor | null = null;
  private phase: ScenePhase = 'exploring';
  private speaker: string | null = null;
  private canTalk = false;
  private disposed = false;

  constructor(
    private container: HTMLElement,
    private events: SceneEvents,
  ) {
    this.scene.fog = new THREE.FogExp2(0xdfb88e, 0.013);
    this.camera = new THREE.PerspectiveCamera(51, 1, 0.1, 180);
    this.camera.position.set(0, 2.85, 6.4);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.compactRendering ? 1.5 : 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.waypoint.className = 'desert-waypoint';
    this.waypoint.ariaHidden = 'true';
    this.waypoint.textContent = 'Mahdi';
    this.waypoint.hidden = true;
    this.container.appendChild(this.waypoint);

    this.setupLights();
    this.addSky();
    this.handleResize();
    void this.loadAssets();

    this.resizeObserver = new ResizeObserver(this.handleResize);
    this.resizeObserver.observe(this.container);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.clearMovement);
    this.animate();
  }

  private setupLights(): void {
    this.scene.add(new THREE.HemisphereLight(0xffeed9, 0x976c54, 1.8));

    const sun = new THREE.DirectionalLight(0xffdfae, 2.35);
    sun.position.set(13, 19, 2);
    sun.target.position.set(0, 0, -11);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(this.compactRendering ? 1024 : 2048);
    sun.shadow.camera.left = -24;
    sun.shadow.camera.right = 24;
    sun.shadow.camera.top = 24;
    sun.shadow.camera.bottom = -24;
    sun.shadow.camera.far = 62;
    sun.shadow.bias = -0.0002;
    sun.shadow.normalBias = 0.01;
    this.scene.add(sun, sun.target);
  }

  private addSky(): void {
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        horizon: { value: new THREE.Color(0xe5c099) },
        daylight: { value: new THREE.Color(0xb6cbd3) },
        haze: { value: new THREE.Color(0xf8ddaa) },
      },
      vertexShader: `
        varying vec3 skyPosition;
        void main() {
          skyPosition = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 horizon;
        uniform vec3 daylight;
        uniform vec3 haze;
        varying vec3 skyPosition;
        void main() {
          vec3 direction = normalize(skyPosition - cameraPosition);
          float elevation = smoothstep(0.0, 0.48, direction.y);
          float sunlight = pow(max(dot(direction, normalize(vec3(0.8, 0.1, -0.5))), 0.0), 4.0);
          vec3 color = mix(horizon, daylight, elevation);
          gl_FragColor = vec4(mix(color, haze, sunlight * 0.55), 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(122, 32, 16), material);
    sky.renderOrder = -1;
    this.scene.add(sky);
  }

  private async loadAssets(): Promise<void> {
    const [environment, cassim, mahdi] = await Promise.allSettled([
      loadEnvironment('./models/bala-road.glb'),
      loadCelModel('./models/cassim-opening.glb?v=5'),
      loadCelModel('./models/mahdi-opening.glb?v=2'),
    ]);

    if (this.disposed || environment.status === 'rejected' || cassim.status === 'rejected' || mahdi.status === 'rejected') {
      if (environment.status === 'fulfilled') disposeModel(environment.value);
      if (cassim.status === 'fulfilled') disposeModel(cassim.value.root);
      if (mahdi.status === 'fulfilled') disposeModel(mahdi.value.root);
      if (!this.disposed) this.events.onStatus('error');
      return;
    }

    const ground = environment.value.getObjectByName('WalkableGround');
    if (!(ground instanceof THREE.Mesh)) {
      disposeModel(environment.value);
      disposeModel(cassim.value.root);
      disposeModel(mahdi.value.root);
      this.events.onStatus('error');
      return;
    }

    this.ground = ground;
    environment.value.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.receiveShadow = object === ground;
        object.castShadow = object !== ground;
      }
    });
    this.scene.add(environment.value);
    environment.value.updateMatrixWorld(true);
    this.terrainNormalMatrix.getNormalMatrix(ground.matrixWorld);

    this.cassim = this.addActor(cassim.value, 0, 1.5, Math.PI);
    this.mahdi = this.addActor(mahdi.value, mahdiPosition.x, mahdiPosition.z, 0.36);
    this.events.onStatus('ready');
  }

  private addActor(model: LoadedModel, x: number, z: number, heading: number): Actor {
    const root = new THREE.Group();
    const terrainPivot = new THREE.Group();
    terrainPivot.add(model.root);
    root.add(terrainPivot);
    root.rotation.y = heading;
    this.scene.add(root);
    const actor: Actor = {
      root,
      terrainPivot,
      terrainNormal: up.clone(),
      clips: new Map(model.animations.map((clip) => [clip.name, clip])),
      mixer: new THREE.AnimationMixer(model.root),
      playing: new Set(),
    };
    this.placeActorOnGround(actor, x, z);
    this.alignActorToGround(actor, 1);
    this.playMotion(actor, 'Idle', 0, 0);
    actor.mixer.update(0);
    return actor;
  }

  private playMotion(actor: Actor, motion: ActorMotion, speed: number, dt: number): void {
    const clip = actor.clips.get(motion) ?? actor.clips.get('Idle');
    if (!clip) return;

    const previous = actor.currentAction;
    const next = actor.mixer.clipAction(clip);
    if (previous !== next) {
      const alreadyPlaying = actor.playing.has(next);
      if (!alreadyPlaying || clip.name === 'Talk') {
        const weight = alreadyPlaying ? next.getEffectiveWeight() : Number(previous === undefined);
        next.reset();
        const previousClip = previous?.getClip();
        if (previous && previousClip && gaitTiming.has(previousClip.name) && gaitTiming.has(clip.name)) {
          next.time = (previous.time / previousClip.duration) * clip.duration;
        }
        if (clip.name === 'Talk') {
          next.setLoop(THREE.LoopOnce, 1);
          next.clampWhenFinished = true;
        }
        next.setEffectiveWeight(weight).play();
        actor.playing.add(next);
      }
    }
    actor.currentAction = next;

    const blend = 1 - Math.exp(-(motion === 'Idle' ? 16 : 21) * dt);
    for (const action of actor.playing) {
      const weight = THREE.MathUtils.lerp(action.getEffectiveWeight(), Number(action === next), blend);
      if (action !== next && weight < 0.002) {
        action.stop();
        actor.playing.delete(action);
        continue;
      }
      const timing = gaitTiming.get(action.getClip().name);
      if (timing) action.setEffectiveTimeScale(Math.min(speed / timing.speed, 2.1));
      action.setEffectiveWeight(weight);
    }
  }

  private updateCassimAnimation(cassim: Actor, speed: number, dt: number): void {
    const motion = this.phase === 'dialogue' && this.speaker === 'Cassim' ? 'Talk' : this.gait;
    this.playMotion(cassim, motion, speed, dt);
    const action = cassim.currentAction;
    const clip = action?.getClip();
    const before = action?.time ?? 0;
    cassim.mixer.update(dt);

    if (!action || !clip || speed < 0.35 || action.getEffectiveWeight() < 0.4) return;
    const timing = gaitTiming.get(clip.name);
    if (timing && crossedFootfall(before / clip.duration, action.time / clip.duration, timing.contacts)) {
      this.events.onFootstep(THREE.MathUtils.clamp(speed / runSpeed, 0.35, 1));
    }
  }

  private placeActorOnGround(actor: Actor, x: number, z: number): void {
    if (!this.ground) return;
    this.raycaster.ray.origin.set(x, 30, z);
    this.raycaster.ray.direction.set(0, -1, 0);
    const contact = this.raycaster.intersectObject(this.ground, false)[0];
    actor.root.position.set(x, contact?.point.y ?? 0, z);
    actor.terrainNormal.copy(up);
    if (contact?.normal) actor.terrainNormal.copy(contact.normal).applyNormalMatrix(this.terrainNormalMatrix);
  }

  private alignActorToGround(actor: Actor, blend: number): void {
    this.localTerrainNormal.copy(actor.terrainNormal).applyAxisAngle(up, -actor.root.rotation.y);
    this.terrainTilt.setFromUnitVectors(up, this.localTerrainNormal);
    actor.terrainPivot.quaternion.slerp(this.terrainTilt, blend);
  }

  private handleResize = (): void => {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    const portrait = THREE.MathUtils.clamp((1 - this.camera.aspect) / 0.55, 0, 1);
    this.camera.fov = THREE.MathUtils.lerp(51, 60, portrait);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (this.phase !== 'exploring' || event.altKey || event.ctrlKey || event.metaKey) return;
    if (movementKeys.has(event.code)) event.preventDefault();
    else if (!walkKeys.has(event.code)) return;
    this.keys.add(event.code);
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private clearMovement = (): void => {
    this.keys.clear();
    this.setTouchMovement(0, 0);
    this.velocity.x = 0;
    this.velocity.z = 0;
  };

  public setTouchMovement(x: number, z: number): void {
    this.touchMovement.x = x;
    this.touchMovement.z = z;
  }

  public updatePhase(phase: ScenePhase, speaker: string | null): void {
    this.phase = phase;
    this.speaker = speaker;
    if (phase !== 'exploring') this.clearMovement();
  }

  private updateMovement(cassim: Actor, mahdi: Actor, dt: number): number {
    if (dt === 0) return 0;
    const target = movementTarget(this.keys, this.touchMovement);
    updateVelocity(this.velocity, target, dt);
    if (this.velocity.x === 0 && this.velocity.z === 0) return 0;

    const player = cassim.root.position;
    const companion = mahdi.root.position;
    let x = THREE.MathUtils.clamp(player.x + this.velocity.x * dt, -7.8, 7.8);
    let z = THREE.MathUtils.clamp(player.z + this.velocity.z * dt, -24, 4.5);
    const distance = Math.hypot(x - companion.x, z - companion.z);
    const personalSpace = 0.75;
    if (distance < personalSpace && distance > 0) {
      x = companion.x + (x - companion.x) * personalSpace / distance;
      z = companion.z + (z - companion.z) * personalSpace / distance;
    }

    const dx = x - player.x;
    const dz = z - player.z;
    const speed = Math.hypot(dx, dz) / dt;
    this.velocity.x = dx / dt;
    this.velocity.z = dz / dt;
    if (speed > 0) this.placeActorOnGround(cassim, x, z);
    if (speed >= 0.08) this.turnActor(cassim, Math.atan2(dx, dz), dt, 22);
    return speed;
  }

  private turnActor(actor: Actor, heading: number, dt: number, response = 14): void {
    const difference = heading - actor.root.rotation.y;
    const shortestTurn = Math.atan2(Math.sin(difference), Math.cos(difference));
    actor.root.rotation.y += shortestTurn * (1 - Math.exp(-response * dt));
  }

  private updateCamera(cassim: Actor, mahdi: Actor, dt: number): void {
    const player = cassim.root.position;
    const companion = mahdi.root.position;
    if (this.phase === 'exploring') {
      const x = player.x + this.velocity.x * 0.05;
      const z = player.z + this.velocity.z * 0.05;
      this.cameraPosition.set(x, player.y + 2.85, z + 4.9);
      this.cameraTarget.set(x, player.y + 1.13, z - 1.55);
    } else {
      const dx = companion.x - player.x;
      const dz = companion.z - player.z;
      const distance = Math.hypot(dx, dz);
      const side = dz < 0 ? 1 : -1;
      this.turnActor(cassim, Math.atan2(dx, dz), dt);
      this.turnActor(mahdi, Math.atan2(-dx, -dz), dt);

      const portrait = THREE.MathUtils.clamp((1 - this.camera.aspect) / 0.55, 0, 1);
      this.cameraTarget.copy(player).lerp(companion, 0.5);
      this.cameraTarget.y += THREE.MathUtils.lerp(0.95, 0.42, portrait);
      this.cameraPosition.copy(this.cameraTarget);
      const framing = 4.2 / Math.min(1, this.camera.aspect + 0.25) + portrait * 0.35;
      this.cameraPosition.x -= dz * side * framing / distance;
      this.cameraPosition.y += THREE.MathUtils.lerp(0.9, 1.45, portrait);
      this.cameraPosition.z += dx * side * framing / distance + 0.6;
    }
    const blend = 1 - Math.exp(-8 * dt);
    this.camera.position.lerp(this.cameraPosition, blend);
    this.cameraAim.lerp(this.cameraTarget, blend);
    this.camera.lookAt(this.cameraAim);
  }

  private updateWaypoint(cassim: Actor, mahdi: Actor): void {
    const player = cassim.root.position;
    const companion = mahdi.root.position;
    const nearby = this.phase === 'exploring'
      && Math.hypot(player.x - companion.x, player.z - companion.z) <= talkDistance;
    if (nearby !== this.canTalk) {
      this.canTalk = nearby;
      this.events.onProximity(nearby);
    }

    this.waypoint.hidden = this.phase !== 'exploring';
    if (this.waypoint.hidden) return;
    this.camera.updateMatrixWorld();
    this.waypointPosition.copy(companion);
    this.waypointPosition.y += 1.99;
    this.waypointPosition.applyMatrix4(this.camera.matrixWorldInverse);
    const behind = this.waypointPosition.z > -this.camera.near;
    if (!behind) this.waypointPosition.applyMatrix4(this.camera.projectionMatrix);

    const x = THREE.MathUtils.clamp(50 + this.waypointPosition.x * 50, 9, 91);
    const y = behind ? 80 : THREE.MathUtils.clamp(50 - this.waypointPosition.y * 50, 16, 80);
    this.waypoint.style.left = `${x}%`;
    this.waypoint.style.top = `${y}%`;
  }

  private animate = (): void => {
    this.animationFrameId = requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    if (this.cassim && this.mahdi) {
      const speed = this.phase === 'exploring' ? this.updateMovement(this.cassim, this.mahdi, dt) : 0;
      this.gait = gaitAtSpeed(speed, this.gait);
      const dialogue = this.phase === 'dialogue';
      this.updateCassimAnimation(this.cassim, speed, dt);
      this.playMotion(this.mahdi, dialogue && this.speaker === 'Mahdi' ? 'Talk' : 'Idle', 0, dt);
      this.mahdi.mixer.update(dt);
      this.updateCamera(this.cassim, this.mahdi, dt);
      const groundBlend = 1 - Math.exp(-20 * dt);
      this.alignActorToGround(this.cassim, groundBlend);
      this.alignActorToGround(this.mahdi, groundBlend);
      this.updateWaypoint(this.cassim, this.mahdi);
    }
    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.animationFrameId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.clearMovement);
    this.cassim?.mixer.stopAllAction();
    this.mahdi?.mixer.stopAllAction();
    disposeModel(this.scene);
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.waypoint.remove();
  }
}
