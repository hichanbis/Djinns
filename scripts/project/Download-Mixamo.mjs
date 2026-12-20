import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { access, mkdir, readFile, readdir, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { unzipSync } from 'three/addons/libs/fflate.module.js';
import { beginMixamoDownload } from './mixamo-browser.mjs';

const execute = promisify(execFile);
const projectRoot = fileURLToPath(new URL('../..', import.meta.url));
const defaultCli = join(projectRoot, 'node_modules', 'playwright-core', 'cli.js');
const fbxHeader = Buffer.from('Kaydara FBX Binary  \u0000\u001a\u0000', 'ascii');
const zipHeader = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const exportSettings = { format: 'FBX Binary', skin: 'Without Skin', fps: 30, keyframeReduction: 'None' };
const packSettings = { format: 'FBX Binary', pose: 'No Character', fps: 30, keyframeReduction: 'None' };
const maxExtractedPackBytes = 512 * 1024 * 1024;

function exactText(value) {
  return value.trim().replace(/\s+/gu, ' ').toLowerCase();
}

function nonemptyText(value, label) {
  if (typeof value !== 'string' || !value.trim() || /[\u0000-\u001f]/u.test(value)) {
    throw new Error(`${label} doit être un texte non vide sur une ligne.`);
  }
  return value.trim();
}

export function parseMixamoManifest(value) {
  const character = nonemptyText(value?.character, 'character');
  const clipList = value.clips === undefined ? [] : value.clips;
  const packList = value.packs === undefined ? [] : value.packs;
  if (!Array.isArray(clipList) || !Array.isArray(packList)) {
    throw new Error('clips et packs doivent être des listes.');
  }
  if (clipList.length + packList.length === 0) {
    throw new Error('clips ou packs doit contenir au moins une animation ou un pack.');
  }

  const seen = new Set();
  const clips = clipList.map((clip) => {
    const name = nonemptyText(clip?.name, 'clips[].name');
    const description = clip.description === undefined ? undefined : nonemptyText(clip.description, 'clips[].description');
    if (clip.inPlace !== undefined && typeof clip.inPlace !== 'boolean') {
      throw new Error(`${name} demande une valeur booléenne pour inPlace.`);
    }

    const inPlace = clip.inPlace ?? false;
    const key = JSON.stringify([exactText(name), description && exactText(description), inPlace]);
    if (seen.has(key)) throw new Error(`Animation en double dans la liste : ${name}.`);
    seen.add(key);
    return { name, description, inPlace };
  });
  const packNames = new Set();
  const packs = packList.map((pack) => {
    const name = nonemptyText(pack?.name, 'packs[].name');
    const { count } = pack;
    if (count !== undefined && (!Number.isSafeInteger(count) || count < 1)) {
      throw new Error(`${name} demande un nombre entier positif de clips.`);
    }
    const key = exactText(name);
    if (packNames.has(key)) throw new Error(`Pack en double dans la liste : ${name}.`);
    packNames.add(key);
    return count === undefined ? { name } : { name, count };
  });
  return value.packs === undefined ? { character, clips } : { character, clips, packs };
}

function slug(value) {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '').slice(0, 60) || 'mixamo';
}

function digest(data) {
  return createHash('sha256').update(data).digest('hex');
}

function fingerprint(character, clip) {
  return digest(JSON.stringify([
    exactText(character), exactText(clip.name), clip.description && exactText(clip.description),
    clip.inPlace, exportSettings,
  ]));
}

export function mixamoCachePaths(directory, character, clip) {
  const base = `${slug(clip.name)}-${fingerprint(character, clip).slice(0, 16)}`;
  const folder = join(directory, `donor-${slug(character)}`);
  return { fbx: join(folder, `${base}.fbx`), record: join(folder, `${base}.json`) };
}

function packFingerprint(character, pack) {
  return digest(JSON.stringify(['pack', exactText(character), exactText(pack.name), packSettings]));
}

