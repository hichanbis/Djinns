import * as THREE from 'three';
import { disposeModel, loadCelModel, loadEnvironment, type LoadedModel } from './modelLoader';

export type SceneStatus = 'loading' | 'ready' | 'error';
type ScenePhase = 'exploring' | 'dialogue' | 'complete';
type ActorMotion = 'Idle' | 'Walk' | 'Talk';

interface SceneEvents {
  onStatus: (status: SceneStatus) => void;
  onProximity: (canTalk: boolean) => void;
}

interface Actor {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  clips: THREE.AnimationClip[];
  currentAction?: THREE.AnimationAction;
}

const movementKeys = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyZ', 'KeyQ',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);

const mahdiPosition = { x: -1.6, z: -8.5 };
const talkDistance = 2;
const walkPlayback = 1.3;
const walkSpeed = 0.85 * walkPlayback;

export class DesertScene {
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private waypoint = document.createElement('span');
  private animationFrameId = 0;
  private clock = new THREE.Clock();
  private keys = new Set<string>();
  private raycaster = new THREE.Raycaster();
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
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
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

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.clearKeys);
    this.animate();
  }

  private setupLights(): void {
    this.scene.add(new THREE.HemisphereLight(0xffeed9, 0x976c54, 1.8));

    const sun = new THREE.DirectionalLight(0xffdfae, 2.35);
    sun.position.set(13, 19, 2);
    sun.target.position.set(0, 0, -11);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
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
      loadCelModel('./models/cassim-opening.glb'),
      loadCelModel('./models/mahdi-opening.glb'),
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

    this.cassim = this.addActor(cassim.value, 0, 1.5, Math.PI);
    this.mahdi = this.addActor(mahdi.value, mahdiPosition.x, mahdiPosition.z, 0.36);
    this.events.onStatus('ready');
  }

  private addActor(model: LoadedModel, x: number, z: number, heading: number): Actor {
    const root = new THREE.Group();
    root.add(model.root);
    root.position.set(x, this.groundHeightAt(x, z), z);
    root.rotation.y = heading;
    this.scene.add(root);
    const actor = { root, clips: model.animations, mixer: new THREE.AnimationMixer(model.root) };
    this.playMotion(actor, 'Idle');
    return actor;
  }

  private playMotion(actor: Actor, motion: ActorMotion): void {
    const clip = THREE.AnimationClip.findByName(actor.clips, motion)
      ?? THREE.AnimationClip.findByName(actor.clips, 'Idle');
    if (!clip || actor.currentAction?.getClip() === clip) return;

    const next = actor.mixer.clipAction(clip);
    next.reset().setEffectiveTimeScale(clip.name === 'Walk' ? walkPlayback : 1);
    if (clip.name === 'Talk') {
      next.setLoop(THREE.LoopOnce, 1);
      next.clampWhenFinished = true;
    }
    next.fadeIn(0.2).play();
    actor.currentAction?.fadeOut(0.2);
    actor.currentAction = next;
  }

  private groundHeightAt(x: number, z: number): number {
    if (!this.ground) return 0;
    this.raycaster.ray.origin.set(x, 30, z);
    this.raycaster.ray.direction.set(0, -1, 0);
    return this.raycaster.intersectObject(this.ground, false)[0]?.point.y ?? 0;
  }

  private handleResize = (): void => {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (this.phase !== 'exploring' || !movementKeys.has(event.code) || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    this.keys.add(event.code);
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private clearKeys = (): void => {
    this.keys.clear();
  };

  public updatePhase(phase: ScenePhase, speaker: string | null): void {
    this.phase = phase;
    this.speaker = speaker;
    if (phase !== 'exploring') this.clearKeys();
  }

  private updateMovement(cassim: Actor, mahdi: Actor, dt: number): boolean {
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight');
    const left = this.keys.has('KeyA') || this.keys.has('KeyQ') || this.keys.has('ArrowLeft');
    const backward = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const forward = this.keys.has('KeyW') || this.keys.has('KeyZ') || this.keys.has('ArrowUp');
    const dx = Number(right) - Number(left);
    const dz = Number(backward) - Number(forward);
    const length = Math.hypot(dx, dz);

    if (length === 0) return false;

    const player = cassim.root.position;
    const companion = mahdi.root.position;
    const step = (walkSpeed * dt) / length;
    let x = THREE.MathUtils.clamp(player.x + dx * step, -7.8, 7.8);
    let z = THREE.MathUtils.clamp(player.z + dz * step, -24, 4.5);
    const distance = Math.hypot(x - companion.x, z - companion.z);
    const personalSpace = 0.75;
    if (distance < personalSpace && distance > 0) {
      x = companion.x + (x - companion.x) * personalSpace / distance;
      z = companion.z + (z - companion.z) * personalSpace / distance;
    }

    const moved = Math.hypot(x - player.x, z - player.z) > 0.001;
    player.set(x, this.groundHeightAt(x, z), z);
    this.turnActor(cassim, Math.atan2(dx, dz), dt);
    return moved;
  }

  private turnActor(actor: Actor, heading: number, dt: number): void {
    const difference = heading - actor.root.rotation.y;
    const shortestTurn = Math.atan2(Math.sin(difference), Math.cos(difference));
    actor.root.rotation.y += shortestTurn * (1 - Math.exp(-14 * dt));
  }

  private updateCamera(cassim: Actor, mahdi: Actor, dt: number): void {
    const player = cassim.root.position;
    const companion = mahdi.root.position;
    if (this.phase === 'exploring') {
      this.cameraPosition.set(player.x, player.y + 2.85, player.z + 4.9);
      this.cameraTarget.set(player.x, player.y + 1.13, player.z - 1.55);
    } else {
      const dx = companion.x - player.x;
      const dz = companion.z - player.z;
      const distance = Math.hypot(dx, dz);
      const side = dz < 0 ? 1 : -1;
      this.turnActor(cassim, Math.atan2(dx, dz), dt);
      this.turnActor(mahdi, Math.atan2(-dx, -dz), dt);

      this.cameraTarget.copy(player).lerp(companion, 0.5);
      this.cameraTarget.y += 0.95;
      this.cameraPosition.copy(this.cameraTarget);
      const framing = 4.2 / Math.min(1, this.camera.aspect + 0.25);
      this.cameraPosition.x -= dz * side * framing / distance;
      this.cameraPosition.y += 0.9;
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
      const moving = this.phase === 'exploring' && this.updateMovement(this.cassim, this.mahdi, dt);
      this.playMotion(this.cassim, moving ? 'Walk' : 'Idle');
      this.playMotion(this.mahdi, this.phase === 'dialogue' && this.speaker === 'Mahdi' ? 'Talk' : 'Idle');
      this.cassim.mixer.update(dt);
      this.mahdi.mixer.update(dt);
      this.updateCamera(this.cassim, this.mahdi, dt);
      this.updateWaypoint(this.cassim, this.mahdi);
    }
    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.animationFrameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.clearKeys);
    this.cassim?.mixer.stopAllAction();
    this.mahdi?.mixer.stopAllAction();
    disposeModel(this.scene);
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.waypoint.remove();
  }
}
