import * as THREE from 'three';
import { clone as cloneRig } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { describe, expect, it } from 'vitest';
import { addInkOutline, createCelMaterial } from '../celShader';
import { convertObjectToCelShading } from '../modelLoader';
import {
  DjinnsCelMaterial,
  createDjinnsCelMaterial,
  setActorFocusGlow,
} from './DjinnsCelMaterial';
import { DjinnsCreaseAoPass, DjinnsPostPipeline } from './DjinnsPostPipeline';
import {
  CelOutlineMaterial,
  CelOutlineMesh,
  CelOutlineSkinnedMesh,
  attachCelOutline,
  computeSmoothNormals,
} from './SkinnedOutline';

function createMockRenderer(width = 1280, height = 720, pixelRatio = 1): THREE.WebGLRenderer {
  const viewport = new THREE.Vector4(0, 0, width * pixelRatio, height * pixelRatio);
  return {
    getPixelRatio: () => pixelRatio,
    getSize: (target: THREE.Vector2) => target.set(width, height),
    getCurrentViewport: (target: THREE.Vector4) => target.copy(viewport),
  } as unknown as THREE.WebGLRenderer;
}

function createRiggedMesh(boneNames: string[], meshName = 'HeroMesh'): {
  root: THREE.Group;
  skinned: THREE.SkinnedMesh;
  bones: THREE.Bone[];
} {
  const root = new THREE.Group();
  const geometry = new THREE.BoxGeometry(0.4, 1.6, 0.3);
  const count = geometry.getAttribute('position').count;
  const skinIndices = new Float32Array(count * 4);
  const skinWeights = new Float32Array(count * 4);
  for (let i = 0; i < count; i += 1) {
    skinWeights[i * 4] = 1;
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

  const bones: THREE.Bone[] = [];
  let parent: THREE.Object3D = root;
  for (let i = 0; i < boneNames.length; i += 1) {
    const bone = new THREE.Bone();
    bone.name = boneNames[i];
    bone.position.set(0, i === 0 ? 0.9 : 0.3, 0);
    parent.add(bone);
    bones.push(bone);
    parent = bone;
  }

  const skinned = new THREE.SkinnedMesh(
    geometry,
    new THREE.MeshStandardMaterial({ color: 0x305080, roughness: 0.65, metalness: 0.1 }),
  );
  skinned.name = meshName;
  root.add(skinned);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  skinned.bind(skeleton);
  return { root, skinned, bones };
}

describe('DjinnsCelMaterial', () => {
  it.each(['cassim', 'mahdi'] as const)('keeps %s eye shading and gaze per actor', surface => {
    const mat = new DjinnsCelMaterial();
    mat.eyeSurface = surface;
    const clone = mat.clone();
    expect(clone.customProgramCacheKey()).toContain(surface);
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.toon.vertexShader,
      fragmentShader: THREE.ShaderLib.toon.fragmentShader,
    } as THREE.WebGLProgramParametersWithUniforms;
    const renderer = createMockRenderer();
    clone.onBeforeCompile(shader, renderer);
    expect(shader.fragmentShader).toContain('#define ' + surface.toUpperCase() + '_EYES');
    expect(shader.fragmentShader).toContain('shadeEyes(diffuseColor.rgb)');
    const { skinned, bones } = createRiggedMesh(['mixamorigHead']);
    skinned.morphTargetDictionary = { blink: 0 };
    skinned.morphTargetInfluences = [0.7];
    bones[0].userData.eyeX = -2;
    bones[0].userData.eyeY = 1;
    const scene = new THREE.Scene();
    const camera = new THREE.Camera();
    clone.onBeforeRender(renderer, scene, camera, skinned.geometry, skinned, new THREE.Group());
    expect(shader.uniforms.uGaze.value.toArray()).toEqual([-2, 1, 0.7]);
    const other = createRiggedMesh(['mixamorigHead']).skinned;
    clone.onBeforeRender(renderer, scene, camera, other.geometry, other, new THREE.Group());
    expect(shader.uniforms.uGaze.value.toArray()).toEqual([0, 0, 0]);
  });

  it('preserves PBR maps, toon lighting, GGX and environment reflections', () => {
    // Arrange
    const albedo = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    const normalMap = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
    const roughnessMap = new THREE.DataTexture(new Uint8Array([0, 128, 64, 255]), 1, 1);
    const mat = createDjinnsCelMaterial({
      color: 0x446699,
      map: albedo,
      normalMap,
      roughnessMap,
      roughness: 0.45,
      metalness: 0.6,
      vertexColors: true,
      emissive: 0xffaa33,
      emissiveIntensity: 1.4,
      faceSoften: 0.58,
    });
    const mockShader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.toon.vertexShader,
      fragmentShader: THREE.ShaderLib.toon.fragmentShader,
    } as unknown as THREE.WebGLProgramParametersWithUniforms;

    // Act
    mat.onBeforeCompile(mockShader, createMockRenderer());

    // Assert
    expect(mat).toBeInstanceOf(THREE.MeshToonMaterial);
    expect(mat.map).toBe(albedo);
    expect(mat.normalMap).toBe(normalMap);
    expect(mat.roughnessMap).toBe(roughnessMap);
    expect(mat.customProgramCacheKey()).toBe('djinns-cel-v1:rmap');
    expect(mockShader.fragmentShader).not.toContain('shadeEyes(');
    expect(mockShader.vertexShader).toContain('varying vec2 vDjinnsUv;');
    expect(mockShader.fragmentShader).toContain('fwidth( halfNl )');
    expect(mockShader.fragmentShader).toContain('uShadowTint');
    expect(mockShader.fragmentShader).toContain('uShadowFloor');
    expect(mockShader.fragmentShader).toContain('uFaceSoften');
    expect(mockShader.fragmentShader).toContain('uRimIntensity');
    expect(mockShader.fragmentShader).toContain('uFocusRimBoost');
    expect(mockShader.fragmentShader).toContain('uCelRoughnessMap');
    expect(mockShader.fragmentShader).toContain('F_Schlick');
    expect(mockShader.fragmentShader).toContain('getIndirectLightRadiance');
    expect(mockShader.fragmentShader).toContain('reflectedLight.indirectSpecular + focusRim');
    expect(mockShader.fragmentShader).not.toContain('#include <lights_toon_pars_fragment>');
    expect(mockShader.fragmentShader).not.toContain('#include <lights_toon_fragment>');
  });

  it('updates view-space head proxy for humanoid rigs while ignoring lowercase camel head bones', () => {
    // Arrange
    const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 100);
    camera.position.set(0, 1.5, 3);
    camera.lookAt(0, 1.5, 0);
    camera.updateMatrixWorld(true);
    const renderer = createMockRenderer();
    const scene = new THREE.Scene();

    const humanoid = createRiggedMesh(['mixamorigHips', 'mixamorigNeck', 'mixamorigHead'], 'Cassim');
    const camel = createRiggedMesh(['root', 'neck', 'head'], 'Dromedary');
    const heroMat = createDjinnsCelMaterial({ faceSoften: 0.58 });
    const camelMat = createDjinnsCelMaterial({ faceSoften: 0.58 });

    // Act
    heroMat.onBeforeRender(renderer, scene, camera, humanoid.skinned.geometry, humanoid.skinned, {} as THREE.Group);
    camelMat.onBeforeRender(renderer, scene, camera, camel.skinned.geometry, camel.skinned, {} as THREE.Group);

    // Assert
    expect(heroMat.celUniforms.uFaceSoften.value).toBeCloseTo(0.58, 5);
    expect(heroMat.celUniforms.uFaceCenterView.value.z).toBeCloseTo(-3, 2);
    expect(heroMat.celUniforms.uFaceCenterView.value.y).toBeCloseTo(0.07, 2);
    expect(camelMat.celUniforms.uFaceSoften.value).toBe(0);
  });

  it('supports clone(), setFocusRimBoost and setActorFocusGlow without corrupting uniforms', () => {
    // Arrange
    const group = new THREE.Group();
    const mat = createCelMaterial(0xffffff);
    const cloned = mat.clone();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), cloned);
    group.add(mesh);

    // Act
    setActorFocusGlow(group, 1.2);

    // Assert
    expect(cloned).toBeInstanceOf(DjinnsCelMaterial);
    expect(cloned.focusRimBoost).toBeCloseTo(1.2, 5);
    expect(cloned.celUniforms.uFocusRimBoost.value).toBeCloseTo(1.2, 5);
    expect(mat.focusRimBoost).toBe(0);
  });
});

