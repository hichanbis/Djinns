import { BALANCING } from '../balancing';
import {
  BATTLE_ITEM_ORDER,
  BATTLE_ITEMS,
  PROTAGONIST_APTITUDES,
  RANK_COMMAND_KIND,
  createInitialInventory,
  getAmplifiedItemPower,
  getInnateAptitudes,
  type AptitudeRank,
  type AptitudeType,
  type BattleItemId,
  type ProtagonistId,
} from '../party/catalog';
import { applyBreakHit, computeBaseInterval, computeCommandDelay, initializeTimeline, sortTimeline } from './timeline';
import type { Combatant, CommandKind, ElementType } from './types';

type BattlePhase = 'command' | 'resolving' | 'victory' | 'defeat';

export type BattleCommandId = 'attack' | 'defend' | 'ability' | 'item';
export const CASSIM_ABILITY_LABEL = PROTAGONIST_APTITUDES.cassim[0].name;
export const MAHDI_ABILITY_LABEL = PROTAGONIST_APTITUDES.mahdi[0].name;

export interface BattleCommandSelection {
  abilityId?: string;
  itemId?: BattleItemId;
}

export interface BattleCommand {
  id: BattleCommandId;
  label: string;
  description: string;
  delay: number;
  apCost: number;
  enabled: boolean;
}

export interface BattleAbilityOption {
  id: string;
  label: string;
  description: string;
  delay: number;
  apCost: number;
  rank: AptitudeRank;
  type: AptitudeType;
  requiresItem: boolean;
  enabled: boolean;
}

export interface BattleItemOption {
  id: BattleItemId;
  label: string;
  description: string;
  quantity: number;
  availableQuantity: number;
  power: number;
  amplifiedPower: number;
  amplifiable: boolean;
  delay: number;
  apCost: number;
  category: 'heal' | 'damage' | 'delay';
  element?: ElementType;
  enabled: boolean;
}

interface PendingAction {
  commandId: BattleCommandId;
  targetId: string;
  remainingTurns: number;
  apCost: number;
  abilityId?: string;
  itemId?: BattleItemId;
  amplified?: boolean;
}

export interface AmbushCombatant extends Combatant {
  vitality: number;
  strength: number;
  intelligence: number;
  willpower: number;
  isGuarding: boolean;
  stasisDelayed: boolean;
  pendingAction: PendingAction | null;
}

export interface BattleActionEvent {
  element?: ElementType;
  sequence: number;
  actorId: string;
  commandId: BattleCommandId;
  abilityId?: string;
  itemId?: BattleItemId;
  amplified?: boolean;
  weakness?: boolean;
  broken?: boolean;
  delayedFocus?: boolean;
  targetId: string;
  kind: 'damage' | 'miss' | 'heal' | 'guard' | 'delay';
  amount: number;
  defeated: boolean;
  blocked: boolean;
}

export interface AmbushBattleState {
  phase: BattlePhase;
  combatants: readonly AmbushCombatant[];
  activeId: string | null;
  inventory: Readonly<Record<BattleItemId, number>>;
  lastAction: BattleActionEvent | null;
  randomState: number;
}

const TUTORIAL_SEED = 132124;
const FORECAST_TURN_COUNT = 6;

const timelineCommand: Record<BattleCommandId, CommandKind> = {
  attack: 'attack',
  defend: 'defend',
  ability: 'magic_1',
  item: 'item',
};

type CombatantProfile = Pick<AmbushCombatant,
  'id' | 'name' | 'team' | 'vitality' | 'strength' | 'agility' | 'intelligence' | 'willpower' | 'maxBreakGauge'
> & {
  readonly weaknesses: readonly ElementType[];
};

const profiles: readonly CombatantProfile[] = [
  { ...BALANCING.protagonists.cassim, team: 'player', maxBreakGauge: 1, weaknesses: [] },
  { ...BALANCING.protagonists.mahdi, team: 'player', maxBreakGauge: 1, weaknesses: [] },
  { ...BALANCING.enemies['al-ras-leader'], team: 'enemy' },
  { ...BALANCING.enemies['al-ras-left'], team: 'enemy' },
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
    stasisDelayed: false,
    pendingAction: null,
    breakGauge: profile.maxBreakGauge,
    maxBreakGauge: profile.maxBreakGauge,
    brokenTurns: 0,
    isEnhanced: false,
    enhanceHpCostPct: 0,
    enhancePowerPct: 0,
    weaknesses: [...profile.weaknesses],
  };
}

