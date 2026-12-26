import { computeBaseInterval, computeCommandDelay, initializeTimeline, sortTimeline } from './timeline';
import type { Combatant, CommandKind, ElementType } from './types';

type BattlePhase = 'command' | 'resolving' | 'victory' | 'defeat';

export type BattleCommandId = 'attack' | 'defend' | 'ability' | 'item';
export const CASSIM_ABILITY_LABEL = 'Frappe du calame';

export interface BattleCommand {
  id: BattleCommandId;
  label: string;
  description: string;
  delay: number;
  apCost: number;
  enabled: boolean;
}

interface PendingAction {
  commandId: BattleCommandId;
  targetId: string;
  remainingTurns: number;
  apCost: number;
}

export interface AmbushCombatant extends Combatant {
  vitality: number;
  strength: number;
  intelligence: number;
  willpower: number;
  isGuarding: boolean;
  pendingAction: PendingAction | null;
}

export interface BattleActionEvent {
  element?: ElementType;
  sequence: number;
  actorId: string;
  commandId: BattleCommandId;
  targetId: string;
  kind: 'damage' | 'miss' | 'heal' | 'guard';
  amount: number;
  defeated: boolean;
  blocked: boolean;
}

export interface AmbushBattleState {
  phase: BattlePhase;
  combatants: readonly AmbushCombatant[];
  activeId: string | null;
  items: number;
  lastAction: BattleActionEvent | null;
  randomState: number;
}

const TUTORIAL_SEED = 132124;
const REMEDY_HEALING = 30;
const APTITUDE_AP_COST = 6;
const FORECAST_TURN_COUNT = 6;

const timelineCommand: Record<BattleCommandId, CommandKind> = {
  attack: 'attack',
  defend: 'defend',
  ability: 'magic_1',
  item: 'item',
};

type CombatantProfile = Pick<AmbushCombatant,
  'id' | 'name' | 'team' | 'vitality' | 'strength' | 'agility' | 'intelligence' | 'willpower'
>;

const profiles: readonly CombatantProfile[] = [
  { id: 'cassim', name: 'Cassim', team: 'player', vitality: 16, strength: 16, agility: 19, intelligence: 10, willpower: 8 },
  { id: 'mahdi', name: 'Mahdi', team: 'player', vitality: 14, strength: 14, agility: 17, intelligence: 10, willpower: 7 },
  { id: 'al-ras-leader', name: 'Homme d’Al Ras', team: 'enemy', vitality: 12, strength: 12, agility: 15, intelligence: 6, willpower: 0 },
  { id: 'al-ras-left', name: 'Sbire d’Al Ras', team: 'enemy', vitality: 10, strength: 10, agility: 12, intelligence: 4, willpower: 0 },
];

function createCombatant(profile: CombatantProfile): AmbushCombatant {
  const maxHp = profile.vitality * 6;
  const maxAp = profile.willpower * 3;
  return {
    ...profile,
    hp: maxHp,
    maxHp,
    mp: maxAp,
    maxMp: maxAp,
    timelineTick: 0,
    isFocused: false,
    isGuarding: false,
    pendingAction: null,
    breakGauge: 1,
    maxBreakGauge: 1,
    brokenTurns: 0,
    isEnhanced: false,
    enhanceHpCostPct: 0,
    enhancePowerPct: 0,
    weaknesses: [],
  };
}

export function createAmbushBattle(seed = TUTORIAL_SEED): AmbushBattleState {
  return enterNextPhase({
    phase: 'resolving',
    combatants: initializeTimeline(profiles.map(createCombatant)),
    activeId: null,
    items: 3,
    lastAction: null,
    randomState: seed >>> 0,
  });
}

export function getBattleTimeline(state: AmbushBattleState): AmbushCombatant[] {
  return sortTimeline(state.combatants.filter(({ hp }) => hp > 0));
}

function getNextTurn(timeline: readonly AmbushCombatant[]): AmbushCombatant | undefined {
  return timeline.find((unit) => unit.pendingAction?.remainingTurns === 0)
    ?? timeline.find((unit) => !unit.pendingAction);
}

export function forecastBattleTimeline(state: AmbushBattleState): AmbushCombatant[] {
  if (state.phase === 'victory' || state.phase === 'defeat') return [];

  const forecast: AmbushCombatant[] = [];
  let timeline = getBattleTimeline(state);
  // Future choices are projected as immediate turns until the player commits to a command.
  for (let index = 0; index < FORECAST_TURN_COUNT; index++) {
    const actor = getNextTurn(timeline);
    if (!actor) break;
    forecast.push(actor);
    timeline = sortTimeline(completeTurn(timeline, actor));
  }
  return forecast;
}

