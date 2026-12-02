import type { ChatProps, Message } from './types';
import type {
  IAiChatRequest,
  IAiStreamMeta,
  IProposedTrainingPlan,
} from '@lib/api';
import type { ChangeEvent, KeyboardEvent } from 'react';

import { AiProviderSelect } from '@components/ai/AiProviderSelect';
import { BackgroundBanner } from '@components/ai/BackgroundBanner';
import { AiDisabledBanner } from '@components/AiDisabledBanner';
import { ProposedPlanCard } from '@components/chat/ProposedPlanCard';
import { ExerciseMarkdown } from '@components/training/ExerciseMarkdown';
import { Alert, AlertDescription, AlertTitle } from '@components/ui/alert';
import { Button } from '@components/ui/button';
import { ScrollArea } from '@components/ui/scroll-area';
import { Textarea } from '@components/ui/textarea';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@components/ui/tooltip';
import { AI_ENABLED } from '@constants/features';
import { CHAT_ROLES } from '@constants/storage';
import { useActivePerson } from '@contexts/useActivePerson';
import { useSettings } from '@contexts/useSettings';
import { useAiJobs } from '@hooks/useAiJobs';
import { useAiStatus } from '@hooks/useAiStatus';
import { AiChatError, streamChat } from '@lib/ai';
import { proposedPlanToInput, savePlan } from '@lib/api';
import {
  clearUserMessages,
  refreshUserMessages,
  saveUserMessages,
  subscribeToUserMessages,
} from '@lib/api';
import { cn } from '@lib/utils';
import { BicepsFlexed, Database, Send, Settings, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

const LoadingDots = () => (
  <div className={'flex items-center gap-1 py-1'}>
    <span
      className={
        'h-2 w-2 animate-pulse rounded-full bg-sidebar-foreground/40 [animation-delay:-0.3s]'
      }
    />

    <span
      className={
        'h-2 w-2 animate-pulse rounded-full bg-sidebar-foreground/40 [animation-delay:-0.15s]'
      }
    />

    <span
      className={'h-2 w-2 animate-pulse rounded-full bg-sidebar-foreground/40'}
    />
  </div>
);

export const Chat = ({ dataset, variant = 'drawer' }: ChatProps) => {
  const { t, i18n } = useTranslation();
  const { activePersonId } = useActivePerson();
  const { settings, preferences, updatePreference } = useSettings();
  const { status: aiStatus, refresh: refreshAiStatus } = useAiStatus();
  const { active: chatJobs } = useAiJobs('chat');
  const chatWriting = chatJobs.length > 0;
  const navigate = useNavigate();

  const isPage = variant === 'page';
  const aiLocked = !AI_ENABLED;

  const hasAllSettings = !!(
    settings.name &&
    settings.age &&
    settings.height &&
    settings.sex
  );
  const showSettingsAlert = !hasAllSettings;

  const scrollRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  };

  const smoothScrollToBottom = (duration: number) => {
    const el = scrollRef.current;
    if (!el) {
      return;
    }

    const start = el.scrollTop;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      // ease-in-out
      const ease =
        progress < 0.5
          ? 2 * progress * progress
          : 1 - (-2 * progress + 2) ** 2 / 2;

      // Recalculate target each frame in case content height changed
      const target = el.scrollHeight - el.clientHeight;
      const distance = target - start;
      el.scrollTop = start + distance * ease;

      if (progress < 1) {
        requestAnimationFrame(step);
      } else {
        // Ensure we're at the very bottom
        el.scrollTop = el.scrollHeight;
      }
    };

    requestAnimationFrame(step);
  };

  const [input, setInput] = useState('');
  const [isAttached, setIsAttached] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [loadingModel, setLoadingModel] = useState<string | null>(null);
  const [savingPlanAt, setSavingPlanAt] = useState<number | null>(null);

  const [messages, setMessages] = useState<Message[]>([]);
  const [isAtTop, setIsAtTop] = useState(true);
  const [isAtBottom, setIsAtBottom] = useState(true);

  useEffect(() => {
    const el = scrollRef.current;

    if (!el) {
      return;
    }

    const handleScroll = () => {
      setIsAtTop(el.scrollTop <= 1);
      setIsAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight <= 1);
    };

    handleScroll();
    el.addEventListener('scroll', handleScroll, { passive: true });

    return () => el.removeEventListener('scroll', handleScroll);
  }, [messages.length]);

  // Initialize with welcome message on first render
  useEffect(() => {
    setMessages([
      {
        role: CHAT_ROLES.MODEL,
        parts: [{ text: t('chat.welcomeMessage') }],
      },
    ]);
  }, [t]);

  // Load stored chat history (refreshed after each save)
  useEffect(() => {
    let isFirst = true;
    const unsubscribe = subscribeToUserMessages(
      activePersonId,
      (storedMessages) => {
        if (storedMessages.length > 0) {
          setMessages(storedMessages);

          // On first load, do a slow smooth scroll
          if (isFirst) {
            isFirst = false;
            isAnimating.current = true;
            setTimeout(() => {
              smoothScrollToBottom(2000);
              setTimeout(() => {
                isAnimating.current = false;
              }, 2600);
            }, 100);
          }
        }
      },
    );

    return () => unsubscribe();
  }, [activePersonId]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshUserMessages(activePersonId).catch(() => undefined);
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [activePersonId]);

  const isAnimating = useRef(false);

  // Auto-scroll to bottom whenever messages change (except during initial animation)
  useEffect(() => {
    if (isAnimating.current) {
      return;
    }

    requestAnimationFrame(() => scrollToBottom());
  }, [messages]);

  const sendTurn = async (newUserMessage: Message, history: Message[]) => {
    if (aiLocked) {
      return;
    }
    const userMessageContent =
      newUserMessage.parts[0].text +
      (newUserMessage.attachedDataset
        ? `\n\n${JSON.stringify(newUserMessage.attachedDataset)}`
        : '');

    const emptyModelMessage: Message = {
      role: 'model',
      parts: [{ text: '' }],
    };
    setMessages([...history, emptyModelMessage]);
    setIsStreaming(true);

    let finalMessages: Message[] = [...history, emptyModelMessage];

    // Older messages are summarized into a short prefix; the server adds
    // the profile + code-computed facts to the system prompt.
    const MAX_RECENT = 20;
    let conversationSummary = '';
    let recentMessages = history.filter((m) => m.parts[0]?.text);

    if (recentMessages.length > MAX_RECENT) {
      const olderMessages = recentMessages.slice(0, -MAX_RECENT);
      recentMessages = recentMessages.slice(-MAX_RECENT);

      const olderUserMessages = olderMessages
        .filter((m) => m.role === 'user')
        .map((m) => m.parts[0].text.substring(0, 150))
        .join(' | ');

      const olderModelMessages = olderMessages
        .filter((m) => m.role === 'model')
        .map((m) => m.parts[0].text.substring(0, 150))
        .join(' | ');

      conversationSummary =
        `Earlier in this conversation, the user asked about: ${olderUserMessages.substring(0, 1000)}` +
        `\nYour earlier responses covered: ${olderModelMessages.substring(0, 1000)}` +
        `\nUse this context to maintain continuity but focus on the recent messages.`;
    }

    const request: IAiChatRequest = {
      provider: preferences.aiProvider,
      lang: i18n.language,
      messages: recentMessages.slice(0, -1).map((m) => ({
        role: m.role === 'model' ? 'assistant' : 'user',
        content: m.parts[0].text,
      })),
      userMessage: userMessageContent,
      conversationSummary: conversationSummary || undefined,
    };

    let meta: IAiStreamMeta | null = null;
    let proposedPlan: IProposedTrainingPlan | undefined;

    try {
      const fullText = await streamChat(activePersonId, request, {
        onMeta: (m) => {
          meta = m;
        },
        onLoadingModel: setLoadingModel,
        onChunk: (text) => {
          setLoadingModel(null);
          const modelMessage: Message = {
            role: 'model',
            parts: [{ text }],
            ...(meta ?? {}),
            ...(proposedPlan ? { proposedPlan } : {}),
          };
          finalMessages = [...history, modelMessage];
          setMessages(finalMessages);
        },
        onEvent: (event) => {
          if (event.proposedPlan && typeof event.proposedPlan === 'object') {
            proposedPlan = event.proposedPlan as IProposedTrainingPlan;
          }
        },
      });
      const modelMessage: Message = {
        role: 'model',
        parts: [{ text: fullText }],
        ...(meta ?? {}),
        ...(proposedPlan ? { proposedPlan } : {}),
      };
      finalMessages = [...history, modelMessage];
      setMessages(finalMessages);
    } catch (error) {
      console.error('AI error:', error);
      const chatError = error instanceof AiChatError ? error : null;
      const code = chatError?.code ?? null;
      const model =
        preferences.aiProvider === 'local'
          ? (aiStatus?.local.model ?? '')
          : (aiStatus?.xai.model ?? '');
      const detail = code
        ? t(`chat.errors.${code}`, { model })
        : `${t('chat.errorGenerating')}${error instanceof Error ? `: ${error.message}` : ''}`;
      const partial = chatError?.partialText ?? '';
      const modelMessage: Message = {
        role: 'model',
        parts: [{ text: partial }],
        error: detail,
        incomplete: Boolean(partial) || code === 'stream_interrupted',
        ...(meta ?? {}),
      };
      finalMessages = [...history, modelMessage];
      setMessages(finalMessages);
      if (code && code !== 'stream_interrupted') {
        void refreshAiStatus();
      }
    } finally {
      setIsStreaming(false);
      setLoadingModel(null);
      // The server persists the turn (even if this tab closed). Reload it.
      try {
        await refreshUserMessages(activePersonId);
      } catch {
        toast.error(t('common.saveError'));
      }
    }
  };

  const handleSubmit = () => {
    const trimmedText = input.trim();
    if (aiLocked || !trimmedText || isStreaming || showSettingsAlert) {
      return;
    }
    const newUserMessage: Message = {
      role: CHAT_ROLES.USER,
      parts: [{ text: trimmedText }],
      attachedDataset: isAttached && dataset ? [...dataset] : undefined,
    };

    setInput('');
    setIsAttached(false);
    const history = [...messages, newUserMessage];
    setMessages(history);
    void sendTurn(newUserMessage, history);
  };

  const handleRetry = () => {
    if (aiLocked || isStreaming || showSettingsAlert) {
      return;
    }
    let history = messages;
    while (
      history.length &&
      history[history.length - 1]?.role !== CHAT_ROLES.USER
    ) {
      history = history.slice(0, -1);
    }
    const lastUser = history[history.length - 1];
    if (!lastUser || lastUser.role !== CHAT_ROLES.USER) {
      return;
    }
    setMessages(history);
    void sendTurn(lastUser, history);
  };

  const handleSaveProposedPlan = async (index: number) => {
    if (aiLocked) {
      return;
    }
    const current = messages[index]?.proposedPlan;
    if (!current || current.savedPlanId) {
      return;
    }
    setSavingPlanAt(index);
    try {
      const saved = await savePlan(
        activePersonId,
        null,
        proposedPlanToInput(current),
      );
      setMessages((prev) => {
        const next = prev.map((m, i) =>
          i === index && m.proposedPlan
            ? {
                ...m,
                proposedPlan: { ...m.proposedPlan, savedPlanId: saved.id },
              }
            : m,
        );
        saveUserMessages(activePersonId, next).catch(() => {
          toast.error(t('common.saveError'));
        });

        return next;
      });
    } catch {
      toast.error(t('chat.proposedPlan.saveError'));
    } finally {
      setSavingPlanAt(null);
    }
  };

  return (
    <div
      className={cn(
        'flex h-full w-full flex-col overflow-hidden',
        isPage
          ? 'bg-background text-foreground'
          : 'bg-sidebar text-sidebar-foreground',
      )}
    >
      {/* Header */}
      {isPage ? (
        <div className={'shrink-0 px-6 pt-6 space-y-1'}>
          <div className={'flex items-center justify-between'}>
            <h1 className={'text-3xl font-bold tracking-tight'}>
              {t('chat.title')}
            </h1>
          </div>

          <p className={'text-muted-foreground'}>{t('chat.description')}</p>
        </div>
      ) : (
        <header
          className={'flex h-12 shrink-0 items-center justify-between px-4'}
        >
          <div className={'flex items-center gap-2'}>
            <BicepsFlexed className={'h-4 w-4 text-sidebar-foreground/70'} />

            <span className={'text-sm font-medium'}>{t('chat.title')}</span>

            <BicepsFlexed
              className={'h-4 w-4 -scale-x-100 text-sidebar-foreground/70'}
            />
          </div>
        </header>
      )}

      {aiLocked && (
        <div className={'shrink-0 px-4 pt-3'}>
          <AiDisabledBanner />
        </div>
      )}

      {/* Messages */}
      <ScrollArea
        viewportRef={scrollRef}
        className={cn(
          'min-h-0 flex-1',
          !isAtTop &&
            !isAtBottom &&
            '[mask-image:linear-gradient(to_bottom,transparent_0%,black_32px,black_calc(100%-32px),transparent_100%)]',
          !isAtTop &&
            isAtBottom &&
            '[mask-image:linear-gradient(to_bottom,transparent_0%,black_32px,black_100%)]',
          isAtTop &&
            !isAtBottom &&
            '[mask-image:linear-gradient(to_bottom,black_0%,black_calc(100%-32px),transparent_100%)]',
          showSettingsAlert && '[&>div>div]:h-full',
        )}
      >
        <div
          className={cn(
            'w-full space-y-6 overflow-hidden p-4',
            showSettingsAlert && 'flex h-full items-center justify-center',
          )}
        >
          {showSettingsAlert && (
            <Alert className={'max-w-sm'}>
              <Settings className={'h-4 w-4'} />

              <AlertTitle>{t('chat.settingsAlert.title')}</AlertTitle>

              <AlertDescription>
                {t('chat.settingsAlert.description')}
              </AlertDescription>

              <div className={'col-start-2 mt-3'}>
                <Button
                  size={'sm'}
                  onClick={() => {
                    navigate('/settings/profile');
                  }}
                >
                  {t('chat.settingsAlert.goToSettings')}
                </Button>
              </div>
            </Alert>
          )}

          {!showSettingsAlert &&
            messages.map((message, index) => {
              const isUser = message.role === CHAT_ROLES.USER;
              const isLastMessage = index === messages.length - 1;
              const isCurrentlyStreaming =
                isStreaming && isLastMessage && !isUser;

              return (
                <div
                  key={index}
                  className={cn(
                    'flex w-full',
                    isUser ? 'justify-end' : 'justify-start',
                  )}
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
                        isUser
                          ? 'rounded-3xl rounded-br-sm border border-zinc-200 px-4 py-2.5 dark:border-zinc-700'
                          : 'py-1',
                        isUser
                          ? isPage
                            ? 'bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100'
                            : 'bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100'
                          : isPage
                            ? 'text-foreground'
                            : 'text-sidebar-foreground',
                      )}
                    >
                      {isUser ? (
                        <span className={'break-words'}>
                          {message.parts[0].text}
                        </span>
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

                    {!isUser &&
                      message.proposedPlan &&
                      !isCurrentlyStreaming && (
                        <ProposedPlanCard
                          plan={message.proposedPlan}
                          saving={savingPlanAt === index}
                          onSave={
                            message.proposedPlan.savedPlanId
                              ? undefined
                              : () => {
                                  void handleSaveProposedPlan(index);
                                }
                          }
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
                                isPage
                                  ? 'text-destructive'
                                  : 'text-destructive',
                              )}
                            >
                              {message.error}
                            </p>
                          )}
                          <Button
                            onClick={handleRetry}
                            size={'sm'}
                            variant={'outline'}
                          >
                            {t('chat.retry')}
                          </Button>
                        </div>
                      )}

                    {message.attachedDataset && (
                      <div
                        className={cn(
                          'flex items-center gap-1 text-xs',
                          isPage
                            ? 'text-muted-foreground'
                            : 'text-sidebar-foreground/60',
                        )}
                      >
                        <Database className={'h-3 w-3'} />

                        <span>{t('chat.dataAttached')}</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

          {chatWriting && !isStreaming && (
            <BackgroundBanner message={t('chat.writing')} />
          )}
        </div>
      </ScrollArea>

      {/* Input */}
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
            placeholder={t('chat.placeholder')}
            rows={1}
            value={input}
            className={cn(
              'min-h-[60px] max-h-[200px] w-full resize-none border-0 bg-transparent p-0 shadow-none focus-visible:ring-0 dark:bg-transparent',
              isPage
                ? 'text-foreground placeholder:text-muted-foreground'
                : 'text-sidebar-accent-foreground placeholder:text-sidebar-foreground/50',
            )}
            onChange={(e: ChangeEvent<HTMLTextAreaElement>) =>
              setInput(e.target.value)
            }
            onKeyDown={(e: KeyboardEvent<HTMLTextAreaElement>) => {
              if (
                !aiLocked &&
                input.trim() &&
                e.key === 'Enter' &&
                !e.shiftKey &&
                !isStreaming
              ) {
                e.preventDefault();
                handleSubmit();
              }
            }}
          />

          <div className={'mt-2 flex items-center justify-between'}>
            <div className={'flex items-center gap-3'}>
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      disabled={aiLocked || !dataset || showSettingsAlert}
                      onClick={() => setIsAttached(!isAttached)}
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
                      type={'button'}
                      className={cn(
                        'flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                        isPage
                          ? 'text-muted-foreground hover:bg-destructive/10 hover:text-destructive'
                          : 'text-sidebar-foreground/60 hover:bg-destructive/20 hover:text-destructive',
                      )}
                      onClick={() => {
                        if (aiLocked) {
                          return;
                        }
                        setMessages((prev) => [prev[0]]);
                        clearUserMessages(activePersonId).catch(() => {
                          toast.error(t('common.saveError'));
                        });
                      }}
                    >
                      <Trash2 className={'h-3.5 w-3.5'} />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>{t('chat.clearChat')}</TooltipContent>
                </Tooltip>
              </TooltipProvider>

              <AiProviderSelect
                disabled={aiLocked}
                status={aiStatus}
                value={preferences.aiProvider}
                className={
                  isPage
                    ? 'border-0 bg-transparent text-muted-foreground shadow-none'
                    : 'border-0 bg-transparent text-sidebar-foreground/60 shadow-none'
                }
                onChange={(provider) =>
                  updatePreference('aiProvider', provider)
                }
              />
            </div>

            <Button
              onClick={handleSubmit}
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
    </div>
  );
};