export function mixamoPackCachePaths(directory, character, pack) {
  const folder = join(directory, `donor-${slug(character)}`, 'packs');
  const base = `${slug(pack.name)}-${packFingerprint(character, pack).slice(0, 16)}`;
  return {
    zip: join(folder, `${base}.zip`),
    record: join(folder, `${base}.json`),
    clipsDirectory: join(folder, base),
  };
}

async function optionalRead(path) {
  try {
    return await readFile(path);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function binaryFbx(data) {
  return data?.length >= 128 && data.subarray(0, fbxHeader.length).equals(fbxHeader);
}

function zipSignature(data) {
  return data?.length >= 22 && zipHeader.every((byte, index) => byte === data[index]);
}

async function writeAtomically(path, data) {
  const partial = `${path}.${randomUUID()}.partial`;
  try {
    await writeFile(partial, data, { flag: 'wx' });
    await rename(partial, path);
  } finally {
    await rm(partial, { force: true });
  }
}

async function readRecord(path) {
  const stored = await optionalRead(path);
  if (!stored) return null;
  try {
    return JSON.parse(stored);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return null;
  }
}

export async function savedClip(directory, character, clip) {
  const paths = mixamoCachePaths(directory, character, clip);
  const record = await readRecord(paths.record);
  if (record?.fingerprint !== fingerprint(character, clip)) return null;

  const data = await optionalRead(paths.fbx);
  if (!binaryFbx(data) || data.length !== record.bytes || digest(data) !== record.sha256) return null;
  return paths.fbx;
}

export async function saveClip(directory, character, clip, data, sourceName) {
  if (!binaryFbx(data)) throw new Error(`Le fichier de ${clip.name} n'est pas un FBX binaire.`);
  const paths = mixamoCachePaths(directory, character, clip);
  await mkdir(dirname(paths.fbx), { recursive: true });
  await writeAtomically(paths.fbx, data);
  const record = {
    source: 'https://www.mixamo.com/',
    character,
    clip,
    settings: exportSettings,
    sourceName,
    downloadedAt: new Date().toISOString(),
    bytes: data.length,
    sha256: digest(data),
    fingerprint: fingerprint(character, clip),
  };
  await writeAtomically(paths.record, JSON.stringify(record, null, 2) + '\n');
  return paths.fbx;
}

function unpackMixamoPack(data, pack) {
  if (!zipSignature(data)) throw new Error(`Le pack ${pack.name} n'est pas une archive ZIP.`);
  let totalBytes = 0;
  const memberNames = new Set();
  let files;
  try {
    files = unzipSync(data, {
      filter: ({ name, originalSize }) => {
        if (!/\.fbx$/iu.test(name)) return false;
        const parts = name.split(/[\\/]/u);
        if (parts.some(part => !part || part === '.' || part === '..' || /[:\u0000-\u001f]/u.test(part))) {
          throw new Error(`chemin FBX non sûr : ${name}`);
        }
        const key = parts.join('/').toLowerCase();
        if (memberNames.has(key)) throw new Error(`FBX en double : ${name}`);
        memberNames.add(key);
        totalBytes += originalSize;
        if (totalBytes > maxExtractedPackBytes) throw new Error('taille des FBX décompressés excessive');
        return true;
      },
    });
  } catch (error) {
    throw new Error(`Archive ZIP invalide pour ${pack.name} : ${error.message}.`, { cause: error });
  }
  const entries = Object.entries(files).sort(([first], [second]) => first.localeCompare(second, 'en'));
  if (entries.length === 0) throw new Error(`Le pack ${pack.name} ne contient aucun FBX.`);
  if (pack.count !== undefined && entries.length !== pack.count) {
    throw new Error(`Le pack ${pack.name} contient ${entries.length} FBX, alors que ${pack.count} sont attendus.`);
  }
  return entries.map(([name, bytes], index) => {
    const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (!binaryFbx(data)) throw new Error(`Le jeu de fichiers de ${pack.name} contient un FBX binaire invalide : ${name}.`);
    const stem = name.split(/[\\/]/u).at(-1).slice(0, -4);
    const filename = `${String(index + 1).padStart(3, '0')}-${slug(stem)}.fbx`;
    return { name, filename, data };
  });
}

async function restorePackClips(directory, entries) {
  await mkdir(directory, { recursive: true });
  for (const { filename, data } of entries) {
    const path = join(directory, filename);
    const existing = await optionalRead(path);
    if (!existing?.equals(data)) await writeAtomically(path, data);
  }
}

export async function savedPack(directory, character, pack) {
  const paths = mixamoPackCachePaths(directory, character, pack);
  const record = await readRecord(paths.record);
  if (record?.fingerprint !== packFingerprint(character, pack)) return null;
  const archive = await optionalRead(paths.zip);
  if (!zipSignature(archive) || archive.length !== record.bytes || digest(archive) !== record.sha256) return null;
  if (pack.count !== undefined && record.clips?.length !== pack.count) return null;
  const entries = unpackMixamoPack(archive, pack);
  const clipsDirectory = join(paths.clipsDirectory, record.sha256.slice(0, 16));
  await restorePackClips(clipsDirectory, entries);
  return { archive: paths.zip, clipsDirectory, count: entries.length };
}

export async function savePack(directory, character, pack, archive, sourceName) {
  const entries = unpackMixamoPack(archive, pack);
  const paths = mixamoPackCachePaths(directory, character, pack);
  const sha256 = digest(archive);
  const clipsDirectory = join(paths.clipsDirectory, sha256.slice(0, 16));
  await restorePackClips(clipsDirectory, entries);
  await writeAtomically(paths.zip, archive);
  const record = {
    source: 'https://www.mixamo.com/',
    character,
    pack,
    settings: packSettings,
    sourceName,
    downloadedAt: new Date().toISOString(),
    bytes: archive.length,
    sha256,
    fingerprint: packFingerprint(character, pack),
    clips: entries.map(({ name, filename, data }) => ({ name, filename, bytes: data.length, sha256: digest(data) })),
  };
  await writeAtomically(paths.record, JSON.stringify(record, null, 2) + '\n');
  return { archive: paths.zip, clipsDirectory, count: entries.length };
}

export function matchesMixamoDownload(filename, itemName, extension = 'fbx') {
  const suffix = `.${extension}`;
  if (!filename.toLowerCase().endsWith(suffix)) return false;
  const stem = exactText(filename.slice(0, -suffix.length));
  const name = exactText(itemName);
  return stem === name || stem.replace(/ \([1-9]\d*\)$/u, '') === name;
}

export async function snapshotDownloads(directory, itemName, extension = 'fbx') {
  const files = new Map();
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (!entry.isFile() || !matchesMixamoDownload(entry.name, itemName, extension)) continue;
    try {
      const { mtimeMs, size } = await stat(join(directory, entry.name));
      files.set(entry.name, `${mtimeMs}:${size}`);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return files;
}

async function waitForMixamoFile(directory, itemName, before, {
  extension, valid, timeout = 90_000, interval = 600,
}) {
  const deadline = Date.now() + timeout;
  let previous = new Map();
  while (Date.now() < deadline) {
    const files = await snapshotDownloads(directory, itemName, extension);
    const candidates = [...files].filter(([name, version]) => before.get(name) !== version);
    if (candidates.length > 1) throw new Error(`Plusieurs nouveaux ${extension.toUpperCase()} correspondent à ${itemName} dans Téléchargements.`);
    for (const [name, version] of candidates) {
      if (previous.get(name) !== version) continue;
      const path = join(directory, name);
      const data = await optionalRead(path);
      if (valid(data) && (await snapshotDownloads(directory, itemName, extension)).get(name) === version) {
        return { data, name };
      }
    }
    previous = files;
    await delay(interval);
  }
  const format = extension === 'fbx' ? 'FBX binaire' : 'ZIP';
  throw new Error(`Aucun nouveau ${format} complet reçu pour ${itemName}.`);
}

export function waitForMixamoFbx(directory, clipName, before, options) {
  return waitForMixamoFile(directory, clipName, before, { ...options, extension: 'fbx', valid: binaryFbx });
}

function inProject(candidate) {
  const path = relative(projectRoot, candidate);
  return path === '' || (!isAbsolute(path) && path !== '..' && !path.startsWith(`..${sep}`));
}

async function outsideProject(directory) {
  if (inProject(directory)) throw new Error('Le cache privé Mixamo doit être placé en dehors du dépôt.');
  await mkdir(directory, { recursive: true });
  const resolved = await realpath(directory);
  if (inProject(resolved)) throw new Error('Le cache privé Mixamo doit être placé en dehors du dépôt.');
  return resolved;
}

async function loadConnection(cache) {
  const configuration = await optionalRead(join(cache, 'connection.json'));
  const settings = configuration ? JSON.parse(configuration) : {};
  const session = settings.session ?? 'djinns-mixamo';
  if (typeof session !== 'string' || !/^[a-z0-9][a-z0-9-]*$/u.test(session)) {
    throw new Error('Le nom de session Playwright est invalide.');
  }
  return {
    session,
    directory: await outsideProject(resolve(settings.directory ?? cache)),
    downloads: resolve(settings.downloads ?? join(homedir(), 'Downloads')),
    cli: resolve(settings.cli ?? defaultCli),
    // Reuse a session created by a previously configured local Playwright launcher.
    daemonDirectory: settings.daemonDirectory,
    autoConnect: settings.autoConnect,
  };
}

async function browserCli(connection, args) {
  await access(connection.cli);
  const env = { ...process.env };
  if (connection.daemonDirectory) env.PWTEST_DAEMON_SESSION_DIR = connection.daemonDirectory;
  const { stdout } = await execute(process.execPath, [
    connection.cli, 'cli', `-s=${connection.session}`, ...args,
  ], {
    cwd: connection.directory,
    env,
    windowsHide: true,
    timeout: 125_000,
  }).catch((error) => {
    const output = `${error.stdout ?? ''}\n${error.stderr ?? ''}`;
    const detail = output.match(/^### Error\r?\n([^\r\n]+)/mu)?.[1] ??
      output.match(/^Error: ([^\r\n]+)/mu)?.[1];
    throw new Error(detail ?? (error.killed ? 'Délai de la commande Playwright dépassé.' : 'La commande Playwright a échoué.'), { cause: error });
  });
  const detail = stdout.match(/^### Error\r?\n([^\r\n]+)/mu)?.[1];
  if (detail) throw new Error(detail);
  return stdout;
}

async function connectProfile(connection, profile) {
  if (!/^(Default|Profile \d+)$/u.test(profile)) throw new Error('Indique le dossier exact du profil Chrome, par exemple « Profile 2 ».');
  await browserCli(connection, ['attach', `--cdp=extension://chrome/${encodeURIComponent(profile)}`, '--idle-timeout=0']);
}

async function ensureMixamoTab(connection) {
  let tabs;
  try {
    tabs = await browserCli(connection, ['tab-list', '--json']);
  } catch {
    if (!connection.autoConnect || !process.env.PLAYWRIGHT_MCP_EXTENSION_TOKEN) {
      throw new Error('Session Mixamo indisponible. Rattache une fois l’onglet du profil personnel avec --connect.');
    }
    await connectProfile(connection, connection.autoConnect);
    tabs = await browserCli(connection, ['tab-list', '--json']);
  }

  const { result } = JSON.parse(tabs);
  const mixamoTabs = [...result.matchAll(/^- (\d+): .*\]\(https:\/\/www\.mixamo\.com(?:\/[^\s)]*)?\)/gmu)];
  if (mixamoTabs.length > 1) throw new Error('La session Playwright contient plusieurs onglets Mixamo. Garde un seul onglet partagé.');
  if (mixamoTabs.length === 0) {
    await browserCli(connection, ['tab-new', 'https://www.mixamo.com/']);
  } else {
    await browserCli(connection, ['tab-select', mixamoTabs[0][1]]);
  }
}

async function lockBrowserSession(connection) {
  // Windows drops a named pipe when the owner exits, including after Ctrl+C.
  const key = digest(JSON.stringify([connection.directory, connection.session])).slice(0, 20);
  const address = process.platform === 'win32'
    ? `\\\\.\\pipe\\djinns-mixamo-${key}`
    : join(tmpdir(), `djinns-mixamo-${key}.sock`);
  const server = createServer((socket) => socket.destroy());
  await new Promise((resolveListen, reject) => {
    server.once('error', reject);
    server.listen(address, resolveListen);
  }).catch((error) => {
    if (error.code === 'EADDRINUSE') throw new Error('Une autre commande utilise déjà la session Mixamo.');
    throw error;
  });
  return () => promisify(server.close.bind(server))();
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { connect: { type: 'string' }, help: { type: 'boolean', short: 'h' } },
  });
  if (values.help) {
    console.log('npm run mixamo:download -- <liste.json>\nnpm run mixamo:download -- --connect "Profile 2"');
    return;
  }
  if (positionals.length !== (values.connect ? 0 : 1)) throw new Error('Indique un fichier de liste JSON ou utilise --help.');
  const cache = await outsideProject(resolve(process.env.DJINNS_MIXAMO_HOME ??
    join(process.env.LOCALAPPDATA ?? homedir(), 'Djinns', 'Mixamo')));
  const connection = await loadConnection(cache);
  const release = await lockBrowserSession(connection);
  try {
    if (values.connect) {
      await connectProfile(connection, values.connect);
      console.log('Session rattachée. Garde Chrome ouvert pour les prochains lots.');
      return;
    }

    const { character, clips, packs = [] } = parseMixamoManifest(JSON.parse(await readFile(positionals[0], 'utf8')));
    let browserReady = false;
    async function beginDownload(item, kind, extension) {
      if (!browserReady) {
        await ensureMixamoTab(connection);
        browserReady = true;
      }
      const before = await snapshotDownloads(connection.downloads, item.name, extension);
      const args = { character, [kind]: item };
      const action = `page => (${beginMixamoDownload.toString()})(page, ${JSON.stringify(args)})`;
      await browserCli(connection, ['run-code', action]);
      return before;
    }
    for (const clip of clips) {
      const cached = await savedClip(cache, character, clip);
      if (cached) {
        console.log(`Déjà vérifié · ${clip.name} · ${cached}`);
        continue;
      }
      const before = await beginDownload(clip, 'clip', 'fbx');
      const { data, name } = await waitForMixamoFbx(connection.downloads, clip.name, before);
      const output = await saveClip(cache, character, clip, data, basename(name));
      console.log(`Téléchargé · ${clip.name} · ${output}`);
    }
    for (const pack of packs) {
      const cached = await savedPack(cache, character, pack);
      if (cached) {
        console.log(`Déjà vérifié · ${pack.name} · ${cached.count} FBX · ${cached.clipsDirectory}`);
        continue;
      }
      const before = await beginDownload(pack, 'pack', 'zip');
      const { data, name } = await waitForMixamoFile(connection.downloads, pack.name, before, {
        extension: 'zip', valid: zipSignature, timeout: 180_000,
      });
      const output = await savePack(cache, character, pack, data, basename(name));
      console.log(`Téléchargé · ${pack.name} · ${output.count} FBX · ${output.clipsDirectory}`);
    }
  } finally {
    await release();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
