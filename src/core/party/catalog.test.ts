import { describe, expect, it } from 'vitest';
import {
  BATTLE_ITEMS,
  DJINN_APTITUDES,
  INITIAL_INVENTORY,
  PROTAGONIST_APTITUDES,
  getAmplifiedItemPower,
  getInnateAptitudes,
  getOutOfCombatBattleItems,
  getUnlockedDjinnAptitudes,
} from './catalog';

describe('Catalogue GDD des aptitudes et objets', () => {
  it('defines the innate and level aptitudes of every protagonist from GDD §2.1.2', () => {
    expect(getInnateAptitudes('cassim').map(({ name, rank, apCost }) => [name, rank, apCost]))
      .toEqual([['Frappe du calame', 1, 6]]);
    expect(PROTAGONIST_APTITUDES.cassim.map(({ name }) => name))
      .toEqual(['Frappe du calame', 'Entaille brisante', 'Jugement des Banou Sharif']);

    expect(getInnateAptitudes('mahdi').map(({ name, rank, apCost }) => [name, rank, apCost]))
      .toEqual([['Objet amplifié', 1, 5]]);
    expect(PROTAGONIST_APTITUDES.mahdi.map(({ name }) => name))
      .toEqual(['Objet amplifié', 'Poudre aveuglante', 'Danse des lames']);

    expect(getInnateAptitudes('lina').map(({ name, outOfCombat }) => [name, outOfCombat]))
      .toEqual([['Onguent apaisant', true]]);
    expect(PROTAGONIST_APTITUDES.lina.map(({ name }) => name))
      .toEqual(['Onguent apaisant', 'Épine toxique', 'Grâce de l’oasis']);

    expect(getInnateAptitudes('heider').map(({ name, rank }) => [name, rank]))
      .toEqual([['Onde de clarté', 1], ['Lame ancienne', 2]]);
    expect(PROTAGONIST_APTITUDES.yassine.map(({ name }) => name))
      .toEqual(['Mauvais augure', 'Cadran céleste', 'Alignement astral']);
    expect(PROTAGONIST_APTITUDES.badr.map(({ name }) => name))
      .toEqual(['Main leste', 'Frappe des failles', 'Assaut du pisteur']);
    expect(PROTAGONIST_APTITUDES.karim.map(({ name }) => name))
      .toEqual(['Rempart de la Shurta', 'Coup de pavois', 'Bouclier fraternel']);
  });

  it('unlocks each Djinn’s second aptitude at 100% mastery', () => {
    expect(Object.keys(DJINN_APTITUDES)).toHaveLength(12);
    expect(getUnlockedDjinnAptitudes('silat', 78).map(({ name }) => name))
      .toEqual(['Souffle du désert']);
    expect(getUnlockedDjinnAptitudes('silat', 100).map(({ name }) => name))
      .toEqual(['Souffle du désert', 'Mirage']);
    expect(getUnlockedDjinnAptitudes('ifrit', 100).map(({ name }) => name))
      .toEqual(['Braise', 'Ardeur d’Ifrit']);
    expect(getUnlockedDjinnAptitudes('marid', 100).map(({ name }) => name))
      .toEqual(['Source vive', 'Éclat d’eau']);
    expect(getUnlockedDjinnAptitudes('nasnas', 100).map(({ name }) => name))
      .toEqual(['Onde de choc', 'Rempart d’argile']);
  });

  it('starts the inventory with 3 Remèdes faibles, 2 Fioles de Feu and 5 Sabliers de stase', () => {
    expect(INITIAL_INVENTORY).toEqual({ remedy_weak: 3, fire_vial: 2, stasis_hourglass: 5 });
    expect(BATTLE_ITEMS.remedy_weak).toMatchObject({
      name: 'Remède faible', maxStack: 10, power: 30, amplifiable: true, outOfCombat: true,
    });
    expect(BATTLE_ITEMS.fire_vial).toMatchObject({
      name: 'Fiole de Feu', maxStack: 10, power: 15, element: 'fire', amplifiable: true, outOfCombat: false,
    });
    expect(BATTLE_ITEMS.stasis_hourglass).toMatchObject({
      name: 'Sablier de stase', maxStack: 5, power: 2, category: 'delay', amplifiable: false, outOfCombat: false,
    });
    expect(getAmplifiedItemPower(BATTLE_ITEMS.remedy_weak.power)).toBe(36);
    expect(getAmplifiedItemPower(BATTLE_ITEMS.fire_vial.power)).toBe(18);
    expect(getOutOfCombatBattleItems(INITIAL_INVENTORY).map(({ item, quantity }) => [item.id, quantity]))
      .toEqual([['remedy_weak', 3]]);
  });
});
