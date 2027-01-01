import * as THREE from 'three';
import { bakeTalus } from './BalaTalus';

type Layer = { color: THREE.Texture; surface: THREE.Texture };
type Terrain = 'StratifiedSandstone' | 'BalaDesertGround';

const layers = {
  StratifiedSandstone: ['rock_face_03', 'sandstone_cracks'],
  BalaDesertGround: ['gravelly_sand', 'sand_03'],
} as const;

// RGB color contains baked micro-occlusion. The second texture stores
// tangent normal XY and roughness in B. All distances below are in metres.
const sampling = /* glsl */ `
varying vec3 vBalaPosition;
varying vec3 vBalaNormal;
uniform sampler2D groundOcclusion;
uniform sampler2D baseColorScan;
uniform sampler2D baseSurfaceScan;
uniform sampler2D detailColorScan;
uniform sampler2D detailSurfaceScan;

struct Surface { vec3 color; vec3 slope; float roughness; };
Surface projectScan(sampler2D albedo, sampler2D surface, vec3 point, vec3 weights) {
  vec3 xy = texture2D(surface, point.xy).rgb;
  vec3 zy = texture2D(surface, point.zy).rgb;
  vec3 xz = texture2D(surface, point.xz).rgb;
  vec3 slope = vec3(xy.rg * 2.0 - 1.0, 0.0) * weights.z
    + vec3(0.0, zy.gr * 2.0 - 1.0) * weights.x
    + vec3(xz.r * 2.0 - 1.0, 0.0, xz.g * 2.0 - 1.0) * weights.y;
  vec3 color = texture2D(albedo, point.xy).rgb * weights.z
    + texture2D(albedo, point.zy).rgb * weights.x
    + texture2D(albedo, point.xz).rgb * weights.y;
  return Surface(color, slope, dot(vec3(zy.b, xz.b, xy.b), weights));
}
`;

const cliff = /* glsl */ `
  vec3 p = vBalaPosition;
  vec3 plane = normalize(vBalaNormal);
  vec3 w = pow(abs(plane), vec3(5.0));
  w /= dot(w, vec3(1.0));
  Surface rock = projectScan(baseColorScan, baseSurfaceScan, p * vec3(0.145, 0.215, 0.145), w);
  Surface stone = projectScan(detailColorScan, detailSurfaceScan, p * 0.39, w);
  // Broad mineral beds following the cut face. Vary their height with the scan.
  float h = p.y + sin(p.x * 0.53 + p.z * 0.29) * 0.17 + rock.color.g * 0.45;
  float bed = smoothstep(-0.65, 0.82, sin(h * 2.7) + 0.4 * sin(h * 6.1));
  float dust = smoothstep(0.42, 0.93, plane.y);
  vec3 iron = mix(vec3(1.15, 0.69, 0.55), vec3(1.42, 1.01, 0.80), bed);
  vec3 pigment = mix(rock.color * 1.42, stone.color * 0.73, 0.36 + dust * 0.37);
  diffuseColor.rgb *= pigment * iron;

  // Occluded base and warm reflected sand light on the lower cliff faces.
  vec2 groundUV = p.xz / vec2(32., 64.) + .5;
  float atlas = 1. - smoothstep(.44, .5, max(abs(groundUV.x - .5), abs(groundUV.y - .5)));
  float clearance = p.y - (texture2D(groundOcclusion, groundUV).g * 16. - 1.);
  float foot = atlas * (1. - smoothstep(-.05, .52, clearance));
  diffuseColor.rgb *= mix(vec3(1.), vec3(.51, .42, .39), foot);
  float rebound = atlas * (1. - smoothstep(.25, 3.8, clearance)) * (1. - dust) * (1. - foot);
  vec3 relief = rock.slope * 0.57 + stone.slope * 0.36;
  float grain = mix(rock.roughness, stone.roughness, 0.36);
`;

const sand = /* glsl */ `
  vec2 p = vBalaPosition.xz;
  vec2 uvAO = p / vec2(32.,64.) + 0.5;
  float contact = texture2D(groundOcclusion, uvAO).r;
  contact = mix(contact, 1., smoothstep(0.40, 0.45, max(abs(uvAO.x - 0.5), abs(uvAO.y - 0.5))));
  diffuseColor.rgb *= mix(vec3(0.26, 0.16, 0.13), vec3(1.), contact);
  vec2 patchUv = mat2(0.8, 0.6, -0.6, 0.8) * p * 0.43;
  vec3 pebbles = texture2D(baseColorScan, p * 0.22).rgb;
  vec3 fine = texture2D(detailColorScan, patchUv).rgb;
  vec3 coarseN = texture2D(baseSurfaceScan, p * 0.22).rgb;
  vec3 fineN = texture2D(detailSurfaceScan, patchUv).rgb;
  float gravel = smoothstep(-0.7, 0.8, sin(p.x * 1.1 + sin(p.y * 0.67)) +
    cos(p.y * 0.72 + p.x * 0.42) + (fine.g - 0.10) * 2.0);
  vec3 variation = mix(fine / vec3(0.15, 0.118, 0.081), pebbles / vec3(0.29, 0.16, 0.075), gravel);
  diffuseColor.rgb *= mix(vec3(1.0), clamp(variation, 0.15, 1.9), 0.28 + 0.27 * gravel);
  vec2 slope = mix(mat2(0.8, -0.6, 0.6, 0.8) * (fineN.xy - 0.5), coarseN.xy - 0.5, gravel);
  vec3 relief = vec3(slope.x, 0.0, slope.y) * 0.75;
  float grain = mix(fineN.b, coarseN.b, gravel);
`;

