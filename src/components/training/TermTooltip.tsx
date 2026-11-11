import type { TermTooltipProps } from './types';

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@components/ui/tooltip';
import { useTranslation } from 'react-i18next';

/**
 * Training abbreviation (RPE, RIR) with an explanation on hover and on
 * keyboard focus (Tab). Works inside a <label>: the input stays clickable.
 */
export const TermTooltip = ({ term, children }: TermTooltipProps) => {
  const { t } = useTranslation();

  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <abbr
            tabIndex={0}
            className={
              'cursor-help rounded-sm no-underline decoration-dotted underline-offset-2 outline-none hover:underline focus-visible:underline focus-visible:ring-2 focus-visible:ring-ring/50'
            }
          >
            {children}
          </abbr>
        </TooltipTrigger>

        <TooltipContent
          className={'max-w-xs text-left normal-case'}
          side={'top'}
          sideOffset={4}
        >
          {t(`training.terms.${term}`)}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};
