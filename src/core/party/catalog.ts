import { BALANCING } from '../balancing';
import type { CommandKind, ElementType } from '../battle/types';

export type AptitudeType = 'physical' | ElementType;
export type AptitudeCategory = 'damage' | 'heal' | 'buff' | 'nerf';
export type AptitudeRank = 1 | 2 | 3;
export type AptitudeTarget = 'enemy' | 'all_enemies' | 'ally' | 'all_allies' | 'self' | 'item';
export type AptitudeUnlock = 'innate' | 'level' | 'link' | 'mastery';

export type ProtagonistId = 'cassim' | 'mahdi' | 'lina' | 'heider' | 'yassine' | 'badr' | 'karim';
export type DjinnCatalogId =
  | 'ifrit' | 'afrit' | 'karb'
  | 'marid' | 'mared' | 'dandan'
  | 'sila' | 'silat' | 'vetala'
  | 'nasnas' | 'nassar' | 'zahar';

export interface AptitudeDefinition {
  readonly id: string;
  readonly name: string;
  readonly type: AptitudeType;
  readonly categories: readonly AptitudeCategory[];
  readonly rank: AptitudeRank;
  readonly apCost: number;
  readonly description: string;
  readonly target: AptitudeTarget;
  readonly unlock: AptitudeUnlock;
  readonly outOfCombat?: boolean;
}

export type BattleItemId = 'remedy_weak' | 'fire_vial' | 'stasis_hourglass';

export interface BattleItemDefinition {
  readonly id: BattleItemId;
  readonly name: string;
  readonly family: string;
  readonly menuCategory: 'Soins' | 'Combat';
  readonly category: 'heal' | 'damage' | 'delay';
  readonly element?: ElementType;
  readonly maxStack: number;
  readonly power: number;
  readonly amplifiable: boolean;
  readonly outOfCombat: boolean;
  readonly description: string;
}

export const RANK_COMMAND_KIND: Record<AptitudeRank, Extract<CommandKind, 'magic_1' | 'magic_2' | 'magic_3'>> = {
  1: 'magic_1',
  2: 'magic_2',
  3: 'magic_3',
};

export const APTITUDE_TYPE_LABELS: Record<AptitudeType, string> = {
  physical: 'Physique',
  water: 'Eau',
  fire: 'Feu',
  wind: 'Vent',
  earth: 'Terre',
};

export const APTITUDE_CATEGORY_LABELS: Record<AptitudeCategory, string> = {
  damage: 'Damage',
  heal: 'Heal',
  buff: 'Buff',
  nerf: 'Nerf',
};

export const MAHDI_AMPLIFY_MULTIPLIER = 1.2;

export function getAmplifiedItemPower(basePower: number): number {
  return Math.round(basePower * MAHDI_AMPLIFY_MULTIPLIER);
}

/**
 * Catalogue complet des aptitudes des protagonistes selon GDD §2.1.2.
 */
