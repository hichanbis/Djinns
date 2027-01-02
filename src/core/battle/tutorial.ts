import {
  getBattleItems,
  type AmbushBattleState,
  type BattleCommandId,
  type BattleCommandSelection,
} from './ambush';
import type { BattleItemId } from '../party/catalog';

export type BattleTutorialStep =
  | 'step1_dialogue'
  | 'step1_target'
  | 'step1_attack'
  | 'wait_step2'
  | 'step2_dialogue'
  | 'step2_ability'
  | 'wait_step3'
  | 'step3_dialogue'
  | 'step3_remedy'
  | 'wait_step4'
  | 'step4_dialogue'
  | 'step4_stasis'
  | 'wait_outro'
  | 'outro_dialogue'
  | 'complete';

export interface TutorialDialogueLine {
  readonly speaker: 'Cassim' | 'Mahdi';
  readonly text: string;
}

export interface BattleTutorialState {
  readonly step: BattleTutorialStep;
  readonly lineIndex: number;
}

export interface BattleTutorialGuide {
  readonly step: Exclude<BattleTutorialStep, 'complete'>;
  readonly allowedCommands: readonly BattleCommandId[];
  readonly allowedAbilityIds?: readonly string[];
  readonly allowedItemIds?: readonly BattleItemId[];
  readonly highlightCommand?: BattleCommandId;
  readonly highlightTarget?: boolean;
  readonly highlightTimeline?: boolean;
}

const DIALOGUE_SCRIPTS: Partial<Record<BattleTutorialStep, readonly TutorialDialogueLine[]>> = {
  step1_dialogue: [
    {
      speaker: 'Cassim',
      text: 'Surveille la frise en haut, Mahdi. Elle indique l’ordre des tours, et tu es le plus rapide.',
    },
    {
      speaker: 'Cassim',
      text: 'Une attaque simple part tout de suite, sans délai. Choisis ta cible et frappe en premier.',
    },
  ],
  step2_dialogue: [
    {
      speaker: 'Cassim',
      text: 'Bien. Maintenant je vais utiliser une aptitude.',
    },
    {
      speaker: 'Cassim',
      text: 'Une aptitude consomme des AP et impose un délai : je vais passer en état Focus jusqu’au déclenchement.',
    },
    {
      speaker: 'Mahdi',
      text: 'Focus ?! Ils ne vont pas nous regarder faire !',
    },
    {
      speaker: 'Cassim',
      text: 'C’est pour ça qu’on surveille la frise.',
    },
  ],
  step3_dialogue: [
    {
      speaker: 'Cassim',
      text: 'Les objets ou la garde partent instantanément, sans délai ni AP. Essaye un remède.',
    },
  ],
  step4_dialogue: [
    {
      speaker: 'Cassim',
      text: 'Certains objets font des dégâts ou permettent même de retarder l’attaque adverse. Regarde.',
    },
  ],
  outro_dialogue: [
    {
      speaker: 'Cassim',
      text: 'Voilà qui devrait nous laisser du temps pour gagner.',
    },
  ],
};

const TIMELINE_HIGHLIGHT_STEPS = new Set<BattleTutorialStep>([
  'step1_dialogue',
  'step2_dialogue',
  'outro_dialogue',
]);

export function createBattleTutorial(enabled: boolean): BattleTutorialState {
  return {
    step: enabled ? 'step1_dialogue' : 'complete',
    lineIndex: 0,
  };
}

export function getBattleTutorialLine(state: BattleTutorialState): TutorialDialogueLine | null {
  const lines = DIALOGUE_SCRIPTS[state.step];
  if (!lines) return null;
  return lines[state.lineIndex] ?? null;
}

export function isBattleTutorialDialogue(state: BattleTutorialState): boolean {
  return getBattleTutorialLine(state) !== null;
}

export function shouldHighlightTutorialTimeline(state: BattleTutorialState): boolean {
  return TIMELINE_HIGHLIGHT_STEPS.has(state.step);
}

