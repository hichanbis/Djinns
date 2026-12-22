import type { StartMode } from '../core/exploration/opening';
import React from 'react';

interface TitleScreenProps {
  onNewGame: (mode: StartMode) => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({ onNewGame }) => {
  return (
    <div className="title-screen">
      <div className="title-card">
        <div className="title-ornament">✦ Ilā mārij min nār ✦</div>
        <h1 className="title-logo">DJINNS</h1>
        <p className="title-subtitle">Les Chroniques des Banou Sharif</p>

        <div className="title-actions">
          <button type="button" className="btn-primary" onClick={() => onNewGame('story')}>
            Nouvelle Partie
          </button>
          <span className="chapter-divider">Accès directs</span>
          <button type="button" className="btn-secondary" onClick={() => onNewGame('exploration')}>Exploration &amp; Menus</button>
          <button type="button" className="btn-secondary" onClick={() => onNewGame('battle')}>Combat — Focus Time Battle</button>
          <button type="button" className="btn-secondary" onClick={() => onNewGame('cinematics')}>Cinématiques</button>
        </div>

        <a className="title-version" href={`${import.meta.env.BASE_URL}audio/credits.txt`}>
          Crédits audio
        </a>
      </div>
    </div>
  );
};
