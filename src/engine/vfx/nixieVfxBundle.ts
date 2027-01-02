import {
  loadVfxExportBundle,
  parseVfxExportManifest,
} from 'nixie-fx/export';
import { ThreeVfxTextureStore } from 'nixie-fx/three';

export interface LoadedFireVialBundle {
  bundle: ReturnType<typeof loadVfxExportBundle>;
  textures: ThreeVfxTextureStore | null;
}

const FIRE_VIAL_EFFECT_IDS = [
  'fire-vial-flight',
  'fire-vial-impact',
  'fire-vial-burn',
] as const;

let cachedBundle: Promise<LoadedFireVialBundle | null> | null = null;

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Failed to load ${url} (${response.status})`);
  return response.json() as Promise<unknown>;
}

/**
 * Load and validate the exported NixieFX bundle from `public/vfx/` and preload
 * every declared texture into a shared ThreeVfxTextureStore.
 */
export async function loadFireVialVfxBundle(baseUrl = './vfx'): Promise<LoadedFireVialBundle | null> {
  if (typeof fetch !== 'function') return null;
  const root = baseUrl.replace(/\/+$/, '');
  const rawManifest = await fetchJson(`${root}/manifest.json`);
  const manifest = parseVfxExportManifest(rawManifest);
  const effectsByPath = Object.fromEntries(
    await Promise.all(
      manifest.effects.map(async ({ path }) => [
        path,
        await fetchJson(`${root}/${path}`),
      ]),
    ),
  );

  const bundle = loadVfxExportBundle(
    { manifest: rawManifest, effectsByPath },
    { requiredBackend: 'three3d', requiredEffectIds: [...FIRE_VIAL_EFFECT_IDS] },
  );

  let textures: ThreeVfxTextureStore | null = null;
  if (typeof Image !== 'undefined') {
    textures = new ThreeVfxTextureStore({
      resolveUrl: (assetPath) => `${root}/${assetPath}`,
    });
    const textureRefs = bundle.manifest.assets
      .filter((asset) => asset.type === 'texture')
      .map(({ id, path }) => ({ type: 'texture' as const, id, path }));
    await textures.preload(textureRefs);
  }

  return { bundle, textures };
}

export function getSharedFireVialVfxBundle(): Promise<LoadedFireVialBundle | null> {
  if (!cachedBundle) {
    cachedBundle = loadFireVialVfxBundle().catch((error) => {
      // Allow headless unit tests without a running HTTP server to run cleanly.
      if (typeof Image !== 'undefined') {
        console.warn('[NixieFX] Failed to load fire vial VFX bundle:', error);
      }
      return null;
    });
  }
  return cachedBundle;
}
