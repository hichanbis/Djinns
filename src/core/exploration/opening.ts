export type OpeningState =
  | { phase: 'exploring' }
  | { phase: 'dialogue'; lineIndex: number }
  | { phase: 'ambush' }
  | { phase: 'confrontation'; lineIndex: number }
  | { phase: 'draw-sword'; nextLineIndex: number }
  | { phase: 'battle' }
  | { phase: 'escape' }
  | { phase: 'aftermath'; lineIndex: number }
  | { phase: 'complete' };

export type OpeningAction = 'advance' | 'ambush-arrived' | 'sword-drawn' | 'battle-won' | 'enemies-escaped';

export const initialOpeningState: OpeningState = { phase: 'exploring' };

// Scène 1.1 — La pause sur la route de Bala (references/docs/scenario.md).
export const openingDialogue = [
  {
    speaker: 'Mahdi',
    text: "Ah, ça va mieux ! Avoue que tu stressais pour rien, Cassim. Même les hommes d'Al Ras ne traverseraient pas ce désert pour quelques pièces d'or.",
  },
  {
    speaker: 'Cassim',
    text: "Al Ras se fiche de la distance, Mahdi. C'est une question de principe pour lui. Et tant qu'on n'aura pas remboursé la dette, il ne lâchera pas l'affaire. Remonte en selle, on ne traîne pas.",
  },
  {
    speaker: 'Mahdi',
    text: 'Toujours aussi joyeux... On va enfin voir une nouvelle ville ! À Bala, personne ne connaît notre réputation. On repart à zéro !',
  },
] as const;

const confrontationDialogue = [
  {
    speaker: 'Homme d’Al Ras',
    text: 'Vous repartez surtout à Damas. Al Ras veut son or… et il veut avoir une petite conversation avec vous.',
  },
  {
    speaker: 'Cassim',
    text: 'Reste derrière moi, Mahdi.',
  },
] as const;

// Scène 1.2 — La lame empoisonnée.
const aftermathDialogue = [
  {
    speaker: 'Mahdi',
    text: 'Aïe… Je crois que celui de gauche a compris à qui il avait à faire. Par contre ça brûle drôlement son truc…',
  },
  {
    speaker: 'Cassim',
    text: 'Du venin… Je t’avais dit de rester derrière moi !',
  },
  {
    speaker: 'Mahdi',
    text: 'Désolé… en plus il a pris la bourse.',
  },
  {
    speaker: 'Cassim',
    text: 'On s’en fiche de la bourse, tiens-toi à moi. Bala est juste derrière cette crête. On va trouver quelqu’un pour te soigner.',
  },
] as const;

const dialogue = { dialogue: openingDialogue, confrontation: confrontationDialogue, aftermath: aftermathDialogue };

export function getOpeningLine(state: OpeningState): { speaker: string; text: string } | null {
  return 'lineIndex' in state ? dialogue[state.phase][state.lineIndex] ?? null : null;
}

export function isLastOpeningLine(state: OpeningState): boolean {
  return 'lineIndex' in state && state.lineIndex === dialogue[state.phase].length - 1;
}

export function advanceOpening(state: OpeningState, action: OpeningAction = 'advance'): OpeningState {
  if (action === 'ambush-arrived') {
    return state.phase === 'ambush' ? { phase: 'confrontation', lineIndex: 0 } : state;
  }
  if (action === 'sword-drawn') {
    return state.phase === 'draw-sword' ? { phase: 'confrontation', lineIndex: state.nextLineIndex } : state;
  }
  if (action === 'battle-won') {
    return state.phase === 'battle' ? { phase: 'escape' } : state;
  }
  if (action === 'enemies-escaped') {
    return state.phase === 'escape' ? { phase: 'aftermath', lineIndex: 0 } : state;
  }

  switch (state.phase) {
    case 'exploring':
      return { phase: 'dialogue', lineIndex: 0 };
    case 'dialogue':
      return isLastOpeningLine(state) ? { phase: 'ambush' } : { ...state, lineIndex: state.lineIndex + 1 };
    case 'confrontation':
      if (state.lineIndex === 0) return { phase: 'draw-sword', nextLineIndex: 1 };
      return isLastOpeningLine(state) ? { phase: 'battle' } : { ...state, lineIndex: state.lineIndex + 1 };
    case 'aftermath':
      return isLastOpeningLine(state) ? { phase: 'complete' } : { ...state, lineIndex: state.lineIndex + 1 };
    case 'ambush':
    case 'draw-sword':
    case 'battle':
    case 'escape':
    case 'complete':
      return state;
  }
}
