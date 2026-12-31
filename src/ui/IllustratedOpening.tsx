import { useEffect, useRef, useState } from 'react';
import { damascusLines } from '../core/damascus';
import { advanceClock, hoofInterval, sampleSequence, sequence, type Frame, type LineId } from '../core/damascusSequence';
import { createScene, loadIllustrations } from '../engine/DamascusScene';
import type { GameAudio } from '../platform/audio';
import { GameHUD } from './GameHUD';
import './illustratedOpening.css';

interface Props {
  audio: GameAudio;
  muted: boolean;
  onToggleSound: () => void;
  onFinish: () => void;
  onExitToTitle: () => void;
}

function playFoley(audio: GameAudio, { shot, time }: Frame, from: number) {
  function cue(at: number, ...args: Parameters<GameAudio['playDamascusSound']>) {
    if (from < at && time >= at) audio.playDamascusSound(...args);
  }
  switch (shot.id) {
    case '02':
      cue(0.25, 'rustle', 0.24, 0.58);
      cue(1.35, 'cloth', 0.22, 0.72);
      cue(2.05, 'swing1', 0.16, 1.38);
      cue(3.1, 'rustle', 0.2, 0.52);
      break;
    case '05':
      cue(0.54, 'swing1', 0.21, 1.28);
      cue(1.11, 'cloth', 0.4, 0.85);
      cue(1.16, 'clash', 0.09, 1.72);
      break;
    case '06': cue(0.08, 'swing2', 0.25, 1.04); break;
    case '07a':
      cue(0, 'swing2', 0.52, 0.48);
      cue(1.13, 'rustle', 0.31, 0.68);
      cue(2.16, 'hitLight2', 0.48, 1.64);
      break;
    case '07b':
      cue(0, 'clash', 0.42, 0.74);
      cue(0.27, 'hitMedium1', 0.63, 0.62);
      break;
    case '08':
      cue(0, 'hitHeavy1', 0.78, 0.56);
      cue(0.025, 'clash', 0.67, 0.61);
      cue(0.24, 'hitMedium1', 0.55, 0.75);
      cue(0.48, 'clash', 0.33, 1.15);
      cue(0.86, 'clash', 0.14, 1.48);
      break;
    case '10': cue(0, 'swing1', 0.32, 0.85); break;
    case '11': cue(0, 'cloth', 0.51, 0.8); break;
    case '12a':
      if (Math.floor(time / 0.19) !== Math.floor(from / 0.19)) audio.playFootstep(1);
      break;
    case '12b':
    case '13':
      if (Math.floor(time / hoofInterval) !== Math.floor(from / hoofInterval)) {
        const distance = shot.id === '13' ? (1 - time / shot.length) ** 2 : 1;
        audio.playOpeningSound('hoof', 1.32 * distance);
      }
      break;
  }
}

export function IllustratedOpening({ audio, muted, onToggleSound, onFinish, onExitToTitle }: Props) {
  const [lines] = useState(() => damascusLines(document.documentElement.lang, document.documentElement.dataset.voiceLang));
  const [current, setCurrent] = useState<LineId | null>(null);
  const advance = useRef<LineId | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const target = canvas.current!;
    let cancelled = false;
    let request = 0;
    let last: number | undefined;
    let elapsed = 0;
    let voicing: LineId | null = null;
    let shown: LineId | null = null;
    let previous: Frame | null = null;
    let held = false;
    function skip(event: KeyboardEvent) {
      if (event.code === 'Escape' && !event.repeat) {
        event.preventDefault();
        onFinish();
      }
    }
    function visibility() {
      last = undefined;
      if (document.hidden) voicing = null;
    }
    const viewport = target.parentElement!;
    let idle: number;
    function showControls() {
      delete viewport.dataset.idle;
      window.clearTimeout(idle);
      idle = window.setTimeout(() => { viewport.dataset.idle = 'true'; }, 2600);
    }
    viewport.addEventListener('pointermove', showControls);
    viewport.addEventListener('pointerdown', showControls);
    window.addEventListener('keydown', skip);
    document.addEventListener('visibilitychange', visibility);
    const durations = Promise.all(Object.entries(lines).map(async ([id, line]) =>
      [id, await audio.prepareVoice(line.voice)] as const));
    Promise.all([loadIllustrations(), durations]).then(([images, lengths]) => {
      if (cancelled) return;
      const scene = sequence(Object.fromEntries(lengths));
      const draw = createScene(target, images, scene);
      setStatus('ready');
      showControls();
      const tick = (now: number) => {
        if (document.hidden) {
          request = requestAnimationFrame(tick);
          return;
        }
        const pressed = navigator.getGamepads?.().some(pad => pad?.buttons[9]?.pressed);
        if (pressed && !held) return onFinish();
        held = pressed;
        if (last !== undefined && previous) elapsed = advanceClock(previous, elapsed, (now - last) / 1000);
        last = now;
        if (advance.current && advance.current === previous?.cue?.line) {
          elapsed = Math.max(elapsed, previous.advance);
        }
        advance.current = null;
        const frame = sampleSequence(scene, elapsed);
        if (!frame) return onFinish();
        const { cue, time, shot } = frame;
        const line = cue?.line ?? null;
        const offset = cue ? Math.max(0, time - cue.at) : 0;
        audio.setDamascusScore(frame.score);
        if (line !== shown) {
          shown = line;
          setCurrent(shown);
        }
        const audible = !audio.muted && cue && offset < cue.length ? line : null;
        if (audible !== voicing) {
          voicing = audible;
          if (audible) audio.playVoice(lines[audible].voice, offset);
          else audio.stopVoice();
        }
        playFoley(audio, frame, previous?.shot === shot ? previous.time : -1);
        const pose = audio.muted && line ? audio.silentPose(lines[line].voice, offset) : audio.voicePose();
        draw(frame, pose);
        target.parentElement?.style.setProperty('--shot-opacity', String(frame.opacity));
        previous = frame;
        request = requestAnimationFrame(tick);
      };
      request = requestAnimationFrame(tick);
    }).catch(() => {
      if (!cancelled) setStatus('failed');
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(request);
      window.clearTimeout(idle);
      viewport.removeEventListener('pointermove', showControls);
      viewport.removeEventListener('pointerdown', showControls);
      window.removeEventListener('keydown', skip);
      document.removeEventListener('visibilitychange', visibility);
      audio.stopVoice();
      audio.setDamascusScore(false);
    };
  }, [audio, lines, onFinish]);

  return (
    <main className="game-viewport illustrated-opening" data-phase="damascus" aria-label="Le fiasco de Damas">
      <canvas ref={canvas} role="img" aria-label="À Damas, le faux bannissement d’un djinn tourne au fiasco. Cassim et Mahdi fuient vers Bala." />
      {status === 'loading' && <p role="status">Damas…</p>}
      {status === 'failed' && <p role="alert">Illustration indisponible. Utilise « Passer » pour rejoindre la route de Bala.</p>}
      <GameHUD sceneStatus="ready" phase="cinematic" line={current && lines[current]}
        muted={muted} onToggleSound={onToggleSound}
        onInteract={() => { advance.current = current; }}
        onSkip={onFinish} onExitToTitle={onExitToTitle} onReplay={onFinish} />
    </main>
  );
}
