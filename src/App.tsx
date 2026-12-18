import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { advanceOpening, initialOpeningState, openingDialogue } from './core/exploration/opening';
import { DesertScene, type SceneStatus } from './engine/DesertScene';
import { GameAudio } from './platform/audio';
import { GameHUD } from './ui/GameHUD';
import { TitleScreen } from './ui/TitleScreen';

export function App() {
  const [screen, setScreen] = useState<'title' | 'game'>('title');
  const [run, setRun] = useState(0);
  const [audio] = useState(() => new GameAudio());
  const [muted, setMuted] = useState(audio.muted);

  useEffect(() => () => audio.stop(), [audio]);

  function startGame() {
    audio.start();
    setScreen('game');
  }

  function exitToTitle() {
    audio.stop();
    setScreen('title');
  }

  function toggleSound() {
    audio.setMuted(!muted);
    setMuted(!muted);
  }

  if (screen === 'title') {
    return <TitleScreen onNewGame={startGame} />;
  }

  return (
    <OpeningGame
      key={run}
      audio={audio}
      muted={muted}
      onToggleSound={toggleSound}
      onReplay={() => setRun((number) => number + 1)}
      onExitToTitle={exitToTitle}
    />
  );
}

interface OpeningGameProps {
  audio: GameAudio;
  muted: boolean;
  onToggleSound: () => void;
  onReplay: () => void;
  onExitToTitle: () => void;
}

function OpeningGame({ audio, muted, onToggleSound, onReplay, onExitToTitle }: OpeningGameProps) {
  const [opening, advance] = useReducer(advanceOpening, initialOpeningState);
  const [sceneStatus, setSceneStatus] = useState<SceneStatus>('loading');
  const [canTalk, setCanTalk] = useState(false);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<DesertScene | null>(null);
  const line = opening.phase === 'dialogue' ? openingDialogue[opening.lineIndex] : null;
  const speaker = line?.speaker ?? null;

  useEffect(() => {
    if (!canvasHostRef.current) return;

    try {
      sceneRef.current = new DesertScene(canvasHostRef.current, {
        onStatus: setSceneStatus,
        onProximity: setCanTalk,
        onFootstep: (intensity) => audio.playFootstep(intensity),
      });
    } catch (error) {
      console.error('Impossible d’initialiser la route de Bala', error);
      setSceneStatus('error');
    }

    return () => {
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [audio]);

  useEffect(() => {
    sceneRef.current?.updatePhase(opening.phase, speaker);
  }, [opening.phase, speaker]);

  const canInteract = sceneStatus === 'ready'
    && (opening.phase === 'dialogue' || (opening.phase === 'exploring' && canTalk));
  const interact = useCallback(() => {
    if (!canInteract) return;
    audio.playDialogue();
    advance();
  }, [audio, canInteract]);

  const moveWithTouch = useCallback((x: number, z: number) => {
    sceneRef.current?.setTouchMovement(x, z);
  }, []);

  useEffect(() => {
    if (!canInteract) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.code !== 'KeyE' || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      interact();
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canInteract, interact]);

  return (
    <main className="game-viewport" aria-label="Route de Bala">
      <div ref={canvasHostRef} className="canvas-host" />
      <GameHUD
        sceneStatus={sceneStatus}
        phase={opening.phase}
        canTalk={canTalk}
        line={line}
        isLastLine={opening.phase === 'dialogue' && opening.lineIndex === openingDialogue.length - 1}
        muted={muted}
        onToggleSound={onToggleSound}
        onTouchMovement={moveWithTouch}
        onInteract={interact}
        onReplay={onReplay}
        onExitToTitle={onExitToTitle}
      />
    </main>
  );
}
