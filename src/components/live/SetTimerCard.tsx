import type { ILiveSetTimer } from '@lib/live/session';

import { Button } from '@components/ui/button';
import { setTimerElapsed } from '@lib/live/session';
import { cn } from '@lib/utils';
import { Play, Square } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { formatClock } from './format';

interface SetTimerCardProps {
  timer: ILiveSetTimer | null;
  now: number;
  targetSec: number | null;
  onStart: () => void;
  onStop: () => void;
}

/** Stopwatch for holds / timed sets; counts down to the target, then up. */
export const SetTimerCard = ({
  timer,
  now,
  targetSec,
  onStart,
  onStop,
}: SetTimerCardProps) => {
  const { t } = useTranslation();
  const elapsed = timer ? setTimerElapsed(timer, now) : 0;
  const countdown = targetSec !== null && targetSec > 0;
  const shown = countdown ? targetSec - elapsed : elapsed;
  const reached = countdown && elapsed >= targetSec;

  return (
    <div
      className={'flex items-center gap-3 rounded-2xl border bg-muted/30 p-3'}
    >
      <div className={'min-w-0 flex-1'}>
        <p className={'text-xs font-medium text-muted-foreground uppercase'}>
          {countdown
            ? t('training.live.setTimerTarget', { seconds: targetSec })
            : t('training.live.setTimer')}
        </p>
        <p
          className={cn(
            'text-5xl leading-none font-bold tabular-nums landscape:max-lg:text-4xl',
            reached && 'text-primary',
          )}
        >
          {formatClock(shown)}
        </p>
      </div>

      {timer ? (
        <Button
          className={'h-14 rounded-xl px-5 text-base'}
          onClick={onStop}
          variant={'destructive'}
        >
          <Square className={'size-5'} />
          {t('training.live.stopTimer')}
        </Button>
      ) : (
        <Button className={'h-14 rounded-xl px-5 text-base'} onClick={onStart}>
          <Play className={'size-5'} />
          {t('training.live.startTimer')}
        </Button>
      )}
    </div>
  );
};
