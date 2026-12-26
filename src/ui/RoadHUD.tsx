import { useCallback, useEffect, useRef, useState } from 'react';
import { movementTarget } from '../core/exploration/locomotion';
import type { DesertScene } from '../engine/DesertScene';
import { useInputMode } from '../platform/inputMode';
import { TouchMovement } from './TouchMovement';

interface RoadProps {
  scene: DesertScene;
  intro: boolean;
  nearby: boolean;
  onMenu: () => void;
}

export function RoadHUD({ scene, nearby, onMenu, intro }: RoadProps) {
  const [reading, setReading] = useState(false);
  const isTouch = useInputMode() === 'touch';
  const keys = useRef(new Set<string>()).current;
  const touch = useRef({ x: 0, z: 0 });
  const drag = useCallback((x: number, z: number) => { touch.current = { x, z }; }, []);
  const examine = useCallback(() => setReading(value => !value), []);

  useEffect(() => {
    if (reading) keys.clear();
    function down(e: KeyboardEvent) {
      if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
      if (e.code === 'Tab' || e.code === 'KeyM' || e.code === 'Escape') {
        e.preventDefault();
        if (intro) return;
        if (reading) setReading(false);
        else onMenu();
      } else if (e.code === 'KeyE' && nearby) examine();
      else {
        keys.add(e.code);
        if (intro) {
          const direction = movementTarget(keys, touch.current);
          if (direction.x || direction.z) scene.releaseLookout();
        }
      }
    }
    const up = (e: KeyboardEvent) => keys.delete(e.code);
    const clear = () => { keys.clear(); scene.move({ x: 0, z: 0 }); };
    let frame = 0;
    let previous = -1;
    const poll = () => {
      const pad = navigator.getGamepads?.().find(p => p?.mapping === 'standard');
      const buttons = (pad?.buttons[9]?.pressed ? 1 : 0) | (pad?.buttons[0]?.pressed ? 2 : 0)
        | (pad?.buttons[1]?.pressed ? 4 : 0);
      const pressed = buttons & ~previous;
      previous = buttons;
      if (!intro && (pressed & 1)) onMenu();
      else if ((pressed & 2) && nearby) examine();
      else if (pressed & 4) setReading(false);
      const [x = 0, z = 0] = pad?.axes ?? [];
      const stick = Math.hypot(x, z) > 0.18 ? { x, z } : touch.current;
      scene.move(reading || document.hidden ? { x: 0, z: 0 } : movementTarget(keys, stick));
      frame = requestAnimationFrame(poll);
    };
    const release = (event: PointerEvent) => {
      if (event.movementX || event.movementY || event.pointerType === 'touch') scene.releaseLookout();
    };
    if (intro) window.addEventListener('pointermove', release);
    poll();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('pointermove', release);
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', clear);
      scene.move({ x: 0, z: 0 });
    };
  }, [intro, keys, nearby, onMenu, reading, scene, examine]);

  return <>
    {!reading && <TouchMovement onMovement={drag} />}
    {!intro && <>
      <button className="btn-hud road-menu" onClick={onMenu} aria-keyshortcuts="Tab M">Gestion {!isTouch && <kbd>Tab</kbd>}</button>
      <div className="road-guide">
        <small>Route de Bala</small>
        <strong>Rejoindre la halte</strong>
        {!isTouch && <span>Flèches · ZQSD / WASD　 Maj pour marcher</span>}
      </div>
    </>}
    {nearby && <section className="road-marker" aria-live="polite">
      {reading && <><h2>Borne de Bala</h2><p>La flèche gravée indique Bala, au-delà du défilé. La piste continue jusqu’aux acacias.</p></>}
      <button className="btn-hud" onClick={examine}>{reading ? 'Reprendre la route' : 'Examiner la borne'} {!isTouch && <kbd>E</kbd>}</button>
    </section>}
  </>;
}
