import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { advanceBattle, chooseBattleCommand, createAmbushBattle, type BattleCommandId } from './core/battle/ambush';
import { advanceOpening, getOpeningLine, initialOpeningState, isLastOpeningLine } from './core/exploration/opening';
import { DesertScene, type SceneStatus } from './engine/DesertScene';
import { GameAudio } from './platform/audio';
import { BattleHUD } from './ui/BattleHUD';
import { BattleSmoke } from './ui/BattleSmoke';
import { GameHUD } from './ui/GameHUD';
import { TitleScreen } from './ui/TitleScreen';

const BATTLE_STEP_MS = 105;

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
  const [transition, setTransition] = useState(false);
  const [battle, setBattle] = useState(createAmbushBattle);
  const [impactedSequence, setImpactedSequence] = useState(0);
  const [presentedSequence, setPresentedSequence] = useState(0);
  const [highlightedTarget, setHighlightedTarget] = useState<string | null>(null);
  const viewportRef = useRef<HTMLElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<DesertScene | null>(null);
  const line = getOpeningLine(opening);
  const speaker = line?.speaker ?? null;
  const lastLine = isLastOpeningLine(opening);
  const battleActive = opening.phase === 'battle';
  const action = battle.lastAction;
  const playingAction = action !== null && presentedSequence < action.sequence;
  const displayedBattle = useMemo(() => (
    playingAction ? { ...battle, phase: 'resolving' as const, activeId: null } : battle
  ), [battle, playingAction]);
  const hudBattle = useMemo(() => {
    if (!action || impactedSequence >= action.sequence) return displayedBattle;
    const hpBeforeImpact = action.kind === 'damage' ? action.amount : action.kind === 'heal' ? -action.amount : 0;
    return {
      ...displayedBattle,
      lastAction: null,
      combatants: displayedBattle.combatants.map((unit) => unit.id === action.targetId
        ? { ...unit, hp: unit.hp + hpBeforeImpact } : unit),
    };
  }, [action, displayedBattle, impactedSequence]);

  useEffect(() => {
    if (!canvasHostRef.current) return;

    try {
      sceneRef.current = new DesertScene(canvasHostRef.current, {
        onStatus: setSceneStatus,
        onProximity: setCanTalk,
        onAmbushArrived: () => advance('ambush-arrived'),
        onSwordDrawn: () => advance('sword-drawn'),
        onEscapeFinished: () => advance('enemies-escaped'),
        onBattleImpact: setImpactedSequence,
        onBattleBeatComplete: setPresentedSequence,
        onBattleHudAnchors: (anchors) => {
          const style = viewportRef.current?.style;
          if (!style || !anchors) return;
          style.setProperty('--battle-actor-x', `${anchors.actor.x.toFixed(2)}%`);
          style.setProperty('--battle-actor-y', `${anchors.actor.y.toFixed(2)}%`);
          style.setProperty('--battle-target-x', `${anchors.target.x.toFixed(2)}%`);
          style.setProperty('--battle-target-y', `${anchors.target.y.toFixed(2)}%`);
        },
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

  useEffect(() => {
    if (!battleActive) return;
    sceneRef.current?.updateBattle(displayedBattle, highlightedTarget);
  }, [battleActive, displayedBattle, highlightedTarget]);

  useEffect(() => {
    if (!battleActive || transition || playingAction || battle.phase !== 'resolving') return;
    const timer = window.setTimeout(() => setBattle(advanceBattle), BATTLE_STEP_MS);
    return () => window.clearTimeout(timer);
  }, [battleActive, battle, playingAction, transition]);

  const canInteract = sceneStatus === 'ready' && !transition
    && (line !== null || (opening.phase === 'exploring' && canTalk));
  const interact = useCallback(() => {
    if (!canInteract) return;
    if (opening.phase === 'confrontation' && lastLine) setTransition(true);
    else advance('advance');
  }, [canInteract, opening.phase, lastLine]);

  const coverBattle = useCallback(() => {
    setBattle(createAmbushBattle());
    setImpactedSequence(0);
    setPresentedSequence(0);
    setHighlightedTarget(null);
    advance('advance');
  }, []);

  const revealBattle = useCallback(() => setTransition(false), []);

  function chooseCommand(commandId: BattleCommandId, targetId?: string) {
    if (!battleActive || transition || playingAction) return;
    setHighlightedTarget(null);
    setBattle((state) => chooseBattleCommand(state, commandId, targetId));
  }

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
    <main className="game-viewport" ref={viewportRef} aria-label="Route de Bala">
      <div ref={canvasHostRef} className="canvas-host" />
      {!battleActive && opening.phase !== 'escape' && !transition && (
        <GameHUD
          sceneStatus={sceneStatus}
          phase={opening.phase}
          canTalk={canTalk}
          line={line}
          isLastLine={lastLine}
          muted={muted}
          onToggleSound={onToggleSound}
          onTouchMovement={moveWithTouch}
          onInteract={interact}
          onReplay={onReplay}
          onExitToTitle={onExitToTitle}
        />
      )}
      {battleActive && !transition && (
        <BattleHUD
          battle={hudBattle}
          preparing={action && impactedSequence < action.sequence ? action : null}
          onChooseCommand={chooseCommand}
          onRetry={() => setTransition(true)}
          onContinue={() => advance('battle-won')}
          onExitToTitle={onExitToTitle}
          muted={muted}
          onToggleSound={onToggleSound}
          onHighlightTarget={setHighlightedTarget}
        />
      )}
      {transition && <BattleSmoke onCovered={coverBattle} onFinish={revealBattle} />}
    </main>
  );
}
