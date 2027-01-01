import type { MouthPose } from '../core/voice';
import { smoothCamelRun } from './animation/CamelGait';
import { BalaExplorationPhase } from './BalaExplorationPhase';
import type { MovementVector } from '../core/exploration/locomotion';
import { CharacterAnimator, motionProfiles } from './animation/CharacterAnimator';
import * as THREE from 'three';
import { clone as cloneRig } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { AmbushBattleState } from '../core/battle/ambush';
import type { Gait } from '../core/exploration/locomotion';
import type { OpeningState, Scene11Beat, Scene12Beat } from '../core/exploration/opening';
import { BalaCinematicProps } from './BalaCinematicProps';
import { BalaOpeningScene, setCaptainSwordVisibility, type OpeningSound } from './BalaOpeningScene';
import { BalaBattleScene, cassimAttackContactPhase, type BattleHudAnchors, type WeaponCue, type WeaponWeight } from './BalaBattleScene';
import { SandDust } from './SandDust';
import { BalaWoundActing } from './BalaWoundActing';
import { BalaWoundJourney } from './BalaWoundJourney';
import { BalaWoundRetreat } from './BalaWoundRetreat';
import { BalaWoundScene } from './BalaWoundScene';
import { balaGate, buildBalaSkyline } from './BalaSkyline';
import { buildBalaVistaTerrain } from './BalaVistaTerrain';
import { disposeModel, loadCelModel, loadEnvironment, type LoadedModel } from './modelLoader';
import { DjinnsPostPipeline } from './rendering/DjinnsPostPipeline';

export type SceneStatus = 'loading' | 'ready' | 'error';
export type { BattleHudAnchors } from './BalaBattleScene';
export { setCaptainSwordVisibility } from './BalaOpeningScene';
type ScenePhase = OpeningState['phase'];
export type ActorMotion = Gait | 'Talk' | 'Guard' | 'Wound' | 'Poisoned' | 'Cover' | 'Support' | 'Ride' | 'Trot'
  | 'ApproachSheathed' | 'GuardSheathed' | 'TalkSheathed' | 'DrawGreatSword' | 'BattleRetreat';

interface SceneEvents {
  onMilestone: (near: boolean) => void;
  onRoadFinished: (intro: boolean) => void;
  onStatus: (status: SceneStatus) => void;
  onFootstep: (intensity: number) => void;
  onWeapon: (cue: WeaponCue, weight: WeaponWeight, actorId?: string) => void;
  voicePose: () => MouthPose | null | undefined;
  onOpeningSound: (cue: OpeningSound, intensity: number) => void;
  onCinematicBeatFinished: (beat: Scene11Beat) => void;
  onAftermathBeatFinished: (beat: Scene12Beat) => void;
  onBattleImpact: (sequence: number) => void;
  onBattleBeatComplete: (sequence: number) => void;
  onBattleHudAnchors?: (anchors: BattleHudAnchors | null) => void;
}

export interface Actor {
  root: THREE.Group;
  terrainPivot: THREE.Group;
  terrainNormal: THREE.Vector3;
  animator: CharacterAnimator;
  clips: Map<string, THREE.AnimationClip>;
  attackContact?: THREE.Object3D;
  abilityContact?: { marker: THREE.Object3D; phase: number };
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

const up = new THREE.Vector3(0, 1, 0);

export class DesertScene {
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private postPipeline: DjinnsPostPipeline;
  private animationFrameId = 0;
  private clock = new THREE.Timer();
  private compactRendering = window.matchMedia('(pointer: coarse)').matches;
  private resizeObserver: ResizeObserver;
  private raycaster = new THREE.Raycaster();
  private terrainNormalMatrix = new THREE.Matrix3();
  private localTerrainNormal = new THREE.Vector3();
  private terrainTilt = new THREE.Quaternion();
  private ground: THREE.Mesh | null = null;
  private cassim: Actor | null = null;
  private mahdi: Actor | null = null;
  private enemies: Actor[] = [];
  private mounts: Actor[] = [];
  private ambushAssets: SceneStatus = 'loading';
  private battleScene: BalaBattleScene;
  private campMarks: { actor: Actor; x: number; z: number; heading: number }[] = [];
  private retreatDust = new SandDust(this.scene);
  private reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private exploration?: BalaExplorationPhase;
  private movement = { x: 0, z: 0 };
  private paused = false;
  private cinematicBeat: Scene11Beat = 'halt';
  private environment: THREE.Group | null = null;
  private camelModel: LoadedModel | null = null;
  private cinematicProps: BalaCinematicProps | null = null;
  private opening: BalaOpeningScene | null = null;
  private aftermath: BalaWoundScene | null = null;
  private aftermathCovered = false;
  private disposed = false;

