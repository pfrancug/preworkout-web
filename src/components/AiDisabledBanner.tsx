import { Alert, AlertDescription } from '@components/ui/alert';
import { cn } from '@lib/utils';
import { Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** Prominent notice at the top of an AI page or panel when AI is disabled. */
export const AiDisabledBanner = ({ className }: { className?: string }) => {
  const { t } = useTranslation();

  return (
    <Alert className={cn('border-border bg-muted/60', className)}>
      <Info className={'h-4 w-4'} />
      <AlertDescription>{t('ai.disabledBanner')}</AlertDescription>
    </Alert>
  );
};
