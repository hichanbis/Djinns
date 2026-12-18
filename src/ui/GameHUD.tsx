import type { PointerEvent } from 'react';
import { TouchMovement } from './TouchMovement';

interface GameHUDProps {
  sceneStatus: 'loading' | 'ready' | 'error';
  phase: 'exploring' | 'dialogue' | 'complete';
  canTalk: boolean;
  line: { speaker: string; text: string } | null;
  isLastLine: boolean;
  onTouchMovement: (x: number, z: number) => void;
  onInteract: () => void;
  onReplay: () => void;
  onExitToTitle: () => void;
}

export function GameHUD({
  sceneStatus,
  phase,
  canTalk,
  line,
  isLastLine,
  onTouchMovement,
  onInteract,
  onReplay,
  onExitToTitle,
}: GameHUDProps) {
  const loadFailed = sceneStatus === 'error';
  const complete = sceneStatus === 'ready' && phase === 'complete';

  function interactOnSecondaryTouch(event: PointerEvent<HTMLButtonElement>) {
    // A second finger can release the button while the joystick owns the primary touch.
    if (event.pointerType !== 'touch' || event.isPrimary) return;

    const releaseTarget = document.elementFromPoint(event.clientX, event.clientY);
    if (event.currentTarget.contains(releaseTarget)) onInteract();
  }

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
          </div>
        </section>
      </div>
    );
  }

  return (
    <>
      <div className="opening-menu">
        <button type="button" className="btn-hud" onClick={onExitToTitle}>
          Menu principal
        </button>
      </div>

      {sceneStatus === 'loading' && (
        <div className="opening-loading" role="status">Chargement de la route de Bala…</div>
      )}

      {sceneStatus === 'ready' && phase === 'exploring' && (
        <>
          <aside className="opening-objective" aria-label="Objectif">
            <p className="opening-location">Route de Bala</p>
            <p>Rejoindre Mahdi</p>
          </aside>

          <div className="opening-controls">
            <span>Déplacer Cassim</span>
            <div className="opening-keys">
              <kbd className="hud-key">ZQSD</kbd>
              <kbd className="hud-key">WASD</kbd>
              <kbd className="hud-key">Flèches</kbd>
            </div>
            <span className="opening-walk"><kbd className="hud-key">Maj</kbd> Marcher</span>
          </div>

          <TouchMovement onMovement={onTouchMovement} />

          {canTalk && (
            <button
              type="button"
              className="btn-hud opening-interaction"
              aria-keyshortcuts="E"
              onClick={onInteract}
              onPointerUp={interactOnSecondaryTouch}
            >
              <kbd className="hud-key" aria-hidden="true">E</kbd>
              Parler à Mahdi
            </button>
          )}
        </>
      )}

      {sceneStatus === 'ready' && phase === 'dialogue' && line && (
        <section
          className="opening-dialogue"
          role="dialog"
          aria-labelledby="opening-speaker"
          aria-describedby="opening-line"
        >
          <div aria-live="polite" aria-atomic="true">
            <h1 id="opening-speaker" className="opening-speaker">{line.speaker}</h1>
            <p id="opening-line" className="opening-line">{line.text}</p>
          </div>
          <div className="opening-actions">
            <button
              type="button"
              className="btn-hud btn-hud-accent"
              aria-keyshortcuts="E"
              onClick={onInteract}
              autoFocus
            >
              <kbd className="hud-key" aria-hidden="true">E</kbd>
              {isLastLine ? 'Terminer' : 'Continuer'}
            </button>
          </div>
        </section>
      )}
    </>
  );
}
