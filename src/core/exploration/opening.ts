export type OpeningState =
  | { phase: 'exploring' }
  | { phase: 'dialogue'; lineIndex: number }
  | { phase: 'complete' };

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

export function advanceOpening(state: OpeningState): OpeningState {
  switch (state.phase) {
    case 'exploring':
      return { phase: 'dialogue', lineIndex: 0 };
    case 'dialogue': {
      const lineIndex = state.lineIndex + 1;
      return lineIndex < openingDialogue.length
        ? { phase: 'dialogue', lineIndex }
        : { phase: 'complete' };
    }
    case 'complete':
      return state;
  }
}
