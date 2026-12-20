import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { zipSync } from 'three/addons/libs/fflate.module.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  matchesMixamoDownload,
  mixamoCachePaths,
  mixamoPackCachePaths,
  parseMixamoManifest,
  savedClip,
  savedPack,
  saveClip,
  savePack,
  snapshotDownloads,
  waitForMixamoFbx,
} from './Download-Mixamo.mjs';

const character = 'Cassim-Mixamo-T-pose';
const clip = { name: 'Sprint', description: 'Standard Sprint', inPlace: true };
const pack = { name: 'Action Adventure Pack', count: 2 };

function binaryFbxFixture(marker = 0) {
  const data = Buffer.alloc(256);
  data.write('Kaydara FBX Binary  \u0000\u001a\u0000', 'ascii');
  data.writeUInt32LE(7700, 23);
  data[data.length - 1] = marker;
  return data;
}

function packFixture() {
  const first = binaryFbxFixture(1);
  const second = binaryFbxFixture(2);
  const data = Buffer.from(zipSync({ 'Adventure Idle.fbx': first, 'Landing.fbx': second }));
  return { data, first, second };
}

describe('Mixamo manifests and file names', () => {
  it('normalizes the manifest and leaves root motion enabled unless inPlace is requested', () => {
    expect(parseMixamoManifest({
      character: ` ${character} `,
      clips: [{ name: ' Idle ' }, { name: ` ${clip.name} `, description: ` ${clip.description} `, inPlace: true }],
    })).toEqual({ character, clips: [{ name: 'Idle', inPlace: false }, clip] });
  });

  it('rejects duplicate selections and invalid settings', () => {
    expect(() => parseMixamoManifest({ character, clips: [clip, { ...clip, name: ' sprint ' }] })).toThrow(/double/iu);
    expect(() => parseMixamoManifest({ character, clips: [{ name: 'Sprint', inPlace: 'true' }] })).toThrow(/booléenne/iu);
  });

  it('accepts a manifest of packs alone, or a mix of clips and packs', () => {
    const packsOnly = parseMixamoManifest({
      character,
      packs: [{ name: ` ${pack.name} `, count: pack.count }, { name: 'Magic Spell Pack' }],
    });
    expect(packsOnly).toMatchObject({ character, packs: [pack, { name: 'Magic Spell Pack' }] });
    expect(packsOnly.clips ?? []).toEqual([]);
    expect(parseMixamoManifest({ character, clips: [clip], packs: [pack] }))
      .toEqual({ character, clips: [clip], packs: [pack] });
  });

  it('rejects duplicate pack names and nonpositive or fractional counts', () => {
    expect(() => parseMixamoManifest({ character, packs: [pack, { name: ' action adventure pack ' }] })).toThrow();
    for (const count of [0, -1, 1.5, '2']) {
      expect(() => parseMixamoManifest({ character, packs: [{ ...pack, count }] })).toThrow();
    }
  });

  it.each([
    ['Sprint.fbx', true],
    ['SPRINT (12).FBX', true],
    ['Sprint Forward.fbx', false],
    ['My Sprint.fbx', false],
    ['Sprint.fbx.crdownload', false],
    ['Sprint.zip', false],
  ])('matches only the requested clip and its Chrome collision names (%s)', (filename, expected) => {
    expect(matchesMixamoDownload(filename, clip.name)).toBe(expected);
  });

  it.each([
    ['Action Adventure Pack.zip', true],
    ['ACTION ADVENTURE PACK (12).ZIP', true],
    ['Action Adventure Pack.zip.crdownload', false],
    ['Lite Action Adventure Pack.zip', false],
    ['Action Adventure Pack.fbx', false],
  ])('matches only the requested pack ZIP and its Chrome collision names (%s)', (filename, expected) => {
    expect(matchesMixamoDownload(filename, pack.name, 'zip')).toBe(expected);
  });
});

