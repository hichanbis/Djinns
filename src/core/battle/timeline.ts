import { Combatant, CommandKind } from './types';

export const COMMAND_DELAY_COST: Record<CommandKind, number> = {
  defend: 0,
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
export function initializeTimeline<T extends Combatant>(combatants: readonly T[]): T[] {
  return combatants
    .map((c) => ({
      ...c,
      timelineTick: computeBaseInterval(c.agility),
      isFocused: false,
    }))
    .sort((a, b) => a.timelineTick - b.timelineTick || b.agility - a.agility);
}

/**
 * Bravoure shortens aptitudes by one timeline unit.
 */
export function computeCommandDelay(command: CommandKind, enhanced: boolean): number {
  const cost = COMMAND_DELAY_COST[command];
  return enhanced && (command === 'magic_1' || command === 'magic_2' || command === 'magic_3')
    ? cost - 1
    : cost;
}

/**
 * Computes the next timeline tick with the agility interval and command delay.
 */
export function computeNextTick(
  combatant: Combatant,
  command: CommandKind,
  enhanced: boolean
): number {
  const baseInterval = computeBaseInterval(combatant.agility);
  return combatant.timelineTick + baseInterval + computeCommandDelay(command, enhanced);
}

/**
 * Activates Enhance on a combatant by sacrificing N% of maxHp.
 * Returns null if Bravoure is already active or the sacrifice would cause KO.
 */
export function applyEnhance(combatant: Combatant): Combatant | null {
  const cost = Math.ceil((combatant.maxHp * combatant.enhanceHpCostPct) / 100);
  if (combatant.isEnhanced || combatant.hp <= cost) {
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
export function applyBreakHit(target: Combatant, amount = 1, delayTicks = 2): Combatant {
  const nextGauge = Math.max(0, target.breakGauge - amount);
  if (nextGauge === 0 || target.team === 'player') {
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
export function sortTimeline<T extends Combatant>(combatants: readonly T[]): T[] {
  return [...combatants].sort((a, b) => a.timelineTick - b.timelineTick || b.agility - a.agility);
}
