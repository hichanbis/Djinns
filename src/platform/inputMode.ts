import { useEffect, useState } from 'react';

export type InputMode = 'keyboard' | 'touch';

export function detectInitialInputMode(): InputMode {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'keyboard';
  }
  return window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard';
}

/**
 * Tracks whether the player is currently interacting via touch (phone/tablet)
 * or keyboard/mouse, and mirrors the mode onto `document.documentElement.dataset.inputMode`.
 */
export function useInputMode(): InputMode {
  const [mode, setMode] = useState<InputMode>(detectInitialInputMode);

  useEffect(() => {
    document.documentElement.dataset.inputMode = mode;
  }, [mode]);

  useEffect(() => {
    const media = typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)')
      : null;

    const onMediaChange = (event: MediaQueryListEvent) => {
      setMode(event.matches ? 'touch' : 'keyboard');
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'touch') setMode('touch');
      else if (event.pointerType === 'mouse') setMode('keyboard');
    };
    const onKeyDown = () => {
      setMode('keyboard');
    };

    media?.addEventListener?.('change', onMediaChange);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      media?.removeEventListener?.('change', onMediaChange);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);

  return mode;
}
