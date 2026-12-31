import { useEffect, useMemo, useRef, useState } from 'react';
import { confirmDialogue, dialogueOffset, dialogueOffsets } from '../core/dialogue';
import type { OpeningState } from '../core/exploration/opening';
import { useInputMode } from '../platform/inputMode';

interface GameHUDProps {
  sceneStatus: 'loading' | 'ready' | 'error';
  phase: OpeningState['phase'];
  showTitleCard?: boolean;
  line: { speaker: string; text: string; voice?: string } | null;
  muted: boolean;
  onInteract: () => void;
  onToggleSound: () => void;
  onReplay: () => void;
  onExitToTitle: () => void;
  onSkip?: () => void;
}

export function GameHUD({
  sceneStatus,
  phase,
  showTitleCard = false,
  line,
  muted,
  onInteract,
  onToggleSound,
  onReplay,
  onExitToTitle,
  onSkip,
}: GameHUDProps) {
  const loadFailed = sceneStatus === 'error';
  const complete = sceneStatus === 'ready' && phase === 'complete';
  const soundToggle = (
    <button
      type="button"
      className="btn-hud opening-sound"
      aria-label="Couper le son"
      aria-pressed={muted}
      onClick={onToggleSound}
    >
      <span className="opening-sound-icon" aria-hidden="true" />
      Son
    </button>
  );

  if (loadFailed || complete) {
    return (
      <div className="opening-overlay">
        <section className="opening-result" aria-labelledby="opening-result-heading">
          {loadFailed ? (
            <h1 id="opening-result-heading" role="alert">Impossible de charger la route de Bala</h1>
          ) : (
            <h1 id="opening-result-heading">Fin de la séquence</h1>
          )}
          <div className="opening-actions">
            <button type="button" className="btn-hud btn-hud-accent" onClick={onReplay} autoFocus>
              Rejouer
            </button>
            <button type="button" className="btn-hud" onClick={onExitToTitle}>
              Menu principal
            </button>
            {soundToggle}
          </div>
        </section>
      </div>
    );
  }

  if (phase === 'battle') return null;

  return (
    <>
      <div className="opening-menu">
        <button type="button" className="btn-hud" onClick={onExitToTitle}>
          Menu principal
        </button>
        {soundToggle}
        {onSkip && (
          <button type="button" className="btn-hud" aria-keyshortcuts="Escape" onClick={onSkip}>
            Passer <kbd className="hud-key" aria-hidden="true">Échap</kbd>
          </button>
        )}
      </div>

      {sceneStatus === 'loading' && (
        <div className="opening-loading" role="status">Chargement de la route de Bala…</div>
      )}

      {sceneStatus === 'ready' && showTitleCard && (
        <section className="cinematic-title-card" aria-label="Djinns">
          <img
            className="cinematic-title-logo-img"
            src={`${import.meta.env.BASE_URL}ui/djinns-logo.png`}
            alt="DJINNS — Ilā mārij min nār"
          />
        </section>
      )}

      {sceneStatus === 'ready' && (
        <section
          className="opening-dialogue"
          data-visible={Boolean(line) || undefined}
          aria-label="Dialogue"
        >
          {line && <Dialogue key={line.voice ?? line.text} line={line} onAdvance={onInteract} />}
        </section>
      )}
    </>
  );
}

function Dialogue({ line, onAdvance }: {
  line: NonNullable<GameHUDProps['line']>;
  onAdvance: () => void;
}) {
  const isTouch = useInputMode() === 'touch';
  const [count, setCount] = useState(0);
  const offsets = useMemo(() => dialogueOffsets(line.text), [line.text]);
  const complete = confirmDialogue(line.text, count) === 'advance';
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (complete) return;
    const start = performance.now();
    let frame: number;
    function reveal(now: number) {
      setCount(current => dialogueOffset(offsets, now - start, current));
      frame = requestAnimationFrame(reveal);
    }
    frame = requestAnimationFrame(reveal);
    return () => cancelAnimationFrame(frame);
  }, [complete, offsets]);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.code !== 'KeyE' || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      button.current?.click();
    }
    const pressed = () => navigator.getGamepads?.().some(pad => pad?.buttons[0]?.pressed);
    let held = pressed();
    let frame: number;
    function poll() {
      const down = pressed();
      if (down && !held) button.current?.click();
      held = down;
      frame = requestAnimationFrame(poll);
    }
    frame = requestAnimationFrame(poll);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <>
      <div className="opening-subtitles" aria-live="polite" aria-atomic="true">
        <p className="opening-speaker">{line.speaker}</p>
        <p className="opening-line">
          <span className="sr-only">{line.text}</span>
          <span aria-hidden="true">{line.text.slice(0, count)}<span style={{ visibility: 'hidden' }}>{line.text.slice(count)}</span></span>
        </p>
      </div>
      <button ref={button} type="button" className="btn-hud opening-dialogue-advance"
        aria-keyshortcuts="E" aria-disabled={false}
        onClick={() => complete ? onAdvance() : setCount(line.text.length)}>
        {complete ? 'Continuer' : 'Afficher'}
        {!isTouch && <kbd className="hud-key" aria-hidden="true">E</kbd>}
      </button>
    </>
  );
}
