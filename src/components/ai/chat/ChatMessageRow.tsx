import type { ChatMessageRowProps } from '@components/ai/chat/types';

import { LoadingDots } from '@components/ai/chat/LoadingDots';
import { ProposedPlanCard } from '@components/ai/chat/ProposedPlanCard';
import { ExerciseMarkdown } from '@components/training/ExerciseMarkdown';
import { Button } from '@components/ui/button';
import { CHAT_ROLES } from '@constants/storage';
import { cn } from '@lib/utils';
import { Database } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export const ChatMessageRow = ({
  isLastMessage,
  isPage,
  isStreaming,
  loadingModel,
  message,
  onRetry,
  onSaveProposedPlan,
  savingPlan,
}: ChatMessageRowProps) => {
  const { t } = useTranslation();
  const isUser = message.role === CHAT_ROLES.USER;
  const isCurrentlyStreaming = isStreaming && isLastMessage && !isUser;

  return (
    <div
      className={cn('flex w-full', isUser ? 'justify-end' : 'justify-start')}
    >
      <div
        className={cn(
          'flex min-w-0 flex-col gap-1 overflow-hidden',
          isUser ? 'max-w-[85%] items-end' : 'w-full',
        )}
      >
        <div
          className={cn(
            'min-w-0 overflow-hidden text-sm',
            isUser ? 'rounded-3xl rounded-br-sm border px-4 py-2.5' : 'py-1',
            isUser
              ? isPage
                ? 'border-border bg-muted text-foreground'
                : 'border-sidebar-border bg-sidebar-accent text-sidebar-accent-foreground'
              : isPage
                ? 'text-foreground'
                : 'text-sidebar-foreground',
          )}
        >
          {isUser ? (
            <span className={'break-words'}>{message.parts[0].text}</span>
          ) : isCurrentlyStreaming && !message.parts[0].text ? (
            <div className={'space-y-1'}>
              <LoadingDots />

              {loadingModel && (
                <p className={'text-xs text-muted-foreground'}>
                  {t('chat.loadingModel', { model: loadingModel })}
                </p>
              )}
            </div>
          ) : (
            <div
              className={
                'prose prose-sm dark:prose-invert max-w-full break-words [&>*:first-child]:mt-0 [&>*:last-child]:mb-0 [&_pre]:max-w-full [&_pre]:overflow-x-auto [&_code]:break-all [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto'
              }
            >
              <ExerciseMarkdown
                streaming={isCurrentlyStreaming}
                text={message.parts[0].text}
              />
            </div>
          )}
        </div>

        {!isUser && message.proposedPlan && !isCurrentlyStreaming && (
          <ProposedPlanCard
            onSave={onSaveProposedPlan}
            plan={message.proposedPlan}
            saving={savingPlan}
          />
        )}

        {!isUser && message.model && !isCurrentlyStreaming && (
          <span
            className={cn(
              'text-[10px]',
              isPage
                ? 'text-muted-foreground/70'
                : 'text-sidebar-foreground/40',
            )}
          >
            {message.model}
          </span>
        )}

        {!isUser &&
          isLastMessage &&
          (message.error || message.incomplete) &&
          !isCurrentlyStreaming && (
            <div className={'flex flex-col items-start gap-2 pt-1'}>
              {message.error && (
                <p
                  className={cn(
                    'text-xs',
                    isPage ? 'text-destructive' : 'text-destructive',
                  )}
                >
                  {message.error}
                </p>
              )}
              <Button onClick={onRetry} size={'sm'} variant={'outline'}>
                {t('chat.retry')}
              </Button>
            </div>
          )}

        {message.attachedDataset && (
          <div
            className={cn(
              'flex items-center gap-1 text-xs',
              isPage ? 'text-muted-foreground' : 'text-sidebar-foreground/60',
            )}
          >
            <Database className={'h-3 w-3'} />

            <span>{t('chat.dataAttached')}</span>
          </div>
        )}
      </div>
    </div>
  );
};
