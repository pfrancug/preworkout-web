import type { AiProvider, IAiStatus } from '@lib/api';

export interface AiProviderSelectProps {
  value: AiProvider;
  status: IAiStatus | null;
  onChange: (provider: AiProvider) => void;
  className?: string;
  disabled?: boolean;
}

export interface AiStatusDetailsProps {
  status: IAiStatus | null;
  checking: boolean;
  onRefresh: () => void;
}

export interface StatusLineProps {
  ok: boolean;
  label: string;
  detail: string;
}