export const PROTAGONIST_APTITUDES: Readonly<Record<ProtagonistId, readonly AptitudeDefinition[]>> = {
  cassim: [
    {
      id: 'frappe_du_calame',
      name: 'Frappe du calame',
      type: 'physical',
      categories: ['damage'],
      rank: 1,
      apCost: 6,
      description: 'Dégâts physiques faibles sur 1 ennemi.',
      target: 'enemy',
      unlock: 'innate',
    },
    {
      id: 'entaille_brisante',
      name: 'Entaille brisante',
      type: 'physical',
      categories: ['damage', 'nerf'],
      rank: 2,
      apCost: 12,
      description: 'Dégâts physiques modérés sur 1 ennemi ; réduit sa Défense (2 tours).',
      target: 'enemy',
      unlock: 'level',
    },
    {
      id: 'jugement_des_banou_sharif',
      name: 'Jugement des Banou Sharif',
      type: 'physical',
      categories: ['damage'],
      rank: 3,
      apCost: 20,
      description: 'Dégâts physiques lourds sur 1 ennemi (bonus si cible en Rupture).',
      target: 'enemy',
      unlock: 'level',
    },
  ],
  mahdi: [
    {
      id: 'objet_amplifie',
      name: 'Objet amplifié',
      type: 'physical',
      categories: ['buff'],
      rank: 1,
      apCost: 5,
      description: 'Utilise un objet en améliorant son efficacité de 20 %.',
      target: 'item',
      unlock: 'innate',
    },
    {
      id: 'poudre_aveuglante',
      name: 'Poudre aveuglante',
      type: 'physical',
      categories: ['nerf'],
      rank: 2,
      apCost: 12,
      description: 'Réduit la Précision d’1 ennemi (2 tours).',
      target: 'enemy',
      unlock: 'level',
    },
    {
      id: 'danse_des_lames',
      name: 'Danse des lames',
      type: 'physical',
      categories: ['nerf'],
      rank: 3,
      apCost: 20,
      description: 'Réduit la Précision de tous les ennemis (2 tours).',
      target: 'all_enemies',
      unlock: 'level',
    },
  ],
  lina: [
    {
      id: 'onguent_apaisant',
      name: 'Onguent apaisant',
      type: 'water',
      categories: ['heal'],
      rank: 1,
      apCost: 5,
      description: 'Restaure des HP faibles à 1 allié et dissipe le Poison (hors combat).',
      target: 'ally',
      unlock: 'innate',
      outOfCombat: true,
    },
    {
      id: 'epine_toxique',
      name: 'Épine toxique',
      type: 'earth',
      categories: ['damage', 'nerf'],
      rank: 2,
      apCost: 12,
      description: 'Dégâts de Terre modérés sur 1 ennemi et applique Poison.',
      target: 'enemy',
      unlock: 'level',
    },
    {
      id: 'grace_de_loasis',
      name: 'Grâce de l’oasis',
      type: 'water',
      categories: ['heal'],
      rank: 3,
      apCost: 20,
      description: 'Restaure des HP lourds à toute l’équipe (hors combat).',
      target: 'all_allies',
      unlock: 'level',
      outOfCombat: true,
    },
  ],
  heider: [
    {
      id: 'onde_de_clarte',
      name: 'Onde de clarté',
      type: 'wind',
      categories: ['damage', 'nerf'],
      rank: 1,
      apCost: 6,
      description: 'Dégâts de Vent faibles sur 1 ennemi ; retarde son tour de +1.',
      target: 'enemy',
      unlock: 'innate',
    },
    {
      id: 'lame_ancienne',
      name: 'Lame ancienne',
      type: 'physical',
      categories: ['damage'],
      rank: 2,
      apCost: 12,
      description: 'Dégâts physiques modérés sur 1 ennemi.',
      target: 'enemy',
      unlock: 'innate',
    },
  ],
  yassine: [
    {
      id: 'mauvais_augure',
      name: 'Mauvais augure',
      type: 'wind',
      categories: ['nerf'],
      rank: 1,
      apCost: 6,
      description: 'Réduit Défense et Esquive d’1 ennemi (3 tours).',
      target: 'enemy',
      unlock: 'innate',
    },
    {
      id: 'cadran_celeste',
      name: 'Cadran céleste',
      type: 'wind',
      categories: ['buff'],
      rank: 2,
      apCost: 12,
      description: 'Augmente l’Agilité de toute l’équipe (3 tours).',
      target: 'all_allies',
      unlock: 'level',
    },
    {
      id: 'alignement_astral',
      name: 'Alignement astral',
      type: 'wind',
      categories: ['buff'],
      rank: 3,
      apCost: 20,
      description: 'Augmente Force et Intelligence de toute l’équipe (3 tours).',
      target: 'all_allies',
      unlock: 'level',
    },
  ],
  badr: [
    {
      id: 'main_leste',
      name: 'Main leste',
      type: 'physical',
      categories: ['damage'],
      rank: 1,
      apCost: 5,
      description: 'Dégâts physiques faibles sur 1 ennemi + chance de voler un objet.',
      target: 'enemy',
      unlock: 'innate',
    },
    {
      id: 'frappe_des_failles',
      name: 'Frappe des failles',
      type: 'physical',
      categories: ['damage'],
      rank: 2,
      apCost: 12,
      description: 'Dégâts physiques modérés sur 1 ennemi (taux critique élevé).',
      target: 'enemy',
      unlock: 'level',
    },
    {
      id: 'assaut_du_pisteur',
      name: 'Assaut du pisteur',
      type: 'physical',
      categories: ['damage'],
      rank: 3,
      apCost: 20,
      description: 'Dégâts physiques lourds sur 1 ennemi ; ignore la Garde.',
      target: 'enemy',
      unlock: 'level',
    },
  ],
  karim: [
    {
      id: 'rempart_de_la_shurta',
      name: 'Rempart de la Shurta',
      type: 'physical',
      categories: ['buff'],
      rank: 1,
      apCost: 6,
      description: 'Attire les attaques mono-cibles (Provocation) et réduit les dégâts subis (2 tours).',
      target: 'self',
      unlock: 'innate',
    },
    {
      id: 'coup_de_pavois',
      name: 'Coup de pavois',
      type: 'physical',
      categories: ['damage', 'nerf'],
      rank: 2,
      apCost: 12,
      description: 'Dégâts physiques modérés sur 1 ennemi ; réduit sa Force (2 tours).',
      target: 'enemy',
      unlock: 'level',
    },
    {
      id: 'bouclier_fraternel',
      name: 'Bouclier fraternel',
      type: 'physical',
      categories: ['buff'],
      rank: 3,
      apCost: 20,
      description: 'Augmente la Défense de toute l’équipe (3 tours).',
      target: 'all_allies',
      unlock: 'level',
    },
  ],
};