  constructor(
    private container: HTMLElement,
    private events: SceneEvents,
    private phase: ScenePhase,
  ) {
    // Long-range aerial perspective beyond the sunlit dust volume.
    this.scene.fog = new THREE.FogExp2(0xe4c3b0, 0.006);
    this.camera = new THREE.PerspectiveCamera(51, 1, 0.1, 3500);
    this.camera.focus = 0;
    this.camera.position.set(0, 2.85, 6.4);
    this.battleScene = new BalaBattleScene(
      this.camera,
      this.scene,
      (actor, x, z) => this.placeActorOnGround(actor, x, z),
      {
        onImpact: events.onBattleImpact,
        onWeapon: events.onWeapon,
        onComplete: events.onBattleBeatComplete,
        onFootstep: events.onFootstep,
        onHudAnchors: events.onBattleHudAnchors,
      },
    );

    // Only the scene target needs MSAA. The canvas receives a fullscreen triangle.
    this.renderer = new THREE.WebGLRenderer({ antialias: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.compactRendering ? 1.5 : 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.container.appendChild(this.renderer.domElement);
    const sun = this.setupLights();
    this.postPipeline = new DjinnsPostPipeline(this.renderer, this.scene, this.camera, {
      sun,
      mirageStrength: 0.32,
      localHeat: this.battleScene.localHeat,
      compactRendering: this.compactRendering,
      reducedMotion: this.reduceMotion,
    });

    this.addSky(sun);
    this.handleResize();
    void this.loadAssets();
    void this.loadAmbushActors();

    this.resizeObserver = new ResizeObserver(this.handleResize);
    this.resizeObserver.observe(this.container);
    this.animate();
  }

  private setupLights(): THREE.DirectionalLight {
    // Warm-lavender sky hemisphere fill + terracotta sand bounce avoids greenish shadow tint on dunes.
    this.scene.add(new THREE.HemisphereLight(0xa6c8ff, 0xffb779, 1.32));

    const sun = new THREE.DirectionalLight(0xffe4bd, 3.65);
    sun.position.set(12, 24, 6);
    sun.target.position.set(0, 0, -8);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(this.compactRendering ? 2048 : 4096);
    sun.shadow.camera.left = -32;
    sun.shadow.camera.right = 32;
    sun.shadow.camera.top = 34;
    sun.shadow.camera.bottom = -34;
    sun.shadow.camera.far = 88;
    sun.shadow.radius = 1.65;
    sun.shadow.bias = -0.00012;
    sun.shadow.normalBias = 0.009;
    this.scene.add(sun, sun.target);

    const skyCounterFill = new THREE.DirectionalLight(0xb8ceff, 0.42);
    skyCounterFill.position.set(-12, 8, -14);
    this.scene.add(skyCounterFill);
    return sun;
  }

  private addSky(sun: THREE.DirectionalLight): void {
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        zenith: { value: new THREE.Color(0x184f9d) },
        sunDir: { value: sun.position.clone().sub(sun.target.position).normalize() },
        midSky: { value: new THREE.Color(0x429ee8) },
        horizon: { value: new THREE.Color(0xffdcad) },
        haze: { value: new THREE.Color(0xffe9ba) },
        cloudTint: { value: new THREE.Color(0xf5ecd9) },
      },
      vertexShader: `
        varying vec3 skyPosition;
        void main() {
          skyPosition = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 zenith;
        uniform vec3 sunDir;
        uniform vec3 midSky;
        uniform vec3 horizon;
        uniform vec3 haze;
        uniform vec3 cloudTint;
        varying vec3 skyPosition;
        float cloudNoise(vec2 p) {
          vec2 cell = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          vec4 n = dot(cell, vec2(37.0, 139.0)) + vec4(0., 37., 139., 176.);
          vec4 h = fract(sin(n) * 43758.5453);
          return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
        }
        void main() {
          vec3 direction = normalize(skyPosition - cameraPosition);
          float y = direction.y;
          // Three-stop azure -> clear sky blue -> golden desert horizon gradient
          float lowerBlend = smoothstep(-0.025, 0.18, y);
          float upperBlend = smoothstep(0.16, 0.62, y);
          vec3 skyColor = mix(horizon, midSky, lowerBlend);
          skyColor = mix(skyColor, zenith, upperBlend);

          // Warm solar scattering band toward the eastern desert sun
          float sunDot = max(dot(direction, sunDir), 0.0);
          float sunHalo = pow(sunDot, 5.0) * 0.42 + pow(sunDot, 28.0) * 0.26;
          float horizonBand = (1.0 - smoothstep(0.0, 0.28, max(y, 0.0))) * 0.32;
          skyColor = mix(skyColor, haze, clamp(sunHalo + horizonBand * pow(sunDot, 2.0), 0.0, 0.62));

          // Layered, wind-sheared cloud banks with a bright upper edge.
          vec2 p = direction.xz / (0.13 + max(y, 0.0)) * vec2(1.7, 2.6);
          float mass = cloudNoise(p) * 0.54 + cloudNoise(p * 2.13) * 0.25
            + cloudNoise(p * 4.7) * 0.12 + cloudNoise(p * 9.5) * 0.06 + cloudNoise(p * 19.0) * 0.03;
          float cloud = smoothstep(0.54, 0.66, mass) * smoothstep(0.01, 0.15, y);
          vec3 shade = mix(vec3(0.52, 0.63, 0.78), cloudTint, smoothstep(0.50, 0.78, mass));
          skyColor = mix(skyColor, shade, cloud * 0.86);

          // Keep the sky outside the solar disk below the 0.92 selective HDR bloom threshold
          float peak = max(skyColor.r, max(skyColor.g, skyColor.b));
          if (peak > 0.84) {
            skyColor *= 0.84 / peak;
          }

          skyColor += vec3(1., .86, .61) * (pow(sunDot, 480.) * .45 + 5. * smoothstep(.99982, .99996, sunDot));
          gl_FragColor = vec4(skyColor, 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(3200, 36, 20), material);
    sky.name = 'DesertSkyDome';
    sky.frustumCulled = false;
    sky.renderOrder = -1;
    this.scene.add(sky);
  }

  private async loadAssets(): Promise<void> {
    const [environment, cassim, mahdi] = await Promise.allSettled([
      loadEnvironment('./models/bala-road.glb?v=4'),
      loadCelModel('./models/cassim-mixamo.glb?v=10'),
      loadCelModel('./models/mahdi-mixamo.glb?v=8'),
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
        object.receiveShadow = object === ground || object.name !== 'DesertVegetation';
        object.castShadow = object !== ground;
      }
    });
    this.scene.add(environment.value);
    environment.value.updateMatrixWorld(true);
    this.terrainNormalMatrix.getNormalMatrix(ground.matrixWorld);
    this.scene.add(
      buildBalaVistaTerrain(balaGate, (x, z) => this.groundContact(x, z)?.point.y ?? 0),
      buildBalaSkyline(),
    );

    this.environment = environment.value;
    this.cassim = this.addActor(cassim.value, 0.04, -10.23, 'cassim');
    bindCassimAnimations(this.cassim);
    this.mahdi = this.addActor(mahdi.value, -4.42, -8.14, 'mahdi');
    // The tiny skinned details can be culled using bounds cached in the riding pose.
    // Keep them visible when Mahdi dismounts and turns his head in a close shot.
    for (const name of ['MahdiEyes', 'MahdiGlassRims']) {
      const detail = this.mahdi.root.getObjectByName(name);
      if (detail) detail.frustumCulled = false;
    }
    this.showHeroWeapons(false);
    this.showWound(false);
    this.prepareOpening();
  }

  private async loadAmbushActors(): Promise<void> {
    const [captain, henchman, camel] = await Promise.allSettled([
      loadCelModel('./models/al-ras-leader-mixamo.glb?v=12'),
      loadCelModel('./models/al-ras-axe-mixamo.glb?v=8'),
      loadCelModel('./models/bala-camel.glb?v=4'),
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
      const actor = this.addActor(enemy, 0, 0, enemy === captain.value ? 'leader' : 'axe');
      actor.root.visible = false;
      this.enemies.push(actor);
    }
    setCaptainSwordVisibility(this.enemies[0]?.root, 'sheathed');
    camel.value.root.traverse((object) => {
      if (object instanceof THREE.SkinnedMesh && object.name === 'Dromedary') object.receiveShadow = false;
    });
    camel.value.animations = camel.value.animations.map(clip => clip.name === 'Run' ? smoothCamelRun(clip) : clip);
    this.camelModel = camel.value;
    const secondCamel = { root: cloneRig(camel.value.root) as THREE.Group, animations: camel.value.animations };
    for (const mount of [camel.value, secondCamel]) {
      const actor = this.addActor(mount, 0, 0, 'default');
      actor.root.visible = false;
      this.mounts.push(actor);
    }
    this.ambushAssets = 'ready';
    this.prepareOpening();
  }

  private prepareOpening(): void {
    const { environment, camelModel, cassim, mahdi } = this;
    const [captain, guard] = this.enemies;
    if (this.opening || !environment || !camelModel || !cassim || !mahdi || !captain || !guard
      || this.ambushAssets !== 'ready') return;
    try {
      this.cinematicProps = new BalaCinematicProps(environment, this.scene, camelModel,
        (x, z) => this.groundContact(x, z)?.point.y ?? 0);
      this.opening = new BalaOpeningScene(this.camera, this.cinematicProps, cassim, mahdi, captain, guard, {
        place: (actor, x, z) => {
          this.placeActorOnGround(actor, x, z);
          this.alignActorToGround(actor, 1);
        },
        play: (actor, motion, speed) => this.playMotion(actor, motion, speed),
        sound: this.events.onOpeningSound,
        finish: this.events.onCinematicBeatFinished,
      }, this.reduceMotion);
      if (this.phase === 'intro' || this.phase === 'exploration') {
        this.cinematicProps.update(0, 1, 0);
        this.exploration = new BalaExplorationPhase(this.camera, [cassim, mahdi], (actor, x, z) => {
          this.placeActorOnGround(actor, x, z);
          this.alignActorToGround(actor, 0.35);
        }, this.events.onMilestone, this.events.onRoadFinished, this.events.onFootstep,
        this.phase === 'intro', this.reduceMotion);
        this.exploration.update(0, this.movement, this.phase === 'intro');
      } else if (this.phase === 'battle') {
        // Establish camp marks for the post-battle scene even on a direct launch.
        this.opening.enter('battle-transition');
        this.opening.update(0);
        this.phase = 'cinematic';
        this.updatePhase('battle');
      } else {
        this.opening.enter(this.cinematicBeat);
        this.container.dataset.shot = this.opening.update(0);
      }
      this.events.onStatus('ready');
    } catch (error) {
      this.opening = null;
      console.error('Impossible de préparer la cinématique de Bala', error);
      this.events.onStatus('error');
    }
  }

  private addActor(model: LoadedModel, x: number, z: number, profile: keyof typeof motionProfiles): Actor {
    const root = new THREE.Group();
    const terrainPivot = new THREE.Group();
    terrainPivot.add(model.root);
    root.add(terrainPivot);
    this.scene.add(root);
    const clips = new Map(model.animations.map(clip => [clip.name, clip]));
    const actor: Actor = {
      root,
      terrainPivot,
      terrainNormal: up.clone(),
      clips,
      animator: new CharacterAnimator(model.root, clips, root, this.ground ?? undefined, motionProfiles[profile]),
    };
    this.placeActorOnGround(actor, x, z);
    this.alignActorToGround(actor, 1);
    this.playMotion(actor, 'Idle', 0);
    actor.animator.update(0);
    return actor;
  }

  private playMotion(actor: Actor, motion: ActorMotion, speed: number): void {
    actor.animator.play('cinematic', motion, {
      once: ['Talk', 'Cover', 'Support', 'Wound', 'TalkSheathed', 'DrawGreatSword'].includes(motion),
      rate: motion === 'Walk' || motion === 'Run' ? actor.animator.gaitRate(motion, speed) : 1,
      fade: motion === 'Idle' ? 0.24 : 0.16,
    });
  }

  private groundContact(x: number, z: number) {
    if (!this.ground) return undefined;
    this.raycaster.ray.origin.set(x, 30, z);
    this.raycaster.ray.direction.set(0, -1, 0);
    return this.raycaster.intersectObject(this.ground, false)[0];
  }

  private placeActorOnGround(actor: Actor, x: number, z: number): void {
    const contact = this.groundContact(x, z);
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
    // Supersample fine hair, foliage and animated ink on 1x desktop displays.
    // Avoid oversizing all HDR targets on high-DPI and ultrawide monitors.
    const native = Math.min(window.devicePixelRatio, this.compactRendering ? 1.5 : 2);
    const pixelRatio = this.compactRendering ? native
      : Math.max(1, Math.min(Math.max(1.5, native), Math.sqrt(5_000_000 / (width * height))));
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height);
    this.postPipeline.setSize(width, height, pixelRatio);
  };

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

  public releaseLookout() {
    if (this.phase === 'intro') this.exploration?.releaseLookout();
  }

  public move(target: MovementVector) {
    this.movement = target;
  }

  public checkpoint() { return this.exploration?.checkpoint(); }

  public restoreCheckpoint(point: MovementVector) { this.exploration?.restore(point); }

  public pauseExploration(paused: boolean) {
    this.paused = paused;
    this.move({ x: 0, z: 0 });
  }

  public updatePhase(phase: ScenePhase, beat?: Scene11Beat, aftermathBeat?: Scene12Beat, aftermathCovered = false): void {
    this.aftermathCovered = aftermathCovered;
    if (phase === 'cinematic') {
      if (this.exploration) {
        this.exploration.leave();
        this.exploration = undefined;
      }
      this.phase = phase;
      if (beat && beat !== this.cinematicBeat) {
        this.cinematicBeat = beat;
        this.opening?.enter(beat);
      }
      return;
    }

    if (phase === this.phase) {
      if (phase === 'aftermath' && aftermathBeat) this.aftermath?.enter(aftermathBeat);
      return;
    }

    if (this.phase === 'cinematic') {
      this.camera.focus = 0;
      delete this.container.dataset.shot;
      this.opening?.leave();
      if (this.cassim && this.mahdi) {
        this.campMarks = [this.cassim, this.mahdi].map((actor) => ({
          actor, x: actor.root.position.x, z: actor.root.position.z, heading: actor.root.rotation.y,
        }));
      }
    }
    if (this.phase === 'battle') this.battleScene.leave();
    this.phase = phase;

    if (phase === 'battle') {
      if (this.cinematicProps) this.cinematicProps.root.visible = false;
      setCaptainSwordVisibility(this.enemies[0]?.root, 'drawn');
      this.battleScene.enter(this.cassim, this.mahdi, this.enemies);
    }
    if (phase === 'aftermath') {
      this.showHeroWeapons(false);
      this.startAftermath();
      if (aftermathBeat) this.aftermath?.enter(aftermathBeat);
    }
  }

  private startAftermath(): void {
    const { cassim, mahdi, cinematicProps, opening } = this;
    if (!cassim || !mahdi || !cinematicProps || !opening) return;
    const place = (actor: Actor, x: number, z: number) => {
      this.placeActorOnGround(actor, x, z);
      this.alignActorToGround(actor, 1);
    };
    for (const { actor, x, z, heading } of this.campMarks) {
      actor.root.rotation.y = heading;
      place(actor, x, z);
    }
    cinematicProps.root.visible = true;

    const play = (actor: Actor, motion: ActorMotion, speed: number) => this.playMotion(actor, motion, speed);
    const sound = this.events.onOpeningSound;
    const groundActing = new BalaWoundActing(cassim, mahdi, {
      place, footstep: this.events.onFootstep, sound: (cue) => sound(cue, 0.8),
      heightAt: (x, z) => this.groundContact(x, z)?.point.y ?? 0,
    });
    const journey = new BalaWoundJourney(cinematicProps, cassim, mahdi, { play, sound });
    const retreat = new BalaWoundRetreat({
      scene: this.scene, fugitives: this.enemies, mounts: this.mounts, mahdi, purse: opening.coinPurse,
      place, play, sound, dust: (origin, strength) => {
        if (!this.reduceMotion) this.retreatDust.emit(origin, 0.15, 1.15, strength);
      },
    });
    this.aftermath = new BalaWoundScene(this.camera, cassim, mahdi, groundActing, retreat, journey,
      this.events.onAftermathBeatFinished, this.reduceMotion);
    this.container.dataset.shot = this.aftermath.update(0);
  }

  public updateBattle(battle: AmbushBattleState, highlightedTarget: string | null): void {
    // On a hard cut, present the new camera and its HUD anchors in the
    // same paint as React's command menu, without advancing simulation.
    if (this.battleScene.sync(battle, highlightedTarget) === 'cut') {
      this.battleScene.update(0);
      this.postPipeline.render(0);
    }
  }

  private animate = (): void => {
    this.animationFrameId = requestAnimationFrame(this.animate);
    this.clock.update();
    const dt = Math.min(this.clock.getDelta(), 0.16);
    if (this.exploration && (this.phase === 'intro' || this.phase === 'exploration')) {
      if (this.paused) return;
      this.cinematicProps?.update(dt, 1, 0);
      this.exploration.update(dt, this.movement, this.phase === 'intro');
    } else if (this.phase === 'cinematic') {
      if (this.opening) this.container.dataset.shot = this.opening.update(dt, this.events.voicePose());
    } else if (this.phase === 'battle') {
      this.battleScene.update(dt);
    } else if (this.phase === 'aftermath' && this.aftermath) {
      this.retreatDust.update(dt, this.container.clientHeight * this.renderer.getPixelRatio());
      this.container.dataset.shot = this.aftermath.update(this.aftermathCovered ? 0 : dt, this.events.voicePose());
    }
    this.postPipeline.render(dt);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.animationFrameId);
    this.resizeObserver.disconnect();
    this.cinematicProps?.dispose();
    this.cassim?.animator.reset();
    this.mahdi?.animator.reset();
    for (const enemy of this.enemies) enemy.animator.reset();
    for (const mount of this.mounts) mount.animator.reset();
    this.retreatDust.dispose();
    this.battleScene.dispose();
    disposeModel(this.scene);
    this.postPipeline.dispose();
    this.clock.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
