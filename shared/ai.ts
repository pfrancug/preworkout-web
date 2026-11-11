/** AI provider switch: xAI (cloud) or a local model served by Ollama. */

export const AI_PROVIDERS = ['xai', 'local'] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

export type AiErrorCode =
  | 'xai_key_missing'
  | 'ollama_unreachable'
  | 'ollama_model_missing'
  /** Ollama answered the load request with an error (e.g. out of memory) */
  | 'ollama_load_failed'
  /** The model did not load within OLLAMA_LOAD_TIMEOUT_MS */
  | 'ollama_load_timeout'
  /** The model went silent for OLLAMA_IDLE_TIMEOUT_MS while generating */
  | 'ollama_timeout';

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
  /** Ollama server version (/api/version) */
  version: string | null;
  /** Models currently in memory (/api/ps) */
  loaded: IOllamaLoadedModel[];
}

export interface IOllamaLoadedModel {
  name: string;
  sizeMb: number | null;
  vramMb: number | null;
  /** Share of the model in GPU memory, 0-100 */
  gpuPct: number | null;
  contextLength: number | null;
  /** When Ollama unloads it (keep_alive) */
  expiresAt: string | null;
}

/** Non-text SSE event: the local model is being loaded into memory. */
export interface IAiStreamStatus {
  status: 'loading_model';
  model: string;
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
