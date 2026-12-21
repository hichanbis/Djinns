import * as THREE from 'three';
import {
  DjinnsCelMaterial,
  createDjinnsCelMaterial,
  setActorFocusGlow,
  type DjinnsCelMaterialOptions,
} from './rendering/DjinnsCelMaterial';
import {
  attachCelOutline,
  computeSmoothNormals,
  type CelOutlineOptions,
} from './rendering/SkinnedOutline';

export {
  DjinnsCelMaterial,
  createDjinnsCelMaterial,
  setActorFocusGlow,
  attachCelOutline,
  computeSmoothNormals,
  type DjinnsCelMaterialOptions,
  type CelOutlineOptions,
};

let cachedGradientMap: THREE.DataTexture | null = null;

/**
 * Returns a crisp 3-step toon gradient texture (kept for backward compatibility).
 */
export function getToonGradientMap(): THREE.DataTexture {
  if (cachedGradientMap) return cachedGradientMap;

  const colors = new Uint8Array([75, 165, 255]);
  const tex = new THREE.DataTexture(colors, 3, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;

  cachedGradientMap = tex;
  return tex;
}

export function createCelMaterial(
  color: THREE.ColorRepresentation,
  emissive?: THREE.ColorRepresentation,
  options?: Omit<DjinnsCelMaterialOptions, 'color' | 'emissive'>,
): DjinnsCelMaterial {
  return createDjinnsCelMaterial({
    color,
    emissive: emissive ?? 0x000000,
    emissiveIntensity: emissive ? 1.25 : 0,
    ...options,
  });
}

/**
 * Attaches a welded-normal screen-compensated ink outline (never using uniform scale()).
 */
export function addInkOutline(
  mesh: THREE.Mesh,
  thickness = 1.04,
  color: THREE.ColorRepresentation = 0x18111a,
): THREE.Mesh | null {
  const widthPx = thickness >= 1.5 ? thickness : thickness <= 0 ? 0 : 1.75;
  if (widthPx <= 0) return null;
  return attachCelOutline(mesh, { widthPx, color });
}
