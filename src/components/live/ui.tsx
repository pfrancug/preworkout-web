import type { ButtonHTMLAttributes, PointerEvent, ReactNode } from 'react';

import { cn } from '@lib/utils';
import { useEffect, useId, useRef, useState } from 'react';

/** Glass circle icon button (top bar, side controls). */
export const LvIconButton = ({
  className,
  children,
  size = 44,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { size?: number }) => (
  <button
    type={'button'}
    {...props}
    style={{ width: size, height: size, ...props.style }}
    className={cn(
      'lv-glass lv-press grid shrink-0 place-items-center rounded-full text-[var(--lv-text)] disabled:opacity-35',
      className,
    )}
  >
    {children}
  </button>
);

/** Small rounded pill (adjust rest, chips, actions). */
export const LvPill = ({
  className,
  on,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { on?: boolean }) => (
  <button
    type={'button'}
    {...props}
    data-on={on ? 'true' : 'false'}
    className={cn(
      'lv-pill lv-press inline-flex h-11 items-center justify-center gap-1.5 px-4 text-[15px] disabled:opacity-35',
      className,
    )}
  >
    {children}
  </button>
);

/** Full-width gradient call to action. */
export const LvCta = ({
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button
    type={'button'}
    {...props}
    className={cn(
      'lv-cta lv-press flex h-[60px] w-full items-center justify-center gap-2 rounded-full text-[17px] font-semibold tracking-tight disabled:opacity-40 disabled:shadow-none',
      className,
    )}
  >
    {children}
  </button>
);

/** Text whose changed characters roll in (clock digits, counters). */
export const RollText = ({
  text,
  className,
}: {
  text: string;
  className?: string;
}) => {
  const chars = [...text];

  return (
    <span aria-label={text} className={cn('lv-num inline-flex', className)}>
      {chars.map((ch, i) => (
        <span
          aria-hidden
          className={'lv-digit'}
          // Keyed from the right so a growing number keeps its last digits
          key={`${chars.length - i}-${ch}`}
        >
          {ch}
        </span>
      ))}
    </span>
  );
};

interface RingProps {
  size: number;
  stroke?: number;
  /** 0..1 */
  progress: number;
  children?: ReactNode;
  className?: string;
  /** CSS colours of the arc gradient. */
  from?: string;
  to?: string;
  /** Smooth (per tick) or instant changes. */
  animate?: boolean;
}

/** Progress ring with a gradient arc, a soft glow and a knob at the tip. */
export const Ring = ({
  size,
  stroke = 14,
  progress,
  children,
  className,
  from = 'var(--lv-glow)',
  to = 'var(--lv-glow-2)',
  animate = true,
}: RingProps) => {
  const id = useId().replace(/:/g, '');
  const r = (size - stroke) / 2 - 6;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, progress));
  const angle = p * 2 * Math.PI - Math.PI / 2;
  const knob = {
    x: size / 2 + r * Math.cos(angle),
    y: size / 2 + r * Math.sin(angle),
  };
  const ease = animate
    ? 'stroke-dashoffset 300ms linear, stroke 600ms ease'
    : 'none';

  return (
    <div
      className={cn('relative grid shrink-0 place-items-center', className)}
      style={{ width: size, height: size }}
    >
      <svg
        aria-hidden
        className={'absolute inset-0 -rotate-90 overflow-visible'}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        width={size}
      >
        <defs>
          <linearGradient id={`g${id}`} x1={'0'} x2={'1'} y1={'0'} y2={'1'}>
            <stop offset={'0%'} stopColor={from} />
            <stop offset={'100%'} stopColor={to} />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          fill={'none'}
          r={r}
          stroke={'rgb(255 255 255 / 0.07)'}
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          fill={'none'}
          r={r}
          stroke={`url(#g${id})`}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - p)}
          strokeLinecap={'round'}
          strokeWidth={stroke}
          style={{
            transition: ease,
            filter:
              'drop-shadow(0 0 10px color-mix(in srgb, var(--lv-glow) 70%, transparent))',
          }}
        />
      </svg>
      {p > 0.005 && p < 0.999 && (
        <span
          aria-hidden
          className={'absolute rounded-full bg-white'}
          style={{
            width: stroke * 0.55,
            height: stroke * 0.55,
            left: knob.x - (stroke * 0.55) / 2,
            top: knob.y - (stroke * 0.55) / 2,
            transition: animate
              ? 'left 300ms linear, top 300ms linear'
              : 'none',
            boxShadow: '0 0 12px rgb(255 255 255 / 0.9)',
          }}
        />
      )}
      <div className={'relative flex flex-col items-center'}>{children}</div>
    </div>
  );
};