function getActiveCombatant(state: AmbushBattleState): AmbushCombatant | undefined {
  if (state.phase !== 'command') return undefined;
  return state.combatants.find(({ id }) => id === state.activeId);
}

export function getBattleTargets(state: AmbushBattleState, commandId: BattleCommandId): AmbushCombatant[] {
  const actor = getActiveCombatant(state);
  if (!actor || commandId === 'defend') return [];
  if (commandId === 'item' && state.items === 0) return [];
  if (commandId === 'ability' && (actor.id !== 'cassim' || actor.mp < APTITUDE_AP_COST)) return [];
  return state.combatants.filter((unit) =>
    commandId === 'item'
      ? unit.team === 'player' && unit.hp > 0 && unit.hp < unit.maxHp
      : unit.team === 'enemy' && unit.hp > 0,
  );
}

export function getBattleCommands(state: AmbushBattleState): BattleCommand[] {
  const actor = getActiveCombatant(state);
  if (!actor) return [];

  const remedyPower = getRemedyPower(actor);
  const commands: Omit<BattleCommand, 'delay'>[] = [
    { id: 'attack', label: 'Attaque', description: 'Une attaque physique sans délai.', apCost: 0, enabled: true },
    { id: 'defend', label: 'Garde', description: 'Réduit de moitié les dégâts reçus jusqu’au prochain tour.', apCost: 0, enabled: true },
    {
      id: 'item',
      label: 'Remède',
      description: state.items > 0
        ? `Rend ${remedyPower} PV à un allié blessé.`
        : 'Il ne reste aucun remède.',
      apCost: 0,
      enabled: getBattleTargets(state, 'item').length > 0,
    },
  ];
  if (actor.id === 'cassim') {
    commands.splice(1, 0, {
      id: 'ability',
      label: CASSIM_ABILITY_LABEL,
      description: 'Un coup physique puissant qui retarde l’action de Cassim.',
      apCost: APTITUDE_AP_COST,
      enabled: actor.mp >= APTITUDE_AP_COST,
    });
  }
  return commands.map((command) => ({
    ...command,
    delay: computeCommandDelay(timelineCommand[command.id], actor.isEnhanced),
  }));
}

export function previewBattleCommand(state: AmbushBattleState, commandId: BattleCommandId): AmbushCombatant[] {
  const targetId = getBattleTargets(state, commandId)[0]?.id;
  return forecastBattleTimeline(chooseBattleCommand(state, commandId, targetId));
}

export function chooseBattleCommand(
  state: AmbushBattleState,
  commandId: BattleCommandId,
  targetId?: string,
): AmbushBattleState {
  const actor = getActiveCombatant(state);
  const command = getBattleCommands(state).find(({ id, enabled }) => id === commandId && enabled);
  if (!actor || !command) return state;

  const target = command.id === 'defend'
    ? actor
    : getBattleTargets(state, commandId).find(({ id }) => id === targetId);
  if (!target) return state;

  return {
    ...state,
    phase: 'resolving',
    activeId: null,
    items: state.items - (command.id === 'item' ? 1 : 0),
    combatants: state.combatants.map((unit) => unit.id === actor.id ? {
      ...unit,
      isGuarding: command.id === 'defend',
      isFocused: command.id !== 'defend',
      pendingAction: { commandId, targetId: target.id, remainingTurns: command.delay, apCost: command.apCost },
    } : unit),
  };
}

function enterNextPhase(state: AmbushBattleState): AmbushBattleState {
  const timeline = getBattleTimeline(state);
  if (!timeline.some(({ team }) => team === 'player')) {
    return { ...state, phase: 'defeat', activeId: null };
  }
  if (!timeline.some(({ team }) => team === 'enemy')) {
    return { ...state, phase: 'victory', activeId: null };
  }

  const next = getNextTurn(timeline);
  if (next?.team === 'player' && !next.pendingAction) {
    return {
      ...state,
      phase: 'command',
      activeId: next.id,
      combatants: state.combatants.map((unit) => unit.id === next.id ? { ...unit, isGuarding: false } : unit),
    };
  }
  return { ...state, phase: 'resolving', activeId: null };
}

