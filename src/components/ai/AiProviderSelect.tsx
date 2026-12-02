import type { AiProviderSelectProps } from './types';
import type { AiProvider } from '@lib/api';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@components/ui/select';
import { cn } from '@lib/utils';
import { Cloud, Cpu } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/**
 * xAI / local switch. An unavailable provider stays selectable only when it
 * is the current one (so the user sees why the chat fails); otherwise it is
 * disabled with the reason.
 */
export const AiProviderSelect = ({
  value,
  status,
  onChange,
  className,
  disabled,
}: AiProviderSelectProps) => {
  const { t } = useTranslation();

  const option = (provider: AiProvider) => {
    const s = status?.[provider];
    const model =
      provider === 'local'
        ? (status?.local.activeModel ?? status?.local.model)
        : s?.model;
    const reason =
      s && !s.available && s.code
        ? t(`chat.errors.${s.code}`, { model: s.model })
        : null;

    return (
      <SelectItem
        disabled={!!s && !s.available && provider !== value}
        key={provider}
        value={provider}
      >
        <div className={'flex flex-col'}>
          <span className={'flex items-center gap-1.5'}>
            {provider === 'xai' ? (
              <Cloud className={'h-3.5 w-3.5'} />
            ) : (
              <Cpu className={'h-3.5 w-3.5'} />
            )}
            {t(`chat.provider.${provider}`)}
          </span>
          <span className={'text-xs text-muted-foreground'}>
            {reason ?? model ?? ''}
          </span>
        </div>
      </SelectItem>
    );
  };

  return (
    <Select
      disabled={disabled}
      onValueChange={(v) => onChange(v as AiProvider)}
      value={value}
    >
      <SelectTrigger
        aria-label={t('chat.provider.label')}
        className={cn('h-7 w-auto gap-1 px-2 text-xs', className)}
      >
        <SelectValue />
      </SelectTrigger>

      <SelectContent>
        {(status?.cloud ? (['xai'] as const) : (['xai', 'local'] as const)).map(
          option,
        )}
      </SelectContent>
    </Select>
  );
};
