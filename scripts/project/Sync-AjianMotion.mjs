import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, copyFile, mkdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('../..', import.meta.url));
export const AJIAN_REPO_URL = 'https://github.com/Ajian-Motion/ajian-motion.git';

export function defaultAjianRoot(env = process.env) {
  if (env.AJIAN_MOTION_ROOT?.trim()) {
    return resolve(env.AJIAN_MOTION_ROOT.trim());
  }
  const base = env.LOCALAPPDATA?.trim() || homedir();
  return join(base, 'Djinns', 'AjianMotion');
}

export function normalizePresetId(input) {
  if (typeof input !== 'string' || !input.trim()) {
    throw new Error('Identifiant de preset Ajian Motion vide.');
  }
  let value = input.trim().replace(/^ajian:/iu, '').replace(/\\/gu, '/').replace(/^\/+/u, '');
  value = value.replace(/^(?:Motions\/)?BVH\//iu, '');
  value = value.replace(/\.bvh$/iu, '');
  if (!value || value.includes('..') || /[\u0000-\u001f]/u.test(value)) {
    throw new Error(`Identifiant de preset Ajian Motion invalide : ${input}`);
  }
  return value;
}

export function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.length > 1 || (cells[0] ?? '').trim() !== '');
}

export function parseMotionsCsv(csvText) {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) return [];
  const header = rows[0].map((col) => col.trim());
  const colIndex = (name) => header.findIndex((col) => col.toLowerCase() === name.toLowerCase());
  const idxId = colIndex('ID');
  const idxEn = colIndex('EN');
  const idxFeatured = colIndex('featured');
  const idxFrames = colIndex('frames');
  const idxSeconds = colIndex('seconds');
  const idxSame = colIndex('sameBodyAs');
  const idxJson = colIndex('json');
  const idxBvh = colIndex('bvh');
  const idxShaBvh = colIndex('SHA256 BVH');

  return rows.slice(1).map((cells) => {
    const id = (cells[idxId] ?? '').trim();
    const category = id.includes('/') ? id.split('/')[0] : '';
    return {
      id,
      category,
      en: (cells[idxEn] ?? '').trim(),
      featured: (cells[idxFeatured] ?? '').trim() ? Number(cells[idxFeatured]) : null,
      frames: Number(cells[idxFrames] ?? 0),
      seconds: Number(cells[idxSeconds] ?? 0),
      sameBodyAs: (cells[idxSame] ?? '').trim() || null,
      jsonRel: (cells[idxJson] ?? '').trim(),
      bvhRel: (cells[idxBvh] ?? '').trim(),
      sha256Bvh: (cells[idxShaBvh] ?? '').trim().toLowerCase(),
      mode: '',
      section: '',
      family: '',
    };
  }).filter((entry) => entry.id.length > 0);
}

export async function loadAjianCatalog(root = defaultAjianRoot()) {
  const csvPath = join(root, 'Motions', 'index.csv');
  const csvText = await readFile(csvPath, 'utf8');
  const entries = parseMotionsCsv(csvText);
  try {
    const libRaw = await readFile(join(root, 'skills65', 'library.json'), 'utf8');
    const libRows = JSON.parse(libRaw);
    const byKey = new Map(libRows.map((item) => [item.key, item]));
    for (const entry of entries) {
      const meta = byKey.get(entry.id);
      if (!meta) continue;
      entry.mode = meta.mode || '';
      entry.section = meta.section || '';
      entry.family = meta.family?.en || '';
    }
  } catch {
    // library.json is optional enrichment; Motions/index.csv is authoritative for BVH files.
  }
  return entries;
}

export function searchCatalog(entries, query = '', options = {}) {
  const { npcOnly = false, category = '', featuredOnly = false, limit = 30 } = options;
  const terms = String(query ?? '').trim().toLowerCase().split(/\s+/u).filter(Boolean);
  const catFilter = category.trim().toLowerCase();

  const matches = entries.filter((entry) => {
    if (npcOnly && entry.section !== 'npc') return false;
    if (featuredOnly && !entry.featured) return false;
    if (catFilter && entry.category.toLowerCase() !== catFilter) return false;
    if (terms.length === 0) return true;
    const haystack = [
      entry.id,
      entry.category,
      entry.en,
      entry.mode,
      entry.section,
      entry.family,
      entry.featured ? String(entry.featured) : '',
    ].join(' ').toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });

  return limit > 0 ? matches.slice(0, limit) : matches;
}

