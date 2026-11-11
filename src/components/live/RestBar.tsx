import type { ILiveRest } from '@lib/live/session';

import { Button } from '@components/ui/button';
import { MINUS } from '@constants/display';
import { REST_STEP_SECONDS, restRemaining } from '@lib/live/session';
import { cn } from '@lib/utils';
import { SkipForward } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { formatClock } from './format';

interface RestBarProps {
  rest: ILiveRest;
  now: number;
  paused: boolean;
  onAdjust: (deltaSec: number) => void;
  onSkip: () => void;
}

/** Rest countdown in the thumb zone: big digits, -15 s / +15 s, skip. */
export const RestBar = ({
  rest,
  now,
  paused,
  onAdjust,
  onSkip,
}: RestBarProps) => {
  const { t } = useTranslation();
  const remaining = restRemaining(rest, now);
  const over = remaining <= 0;
  const progress = Math.min(
    100,
    Math.max(0, (1 - remaining / Math.max(1, rest.durationSec)) * 100),
  );

  return (
    <div
      aria-live={'polite'}
      className={cn(
        'rounded-2xl border p-3 transition-colors',
        over ? 'border-primary bg-primary/10' : 'bg-muted/40',
      )}
    >
      <div className={'flex items-center gap-3'}>
        <div className={'min-w-0 flex-1'}>
          <p className={'text-xs font-medium text-muted-foreground uppercase'}>
            {over
              ? t('training.live.restOver')
              : paused
                ? t('training.live.restPaused')
                : t('training.live.rest')}
          </p>
          <p
            className={cn(
              'text-5xl leading-none font-bold tabular-nums landscape:max-lg:text-4xl',
              over && 'text-primary',
            )}
          >
            {formatClock(remaining)}
          </p>
        </div>

        <Button
          aria-label={t('training.live.restMinus')}
          className={'h-12 min-w-14 rounded-xl text-base tabular-nums'}
          onClick={() => onAdjust(-REST_STEP_SECONDS)}
          variant={'secondary'}
        >
          {`${MINUS}${REST_STEP_SECONDS}`}
        </Button>

        <Button
          aria-label={t('training.live.restPlus')}
          className={'h-12 min-w-14 rounded-xl text-base tabular-nums'}
          onClick={() => onAdjust(REST_STEP_SECONDS)}
          variant={'secondary'}
        >
          {`+${REST_STEP_SECONDS}`}
        </Button>

        <Button
          aria-label={t('training.live.restSkip')}
          className={'size-12 rounded-xl'}
          onClick={onSkip}
          size={'icon'}
          variant={'outline'}
        >
          <SkipForward className={'size-5'} />
        </Button>
      </div>

      <div className={'mt-2 h-1.5 overflow-hidden rounded-full bg-muted'}>
        <div
          style={{ width: `${progress}%` }}
          className={
            'h-full rounded-full bg-primary transition-[width] duration-300'
          }
        />
      </div>
    </div>
  );
};