export function getBattleTutorialGuide(state: BattleTutorialState): BattleTutorialGuide | null {
  switch (state.step) {
    case 'step1_target':
      return {
        step: state.step,
        allowedCommands: [],
        highlightTarget: true,
      };
    case 'step1_attack':
      return {
        step: state.step,
        allowedCommands: ['attack'],
        highlightCommand: 'attack',
      };
    case 'step2_ability':
      return {
        step: state.step,
        allowedCommands: ['ability'],
        allowedAbilityIds: ['frappe_du_calame'],
        highlightCommand: 'ability',
      };
    case 'step3_remedy':
      return {
        step: state.step,
        allowedCommands: ['item'],
        allowedItemIds: ['remedy_weak'],
        highlightCommand: 'item',
      };
    case 'step4_stasis':
      return {
        step: state.step,
        allowedCommands: ['item'],
        allowedItemIds: ['stasis_hourglass'],
        highlightCommand: 'item',
      };
    default:
      return null;
  }
}

export function advanceBattleTutorialDialogue(state: BattleTutorialState): BattleTutorialState {
  const lines = DIALOGUE_SCRIPTS[state.step];
  if (!lines) return state;

  if (state.lineIndex + 1 < lines.length) {
    return { ...state, lineIndex: state.lineIndex + 1 };
  }

  switch (state.step) {
    case 'step1_dialogue':
      return { step: 'step1_target', lineIndex: 0 };
    case 'step2_dialogue':
      return { step: 'step2_ability', lineIndex: 0 };
    case 'step3_dialogue':
      return { step: 'step3_remedy', lineIndex: 0 };
    case 'step4_dialogue':
      return { step: 'step4_stasis', lineIndex: 0 };
    case 'outro_dialogue':
      return { step: 'complete', lineIndex: 0 };
    default:
      return state;
  }
}

export function notifyBattleTutorialTargetCycled(state: BattleTutorialState): BattleTutorialState {
  if (state.step !== 'step1_target') return state;
  return { step: 'step1_attack', lineIndex: 0 };
}

export function notifyBattleTutorialCommand(
  state: BattleTutorialState,
  commandId: BattleCommandId,
  selection?: BattleCommandSelection,
): BattleTutorialState {
  if (state.step === 'step1_attack' && commandId === 'attack') {
    return { step: 'wait_step2', lineIndex: 0 };
  }
  if (state.step === 'step2_ability' && commandId === 'ability') {
    return { step: 'wait_step3', lineIndex: 0 };
  }
  if (state.step === 'step3_remedy' && commandId === 'item' && selection?.itemId === 'remedy_weak') {
    return { step: 'wait_step4', lineIndex: 0 };
  }
  if (state.step === 'step4_stasis' && commandId === 'item' && selection?.itemId === 'stasis_hourglass') {
    return { step: 'wait_outro', lineIndex: 0 };
  }
  return state;
}

function isItemAvailable(battle: AmbushBattleState, itemId: BattleItemId): boolean {
  return Boolean(getBattleItems(battle).find((item) => item.id === itemId && item.enabled));
}

export function syncBattleTutorialWithBattle(
  state: BattleTutorialState,
  battle: AmbushBattleState,
  playingAction: boolean,
): BattleTutorialState {
  if (state.step === 'complete') return state;
  if (battle.phase === 'victory' || battle.phase === 'defeat') {
    return { step: 'complete', lineIndex: 0 };
  }
  if (playingAction) return state;

  if (state.step === 'wait_step2' && battle.phase === 'command' && battle.activeId === 'cassim') {
    return { step: 'step2_dialogue', lineIndex: 0 };
  }

  if (state.step === 'wait_step3' && battle.phase === 'command' && battle.activeId === 'mahdi') {
    if (isItemAvailable(battle, 'remedy_weak')) {
      return { step: 'step3_dialogue', lineIndex: 0 };
    }
    // Safety fallback if no ally took damage: never softlock the tutorial.
    return { step: 'wait_step4', lineIndex: 0 };
  }

  if (state.step === 'wait_step4' && battle.phase === 'command' && battle.activeId === 'cassim') {
    if (isItemAvailable(battle, 'stasis_hourglass')) {
      return { step: 'step4_dialogue', lineIndex: 0 };
    }
    return { step: 'complete', lineIndex: 0 };
  }

  if (state.step === 'wait_outro' && battle.lastAction?.itemId === 'stasis_hourglass') {
    return { step: 'outro_dialogue', lineIndex: 0 };
  }

  return state;
}
