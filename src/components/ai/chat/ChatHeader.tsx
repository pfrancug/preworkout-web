import type { ChatHeaderProps } from '@components/ai/chat/types';

import { PageHeader } from '@components/training/PageHeader';
import { BicepsFlexed } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export const ChatHeader = ({ isPage }: ChatHeaderProps) => {
  const { t } = useTranslation();

  if (isPage) {
    return (
      <div className={'shrink-0 px-6 pt-6'}>
        <PageHeader
          description={t('chat.description')}
          title={t('chat.title')}
        />
      </div>
    );
  }

  return (
    <header className={'flex h-12 shrink-0 items-center justify-between px-4'}>
      <div className={'flex items-center gap-2'}>
        <BicepsFlexed className={'h-4 w-4 text-sidebar-foreground/70'} />

        <span className={'text-sm font-medium'}>{t('chat.title')}</span>

        <BicepsFlexed
          className={'h-4 w-4 -scale-x-100 text-sidebar-foreground/70'}
        />
      </div>
    </header>
  );
};
