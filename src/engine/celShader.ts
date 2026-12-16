import * as THREE from 'three';

let cachedGradientMap: THREE.DataTexture | null = null;

/**
 * Returns a crisp 3-step toon gradient texture for cel-shaded materials.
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

export function createCelMaterial(color: THREE.ColorRepresentation, emissive?: THREE.ColorRepresentation): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({
    color,
    gradientMap: getToonGradientMap(),
    emissive: emissive ?? 0x000000,
    emissiveIntensity: emissive ? 0.8 : 0,
  });
}

/**
 * Adds an inverted-hull ink outline to a mesh for a crisp JRPG cel-shaded look.
 */
export function addInkOutline(mesh: THREE.Mesh, thickness = 1.04, color = 0x16121e): void {
  const outlineMat = new THREE.MeshBasicMaterial({
    color,
    side: THREE.BackSide,
  });
  const outline = new THREE.Mesh(mesh.geometry, outlineMat);
  outline.scale.setScalar(thickness);
  mesh.add(outline);
}
