import { applyBalaSurfaces } from './rendering/BalaSurfaces';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DjinnsCelMaterial, createDjinnsCelMaterial } from './rendering/DjinnsCelMaterial';
import { attachCelOutline } from './rendering/SkinnedOutline';

const gltfLoader = new GLTFLoader();

const OUTLINE_EXCLUDE_PATTERN = /MahdiEyes|MahdiGlassRims|BattleWound|DentalArch|MouthOverlay|seam|piping/i;
const FACE_SOFTEN_EXCLUDE_PATTERN = /MahdiEyes|MahdiGlassRims|BattleWound|DentalArch|MouthOverlay/i;
const FINE_OUTLINE_PATTERN = /Weapon|Sword|Calame|Scabbard|Hanger|stirrup|halter|leather|band|rein|girth/i;

export interface LoadedModel {
  root: THREE.Group;
  animations: THREE.AnimationClip[];
}

export interface CelConversionOptions {
  attachOutlines: boolean;
  baseOutlineWidthPx?: number;
  fineOutlineWidthPx?: number;
  rimIntensity?: number;
  enableFaceSoften?: boolean;
  setShadows?: boolean;
}

function hasHumanoidHeadBone(mesh: THREE.Mesh): boolean {
  if (!(mesh instanceof THREE.SkinnedMesh) || !mesh.skeleton) return false;
  return Boolean(
    mesh.skeleton.getBoneByName('mixamorigHead')
      ?? mesh.skeleton.getBoneByName('Head'),
  );
}

function isEmissiveMaterial(material: THREE.Material): boolean {
  const candidate = material as THREE.MeshStandardMaterial;
  return Boolean(
    candidate.emissive
      && (candidate.emissive.r > 0.05 || candidate.emissive.g > 0.05 || candidate.emissive.b > 0.05),
  );
}

function convertSingleMaterial(
  src: THREE.Material,
  hasVertexColors: boolean,
  options: { rimIntensity: number; faceSoften: number },
): DjinnsCelMaterial {
  if (src instanceof DjinnsCelMaterial) return src;

  const pbr = src as THREE.MeshStandardMaterial;
  const hasEmissive = isEmissiveMaterial(src);
  const emissiveIntensity = hasEmissive ? Math.max(pbr.emissiveIntensity || 1.25, 1.25) : 0;

  const mat = createDjinnsCelMaterial({
    name: src.name,
    color: pbr.color ? pbr.color.clone() : new THREE.Color(0xffffff),
    map: pbr.map ?? null,
    normalMap: pbr.normalMap ?? null,
    normalScale: pbr.normalScale ? pbr.normalScale.clone() : new THREE.Vector2(1, 1),
    roughnessMap: pbr.roughnessMap ?? null,
    roughness: typeof pbr.roughness === 'number' ? pbr.roughness : 0.74,
    metalness: typeof pbr.metalness === 'number' ? pbr.metalness : 0.0,
    emissive: hasEmissive ? pbr.emissive.clone() : new THREE.Color(0x000000),
    emissiveMap: pbr.emissiveMap ?? null,
    emissiveIntensity,
    vertexColors: hasVertexColors || Boolean(src.vertexColors),
    side: src.side,
    transparent: src.transparent,
    opacity: src.opacity,
    alphaTest: src.alphaTest,
    fog: 'fog' in pbr && typeof pbr.fog === 'boolean' ? pbr.fog : true,
    rimIntensity: options.rimIntensity,
    faceSoften: options.faceSoften,
  });

  return mat;
}

/**
 * Converts a loaded Three.js object hierarchy to DjinnsCelMaterial and optionally attaches
 * welded-normal SkinnedOutline / static cel outlines.
 */