interface SheetProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  /** Sheet height: content (default) or nearly full screen. */
  tall?: boolean;
  label: string;
  className?: string;
}

const DISMISS_PX = 110;

/**
 * iOS-style bottom sheet: grabber, spring slide, dims + blurs the screen,
 * drag the top area down (or tap outside) to close.
 */
export const LvSheet = ({
  open,
  onClose,
  children,
  tall,
  label,
  className,
}: SheetProps) => {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);
  const [drag, setDrag] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ y: number; t: number } | null>(null);

  // Mount right away on open; unmount after the exit transition
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setMounted(true);
    } else {
      setShown(false);
    }
  }

  useEffect(() => {
    if (open) {
      const raf = requestAnimationFrame(() =>
        requestAnimationFrame(() => setShown(true)),
      );

      return () => cancelAnimationFrame(raf);
    }
    const timer = window.setTimeout(() => {
      setMounted(false);
      setDrag(0);
    }, 460);

    return () => window.clearTimeout(timer);
  }, [open]);

  if (!mounted) {
    return null;
  }

  const onDown = (e: PointerEvent) => {
    start.current = { y: e.clientY, t: performance.now() };
    setDragging(true);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (start.current) {
      const dy = e.clientY - start.current.y;
      // Rubber band upwards, free downwards
      setDrag(dy < 0 ? dy / 6 : dy);
    }
  };
  const onUp = (e: PointerEvent) => {
    if (!start.current) {
      return;
    }
    const dy = e.clientY - start.current.y;
    const velocity = dy / Math.max(1, performance.now() - start.current.t);
    start.current = null;
    setDragging(false);
    if (dy > DISMISS_PX || (dy > 30 && velocity > 0.6)) {
      onClose();
    } else {
      setDrag(0);
    }
  };

  return (
    <div
      aria-modal
      aria-label={label}
      className={'fixed inset-0 z-50 flex flex-col justify-end'}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
      role={'dialog'}
    >
      <div
        aria-hidden
        className={'lv-backdrop absolute inset-0'}
        onClick={onClose}
        style={{ opacity: shown ? 1 : 0 }}
      />
      <div
        data-dragging={dragging ? 'true' : 'false'}
        className={cn(
          'lv-sheet relative mx-auto flex w-full max-w-xl flex-col rounded-t-[34px] pb-[max(env(safe-area-inset-bottom),16px)]',
          tall ? 'h-[92dvh]' : 'max-h-[92dvh]',
          className,
        )}
        style={{
          transform: shown
            ? `translate3d(0, ${Math.max(drag, -24)}px, 0)`
            : 'translate3d(0, 105%, 0)',
        }}
      >
        <div
          onPointerCancel={onUp}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          className={
            'flex shrink-0 cursor-grab touch-none justify-center pt-2 pb-3'
          }
        >
          <span className={'lv-grabber'} />
        </div>
        {children}
      </div>
    </div>
  );
};

/** iOS switch. */
export const LvSwitch = ({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) => (
  <button
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    role={'switch'}
    type={'button'}
    className={cn(
      'relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-300',
      checked ? 'bg-[var(--lv-lime)]' : 'bg-white/15',
    )}
  >
    <span
      style={{ transform: checked ? 'translateX(20px)' : 'none' }}
      className={
        'absolute top-[2px] left-[2px] size-[27px] rounded-full bg-white shadow-md transition-transform duration-300 ease-[var(--lv-bounce)]'
      }
    />
  </button>
);
