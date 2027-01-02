import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Group, PerspectiveCamera, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loadVfxExportBundle, parseVfxExportManifest } from 'nixie-fx/export';
import { fastThrow, FireVial } from '../FireVial';

const PUBLIC_VFX_DIR = path.resolve(process.cwd(), 'public/vfx');

function loadBundleFromDisk() {
  const rawManifest = JSON.parse(readFileSync(path.join(PUBLIC_VFX_DIR, 'manifest.json'), 'utf8'));
  const manifest = parseVfxExportManifest(rawManifest);
  const effectsByPath = Object.fromEntries(
    manifest.effects.map(({ path: effectPath }) => [
      effectPath,
      JSON.parse(readFileSync(path.join(PUBLIC_VFX_DIR, effectPath), 'utf8')),
    ]),
  );
  return loadVfxExportBundle(
    { manifest: rawManifest, effectsByPath },
    { requiredBackend: 'three3d', requiredEffectIds: ['fire-vial-flight', 'fire-vial-impact', 'fire-vial-burn'] },
  );
}

describe('NixieFX fire vial bundle & runtime', () => {
  it('validates the exported bundle for three3d and ships every declared texture asset', () => {
    const bundle = loadBundleFromDisk();

    expect(bundle.manifest.validation.valid).toBe(true);
    for (const entry of bundle.manifest.effects) {
      expect(entry.support.backends.three3d.blockers).toEqual([]);
      expect(entry.support.backends.three3d.status).not.toBe('blocked');
    }
    const textures = bundle.manifest.assets.filter((asset) => asset.type === 'texture');
    expect(textures.length).toBeGreaterThanOrEqual(7);
    for (const asset of textures) {
      expect(existsSync(path.join(PUBLIC_VFX_DIR, asset.path)), asset.path).toBe(true);
    }
  });

  it.each([false, true])('drives flight, impact and recoiling chest burn deterministically (reduced=%s)', (reduced) => {
    const bundle = loadBundleFromDisk();
    const world = new Scene();
    const camera = new PerspectiveCamera(50, 16 / 9);
    camera.position.set(0, 2, 5);

    const actor = new Group();
    actor.position.set(-2, 0, -4.5);
    for (const [part, x] of [['', 0], ['Index1', 0.04], ['Pinky1', -0.04]]) {
      const bone = new Group();
      bone.name = 'mixamorigLeftHand' + part;
      bone.position.set(x, 1.4, part ? 0.75 : 0.68);
      actor.add(bone);
    }
    const chest = new Group();
    chest.position.set(2, 1.15, -4.5);
    world.add(actor, chest);

    const vial = new FireVial(world, { bundle, textures: null });
    vial.prepare(actor, new Vector3(2, 0, -4.5), chest);
    vial.hold(0.5);

    const flightNode = world.getObjectByName('VialFlightVfx');
    const impactNode = world.getObjectByName('VialImpactVfx');
    const burnNode = world.getObjectByName('VialBurnVfx');
    expect(flightNode).toBeDefined();
    expect(impactNode).toBeDefined();
    expect(burnNode).toBeDefined();

    // Windup & flight
    vial.update(0.95, camera, false, reduced);
    vial.update(1.18, camera, false, reduced);
    expect(flightNode.visible).toBe(true);
    expect(impactNode.visible).toBe(false);
    expect(burnNode.visible).toBe(false);

    // Exact impact frame triggers detonation immediately
    vial.update(fastThrow.impact, camera, false, reduced);
    expect(impactNode.visible).toBe(true);
    expect(burnNode.visible).toBe(false);

    // Recovery: chest recoil shifts burn effect with target chest
    chest.position.x += 0.65;
    vial.update(fastThrow.impact + 0.35, camera, true, reduced);
    expect(burnNode.visible).toBe(true);
    expect(burnNode.position.distanceTo(chest.getWorldPosition(new Vector3()))).toBeLessThan(0.25);

    vial.clear();
    expect(flightNode.visible).toBe(false);
    expect(impactNode.visible).toBe(false);
    expect(burnNode.visible).toBe(false);

    vial.dispose();
    expect(world.getObjectByName('FireVial')).toBeUndefined();
    expect(world.getObjectByName('FireVialVfx')).toBeUndefined();
    expect(world.getObjectByName('VialLight')).toBeUndefined();
  });
});
