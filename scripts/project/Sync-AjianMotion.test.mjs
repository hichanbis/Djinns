import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  defaultAjianRoot,
  loadAjianCatalog,
  normalizePresetId,
  parseMotionsCsv,
  resolvePresetBvhPath,
  rewriteMotionArgs,
  searchCatalog,
  verifyPresetBvh,
} from './Sync-AjianMotion.mjs';

const sampleCsv = [
  'ID,EN,简体中文,日本語,featured,frames,seconds,sameBodyAs,json,bvh,SHA256 JSON,SHA256 BVH',
  'shop/WrapGift,"Fold tissue, close the gift box and fasten its ribbon",折好衬纸,薄紙で包み,,532,8.85,,JSON/shop/WrapGift.json,BVH/shop/WrapGift.bvh,aaaa,bbbb',
  'door/Palm,Push the door open with the right palm,右手掌推开门扇通过,右の手のひらでドアを押し開ける,,231,3.833333,,JSON/door/Palm.json,BVH/door/Palm.bvh,cccc,dddd',
  'flight/RailDash,Sprint into a vault and keep running,冲刺翻越接跑,ダッシュから跳び越えて走り続ける,38,243,4.033333,,JSON/flight/RailDash.json,BVH/flight/RailDash.bvh,eeee,ffff',
].join('\n');

describe('Ajian Motion preset identifiers and paths', () => {
  it('resolves AJIAN_MOTION_ROOT first and falls back to LOCALAPPDATA/Djinns/AjianMotion', () => {
    expect(defaultAjianRoot({ AJIAN_MOTION_ROOT: 'C:\\Custom\\Ajian', LOCALAPPDATA: 'C:\\Local' }))
      .toBe(resolve('C:\\Custom\\Ajian'));
    expect(defaultAjianRoot({ LOCALAPPDATA: 'C:\\Local' }))
      .toBe(join('C:\\Local', 'Djinns', 'AjianMotion'));
  });

  it('normalizes preset IDs, ajian: prefixes, BVH paths and slashes', () => {
    expect(normalizePresetId('door/Palm')).toBe('door/Palm');
    expect(normalizePresetId('ajian:door/Palm')).toBe('door/Palm');
    expect(normalizePresetId('Motions\\BVH\\door\\Palm.bvh')).toBe('door/Palm');
    expect(normalizePresetId('BVH/shop/WrapGift.bvh')).toBe('shop/WrapGift');
  });

  it('rejects empty or path-traversal preset IDs', () => {
    expect(() => normalizePresetId('')).toThrow();
    expect(() => normalizePresetId('../secret')).toThrow();
  });

  it('rewrites relative --out and --scene arguments against the caller cwd', () => {
    const cwd = resolve('C:\\Djinns');
    const out = rewriteMotionArgs(['--example', 'walk', '--out', 'sources/3d/ajian-motion/walk.bvh'], cwd);
    expect(out).toEqual(['--example', 'walk', '--out', resolve(cwd, 'sources/3d/ajian-motion/walk.bvh')]);
  });
});

describe('Ajian Motion catalog parsing and search', () => {
  it('parses quoted descriptions with commas and featured numbers from Motions/index.csv', () => {
    const entries = parseMotionsCsv(sampleCsv);
    expect(entries).toHaveLength(3);
    expect(entries[0]).toMatchObject({
      id: 'shop/WrapGift',
      category: 'shop',
      en: 'Fold tissue, close the gift box and fasten its ribbon',
      featured: null,
      frames: 532,
      seconds: 8.85,
      bvhRel: 'BVH/shop/WrapGift.bvh',
    });
    expect(entries[2]).toMatchObject({
      id: 'flight/RailDash',
      category: 'flight',
      featured: 38,
    });
  });

  it('filters catalog entries by keywords, category, NPC section and featured flag', () => {
    const entries = parseMotionsCsv(sampleCsv);
    entries[0].section = 'npc';
    expect(searchCatalog(entries, 'right palm').map((e) => e.id)).toEqual(['door/Palm']);
    expect(searchCatalog(entries, '', { npcOnly: true }).map((e) => e.id)).toEqual(['shop/WrapGift']);
    expect(searchCatalog(entries, '', { featuredOnly: true }).map((e) => e.id)).toEqual(['flight/RailDash']);
    expect(searchCatalog(entries, '', { category: 'door' }).map((e) => e.id)).toEqual(['door/Palm']);
  });
});

describe('Ajian Motion local library verification', () => {
  const prefix = 'djinns-ajian-test-';
  let temporaryRoot;
  let root;

  beforeEach(async () => {
    temporaryRoot = await realpath(tmpdir());
    root = await mkdtemp(join(temporaryRoot, prefix));
  });

  afterEach(async () => {
    if (!root) return;
    const target = await realpath(root);
    if (dirname(target) === temporaryRoot && basename(target).startsWith(prefix)) {
      await rm(target, { recursive: true, force: true });
    }
    root = undefined;
  });

  it('loads Motions/index.csv, enriches from skills65/library.json and verifies BVH SHA-256', async () => {
    const bvhContent = Buffer.from('HIERARCHY\nROOT hips\n{\n}\nMOTION\nFrames: 1\nFrame Time: 0.0166667\n', 'ascii');
    const sha = createHash('sha256').update(bvhContent).digest('hex');

    await mkdir(join(root, 'Motions', 'BVH', 'door'), { recursive: true });
    await mkdir(join(root, 'skills65'), { recursive: true });
    await writeFile(resolvePresetBvhPath(root, 'door/Palm'), bvhContent);
    await writeFile(
      join(root, 'Motions', 'index.csv'),
      [
        'ID,EN,简体中文,日本語,featured,frames,seconds,sameBodyAs,json,bvh,SHA256 JSON,SHA256 BVH',
        `door/Palm,Push the door open with the right palm,,,0,231,3.83,,JSON/door/Palm.json,BVH/door/Palm.bvh,0000,${sha}`,
      ].join('\n'),
      'utf8',
    );
    await writeFile(
      join(root, 'skills65', 'library.json'),
      JSON.stringify([{ key: 'door/Palm', mode: 'SwingDoor', section: 'npc', family: { en: 'Door' } }]),
      'utf8',
    );

    const catalog = await loadAjianCatalog(root);
    expect(catalog).toHaveLength(1);
    expect(catalog[0]).toMatchObject({ id: 'door/Palm', mode: 'SwingDoor', section: 'npc', family: 'Door' });

    const verified = await verifyPresetBvh(root, catalog[0]);
    expect(verified.sha256).toBe(sha);
    expect(verified.bytes).toBe(bvhContent.length);

    await writeFile(resolvePresetBvhPath(root, 'door/Palm'), Buffer.from('corrupted'));
    await expect(verifyPresetBvh(root, catalog[0])).rejects.toThrow(/SHA-256/iu);
  });
});
