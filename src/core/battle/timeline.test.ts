import { describe, expect, it } from 'vitest';
import {
  applyBreakHit,
  applyEnhance,
  computeNextTick,
  initializeTimeline,
} from './timeline';
import { Combatant } from './types';

function makeCombatant(overrides: Partial<Combatant> = {}): Combatant {
  return {
    id: 'cassim',
    name: 'Cassim',
    team: 'player',
    agility: 15,
    hp: 100,
    maxHp: 100,
    mp: 40,
    maxMp: 40,
    timelineTick: 0,
    isFocused: false,
    breakGauge: 2,
    maxBreakGauge: 2,
    brokenTurns: 0,
    isEnhanced: false,
    enhanceHpCostPct: 15,
    enhancePowerPct: 20,
    weaknesses: ['fire'],
    ...overrides,
  };
}

describe('Focus Time Battle timeline', () => {
  it('orders combatants by agility on initialization', () => {
    // Arrange
    const cassim = makeCombatant({ id: 'cassim', agility: 18 });
    const djinn = makeCombatant({ id: 'djinn', team: 'enemy', agility: 10 });

    // Act
    const ordered = initializeTimeline([djinn, cassim]);

    // Assert
    expect(ordered.map((c) => c.id)).toEqual(['cassim', 'djinn']);
  });

  it('delays magic_3 more than defend and reduces delay when enhanced', () => {
    // Arrange
    const hero = makeCombatant({ timelineTick: 10, agility: 15 });

    // Act
    const defendTick = computeNextTick(hero, 'defend', false);
    const magicTick = computeNextTick(hero, 'magic_3', false);
    const enhancedMagicTick = computeNextTick(hero, 'magic_3', true);

    // Assert
    expect(defendTick).toBeLessThan(magicTick);
    expect(enhancedMagicTick).toBeLessThan(magicTick);
  });

  it('sacrifices HP to activate Enhance and prevents lethal self-sacrifice', () => {
    // Arrange
    const healthy = makeCombatant({ hp: 100, maxHp: 100, enhanceHpCostPct: 15 });
    const lowHp = makeCombatant({ hp: 10, maxHp: 100, enhanceHpCostPct: 15 });

    // Act
    const enhanced = applyEnhance(healthy);
    const denied = applyEnhance(lowHp);

    // Assert
    expect(enhanced?.hp).toBe(85);
    expect(enhanced?.isEnhanced).toBe(true);
    expect(denied).toBeNull();
  });

  it('breaks enemy when breakGauge reaches 0, delaying timeline and clearing Enhance', () => {
    // Arrange
    const enemy = makeCombatant({
      id: 'karb-minor',
      team: 'enemy',
      timelineTick: 12,
      breakGauge: 1,
      maxBreakGauge: 3,
      isEnhanced: true,
    });

    // Act
    const broken = applyBreakHit(enemy, 1, 6);

    // Assert
    expect(broken.brokenTurns).toBe(1);
    expect(broken.isEnhanced).toBe(false);
    expect(broken.timelineTick).toBe(18);
    expect(broken.breakGauge).toBe(3);
  });
});
