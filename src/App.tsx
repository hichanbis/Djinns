import { RoadHUD } from './ui/RoadHUD';
import { PauseMenu, resetMenuSession } from './ui/PauseMenu';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { advanceBattle, chooseBattleCommand, createAmbushBattle, type BattleCommandId } from './core/battle/ambush';
import { advanceOpening, getOpeningLine, startOpening, type StartMode, scene11Timeline, scene12Timeline, type Scene11Beat, type Scene12Beat } from './core/exploration/opening';
import { DesertScene, type SceneStatus } from './engine/DesertScene';
import { GameAudio } from './platform/audio';
import { useInputMode } from './platform/inputMode';
import { BattleHUD } from './ui/BattleHUD';
import { BattleSmoke } from './ui/BattleSmoke';
import { GameHUD } from './ui/GameHUD';
import { TitleScreen } from './ui/TitleScreen';

const BATTLE_STEP_MS = 105;
type BattleTransition = 'enter' | 'retry' | 'leave';
const createRandomAmbushBattle = () => createAmbushBattle(Math.floor(Math.random() * 0x100000000));

export function App() {
  const [screen, setScreen] = useState<'title' | StartMode>('title');
  const [run, setRun] = useState(0);
  const [audio] = useState(() => new GameAudio());
  const [muted, setMuted] = useState(audio.muted);

  useEffect(() => () => audio.stop(), [audio]);

  function startGame(mode: StartMode) {
    resetMenuSession();
    audio.setMusicTrack(mode === 'battle' ? 'battle' : 'exploration');
    audio.start();
    setScreen(mode);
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
      mode={screen}
      audio={audio}
      muted={muted}
      onToggleSound={toggleSound}
      onReplay={() => setRun((number) => number + 1)}
      onExitToTitle={exitToTitle}
    />
  );
}

interface OpeningGameProps {
  mode: StartMode;
  audio: GameAudio;
  muted: boolean;
  onToggleSound: () => void;
  onReplay: () => void;
  onExitToTitle: () => void;
}

