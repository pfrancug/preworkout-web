import type { TFunction } from 'i18next';

import { AiChatError } from './chat';

/** Translated reason for a failed AI request (provider unavailable etc.). */
export const aiErrorText = (
  error: unknown,
  t: TFunction,
  model: string,
): string => {
  const code = error instanceof AiChatError ? error.code : null;
  if (code) {
    return t(`chat.errors.${code}`, { model });
  }

  return `${t('chat.errorGenerating')}${error instanceof Error ? `: ${error.message}` : ''}`;
};
