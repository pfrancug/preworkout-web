import type { OrbProps } from './types';
import type { PointerEvent } from 'react';

import { useRef, useState } from 'react';

/** The big round primary button; tap or swipe it up. */
export const Orb = ({ onPress, children, label, size = 96 }: OrbProps) => {
  const [lift, setLift] = useState(0);
  const start = useRef<number | null>(null);
  const fired = useRef(false);

  const onDown = (e: PointerEvent) => {
    start.current = e.clientY;
    fired.current = false;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (start.current === null) {
      return;
    }
    const dy = Math.min(0, e.clientY - start.current);
    setLift(Math.max(dy, -90));
    if (dy < -70 && !fired.current) {
      fired.current = true;
      onPress();
    }
  };
  const onUp = () => {
    start.current = null;
    setLift(0);
  };

  return (
    <button
      aria-label={label}
      onClick={() => !fired.current && onPress()}
      onPointerCancel={onUp}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      type={'button'}
      className={
        'lv-cta lv-orb grid shrink-0 touch-none place-items-center rounded-full active:scale-95'
      }
      style={{
        width: size,
        height: size,
        transform: `translateY(${lift}px) scale(${1 + Math.abs(lift) / 600})`,
        transition: lift === 0 ? 'transform 420ms var(--lv-bounce)' : 'none',
      }}
    >
      {children}
    </button>
  );
};
