interface OpeningLine {
  speaker: string;
  text: string;
}

type CinematicEntry =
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
} satisfies Record<string, CinematicEntry>;

export type Scene11Beat = keyof typeof script;
export const scene11Timeline: Readonly<Record<Scene11Beat, CinematicEntry>> = script;
const scene11Order = Object.keys(script) as Scene11Beat[];

export type StartMode = 'story' | 'exploration' | 'battle' | 'cinematics';

export type OpeningState =
  | { phase: 'intro' | 'exploration' }
  | { phase: 'cinematic'; beat: Scene11Beat }
  | { phase: 'battle' }
  | { phase: 'aftermath'; beat: Scene12Beat }
  | { phase: 'complete' };

export type OpeningAction =
  | 'intro-finished'
  | 'camp-reached'
  | 'skip-battle'
  | 'advance'
  | 'battle-won'
  | { type: 'cinematic-beat-finished'; beat: Scene11Beat }
  | { type: 'aftermath-beat-finished'; beat: Scene12Beat };

export function startOpening(mode: StartMode): OpeningState {
  if (mode === 'cinematics') return { phase: 'cinematic', beat: 'arrival' };
  return { phase: mode === 'story' ? 'intro' : mode };
}

export const initialOpeningState = startOpening('story');

// Scène 1.2 — La lame empoisonnée.
const woundScript = {
  retreat: { duration: 4.4 },
  purse: { duration: 0.95 },
  stumble: { duration: 1.45 },
  reveal: { duration: 1.5 },
  burn: {
    minimumSeconds: 1.7,
    line: { speaker: 'Mahdi', text: 'Aïe... Je crois que celui de gauche a compris à qui il avait à faire. Par contre ça brûle drôlement son truc...' },
  },
  catch: { duration: 1.0 },
  venom: {
    minimumSeconds: 1.1,
    line: { speaker: 'Cassim', text: "Du venin… Je t'avais dit de rester derrière moi !" },
  },
  cord: { duration: 0.8 },
  apology: {
    minimumSeconds: 0.9,
    line: { speaker: 'Mahdi', text: 'Désolé… en plus il a pris la bourse.' },
  },
  support: { duration: 3.9 },
  mount: { duration: 5.6 },
  bala: {
    minimumSeconds: 1.5,
    line: { speaker: 'Cassim', text: "On s’en fiche de la bourse, tiens-toi à moi. Bala est au bout de cette route. On va trouver quelqu'un pour te soigner." },
  },
  departure: { duration: 3.2 },
  crest: { duration: 3.8 },
  hand: { duration: 1.9 },
} satisfies Record<string, CinematicEntry>;

export type Scene12Beat = keyof typeof woundScript;
export const scene12Timeline: Readonly<Record<Scene12Beat, CinematicEntry>> = woundScript;
const scene12Order = Object.keys(woundScript) as Scene12Beat[];

export function getOpeningLine(state: OpeningState): OpeningLine | null {
  if (state.phase === 'cinematic') return scene11Timeline[state.beat].line ?? null;
  return state.phase === 'aftermath' ? scene12Timeline[state.beat].line ?? null : null;
}

export function advanceOpening(state: OpeningState, action: OpeningAction = 'advance'): OpeningState {
  if (state.phase === 'intro' && action === 'intro-finished') return { phase: 'exploration' };
  if (state.phase === 'exploration' && action === 'camp-reached') return { phase: 'cinematic', beat: 'return' };
  if (state.phase === 'cinematic') {
    if (action === 'skip-battle' && state.beat === 'battle-reframe') return { phase: 'aftermath', beat: 'retreat' };
    const beat = scene11Timeline[state.beat];
    const advanceLine = action === 'advance' && beat.line !== undefined;
    const finishTimedBeat = typeof action === 'object' && action.type === 'cinematic-beat-finished'
      && action.beat === state.beat && beat.duration !== undefined;
    if (!advanceLine && !finishTimedBeat) return state;

    const next = scene11Order[scene11Order.indexOf(state.beat) + 1];
    return next === undefined ? { phase: 'battle' } : { phase: 'cinematic', beat: next };
  }

  if (action === 'battle-won' && state.phase === 'battle') return { phase: 'aftermath', beat: 'retreat' };
  if (state.phase === 'aftermath') {
    const beat = scene12Timeline[state.beat];
    const advanceLine = action === 'advance' && beat.line !== undefined;
    const finishTimedBeat = typeof action === 'object' && action.type === 'aftermath-beat-finished'
      && action.beat === state.beat && beat.duration !== undefined;
    if (!advanceLine && !finishTimedBeat) return state;

    const next = scene12Order[scene12Order.indexOf(state.beat) + 1];
    return next === undefined ? { phase: 'complete' } : { phase: 'aftermath', beat: next };
  }
  return state;
}
