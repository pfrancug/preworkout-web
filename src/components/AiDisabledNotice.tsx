import { cn } from '@lib/utils';
import { useTranslation } from 'react-i18next';

/** Subtle note shown where AI entry points used to be. */
export const AiDisabledNotice = ({ className }: { className?: string }) => {
  const { t } = useTranslation();

  return (
    <p className={cn('text-xs leading-snug text-muted-foreground', className)}>
      {t('ai.temporarilyDisabled')}
    </p>
  );
};
