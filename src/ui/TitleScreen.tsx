import React from 'react';

interface TitleScreenProps {
  onNewGame: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({ onNewGame }) => {
  return (
    <div className="title-screen">
      <div className="title-card">
        <div className="title-ornament">✦ Ilā mārij min nār ✦</div>
        <h1 className="title-logo">DJINNS</h1>
        <p className="title-subtitle">Les Chroniques des Banou Sharif</p>

        <div className="title-actions">
          <button type="button" className="btn-primary" onClick={onNewGame}>
            Nouvelle Partie
          </button>
          <button type="button" className="btn-secondary" disabled>
            Continuer (bientôt)
          </button>
        </div>

        <a className="title-version" href={`${import.meta.env.BASE_URL}audio/credits.txt`}>
          Crédits audio
        </a>
      </div>
    </div>
  );
};
