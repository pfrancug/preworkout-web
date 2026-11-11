import { Button } from '@components/ui/button';
import { Card, CardContent } from '@components/ui/card';
import { useLiveSession } from '@hooks/useLiveSession';
import { useNow } from '@hooks/useNow';
import { elapsedMs } from '@lib/live/session';
import { Play, Timer } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

import { formatElapsed } from './format';

/** Dashboard entry: start a live workout, or resume the running one. */
export const LiveHomeCard = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { session } = useLiveSession();
  const now = useNow(!!session, 1000);

  return (
    <Card className={'border-primary/40 py-4'}>
      <CardContent className={'flex flex-wrap items-center gap-3 px-4'}>
        <Timer className={'size-8 shrink-0 text-primary'} />
        <div className={'min-w-0 flex-1'}>
          <p className={'font-semibold'}>{t('training.live.homeTitle')}</p>
          <p className={'text-sm text-muted-foreground'}>
            {t('training.live.homeHint')}
          </p>
        </div>
        <Button
          className={'h-12 w-full rounded-xl text-base sm:w-auto'}
          onClick={() => navigate('/live')}
        >
          <Play className={'size-5'} />
          {session
            ? t('training.live.homeResume', {
                time: formatElapsed(elapsedMs(session, now)),
              })
            : t('training.live.startButton')}
        </Button>
      </CardContent>
    </Card>
  );
};
