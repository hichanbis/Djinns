export type ElementType = 'water' | 'fire' | 'wind' | 'earth';

export type CommandKind = 'attack' | 'item' | 'defend' | 'magic_1' | 'magic_2' | 'magic_3' | 'banish' | 'divination';

export type OpportunityType =
  | 'heal_10'
  | 'heal_50'
  | 'dmg_up_10'
  | 'dmg_up_50'
  | 'critical'
  | 'steal'
  | 'break';

export interface Combatant {
  id: string;
  name: string;
  team: 'player' | 'enemy';
  agility: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  /** Current position on the timeline (lower = acts sooner) */
  timelineTick: number;
  /** True while waiting for its chosen command to resolve */
  isFocused: boolean;
  /** Remaining break hits needed to trigger Break (enemies) */
  breakGauge: number;
  maxBreakGauge: number;
  /** Remaining turns with reduced defense after being broken */
  brokenTurns: number;
  /** Active Enhance state */
  isEnhanced: boolean;
  /** Cost in % of maxHp to activate Enhance (depends on equipped Djinn) */
  enhanceHpCostPct: number;
  /** Power boost % when Enhance is active (10% weak djinn -> 30% strong djinn) */
  enhancePowerPct: number;
  weaknesses: ElementType[];
}

export interface TimelinePreview {
  combatantId: string;
  currentTick: number;
  projectedTick: number;
  cost: number;
}