export function resolvePresetBvhPath(root, presetId) {
  const id = normalizePresetId(presetId);
  return join(root, 'Motions', 'BVH', ...id.split('/')) + '.bvh';
}

export async function verifyPresetBvh(root, entry) {
  const filePath = join(root, 'Motions', ...entry.bvhRel.split('/'));
  const data = await readFile(filePath);
  const hash = createHash('sha256').update(data).digest('hex');
  if (entry.sha256Bvh && hash !== entry.sha256Bvh) {
    throw new Error(`Empreinte SHA-256 invalide pour ${entry.id} (${hash} != ${entry.sha256Bvh}).`);
  }
  return { filePath, bytes: data.length, sha256: hash };
}

export function resolveVenvPython(root) {
  return process.platform === 'win32'
    ? join(root, '.venv', 'Scripts', 'python.exe')
    : join(root, '.venv', 'bin', 'python');
}

export function rewriteMotionArgs(rawArgs, callerCwd = process.cwd()) {
  const out = [];
  for (let i = 0; i < rawArgs.length; i += 1) {
    const arg = rawArgs[i];
    if ((arg === '--out' || arg === '--input' || arg === '--scene' || arg === '--route' || arg === '--check') && i + 1 < rawArgs.length) {
      const target = rawArgs[i + 1];
      out.push(arg, isAbsolute(target) ? target : resolve(callerCwd, target));
      i += 1;
      continue;
    }
    out.push(arg);
  }
  return out;
}

async function pathExists(target) {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

async function runLogged(cmd, args, cwd) {
  await new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(cmd, args, { cwd, stdio: 'inherit' });
    child.on('error', rejectPromise);
    child.on('close', (code) => {
      if (code === 0) resolvePromise();
      else rejectPromise(new Error(`${cmd} ${args.join(' ')} a échoué (code ${code}).`));
    });
  });
}

async function syncLibrary(root, { withVenv = false } = {}) {
  await mkdir(dirname(root), { recursive: true });
  if (await pathExists(join(root, '.git'))) {
    console.log(`Mise à jour d'Ajian Motion dans ${root}...`);
    await runLogged('git', ['-C', root, 'pull', '--ff-only'], projectRoot);
  } else {
    console.log(`Clonage d'Ajian Motion (${AJIAN_REPO_URL}) dans ${root}...`);
    await runLogged('git', ['clone', '--depth', '1', AJIAN_REPO_URL, root], projectRoot);
  }

  const catalog = await loadAjianCatalog(root);
  const npcCount = catalog.filter((entry) => entry.section === 'npc').length;
  console.log(`Bibliothèque Ajian Motion prête : ${catalog.length} animations BVH/JSON (dont ${npcCount} NPC) dans ${root}`);

  if (withVenv) {
    const venvDir = join(root, '.venv');
    const venvPy = resolveVenvPython(root);
    if (!(await pathExists(venvPy))) {
      console.log(`Création de l'environnement Python isolé (${venvDir})...`);
      await runLogged('python', ['-m', 'venv', venvDir], root);
    }
    console.log('Installation des dépendances Python (numpy, scipy)...');
    await runLogged(venvPy, ['-m', 'pip', 'install', '-r', join(root, 'requirements.txt')], root);
    console.log(`Générateur motion.py prêt (${venvPy}).`);
  }
}

async function copyPresetToProject(root, presetId, destDir) {
  const id = normalizePresetId(presetId);
  const catalog = await loadAjianCatalog(root);
  const entry = catalog.find((item) => item.id.toLowerCase() === id.toLowerCase());
  const srcPath = entry ? (await verifyPresetBvh(root, entry)).filePath : resolvePresetBvhPath(root, id);
  const relParts = (entry ? entry.id : id).split('/');
  const destPath = join(destDir, ...relParts) + '.bvh';
  await mkdir(dirname(destPath), { recursive: true });
  await copyFile(srcPath, destPath);
  console.log(`BVH vérifié et copié : ${destPath}`);
}

