import balancingMarkdown from '../../references/docs/balancing.md?raw';
import type { ElementType } from './battle/types';

export type BalancedProtagonistId = 'cassim' | 'mahdi' | 'lina' | 'heider' | 'yassine' | 'badr' | 'karim';
export type BalancedEnemyId = 'al-ras-leader' | 'al-ras-left';
export type BalancedItemId = 'remedy_weak' | 'fire_vial' | 'stasis_hourglass';

export interface StatBlock {
  readonly vitality: number;
  readonly strength: number;
  readonly agility: number;
  readonly intelligence: number;
  readonly willpower: number;
}

export interface ProtagonistBalance extends StatBlock {
  readonly id: BalancedProtagonistId;
  readonly name: string;
}

export interface EnemyBalance extends StatBlock {
  readonly id: BalancedEnemyId;
  readonly name: string;
  readonly maxBreakGauge: number;
  readonly weaknesses: readonly ElementType[];
}

export interface ItemBalance {
  readonly id: BalancedItemId;
  readonly name: string;
  readonly maxStack: number;
  readonly initialStock: number;
  readonly power: number;
}

export interface BalancingData {
  readonly protagonists: Readonly<Partial<Record<BalancedProtagonistId, ProtagonistBalance>>> & {
    readonly cassim: ProtagonistBalance;
    readonly mahdi: ProtagonistBalance;
  };
  readonly enemies: Readonly<Record<BalancedEnemyId, EnemyBalance>>;
  readonly items: Readonly<Record<BalancedItemId, ItemBalance>>;
}

interface MarkdownTable {
  readonly heading: string;
  readonly headers: readonly string[];
  readonly rows: readonly Record<string, string>[];
}

const PROTAGONIST_NAME_TO_ID: Readonly<Record<string, BalancedProtagonistId>> = {
  cassim: 'cassim',
  mahdi: 'mahdi',
  lina: 'lina',
  heider: 'heider',
  yassine: 'yassine',
  badr: 'badr',
  karim: 'karim',
};

const ENEMY_NAME_TO_ID: Readonly<Record<string, BalancedEnemyId>> = {
  "homme d'al ras": 'al-ras-leader',
  "sbire d'al ras": 'al-ras-left',
};

const ITEM_NAME_TO_ID: Readonly<Record<string, BalancedItemId>> = {
  'remede faible': 'remedy_weak',
  'fiole de feu': 'fire_vial',
  'sablier de stase': 'stasis_hourglass',
};

const ELEMENT_LABELS: Readonly<Record<string, ElementType>> = {
  eau: 'water',
  water: 'water',
  feu: 'fire',
  fire: 'fire',
  vent: 'wind',
  wind: 'wind',
  terre: 'earth',
  earth: 'earth',
};

