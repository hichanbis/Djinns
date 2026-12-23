import { afterEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { applyBalaSurfaces } from './BalaSurfaces';

afterEach(() => vi.restoreAllMocks());

function landscape() {
  const root = new THREE.Group();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(32, 64).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ name: 'BalaDesertGround', map: new THREE.Texture() }));
  ground.name = 'WalkableGround';
  const rock = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ name: 'StratifiedSandstone' }));
  rock.name = 'SandstoneOutcrops';
  rock.geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(72), 3));
  root.add(ground, rock);
  return { root, ground, rock };
}

it('keeps the path UVs, projects two CC0 layers per material and bakes the loose stones off the collision mesh', async () => {
  const load = vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async () => new THREE.Texture());
  const { root, ground, rock } = landscape();
  const path = ground.material.map;
  const geometry = ground.geometry;
  await applyBalaSurfaces(root);
  expect(new Set(load.mock.calls.map(([url]) => url)).size).toBe(8);
  expect(ground.material.map).toBe(path);
  expect(ground.geometry).toBe(geometry);
  expect(ground.material.vertexColors).toBe(false);
  expect(rock.material.vertexColors).toBe(true);
  const scree = root.getObjectByName('BalaTalus') as THREE.Mesh;
  expect(scree.material).toBe(rock.material);
  expect(scree.geometry.attributes.position.count).toBeGreaterThan(0);
  for (const mesh of [ground, rock]) {
    const shader = { ...THREE.ShaderLib.standard, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms;
    mesh.material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    expect(shader.uniforms.baseColorScan.value.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(shader.uniforms.detailSurfaceScan.value.colorSpace).toBe(THREE.NoColorSpace);
    expect(shader.fragmentShader).toContain(mesh === ground ? 'vec3 pebbles' : 'Surface rock');
    expect(shader.fragmentShader).toContain('roughnessFactor = clamp(grain');
    expect(shader.uniforms.groundOcclusion.value.image.data.some((v: number) => v < 200)).toBe(true);
  }
});

it('keeps embedded rock maps when a layer fails without losing the sand', async () => {
  const { root, ground, rock } = landscape();
  const embedded = rock.material;
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async url => {
    if (url.includes('rock_face_03-color')) throw new Error('unavailable');
    return new THREE.Texture();
  });
  await applyBalaSurfaces(root);
  expect(warn).toHaveBeenCalledOnce();
  expect(rock.material).toBe(embedded);
  expect(root.getObjectByName('BalaTalus')).toBeUndefined();
  expect(ground.material.customProgramCacheKey()).toBe('bala-pbr-BalaDesertGround');
});
