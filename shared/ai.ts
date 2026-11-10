/** AI provider switch: xAI (cloud) or a local model served by Ollama. */

export const AI_PROVIDERS = ['xai', 'local'] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

export type AiErrorCode =
  | 'xai_key_missing'
  | 'ollama_unreachable'
  | 'ollama_model_missing';

export interface IAiProviderStatus {
  available: boolean;
  model: string;
  /** Why it is unavailable (machine-readable) */
  code?: AiErrorCode;
  /** Human-readable detail (English) */
  error?: string;
}

export interface ILocalAiStatus extends IAiProviderStatus {
  baseUrl: string;
  reachable: boolean;
  /** Model actually used (the fallback when only it is pulled) */
  activeModel: string | null;
  fallbackModel: string | null;
  /** Names reported by Ollama /api/tags */
  installed: string[];
}

export interface IAiStatus {
  xai: IAiProviderStatus;
  local: ILocalAiStatus;
}

/** First SSE event of a chat stream. */
export interface IAiStreamMeta {
  provider: AiProvider;
  model: string;
}

export interface IAiChatRequest {
  provider: AiProvider;
  /** UI language, the model answers in it */
  lang: string;
  /** Recent conversation (oldest first) */
  messages: { role: 'user' | 'assistant'; content: string }[];
  userMessage: string;
  /** Compact summary of older messages (client-side) */
  conversationSummary?: string;
}
