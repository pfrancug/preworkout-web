import type { ChatComposerProps } from '@components/ai/chat/types';

import { AiProviderSelect } from '@components/ai/AiProviderSelect';
import { Button } from '@components/ui/button';
import { Textarea } from '@components/ui/textarea';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@components/ui/tooltip';
import { cn } from '@lib/utils';
import { Database, Send, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export const ChatComposer = ({
  aiLocked,
  aiStatus,
  attachDisabled,
  input,
  isAttached,
  isPage,
  isStreaming,
  onClear,
  onInputChange,
  onKeyDown,
  onProviderChange,
  onSubmit,
  onToggleAttached,
  provider,
  showSettingsAlert,
}: ChatComposerProps) => {
  const { t } = useTranslation();

  return (
    <div className={'shrink-0 px-4 pt-4 pb-6'}>
      <div
        className={cn(
          'rounded-2xl border p-3 transition-colors',
          isPage
            ? 'border-input bg-muted/40'
            : 'border-sidebar-border bg-sidebar-accent/50',
        )}
      >
        <Textarea
          disabled={aiLocked || showSettingsAlert}
          onChange={onInputChange}
          onKeyDown={onKeyDown}
          placeholder={t('chat.placeholder')}
          rows={1}
          value={input}
          className={cn(
            'min-h-[60px] max-h-[200px] w-full resize-none border-0 bg-transparent p-0 shadow-none focus-visible:ring-0 dark:bg-transparent',
            isPage
              ? 'text-foreground placeholder:text-muted-foreground'
              : 'text-sidebar-accent-foreground placeholder:text-sidebar-foreground/50',
          )}
        />

        <div className={'mt-2 flex items-center justify-between'}>
          <div className={'flex items-center gap-3'}>
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    disabled={attachDisabled}
                    onClick={onToggleAttached}
                    type={'button'}
                    className={cn(
                      'flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                      isAttached
                        ? isPage
                          ? 'bg-primary/10 text-primary'
                          : 'bg-sidebar-primary/20 text-sidebar-primary'
                        : isPage
                          ? 'text-muted-foreground hover:bg-muted hover:text-foreground'
                          : 'text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-foreground',
                    )}
                  >
                    <Database className={'h-3.5 w-3.5'} />
                    <span>{t('chat.attachDataset')}</span>
                  </button>
                </TooltipTrigger>
                <TooltipContent>
                  {isAttached
                    ? t('chat.datasetAttached')
                    : t('chat.attachDatasetTooltip')}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>

            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    disabled={aiLocked || showSettingsAlert}
                    onClick={onClear}
                    type={'button'}
                    className={cn(
                      'flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                      isPage
                        ? 'text-muted-foreground hover:bg-destructive/10 hover:text-destructive'
                        : 'text-sidebar-foreground/60 hover:bg-destructive/20 hover:text-destructive',
                    )}
                  >
                    <Trash2 className={'h-3.5 w-3.5'} />
                  </button>
                </TooltipTrigger>
                <TooltipContent>{t('chat.clearChat')}</TooltipContent>
              </Tooltip>
            </TooltipProvider>

            <AiProviderSelect
              disabled={aiLocked}
              onChange={onProviderChange}
              status={aiStatus}
              value={provider}
              className={
                isPage
                  ? 'border-0 bg-transparent text-muted-foreground shadow-none'
                  : 'border-0 bg-transparent text-sidebar-foreground/60 shadow-none'
              }
            />
          </div>

          <Button
            onClick={onSubmit}
            size={'sm'}
            className={cn(
              'h-8 rounded-xl px-4',
              isPage
                ? 'bg-primary text-primary-foreground hover:bg-primary/90'
                : 'bg-sidebar-primary text-sidebar-primary-foreground hover:bg-sidebar-primary/90',
            )}
            disabled={
              aiLocked || !input.trim() || isStreaming || showSettingsAlert
            }
          >
            <Send className={'mr-1.5 h-3.5 w-3.5'} />
            {t('chat.send')}
          </Button>
        </div>
      </div>
    </div>
  );
};
