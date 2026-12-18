import { describe, expect, it } from 'vitest';
import { advanceOpening, initialOpeningState, openingDialogue } from './opening';

describe('Route de Bala opening', () => {
  it('starts in exploration and advances through each dialogue line before completing', () => {
    expect(initialOpeningState).toEqual({ phase: 'exploring' });

    const firstLine = advanceOpening(initialOpeningState);
    const secondLine = advanceOpening(firstLine);
    const thirdLine = advanceOpening(secondLine);
    const complete = advanceOpening(thirdLine);

    expect(firstLine).toEqual({ phase: 'dialogue', lineIndex: 0 });
    expect(secondLine).toEqual({ phase: 'dialogue', lineIndex: 1 });
    expect(thirdLine).toEqual({ phase: 'dialogue', lineIndex: 2 });
    expect(openingDialogue.map((line) => line.speaker)).toEqual(['Mahdi', 'Cassim', 'Mahdi']);
    expect(complete).toEqual({ phase: 'complete' });
    expect(advanceOpening(complete)).toBe(complete);
  });
});
