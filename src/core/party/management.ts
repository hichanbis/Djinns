import { validCheckpoint } from '../exploration/road';
import type { MovementVector } from '../exploration/locomotion';
import {
  DJINN_APTITUDES,
  getInnateAptitudes,
  getUnlockedDjinnAptitudes,
  type AptitudeDefinition,
} from './catalog';

export const tabs = ['Objets', 'Aptitudes', 'Lien d’âme', 'Djinns', 'Charger/Sauvegarder', 'Paramètres'] as const;
export const prologueTabIndices = [0, 1, 4, 5] as const;
export function visibleTabIndices(preview: boolean): readonly number[] {
  return preview ? [0, 1, 2, 3, 4, 5] : prologueTabIndices;
}
export const heroes = ['Cassim', 'Mahdi'] as const;
export const heroIds = ['cassim', 'mahdi'] as const;
export const slots = ['Djinn lié', 'Passif lié', 'Passif maîtrisé 1', 'Passif maîtrisé 2'] as const;

// Example inventory for the chapter 3 preview only. Never applied to the ambush.
export const spirits = [
  { id: 'silat', name: 'Sila’t', element: 'Vent', rank: 'Majeur', mastery: 78, cost: 15,
    skill: DJINN_APTITUDES.silat[0].name, masterySkill: DJINN_APTITUDES.silat[1].name,
    bonus: 'ATQ +12, INT +8', passive: 'Esprit léger', effect: 'Esquive +5 %, vitesse accrue' },
  { id: 'marid', name: 'Marid', element: 'Eau', rank: 'Mineur', mastery: 100, cost: 10,
    skill: DJINN_APTITUDES.marid[0].name, masterySkill: DJINN_APTITUDES.marid[1].name,
    bonus: 'INT +6', passive: 'Immunité au poison', effect: 'Protège contre le poison' },
  { id: 'ifrit', name: 'Ifrit', element: 'Feu', rank: 'Mineur', mastery: 100, cost: 12,
    skill: DJINN_APTITUDES.ifrit[0].name, masterySkill: DJINN_APTITUDES.ifrit[1].name,
    bonus: 'ATQ +8', passive: 'Ardeur', effect: 'Attaque +5 %' },
  { id: 'nasnas', name: 'Nasnas', element: 'Terre', rank: 'Mineur', mastery: 100, cost: 10,
    skill: DJINN_APTITUDES.nasnas[0].name, masterySkill: DJINN_APTITUDES.nasnas[1].name,
    bonus: 'VIT +5', passive: 'Peau de pierre', effect: 'Défense +5 %' },
] as const;
export type SpiritId = typeof spirits[number]['id'];
export type Hero = 0 | 1;
export type Slot = 0 | 1 | 2 | 3;
type Loadout = [SpiritId | null, SpiritId | null, SpiritId | null, SpiritId | null];
export interface Management {
  preview: boolean;
  party: [Loadout, Loadout];
}

export function createManagement(preview: boolean): Management {
  return { preview, party: [['silat', 'silat', 'marid', null], ['ifrit', 'ifrit', null, null]] };
}

export function getSpirit(id: SpiritId | null) {
  return spirits.find(spirit => spirit.id === id);
}

export function getSpiritAptitudes(id: SpiritId | null): readonly AptitudeDefinition[] {
  const spirit = getSpirit(id);
  if (!spirit) return [];
  return getUnlockedDjinnAptitudes(spirit.id, spirit.mastery);
}

export function getHeroOutOfCombatAptitudes(
  state: Management,
  hero: Hero,
): readonly { aptitude: AptitudeDefinition; source?: string }[] {
  const innate = getInnateAptitudes(heroIds[hero])
    .filter((aptitude) => Boolean(aptitude.outOfCombat))
    .map((aptitude) => ({ aptitude }));
  const linked = state.preview ? getSpirit(state.party[hero][0]) : undefined;
  const fromSpirit = linked
    ? getSpiritAptitudes(linked.id)
      .filter((aptitude) => Boolean(aptitude.outOfCombat))
      .map((aptitude) => ({ aptitude, source: linked.name }))
    : [];
  return [...innate, ...fromSpirit];
}

export function choices(state: Management, hero: Hero, slot: Slot) {
  if (!state.preview) return [];
  const loadout = state.party[hero];
  return spirits.filter(({ id, mastery }) => {
    if (slot === 0) return state.party[1 - hero][0] !== id;
    if (slot === 1) return loadout[0] === id;
    return mastery === 100 && loadout[0] !== id && loadout[slot === 2 ? 3 : 2] !== id;
  });
}

export function equip(state: Management, hero: Hero, slot: Slot, id: SpiritId | null): Management {
  if (!state.preview || (id && !choices(state, hero, slot).some(choice => choice.id === id))) return state;
  const party: Management['party'] = [[...state.party[0]], [...state.party[1]]];
  const loadout = party[hero];
  loadout[slot] = id;
  if (slot === 0) {
    loadout[1] = id;
    if (loadout[2] === id) loadout[2] = null;
    if (loadout[3] === id) loadout[3] = null;
  }
  return { ...state, party };
}

export type RoadSave = Management & { position?: MovementVector };

export function parseManagement(raw: string | null): RoadSave | undefined {
  if (!raw) return;
  try {
    const state = JSON.parse(raw);
    if (typeof state?.preview !== 'boolean' || !Array.isArray(state.party) || state.party.length !== 2
      || !state.party.every((row: unknown) => Array.isArray(row) && row.length === 4)) return;
    for (const hero of [0, 1] as const) {
      for (const slot of [0, 1, 2, 3] as const) {
        const id = state.party[hero][slot];
        if (id !== null && !choices({ ...state, preview: true }, hero, slot).some(s => s.id === id)) return;
      }
    }
    const { preview, party, position } = state;
    if (position === undefined) return { preview, party };
    if (validCheckpoint(position)) return { preview, party, position };
  } catch {
    return;
  }
}