/**
 * Catalogue complet des aptitudes des Djinns selon GDD §2.1.2 & §2.4.1.
 * Chaque Djinn confère [base, mastery100].
 */
export const DJINN_APTITUDES: Readonly<Record<DjinnCatalogId, readonly [AptitudeDefinition, AptitudeDefinition]>> = {
  ifrit: [
    {
      id: 'braise',
      name: 'Braise',
      type: 'fire',
      categories: ['damage'],
      rank: 1,
      apCost: 6,
      description: 'Dégâts de Feu faibles sur 1 ennemi.',
      target: 'enemy',
      unlock: 'link',
    },
    {
      id: 'ardeur_difrit',
      name: 'Ardeur d’Ifrit',
      type: 'fire',
      categories: ['buff'],
      rank: 2,
      apCost: 12,
      description: 'Augmente la Force de toute l’équipe (3 tours).',
      target: 'all_allies',
      unlock: 'mastery',
    },
  ],
  afrit: [
    {
      id: 'colonne_de_braises',
      name: 'Colonne de braises',
      type: 'fire',
      categories: ['damage'],
      rank: 2,
      apCost: 12,
      description: 'Dégâts de Feu modérés sur tous les ennemis.',
      target: 'all_enemies',
      unlock: 'link',
    },
    {
      id: 'souffle_ardent',
      name: 'Souffle ardent',
      type: 'fire',
      categories: ['nerf'],
      rank: 3,
      apCost: 20,
      description: 'Applique Brûlure et réduit la Défense de tous les ennemis (3 tours).',
      target: 'all_enemies',
      unlock: 'mastery',
    },
  ],
  karb: [
    {
      id: 'embrasement',
      name: 'Embrasement',
      type: 'fire',
      categories: ['buff'],
      rank: 2,
      apCost: 12,
      description: 'Augmente Force et Intelligence de toute l’équipe (3 tours).',
      target: 'all_allies',
      unlock: 'link',
    },
    {
      id: 'fournaise_de_karb',
      name: 'Fournaise de Karb',
      type: 'fire',
      categories: ['damage', 'nerf'],
      rank: 3,
      apCost: 20,
      description: 'Dégâts de Feu lourds sur tous les ennemis + applique Brûlure.',
      target: 'all_enemies',
      unlock: 'mastery',
    },
  ],
  marid: [
    {
      id: 'source_vive',
      name: 'Source vive',
      type: 'water',
      categories: ['heal'],
      rank: 1,
      apCost: 5,
      description: 'Restaure des HP faibles à 1 allié (hors combat).',
      target: 'ally',
      unlock: 'link',
      outOfCombat: true,
    },
    {
      id: 'eclat_deau',
      name: 'Éclat d’eau',
      type: 'water',
      categories: ['damage'],
      rank: 2,
      apCost: 12,
      description: 'Dégâts d’Eau modérés sur 1 ennemi.',
      target: 'enemy',
      unlock: 'mastery',
    },
  ],
  mared: [
    {
      id: 'vague_purifiante',
      name: 'Vague purifiante',
      type: 'water',
      categories: ['damage'],
      rank: 2,
      apCost: 12,
      description: 'Dégâts d’Eau modérés sur tous les ennemis.',
      target: 'all_enemies',
      unlock: 'link',
    },
    {
      id: 'pluie_salvatrice',
      name: 'Pluie salvatrice',
      type: 'water',
      categories: ['heal'],
      rank: 3,
      apCost: 20,
      description: 'Restaure des HP lourds à toute l’équipe et dissipe toutes les altérations (hors combat).',
      target: 'all_allies',
      unlock: 'mastery',
      outOfCombat: true,
    },
  ],
  dandan: [
    {
      id: 'deluge_primordial',
      name: 'Déluge primordial',
      type: 'water',
      categories: ['damage', 'nerf'],
      rank: 2,
      apCost: 12,
      description: 'Dégâts d’Eau modérés sur tous les ennemis ; dissipe leurs buffs.',
      target: 'all_enemies',
      unlock: 'link',
    },
    {
      id: 'renaissance_des_flots',
      name: 'Renaissance des flots',
      type: 'water',
      categories: ['heal'],
      rank: 3,
      apCost: 20,
      description: 'Ranime 1 allié K.O. avec 100 % de ses HP et dissipe ses altérations (hors combat).',
      target: 'ally',
      unlock: 'mastery',
      outOfCombat: true,
    },
  ],
  sila: [
    {
      id: 'rafale',
      name: 'Rafale',
      type: 'wind',
      categories: ['damage'],
      rank: 1,
      apCost: 6,
      description: 'Dégâts de Vent faibles sur 1 ennemi.',
      target: 'enemy',
      unlock: 'link',
    },
    {
      id: 'vent_portant',
      name: 'Vent portant',
      type: 'wind',
      categories: ['buff'],
      rank: 2,
      apCost: 12,
      description: 'Augmente l’Agilité de toute l’équipe (3 tours).',
      target: 'all_allies',
      unlock: 'mastery',
    },
  ],
  silat: [
    {
      id: 'souffle_du_desert',
      name: 'Souffle du désert',
      type: 'wind',
      categories: ['damage', 'nerf'],
      rank: 2,
      apCost: 12,
      description: 'Dégâts de Vent modérés sur tous les ennemis ; retarde leur tour de +1.',
      target: 'all_enemies',
      unlock: 'link',
    },
    {
      id: 'mirage',
      name: 'Mirage',
      type: 'wind',
      categories: ['buff'],
      rank: 3,
      apCost: 20,
      description: 'Augmente fortement l’Esquive et l’Agilité de toute l’équipe (3 tours).',
      target: 'all_allies',
      unlock: 'mastery',
    },
  ],
  vetala: [
    {
      id: 'alize_souverain',
      name: 'Alizé souverain',
      type: 'wind',
      categories: ['buff'],
      rank: 2,
      apCost: 12,
      description: 'Avance le prochain tour de toute l’équipe sur la timeline.',
      target: 'all_allies',
      unlock: 'link',
    },
    {
      id: 'tempete_de_vetala',
      name: 'Tempête de Vetala',
      type: 'wind',
      categories: ['damage', 'nerf'],
      rank: 3,
      apCost: 20,
      description: 'Dégâts de Vent lourds sur tous les ennemis ; réduit leur Agilité (3 tours).',
      target: 'all_enemies',
      unlock: 'mastery',
    },
  ],
  nasnas: [
    {
      id: 'onde_de_choc',
      name: 'Onde de choc',
      type: 'earth',
      categories: ['damage'],
      rank: 1,
      apCost: 6,
      description: 'Dégâts de Terre faibles sur 1 ennemi.',
      target: 'enemy',
      unlock: 'link',
    },
    {
      id: 'rempart_dargile',
      name: 'Rempart d’argile',
      type: 'earth',
      categories: ['buff'],
      rank: 2,
      apCost: 12,
      description: 'Augmente la Défense et réduit les dégâts subis d’1 allié (3 tours).',
      target: 'ally',
      unlock: 'mastery',
    },
  ],
  nassar: [
    {
      id: 'faille_tellurique',
      name: 'Faille tellurique',
      type: 'earth',
      categories: ['damage', 'nerf'],
      rank: 2,
      apCost: 12,
      description: 'Dégâts de Terre modérés sur tous les ennemis ; réduit leur Défense (2 tours).',
      target: 'all_enemies',
      unlock: 'link',
    },
    {
      id: 'bastion_tellurique',
      name: 'Bastion tellurique',
      type: 'earth',
      categories: ['buff'],
      rank: 3,
      apCost: 20,
      description: 'Augmente la Défense et réduit les dégâts subis par toute l’équipe (3 tours).',
      target: 'all_allies',
      unlock: 'mastery',
    },
  ],
  zahar: [
    {
      id: 'egide_de_pierre',
      name: 'Égide de pierre',
      type: 'earth',
      categories: ['buff'],
      rank: 2,
      apCost: 12,
      description: 'Immunise toute l’équipe à la Rupture (2 tours).',
      target: 'all_allies',
      unlock: 'link',
    },
    {
      id: 'seisme_du_sanctuaire',
      name: 'Séisme du sanctuaire',
      type: 'earth',
      categories: ['damage'],
      rank: 3,
      apCost: 20,
      description: 'Dégâts de Terre lourds sur tous les ennemis + double impact Rupture.',
      target: 'all_enemies',
      unlock: 'mastery',
    },
  ],
};

