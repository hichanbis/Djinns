import { describe, expect, it } from 'vitest';
import { BALANCING, parseBalancingMarkdown } from './balancing';

describe('Équilibrage chargé depuis references/docs/balancing.md', () => {
  it('loads protagonists, ambush enemies and consumable items from balancing.md', () => {
    expect(BALANCING.protagonists.cassim).toEqual({
      id: 'cassim',
      name: 'Cassim',
      vitality: 10,
      strength: 10,
      agility: 10,
      intelligence: 10,
      willpower: 10,
    });
    expect(BALANCING.protagonists.mahdi).toEqual({
      id: 'mahdi',
      name: 'Mahdi',
      vitality: 9,
      strength: 8,
      agility: 12,
      intelligence: 10,
      willpower: 9,
    });
    expect(BALANCING.protagonists.lina).toBeUndefined();

    expect(BALANCING.enemies['al-ras-leader']).toEqual({
      id: 'al-ras-leader',
      name: 'Homme d’Al Ras',
      vitality: 8,
      strength: 8,
      agility: 9,
      intelligence: 4,
      willpower: 0,
      maxBreakGauge: 1,
      weaknesses: [],
    });
    expect(BALANCING.enemies['al-ras-left']).toEqual({
      id: 'al-ras-left',
      name: 'Sbire d’Al Ras',
      vitality: 7,
      strength: 7,
      agility: 7,
      intelligence: 3,
      willpower: 0,
      maxBreakGauge: 1,
      weaknesses: [],
    });

    expect(BALANCING.items).toEqual({
      remedy_weak: { id: 'remedy_weak', name: 'Remède faible', maxStack: 10, initialStock: 3, power: 30 },
      fire_vial: { id: 'fire_vial', name: 'Fiole de Feu', maxStack: 10, initialStock: 2, power: 15 },
      stasis_hourglass: { id: 'stasis_hourglass', name: 'Sablier de stase', maxStack: 5, initialStock: 5, power: 2 },
    });
  });

  it('parses enemy weaknesses, break gauges, and plain numeric edits in tables', () => {
    const sample = `
## Protagonistes
| Personnage | Statut | VIT | FOR | AGI | INT | VOL |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: |
| **Cassim** | Implémenté | 11 | 12 | 10 | 9 | 10 |
| **Mahdi** | Implémenté | 8 | 8 | 14 | 10 | 9 |

## Ennemis
| Ennemi | VIT | FOR | AGI | INT | VOL | Rupture | Faiblesses |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| **Homme d'Al Ras** | 9 | 9 | 8 | 5 | 0 | 2 | Feu, Vent |
| **Sbire d’Al Ras** | 6 | 6 | 7 | 3 | 0 | 1 | Eau |

## Objets
| Objet | Pile max | Stock initial | Puissance de base |
| :--- | ---: | ---: | ---: |
| **Remède faible** | 8 | 4 | 35 |
| **Fiole de Feu** | 10 | 3 | 12 |
| **Sablier de stase** | 5 | 2 | +2 tours |
`;
    const parsed = parseBalancingMarkdown(sample);
    expect(parsed.protagonists.cassim.vitality).toBe(11);
    expect(parsed.protagonists.mahdi.agility).toBe(14);
    expect(parsed.enemies['al-ras-leader']).toMatchObject({
      vitality: 9, maxBreakGauge: 2, weaknesses: ['fire', 'wind'],
    });
    expect(parsed.enemies['al-ras-left']).toMatchObject({
      maxBreakGauge: 1, weaknesses: ['water'],
    });
    expect(parsed.items.remedy_weak).toMatchObject({ maxStack: 8, initialStock: 4, power: 35 });
    expect(parsed.items.fire_vial).toMatchObject({ initialStock: 3, power: 12 });
    expect(parsed.items.stasis_hourglass).toMatchObject({ initialStock: 2, power: 2 });
  });

  it('fails loudly when a required entry or weakness element is invalid', () => {
    expect(() => parseBalancingMarkdown('# Vide')).toThrow(/Missing required protagonist "cassim"/);

    const badElement = `
| Personnage | VIT | FOR | AGI | INT | VOL |
| :--- | ---: | ---: | ---: | ---: | ---: |
| Cassim | 10 | 10 | 10 | 10 | 10 |
| Mahdi | 9 | 8 | 12 | 10 | 9 |

| Ennemi | VIT | FOR | AGI | INT | VOL | Rupture | Faiblesses |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| Homme d'Al Ras | 8 | 8 | 9 | 4 | 0 | 1 | Foudre |
| Sbire d'Al Ras | 7 | 7 | 7 | 3 | 0 | 1 | Aucune |
`;
    expect(() => parseBalancingMarkdown(badElement)).toThrow(/Unknown weakness element "foudre"/);
  });
});