describe('SkinnedOutline', () => {
  it('welds split hard-edge BoxGeometry corners into symmetric unit aSmoothNormal vectors', () => {
    // Arrange
    const box = new THREE.BoxGeometry(1, 1, 1);

    // Act
    computeSmoothNormals(box);
    const smooth = box.getAttribute('aSmoothNormal');
    const weight = box.getAttribute('aOutlineWeight');
    const pos = box.getAttribute('position');

    // Assert
    expect(smooth).toBeDefined();
    expect(smooth.count).toBe(24);
    expect(weight).toBeDefined();
    const expectedComponent = 1 / Math.sqrt(3);
    for (let i = 0; i < pos.count; i += 1) {
      const nx = smooth.getX(i);
      const ny = smooth.getY(i);
      const nz = smooth.getZ(i);
      expect(Math.hypot(nx, ny, nz)).toBeCloseTo(1, 5);
      expect(Math.abs(nx)).toBeCloseTo(expectedComponent, 4);
      expect(Math.abs(ny)).toBeCloseTo(expectedComponent, 4);
      expect(Math.abs(nz)).toBeCloseTo(expectedComponent, 4);
      expect(Math.sign(nx)).toBe(Math.sign(pos.getX(i)));
      expect(Math.sign(ny)).toBe(Math.sign(pos.getY(i)));
      expect(Math.sign(nz)).toBe(Math.sign(pos.getZ(i)));
      expect(weight.getX(i)).toBeCloseTo(1, 4);
    }
  });

  it('attenuates aOutlineWeight on razor-thin sharp weapon tips to eliminate double points', () => {
    // Arrange: narrow blade tip (< 12 deg dihedral) formed by two opposing triangles sharing apex (0, 1, 0)
    const blade = new THREE.BufferGeometry();
    blade.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([
        // Front face
        -0.02, 0.0, 0.002,
        0.02, 0.0, 0.002,
        0.0, 1.0, 0.0,
        // Back face (nearly opposite normal)
        0.02, 0.0, -0.002,
        -0.02, 0.0, -0.002,
        0.0, 1.0, 0.0,
      ], 3),
    );

    // Act
    computeSmoothNormals(blade);
    const weight = blade.getAttribute('aOutlineWeight');

    // Assert
    expect(weight.getX(2)).toBeLessThan(0.5);
    expect(weight.getX(5)).toBeCloseTo(weight.getX(2), 5);
  });

  it('attaches a SkinnedMesh outline sharing the exact skeleton with zero uniform scale() and survives SkeletonUtils.clone()', () => {
    // Arrange
    const { root, skinned } = createRiggedMesh(['mixamorigHips', 'mixamorigSpine', 'mixamorigHead']);
    const renderer = createMockRenderer(819, 720, 1);

    // Act
    const outline = attachCelOutline(skinned, { widthPx: 1.8 });
    const clonedRoot = cloneRig(root) as THREE.Group;
    const clonedSkinned = clonedRoot.getObjectByName('HeroMesh') as THREE.SkinnedMesh;
    const clonedOutline = clonedSkinned.children.find((c) => c.userData?.isCelOutline) as CelOutlineSkinnedMesh;
    clonedOutline.onBeforeRender(
      renderer,
      new THREE.Scene(),
      new THREE.PerspectiveCamera(),
      clonedOutline.geometry,
      clonedOutline.material as THREE.Material,
      {} as THREE.Group,
    );
    (outline!.material as CelOutlineMaterial).onBeforeRender(
      renderer,
      new THREE.Scene(),
      new THREE.PerspectiveCamera(),
      outline!.geometry,
      outline!,
      {} as THREE.Group,
    );

    // Assert
    expect(outline).toBeInstanceOf(CelOutlineSkinnedMesh);
    expect((outline as THREE.SkinnedMesh).skeleton).toBe(skinned.skeleton);
    expect(outline!.scale.x).toBe(1);
    expect(outline!.scale.y).toBe(1);
    expect(outline!.scale.z).toBe(1);
    expect(outline!.castShadow).toBe(false);
    expect(outline!.receiveShadow).toBe(false);
    expect((outline!.material as THREE.Material).side).toBe(THREE.BackSide);
    expect((outline!.material as CelOutlineMaterial).outlineUniforms.uResolution.value.x).toBe(819);
    expect(clonedOutline).toBeInstanceOf(CelOutlineSkinnedMesh);
    expect(clonedOutline.skeleton).toBe(clonedSkinned.skeleton);
    expect(clonedOutline.skeleton).not.toBe(skinned.skeleton);

    // Raycast is a no-op on outlines
    const hits: THREE.Intersection[] = [];
    const raycaster = new THREE.Raycaster(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1));
    outline!.raycast(raycaster, hits);
    expect(hits).toHaveLength(0);
  });

  it('keeps off-center static meshes (like camel saddle bows) at zero pivot offset with scale (1,1,1)', () => {
    // Arrange: saddle geometry located at (0, 1.8, 2.24) from its local origin
    const geom = new THREE.BoxGeometry(0.3, 0.2, 0.3);
    geom.translate(0, 1.8, 2.24);
    const saddle = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({ color: 0x553322 }));
    saddle.name = 'Front saddle bow';

    // Act
    const outline = addInkOutline(saddle, 1.035);

    // Assert
    expect(outline).toBeInstanceOf(CelOutlineMesh);
    expect(outline!.position.length()).toBe(0);
    expect(outline!.scale.x).toBe(1);
    expect(outline!.scale.y).toBe(1);
    expect(outline!.scale.z).toBe(1);
    expect(attachCelOutline(saddle)).toBeNull(); // Idempotent
  });
});

