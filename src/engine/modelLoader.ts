import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { addInkOutline, getToonGradientMap } from './celShader';

const gltfLoader = new GLTFLoader();

export interface LoadedModel {
  root: THREE.Group;
  parts: Record<string, THREE.Object3D>;
}

/**
 * Loads a .glb model and converts all materials to our JRPG cel-shaded toon material + ink outlines.
 */
export async function loadCelModel(url: string, outlineThickness = 1.035): Promise<LoadedModel> {
  const gltf = await gltfLoader.loadAsync(url);
  const root = gltf.scene;
  const parts: Record<string, THREE.Object3D> = {};

  const meshesToOutline: THREE.Mesh[] = [];

  root.traverse((obj) => {
    if (obj.name) {
      parts[obj.name] = obj;
    }
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;

      const srcMat = obj.material as THREE.MeshStandardMaterial;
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

      if (!hasEmissive) {
        meshesToOutline.push(obj);
      }
    }
  });

  for (const mesh of meshesToOutline) {
    addInkOutline(mesh, outlineThickness);
  }

  return { root, parts };
}
