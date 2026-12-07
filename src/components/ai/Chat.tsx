import type { ChatProps, Message } from '@components/types';
import type {
  IAiChatRequest,
  IAiStreamMeta,
  IProposedTrainingPlan,
} from '@lib/api';
import type { KeyboardEvent } from 'react';

import { AiDisabledBanner } from '@components/ai/AiDisabledBanner';
import { BackgroundBanner } from '@components/ai/BackgroundBanner';
import { ChatComposer } from '@components/ai/chat/ChatComposer';
import { ChatHeader } from '@components/ai/chat/ChatHeader';
import {
  buildConversationContext,
  buildUserMessageContent,
  scrollToBottom,
  smoothScrollToBottom,
  trimHistoryToLastUserMessage,
} from '@components/ai/chat/chatLogic';
import { ChatMessageRow } from '@components/ai/chat/ChatMessageRow';
import { ChatSettingsAlert } from '@components/ai/chat/ChatSettingsAlert';
import { ScrollArea } from '@components/ui/scroll-area';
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
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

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
              smoothScrollToBottom(scrollRef.current, 2000);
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

    requestAnimationFrame(() => scrollToBottom(scrollRef.current));
  }, [messages]);

  const sendTurn = async (newUserMessage: Message, history: Message[]) => {
    if (aiLocked) {
      return;
    }
    const userMessageContent = buildUserMessageContent(newUserMessage);

    const emptyModelMessage: Message = {
      role: 'model',
      parts: [{ text: '' }],
    };
    setMessages([...history, emptyModelMessage]);
    setIsStreaming(true);

    let finalMessages: Message[] = [...history, emptyModelMessage];

    const { conversationSummary, recentMessages } =
      buildConversationContext(history);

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
    const history = trimHistoryToLastUserMessage(messages);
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

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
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
  };

  const handleToggleAttached = () => {
    setIsAttached(!isAttached);
  };

  const handleClearChat = () => {
    if (aiLocked) {
      return;
    }
    setMessages((prev) => [prev[0]]);
    clearUserMessages(activePersonId).catch(() => {
      toast.error(t('common.saveError'));
    });
  };

  const handleGoToSettings = () => {
    navigate('/settings/profile');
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
      <ChatHeader isPage={isPage} />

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
            <ChatSettingsAlert onGoToSettings={handleGoToSettings} />
          )}

          {!showSettingsAlert &&
            messages.map((message, index) => (
              <ChatMessageRow
                isLastMessage={index === messages.length - 1}
                isPage={isPage}
                isStreaming={isStreaming}
                key={index}
                loadingModel={loadingModel}
                message={message}
                onRetry={handleRetry}
                savingPlan={savingPlanAt === index}
                onSaveProposedPlan={
                  message.proposedPlan?.savedPlanId
                    ? undefined
                    : () => {
                        void handleSaveProposedPlan(index);
                      }
                }
              />
            ))}

          {chatWriting && !isStreaming && (
            <BackgroundBanner message={t('chat.writing')} />
          )}
        </div>
      </ScrollArea>

      {/* Input */}
      <ChatComposer
        aiLocked={aiLocked}
        aiStatus={aiStatus}
        attachDisabled={aiLocked || !dataset || showSettingsAlert}
        input={input}
        isAttached={isAttached}
        isPage={isPage}
        isStreaming={isStreaming}
        onClear={handleClearChat}
        onInputChange={(event) => setInput(event.target.value)}
        onKeyDown={handleComposerKeyDown}
        onSubmit={handleSubmit}
        onToggleAttached={handleToggleAttached}
        provider={preferences.aiProvider}
        showSettingsAlert={showSettingsAlert}
        onProviderChange={(provider) =>
          updatePreference('aiProvider', provider)
        }
      />
    </div>
  );
};