describe('DjinnsPostPipeline & modelLoader cel conversion', () => {
  it.each([false, true])('projects local heat into the scene with reduced motion %s', reducedMotion => {
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, .1, 200);
    const renderer = Object.assign(createMockRenderer(), { setRenderTarget() {}, render() {} });
    const localHeat = {
      head: new THREE.Vector3(0, 0, -4), tail: new THREE.Vector3(-1, 0, -4), radius: .15, strength: 2,
    };
    const pipeline = new DjinnsPostPipeline(renderer, new THREE.Scene(), camera, { reducedMotion, localHeat });
    const pass = pipeline.creaseAoPass;
    const render = () => pass.render(renderer, pipeline.composer.writeBuffer, pipeline.composer.readBuffer);
    render();
    const { uHeat, uHeatTail } = pass.material.uniforms;
    expect(uHeat.value.w).toBe(reducedMotion ? 0 : 2);
    if (!reducedMotion) {
      expect(uHeat.value.x).toBeCloseTo(.5);
      expect(uHeatTail.value.x).toBeLessThan(uHeat.value.x);
      const radius = uHeat.value.z;
      camera.position.z = 4;
      camera.updateMatrixWorld();
      render();
      expect(uHeat.value.z).toBeCloseTo(radius / 2, 5);
    }
    localHeat.strength = 0;
    render();
    expect(uHeat.value.w).toBe(0);
    pipeline.dispose();
  });

  it.each([false, true])('shares scene depth and PCF shadows across cuts with reduced motion %s', reducedMotion => {
    const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 3500);
    camera.position.set(1, 2, 4);
    camera.updateMatrixWorld();
    camera.focus = 1.65;
    const sun = new THREE.DirectionalLight();
    sun.position.set(0, 3, 4);
    sun.shadow.map = new THREE.WebGLRenderTarget(16, 16, { depthTexture: new THREE.DepthTexture(16, 16) });
    const renderer = Object.assign(createMockRenderer(), {
      getRenderTarget: () => null, setRenderTarget() {}, render() {},
    });
    const pipeline = new DjinnsPostPipeline(renderer, new THREE.Scene(), camera, { sun, reducedMotion });
    const { composer, colorGradePass, creaseAoPass } = pipeline;
    const sceneTarget = composer.readBuffer;
    pipeline.renderPass.render = () => {};
    pipeline.bloomPass.render = () => {};
    pipeline.render(1 / 30);
    expect(composer.readBuffer === sceneTarget).toBe(true);
    expect(colorGradePass.renderToScreen).toBe(true);
    expect(colorGradePass.uniforms.tDepth.value === sceneTarget.depthTexture).toBe(true);
    expect(colorGradePass.uniforms.uFocus.value).toBe(reducedMotion ? 0 : 1.65);
    const uniforms = creaseAoPass.material.uniforms;
    expect(uniforms.tSunDepth.value === sun.shadow.map.depthTexture).toBe(true);
    expect(uniforms.uViewToShadow.value.equals(camera.matrixWorld)).toBe(true);
    expect(uniforms.uSunView.value.y).toBeCloseTo(.6);
    expect(uniforms.uMirageStrength.value).toBe(reducedMotion ? 0 : 1);
    expect(uniforms.uTime.value).toBeCloseTo(reducedMotion ? 0 : 1 / 30);
    expect(creaseAoPass.material.fragmentShader).toContain('base.rgb = distantSand(base.rgb, pc)');
    expect(uniforms.uViewToWorld.value).toBe(camera.matrixWorld);
    camera.focus = 0;
    camera.position.set(2, 3, 1);
    camera.updateMatrixWorld();
    pipeline.setSize(800, 600, 1.5);
    pipeline.render(0);
    expect(colorGradePass.uniforms.uFocus.value).toBe(0);
    expect(colorGradePass.uniforms.uTexelSize.value.x).toBeCloseTo(1 / 1200, 7);
    expect(uniforms.uViewToShadow.value.equals(camera.matrixWorld)).toBe(true);
    expect(composer.readBuffer === sceneTarget).toBe(true);
    pipeline.dispose();
    sun.dispose();
  });

  it('multisamples only desktop geometry and combines the lens, grade and output transform', () => {
    // Arrange
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(51, 16 / 9, 0.1, 3500);
    const desktopRenderer = createMockRenderer(1280, 720, 2);
    const mobileRenderer = createMockRenderer(390, 844, 1.5);

    // Act
    const desktop = new DjinnsPostPipeline(desktopRenderer, scene, camera, { compactRendering: false });
    const mobile = new DjinnsPostPipeline(mobileRenderer, scene, camera, { compactRendering: true });
    desktop.setSize(1920, 1080, 2);

    // Assert
    expect(desktop.samples).toBe(4);
    expect(mobile.samples).toBe(0);
    expect(desktop.composer.readBuffer.depthTexture).toBeInstanceOf(THREE.DepthTexture);
    expect(desktop.composer.readBuffer.depthTexture?.type).toBe(THREE.FloatType);
    expect(desktop.composer.writeBuffer.depthTexture).toBeNull();
    expect(desktop.composer.writeBuffer.depthBuffer).toBe(false);
    expect(desktop.composer.writeBuffer.samples).toBe(0);
    expect(desktop.composer.readBuffer.samples).toBe(4);
    expect(mobile.composer.readBuffer.samples).toBe(0);
    expect(desktop.composer.passes).toHaveLength(4);
    expect(desktop.colorGradePass.material.fragmentShader).toContain('#include <tonemapping_fragment>');
    expect(desktop.colorGradePass.material.defines.LENS_SAMPLES).toBeGreaterThan(Number(mobile.colorGradePass.material.defines.LENS_SAMPLES));
    expect(desktop.creaseAoPass).toBeInstanceOf(DjinnsCreaseAoPass);
    expect(desktop.bloomPass.threshold).toBeCloseTo(0.92, 5);
    expect(desktop.creaseAoPass.material.fragmentShader).toContain('SAMPLE_COUNT = 8');
    expect(mobile.creaseAoPass.material.fragmentShader).toContain('SAMPLE_COUNT = 4');
    expect(desktop.creaseAoPass.material.uniforms.uMirageStrength.value).toBeCloseTo(1.0, 5);
    expect(desktop.creaseAoPass.material.defines.HORIZON_SAMPLES).toBeGreaterThan(
      Number(mobile.creaseAoPass.material.defines.HORIZON_SAMPLES),
    );
    expect(mobile.creaseAoPass.material.defines.HORIZON_SAMPLES).toBeGreaterThan(0);
    expect(desktop.creaseAoPass.material.fragmentShader).toContain('uMirageHazeColor');

    desktop.dispose();
    mobile.dispose();
  });

  it('converts mixed character/prop hierarchies to DjinnsCelMaterial and filters detail outlines cleanly', () => {
    // Arrange
    const { root, skinned } = createRiggedMesh(['mixamorigHips', 'mixamorigNeck', 'mixamorigHead'], 'Mahdi Mixamo');
    const sword = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 0.02), new THREE.MeshStandardMaterial({ color: 0xcccccc }));
    sword.name = 'BattleSword';
    const eyes = new THREE.Mesh(new THREE.SphereGeometry(0.02), new THREE.MeshStandardMaterial({ color: 0x664422 }));
    eyes.name = 'MahdiEyes';
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.1), new THREE.MeshStandardMaterial({ color: 0xaa8866 }));
    seam.name = 'Front saddle seam';
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.05), new THREE.MeshStandardMaterial({ emissive: 0x44aaff }));
    glow.name = 'CalameRune';
    root.add(sword, eyes, seam, glow);

    // Act
    convertObjectToCelShading(root, {
      attachOutlines: true,
      enableFaceSoften: true,
      setShadows: true,
    });

    // Assert
    expect(skinned.material).toBeInstanceOf(DjinnsCelMaterial);
    expect((skinned.material as DjinnsCelMaterial).faceSoften).toBeCloseTo(0.58, 5);
    expect(skinned.children.some((c) => c.userData?.isCelOutline)).toBe(true);

    const swordOutline = sword.children.find((c) => c.userData?.isCelOutline) as THREE.Mesh;
    expect(swordOutline).toBeDefined();
    expect((swordOutline.material as CelOutlineMaterial).widthPx).toBeCloseTo(1.25, 5);

    expect(eyes.children.some((c) => c.userData?.isCelOutline)).toBe(false);
    expect(seam.children.some((c) => c.userData?.isCelOutline)).toBe(false);
    expect(glow.children.some((c) => c.userData?.isCelOutline)).toBe(false);
    expect((glow.material as unknown as DjinnsCelMaterial).emissiveIntensity).toBeGreaterThanOrEqual(1.25);
  });
});
