import { useEffect, useRef, useState } from 'react';
import { DesertScene } from './engine/DesertScene';
import { GameHUD } from './ui/GameHUD';
import { TitleScreen } from './ui/TitleScreen';

export function App() {
  const [screen, setScreen] = useState<'title' | 'game'>('title');
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<DesertScene | null>(null);

  useEffect(() => {
    if (screen !== 'game' || !canvasHostRef.current) {
      return;
    }

    const scene = new DesertScene(canvasHostRef.current);
    sceneRef.current = scene;

    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, [screen]);

  if (screen === 'title') {
    return <TitleScreen onNewGame={() => setScreen('game')} />;
  }

  return (
    <div className="game-viewport">
      <div ref={canvasHostRef} className="canvas-host" />
      <GameHUD onExitToTitle={() => setScreen('title')} />
    </div>
  );
}