export function terrainMaterial(name: Terrain, original: THREE.MeshStandardMaterial, base: Layer, detail: Layer, groundOcclusion: THREE.Texture) {
  const ground = name === 'BalaDesertGround';
  const mat = new THREE.MeshStandardMaterial({
    name, vertexColors: original.vertexColors, roughness: 1,
    map: ground ? original.map : null,
    normalMap: ground ? original.normalMap : null,
    normalScale: original.normalScale.clone().multiplyScalar(0.55),
  });
  // Keep the four maps visible to disposeModel, including on early scene exit.
  Object.assign(mat, { groundOcclusion, baseColorScan: base.color, baseSurfaceScan: base.surface,
    detailColorScan: detail.color, detailSurfaceScan: detail.surface });
  mat.customProgramCacheKey = () => 'bala-pbr-' + name;
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      groundOcclusion: { value: groundOcclusion },
      baseColorScan: { value: base.color }, baseSurfaceScan: { value: base.surface },
      detailColorScan: { value: detail.color }, detailSurfaceScan: { value: detail.surface },
    });
    shader.vertexShader = 'varying vec3 vBalaPosition, vBalaNormal;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', `#include <begin_vertex>
      vBalaPosition = (modelMatrix * vec4(position, 1.0)).xyz;
      vBalaNormal = transformDirectionByInverseViewMatrix(transformedNormal, viewMatrix);`);
    shader.fragmentShader = sampling + shader.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + (ground ? sand : cliff))
      .replace('#include <lights_fragment_end>', ground ? '#include <lights_fragment_end>' : `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(.14, .078, .036) * rebound;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(grain, 0.55, 1.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 viewSlope = mat3(viewMatrix) * relief;
        normal = normalize(normal + viewSlope - normal * dot(normal, viewSlope));`);
  };
  return mat;
}

export async function applyBalaSurfaces(root: THREE.Group): Promise<void> {
  const loader = new THREE.TextureLoader();
  const jobs: Promise<void>[] = [];
  const ground = root.getObjectByName('WalkableGround');
  const rock = root.getObjectByName('SandstoneOutcrops');
  if (!(ground instanceof THREE.Mesh && rock instanceof THREE.Mesh)) return;
  const talus = bakeTalus(ground.geometry, rock.geometry);
  root.traverse(mesh => {
    if (!(mesh instanceof THREE.Mesh) || !(mesh.material instanceof THREE.MeshStandardMaterial)) return;
    const original = mesh.material;
    const name = original.name as Terrain;
    if (!Object.hasOwn(layers, name)) return;
    const load = async (id: string, channel: 'color' | 'surface') => {
      const texture = await loader.loadAsync(`${import.meta.env.BASE_URL}textures/bala/${id}-${channel}.jpg`);
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = 8;
      if (channel === 'color') texture.colorSpace = THREE.SRGBColorSpace;
      return texture;
    };
    jobs.push((async () => {
      const maps = await Promise.allSettled(layers[name].flatMap(id => [load(id, 'color'), load(id, 'surface')]));
      const ready = maps.flatMap(m => m.status === 'fulfilled' ? [m.value] : []);
      if (ready.length !== 4) {
        ready.forEach(texture => texture.dispose());
        console.warn('Using embedded terrain maps for', name);
        return;
      }
      original.vertexColors = Boolean(mesh.geometry.attributes.color);
      mesh.material = terrainMaterial(name, original, { color: ready[0], surface: ready[1] },
        { color: ready[2], surface: ready[3] }, talus.map);
      if (name === 'StratifiedSandstone') {
        original.map?.dispose();
        original.normalMap?.dispose();
      }
      original.dispose();
    })());
  });
  await Promise.all(jobs);
  if ('baseColorScan' in rock.material) {
    const scree = new THREE.Mesh(talus.geometry, rock.material);
    scree.name = 'BalaTalus';
    root.add(scree);
  } else {
    talus.geometry.dispose();
    if (!('baseColorScan' in ground.material)) talus.map.dispose();
  }
}
