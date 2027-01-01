import { describe, expect, it } from 'vitest';
import {
  choices, createManagement, equip, getHeroOutOfCombatAptitudes, getSpiritAptitudes, parseManagement, tabs, visibleTabIndices,
} from './management';

describe('chapter 3 preview', () => {
  it('keeps new game links locked and exposes only prologue menus', () => {
    const state = createManagement(false);
    expect(choices(state, 0, 0)).toEqual([]);
    expect(equip(state, 0, 0, null)).toBe(state);
    expect(visibleTabIndices(false).map(i => tabs[i])).toEqual([
      'Objets', 'Aptitudes', 'Charger/Sauvegarder', 'Paramètres',
    ]);
    expect(visibleTabIndices(true).map(i => tabs[i])).toEqual([
      'Objets', 'Aptitudes', 'Lien d’âme', 'Djinns', 'Charger/Sauvegarder', 'Paramètres',
    ]);
  });

  it('filters occupied spirits, associated passives and mastered slots separately', () => {
    const state = createManagement(true);
    expect(choices(state, 0, 0).map(s => s.id)).toEqual(['silat', 'marid', 'nasnas']);
    expect(choices(state, 0, 1).map(s => s.id)).toEqual(['silat']);
    expect(choices(state, 0, 3).map(s => s.id)).toEqual(['ifrit', 'nasnas']);
    expect(equip(state, 0, 3, 'marid')).toBe(state);
    expect(equip(state, 1, 2, 'silat')).toBe(state);
  });

  it('moves a mastered passive into the linked slot and clears only that slot on unlink', () => {
    const state = createManagement(true);
    const changed = equip(equip(state, 0, 3, 'nasnas'), 0, 0, 'marid');
    expect(changed.party[0]).toEqual(['marid', 'marid', null, 'nasnas']);
    const unlinked = equip(changed, 0, 0, null);
    expect(unlinked.party[0]).toEqual([null, null, null, 'nasnas']);
    expect(choices(unlinked, 0, 1)).toEqual([]);
    expect(state).toEqual(createManagement(true));
  });

  it('restores a valid save and rejects corrupted or incompatible links', () => {
    const state = createManagement(false);
    expect(parseManagement(JSON.stringify(state))).toEqual(state);
    for (const raw of [null, '{}', '{', 'null', JSON.stringify({ ...state, party: [[], []] })]) {
      expect(parseManagement(raw)).toBeUndefined();
    }
    state.party[0][1] = 'marid';
    expect(parseManagement(JSON.stringify(state))).toBeUndefined();
  });

  it('exposes the second Djinn aptitude only when mastery reaches 100%', () => {
    expect(getSpiritAptitudes('silat').map((a) => a.name)).toEqual(['Souffle du désert']);
    expect(getSpiritAptitudes('marid').map((a) => a.name)).toEqual(['Source vive', 'Éclat d’eau']);
    expect(getSpiritAptitudes('ifrit').map((a) => a.name)).toEqual(['Braise', 'Ardeur d’Ifrit']);
    expect(getSpiritAptitudes('nasnas').map((a) => a.name)).toEqual(['Onde de choc', 'Rempart d’argile']);
  });

  it('exposes only out-of-combat aptitudes in exploration management menus', () => {
    const preview = createManagement(true);
    // Neither Cassim+Sila’t nor Mahdi+Ifrit have an out-of-combat aptitude.
    expect(getHeroOutOfCombatAptitudes(preview, 0)).toEqual([]);
    expect(getHeroOutOfCombatAptitudes(preview, 1)).toEqual([]);

    // Linking Marid unlocks Source vive (hors combat) while hiding Éclat d’eau (combat only).
    const withMarid = equip(preview, 0, 0, 'marid');
    expect(getHeroOutOfCombatAptitudes(withMarid, 0).map(({ aptitude, source }) => [aptitude.name, source]))
      .toEqual([['Source vive', 'Marid']]);

    // Outside chapter 3 preview, linked spirits do not grant exploration aptitudes.
    expect(getHeroOutOfCombatAptitudes({ ...withMarid, preview: false }, 0)).toEqual([]);
  });
});

it('loads road coordinates only inside the playable section', () => {
  const snapshot = (position: unknown) => parseManagement(JSON.stringify({ ...createManagement(true), position }));
  expect(snapshot({ x: 1, z: 8 })?.position).toEqual({ x: 1, z: 8 });
  for (const point of [null, {}, { x: 5, z: 0 }, { x: 0, z: -7.5 }, { x: 0, z: '1' }]) {
    expect(snapshot(point)).toBeUndefined();
  }
});
