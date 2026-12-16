import * as THREE from 'three';
import { addInkOutline, createCelMaterial } from './celShader';

interface CharacterRig {
  root: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
}

export class DesertScene {
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private container: HTMLElement;
  private animationFrameId: number | null = null;
  private clock = new THREE.Clock();
  private keys = new Set<string>();
  private character: CharacterRig;
  private riftMesh: THREE.Mesh;
  private embers: THREE.Points;
  private walkTime = 0;

  constructor(container: HTMLElement) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x161b33);
    this.scene.fog = new THREE.FogExp2(0x1b213c, 0.018);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 200);
    this.camera.position.set(0, 4.5, 8);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.setupLights();
    this.buildEnvironment();
    this.riftMesh = this.buildSkyRift();
    this.embers = this.buildEmbers();
    this.character = this.buildCassim();

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    this.animate();
  }

  private setupLights(): void {
    const hemi = new THREE.HemisphereLight(0x8ea8ff, 0x7a5130, 0.75);
    this.scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xffcf8b, 1.8);
    dirLight.position.set(14, 22, 10);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(1024, 1024);
    dirLight.shadow.camera.near = 1;
    dirLight.shadow.camera.far = 70;
    const d = 22;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    this.scene.add(dirLight);
  }

  private getTerrainHeight(x: number, z: number): number {
    const dist = Math.hypot(x, z);
    // PlaneGeometry is rotated -PI/2 around X, so local +Y maps to world -Z
    return dist > 6 ? Math.sin(x * 0.15) * Math.cos(-z * 0.15) * 0.85 : 0;
  }

  private buildEnvironment(): void {
    // Sandstone desert floor
    const groundGeo = new THREE.PlaneGeometry(140, 140, 32, 32);
    const pos = groundGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      pos.setZ(i, this.getTerrainHeight(x, -y));
    }
    groundGeo.computeVertexNormals();

    const groundMat = createCelMaterial(0xc89a64);
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Stylized Arabian sandstone arches along the route
    const archPositions = [
      { x: 0, z: -10 },
      { x: 0, z: -24 },
      { x: -12, z: -16 },
    ];
    for (const p of archPositions) {
      this.createSandstoneArch(p.x, p.z);
    }

    // Scattered sandstone rocks
    const rockGeo = new THREE.DodecahedronGeometry(0.9, 0);
    const rockMat = createCelMaterial(0x9a6d45);
    const rockCoords = [
      [-6, -4],
      [7, -7],
      [-9, -14],
      [10, -18],
      [5, 4],
    ];
    for (const [rx, rz] of rockCoords) {
      const rock = new THREE.Mesh(rockGeo, rockMat);
      const groundY = this.getTerrainHeight(rx, rz);
      rock.position.set(rx, groundY + 0.28, rz);
      rock.rotation.set(rx * 0.3, rz * 0.5, 0);
      rock.scale.set(1.2, 0.8, 1.0);
      rock.castShadow = true;
      rock.receiveShadow = true;
      addInkOutline(rock, 1.05);
      this.scene.add(rock);
    }
  }

  private createSandstoneArch(x: number, z: number): void {
    const group = new THREE.Group();
    const baseY = this.getTerrainHeight(x, z);
    group.position.set(x, baseY - 0.35, z);

    const stoneMat = createCelMaterial(0xd9b382);
    const pillarGeo = new THREE.BoxGeometry(1.1, 4.4, 1.1);

    const leftPillar = new THREE.Mesh(pillarGeo, stoneMat);
    leftPillar.position.set(-2.6, 2.2, 0);
    leftPillar.castShadow = true;
    leftPillar.receiveShadow = true;
    addInkOutline(leftPillar, 1.03);

    const rightPillar = new THREE.Mesh(pillarGeo, stoneMat);
    rightPillar.position.set(2.6, 2.2, 0);
    rightPillar.castShadow = true;
    rightPillar.receiveShadow = true;
    addInkOutline(rightPillar, 1.03);

    const lintelGeo = new THREE.BoxGeometry(6.8, 1.0, 1.3);
    const lintel = new THREE.Mesh(lintelGeo, stoneMat);
    lintel.position.set(0, 4.8, 0);
    lintel.castShadow = true;
    addInkOutline(lintel, 1.03);

    // Warm brass lantern hanging in the center
    const lanternGeo = new THREE.OctahedronGeometry(0.28, 0);
    const lanternMat = createCelMaterial(0xffcf6e, 0xffaa33);
    const lantern = new THREE.Mesh(lanternGeo, lanternMat);
    lantern.position.set(0, 3.9, 0);

    const lanternLight = new THREE.PointLight(0xffa940, 2.5, 10);
    lanternLight.position.set(0, 3.8, 0);

    group.add(leftPillar, rightPillar, lintel, lantern, lanternLight);
    this.scene.add(group);
  }

  private buildSkyRift(): THREE.Mesh {
    const riftGeo = new THREE.TorusGeometry(4.5, 0.35, 8, 24);
    const riftMat = new THREE.MeshBasicMaterial({
      color: 0xff8c42,
      wireframe: false,
    });
    const rift = new THREE.Mesh(riftGeo, riftMat);
    rift.position.set(0, 18, -48);
    rift.rotation.set(0.3, 0.2, 0.4);
    rift.scale.set(2.2, 0.65, 1);

    const innerGeo = new THREE.PlaneGeometry(16, 4.5);
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0x3b1e54,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    const inner = new THREE.Mesh(innerGeo, innerMat);
    rift.add(inner);

    this.scene.add(rift);
    return rift;
  }

  private buildEmbers(): THREE.Points {
    const count = 90;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 40;
      positions[i * 3 + 1] = Math.random() * 8 + 0.5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 40;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffc86b,
      size: 0.14,
      transparent: true,
      opacity: 0.8,
    });
    const points = new THREE.Points(geo, mat);
    this.scene.add(points);
    return points;
  }

  private buildCassim(): CharacterRig {
    const root = new THREE.Group();

    const tunicMat = createCelMaterial(0x2d4f8a);
    const sashMat = createCelMaterial(0xa83232);
    const skinMat = createCelMaterial(0xd99b72);
    const hairMat = createCelMaterial(0x1e1a24);
    const bootMat = createCelMaterial(0x4a3222);

    // Torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.85, 0.36), tunicMat);
    torso.position.y = 1.25;
    torso.castShadow = true;
    addInkOutline(torso, 1.06);

    // Red sash
    const sash = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 0.38), sashMat);
    sash.position.y = 0.9;
    addInkOutline(sash, 1.05);

    // Head + Hair
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.48, 0.46), skinMat);
    head.position.y = 1.96;
    head.castShadow = true;
    addInkOutline(head, 1.06);

    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.24, 0.52), hairMat);
    hair.position.y = 2.16;
    addInkOutline(hair, 1.04);

    // Legs
    const legGeo = new THREE.BoxGeometry(0.24, 0.72, 0.26);
    const leftLeg = new THREE.Mesh(legGeo, bootMat);
    leftLeg.position.set(-0.18, 0.42, 0);
    leftLeg.castShadow = true;
    addInkOutline(leftLeg, 1.06);

    const rightLeg = new THREE.Mesh(legGeo, bootMat);
    rightLeg.position.set(0.18, 0.42, 0);
    rightLeg.castShadow = true;
    addInkOutline(rightLeg, 1.06);

    // Arms + Calame in left hand
    const armGeo = new THREE.BoxGeometry(0.2, 0.68, 0.2);
    const leftArm = new THREE.Mesh(armGeo, skinMat);
    leftArm.position.set(-0.46, 1.25, 0);
    leftArm.castShadow = true;
    addInkOutline(leftArm, 1.06);

    const calame = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.03, 0.55, 6),
      createCelMaterial(0x7cc6ff, 0x3b9eff)
    );
    calame.position.set(0, -0.35, 0.18);
    calame.rotation.x = Math.PI / 2.5;
    leftArm.add(calame);

    const rightArm = new THREE.Mesh(armGeo, skinMat);
    rightArm.position.set(0.46, 1.25, 0);
    rightArm.castShadow = true;
    addInkOutline(rightArm, 1.06);

    root.add(torso, sash, head, hair, leftLeg, rightLeg, leftArm, rightArm);
    this.scene.add(root);

    return { root, leftLeg, rightLeg, leftArm, rightArm };
  }

  private handleResize = (): void => {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.keys.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private updateMovement(dt: number): void {
    let moveX = 0;
    let moveZ = 0;

    // Support both QWERTY (W/A/S/D), AZERTY (Z/Q/S/D), and Arrow keys
    if (this.keys.has('KeyW') || this.keys.has('KeyZ') || this.keys.has('ArrowUp')) moveZ -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ += 1;
    if (this.keys.has('KeyA') || this.keys.has('KeyQ') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;

    const isMoving = moveX !== 0 || moveZ !== 0;
    if (isMoving) {
      const len = Math.hypot(moveX, moveZ);
      moveX /= len;
      moveZ /= len;

      const speed = 6.2;
      this.character.root.position.x = THREE.MathUtils.clamp(
        this.character.root.position.x + moveX * speed * dt,
        -28,
        28
      );
      this.character.root.position.z = THREE.MathUtils.clamp(
        this.character.root.position.z + moveZ * speed * dt,
        -35,
        25
      );

      const targetAngle = Math.atan2(moveX, moveZ);
      this.character.root.rotation.y = targetAngle;

      this.walkTime += dt * 10;
      const swing = Math.sin(this.walkTime) * 0.55;
      this.character.leftLeg.rotation.x = swing;
      this.character.rightLeg.rotation.x = -swing;
      this.character.leftArm.rotation.x = -swing * 0.7;
      this.character.rightArm.rotation.x = swing * 0.7;
    } else {
      this.character.leftLeg.rotation.x *= 0.85;
      this.character.rightLeg.rotation.x *= 0.85;
      this.character.leftArm.rotation.x *= 0.85;
      this.character.rightArm.rotation.x *= 0.85;
    }

    // Smooth third-person follow camera
    const targetCamPos = new THREE.Vector3(
      this.character.root.position.x,
      this.character.root.position.y + 4.2,
      this.character.root.position.z + 7.5
    );
    this.camera.position.lerp(targetCamPos, Math.min(1, dt * 6));
    this.camera.lookAt(
      this.character.root.position.x,
      this.character.root.position.y + 1.4,
      this.character.root.position.z - 1.0
    );
  }

  private animate = (): void => {
    this.animationFrameId = requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.05);

    this.updateMovement(dt);

    // Subtle dimensional rift pulse and floating embers
    const elapsed = this.clock.elapsedTime;
    this.riftMesh.rotation.z = 0.4 + Math.sin(elapsed * 0.8) * 0.05;
    this.embers.rotation.y += dt * 0.05;

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
    }
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
