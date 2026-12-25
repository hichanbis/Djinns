import type { StartMode } from '../core/exploration/opening';
import React from 'react';

interface TitleScreenProps {
  onNewGame: (mode: StartMode) => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({ onNewGame }) => {
  const base = import.meta.env.BASE_URL;
  return (
    <div className="title-screen" style={{ backgroundImage: `url(${base}ui/title-bg.jpg)` }}>
      <div className="title-layout">
        <img
          className="title-logo-img"
          src={`${base}ui/djinns-logo.png`}
          alt="DJINNS — Ilā mārij min nār"
        />

        <nav className="title-actions" aria-label="Menu principal">
          <button type="button" className="title-btn title-btn-primary" onClick={() => onNewGame('story')} autoFocus>
            <span className="title-cursor" aria-hidden="true" />
            <span>Nouvelle partie</span>
          </button>

          <span className="chapter-divider">Accès directs</span>
          <button type="button" className="title-btn" onClick={() => onNewGame('exploration')}>
            <span className="title-cursor" aria-hidden="true" />
            <span>Exploration &amp; Menus</span>
          </button>
          <button type="button" className="title-btn" onClick={() => onNewGame('battle')}>
            <span className="title-cursor" aria-hidden="true" />
            <span>Combat — Focus Time Battle</span>
          </button>
          <button type="button" className="title-btn" onClick={() => onNewGame('cinematics')}>
            <span className="title-cursor" aria-hidden="true" />
            <span>Cinématiques</span>
          </button>
        </nav>
      </div>

      <footer className="title-footer">
        <a className="title-version" href={`${base}audio/credits.txt`}>
          Crédits audio
        </a>
        <span className="title-copyright">© 2026</span>
      </footer>
    </div>
  );
};