export function convertObjectToCelShading(
  root: THREE.Object3D,
  options: CelConversionOptions,
): void {
  const targetMeshes: THREE.Mesh[] = [];
  const sourceMaterials = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && !obj.userData?.isCelOutline) {
      targetMeshes.push(obj);
    }
  });

  const rimIntensity = options.rimIntensity ?? 0.34;
  const baseWidthPx = options.baseOutlineWidthPx ?? 1.25;
  const fineWidthPx = options.fineOutlineWidthPx ?? 1.25;
  const enableFaceSoften = options.enableFaceSoften ?? false;

  for (const mesh of targetMeshes) {
    if (mesh.material instanceof THREE.MeshStandardMaterial && 'baseColorScan' in mesh.material) continue;
    if (options.setShadows) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }

    const identity = `${mesh.name} ${mesh.parent?.name ?? ''}`;
    const hasVertexColors = Boolean(mesh.geometry.attributes.color);
    const faceSoften = enableFaceSoften
      && hasHumanoidHeadBone(mesh)
      && !FACE_SOFTEN_EXCLUDE_PATTERN.test(identity)
      ? 0.58
      : 0;

    const origMaterials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const hasEmissive = origMaterials.some((m) => isEmissiveMaterial(m));
    const isTransparent = origMaterials.some((m) => m.transparent && m.opacity < 0.95);

    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) => {
        if (!(m instanceof DjinnsCelMaterial)) sourceMaterials.add(m);
        return convertSingleMaterial(m, hasVertexColors, { rimIntensity, faceSoften });
      });
    } else if (mesh.material) {
      if (!(mesh.material instanceof DjinnsCelMaterial)) sourceMaterials.add(mesh.material);
      mesh.material = convertSingleMaterial(mesh.material, hasVertexColors, { rimIntensity, faceSoften });
    }

    if (
      options.attachOutlines
      && baseWidthPx > 0
      && !hasEmissive
      && !isTransparent
      && !OUTLINE_EXCLUDE_PATTERN.test(identity)
    ) {
      const widthPx = FINE_OUTLINE_PATTERN.test(identity) ? fineWidthPx : baseWidthPx;
      attachCelOutline(mesh, { widthPx });
    }
  }

  sourceMaterials.forEach((material) => material.dispose());
}

/**
 * Loads a .glb environment and converts all meshes to DjinnsCelMaterial.
 * Environment ridge/crease outlines are handled in screen space by DjinnsPostPipeline.
 */
export async function loadEnvironment(url: string): Promise<THREE.Group> {
  const gltf = await gltfLoader.loadAsync(url);
  await applyBalaSurfaces(gltf.scene);
  convertObjectToCelShading(gltf.scene, {
    attachOutlines: false,
    rimIntensity: 0.14,
    enableFaceSoften: false,
    setShadows: false,
  });
  return gltf.scene;
}

/**
 * Loads a .glb character, mount, or prop and converts all materials to DjinnsCelMaterial
 * + welded-normal screen-compensated ink outlines (supporting both SkinnedMesh and Mesh).
 */
export async function loadCelModel(url: string, outlineThickness = 1.035): Promise<LoadedModel> {
  const gltf = await gltfLoader.loadAsync(url);
  const root = gltf.scene;

  const baseOutlineWidthPx = outlineThickness <= 0
    ? 0
    : outlineThickness >= 1.5
      ? outlineThickness
      : 1.18;

  convertObjectToCelShading(root, {
    attachOutlines: baseOutlineWidthPx > 0,
    baseOutlineWidthPx,
    fineOutlineWidthPx: Math.min(baseOutlineWidthPx, 1.25),
    rimIntensity: 0.19,
    enableFaceSoften: true,
    setShadows: true,
  });

  root.traverse(node => {
    if (!(node instanceof THREE.SkinnedMesh) || !(node.material instanceof DjinnsCelMaterial)) return;
    if (node.name === 'MahdiEyes') node.material.eyeSurface = 'mahdi';
    if (url.includes('cassim-mixamo.glb') && node.morphTargetDictionary?.mouth_talk !== undefined) {
      node.material.eyeSurface = 'cassim';
    }
  });
  return { root, animations: gltf.animations };
}

export function disposeModel(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const skeletons = new Set<THREE.Skeleton>();

  root.traverse((obj) => {
    if (obj instanceof THREE.Light) obj.dispose();
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj instanceof THREE.SkinnedMesh && obj.skeleton) skeletons.add(obj.skeleton);

    geometries.add(obj.geometry);
    const meshMaterials = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const material of meshMaterials) materials.add(material);
  });

  for (const material of materials) {
    for (const [property, value] of Object.entries(material)) {
      if (value instanceof THREE.Texture && property !== 'gradientMap') textures.add(value);
    }
    material.dispose();
  }
  geometries.forEach((geometry) => geometry.dispose());
  textures.forEach((texture) => texture.dispose());
  skeletons.forEach((skeleton) => skeleton.dispose());
}