async function runGenerator(root, forwardArgs) {
  const venvPy = resolveVenvPython(root);
  const pythonCmd = (await pathExists(venvPy)) ? venvPy : 'python';
  const rewritten = rewriteMotionArgs(forwardArgs, process.cwd());
  await runLogged(pythonCmd, ['motion.py', ...rewritten], root);
}

function printHelp() {
  console.log(`Usage :
  node scripts/project/Sync-AjianMotion.mjs --sync [--with-venv] [--dir <dossier>]
  node scripts/project/Sync-AjianMotion.mjs --find [mots-clés...] [--npc] [--featured] [--category <cat>] [--limit <n>] [--json]
  node scripts/project/Sync-AjianMotion.mjs --copy <presetId> [--to <dossier>]
  node scripts/project/Sync-AjianMotion.mjs --generate <arguments motion.py...>

Variables d'environnement :
  AJIAN_MOTION_ROOT   Surcharge l'emplacement local (défaut : %LOCALAPPDATA%\\Djinns\\AjianMotion)`);
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 0 || argv.includes('--help') || argv.includes('-h')) {
    printHelp();
    return;
  }

  let root = defaultAjianRoot();
  const dirIndex = argv.indexOf('--dir');
  if (dirIndex !== -1 && argv[dirIndex + 1]) {
    root = resolve(argv[dirIndex + 1]);
  }

  if (argv[0] === '--generate') {
    await runGenerator(root, argv.slice(1));
    return;
  }

  if (argv.includes('--sync')) {
    await syncLibrary(root, { withVenv: argv.includes('--with-venv') });
    return;
  }

  if (argv.includes('--copy')) {
    const idx = argv.indexOf('--copy');
    const presetId = argv[idx + 1];
    if (!presetId) throw new Error('Précise un identifiant de preset après --copy (ex. door/Palm).');
    const toIdx = argv.indexOf('--to');
    const destDir = toIdx !== -1 && argv[toIdx + 1]
      ? resolve(argv[toIdx + 1])
      : join(projectRoot, 'sources', '3d', 'ajian-motion');
    await copyPresetToProject(root, presetId, destDir);
    return;
  }

  if (argv.includes('--find')) {
    const catalog = await loadAjianCatalog(root);
    const terms = [];
    let npcOnly = false;
    let featuredOnly = false;
    let category = '';
    let limit = 30;
    let asJson = false;

    for (let i = 0; i < argv.length; i += 1) {
      const token = argv[i];
      if (token === '--find') continue;
      if (token === '--npc') { npcOnly = true; continue; }
      if (token === '--featured') { featuredOnly = true; continue; }
      if (token === '--json') { asJson = true; continue; }
      if (token === '--dir') { i += 1; continue; }
      if (token === '--category' && argv[i + 1]) { category = argv[i + 1]; i += 1; continue; }
      if (token === '--limit' && argv[i + 1]) { limit = Number(argv[i + 1]); i += 1; continue; }
      terms.push(token);
    }

    const hits = searchCatalog(catalog, terms.join(' '), { npcOnly, featuredOnly, category, limit });
    if (asJson) {
      console.log(JSON.stringify(hits.map((h) => ({ ...h, bvhPath: resolvePresetBvhPath(root, h.id) })), null, 2));
      return;
    }
    if (hits.length === 0) {
      console.log('Aucune animation Ajian Motion correspondante.');
      return;
    }
    for (const h of hits) {
      const tag = h.section === 'npc' ? '[NPC]' : h.featured ? `[#${h.featured}]` : '     ';
      console.log(`${h.id.padEnd(28)} ${h.seconds.toFixed(2).padStart(6)}s  ${tag.padEnd(6)} ${h.en}`);
    }
    const total = searchCatalog(catalog, terms.join(' '), { npcOnly, featuredOnly, category, limit: 0 }).length;
    console.log(`\n${hits.length}/${total} résultats affichés · dossier BVH : ${join(root, 'Motions', 'BVH')}`);
    return;
  }

  printHelp();
}

const isEntrypoint = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  main().catch((error) => {
    console.error(error?.message || error);
    process.exitCode = 1;
  });
}
