import { describe, expect, it } from 'vitest';
import {
  advanceOpening, getOpeningLine, initialOpeningState, startOpening, scene11Timeline, scene12Timeline,
  type Scene11Beat, type Scene12Beat,
} from './opening';

describe('Route de Bala opening', () => {
  it('opens the playable road after the intro and resumes the halt only at camp', () => {
    expect(initialOpeningState.phase).toBe('intro');
    expect(advanceOpening(initialOpeningState, 'camp-reached')).toBe(initialOpeningState);
    const road = advanceOpening(initialOpeningState, 'intro-finished');
    expect(road).toEqual(startOpening('exploration'));
    expect(advanceOpening(road, 'advance')).toBe(road);
    expect(advanceOpening(road, 'camp-reached')).toEqual({ phase: 'cinematic', beat: 'return' });
    expect(startOpening('battle')).toEqual({ phase: 'battle' });
    expect(advanceOpening({ phase: 'cinematic', beat: 'battle-reframe' }, 'skip-battle'))
      .toEqual({ phase: 'aftermath', beat: 'retreat' });
  });

  it('plays every staged action and spoken line in order before enabling battle', () => {
    const expectedBeats: Scene11Beat[] = [
      'arrival', 'return', 'relief', 'banter', 'purse', 'principle', 'offer-rein', 'debt',
      'dry-reply', 'ridge', 'new-city', 'gravel', 'fresh-start', 'offscreen', 'flank',
      'captain-draw', 'demand', 'protect', 'warning', 'battle-reframe',
    ];
    const lines: string[] = [];
    let opening = startOpening('cinematics');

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
    const returnShot = advanceOpening(startOpening('cinematics'), arrivalCompletion);

    expect(returnShot).toEqual({ phase: 'cinematic', beat: 'return' });
    expect(advanceOpening(returnShot, arrivalCompletion)).toBe(returnShot);
  });

  it('stages the escape, injury and departure in order after the tutorial victory', () => {
    expect(advanceOpening(initialOpeningState, 'battle-won')).toBe(initialOpeningState);

    const expectedBeats: Scene12Beat[] = [
      'retreat', 'purse', 'stumble', 'reveal', 'burn', 'catch', 'venom', 'cord', 'apology',
      'support', 'mount', 'bala', 'departure', 'crest', 'hand',
    ];
    let opening = advanceOpening({ phase: 'battle' }, 'battle-won');
    const lines: string[] = [];
    for (const beat of expectedBeats) {
      expect(opening).toEqual({ phase: 'aftermath', beat });
      const finish = { type: 'aftermath-beat-finished', beat } as const;
      const line = getOpeningLine(opening);
      if (line) {
        lines.push(line.text);
        expect(scene12Timeline[beat].minimumSeconds).toBeGreaterThan(0);
        expect(advanceOpening(opening, finish)).toBe(opening);
        opening = advanceOpening(opening);
      } else {
        expect(scene12Timeline[beat].duration).toBeGreaterThan(0);
        expect(advanceOpening(opening)).toBe(opening);
        opening = advanceOpening(opening, finish);
      }
    }

    expect(lines).toEqual([
      'Aïe... Je crois que celui de gauche a compris à qui il avait à faire. Par contre ça brûle drôlement son truc...',
      "Du venin… Je t'avais dit de rester derrière moi !",
      'Désolé… en plus il a pris la bourse.',
      "On s’en fiche de la bourse, tiens-toi à moi. Bala est au bout de cette route. On va trouver quelqu'un pour te soigner.",
    ]);
    expect(opening).toEqual({ phase: 'complete' });
    expect(advanceOpening(opening)).toBe(opening);
  });

  it('ignores a completion from the first scene during the stolen purse shot', () => {
    const purse = { phase: 'aftermath', beat: 'purse' } as const;
    expect(advanceOpening(purse, { type: 'cinematic-beat-finished', beat: 'purse' })).toBe(purse);
  });
});
