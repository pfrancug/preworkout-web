import { useOutbox } from '@hooks/useOutbox';
import { WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** Small status strip while an explicit save is waiting for a network retry. */
export const OutboxBanner = () => {
  const { t } = useTranslation();
  const { pending } = useOutbox();

  if (pending === 0) {
    return null;
  }

  return (
    <div
      role={'status'}
      className={
        'flex min-h-9 w-full shrink-0 items-center gap-2 border-b border-amber-500/40 bg-amber-500/10 px-4 py-1 text-sm text-amber-950 dark:text-amber-100'
      }
    >
      <WifiOff className={'size-4 shrink-0'} />
      <span className={'truncate'}>{t('common.waitingForNetwork')}</span>
    </div>
  );
};
