import { describe, expect, it } from 'vitest';
import { advanceOpening, getOpeningLine, initialOpeningState, isLastOpeningLine, openingDialogue } from './opening';

describe('Route de Bala opening', () => {
  it('draws the captain’s sword after his threat and before Cassim responds', () => {
    expect(initialOpeningState).toEqual({ phase: 'exploring' });

    const firstLine = advanceOpening(initialOpeningState);
    const secondLine = advanceOpening(firstLine);
    const thirdLine = advanceOpening(secondLine);
    const arrival = advanceOpening(thirdLine);
    const threat = advanceOpening(arrival, 'ambush-arrived');
    const draw = advanceOpening(threat);
    const response = advanceOpening(draw, 'sword-drawn');
    const battle = advanceOpening(response);

    expect(firstLine).toEqual({ phase: 'dialogue', lineIndex: 0 });
    expect(secondLine).toEqual({ phase: 'dialogue', lineIndex: 1 });
    expect(thirdLine).toEqual({ phase: 'dialogue', lineIndex: 2 });
    expect(openingDialogue.map((line) => line.speaker)).toEqual(['Mahdi', 'Cassim', 'Mahdi']);
    expect(arrival).toEqual({ phase: 'ambush' });
    expect(getOpeningLine(arrival)).toBeNull();
    expect(advanceOpening(arrival)).toBe(arrival);
    expect(getOpeningLine(threat)?.speaker).toBe('Homme d’Al Ras');
    expect(advanceOpening(threat, 'sword-drawn')).toBe(threat);
    expect(draw).toEqual({ phase: 'draw-sword', nextLineIndex: 1 });
    expect(getOpeningLine(draw)).toBeNull();
    expect(advanceOpening(draw)).toBe(draw);
    expect(getOpeningLine(response)?.text).toBe('Reste derrière moi, Mahdi.');
    expect(advanceOpening(response, 'sword-drawn')).toBe(response);
    expect(advanceOpening(threat, 'ambush-arrived')).toBe(threat);
    expect(isLastOpeningLine(response)).toBe(true);
    expect(battle).toEqual({ phase: 'battle' });
    expect(advanceOpening(battle)).toBe(battle);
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
