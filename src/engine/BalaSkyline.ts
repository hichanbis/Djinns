import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createDjinnsCelMaterial } from './rendering/DjinnsCelMaterial';

// The foreground road continues into the basin. The gate is about two
// kilometres from the roadside camp, using the same units as the actors.
export const balaGate = new THREE.Vector3(2.73, 14, -2010);

const townWidthScale = 10.4;
const townHeightScale = 4.4;
const townDepthScale = 8.3;
const gateOffset = 8.6;

export function buildBalaSkyline(): THREE.Group {
  const town = new THREE.Group();
  town.name = 'Remparts de Bala à l’horizon';
  town.scale.set(townWidthScale, townHeightScale, townDepthScale);
  town.position.copy(balaGate);
  town.position.z -= gateOffset * townDepthScale;

  // Cel-friendly contrasted masonry & dome palette matching the Bala storyboards
  const stone = new THREE.Color(0xc99c6e);
  const ochre = new THREE.Color(0xab7b52);
  const lime = new THREE.Color(0xdec096);
  const sunlit = new THREE.Color(0xebd2ab);
  const domeGold = new THREE.Color(0xd29d58);
  const domeCopper = new THREE.Color(0x4f8e88);
  const shade = new THREE.Color(0x523e4b);
  const palmGreen = new THREE.Color(0x5b7648);
  const haze = new THREE.Color(0xe6cba2);

  const groups = new Map<number, THREE.BufferGeometry[]>();
  const add = (geometry: THREE.BufferGeometry, color: THREE.Color, x: number, y: number, z: number) => {
    const tint = color.getHex();
    const primitive = geometry.index ? geometry.toNonIndexed() : geometry;
    if (primitive !== geometry) geometry.dispose();
    primitive.translate(x, y, z);
    const layer = groups.get(tint);
    if (layer) layer.push(primitive);
    else groups.set(tint, [primitive]);
  };
  const block = (x: number, y: number, z: number, w: number, h: number, d: number, color = stone) =>
    add(new THREE.BoxGeometry(w, h, d), color, x, y, z);
  const column = (x: number, y: number, z: number, top: number, bottom: number, height: number, color = stone) =>
    add(new THREE.CylinderGeometry(top, bottom, height, 12, 1), color, x, y, z);
  const dome = (x: number, y: number, z: number, radius: number, color: THREE.Color) => {
    const curved = new THREE.SphereGeometry(radius, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
    curved.scale(1, 1.18, 1);
    add(curved, color, x, y, z);
    column(x, y + radius * 1.24, z, 0.032, 0.10, 0.72, domeGold);
  };
  const oasisPalm = (x: number, z: number, height: number) => {
    column(x, height * 0.5, z, 0.14, 0.24, height, ochre);
    const crown = new THREE.SphereGeometry(1.05, 10, 8);
    crown.scale(1.25, 0.52, 1.25);
    add(crown, palmGreen, x, height + 0.18, z);
  };

  // Foundations bridge the contour. Sandstone fronts have recessed openings and a pale parapet.
  block(0, -0.30, -0.8, 33.4, 5.0, 18.9, ochre);
  const frontZ = gateOffset;
  for (const center of [-9.36, 9.36]) {
    block(center, 2.65, frontZ, 15.18, 5.30, 1.45);
    block(center, 4.84, frontZ + 0.07, 15.23, 0.19, 1.56, lime);
    block(center, 5.30, frontZ + 0.04, 15.22, 0.25, 1.58, sunlit);
    for (let mark = -6.65; mark <= 6.7; mark += 1.56) block(center + mark, 5.67, frontZ + 0.45, 0.78, 0.57, 0.76, lime);
    for (let mark = -5.3; mark <= 5.4; mark += 4.1) block(center + mark, 3.42, frontZ + 0.74, 0.18, 0.72, 0.035, shade);
  }

  const gate = new THREE.Shape();
  gate.moveTo(-2.5, 0);
  gate.lineTo(-2.5, 5.55);
  gate.lineTo(2.5, 5.55);
  gate.lineTo(2.5, 0);
  gate.lineTo(1.51, 0);
  gate.lineTo(1.51, 2.36);
  gate.quadraticCurveTo(1.47, 3.39, 0, 4.05);
  gate.quadraticCurveTo(-1.47, 3.39, -1.51, 2.36);
  gate.lineTo(-1.51, 0);
  add(new THREE.ExtrudeGeometry(gate, { depth: 1.22, bevelEnabled: false, curveSegments: 12 }), lime, 0, 0, 8.06);
  block(0, 1.95, 8.73, 3.05, 3.93, 0.15, shade);
  block(0, 5.57, 8.60, 5.25, 0.27, 1.65, sunlit);
  for (const x of [-1.7, 0, 1.7]) block(x, 6, 8.96, 0.82, 0.65, 0.75, lime);

  for (const x of [-16.55, -3.52, 3.52, 16.55]) {
    const height = Math.abs(x) < 10 ? 6.15 : 5.8;
    column(x, height / 2 - 0.18, 8.82, 1.13, 1.42, height + 0.36, stone);
    column(x, height - 0.1, 8.82, 1.29, 1.20, 0.48, lime);
    column(x, height + 0.2, 8.82, 1.34, 1.3, 0.22, sunlit);
    for (const [dx, dz] of [[-1.09, 0], [1.09, 0], [-0.73, 0.90], [0.73, 0.90], [0, -1.10]]) {
      block(x + dx, height + 0.56, 8.82 + dz, 0.55, 0.55, 0.51, lime);
    }
    block(x, height - 1.5, 10.02, 0.16, 0.64, 0.03, shade);
  }
  for (const x of [-15.95, 15.95]) block(x, 2.45, -0.7, 1.36, 4.9, 17.6);

  for (const [x, z, w, h, d] of [
    [-13.9, -3, 3.4, 6.2, 3.13], [-10.3, 2.8, 3.9, 6.3, 3.6], [-8, -4.1, 4.4, 6.6, 4.6],
    [-5, 3.7, 3.1, 5.9, 3.2], [-3.6, -6.5, 4.7, 6.9, 4.9], [1.6, -5.7, 4.5, 6.5, 3.8],
    [6.9, 2.3, 4.9, 6.25, 3.1], [11.5, 0.2, 4.6, 6.4, 4.8], [14.2, -3, 3.3, 6.9, 3.8],
  ]) {
    block(x, h / 2, z, w, h, d, x > 0 ? lime : stone);
    block(x, h + 0.06, z, w + 0.12, 0.16, d + 0.12, sunlit);
    for (const shift of [-1, 1]) block(x + shift * w * 0.23, h - 0.73, z + d / 2 + 0.008, 0.31, 0.60, 0.035, shade);
  }

  // Grand central dome & flanking district domes
  block(3.1, 3.1, -3.4, 8.6, 6.20, 6.5, stone);
  column(3.1, 7.06, -3.4, 2.56, 2.62, 1.85, lime);
  dome(3.1, 7.98, -3.4, 2.62, domeCopper);
  column(-9.24, 6.63, -4.9, 1.47, 1.55, 0.65, lime);
  dome(-9.24, 6.91, -4.9, 1.52, domeGold);
  column(12.1, 6.67, -3.28, 1.26, 1.32, 0.61, sunlit);
  dome(12.1, 6.93, -3.28, 1.30, domeCopper);

  // Slender minarets with recessed balconies
  for (const [x, z, top] of [[-5.3, -0.55, 13.4], [10.0, -4.6, 14.3]]) {
    column(x, top / 2, z, 0.43, 0.77, top, stone);
    column(x, top - 1.19, z, 0.84, 0.62, 0.45, lime);
    column(x, top - 0.23, z, 0.58, 0.64, 0.48, sunlit);
    dome(x, top, z, 0.44, domeGold);
  }

  // Stylized oasis palm clusters peeking behind the ramparts (strictly inside lateral wall span)
  for (const [x, z, h] of [[-12.2, 5.4, 6.9], [-7.4, 6.1, 6.4], [8.8, 5.6, 6.8], [13.2, 4.9, 6.6]]) {
    oasisPalm(x, z, h);
  }

  for (const [tint, geometries] of groups) {
    const stitched = mergeGeometries(geometries);
    geometries.forEach((geometry) => geometry.dispose());
    if (!stitched) throw new Error('Impossible de fusionner la géométrie des remparts de Bala');
    const color = new THREE.Color(tint).lerp(haze, 0.38);
    // At 2 km distance the local exponential fog would hide the entire city.
    // Unified DjinnsCelMaterial with muted aerial tint keeps Bala legible against the azure-gold sky.
    town.add(new THREE.Mesh(
      stitched,
      createDjinnsCelMaterial({
        color,
        roughness: 0.88,
        fog: false,
        rimIntensity: 0.16,
        shadowFloor: 0.32,
      }),
    ));
  }
  return town;
}