/**
 * Objets consommables disponibles dans la vertical slice (GDD §2.1.3 & §2.7).
 */
export const BATTLE_ITEM_ORDER: readonly BattleItemId[] = ['remedy_weak', 'fire_vial', 'stasis_hourglass'];

export const BATTLE_ITEMS: Readonly<Record<BattleItemId, BattleItemDefinition>> = {
  remedy_weak: {
    id: 'remedy_weak',
    name: BALANCING.items.remedy_weak.name,
    family: 'Remède',
    menuCategory: 'Soins',
    category: 'heal',
    maxStack: BALANCING.items.remedy_weak.maxStack,
    power: BALANCING.items.remedy_weak.power,
    amplifiable: true,
    outOfCombat: true,
    description: `Restaure ${BALANCING.items.remedy_weak.power} PV à 1 allié blessé.`,
  },
  fire_vial: {
    id: 'fire_vial',
    name: BALANCING.items.fire_vial.name,
    family: 'Fiole',
    menuCategory: 'Combat',
    category: 'damage',
    element: 'fire',
    maxStack: BALANCING.items.fire_vial.maxStack,
    power: BALANCING.items.fire_vial.power,
    amplifiable: true,
    outOfCombat: false,
    description: 'Inflige des dégâts de Feu très faibles sur 1 ennemi ; entame la Rupture si faiblesse.',
  },
  stasis_hourglass: {
    id: 'stasis_hourglass',
    name: BALANCING.items.stasis_hourglass.name,
    family: 'Sablier',
    menuCategory: 'Combat',
    category: 'delay',
    maxStack: BALANCING.items.stasis_hourglass.maxStack,
    power: BALANCING.items.stasis_hourglass.power,
    amplifiable: false,
    outOfCombat: false,
    description: `Retarde le prochain tour d’1 ennemi de +${BALANCING.items.stasis_hourglass.power} (repousse aussi un Focus sans l’annuler ; non cumulable avant son prochain tour).`,
  },
};

