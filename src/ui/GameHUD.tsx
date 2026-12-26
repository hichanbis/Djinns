import type { OpeningState } from '../core/exploration/opening';
import { useInputMode } from '../platform/inputMode';

interface GameHUDProps {
  sceneStatus: 'loading' | 'ready' | 'error';
  phase: OpeningState['phase'];
  showTitleCard?: boolean;
  line: { speaker: string; text: string } | null;
  readyToAdvance: boolean;
  muted: boolean;
  onInteract: () => void;
  onToggleSound: () => void;
  onReplay: () => void;
  onExitToTitle: () => void;
}

export function GameHUD({
  sceneStatus,
  phase,
  showTitleCard = false,
  line,
  readyToAdvance,
  muted,
  onInteract,
  onToggleSound,
  onReplay,
  onExitToTitle,
}: GameHUDProps) {
  const isTouch = useInputMode() === 'touch';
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
          <div className="opening-subtitles" aria-live="polite" aria-atomic="true">
            {line && (
              <>
                <p className="opening-speaker">{line.speaker}</p>
                <p className="opening-line">{line.text}</p>
              </>
            )}
          </div>
          {line && (
            <button
              type="button"
              className="btn-hud opening-dialogue-advance"
              aria-keyshortcuts="E"
              aria-disabled={!readyToAdvance}
              onClick={() => { if (readyToAdvance) onInteract(); }}
            >
              Continuer
              {!isTouch && <kbd className="hud-key" aria-hidden="true">E</kbd>}
            </button>
          )}
        </section>
      )}
    </>
  );
}
