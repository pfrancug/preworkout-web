import type { Message } from '@components/types';
import type { AiProvider, IAiStatus } from '@lib/api';
import type { ChangeEvent, KeyboardEvent } from 'react';

export interface ChatHeaderProps {
  isPage: boolean;
}

export interface ChatSettingsAlertProps {
  onGoToSettings: () => void;
}

export interface ChatMessageRowProps {
  isLastMessage: boolean;
  isPage: boolean;
  isStreaming: boolean;
  loadingModel: string | null;
  message: Message;
  onRetry: () => void;
  onSaveProposedPlan?: () => void;
  savingPlan: boolean;
}

export interface ChatComposerProps {
  aiLocked: boolean;
  aiStatus: IAiStatus | null;
  attachDisabled: boolean;
  input: string;
  isAttached: boolean;
  isPage: boolean;
  isStreaming: boolean;
  onClear: () => void;
  onInputChange: (event: ChangeEvent<HTMLTextAreaElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  onProviderChange: (provider: AiProvider) => void;
  onSubmit: () => void;
  onToggleAttached: () => void;
  provider: AiProvider;
  showSettingsAlert: boolean;
}
