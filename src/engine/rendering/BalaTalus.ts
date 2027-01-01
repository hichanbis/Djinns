import * as THREE from 'three';
import { BALA_ROCK_COLLIDERS } from '../../core/exploration/desertColliders';

// One local bake for the playable portion of the road. World X [-16,16],
// Z [-32,32]. Keep individual stones out of the walkable mesh and raycasts.
const width = 512;
const height = width * 2;
const density = width / 32;

// Road meshes are exported in world space. Project each triangle onto the
// existing ground atlas, without adding any geometry to the playable surface.
function rasterize(geometry: THREE.BufferGeometry, visit: (pixel: number, y: number) => void) {
  const pos = geometry.getAttribute('position');
  const indices = geometry.index!;
  const x = (i: number) => (pos.getX(i) + 16) * density;
  const z = (i: number) => (pos.getZ(i) + 32) * density;
  // Rasterize the actual triangles once instead of raycasting every pebble.
  for (let t = 0; t < indices.count; t += 3) {
    const a = indices.getX(t), b = indices.getX(t + 1), c = indices.getX(t + 2);
    const ax = x(a), az = z(a), bx = x(b), bz = z(b), cx = x(c), cz = z(c);
    const det = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    if (Math.abs(det) < 1e-6) continue;
    const maxX = Math.min(width - 1, Math.max(ax, bx, cx));
    const maxZ = Math.min(height - 1, Math.max(az, bz, cz));
    for (let j = Math.max(0, Math.ceil(Math.min(az, bz, cz))); j <= maxZ; j++) {
      for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); i <= maxX; i++) {
        const u = ((i - ax) * (cz - az) - (j - az) * (cx - ax)) / det;
        const v = ((j - az) * (bx - ax) - (i - ax) * (bz - az)) / det;
        if (u >= -1e-5 && v >= -1e-5 && u + v <= 1.00001) {
          visit(j * width + i, (1 - u - v) * pos.getY(a) + u * pos.getY(b) + v * pos.getY(c));
        }
      }
    }
  }
}

// Estimate the fraction of sky blocked by nearby rock in eight directions.
// Ignore overhead spans of the arch. Their direct shadow is already in the PCF map.
function rockOcclusion(rocks: THREE.BufferGeometry, ground: Float32Array, occlusion: Uint8Array) {
  const relief = new Float32Array(ground.length);
  rasterize(rocks, (index, y) => {
    const rise = y - ground[index];
    if (rise > 0 && rise < 2.5) relief[index] = Math.max(relief[index], rise);
  });

  // Cosine-weighted loss for a horizon at angle a is sin(a)^2.
  const directions = [1, width, width + 1, width - 1, -1, -width, -width - 1, 1 - width];
  const distances = [1, 3, 7, 14, 26];
  const margin = distances[distances.length - 1];
  for (let z = margin; z < height - margin; z++) {
    for (let x = margin; x < width - margin; x++) {
      const i = z * width + x;
      let blocked = 0;
      for (let k = 0; k < directions.length; k++) {
        let slope = 0;
        for (let s = 0; s < distances.length; s++) {
          const step = distances[s];
          slope = Math.max(slope, relief[i + directions[k] * step] / step);
        }
        const squared = slope * slope * density * density * (k % 4 < 2 ? 1 : 0.5);
        blocked += squared / (1 + squared);
      }
      occlusion[i] *= 1 - Math.min(1, blocked * 0.18);
    }
  }

  // Soften the eight sampled directions before adding the smaller pebble marks.
  for (const stride of [1, width]) {
    const source = occlusion.slice();
    for (let i = 2 * stride; i < source.length - 2 * stride; i++) {
      occlusion[i] = (source[i - 2 * stride] + 4 * source[i - stride] + 6 * source[i]
        + 4 * source[i + stride] + source[i + 2 * stride]) / 16;
    }
  }
}

export function bakeTalus(ground: THREE.BufferGeometry, rocks: THREE.BufferGeometry) {
  const elevations = new Float32Array(width * height).fill(NaN);
  rasterize(ground, (index, y) => { elevations[index] = y; });
  const occlusion = new Uint8Array(width * height).fill(255);
  rockOcclusion(rocks, elevations, occlusion);
  function shade(px: number, pz: number, rx: number, rz: number, strength: number) {
    const u = (px + 16) * density, v = (pz + 32) * density;
    const dx = rx * density, dz = rz * density;
    for (let j = Math.max(0, Math.floor(v - dz)); j <= Math.min(height - 1, v + dz); j++) {
      for (let i = Math.max(0, Math.floor(u - dx)); i <= Math.min(width - 1, u + dx); i++) {
        const r2 = ((i - u) / dx) ** 2 + ((j - v) / dz) ** 2;
        if (r2 >= 1) continue;
        const k = j * width + i;
        occlusion[k] = Math.min(occlusion[k], 255 * (1 - strength * (1 - r2) ** 2));
      }
    }
  }

  const vertices: number[] = [], colors: number[] = [];
  const shard = new THREE.DodecahedronGeometry(1);
  const points = shard.getAttribute('position');
  const p = new THREE.Vector3();
  let seed = 8723;
  const random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  function chip(px: number, pz: number, size: number) {
    const i = Math.round((px + 16) * density), j = Math.round((pz + 32) * density);
    const y = elevations[j * width + i];
    if (!Number.isFinite(y) || i < 1 || i >= width - 1) return;
    const angle = random() * Math.PI;
    const tilt = random() * 0.6 - 0.3;
    const tint = 0.64 + random() * 0.62;
    const depth = 0.42 + random() * 0.53;
    const rise = Math.min(0.06, size * (0.32 + random() * 0.44));
    for (let k = 0; k < points.count; k++) {
      p.fromBufferAttribute(points, k);
      const facet = 1 + 0.18 * Math.sin(p.x * 17 + p.z * 13 + angle);
      const exposure = tint * (0.72 + 0.32 * p.y);
      colors.push(exposure, exposure * 0.92, exposure * 0.84);
      const sx = p.x * size * facet, sz = p.z * size * depth;
      vertices.push(px + sx * Math.cos(angle) - sz * Math.sin(angle), y + (p.y + tilt * p.x) * rise,
        pz + sx * Math.sin(angle) + sz * Math.cos(angle));
    }
    shade(px, pz, size + 0.11, size + 0.11, 0.5);
  }
  for (const rock of BALA_ROCK_COLLIDERS) {
    shade(rock.x, rock.z, rock.rx + 1.25, rock.rz + 1.25, 0.74);
    for (let i = 0; i < 10; i++) {
      const angle = random() * Math.PI * 2, drift = random() * 1.6;
      const px = rock.x + Math.cos(angle) * (rock.rx + drift);
      const pz = rock.z + Math.sin(angle) * (rock.rz + drift);
      for (let k = 0; k < 7; k++) {
        chip(px + random() * 1.2 - 0.6, pz + random() * 1.2 - 0.6, 0.027 + 0.16 * random() ** 3);
      }
    }
  }
  shard.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  // G encodes the terrain height from -1 to 15 m for the stone/sand junction.
  const pixels = new Uint8Array(occlusion.length * 2);
  for (let i = 0; i < occlusion.length; i++) {
    pixels[i * 2] = occlusion[i];
    pixels[i * 2 + 1] = THREE.MathUtils.clamp(Math.round((elevations[i] + 1) * 255 / 16), 0, 255);
  }
  const map = new THREE.DataTexture(pixels, width, height, THREE.RGFormat);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return { geometry, map };
}