function stripMarkdown(cell: string): string {
  return cell
    .replace(/\*\([^)]*\)\*/g, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeKey(value: string): string {
  return stripMarkdown(value)
    .replace(/[’‘]/g, "'")
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isSeparatorRow(line: string): boolean {
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function extractTables(markdown: string): MarkdownTable[] {
  const lines = markdown.split(/\r?\n/);
  const tables: MarkdownTable[] = [];
  let currentHeading = '';

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    const headingMatch = /^#{2,4}\s+(.+)$/.exec(line);
    if (headingMatch) {
      currentHeading = stripMarkdown(headingMatch[1]);
      continue;
    }

    if (!line.startsWith('|') || i + 1 >= lines.length || !isSeparatorRow(lines[i + 1])) {
      continue;
    }

    const headers = splitTableRow(line).map(normalizeKey);
    const rows: Record<string, string>[] = [];
    i += 2;
    while (i < lines.length && lines[i].trim().startsWith('|')) {
      const cells = splitTableRow(lines[i]);
      const row: Record<string, string> = {};
      headers.forEach((header, index) => {
        row[header] = cells[index] ?? '';
      });
      rows.push(row);
      i += 1;
    }
    i -= 1;

    tables.push({ heading: currentHeading, headers, rows });
  }

  return tables;
}

function isPlaceholder(cell: string | undefined): boolean {
  const cleaned = stripMarkdown(cell ?? '');
  return cleaned === '' || cleaned === '—' || cleaned === '-' || cleaned === '–';
}

function parseInteger(cell: string | undefined, context: string, min = 0): number {
  const cleaned = stripMarkdown(cell ?? '');
  const match = /^[+]?(\d+)/.exec(cleaned);
  if (!match) {
    throw new Error(`Invalid number "${cleaned}" in balancing.md (${context}).`);
  }
  const value = Number.parseInt(match[1], 10);
  if (!Number.isFinite(value) || value < min) {
    throw new Error(`Value ${value} must be >= ${min} in balancing.md (${context}).`);
  }
  return value;
}

function parseWeaknesses(cell: string | undefined, context: string): ElementType[] {
  const cleaned = normalizeKey(cell ?? '');
  if (cleaned === '' || cleaned === 'aucune' || cleaned === 'aucun' || cleaned === 'none' || cleaned === '—' || cleaned === '-') {
    return [];
  }
  const elements: ElementType[] = [];
  for (const part of cleaned.split(/[,/;]+/).map((token) => token.trim()).filter(Boolean)) {
    const element = ELEMENT_LABELS[part];
    if (!element) {
      throw new Error(`Unknown weakness element "${part}" in balancing.md (${context}).`);
    }
    if (!elements.includes(element)) {
      elements.push(element);
    }
  }
  return elements;
}

function parseStatBlock(row: Record<string, string>, label: string): StatBlock {
  return {
    vitality: parseInteger(row.vit, `${label} > VIT`, 1),
    strength: parseInteger(row.for, `${label} > FOR`, 0),
    agility: parseInteger(row.agi, `${label} > AGI`, 0),
    intelligence: parseInteger(row.int, `${label} > INT`, 0),
    willpower: parseInteger(row.vol, `${label} > VOL`, 0),
  };
}

export function parseBalancingMarkdown(markdown: string): BalancingData {
  const tables = extractTables(markdown);
  const protagonists: Partial<Record<BalancedProtagonistId, ProtagonistBalance>> = {};
  const enemies: Partial<Record<BalancedEnemyId, EnemyBalance>> = {};
  const items: Partial<Record<BalancedItemId, ItemBalance>> = {};

  for (const table of tables) {
    const hasStats = ['vit', 'for', 'agi', 'int', 'vol'].every((col) => table.headers.includes(col));

    if (table.headers.includes('personnage') && hasStats) {
      for (const row of table.rows) {
        const displayName = stripMarkdown(row.personnage ?? '');
        const id = PROTAGONIST_NAME_TO_ID[normalizeKey(displayName)];
        if (!id || isPlaceholder(row.vit)) continue;
        protagonists[id] = {
          id,
          name: displayName,
          ...parseStatBlock(row, `Protagonistes > ${displayName}`),
        };
      }
      continue;
    }

    if (table.headers.includes('ennemi') && hasStats) {
      for (const row of table.rows) {
        const displayName = stripMarkdown(row.ennemi ?? '');
        const id = ENEMY_NAME_TO_ID[normalizeKey(displayName)];
        if (!id || isPlaceholder(row.vit)) continue;
        enemies[id] = {
          id,
          name: displayName,
          ...parseStatBlock(row, `Bestiaire > ${displayName}`),
          maxBreakGauge: parseInteger(row.rupture, `Bestiaire > ${displayName} > Rupture`, 1),
          weaknesses: parseWeaknesses(row.faiblesses, `Bestiaire > ${displayName} > Faiblesses`),
        };
      }
      continue;
    }

    if (
      table.headers.includes('objet')
      && table.headers.includes('pile max')
      && table.headers.includes('stock initial')
      && table.headers.includes('puissance de base')
    ) {
      for (const row of table.rows) {
        const displayName = stripMarkdown(row.objet ?? '');
        const id = ITEM_NAME_TO_ID[normalizeKey(displayName)];
        if (!id) continue;
        items[id] = {
          id,
          name: displayName,
          maxStack: parseInteger(row['pile max'], `Objets > ${displayName} > Pile max`, 1),
          initialStock: parseInteger(row['stock initial'], `Objets > ${displayName} > Stock initial`, 0),
          power: parseInteger(row['puissance de base'], `Objets > ${displayName} > Puissance de base`, 1),
        };
      }
    }
  }

  for (const required of ['cassim', 'mahdi'] as const) {
    if (!protagonists[required]) {
      throw new Error(`Missing required protagonist "${required}" in references/docs/balancing.md.`);
    }
  }
  for (const required of ['al-ras-leader', 'al-ras-left'] as const) {
    if (!enemies[required]) {
      throw new Error(`Missing required enemy "${required}" in references/docs/balancing.md.`);
    }
  }
  for (const required of ['remedy_weak', 'fire_vial', 'stasis_hourglass'] as const) {
    if (!items[required]) {
      throw new Error(`Missing required item "${required}" in references/docs/balancing.md.`);
    }
  }

  return {
    protagonists: protagonists as BalancingData['protagonists'],
    enemies: enemies as Readonly<Record<BalancedEnemyId, EnemyBalance>>,
    items: items as Readonly<Record<BalancedItemId, ItemBalance>>,
  };
}

export const BALANCING: BalancingData = parseBalancingMarkdown(balancingMarkdown);
