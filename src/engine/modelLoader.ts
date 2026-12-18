import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { addInkOutline, getToonGradientMap } from './celShader';

const gltfLoader = new GLTFLoader();

export interface LoadedModel {
  root: THREE.Group;
  animations: THREE.AnimationClip[];
}

export async function loadEnvironment(url: string): Promise<THREE.Group> {
  const gltf = await gltfLoader.loadAsync(url);
  return gltf.scene;
}

/**
 * Loads a .glb model and converts all materials to our JRPG cel-shaded toon material + ink outlines.
 */
export async function loadCelModel(url: string, outlineThickness = 1.035): Promise<LoadedModel> {
  const gltf = await gltfLoader.loadAsync(url);
  const root = gltf.scene;

  const meshesToOutline: THREE.Mesh[] = [];
  const sourceMaterials = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;

      const srcMat = obj.material as THREE.MeshStandardMaterial;
      sourceMaterials.add(srcMat);
      const hasEmissive = srcMat.emissive && (srcMat.emissive.r > 0.05 || srcMat.emissive.g > 0.05 || srcMat.emissive.b > 0.05);
      const hasVertexColors = Boolean(obj.geometry.attributes.color);

      obj.material = new THREE.MeshToonMaterial({
        color: srcMat.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
        map: srcMat.map ?? null,
        vertexColors: hasVertexColors,
        gradientMap: getToonGradientMap(),
        emissive: hasEmissive ? srcMat.emissive.clone() : new THREE.Color(0x000000),
        emissiveIntensity: hasEmissive ? 1.2 : 0,
      });

      // The static outline hull would stay in the bind pose on a skinned model.
      if (!hasEmissive && !(obj instanceof THREE.SkinnedMesh)) {
        meshesToOutline.push(obj);
      }
    }
  });

  for (const mesh of meshesToOutline) {
    addInkOutline(mesh, outlineThickness);
  }
  sourceMaterials.forEach((material) => material.dispose());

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
    if (obj instanceof THREE.SkinnedMesh) skeletons.add(obj.skeleton);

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