export function createAmbushBattle(seed = TUTORIAL_SEED): AmbushBattleState {
  return enterNextPhase({
    phase: 'resolving',
    combatants: initializeTimeline(profiles.map(createCombatant)),
    activeId: null,
    inventory: createInitialInventory(),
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

function isProtagonistId(id: string): id is ProtagonistId {
  return id in PROTAGONIST_APTITUDES;
}

export function getAvailableItemCount(state: AmbushBattleState, itemId: BattleItemId): number {
  const reserved = state.combatants.reduce((count, unit) => (
    unit.hp > 0 && unit.pendingAction?.itemId === itemId ? count + 1 : count
  ), 0);
  return Math.max(0, (state.inventory[itemId] ?? 0) - reserved);
}

function getItemTargets(
  state: AmbushBattleState,
  itemId: BattleItemId,
  options: { amplified?: boolean } = {},
): AmbushCombatant[] {
  const item = BATTLE_ITEMS[itemId];
  if (options.amplified && !item.amplifiable) return [];
  if (getAvailableItemCount(state, itemId) <= 0) return [];
  if (item.category === 'heal') {
    return state.combatants.filter((unit) => unit.team === 'player' && unit.hp > 0 && unit.hp < unit.maxHp);
  }
  if (item.category === 'delay') {
    return state.combatants.filter((unit) => unit.team === 'enemy' && unit.hp > 0 && !unit.stasisDelayed);
  }
  return state.combatants.filter((unit) => unit.team === 'enemy' && unit.hp > 0);
}

export function getBattleItems(
  state: AmbushBattleState,
  options: { amplified?: boolean; delay?: number; apCost?: number } = {},
): BattleItemOption[] {
  const amplified = Boolean(options.amplified);
  const delay = options.delay ?? 0;
  const apCost = options.apCost ?? 0;
  return BATTLE_ITEM_ORDER.map((id) => {
    const item = BATTLE_ITEMS[id];
    const quantity = state.inventory[id] ?? 0;
    const availableQuantity = getAvailableItemCount(state, id);
    const amplifiedPower = item.amplifiable ? getAmplifiedItemPower(item.power) : item.power;
    const power = amplified ? amplifiedPower : item.power;
    const description = item.category === 'heal'
      ? `Restaure ${power} PV à 1 allié blessé${amplified ? ' (+20 %)' : ''}.`
      : item.category === 'damage'
        ? `Inflige ${power} dégâts de Feu très faibles sur 1 ennemi${amplified ? ' (+20 %)' : ''} ; entame la Rupture si faiblesse.`
        : item.description;
    return {
      id,
      label: item.name,
      description,
      quantity,
      availableQuantity,
      power: item.power,
      amplifiedPower,
      amplifiable: item.amplifiable,
      delay,
      apCost,
      category: item.category,
      element: item.element,
      enabled: getItemTargets(state, id, { amplified }).length > 0,
    };
  });
}

export function getBattleAbilities(state: AmbushBattleState): BattleAbilityOption[] {
  const actor = getActiveCombatant(state);
  if (!actor || !isProtagonistId(actor.id)) return [];
  const hasUsableItem = BATTLE_ITEM_ORDER.some((itemId) => getItemTargets(state, itemId, { amplified: true }).length > 0);
  return getInnateAptitudes(actor.id).map((aptitude) => {
    const delay = computeCommandDelay(RANK_COMMAND_KIND[aptitude.rank], actor.isEnhanced);
    const requiresItem = aptitude.target === 'item';
    return {
      id: aptitude.id,
      label: aptitude.name,
      description: aptitude.description,
      delay,
      apCost: aptitude.apCost,
      rank: aptitude.rank,
      type: aptitude.type,
      requiresItem,
      enabled: actor.mp >= aptitude.apCost && (!requiresItem || hasUsableItem),
    };
  });
}

export function getBattleTargets(
  state: AmbushBattleState,
  commandId: BattleCommandId,
  selection?: BattleCommandSelection,
): AmbushCombatant[] {
  const actor = getActiveCombatant(state);
  if (!actor || commandId === 'defend') return [];

  if (commandId === 'attack') {
    return state.combatants.filter((unit) => unit.team === 'enemy' && unit.hp > 0);
  }

  if (commandId === 'item') {
    if (selection?.itemId) return getItemTargets(state, selection.itemId);
    const firstUsable = BATTLE_ITEM_ORDER.find((itemId) => getItemTargets(state, itemId).length > 0);
    return firstUsable ? getItemTargets(state, firstUsable) : [];
  }

  const abilities = getBattleAbilities(state);
  const ability = selection?.abilityId
    ? abilities.find(({ id }) => id === selection.abilityId)
    : abilities[0];
  if (!ability || !ability.enabled) return [];

  if (ability.requiresItem) {
    if (selection?.itemId) return getItemTargets(state, selection.itemId, { amplified: true });
    const firstUsable = BATTLE_ITEM_ORDER.find((itemId) => getItemTargets(state, itemId, { amplified: true }).length > 0);
    return firstUsable ? getItemTargets(state, firstUsable, { amplified: true }) : [];
  }

  return state.combatants.filter((unit) => unit.team === 'enemy' && unit.hp > 0);
}

export function getBattleCommands(state: AmbushBattleState): BattleCommand[] {
  const actor = getActiveCombatant(state);
  if (!actor) return [];

  const abilities = getBattleAbilities(state);
  const items = getBattleItems(state);
  const primaryAbility = abilities[0];
  const primaryItem = items.find(({ enabled }) => enabled) ?? items[0];

  const commands: BattleCommand[] = [
    {
      id: 'attack',
      label: 'Attaque',
      description: 'Une attaque physique sans délai.',
      delay: computeCommandDelay(timelineCommand.attack, actor.isEnhanced),
      apCost: 0,
      enabled: true,
    },
    {
      id: 'defend',
      label: 'Garde',
      description: 'Réduit de moitié les dégâts reçus jusqu’au prochain tour.',
      delay: computeCommandDelay(timelineCommand.defend, actor.isEnhanced),
      apCost: 0,
      enabled: true,
    },
    {
      id: 'item',
      label: primaryItem?.label ?? 'Objet',
      description: items.some(({ availableQuantity }) => availableQuantity > 0)
        ? (primaryItem?.description ?? 'Utilise un objet sans délai.')
        : 'Aucun objet disponible.',
      delay: computeCommandDelay(timelineCommand.item, actor.isEnhanced),
      apCost: 0,
      enabled: items.some(({ enabled }) => enabled),
    },
  ];

  if (primaryAbility) {
    commands.splice(1, 0, {
      id: 'ability',
      label: primaryAbility.label,
      description: primaryAbility.description,
      delay: primaryAbility.delay,
      apCost: primaryAbility.apCost,
      enabled: abilities.some(({ enabled }) => enabled),
    });
  }

  return commands;
}

export function previewBattleCommand(
  state: AmbushBattleState,
  commandId: BattleCommandId,
  selection?: BattleCommandSelection,
  explicitTargetId?: string,
): AmbushCombatant[] {
  const targets = getBattleTargets(state, commandId, selection);
  const targetId = explicitTargetId && targets.some(({ id }) => id === explicitTargetId)
    ? explicitTargetId
    : targets[0]?.id;
  const chosen = chooseBattleCommand(state, commandId, targetId, selection);
  if (commandId === 'item' && selection?.itemId && BATTLE_ITEMS[selection.itemId].category === 'delay') {
    return forecastBattleTimeline(advanceBattle(chosen));
  }
  return forecastBattleTimeline(chosen);
}

function resolveItemSelection(
  state: AmbushBattleState,
  targetId: string | undefined,
  requestedItemId: BattleItemId | undefined,
  options: { amplified?: boolean } = {},
): { itemId: BattleItemId; target: AmbushCombatant } | null {
  if (requestedItemId) {
    const target = getItemTargets(state, requestedItemId, options).find(({ id }) => id === targetId);
    return target ? { itemId: requestedItemId, target } : null;
  }
  for (const itemId of BATTLE_ITEM_ORDER) {
    const target = getItemTargets(state, itemId, options).find(({ id }) => id === targetId);
    if (target) return { itemId, target };
  }
  return null;
}

export function chooseBattleCommand(
  state: AmbushBattleState,
  commandId: BattleCommandId,
  targetId?: string,
  selection?: BattleCommandSelection,
): AmbushBattleState {
  const actor = getActiveCombatant(state);
  const command = getBattleCommands(state).find(({ id, enabled }) => id === commandId && enabled);
  if (!actor || !command) return state;

  let pendingAction: PendingAction;

  if (commandId === 'defend') {
    pendingAction = { commandId: 'defend', targetId: actor.id, remainingTurns: command.delay, apCost: 0 };
  } else if (commandId === 'attack') {
    const target = getBattleTargets(state, 'attack').find(({ id }) => id === targetId);
    if (!target) return state;
    pendingAction = { commandId: 'attack', targetId: target.id, remainingTurns: command.delay, apCost: 0 };
  } else if (commandId === 'item') {
    const resolved = resolveItemSelection(state, targetId, selection?.itemId);
    if (!resolved) return state;
    pendingAction = {
      commandId: 'item',
      targetId: resolved.target.id,
      remainingTurns: command.delay,
      apCost: 0,
      itemId: resolved.itemId,
      amplified: false,
    };
  } else {
    const abilities = getBattleAbilities(state);
    const ability = selection?.abilityId
      ? abilities.find(({ id, enabled }) => id === selection.abilityId && enabled)
      : abilities.find(({ enabled }) => enabled);
    if (!ability) return state;

    if (ability.requiresItem) {
      const resolved = resolveItemSelection(state, targetId, selection?.itemId, { amplified: true });
      if (!resolved) return state;
      pendingAction = {
        commandId: 'ability',
        targetId: resolved.target.id,
        remainingTurns: ability.delay,
        apCost: ability.apCost,
        abilityId: ability.id,
        itemId: resolved.itemId,
        amplified: true,
      };
    } else {
      const target = getBattleTargets(state, 'ability', { abilityId: ability.id }).find(({ id }) => id === targetId);
      if (!target) return state;
      pendingAction = {
        commandId: 'ability',
        targetId: target.id,
        remainingTurns: ability.delay,
        apCost: ability.apCost,
        abilityId: ability.id,
      };
    }
  }

  return {
    ...state,
    phase: 'resolving',
    activeId: null,
    combatants: state.combatants.map((unit) => unit.id === actor.id ? {
      ...unit,
      isGuarding: commandId === 'defend',
      isFocused: commandId !== 'defend',
      pendingAction,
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
      combatants: state.combatants.map((unit) => unit.id === next.id
        ? { ...unit, isGuarding: false, brokenTurns: Math.max(0, unit.brokenTurns - 1) }
        : unit),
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
    return resolveAction({ ...state, randomState }, actor, target, {
      commandId: 'attack',
      targetId: target.id,
      remainingTurns: 0,
      apCost: 0,
    });
  }

  const action = actor.pendingAction;
  if (!action) return enterNextPhase(state);
  const itemDef = action.itemId ? BATTLE_ITEMS[action.itemId] : undefined;
  const fallbackTeam = itemDef?.category === 'heal' ? 'player' : 'enemy';
  const target = timeline.find(({ id }) => id === action.targetId)
    ?? timeline.find(({ team }) => team === fallbackTeam);
  if (!target) return enterNextPhase(state);
  return resolveAction(state, actor, target, action);
}

function completeTurn(combatants: readonly AmbushCombatant[], actor: AmbushCombatant): AmbushCombatant[] {
  return combatants.map((unit) => {
    if (unit.id === actor.id) {
      return {
        ...unit,
        timelineTick: actor.timelineTick + computeBaseInterval(actor.agility),
        isFocused: false,
        stasisDelayed: false,
        pendingAction: null,
        brokenTurns: actor.team === 'enemy' ? Math.max(0, unit.brokenTurns - 1) : unit.brokenTurns,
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

function applyStasisAfterTurn(
  combatants: readonly AmbushCombatant[],
  targetId: string,
  delayTurns: number,
): { combatants: AmbushCombatant[]; delayedFocus: boolean } {
  const target = combatants.find(({ id, hp }) => id === targetId && hp > 0);
  if (!target || delayTurns <= 0) return { combatants: [...combatants], delayedFocus: false };

  if (target.pendingAction) {
    return {
      delayedFocus: true,
      combatants: combatants.map((unit) => unit.id === targetId && unit.pendingAction
        ? {
          ...unit,
          stasisDelayed: true,
          pendingAction: { ...unit.pendingAction, remainingTurns: unit.pendingAction.remainingTurns + delayTurns },
        }
        : unit),
    };
  }

  // Simulate forward until target's next turn, then freeze target and count delayTurns turns of other combatants.
  let timeline = sortTimeline(combatants.filter(({ hp }) => hp > 0));
  let sawTarget = false;
  let remainingDelay = delayTurns;
  let minDelayedTick: number | null = null;
  const maxSteps = combatants.length * 3 + delayTurns + 4;
  for (let step = 0; step < maxSteps; step++) {
    const next = getNextTurn(timeline);
    if (!next) break;
    if (!sawTarget) {
      if (next.id === targetId) {
        sawTarget = true;
        timeline = timeline.filter(({ id }) => id !== targetId);
        continue;
      }
      timeline = sortTimeline(completeTurn(timeline, next));
      continue;
    }
    const tickAfterNext = target.agility < next.agility ? next.timelineTick : next.timelineTick + 1;
    minDelayedTick = minDelayedTick === null ? tickAfterNext : Math.max(minDelayedTick, tickAfterNext);
    remainingDelay -= 1;
    if (remainingDelay <= 0) break;
    timeline = sortTimeline(completeTurn(timeline, next));
  }

  const delayedTick = minDelayedTick !== null
    ? Math.max(target.timelineTick, minDelayedTick)
    : target.timelineTick + computeBaseInterval(target.agility) * delayTurns;

  return {
    delayedFocus: false,
    combatants: combatants.map((unit) => unit.id === targetId
      ? { ...unit, timelineTick: delayedTick, stasisDelayed: true }
      : unit),
  };
}

function resolveAction(
  state: AmbushBattleState,
  actor: AmbushCombatant,
  target: AmbushCombatant,
  action: PendingAction,
): AmbushBattleState {
  let randomState = state.randomState;
  let amount = 0;
  let targetHp = target.hp;
  let kind: BattleActionEvent['kind'];
  let element: ElementType | undefined;
  let weakness = false;
  let broken = false;
  let delayedFocus = false;
  let inventory = state.inventory;

  if (action.itemId) {
    const item = BATTLE_ITEMS[action.itemId];
    const power = action.amplified && item.amplifiable ? getAmplifiedItemPower(item.power) : item.power;
    inventory = {
      ...state.inventory,
      [action.itemId]: Math.max(0, (state.inventory[action.itemId] ?? 0) - 1),
    };
    if (item.category === 'heal') {
      kind = 'heal';
      amount = Math.min(power, target.maxHp - target.hp);
      targetHp += amount;
    } else if (item.category === 'delay') {
      kind = 'delay';
      amount = item.power;
    } else {
      kind = 'damage';
      element = item.element;
      weakness = Boolean(element && target.weaknesses.includes(element));
      const guardMultiplier = target.isGuarding ? 0.5 : 1;
      const brokenMultiplier = target.brokenTurns > 0 ? 1.25 : 1;
      const weaknessMultiplier = weakness ? 1.25 : 1;
      const damage = Math.max(1, Math.round(power * weaknessMultiplier * brokenMultiplier * guardMultiplier));
      amount = Math.min(target.hp, damage);
      targetHp -= amount;
    }
  } else if (action.commandId === 'defend') {
    kind = 'guard';
  } else {
    randomState = nextRandom(randomState);
    const evasionPct = Math.max(0, Math.min(25, 5 + (target.agility - actor.agility) * 2));
    if (randomState / 2 ** 32 < evasionPct / 100) {
      kind = 'miss';
    } else {
      kind = 'damage';
      const abilityMultiplier = action.commandId === 'ability' ? 1.55 : 1;
      const weaponMultiplier = actor.id === 'cassim' && action.commandId === 'attack' ? 1.1 : 1;
      const guardMultiplier = target.isGuarding ? 0.5 : 1;
      const brokenMultiplier = target.brokenTurns > 0 ? 1.25 : 1;
      const damage = Math.max(1, Math.round(
        actor.strength * 2 * abilityMultiplier * weaponMultiplier * brokenMultiplier * guardMultiplier,
      ));
      amount = Math.min(target.hp, damage);
      targetHp -= amount;
    }
  }

  const combatants = state.combatants.map((unit) => {
    let updated = unit;
    if (unit.id === target.id) {
      if (targetHp > 0) {
        updated = { ...unit, hp: targetHp };
        if (weakness) {
          const afterBreak = applyBreakHit(updated);
          broken = afterBreak.brokenTurns > updated.brokenTurns;
          updated = afterBreak;
        }
      } else {
        updated = { ...unit, hp: 0, isGuarding: false, isFocused: false, stasisDelayed: false, pendingAction: null };
      }
    }
    if (unit.id === actor.id && action.apCost) {
      updated = { ...updated, mp: unit.mp - action.apCost };
    }
    return updated;
  });

  let nextCombatants = completeTurn(combatants, actor);
  if (kind === 'delay') {
    const stasis = applyStasisAfterTurn(nextCombatants, target.id, amount);
    nextCombatants = stasis.combatants;
    delayedFocus = stasis.delayedFocus;
  }

  return enterNextPhase({
    ...state,
    inventory,
    combatants: nextCombatants,
    randomState,
    lastAction: {
      sequence: (state.lastAction?.sequence ?? 0) + 1,
      actorId: actor.id,
      commandId: action.commandId,
      abilityId: action.abilityId,
      itemId: action.itemId,
      amplified: action.amplified,
      element,
      weakness: weakness || undefined,
      broken: broken || undefined,
      delayedFocus: delayedFocus || undefined,
      targetId: target.id,
      kind,
      amount,
      defeated: targetHp === 0,
      blocked: kind === 'damage' && target.isGuarding,
    },
  });
}
