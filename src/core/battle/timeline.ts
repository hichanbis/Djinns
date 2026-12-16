import { Combatant, CommandKind } from './types';

export const COMMAND_DELAY_COST: Record<CommandKind, number> = {
  defend: -1,
  attack: 0,
  item: 0,
  divination: 0,
  banish: 1,
  magic_1: 2,
  magic_2: 3,
  magic_3: 4,
};

/**
 * Base tick interval derived from agility. Higher agility = lower tick interval.
 */
export function computeBaseInterval(agility: number): number {
  return Math.max(2, Math.round(20 - agility * 0.4));
}

/**
 * Initializes the timeline order at the start of combat based on agility.
 */
export function initializeTimeline(combatants: Combatant[]): Combatant[] {
  return combatants
    .map((c) => ({
      ...c,
      timelineTick: computeBaseInterval(c.agility),
      isFocused: false,
    }))
    .sort((a, b) => a.timelineTick - b.timelineTick || b.agility - a.agility);
}

/**
 * Computes the next timeline tick after a combatant chooses a command.
 * Enhance reduces the delay cost by 1 (minimum -1) if active.
 */
export function computeNextTick(
  combatant: Combatant,
  command: CommandKind,
  enhanced: boolean
): number {
  const baseInterval = computeBaseInterval(combatant.agility);
  const rawCost = COMMAND_DELAY_COST[command];
  const effectiveCost = enhanced ? Math.max(-1, rawCost - 1) : rawCost;
  return combatant.timelineTick + Math.max(1, baseInterval + effectiveCost * 2);
}

/**
 * Activates Enhance on a combatant by sacrificing N% of maxHp.
 * Returns null if the combatant does not have enough HP (> 1 HP must remain).
 */
export function applyEnhance(combatant: Combatant): Combatant | null {
  const cost = Math.ceil((combatant.maxHp * combatant.enhanceHpCostPct) / 100);
  if (combatant.hp <= cost) {
    return null;
  }
  return {
    ...combatant,
    hp: combatant.hp - cost,
    isEnhanced: true,
  };
}

/**
 * Applies weakness hit / Break logic to a target.
 * When breakGauge reaches 0, delays the enemy on the timeline and sets brokenTurns = 1.
 */
export function applyBreakHit(target: Combatant, amount = 1, delayTicks = 6): Combatant {
  const nextGauge = Math.max(0, target.breakGauge - amount);
  if (nextGauge === 0) {
    return {
      ...target,
      breakGauge: target.maxBreakGauge,
      brokenTurns: 1,
      isEnhanced: false,
      timelineTick: target.timelineTick + delayTicks,
    };
  }
  return {
    ...target,
    breakGauge: nextGauge,
  };
}

/**
 * Returns combatants sorted by their next turn on the timeline.
 */
export function sortTimeline(combatants: Combatant[]): Combatant[] {
  return [...combatants].sort((a, b) => a.timelineTick - b.timelineTick || b.agility - a.agility);
}
