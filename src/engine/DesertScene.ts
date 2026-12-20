import * as THREE from 'three';
import { clone as cloneRig } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { AmbushBattleState } from '../core/battle/ambush';
import { crossedFootfall, gaitAtSpeed, movementTarget, runSpeed, updateVelocity, type Gait } from '../core/exploration/locomotion';
import type { OpeningState } from '../core/exploration/opening';
import { ambushFormation, arrivalDuration, sampleAmbushWalk } from './BalaAmbushApproach';
import { BalaBattleScene, cassimAttackContactPhase, type BattleHudAnchors } from './BalaBattleScene';
import { SandDust } from './SandDust';
import { disposeModel, loadCelModel, loadEnvironment, type LoadedModel } from './modelLoader';

export type SceneStatus = 'loading' | 'ready' | 'error';
export type { BattleHudAnchors } from './BalaBattleScene';
type ScenePhase = OpeningState['phase'];
type CaptainSwordState = 'sheathed' | 'drawing' | 'drawn';
type ActorMotion = Gait | 'Talk' | 'Guard' | 'Wound' | 'Poisoned' | 'Cover' | 'Support' | 'Ride' | 'Trot'
  | 'ApproachSheathed' | 'GuardSheathed' | 'TalkSheathed' | 'DrawGreatSword';

interface SceneEvents {
  onStatus: (status: SceneStatus) => void;
  onProximity: (canTalk: boolean) => void;
  onFootstep: (intensity: number) => void;
  onAmbushArrived: () => void;
  onSwordDrawn: () => void;
  onEscapeFinished: () => void;
  onBattleImpact: (sequence: number) => void;
  onBattleBeatComplete: (sequence: number) => void;
  onBattleHudAnchors?: (anchors: BattleHudAnchors | null) => void;
}

export interface Actor {
  root: THREE.Group;
  terrainPivot: THREE.Group;
  terrainNormal: THREE.Vector3;
  mixer: THREE.AnimationMixer;
  clips: Map<string, THREE.AnimationClip>;
  attackContact?: THREE.Object3D;
  abilityContact?: { marker: THREE.Object3D; phase: number };
  playing: Set<THREE.AnimationAction>;
  currentAction?: THREE.AnimationAction;
}

export function bindCassimAnimations(actor: Pick<Actor, 'root' | 'clips' | 'attackContact' | 'abilityContact'>): void {
  const sword = actor.clips.get('PilotSwordAttack');
  const swordContact = actor.root.getObjectByName('PilotSwordAttackContact');
  const rokoko = actor.clips.get('RokokoCalame');
  const rokokoContact = actor.root.getObjectByName('RokokoCalameContact');
  const ability = rokoko && rokokoContact
    ? { source: rokoko, marker: rokokoContact, phase: 19 / 31 }
    : { source: actor.clips.get('Attack'), marker: actor.root.getObjectByName('AttackContact'), phase: cassimAttackContactPhase };
  const replacements = [
    ['Walk', actor.clips.get('PilotWalk')],
    ['Run', actor.clips.get('PilotRun')],
    ['Attack', swordContact ? sword : undefined],
    ['Ability', ability.marker ? ability.source : undefined],
  ] as const;

  for (const [motion, replacement] of replacements) {
    const original = actor.clips.get(motion);
    if (!original || !replacement) continue;

    // Keep the names consumed by exploration and the battle commands.
    const alias = replacement.clone();
    alias.name = motion;
    actor.clips.set(`Original${motion}`, original);
    actor.clips.set(motion, alias);
    if (motion === 'Attack' && swordContact) actor.attackContact = swordContact;
    if (motion === 'Ability' && ability.marker) actor.abilityContact = { marker: ability.marker, phase: ability.phase };
  }
}

export function setCaptainSwordVisibility(root: THREE.Object3D | undefined, state: CaptainSwordState): void {
  const drawnSword = root?.getObjectByName('AlRasWeapon');
  const sheathedSword = root?.getObjectByName('AlRasSheathedWeapon');
  const drawSword = root?.getObjectByName('AlRasDrawWeapon');
  if (drawnSword && sheathedSword) {
    drawnSword.visible = state === 'drawn' || state === 'drawing' && !drawSword;
    sheathedSword.visible = state === 'sheathed';
    if (drawSword) drawSword.visible = state === 'drawing';
  }
}