export const INITIAL_INVENTORY: Readonly<Record<BattleItemId, number>> = {
  remedy_weak: BALANCING.items.remedy_weak.initialStock,
  fire_vial: BALANCING.items.fire_vial.initialStock,
  stasis_hourglass: BALANCING.items.stasis_hourglass.initialStock,
};

export function createInitialInventory(): Record<BattleItemId, number> {
  return { ...INITIAL_INVENTORY };
}

export function getInnateAptitudes(protagonistId: ProtagonistId): readonly AptitudeDefinition[] {
  return PROTAGONIST_APTITUDES[protagonistId].filter((aptitude) => aptitude.unlock === 'innate');
}

export function getOutOfCombatBattleItems(
  inventory: Readonly<Record<BattleItemId, number>>,
): readonly { item: BattleItemDefinition; quantity: number }[] {
  return BATTLE_ITEM_ORDER
    .map((id) => ({ item: BATTLE_ITEMS[id], quantity: inventory[id] ?? 0 }))
    .filter(({ item, quantity }) => item.outOfCombat && quantity > 0);
}

export function getUnlockedDjinnAptitudes(djinnId: DjinnCatalogId, mastery: number): readonly AptitudeDefinition[] {
  const [base, mastered] = DJINN_APTITUDES[djinnId];
  return mastery >= 100 ? [base, mastered] : [base];
}

export function getAptitudeById(id: string): AptitudeDefinition | undefined {
  for (const list of Object.values(PROTAGONIST_APTITUDES)) {
    const found = list.find((aptitude) => aptitude.id === id);
    if (found) return found;
  }
  for (const list of Object.values(DJINN_APTITUDES)) {
    const found = list.find((aptitude) => aptitude.id === id);
    if (found) return found;
  }
  return undefined;
}

export function formatAptitudeDetail(aptitude: AptitudeDefinition, source?: string): string {
  const typeLabel = APTITUDE_TYPE_LABELS[aptitude.type];
  const categoryLabel = aptitude.categories.map((cat) => APTITUDE_CATEGORY_LABELS[cat]).join(' / ');
  const delay = aptitude.rank + 1;
  const prefix = source ? `${source} · ` : '';
  return `${prefix}${typeLabel} · ${categoryLabel} · Rang ${aptitude.rank} · ${aptitude.apCost} AP · Délai +${delay} · ${aptitude.description}`;
}
