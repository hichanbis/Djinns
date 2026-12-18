import { useCallback, useEffect, useRef, type PointerEvent } from 'react';
import { readTouchMovement } from '../platform/touchMovement';

interface TouchMovementProps {
  onMovement: (x: number, z: number) => void;
}

interface Drag {
  pointerId: number;
  centerX: number;
  centerY: number;
  radius: number;
}

export function TouchMovement({ onMovement }: TouchMovementProps) {
  const padRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLSpanElement>(null);
  const drag = useRef<Drag | null>(null);

  const stop = useCallback(() => {
    if (!drag.current) return;

    const { pointerId } = drag.current;
    drag.current = null;
    const pad = padRef.current;
    if (pad?.hasPointerCapture(pointerId)) pad.releasePointerCapture(pointerId);
    if (thumbRef.current) thumbRef.current.style.transform = '';
    onMovement(0, 0);
  }, [onMovement]);

  useEffect(() => {
    const stopWhenHidden = () => {
      if (document.hidden) stop();
    };

    window.addEventListener('blur', stop);
    document.addEventListener('visibilitychange', stopWhenHidden);
    return () => {
      window.removeEventListener('blur', stop);
      document.removeEventListener('visibilitychange', stopWhenHidden);
      stop();
    };
  }, [stop]);

  function move(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointerId !== event.pointerId || !thumbRef.current) return;

    const { centerX, centerY, radius } = drag.current;
    const { x, z, thumbX, thumbY } = readTouchMovement(event.clientX - centerX, event.clientY - centerY, radius);
    thumbRef.current.style.transform = `translate3d(${thumbX}px, ${thumbY}px, 0)`;
    onMovement(x, z);
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (drag.current || event.button !== 0 || !thumbRef.current) return;

    const pad = event.currentTarget;
    const bounds = pad.getBoundingClientRect();
    pad.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      centerX: bounds.left + bounds.width / 2,
      centerY: bounds.top + bounds.height / 2,
      radius: Math.max(1, (bounds.width - thumbRef.current.offsetWidth) / 2 - 3),
    };
    move(event);
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointerId === event.pointerId) stop();
  }

  return (
    <div
      className="touch-movement"
      ref={padRef}
      role="group"
      aria-label="Joystick de déplacement"
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      onContextMenu={(event) => event.preventDefault()}
    >
      <span className="touch-movement-thumb" ref={thumbRef} aria-hidden="true" />
    </div>
  );
}
