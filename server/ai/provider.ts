/**
 * AI providers: xAI Grok (cloud) or a local model via Ollama's
 * OpenAI-compatible API. No automatic fallback between them.
 */
import type {
  AiProvider,
  IAiProviderStatus,
  ILocalAiStatus,
} from '../../shared/ai.ts';
import type { LanguageModel } from 'ai';

import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { createXai } from '@ai-sdk/xai';

import { AiUnavailableError } from './errors.ts';
import { loadedModels, ollamaVersion, withTag } from './ollama.ts';

const DEFAULT_XAI_MODEL = 'grok-4.7';

/** Lower reasoning effort for interactive chat / one-tap plan (keeps grok-4.7). */
export const xaiChatProviderOptions = () => ({
  xai: { reasoningEffort: 'low' as const },
});

/**
 * Thinking of local reasoning models (qwen3.5): `OLLAMA_REASONING_EFFORT`
 * none (default) | low | medium | high | default (= let the model decide).
 * Measured on an RTX 4070 Laptop: qwen3.5:9b spent 80-115 s thinking before
 * the first report token; with `none` a short answer takes ~2 s.
 */
export const ollamaReasoningEffort = (): string | null => {
  const value = (process.env.OLLAMA_REASONING_EFFORT ?? 'none').trim();

  return value === '' || value === 'default' ? null : value;
};

/** OpenAI-compatible Ollama provider with the reasoning setting applied. */
export const createOllamaProvider = (baseUrl: string) => {
  const effort = ollamaReasoningEffort();

  return createOpenAICompatible({
    name: 'ollama',
    baseURL: `${baseUrl}/v1`,
    // Ollama supports response_format json_schema (plan adjustment output)
    supportsStructuredOutputs: true,
    transformRequestBody: (body) =>
      effort ? { ...body, reasoning_effort: effort } : body,
  });
};
const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434';
const DEFAULT_OLLAMA_MODEL = 'qwen3.5:9b';
const TAGS_TIMEOUT_MS = 2500;

export { AiUnavailableError };

const env = (key: string) => process.env[key]?.trim() || null;

export const ollamaConfig = () => ({
  baseUrl: (env('OLLAMA_BASE_URL') ?? DEFAULT_OLLAMA_URL)
    .replace(/\/+$/, '')
    .replace(/\/v1$/, ''),
  model: env('OLLAMA_MODEL') ?? DEFAULT_OLLAMA_MODEL,
});

/** Requested provider from AI_PROVIDER or XAI_PROVIDER (e.g. `xai`). */
const envProvider = () =>
  (env('AI_PROVIDER') ?? env('XAI_PROVIDER') ?? '').toLowerCase();

/**
 * Vercel always uses xAI — never Ollama. Local dev uses Turso too, but can
 * switch to the local Ollama model via the provider setting / AI_PROVIDER.
 */
export const cloudAi = (): boolean => process.env.VERCEL === '1';

/** Provider actually used: xAI in the cloud, otherwise the request (default local). */
export const effectiveProvider = (
  requested?: AiProvider | null,
): AiProvider => {
  if (cloudAi()) {
    return 'xai';
  }
  if (requested) {
    return requested;
  }
  const fromEnv = envProvider();

  return fromEnv === 'xai' || fromEnv === 'local' ? fromEnv : 'local';
};

/** Stub Ollama status for cloud deploys (no network call). */
export const cloudLocalStatus = (): ILocalAiStatus => {
  const { baseUrl, model } = ollamaConfig();

  return {
    baseUrl,
    model,
    available: false,
    reachable: false,
    activeModel: null,
    installed: [],
    version: null,
    loaded: [],
    code: 'ollama_unreachable',
    error:
      'Local Ollama is not used on this deployment; xAI is the AI provider.',
  };
};

const xaiModelId = () => env('XAI_MODEL') ?? DEFAULT_XAI_MODEL;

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
  if (cloudAi()) {
    return cloudLocalStatus();
  }
  const { baseUrl, model } = ollamaConfig();
  const base = {
    baseUrl,
    model,
    version: null as string | null,
    loaded: [] as ILocalAiStatus['loaded'],
  };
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

  const [version, loaded] = await Promise.all([
    ollamaVersion(baseUrl),
    loadedModels(baseUrl),
  ]);
  base.version = version;
  base.loaded = loaded;

  const has = (name: string | null) =>
    !!name && installed.some((n) => withTag(n) === withTag(name));
  const activeModel = has(model) ? model : null;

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
  /** Ollama base URL (local provider only), for the load check */
  ollamaUrl: string | null;
}

/** The model for a provider, or an `AiUnavailableError` explaining why not. */
export const resolveModel = async (
  provider: AiProvider,
): Promise<ResolvedModel> => {
  provider = effectiveProvider(provider);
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
      ollamaUrl: null,
    };
  }

  const status = await localStatus();
  if (!status.activeModel) {
    throw new AiUnavailableError(
      status.code ?? 'ollama_unreachable',
      status.error ?? 'Local model unavailable',
    );
  }
  const ollama = createOllamaProvider(status.baseUrl);

  return {
    provider,
    modelId: status.activeModel,
    model: ollama.chatModel(status.activeModel),
    ollamaUrl: status.baseUrl,
  };
};