describe('Mixamo local downloads', () => {
  const directoryPrefix = 'djinns-mixamo-test-';
  let temporaryRoot;
  let directory;

  beforeEach(async () => {
    temporaryRoot = await realpath(tmpdir());
    directory = await mkdtemp(join(temporaryRoot, directoryPrefix));
  });

  afterEach(async () => {
    if (!directory) return;
    const target = await realpath(directory);
    if (dirname(target) === temporaryRoot && basename(target).startsWith(directoryPrefix)) {
      await rm(target, { recursive: true, force: true });
    }
    directory = undefined;
  });

  it('reuses the verified FBX and records the exact donor, clip and download options', async () => {
    const data = binaryFbxFixture();
    const paths = mixamoCachePaths(directory, character, clip);
    await expect(savedClip(directory, character, clip)).resolves.toBeNull();
    await expect(saveClip(directory, character, clip, data, 'Sprint (2).fbx')).resolves.toBe(paths.fbx);
    await expect(savedClip(directory, character, clip)).resolves.toBe(paths.fbx);
    expect(await readFile(paths.fbx)).toEqual(data);
    expect(JSON.parse(await readFile(paths.record, 'utf8'))).toMatchObject({
      source: 'https://www.mixamo.com/',
      character,
      clip,
      sourceName: 'Sprint (2).fbx',
      bytes: data.length,
      settings: { format: 'FBX Binary', skin: 'Without Skin', fps: 30, keyframeReduction: 'None' },
    });
  });

  it('invalidates a changed FBX with the original length and header', async () => {
    const data = binaryFbxFixture();
    const saved = await saveClip(directory, character, clip, data, 'Sprint.fbx');
    data[data.length - 1] = 9;
    await writeFile(saved, data);
    await expect(savedClip(directory, character, clip)).resolves.toBeNull();
  });

  it('invalidates an unreadable record and rejects an invalid FBX before saving', async () => {
    const paths = mixamoCachePaths(directory, character, clip);
    await saveClip(directory, character, clip, binaryFbxFixture(), 'Sprint.fbx');
    await writeFile(paths.record, '{');
    await expect(savedClip(directory, character, clip)).resolves.toBeNull();
    await expect(saveClip(directory, character, clip, Buffer.from('<html>'), 'Sprint.fbx')).rejects.toThrow(/FBX binaire/iu);
  });

  it.each([
    ['another donor', 'Mixamo Y Bot', clip],
    ['another variation', character, { ...clip, description: 'Forward Sprint' }],
    ['different root motion', character, { ...clip, inPlace: false }],
  ])('does not reuse the saved FBX for %s', async (_label, otherCharacter, otherClip) => {
    const saved = await saveClip(directory, character, clip, binaryFbxFixture(), 'Sprint.fbx');
    expect(mixamoCachePaths(directory, otherCharacter, otherClip).fbx).not.toBe(saved);
    await expect(savedClip(directory, otherCharacter, otherClip)).resolves.toBeNull();
  });

  it('accepts a new Chrome collision file while ignoring old and unrelated downloads', async () => {
    const data = binaryFbxFixture();
    await writeFile(join(directory, 'Sprint.fbx'), data);
    const before = await snapshotDownloads(directory, clip.name);
    await writeFile(join(directory, 'Sprint Forward.fbx'), data);
    await writeFile(join(directory, 'Sprint (1).fbx.crdownload'), data);
    await writeFile(join(directory, 'Sprint (2).fbx'), data);

    await expect(waitForMixamoFbx(directory, clip.name, before, { timeout: 1000, interval: 5 }))
      .resolves.toEqual({ data, name: 'Sprint (2).fbx' });
  });

  it('times out when Chrome only creates an invalid FBX or downloads a different clip', async () => {
    const data = binaryFbxFixture();
    await writeFile(join(directory, 'Sprint.fbx'), data);
    const before = await snapshotDownloads(directory, clip.name);
    await writeFile(join(directory, 'Sprint (1).fbx'), Buffer.from('<html>'));
    await writeFile(join(directory, 'Sprint Forward.fbx'), data);

    await expect(waitForMixamoFbx(directory, clip.name, before, { timeout: 50, interval: 5 }))
      .rejects.toThrow(/Aucun nouveau FBX binaire complet/iu);
  });

  it('rejects simultaneous downloads with the same clip name', async () => {
    const before = await snapshotDownloads(directory, clip.name);
    const data = binaryFbxFixture();
    await writeFile(join(directory, 'Sprint.fbx'), data);
    await writeFile(join(directory, 'Sprint (1).fbx'), data);

    await expect(waitForMixamoFbx(directory, clip.name, before, { timeout: 1000, interval: 5 }))
      .rejects.toThrow(/Plusieurs nouveaux FBX/iu);
  });

  it('extracts and reuses a verified pack while recording provenance', async () => {
    const { data, first, second } = packFixture();
    const paths = mixamoPackCachePaths(directory, character, pack);
    const revision = createHash('sha256').update(data).digest('hex').slice(0, 16);
    await expect(savedPack(directory, character, pack)).resolves.toBeNull();
    const saved = await savePack(directory, character, pack, data, 'Action Adventure Pack (2).zip');
    expect(saved).toMatchObject({
      archive: paths.zip,
      clipsDirectory: join(paths.clipsDirectory, revision),
      count: 2,
    });
    expect(await readFile(paths.zip)).toEqual(data);
    const files = await readdir(saved.clipsDirectory);
    expect(files).toHaveLength(2);
    const clips = await Promise.all(files.map(name => readFile(join(saved.clipsDirectory, name))));
    expect(clips).toEqual(expect.arrayContaining([first, second]));
    expect(JSON.parse(await readFile(paths.record, 'utf8'))).toMatchObject({
      source: 'https://www.mixamo.com/',
      character,
      pack,
      sourceName: 'Action Adventure Pack (2).zip',
    });
    await expect(savedPack(directory, character, pack)).resolves.toEqual(saved);
    await expect(savedPack(directory, 'Mixamo Y Bot', pack)).resolves.toBeNull();
  });

  it('uses a fresh extraction directory when a same-name pack changes', async () => {
    const { data } = packFixture();
    const original = await savePack(directory, character, pack, data, 'Action Adventure Pack.zip');
    const first = binaryFbxFixture(3);
    const second = binaryFbxFixture(4);
    const replacement = Buffer.from(zipSync({ 'Climb.fbx': first, 'Jump.fbx': second }));
    const updated = await savePack(directory, character, pack, replacement, 'Action Adventure Pack (2).zip');

    expect(updated.clipsDirectory).not.toBe(original.clipsDirectory);
    const files = await readdir(updated.clipsDirectory);
    expect(files).toHaveLength(2);
    const currentClips = await Promise.all(files.map(name => readFile(join(updated.clipsDirectory, name))));
    expect(currentClips).toEqual(expect.arrayContaining([first, second]));
    await expect(savedPack(directory, character, pack)).resolves.toEqual(updated);
  });

  it('repairs missing and corrupted extracted FBX files from the verified ZIP', async () => {
    const { data } = packFixture();
    const saved = await savePack(directory, character, pack, data, 'Action Adventure Pack.zip');
    const files = (await readdir(saved.clipsDirectory)).map(file => join(saved.clipsDirectory, file));
    const originals = await Promise.all(files.map(file => readFile(file)));
    await rm(files[0]);
    await writeFile(files[1], binaryFbxFixture(9));

    await expect(savedPack(directory, character, pack)).resolves.toEqual(saved);
    expect(await Promise.all(files.map(file => readFile(file)))).toEqual(originals);
    expect(await readFile(saved.archive)).toEqual(data);
  });

  it('does not reuse a corrupted archive, even with its existing extracted files', async () => {
    const { data } = packFixture();
    const saved = await savePack(directory, character, pack, data, 'Action Adventure Pack.zip');
    data[data.length - 1] ^= 0xff;
    await writeFile(saved.archive, data);
    await expect(savedPack(directory, character, pack)).resolves.toBeNull();
  });

  it('rejects malformed, mislabeled and unexpected-count archive contents before caching', async () => {
    const sourceName = 'Action Adventure Pack.zip';
    const { data } = packFixture();
    const invalidFbx = Buffer.from(zipSync({ 'broken.fbx': Buffer.from('<html>') }));
    await expect(savePack(directory, character, pack, Buffer.from('<html>'), sourceName)).rejects.toThrow();
    await expect(savePack(directory, character, { ...pack, count: 1 }, invalidFbx, sourceName)).rejects.toThrow();
    await expect(savePack(directory, character, { ...pack, count: 3 }, data, sourceName)).rejects.toThrow();
    await expect(savedPack(directory, character, pack)).resolves.toBeNull();
  });

  it('rejects archive members that would escape the extraction directory', async () => {
    const data = Buffer.from(zipSync({ '../unsafe.fbx': binaryFbxFixture() }));
    const single = { ...pack, count: 1 };
    await expect(savePack(directory, character, single, data, 'Action Adventure Pack.zip')).rejects.toThrow();
    await expect(savedPack(directory, character, single)).resolves.toBeNull();
  });
});
