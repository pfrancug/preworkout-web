import type { PointerEvent } from 'react';

import { cn } from '@lib/utils';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRef, useState } from 'react';

import { LvIconButton } from './ui';

const PX = 14;
const SPAN = 24;

export interface DialSpec {
  step: number;
  min: number;
  max: number;
  /** Starting point when the value is still empty. */
  seed: number;
  format: (v: number) => string;
}

interface NumberDialProps {
  spec: DialSpec;
  value: number | null;
  onChange: (v: number) => void;
  unit: string;
  caption?: string;
  onStep?: () => void;
  labels: { less: string; more: string };
}

const snap = (v: number, spec: DialSpec) =>
  Math.min(spec.max, Math.max(spec.min, Math.round(v / spec.step) * spec.step));

/**
 * One big number: drag left/right anywhere on it (a ruler moves under the
 * finger with detents), tap the arrows for single steps, tap the number to
 * type.
 */
export const NumberDial = ({
  spec,
  value,
  onChange,
  unit,
  caption,
  onStep,
  labels,
}: NumberDialProps) => {
  const [typing, setTyping] = useState(false);
  const [residual, setResidual] = useState(0);
  const drag = useRef<{ x: number; base: number; moved: boolean } | null>(null);
  const current = value ?? spec.seed;

  const set = (v: number) => {
    const next = snap(v, spec);
    if (next !== value) {
      onChange(next);
      onStep?.();
    }
  };

  const onDown = (e: PointerEvent) => {
    drag.current = { x: e.clientX, base: current, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) {
      return;
    }
    const dx = e.clientX - d.x;
    if (Math.abs(dx) > 4) {
      d.moved = true;
    }
    const steps = Math.round(-dx / PX);
    const next = snap(d.base + steps * spec.step, spec);
    // Clamped at the ends: the ruler stops following the finger
    const clamped = next !== d.base + steps * spec.step;
    setResidual(clamped ? 0 : dx + steps * PX);
    if (next !== snap(current, spec) || value === null) {
      set(next);
    }
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    setResidual(0);
    if (d && !d.moved) {
      setTyping(true);
    }
  };

  const index = Math.round(current / spec.step);
  const ticks = Array.from({ length: SPAN * 2 + 1 }, (_, k) => k - SPAN);

  return (
    <div className={'flex flex-col items-center'}>
      <div className={'flex w-full items-center justify-between gap-2 px-2'}>
        <LvIconButton
          aria-label={labels.less}
          disabled={current <= spec.min}
          onClick={() => set(current - spec.step)}
          size={48}
        >
          <ChevronLeft className={'size-6'} />
        </LvIconButton>

        {typing ? (
          <input
            autoFocus
            defaultValue={value ?? ''}
            inputMode={'decimal'}
            className={
              'lv-num w-40 bg-transparent text-center text-[88px] leading-none font-extrabold text-white outline-none'
            }
            onBlur={(e) => {
              const v = Number(e.currentTarget.value.replace(',', '.'));
              if (e.currentTarget.value !== '' && Number.isFinite(v)) {
                set(v);
              }
              setTyping(false);
            }}
            onKeyDown={(e) =>
              e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()
            }
          />
        ) : (
          <div
            onPointerCancel={onUp}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            className={
              'flex min-w-0 flex-1 cursor-ew-resize touch-none flex-col items-center'
            }
          >
            <span
              key={value ?? 'empty'}
              className={cn(
                'lv-num lv-digit text-[88px] leading-none font-extrabold',
                value === null ? 'text-white/30' : 'lv-gradient-text',
              )}
            >
              {value === null ? '–' : spec.format(value)}
            </span>
          </div>
        )}

        <LvIconButton
          aria-label={labels.more}
          disabled={current >= spec.max}
          onClick={() => set(value === null ? spec.seed : current + spec.step)}
          size={48}
        >
          <ChevronRight className={'size-6'} />
        </LvIconButton>
      </div>

      <p className={'lv-caps mt-2'}>{unit}</p>
      {caption && (
        <p className={'mt-1 text-[13px] text-[var(--lv-muted)]'}>{caption}</p>
      )}

      <div
        aria-hidden
        onPointerCancel={onUp}
        onPointerDown={onDown}
        onPointerMove={onMove}
        className={
          'lv-ruler relative mt-4 h-12 w-full cursor-ew-resize touch-none overflow-hidden'
        }
        onPointerUp={() => {
          drag.current = null;
          setResidual(0);
        }}
      >
        <div
          className={'absolute top-0 left-1/2 h-full'}
          style={{
            transform: `translateX(${residual}px)`,
            transition:
              residual === 0 ? 'transform 300ms var(--lv-spring)' : 'none',
          }}
        >
          {ticks.map((k) => {
            const i = index + k;
            const v = i * spec.step;
            const major = i % 5 === 0;
            if (v < spec.min || v > spec.max) {
              return null;
            }

            return (
              <span
                key={i}
                style={{ left: k * PX }}
                className={
                  'absolute top-0 flex -translate-x-1/2 flex-col items-center'
                }
              >
                <span
                  className={cn(
                    'w-[2px] rounded-full',
                    major ? 'h-5 bg-white/55' : 'h-3 bg-white/20',
                  )}
                />
                {major && (
                  <span className={'lv-num mt-1 text-[10px] text-white/40'}>
                    {spec.format(v)}
                  </span>
                )}
              </span>
            );
          })}
        </div>
        <span
          className={
            'absolute top-0 left-1/2 h-7 w-[3px] -translate-x-1/2 rounded-full bg-[var(--lv-ember)] shadow-[0_0_12px_var(--lv-ember)]'
          }
        />
      </div>
    </div>
  );
};
