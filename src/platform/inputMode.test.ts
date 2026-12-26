import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectInitialInputMode } from './inputMode';

describe('detectInitialInputMode', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns touch when the primary pointer is coarse', () => {
    vi.stubGlobal('window', {
      matchMedia: (query: string) => ({ matches: query === '(pointer: coarse)' }),
    });
    expect(detectInitialInputMode()).toBe('touch');
  });

  it('returns keyboard when the primary pointer is fine', () => {
    vi.stubGlobal('window', {
      matchMedia: () => ({ matches: false }),
    });
    expect(detectInitialInputMode()).toBe('keyboard');
  });
});