function OpeningGame({ mode, audio, muted, onToggleSound, onReplay, onExitToTitle }: OpeningGameProps) {
  const [opening, advance] = useReducer(advanceOpening, mode, startOpening);
  const [nearby, setNearby] = useState(false);
  const [menu, setMenu] = useState(false);
  const [sceneStatus, setSceneStatus] = useState<SceneStatus>('loading');
  const [advanceableBeat, setAdvanceableBeat] = useState<Scene11Beat | Scene12Beat | null>(null);
  const [transition, setTransition] = useState<BattleTransition | null>(null);
  const inputMode = useInputMode();
  const [battle, setBattle] = useState(createRandomAmbushBattle);
  const [impactedSequence, setImpactedSequence] = useState(0);
  const [presentedSequence, setPresentedSequence] = useState(0);
  const [highlightedTarget, setHighlightedTarget] = useState<string | null>(null);
  const viewportRef = useRef<HTMLElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<DesertScene | null>(null);
  const showMenu = useCallback(() => {
    sceneRef.current?.pauseExploration(true);
    setMenu(true);
  }, []);
  const hideMenu = useCallback(() => {
    sceneRef.current?.pauseExploration(false);
    setMenu(false);
  }, []);
  const line = getOpeningLine(opening);
  const cinematicBeat = opening.phase === 'cinematic' ? opening.beat : undefined;
  const aftermathBeat = opening.phase === 'aftermath' ? opening.beat : undefined;
  const playedBeat = cinematicBeat ?? aftermathBeat;
  const minimumSeconds = cinematicBeat ? scene11Timeline[cinematicBeat].minimumSeconds
    : aftermathBeat ? scene12Timeline[aftermathBeat].minimumSeconds : undefined;
  const battleActive = opening.phase === 'battle' && sceneStatus === 'ready';
  const action = battle.lastAction;
  const playingAction = action !== null && presentedSequence < action.sequence;
  const displayedBattle = useMemo(() => (
    playingAction ? { ...battle, phase: 'resolving' as const, activeId: null } : battle
  ), [battle, playingAction]);
  const hudBattle = useMemo(() => {
    if (!playingAction) return { ...displayedBattle, lastAction: null };
    if (!action || impactedSequence >= action.sequence) return displayedBattle;
    const hpBeforeImpact = action.kind === 'damage' ? action.amount : action.kind === 'heal' ? -action.amount : 0;
    return {
      ...displayedBattle,
      lastAction: null,
      combatants: displayedBattle.combatants.map((unit) => unit.id === action.targetId
        ? { ...unit, hp: unit.hp + hpBeforeImpact } : unit),
    };
  }, [action, displayedBattle, impactedSequence, playingAction]);

  useEffect(() => {
    if (!canvasHostRef.current) return;

    try {
      sceneRef.current = new DesertScene(canvasHostRef.current, {
        onStatus: setSceneStatus,
        onMilestone: setNearby,
        onRoadFinished: intro => advance(intro ? 'intro-finished' : 'camp-reached'),
        onCinematicBeatFinished: (beat) => {
          if (beat === 'battle-transition') setTransition(mode === 'cinematics' ? 'leave' : 'enter');
          else advance({ type: 'cinematic-beat-finished', beat });
        },
        onWeapon: (cue, weight, actorId) => {
          audio.playWeapon(cue, weight);
          if (cue === 'swing' && actorId) audio.playBattleCry(actorId);
        },
        onOpeningSound: (cue, intensity) => audio.playOpeningSound(cue, intensity),
        onAftermathBeatFinished: (beat) => advance({ type: 'aftermath-beat-finished', beat }),
        onBattleImpact: setImpactedSequence,
        onBattleBeatComplete: setPresentedSequence,
        onBattleHudAnchors: (anchors) => {
          const style = viewportRef.current?.style;
          if (!style || !anchors) return;
          style.setProperty('--battle-actor-x', `${anchors.actor.x.toFixed(2)}%`);
          style.setProperty('--battle-actor-y', `${anchors.actor.y.toFixed(2)}%`);
          style.setProperty('--battle-chest-x', `${anchors.chest.x.toFixed(2)}%`);
          style.setProperty('--battle-chest-y', `${anchors.chest.y.toFixed(2)}%`);
          style.setProperty('--battle-target-x', `${anchors.target.x.toFixed(2)}%`);
          style.setProperty('--battle-target-y', `${anchors.target.y.toFixed(2)}%`);
        },
        onFootstep: (intensity) => audio.playFootstep(intensity),
      }, startOpening(mode).phase);
    } catch (error) {
      console.error('Impossible d’initialiser la route de Bala', error);
      setSceneStatus('error');
    }

    return () => {
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [audio, mode]);

  useEffect(() => {
    sceneRef.current?.updatePhase(opening.phase, cinematicBeat, aftermathBeat, transition === 'leave');
  }, [opening.phase, cinematicBeat, aftermathBeat, transition]);

  useEffect(() => {
    const targetTrack = transition === 'enter'
      ? 'battle'
      : transition === 'leave'
        ? 'exploration'
        : opening.phase === 'battle'
          ? 'battle'
          : 'exploration';
    audio.setMusicTrack(targetTrack);
  }, [audio, opening.phase, transition]);

  useEffect(() => {
    if (!playedBeat || minimumSeconds === undefined || sceneStatus !== 'ready' || transition) return;
    const timer = window.setTimeout(() => setAdvanceableBeat(playedBeat), minimumSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [playedBeat, minimumSeconds, sceneStatus, transition]);

  useEffect(() => {
    if (sceneStatus !== 'ready' || transition || !line?.voice) {
      audio.stopVoice();
      return;
    }
    audio.playVoice(line.voice);
    return () => audio.stopVoice();
  }, [audio, line?.voice, sceneStatus, transition]);

  useEffect(() => {
    if (!battleActive) return;
    sceneRef.current?.updateBattle(displayedBattle, highlightedTarget);
  }, [battleActive, displayedBattle, highlightedTarget]);

  useEffect(() => {
    if (!battleActive || transition || playingAction || battle.phase !== 'resolving') return;
    const timer = window.setTimeout(() => setBattle(advanceBattle), BATTLE_STEP_MS);
    return () => window.clearTimeout(timer);
  }, [battleActive, battle, playingAction, transition]);

  const canInteract = sceneStatus === 'ready' && !transition && line !== null
    && advanceableBeat === playedBeat;
  const interact = useCallback(() => {
    if (canInteract) advance('advance');
  }, [canInteract]);

  const switchUnderSmoke = useCallback(() => {
    if (transition === 'leave') {
      advance(mode === 'cinematics' ? 'skip-battle' : 'battle-won');
      return;
    }
    if (transition === 'enter') {
      advance({ type: 'cinematic-beat-finished', beat: 'battle-transition' });
      return;
    }
    setBattle(createRandomAmbushBattle());
    setImpactedSequence(0);
    setPresentedSequence(0);
    setHighlightedTarget(null);
  }, [transition, mode]);

  const finishTransition = useCallback(() => setTransition(null), []);

  function chooseCommand(commandId: BattleCommandId, targetId?: string) {
    if (!battleActive || transition || playingAction) return;
    setHighlightedTarget(null);
    setBattle((state) => chooseBattleCommand(state, commandId, targetId));
  }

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
    <main className="game-viewport" ref={viewportRef} aria-label="Route de Bala"
      data-phase={opening.phase} data-beat={playedBeat} data-scene-status={sceneStatus} data-input-mode={inputMode}>
      <div ref={canvasHostRef} className="canvas-host" />
      {sceneStatus === 'ready' && (opening.phase === 'intro' || opening.phase === 'exploration') && sceneRef.current && (
        menu ? <PauseMenu scene={sceneRef.current} preview={mode === 'exploration'} onClose={hideMenu} muted={muted} onToggleSound={onToggleSound} />
          : <RoadHUD intro={opening.phase === 'intro'} scene={sceneRef.current} nearby={nearby} onMenu={showMenu} />
      )}
      {!battleActive && !transition && !menu && (
        <GameHUD
          sceneStatus={sceneStatus}
          phase={opening.phase}
          showTitleCard={aftermathBeat === 'title-card'}
          readyToAdvance={canInteract}
          line={line}
          muted={muted}
          onToggleSound={onToggleSound}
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
          onRetry={() => setTransition('retry')}
          onContinue={() => setTransition('leave')}
          onExitToTitle={onExitToTitle}
          muted={muted}
          onToggleSound={onToggleSound}
          onUiSound={(cue) => audio.playBattleUi(cue)}
          onHighlightTarget={setHighlightedTarget}
        />
      )}
      {transition && <BattleSmoke onCovered={switchUnderSmoke} onFinish={finishTransition} />}
    </main>
  );
}
