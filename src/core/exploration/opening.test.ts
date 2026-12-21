import { describe, expect, it } from 'vitest';
import {
  advanceOpening, getOpeningLine, initialOpeningState, scene11Timeline,
  type Scene11Beat,
} from './opening';

describe('Route de Bala opening', () => {
  it('plays every staged action and spoken line in order before enabling battle', () => {
    const expectedBeats: Scene11Beat[] = [
      'arrival', 'return', 'relief', 'banter', 'purse', 'principle', 'offer-rein', 'debt',
      'dry-reply', 'ridge', 'new-city', 'gravel', 'fresh-start', 'offscreen', 'flank',
      'captain-draw', 'demand', 'protect', 'warning', 'battle-reframe',
    ];
    const lines: string[] = [];
    let opening = initialOpeningState;

    for (const beat of expectedBeats) {
      expect(opening).toEqual({ phase: 'cinematic', beat });
      const line = getOpeningLine(opening);
      if (line) {
        lines.push(line.text);
        expect(scene11Timeline[beat].minimumSeconds).toBeGreaterThan(0);
        expect(advanceOpening(opening, { type: 'cinematic-beat-finished', beat })).toBe(opening);
        opening = advanceOpening(opening);
      } else {
        expect(scene11Timeline[beat].duration).toBeGreaterThan(0);
        expect(advanceOpening(opening)).toBe(opening);
        opening = advanceOpening(opening, { type: 'cinematic-beat-finished', beat });
      }
    }

    expect(lines).toEqual([
      'Ah, ça va mieux !',
      "Avoue que tu stressais pour rien, Cassim. Même les hommes d'Al Ras ne traverseraient pas ce désert pour quelques pièces d'or.",
      "Al Ras se fiche de la distance, Mahdi. C'est une question de principe pour lui.",
      "Tant qu'on n'aura pas remboursé la dette, il ne lâchera pas l'affaire. Remonte en selle, on ne traîne pas.",
      'Toujours aussi joyeux...',
      'On va enfin voir une nouvelle ville ! À Bala, personne ne connaît notre réputation.',
      'On repart à zéro !',
      'Vous repartez surtout à Damas.',
      'Al Ras veut son or... et il veut avoir une petite conversation avec vous.',
      'Reste derrière moi, Mahdi.',
    ]);
    expect(opening).toEqual({ phase: 'battle' });
    expect(advanceOpening(opening)).toBe(opening);
  });

  it('ignores a delayed completion from the previous shot', () => {
    const arrivalCompletion = { type: 'cinematic-beat-finished', beat: 'arrival' } as const;
    const returnShot = advanceOpening(initialOpeningState, arrivalCompletion);

    expect(returnShot).toEqual({ phase: 'cinematic', beat: 'return' });
    expect(advanceOpening(returnShot, arrivalCompletion)).toBe(returnShot);
  });

  it('shows the riders escaping after victory before revealing Mahdi’s injury', () => {
    expect(advanceOpening(initialOpeningState, 'battle-won')).toBe(initialOpeningState);

    const escape = advanceOpening({ phase: 'battle' }, 'battle-won');
    expect(escape).toEqual({ phase: 'escape' });
    expect(advanceOpening(escape)).toBe(escape);
    expect(getOpeningLine(escape)).toBeNull();
    const mahdiWound = advanceOpening(escape, 'enemies-escaped');
    const cassimPoison = advanceOpening(mahdiWound);
    const mahdiPurse = advanceOpening(cassimPoison);
    const cassimBala = advanceOpening(mahdiPurse);
    const complete = advanceOpening(cassimBala);

    expect(getOpeningLine(mahdiWound)?.speaker).toBe('Mahdi');
    expect(getOpeningLine(cassimPoison)?.text).toContain('Du venin');
    expect(getOpeningLine(cassimBala)?.text).toContain('Bala');
    expect(complete).toEqual({ phase: 'complete' });
    expect(advanceOpening(complete)).toBe(complete);
  });
});
