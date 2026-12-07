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
  | 'ollama_timeout'
  /** The SSE stream ended or went idle before [DONE] */
  | 'stream_interrupted'
  /** The response had no readable body to stream */
  | 'no_response_body'
  /** The stream finished without any answer text */
  | 'empty_response';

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
  /** Model actually used (OLLAMA_MODEL when it is pulled, else null) */
  activeModel: string | null;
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
  /** True when this instance always uses xAI (Vercel). */
  cloud?: boolean;
}

export const AI_JOB_KINDS = ['chat', 'create-plan', 'plan-adjust'] as const;
export type IAiJobKind = (typeof AI_JOB_KINDS)[number];
export const AI_JOB_STATUSES = ['pending', 'running', 'done', 'error'] as const;
export type IAiJobStatus = (typeof AI_JOB_STATUSES)[number];

/** Persistent background AI job (survives a closed tab). */
export interface IAiJob {
  id: string;
  personId: string;
  kind: IAiJobKind;
  status: IAiJobStatus;
  lang: string | null;
  provider: string | null;
  model: string | null;
  planId: string | null;
  proposalId: string | null;
  assistantMessageId: number | null;
  error: string | null;
  result: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
}

/** First SSE event of a chat stream. */
export interface IAiStreamMeta {
  provider: AiProvider;
  model: string;
  /** Set when the server will finish and persist even if the client disconnects. */
  jobId?: string;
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

// Tasks and reports

/** Everything the AI is used for; each has its own prompt and settings (server/ai/tasks.ts). */
export const AI_TASKS = [
  'chat',
  'evaluate',
  'cycle_summary',
  'nutrition_summary',
  'plan_adjustment',
  'quick_log',
] as const;
export type AiTask = (typeof AI_TASKS)[number];

/** Tasks that produce a saved text report. */
export const REPORT_TYPES = [
  'evaluate',
  'cycle_summary',
  'nutrition_summary',
] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export interface IAiReportSummary {
  id: number;
  type: ReportType;
  /** YYYY-MM-DD, inclusive */
  dateFrom: string;
  dateTo: string;
  provider: AiProvider;
  model: string;
  lang: string;
  createdAt: string;
}

export interface IAiReport extends IAiReportSummary {
  /** Markdown answer of the model */
  content: string;
  /** Code-computed data the model was given (JSON) */
  facts: unknown;
}

export interface IAiReportRequest {
  type: ReportType;
  provider: AiProvider;
  lang: string;
  /** Range: `days` ending today, or `from` / `to`; cycle_summary defaults to the active plan */
  days?: number;
  from?: string;
  to?: string;
  /** Optional extra question / focus from the coach */
  focus?: string;
}
