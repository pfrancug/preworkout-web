/**
 * AI providers: xAI Grok (cloud) or a local model via Ollama's
 * OpenAI-compatible API. No automatic fallback between them.
 */
import type {
  AiErrorCode,
  AiProvider,
  IAiProviderStatus,
  ILocalAiStatus,
} from '../../shared/ai.ts';
import type { LanguageModel } from 'ai';

import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { createXai } from '@ai-sdk/xai';

const DEFAULT_XAI_MODEL = 'grok-4-1-fast-reasoning';
const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434';
const DEFAULT_OLLAMA_MODEL = 'qwen3.5:9b';
const TAGS_TIMEOUT_MS = 2500;

export class AiUnavailableError extends Error {
  readonly code: AiErrorCode;

  constructor(code: AiErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

const env = (key: string) => process.env[key]?.trim() || null;

export const ollamaConfig = () => ({
  baseUrl: (env('OLLAMA_BASE_URL') ?? DEFAULT_OLLAMA_URL)
    .replace(/\/+$/, '')
    .replace(/\/v1$/, ''),
  model: env('OLLAMA_MODEL') ?? DEFAULT_OLLAMA_MODEL,
  fallbackModel: env('OLLAMA_FALLBACK_MODEL'),
});

const xaiModelId = () => env('XAI_MODEL') ?? DEFAULT_XAI_MODEL;

/** Ollama treats a name without a tag as `:latest`. */
const withTag = (name: string) =>
  name.includes(':') ? name : `${name}:latest`;

export const xaiStatus = (): IAiProviderStatus =>
  env('XAI_API_KEY')
    ? { available: true, model: xaiModelId() }
    : {
        available: false,
        model: xaiModelId(),
        code: 'xai_key_missing',
        error: 'XAI_API_KEY is not set in .env',
      };

/** Asks Ollama which models are pulled (`GET /api/tags`). */
export const localStatus = async (): Promise<ILocalAiStatus> => {
  const { baseUrl, model, fallbackModel } = ollamaConfig();
  const base = { baseUrl, model, fallbackModel };
  let installed: string[];
  try {
    const res = await fetch(`${baseUrl}/api/tags`, {
      signal: AbortSignal.timeout(TAGS_TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const body = (await res.json()) as { models?: { name: string }[] };
    installed = (body.models ?? []).map((m) => m.name);
  } catch (error) {
    return {
      ...base,
      available: false,
      reachable: false,
      activeModel: null,
      installed: [],
      code: 'ollama_unreachable',
      error: `Ollama is not reachable at ${baseUrl} (${
        error instanceof Error ? error.message : String(error)
      }). Start it with "ollama serve".`,
    };
  }

  const has = (name: string | null) =>
    !!name && installed.some((n) => withTag(n) === withTag(name));
  const activeModel = has(model)
    ? model
    : has(fallbackModel)
      ? fallbackModel
      : null;

  return activeModel
    ? { ...base, available: true, reachable: true, activeModel, installed }
    : {
        ...base,
        available: false,
        reachable: true,
        activeModel: null,
        installed,
        code: 'ollama_model_missing',
        error: `Model "${model}" is not pulled. Run: ollama pull ${model}`,
      };
};

export interface ResolvedModel {
  provider: AiProvider;
  modelId: string;
  model: LanguageModel;
}

/** The model for a provider, or an `AiUnavailableError` explaining why not. */
export const resolveModel = async (
  provider: AiProvider,
): Promise<ResolvedModel> => {
  if (provider === 'xai') {
    const status = xaiStatus();
    const apiKey = env('XAI_API_KEY');
    if (!apiKey) {
      throw new AiUnavailableError('xai_key_missing', status.error ?? '');
    }

    return {
      provider,
      modelId: status.model,
      model: createXai({ apiKey })(status.model),
    };
  }

  const status = await localStatus();
  if (!status.activeModel) {
    throw new AiUnavailableError(
      status.code ?? 'ollama_unreachable',
      status.error ?? 'Local model unavailable',
    );
  }
  const ollama = createOpenAICompatible({
    name: 'ollama',
    baseURL: `${status.baseUrl}/v1`,
  });

  return {
    provider,
    modelId: status.activeModel,
    model: ollama.chatModel(status.activeModel),
  };
};
