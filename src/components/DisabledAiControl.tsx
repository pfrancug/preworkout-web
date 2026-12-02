import type { ReactNode } from 'react';

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@components/ui/tooltip';
import { cn } from '@lib/utils';
import { useTranslation } from 'react-i18next';

/**
 * Wraps a disabled control so the "AI is temporarily disabled" tooltip still
 * appears (disabled buttons do not receive pointer events).
 */
export const DisabledAiControl = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) => {
  const { t } = useTranslation();

  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className={cn('inline-flex', className)}>{children}</span>
        </TooltipTrigger>
        <TooltipContent>{t('ai.temporarilyDisabled')}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};