const cassimCoverEnd = 2.47;
const captainApproachCut = 1.15;
const captainSwordReleasePhase = 10 / 48;
const captainDrawHold = 0.35;
const retreatTrack = [
  { x: 1.24, z: -5.3, crossSpeed: 0.09, speed: 5.3 },
  { x: -1.05, z: -3.95, crossSpeed: 0.17, speed: 5.0 },
] as const;
const trackingDuration = 1.15;
const escapeDuration = 4.35;
const woundDuration = 1.88;
const hoofContacts = [0, 0.5];

const movementKeys = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyZ', 'KeyQ',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);
const walkKeys = new Set(['ShiftLeft', 'ShiftRight']);
const gaitTiming = new Map([
  ['Walk', { speed: 0.85, contacts: [0, 0.5] }],
  ['Run', { speed: runSpeed, contacts: [0, 0.5] }],
]);
const cassimGaitTiming = new Map([
  ['Walk', { speed: 1.518, contacts: [0, 15 / 31] }],
  ['Run', { speed: 4.038, contacts: [0, 10 / 21] }],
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
  private cameraRight = new THREE.Vector3();
  private shotAxis = new THREE.Vector3();
  private shotSide = new THREE.Vector3();
  private cameraAim = new THREE.Vector3(0, 1.13, 0);
  private waypointPosition = new THREE.Vector3();
  private ground: THREE.Mesh | null = null;
  private cassim: Actor | null = null;
  private mahdi: Actor | null = null;
  private enemies: Actor[] = [];
  private mounts: Actor[] = [];
  private ambushAssets: SceneStatus = 'loading';
  private battleScene: BalaBattleScene;
  private ambushOrigin = new THREE.Vector3();
  private ambushCassimStart = new THREE.Vector3();
  private retreatDust = new SandDust(this.scene);
  private dustOrigin = new THREE.Vector3();
  private phaseElapsed = 0;
  private shotElapsed = 0;
  private cutToShot = false;
  private escapeShot: 'tracking' | 'distance' | 'wound' = 'tracking';
  private escapeReported = false;
  private woundDetail = false;
  private reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private ambushReported = false;
  private drawReported = false;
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
    this.battleScene = new BalaBattleScene(
      this.camera,
      this.scene,
      (actor, x, z) => this.placeActorOnGround(actor, x, z),
      {
        onImpact: events.onBattleImpact,
        onComplete: events.onBattleBeatComplete,
        onFootstep: events.onFootstep,
        onHudAnchors: events.onBattleHudAnchors,
      },
    );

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
    void this.loadAmbushActors();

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
      loadCelModel('./models/cassim-mixamo.glb?v=4'),
      loadCelModel('./models/mahdi-mixamo.glb?v=1'),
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
    bindCassimAnimations(this.cassim);
    this.mahdi = this.addActor(mahdi.value, mahdiPosition.x, mahdiPosition.z, 0.36);
    this.showHeroWeapons(false);
    this.showWound(false);
    if (this.ambushAssets === 'ready') this.events.onStatus('ready');
  }

  private async loadAmbushActors(): Promise<void> {
    const [captain, henchman, camel] = await Promise.allSettled([
      loadCelModel('./models/al-ras-leader-mixamo.glb?v=6'),
      loadCelModel('./models/al-ras-axe-mixamo.glb?v=2'),
      loadCelModel('./models/bala-camel.glb?v=3'),
    ]);

    if (this.disposed || captain.status === 'rejected' || henchman.status === 'rejected'
      || camel.status === 'rejected' || !camel.value.root.getObjectByName('RiderSocket')) {
      for (const asset of [captain, henchman, camel]) {
        if (asset.status === 'fulfilled') disposeModel(asset.value.root);
      }
      this.ambushAssets = 'error';
      if (!this.disposed) this.events.onStatus('error');
      return;
    }

    for (const enemy of [captain.value, henchman.value]) {
      const actor = this.addActor(enemy, 0, 0, 0);
      actor.root.visible = false;
      this.enemies.push(actor);
    }
    setCaptainSwordVisibility(this.enemies[0]?.root, 'sheathed');
    camel.value.root.traverse((object) => {
      if (object instanceof THREE.SkinnedMesh && object.name === 'Dromedary') object.receiveShadow = false;
    });
    const secondCamel = { root: cloneRig(camel.value.root) as THREE.Group, animations: camel.value.animations };
    for (const mount of [camel.value, secondCamel]) {
      const actor = this.addActor(mount, 0, 0, 0);
      actor.root.visible = false;
      this.mounts.push(actor);
    }
    this.ambushAssets = 'ready';
    if (this.cassim && this.mahdi) this.events.onStatus('ready');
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
    const motionTiming = actor === this.cassim ? cassimGaitTiming : gaitTiming;

    const previous = actor.currentAction;
    const next = actor.mixer.clipAction(clip);
    if (previous !== next) {
      const alreadyPlaying = actor.playing.has(next);
      const singleGesture = clip.name === 'Talk' || clip.name === 'Cover' || clip.name === 'Support'
        || clip.name === 'Wound' || clip.name === 'TalkSheathed' || clip.name === 'DrawGreatSword';
      if (!alreadyPlaying || singleGesture) {
        const weight = alreadyPlaying ? next.getEffectiveWeight() : Number(previous === undefined);
        next.reset();
        const previousClip = previous?.getClip();
        if (previous && previousClip && motionTiming.has(previousClip.name) && motionTiming.has(clip.name)) {
          next.time = (previous.time / previousClip.duration) * clip.duration;
        }
        if (singleGesture) {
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
      const timing = motionTiming.get(action.getClip().name);
      if (timing) action.setEffectiveTimeScale(Math.min(speed / timing.speed, 2.1));
      action.setEffectiveWeight(weight);
    }
  }

  private updateCassimAnimation(cassim: Actor, speed: number, dt: number): void {
    let motion: ActorMotion = this.speaker === 'Cassim' ? 'Talk' : this.gait;
    if (this.phase === 'confrontation' && this.speaker === 'Cassim') {
      motion = cassim.clips.has('Cover') ? 'Cover' : 'Guard';
    }
    if (this.phase === 'aftermath' || this.phase === 'complete' || this.phase === 'escape' && this.escapeShot === 'wound') {
      if (speed > 0.1) motion = 'Walk';
      else if (cassim.clips.has('Support') && (this.phase !== 'escape' || this.shotElapsed > 0.58)) motion = 'Support';
    }
    this.playMotion(cassim, motion, speed, dt);
    const action = cassim.currentAction;
    const clip = action?.getClip();
    const before = action?.time ?? 0;
    cassim.mixer.update(dt);

    if (!action || !clip || speed < 0.35 || action.getEffectiveWeight() < 0.4) return;
    const timing = cassimGaitTiming.get(clip.name);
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

  private showHeroWeapons(visible: boolean): void {
    for (const actor of [this.cassim, this.mahdi]) {
      for (const name of ['BattleSword', 'BattleCalame']) {
        const gear = actor?.root.getObjectByName(name);
        if (gear) gear.visible = visible;
      }
    }
  }

  private showWound(visible: boolean): void {
    const wound = this.mahdi?.root.getObjectByName('BattleWound');
    if (wound) wound.visible = visible;
  }

  public updatePhase(phase: ScenePhase, speaker: string | null): void {
    const newBeat = phase !== this.phase || speaker !== this.speaker;
    const woundContinues = this.phase === 'escape' && phase === 'aftermath' && this.escapeShot === 'wound';
    if (newBeat && !woundContinues && (phase === 'ambush' || phase === 'confrontation'
      || phase === 'draw-sword' || phase === 'escape' || phase === 'aftermath')) {
      this.shotElapsed = 0;
      this.cutToShot = true;
    }
    this.speaker = speaker;
    if (phase !== 'battle') this.showHeroWeapons(phase === 'confrontation' && speaker === 'Cassim');
    if (phase === this.phase) return;

    if (this.phase === 'battle') {
      this.battleScene.leave();
      this.cameraAim.copy(this.camera.position).add(this.camera.getWorldDirection(this.cameraTarget));
    }
    this.phase = phase;
    this.phaseElapsed = 0;
    if (phase !== 'exploring') this.clearMovement();

    if (phase === 'ambush' && this.cassim && this.mahdi) {
      this.ambushCassimStart.copy(this.cassim.root.position);
      this.ambushOrigin.copy(this.cassim.root.position).lerp(this.mahdi.root.position, 0.5);
      this.ambushReported = false;
      setCaptainSwordVisibility(this.enemies[0]?.root, 'sheathed');
      if (this.ambushAssets === 'error') this.events.onStatus('error');
      this.updateAmbush(this.cassim, this.mahdi, 0);
    }
    if (phase === 'draw-sword') {
      this.drawReported = false;
      const captain = this.enemies[0];
      if (captain?.clips.has('DrawGreatSword')) {
        // Start on the authored pommel pose before either copy of the sword changes visibility.
        captain.mixer.stopAllAction();
        captain.playing.clear();
        captain.currentAction = undefined;
        this.playMotion(captain, 'DrawGreatSword', 0, 0);
        captain.mixer.update(0);
      }
    }
    if (phase === 'battle' && this.cassim && this.mahdi) {
      setCaptainSwordVisibility(this.enemies[0]?.root, 'drawn');
      this.battleScene.enter(this.cassim, this.mahdi, this.enemies);
    }
    if (phase === 'escape') {
      this.escapeShot = 'tracking';
      this.escapeReported = false;
      this.woundDetail = false;
      this.mountFugitives();
    }
  }

  public updateBattle(battle: AmbushBattleState, highlightedTarget: string | null): void {
    this.battleScene.sync(battle, highlightedTarget);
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

  private faceActor(actor: Actor, target: THREE.Vector3, dt: number): void {
    const origin = actor.root.position;
    this.turnActor(actor, Math.atan2(target.x - origin.x, target.z - origin.z), dt);
  }

  private moveCassimInFront(cassim: Actor, mahdi: Actor, dt: number): number {
    if (dt === 0) return 0;
    const companion = mahdi.root.position;
    const origin = cassim.root.position;
    const startX = this.ambushCassimStart.x - companion.x;
    const startZ = this.ambushCassimStart.z - companion.z;
    const startAngle = Math.atan2(startX, startZ);
    const captain = ambushFormation[0];
    const destinationAngle = Math.atan2(
      this.ambushOrigin.x + captain.x - companion.x,
      this.ambushOrigin.z + captain.z - companion.z,
    ) + 0.48;
    const turn = destinationAngle - startAngle;
    const angleDelta = Math.atan2(Math.sin(turn), Math.cos(turn));
    const progress = THREE.MathUtils.smoothstep(this.phaseElapsed, 0.27, cassimCoverEnd);
    const angle = startAngle + progress * angleDelta;
    const radius = THREE.MathUtils.lerp(Math.hypot(startX, startZ), 0.98, progress);
    const x = companion.x + radius * Math.sin(angle);
    const z = companion.z + radius * Math.cos(angle);
    const dx = x - origin.x;
    const dz = z - origin.z;
    const speed = Math.hypot(dx, dz) / dt;
    if (speed > 0) this.placeActorOnGround(cassim, x, z);
    if (speed > 0.1) this.turnActor(cassim, Math.atan2(dx, dz), dt);
    return speed;
  }

  private updateAmbush(cassim: Actor, mahdi: Actor, dt: number): number {
    const captain = this.enemies[0];
    if (!captain) return 0;

    for (const [index, actor] of this.enemies.entries()) {
      const sheathed = actor === captain && (this.phase === 'ambush' || this.speaker === 'Homme d’Al Ras');
      const guard = sheathed && actor.clips.has('GuardSheathed') ? 'GuardSheathed' : 'Guard';
      if (this.phase === 'ambush') {
        const walk = sampleAmbushWalk(ambushFormation[index], this.phaseElapsed);
        this.placeActorOnGround(actor, this.ambushOrigin.x + walk.x, this.ambushOrigin.z + walk.z);
        actor.root.visible = true;
        if (walk.time === 0) actor.root.rotation.y = walk.heading;
        if (walk.time === 1) this.faceActor(actor, this.ambushOrigin, dt);
        const walkMotion = sheathed && actor.clips.has('ApproachSheathed') ? 'ApproachSheathed' : 'Walk';
        this.playMotion(actor, walk.speed > 0.12 ? walkMotion : guard, walk.speed, dt);
        const clip = actor.clips.get(walkMotion);
        const action = clip && actor.mixer.existingAction(clip);
        if (action) {
          action.time = walk.walkPhase * action.getClip().duration;
          action.setEffectiveTimeScale(0);
        }
      } else {
        this.faceActor(actor, cassim.root.position, dt);
        if (actor === captain && this.phase === 'draw-sword') {
          this.playMotion(actor, 'DrawGreatSword', 0, dt);
        } else {
          const talk = actor.clips.has('TalkSheathed') ? 'TalkSheathed' : 'Talk';
          this.playMotion(actor, sheathed ? talk : guard, 0, dt);
        }
      }
      this.alignActorToGround(actor, 1 - Math.exp(-20 * dt));
      actor.mixer.update(dt);
    }

    if (this.phase === 'draw-sword' && !this.drawReported) {
      const action = captain.currentAction;
      const duration = action?.getClip().name === 'DrawGreatSword' ? action.getClip().duration : 0;
      const time = action?.time ?? 0;
      const sword = time >= duration ? 'drawn' : time >= duration * captainSwordReleasePhase ? 'drawing' : 'sheathed';
      setCaptainSwordVisibility(captain.root, sword);
      if (time >= duration && (duration === 0 || this.phaseElapsed >= duration + captainDrawHold)) {
        this.drawReported = true;
        this.events.onSwordDrawn();
      }
    }

    const speed = this.phase === 'ambush' ? this.moveCassimInFront(cassim, mahdi, dt) : 0;
    if (speed <= 0.1) this.faceActor(cassim, captain.root.position, dt);
    this.faceActor(mahdi, captain.root.position, dt);
    if (this.phase === 'ambush' && this.phaseElapsed >= arrivalDuration && !this.ambushReported) {
      this.ambushReported = true;
      this.events.onAmbushArrived();
    }
    return speed;
  }

  private approachMahdi(cassim: Actor, mahdi: Actor, dt: number): number {
    const player = cassim.root.position;
    const companion = mahdi.root.position;
    const dx = companion.x - player.x;
    const dz = companion.z - player.z;
    const distance = Math.hypot(dx, dz);
    const remaining = distance - 0.72;
    this.faceActor(cassim, companion, dt);
    this.faceActor(mahdi, player, dt);
    if (remaining < 0.035 || dt === 0) return 0;

    const step = Math.min(remaining, dt * Math.min(1.65, remaining * 5));
    this.placeActorOnGround(cassim, player.x + dx / distance * step, player.z + dz / distance * step);
    return step / dt;
  }

  private mountFugitives(): void {
    setCaptainSwordVisibility(this.enemies[0]?.root, 'sheathed');
    for (const [index, rider] of this.enemies.entries()) {
      const mount = this.mounts[index];
      const socket = mount?.root.getObjectByName('RiderSocket');
      if (!socket) continue;

      socket.add(rider.root);
      rider.root.position.set(0, 0, 0);
      rider.root.quaternion.identity();
      rider.terrainPivot.quaternion.identity();
      rider.root.visible = true;
      mount.root.visible = true;
      const path = retreatTrack[index];
      mount.root.rotation.y = Math.atan2(path.crossSpeed, -path.speed);
      const weapon = rider.root.getObjectByName('AlRasWeapon');
      if (weapon) weapon.visible = false;
      this.playMotion(rider, 'Ride', 0, 0);
      this.playMotion(mount, mount.clips.has('Trot') ? 'Trot' : 'Run', path.speed, 0);
      const stride = mount.currentAction;
      const ride = rider.currentAction;
      if (stride) stride.time = stride.getClip().duration * index * 0.31;
      if (ride) ride.time = ride.getClip().duration * index * 0.47;
    }
  }

  private updateEscape(dt: number): void {
    const shot = this.phaseElapsed < trackingDuration ? 'tracking'
      : this.phaseElapsed < escapeDuration ? 'distance' : 'wound';
    if (shot !== this.escapeShot) {
      this.escapeShot = shot;
      this.shotElapsed = 0;
      this.cutToShot = true;
      if (shot === 'wound') {
        for (const mount of this.mounts) mount.root.visible = false;
        this.retreatDust.clear();
      }
    }

    if (shot === 'wound') {
      const detail = this.shotElapsed < 0.57;
      if (detail !== this.woundDetail) {
        this.woundDetail = detail;
        this.cutToShot = true;
      }
      if (this.shotElapsed >= 0.075) this.showWound(true);
      if (this.phaseElapsed >= escapeDuration + woundDuration && !this.escapeReported) {
        this.escapeReported = true;
        this.events.onEscapeFinished();
      }
      return;
    }

    for (const [index, mount] of this.mounts.entries()) {
      const path = retreatTrack[index];
      const x = this.ambushOrigin.x + path.x + this.phaseElapsed * path.crossSpeed;
      const z = this.ambushOrigin.z + path.z - this.phaseElapsed * path.speed;
      this.placeActorOnGround(mount, x, z);
      this.alignActorToGround(mount, 1 - Math.exp(-7 * dt));
      this.playMotion(mount, mount.clips.has('Trot') ? 'Trot' : 'Run', path.speed, dt);
      const gait = mount.currentAction;
      const previousTime = gait?.time ?? 0;
      mount.mixer.update(dt);
      if (gait && !this.reduceMotion) {
        const period = gait.getClip().duration;
        if (crossedFootfall(previousTime / period, gait.time / period, hoofContacts)) {
          this.dustOrigin.copy(mount.root.position);
          this.dustOrigin.z += 0.65;
          this.retreatDust.emit(this.dustOrigin, -path.crossSpeed, 1.2, 0.8);
        }
      }
      this.playMotion(this.enemies[index], 'Ride', 0, dt);
      this.enemies[index].mixer.update(dt);
    }
  }

  private setShotAxis(cassim: THREE.Vector3, opposite: THREE.Vector3): void {
    this.shotAxis.subVectors(opposite, cassim).setY(0).normalize();
    this.shotSide.set(-this.shotAxis.z, 0, this.shotAxis.x);
  }

  private frameArrival(cassim: THREE.Vector3, captain: THREE.Vector3, portrait: number): number {
    this.setShotAxis(this.ambushOrigin, captain);
    this.cameraTarget.copy(cassim).lerp(captain, 0.53);
    this.cameraTarget.y += THREE.MathUtils.lerp(1.16, 0.95, portrait);
    this.cameraPosition.copy(this.cameraTarget)
      .addScaledVector(this.shotSide, -THREE.MathUtils.lerp(3.6, 3.8, portrait))
      .addScaledVector(this.shotAxis, -THREE.MathUtils.lerp(4.55, 7.1, portrait));
    this.cameraPosition.y = this.cameraTarget.y + THREE.MathUtils.lerp(1.55, 1.86, portrait);
    return THREE.MathUtils.lerp(48, 57, portrait);
  }

  private frameSpeaker(
    cassim: THREE.Vector3,
    opposite: THREE.Vector3,
    portrait: number,
    close: boolean,
  ): number {
    this.setShotAxis(cassim, opposite);
    this.shotSide.negate();
    const onCassim = this.speaker === 'Cassim';
    const speaker = onCassim ? cassim : opposite;
    const lookDirection = onCassim ? 1 : -1;
    const dolly = this.reduceMotion ? 0 : THREE.MathUtils.smoothstep(this.shotElapsed, 0, close ? 2 : 2.7);
    const distance = close ? 2.18 - 0.18 * dolly : 3.05 - 0.28 * dolly;
    const lateral = close ? 1.34 : 1.12;
    const eyeHeight = close ? (onCassim ? 1.4 : 1.11) : 1.45;

    // Both angles keep the lens on the same side of the line of sight.
    this.cameraPosition.copy(speaker)
      .addScaledVector(this.shotSide, lateral + portrait * 0.18)
      .addScaledVector(this.shotAxis, lookDirection * distance);
    this.cameraPosition.y += eyeHeight + 0.13;
    this.cameraTarget.copy(speaker);
    this.cameraTarget.y += eyeHeight - THREE.MathUtils.lerp(0.2, 0.02, portrait);
    let horizontalLead = (onCassim ? 1 : -1) * THREE.MathUtils.lerp(0.30, 0.065, portrait);
    if (close && !onCassim) horizontalLead += 0.29 * portrait;
    if (!close && onCassim) horizontalLead -= 0.20 * portrait;
    this.cameraRight.set(this.cameraPosition.z - speaker.z, 0, speaker.x - this.cameraPosition.x).normalize();
    this.cameraTarget.addScaledVector(this.cameraRight, horizontalLead);
    return THREE.MathUtils.lerp(close ? 37 : 40, close ? 49 : 51, portrait);
  }

  private frameCaptainSword(captain: Actor, portrait: number, approaching: boolean): number {
    // The scabbard is on the character's right, which is local −X on this rig.
    this.shotAxis.set(0, 0, 1).applyAxisAngle(up, captain.root.rotation.y);
    this.shotSide.set(-this.shotAxis.z, 0, this.shotAxis.x);
    this.cameraPosition.copy(captain.root.position)
      .addScaledVector(this.shotAxis, THREE.MathUtils.lerp(approaching ? 1.9 : 2.65, 3.40, portrait))
      .addScaledVector(this.shotSide, approaching ? 2.45 : 1.55);
    this.cameraPosition.y += approaching ? 1.50 : 1.45;
    this.cameraTarget.copy(captain.root.position).addScaledVector(this.shotSide, 0.18);
    this.cameraTarget.y += approaching ? 1.00 : 1.08;
    return THREE.MathUtils.lerp(approaching ? 44 : 42, 48, portrait);
  }

  private frameEscape(portrait: number): number {
    const captain = this.mounts[0].root.position;
    const henchman = this.mounts[1].root.position;
    this.cameraTarget.copy(captain).lerp(henchman, 0.5);
    this.cameraTarget.y += 1.52;
    if (this.escapeShot === 'tracking') {
      const depth = THREE.MathUtils.lerp(5.15, 9.5, portrait);
      const side = THREE.MathUtils.lerp(3.8, 2.4, portrait);
      this.cameraPosition.copy(this.cameraTarget);
      this.cameraPosition.x += side;
      this.cameraPosition.y += 0.18;
      this.cameraPosition.z += depth;
      if (this.reduceMotion) this.cameraPosition.z += this.phaseElapsed * 5.16;
      return THREE.MathUtils.lerp(43, 50, portrait);
    }
    this.cameraPosition.copy(this.ambushOrigin);
    this.cameraPosition.x += 1.42;
    this.cameraPosition.y += 1.82;
    this.cameraPosition.z -= 0.1;
    return THREE.MathUtils.lerp(47, 53, portrait);
  }

  private frameWound(mahdi: Actor, portrait: number): number {
    const heading = mahdi.root.rotation.y;
    const lean = THREE.MathUtils.smoothstep(this.shotElapsed, 0, 0.57);
    this.shotAxis.set(-0.10, 0.93 - 0.085 * lean, 0.12).applyAxisAngle(up, heading);
    this.shotSide.set(-0.49, 1.04, 0.93 + 0.14 * portrait).applyAxisAngle(up, heading);
    this.cameraTarget.copy(mahdi.root.position).add(this.shotAxis);
    this.cameraPosition.copy(mahdi.root.position).add(this.shotSide);
    return THREE.MathUtils.lerp(38, 45, portrait);
  }

  private updateCamera(cassim: Actor, mahdi: Actor, dt: number): void {
    const player = cassim.root.position;
    const companion = mahdi.root.position;
    const portrait = THREE.MathUtils.clamp((1 - this.camera.aspect) / 0.55, 0, 1);
    const captain = this.enemies[0];
    let fieldOfView = THREE.MathUtils.lerp(51, 60, portrait);

    if (this.phase === 'exploring') {
      const x = player.x + this.velocity.x * 0.05;
      const z = player.z + this.velocity.z * 0.05;
      this.cameraPosition.set(x, player.y + 2.85, z + 4.9);
      this.cameraTarget.set(x, player.y + 1.13, z - 1.55);
    } else if (this.phase === 'ambush' && captain) {
      if (!this.reduceMotion && this.phaseElapsed >= captainApproachCut) {
        if (this.phaseElapsed - dt < captainApproachCut) this.cutToShot = true;
        fieldOfView = this.frameCaptainSword(captain, portrait, true);
      } else {
        fieldOfView = this.frameArrival(player, captain.root.position, portrait);
      }
    } else if (captain && (this.phase === 'draw-sword' || this.phase === 'confrontation' && this.speaker === 'Homme d’Al Ras')) {
      fieldOfView = this.frameCaptainSword(captain, portrait, false);
    } else if (this.phase === 'confrontation' && captain) {
      fieldOfView = this.frameSpeaker(player, captain.root.position, portrait, false);
    } else if (this.phase === 'escape' && this.escapeShot !== 'wound') {
      fieldOfView = this.frameEscape(portrait);
    } else if (this.phase === 'escape' && this.woundDetail) {
      fieldOfView = this.frameWound(mahdi, portrait);
    } else if (this.phase === 'aftermath' || this.phase === 'escape') {
      fieldOfView = this.frameSpeaker(player, companion, portrait, true);
    } else {
      this.setShotAxis(player, companion);
      const side = this.shotSide.x < 0 ? -1 : 1;
      this.cameraTarget.copy(player).lerp(companion, 0.5);
      this.cameraTarget.y += THREE.MathUtils.lerp(0.95, 0.42, portrait);
      const framing = 4.2 / Math.min(1, this.camera.aspect + 0.25) + portrait * 0.35;
      this.cameraPosition.copy(this.cameraTarget).addScaledVector(this.shotSide, side * framing);
      this.cameraPosition.y += THREE.MathUtils.lerp(0.9, 1.45, portrait);
      this.cameraPosition.z += 0.6;
    }

    const blend = this.cutToShot ? 1 : 1 - Math.exp(-9 * dt);
    this.cutToShot = false;
    this.camera.position.lerp(this.cameraPosition, blend);
    this.cameraAim.lerp(this.cameraTarget, blend);
    this.camera.lookAt(this.cameraAim);
    const fov = THREE.MathUtils.lerp(this.camera.fov, fieldOfView, blend);
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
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
    const frameDelta = Math.min(this.clock.getDelta(), 0.16);
    const dt = this.phase === 'exploring' ? Math.min(frameDelta, 0.05) : frameDelta;
    if (this.phase !== 'ambush' || this.ambushAssets === 'ready') this.phaseElapsed += frameDelta;
    this.shotElapsed += frameDelta;
    this.retreatDust.update(frameDelta, this.container.clientHeight * this.renderer.getPixelRatio());
    if (this.phase === 'battle') {
      this.battleScene.update(frameDelta);
      this.renderer.render(this.scene, this.camera);
      return;
    }
    if (this.cassim && this.mahdi) {
      const duringAmbush = this.phase === 'ambush' || this.phase === 'confrontation' || this.phase === 'draw-sword';
      const afterBattle = this.phase === 'aftermath' || this.phase === 'complete';
      if (this.phase === 'escape') this.updateEscape(dt);
      const woundReveal = this.phase === 'escape' && this.escapeShot === 'wound';
      let speed = 0;
      if (this.phase === 'exploring') speed = this.updateMovement(this.cassim, this.mahdi, dt);
      if (duringAmbush) speed = this.updateAmbush(this.cassim, this.mahdi, dt);
      if (afterBattle || woundReveal && this.shotElapsed >= 0.35) speed = this.approachMahdi(this.cassim, this.mahdi, dt);
      if (this.phase === 'dialogue') {
        this.faceActor(this.cassim, this.mahdi.root.position, dt);
        this.faceActor(this.mahdi, this.cassim.root.position, dt);
      }
      this.gait = gaitAtSpeed(speed, this.gait);
      this.updateCassimAnimation(this.cassim, speed, dt);
      let mahdiMotion: ActorMotion = this.speaker === 'Mahdi' ? 'Talk' : 'Idle';
      if (afterBattle) mahdiMotion = 'Poisoned';
      if (woundReveal) mahdiMotion = this.mahdi.clips.has('Wound') ? 'Wound' : 'Poisoned';
      if (this.phase === 'confrontation' && this.speaker === 'Cassim') {
        mahdiMotion = this.mahdi.clips.has('Cover') ? 'Cover' : 'Guard';
      }
      this.playMotion(this.mahdi, mahdiMotion, 0, dt);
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
    for (const enemy of this.enemies) enemy.mixer.stopAllAction();
    for (const mount of this.mounts) mount.mixer.stopAllAction();
    this.retreatDust.dispose();
    this.battleScene.dispose();
    disposeModel(this.scene);
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.waypoint.remove();
  }
}
