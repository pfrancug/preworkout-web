import type { Message } from '@components/types';

import { CHAT_ROLES } from '@constants/storage';

export interface ChatRequestContext {
  conversationSummary: string;
  recentMessages: Message[];
}

export const buildUserMessageContent = (newUserMessage: Message): string =>
  newUserMessage.parts[0].text +
  (newUserMessage.attachedDataset
    ? `\n\n${JSON.stringify(newUserMessage.attachedDataset)}`
    : '');

/**
 * Recent history for the request: older messages are summarized into a
 * short prefix; the server adds the profile + code-computed facts to the
 * system prompt.
 */
export const buildConversationContext = (
  history: Message[],
): ChatRequestContext => {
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

  return { conversationSummary, recentMessages };
};

/** History trimmed back to the last user message (for retry). */
export const trimHistoryToLastUserMessage = (
  messages: Message[],
): Message[] => {
  let history = messages;

  while (
    history.length &&
    history[history.length - 1]?.role !== CHAT_ROLES.USER
  ) {
    history = history.slice(0, -1);
  }

  return history;
};

export const scrollToBottom = (el: HTMLElement | null) => {
  if (el) {
    el.scrollTop = el.scrollHeight;
  }
};

export const smoothScrollToBottom = (
  el: HTMLElement | null,
  duration: number,
) => {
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
