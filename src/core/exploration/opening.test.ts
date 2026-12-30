import { describe, expect, it } from 'vitest';
import {
  advanceOpening, getOpeningLine, initialOpeningState, startOpening, scene11Timeline, scene12Timeline,
  type Scene11Beat, type Scene12Beat,
} from './opening';

describe('Route de Bala opening', () => {
  it('allows one second of tracking, two of crane movement and three of stillness before showing the title for four seconds', () => {
    expect(scene12Timeline.departure.duration).toBe(6);
    expect(scene12Timeline['title-card'].duration).toBe(4);
  });

  it('opens the playable road after the intro and resumes the halt only at camp', () => {
    expect(initialOpeningState.phase).toBe('intro');
    expect(advanceOpening(initialOpeningState, 'camp-reached')).toBe(initialOpeningState);
    const road = advanceOpening(initialOpeningState, 'intro-finished');
    expect(road).toEqual(startOpening('exploration'));
    expect(advanceOpening(road, 'advance')).toBe(road);
    expect(advanceOpening(road, 'camp-reached')).toEqual({ phase: 'cinematic', beat: 'return' });
    expect(startOpening('battle')).toEqual({ phase: 'battle' });
    expect(advanceOpening({ phase: 'cinematic', beat: 'battle-transition' }, 'skip-battle'))
      .toEqual({ phase: 'aftermath', beat: 'final-slash' });
  });

  it('plays every staged action and spoken line in order before enabling battle', () => {
    const expectedBeats: Scene11Beat[] = [
      'halt', 'return', 'relief', 'banter', 'principle', 'debt', 'remount-order',
      'offer-rein', 'dry-reply', 'ridge', 'new-city', 'gravel', 'fresh-start',
      'offscreen', 'flank', 'captain-draw', 'demand', 'draw-blade', 'warning', 'battle-transition',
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
      "Tant qu'on n'aura pas remboursé la dette, il ne lâchera pas l’affaire.",
      'Remonte en selle, on ne traîne pas.',
      'Toujours aussi joyeux...',
      'On va enfin voir une nouvelle ville ! À Bala, personne ne connaît notre réputation.',
      'On repart à zéro !',
      'Vous repartez surtout à Damas.',
      'Al Ras veut son or... et il veut avoir une petite conversation avec vous.',
      'Mahdi, fais attention.',
    ]);
    expect(opening).toEqual({ phase: 'battle' });
    expect(advanceOpening(opening)).toBe(opening);
  });

  it('ignores a delayed completion from the previous shot', () => {
    const haltCompletion = { type: 'cinematic-beat-finished', beat: 'halt' } as const;
    const returnShot = advanceOpening(startOpening('cinematics'), haltCompletion);

    expect(returnShot).toEqual({ phase: 'cinematic', beat: 'return' });
    expect(advanceOpening(returnShot, haltCompletion)).toBe(returnShot);
  });

  it('stages the final slash, flight, injury, mount and title card in order after victory', () => {
    expect(advanceOpening(initialOpeningState, 'battle-won')).toBe(initialOpeningState);

    const expectedBeats: Scene12Beat[] = [
      'final-slash', 'flee', 'taunt', 'empty-belt', 'stumble', 'reveal', 'burn',
      'catch', 'venom', 'cord', 'apology', 'reassure', 'support', 'mount',
      'bala', 'departure', 'title-card',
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
      'Hehe, on reviendra pour le reste de la dette !',
      'Aïe... Je crois que celui de gauche a compris à qui il avait à faire. Par contre ça brûle drôlement son truc...',
      "Du venin… Je t'avais dit de faire attention !",
      'Désolé… en plus il a pris la bourse du marchand.',
      "T'inquiète pas, le monde est plein de marchands crédules à la bourse pleine. On se refera.",
      "Bala est au bout de cette route. Tiens-toi à moi, je vais trouver quelqu'un pour te soigner.",
    ]);
    expect(opening).toEqual({ phase: 'complete' });
    expect(advanceOpening(opening)).toBe(opening);
  });

  it('ignores a completion from the first scene during the empty belt shot', () => {
    const emptyBelt = { phase: 'aftermath', beat: 'empty-belt' } as const;
    expect(advanceOpening(emptyBelt, { type: 'aftermath-beat-finished', beat: 'empty-belt' })).not.toBe(emptyBelt);
    expect(advanceOpening(emptyBelt, { type: 'cinematic-beat-finished', beat: 'halt' })).toBe(emptyBelt);
  });

  it('binds every spoken line in scenes 1.1 and 1.2 to a unique voice asset', () => {
    const entries = [...Object.values(scene11Timeline), ...Object.values(scene12Timeline)];
    const voices = entries.flatMap(entry => (entry.line ? [entry.line.voice] : []));
    expect(voices).toHaveLength(17);
    expect(new Set(voices).size).toBe(17);
    for (const file of voices) {
      expect(file).toMatch(/^s1[12]-[a-z-]+\.wav$/);
    }
  });
});
