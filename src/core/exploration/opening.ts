interface OpeningLine {
  speaker: string;
  text: string;
  voice?: string;
}

type CinematicEntry =
  | { duration: number; line?: never; minimumSeconds?: never }
  | { line: OpeningLine; minimumSeconds: number; duration?: never };

// Scène 1.1 — La pause sur la route de Bala (references/docs/scenario.md).
// Rythme serré en cuts francs, privilégiant les plans cadrés plutôt que les longs déplacements.
const script = {
  halt: { duration: 1.5 },
  return: { duration: 1.6 },
  relief: {
    minimumSeconds: 0.65,
    line: { speaker: 'Mahdi', text: 'Ah, ça va mieux !', voice: 's11-relief.wav' },
  },
  banter: {
    minimumSeconds: 1.25,
    line: {
      speaker: 'Mahdi',
      text: "Avoue que tu stressais pour rien, Cassim. Même les hommes d'Al Ras ne traverseraient pas ce désert pour quelques pièces d'or.",
      voice: 's11-banter.wav',
    },
  },
  principle: {
    minimumSeconds: 1,
    line: {
      speaker: 'Cassim',
      text: "Al Ras se fiche de la distance, Mahdi. C'est une question de principe pour lui.",
      voice: 's11-principle.wav',
    },
  },
  debt: {
    minimumSeconds: 1,
    line: {
      speaker: 'Cassim',
      text: "Tant qu'on n'aura pas remboursé la dette, il ne lâchera pas l’affaire.",
      voice: 's11-debt.wav',
    },
  },
  'remount-order': {
    minimumSeconds: 0.85,
    line: {
      speaker: 'Cassim',
      text: 'Remonte en selle, on ne traîne pas.',
      voice: 's11-remount-order.wav',
    },
  },
  'offer-rein': { duration: 0.55 },
  'dry-reply': {
    minimumSeconds: 0.7,
    line: { speaker: 'Mahdi', text: 'Toujours aussi joyeux...', voice: 's11-dry-reply.wav' },
  },
  ridge: { duration: 0.95 },
  'new-city': {
    minimumSeconds: 1.1,
    line: {
      speaker: 'Mahdi',
      text: 'On va enfin voir une nouvelle ville ! À Bala, personne ne connaît notre réputation.',
      voice: 's11-new-city.wav',
    },
  },
  gravel: { duration: 0.65 },
  'fresh-start': {
    minimumSeconds: 0.65,
    line: { speaker: 'Mahdi', text: 'On repart à zéro !', voice: 's11-fresh-start.wav' },
  },
  offscreen: {
    minimumSeconds: 0.85,
    line: { speaker: 'Homme d’Al Ras', text: 'Vous repartez surtout à Damas.', voice: 's11-offscreen.wav' },
  },
  flank: { duration: 1.75 },
  'captain-draw': { duration: 1.15 },
  demand: {
    minimumSeconds: 1,
    line: {
      speaker: 'Homme d’Al Ras',
      text: 'Al Ras veut son or... et il veut avoir une petite conversation avec vous.',
      voice: 's11-demand.wav',
    },
  },
  'draw-blade': { duration: 0.95 },
  warning: {
    minimumSeconds: 0.7,
    line: { speaker: 'Cassim', text: 'Mahdi, fais attention.', voice: 's11-warning.wav' },
  },
  'battle-transition': { duration: 0.45 },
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
  if (mode === 'cinematics') return { phase: 'cinematic', beat: 'halt' };
  return { phase: mode === 'story' ? 'intro' : mode };
}

export const initialOpeningState = startOpening('story');

// Scène 1.2 — La lame empoisonnée (references/docs/scenario.md).
const woundScript = {
  'final-slash': { duration: 0.85 },
  flee: { duration: 1.2 },
  taunt: {
    minimumSeconds: 0.95,
    line: {
      speaker: 'Homme d’Al Ras',
      text: 'Hehe, on reviendra pour le reste de la dette !',
      voice: 's12-taunt.wav',
    },
  },
  'empty-belt': { duration: 0.9 },
  stumble: { duration: 1.1 },
  reveal: { duration: 1.2 },
  burn: {
    minimumSeconds: 1.7,
    line: {
      speaker: 'Mahdi',
      text: 'Aïe... Je crois que celui de gauche a compris à qui il avait à faire. Par contre ça brûle drôlement son truc...',
      voice: 's12-burn.wav',
    },
  },
  catch: { duration: 0.9 },
  venom: {
    minimumSeconds: 1.1,
    line: {
      speaker: 'Cassim',
      text: "Du venin… Je t'avais dit de faire attention !",
      voice: 's12-venom.wav',
    },
  },
  cord: { duration: 0.7 },
  apology: {
    minimumSeconds: 0.9,
    line: {
      speaker: 'Mahdi',
      text: 'Désolé… en plus il a pris la bourse du marchand.',
      voice: 's12-apology.wav',
    },
  },
  reassure: {
    minimumSeconds: 1.5,
    line: {
      speaker: 'Cassim',
      text: "T'inquiète pas, le monde est plein de marchands crédules à la bourse pleine. On se refera.",
      voice: 's12-reassure.wav',
    },
  },
  support: { duration: 1.15 },
  mount: { duration: 2.1 },
  bala: {
    minimumSeconds: 1.45,
    line: {
      speaker: 'Cassim',
      text: "Bala est au bout de cette route. Tiens-toi à moi, je vais trouver quelqu'un pour te soigner.",
      voice: 's12-bala.wav',
    },
  },
  departure: { duration: 1 + 2 + 3 },
  'title-card': { duration: 4 },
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
    if (action === 'skip-battle' && state.beat === 'battle-transition') return { phase: 'aftermath', beat: 'final-slash' };
    const beat = scene11Timeline[state.beat];
    const advanceLine = action === 'advance' && beat.line !== undefined;
    const finishTimedBeat = typeof action === 'object' && action.type === 'cinematic-beat-finished'
      && action.beat === state.beat && beat.duration !== undefined;
    if (!advanceLine && !finishTimedBeat) return state;

    const next = scene11Order[scene11Order.indexOf(state.beat) + 1];
    return next === undefined ? { phase: 'battle' } : { phase: 'cinematic', beat: next };
  }

  if (action === 'battle-won' && state.phase === 'battle') return { phase: 'aftermath', beat: 'final-slash' };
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
