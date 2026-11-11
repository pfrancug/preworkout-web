import type { ReactNode } from 'react';

import { Button } from '@components/ui/button';
import { EM_DASH } from '@constants/display';
import { cn } from '@lib/utils';
import { Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

interface StepperProps {
  label: ReactNode;
  ariaLabel: string;
  value: number | null;
  onChange: (value: number | null) => void;
  step: number;
  min?: number;
  max?: number;
  integer?: boolean;
  /** First value when "+" is pressed on an empty field. */
  start?: number;
  unit?: string;
  size?: 'lg' | 'md';
  className?: string;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Big -/+ number control for thumbs (48px+ targets); the value is typeable. */
export const Stepper = ({
  label,
  ariaLabel,
  value,
  onChange,
  step,
  min = 0,
  max = 100000,
  integer = false,
  start,
  unit,
  size = 'lg',
  className,
}: StepperProps) => {
  const { t } = useTranslation();
  const [text, setText] = useState<string | null>(null);
  const clamp = (n: number) => Math.min(max, Math.max(min, round(n)));

  const bump = (dir: -1 | 1) => {
    setText(null);
    if (value === null) {
      onChange(dir > 0 ? clamp(start ?? step) : null);

      return;
    }
    const next = clamp(value + dir * step);
    onChange(dir < 0 && value <= min ? null : next);
  };

  const commit = (raw: string) => {
    const trimmed = raw.trim().replace(',', '.');
    if (trimmed === '') {
      onChange(null);

      return;
    }
    const n = Number(trimmed);
    if (Number.isFinite(n)) {
      onChange(clamp(integer ? Math.round(n) : n));
    }
  };

  const big = size === 'lg';
  const buttonClass = cn(
    'shrink-0 rounded-xl',
    big ? 'size-14 [&_svg]:size-6' : 'size-12 [&_svg]:size-5',
  );

  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)}>
      <span className={'text-xs font-medium text-muted-foreground uppercase'}>
        {label}
      </span>

      <div className={'flex items-center gap-2'}>
        <Button
          aria-label={t('training.live.decrease', { field: ariaLabel })}
          className={buttonClass}
          onClick={() => bump(-1)}
          type={'button'}
          variant={'secondary'}
        >
          <Minus />
        </Button>

        <div className={'relative min-w-0 flex-1'}>
          <input
            aria-label={ariaLabel}
            inputMode={integer ? 'numeric' : 'decimal'}
            onBlur={() => setText(null)}
            onFocus={(e) => e.currentTarget.select()}
            placeholder={EM_DASH}
            value={text ?? (value === null ? '' : String(value))}
            className={cn(
              'w-full min-w-0 rounded-xl border bg-background text-center font-semibold tabular-nums outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
              big ? 'h-14 text-3xl' : 'h-12 text-2xl',
              unit && 'pr-8',
            )}
            onChange={(e) => {
              setText(e.target.value);
              commit(e.target.value);
            }}
          />
          {unit && (
            <span
              className={
                'pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground'
              }
            >
              {unit}
            </span>
          )}
        </div>

        <Button
          aria-label={t('training.live.increase', { field: ariaLabel })}
          className={buttonClass}
          onClick={() => bump(1)}
          type={'button'}
          variant={'secondary'}
        >
          <Plus />
        </Button>
      </div>
    </div>
  );
};
