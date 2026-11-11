import { Button } from '@components/ui/button';
import { MIDDLE_DOT } from '@constants/display';
import { useLiveSession } from '@hooks/useLiveSession';
import { useNow } from '@hooks/useNow';
import { elapsedMs } from '@lib/live/session';
import { cn } from '@lib/utils';
import { Play, Timer } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';

import { formatElapsed } from './format';

/** Under the app header on every page while a live workout runs. */
export const LiveResumeBanner = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { session } = useLiveSession();
  const visible = !!session && pathname !== '/live';
  const now = useNow(visible, 1000);

  if (!visible || !session) {
    return null;
  }
  const paused = session.pausedAt !== null;

  return (
    <button
      onClick={() => navigate('/live')}
      type={'button'}
      className={
        'flex min-h-12 w-full shrink-0 items-center gap-3 border-b border-primary/40 bg-primary/10 px-4 py-1.5 text-left transition-colors hover:bg-primary/15'
      }
    >
      <Timer className={'size-5 shrink-0 text-primary'} />
      <span className={'min-w-0 flex-1 truncate text-sm'}>
        <span className={'font-semibold'}>{t('training.live.banner')}</span>
        {` ${MIDDLE_DOT} `}
        <span
          className={cn(
            'font-semibold tabular-nums',
            paused && 'text-muted-foreground',
          )}
        >
          {formatElapsed(elapsedMs(session, now))}
        </span>
        {session.title && ` ${MIDDLE_DOT} ${session.title}`}
      </span>
      <Button asChild className={'pointer-events-none h-9'} size={'sm'}>
        <span>
          <Play className={'size-4'} />
          {t('training.live.bannerResume')}
        </span>
      </Button>
    </button>
  );
};
