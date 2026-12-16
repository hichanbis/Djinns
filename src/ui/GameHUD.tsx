import React from 'react';

interface GameHUDProps {
  onExitToTitle: () => void;
}

export const GameHUD: React.FC<GameHUDProps> = ({ onExitToTitle }) => {
  return (
    <>
      <div className="hud-top-left">
        <div className="hud-location">Route de Bala — Désert de Syrie</div>
        <div className="hud-objective">Prototype v0.1 : Validation déplacement 3D & Cel-Shading</div>
      </div>

      <div className="hud-top-right">
        <button type="button" className="btn-hud" onClick={onExitToTitle}>
          Menu Principal
        </button>
      </div>

      <div className="hud-bottom-left">
        <span className="hud-key">ZQSD</span>
        <span className="hud-key">WASD</span>
        <span className="hud-key">Flèches</span>
        Déplacer Cassim
      </div>
    </>
  );
};