function nextRandom(state: number): number {
  return (Math.imul(state, 1664525) + 1013904223) >>> 0;
}

export function advanceBattle(state: AmbushBattleState): AmbushBattleState {
  if (state.phase !== 'resolving') return state;

  const timeline = getBattleTimeline(state);
  const actor = getNextTurn(timeline);
  if (!actor) return enterNextPhase(state);

  if (actor.team === 'enemy') {
    const allies = state.combatants.filter(({ team, hp }) => team === 'player' && hp > 0);
    if (allies.length === 0) return enterNextPhase(state);
    let randomState = state.randomState;
    let target = allies[0];
    if (allies.length > 1) {
      randomState = nextRandom(randomState);
      target = allies[Math.floor((randomState / 2 ** 32) * allies.length)];
    }
    return resolveAction({ ...state, randomState }, actor, target, 'attack');
  }

  const action = actor.pendingAction;
  if (!action) return enterNextPhase(state);
  const fallbackTeam = action.commandId === 'item' ? 'player' : 'enemy';
  const target = timeline.find(({ id }) => id === action.targetId)
    ?? timeline.find(({ team }) => team === fallbackTeam);
  if (!target) return enterNextPhase(state);
  return resolveAction(state, actor, target, action.commandId);
}

function getRemedyPower(actor: AmbushCombatant): number {
  return actor.id === 'mahdi' ? REMEDY_HEALING * 1.2 : REMEDY_HEALING;
}

function completeTurn(combatants: readonly AmbushCombatant[], actor: AmbushCombatant): AmbushCombatant[] {
  return combatants.map((unit) => {
    if (unit.id === actor.id) {
      return {
        ...unit,
        timelineTick: actor.timelineTick + computeBaseInterval(actor.agility),
        isFocused: false,
        pendingAction: null,
      };
    }

    const action = unit.pendingAction;
    if (!action || action.remainingTurns === 0) return unit;
    const remainingTurns = action.remainingTurns - 1;
    return {
      ...unit,
      timelineTick: remainingTurns === 0 ? actor.timelineTick : unit.timelineTick,
      pendingAction: { ...action, remainingTurns },
    };
  });
}

function resolveAction(
  state: AmbushBattleState,
  actor: AmbushCombatant,
  target: AmbushCombatant,
  commandId: BattleCommandId,
): AmbushBattleState {
  let randomState = state.randomState;
  let amount = 0;
  let targetHp = target.hp;
  let kind: BattleActionEvent['kind'];

  switch (commandId) {
    case 'defend':
      kind = 'guard';
      break;
    case 'item':
      kind = 'heal';
      amount = Math.min(getRemedyPower(actor), target.maxHp - target.hp);
      targetHp += amount;
      break;
    case 'attack':
    case 'ability': {
      randomState = nextRandom(randomState);
      const evasionPct = Math.max(0, Math.min(25, 5 + (target.agility - actor.agility) * 2));
      if (randomState / 2 ** 32 < evasionPct / 100) {
        kind = 'miss';
        break;
      }

      kind = 'damage';
      const abilityMultiplier = commandId === 'ability' ? 1.55 : 1;
      const weaponMultiplier = actor.id === 'cassim' && commandId === 'attack' ? 1.1 : 1;
      const guardMultiplier = target.isGuarding ? 0.5 : 1;
      const damage = Math.max(1, Math.round(actor.strength * 2 * abilityMultiplier * weaponMultiplier * guardMultiplier));
      amount = Math.min(target.hp, damage);
      targetHp -= amount;
      break;
    }
  }

  const combatants = state.combatants.map((unit) => {
    let updated = unit;
    if (unit.id === target.id) {
      updated = targetHp > 0
        ? { ...unit, hp: targetHp }
        : { ...unit, hp: 0, isGuarding: false, isFocused: false, pendingAction: null };
    }
    if (unit.id === actor.id && actor.pendingAction?.apCost) {
      updated = { ...updated, mp: unit.mp - actor.pendingAction.apCost };
    }
    return updated;
  });

  return enterNextPhase({
    ...state,
    combatants: completeTurn(combatants, actor),
    randomState,
    lastAction: {
      sequence: (state.lastAction?.sequence ?? 0) + 1,
      actorId: actor.id,
      commandId,
      targetId: target.id,
      kind,
      amount,
      defeated: targetHp === 0,
      blocked: kind === 'damage' && target.isGuarding,
    },
  });
}
