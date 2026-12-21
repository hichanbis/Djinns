interface OpeningLine {
  speaker: string;
  text: string;
}

type Scene11Entry =
  | { duration: number; line?: never; minimumSeconds?: never }
  | { line: OpeningLine; minimumSeconds: number; duration?: never };

// Scène 1.1 — La pause sur la route de Bala (references/docs/scenario.md).
// Les actions silencieuses suivent les regards et gestes du scénario.
const script = {
  arrival: { duration: 5.2 },
  return: { duration: 3.2 },
  relief: {
    minimumSeconds: 0.65,
    line: { speaker: 'Mahdi', text: 'Ah, ça va mieux !' },
  },
  banter: {
    minimumSeconds: 1.25,
    line: {
      speaker: 'Mahdi',
      text: "Avoue que tu stressais pour rien, Cassim. Même les hommes d'Al Ras ne traverseraient pas ce désert pour quelques pièces d'or.",
    },
  },
  purse: { duration: 0.65 },
  principle: {
    minimumSeconds: 1,
    line: {
      speaker: 'Cassim',
      text: "Al Ras se fiche de la distance, Mahdi. C'est une question de principe pour lui.",
    },
  },
  'offer-rein': { duration: 0.8 },
  debt: {
    minimumSeconds: 1.2,
    line: {
      speaker: 'Cassim',
      text: "Tant qu'on n'aura pas remboursé la dette, il ne lâchera pas l'affaire. Remonte en selle, on ne traîne pas.",
    },
  },
  'dry-reply': {
    minimumSeconds: 0.7,
    line: { speaker: 'Mahdi', text: 'Toujours aussi joyeux...' },
  },
  ridge: { duration: 1.42 },
  'new-city': {
    minimumSeconds: 1.1,
    line: {
      speaker: 'Mahdi',
      text: 'On va enfin voir une nouvelle ville ! À Bala, personne ne connaît notre réputation.',
    },
  },
  gravel: { duration: 0.68 },
  'fresh-start': {
    minimumSeconds: 0.65,
    line: { speaker: 'Mahdi', text: 'On repart à zéro !' },
  },
  offscreen: {
    minimumSeconds: 0.85,
    line: { speaker: 'Homme d’Al Ras', text: 'Vous repartez surtout à Damas.' },
  },
  flank: { duration: 2.7 },
  'captain-draw': { duration: 1.6 },
  demand: {
    minimumSeconds: 1,
    line: {
      speaker: 'Homme d’Al Ras',
      text: 'Al Ras veut son or... et il veut avoir une petite conversation avec vous.',
    },
  },
  protect: { duration: 1.75 },
  warning: {
    minimumSeconds: 0.7,
    line: { speaker: 'Cassim', text: 'Reste derrière moi, Mahdi.' },
  },
  'battle-reframe': { duration: 1.75 },
} satisfies Record<string, Scene11Entry>;

export type Scene11Beat = keyof typeof script;
export const scene11Timeline: Readonly<Record<Scene11Beat, Scene11Entry>> = script;
const scene11Order = Object.keys(script) as Scene11Beat[];

export type OpeningState =
  | { phase: 'cinematic'; beat: Scene11Beat }
  | { phase: 'battle' }
  | { phase: 'escape' }
  | { phase: 'aftermath'; lineIndex: number }
  | { phase: 'complete' };

export type OpeningAction =
  | 'advance'
  | 'battle-won'
  | 'enemies-escaped'
  | { type: 'cinematic-beat-finished'; beat: Scene11Beat };

export const initialOpeningState: OpeningState = { phase: 'cinematic', beat: 'arrival' };

// Scène 1.2 — La lame empoisonnée.
const aftermathDialogue: readonly OpeningLine[] = [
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
];

export function getOpeningLine(state: OpeningState): OpeningLine | null {
  if (state.phase === 'cinematic') return scene11Timeline[state.beat].line ?? null;
  return state.phase === 'aftermath' ? aftermathDialogue[state.lineIndex] ?? null : null;
}

export function isLastOpeningLine(state: OpeningState): boolean {
  return state.phase === 'aftermath' && state.lineIndex === aftermathDialogue.length - 1;
}

export function advanceOpening(state: OpeningState, action: OpeningAction = 'advance'): OpeningState {
  if (state.phase === 'cinematic') {
    const beat = scene11Timeline[state.beat];
    const advanceLine = action === 'advance' && beat.line !== undefined;
    const finishTimedBeat = typeof action === 'object'
      && action.beat === state.beat && beat.duration !== undefined;
    if (!advanceLine && !finishTimedBeat) return state;

    const next = scene11Order[scene11Order.indexOf(state.beat) + 1];
    return next === undefined ? { phase: 'battle' } : { phase: 'cinematic', beat: next };
  }

  if (action === 'battle-won' && state.phase === 'battle') return { phase: 'escape' };
  if (action === 'enemies-escaped' && state.phase === 'escape') return { phase: 'aftermath', lineIndex: 0 };
  if (action === 'advance' && state.phase === 'aftermath') {
    return isLastOpeningLine(state) ? { phase: 'complete' } : { ...state, lineIndex: state.lineIndex + 1 };
  }
  return state;
}
