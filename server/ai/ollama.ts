/**
 * Ollama runtime checks: version, loaded models (`/api/ps`) and an explicit,
 * time-boxed model load (`/api/generate` with an empty prompt) so a hung load
 * fails in seconds with a clear message instead of a 5-minute HTTP timeout.
 */
import type { IOllamaLoadedModel } from '../../shared/ai.ts';

import { AiUnavailableError } from './errors.ts';

const QUICK_TIMEOUT_MS = 2500;
const DEFAULT_LOAD_TIMEOUT_MS = 90_000;
const DEFAULT_IDLE_TIMEOUT_MS = 120_000;
const MB = 1024 * 1024;

const envMs = (key: string, fallback: number) => {
  const value = Number(process.env[key]);

  return Number.isFinite(value) && value > 0 ? value : fallback;
};

/** Max wait for a model to load into memory (`OLLAMA_LOAD_TIMEOUT_MS`). */
export const loadTimeoutMs = () =>
  envMs('OLLAMA_LOAD_TIMEOUT_MS', DEFAULT_LOAD_TIMEOUT_MS);

/** Max silence while generating, also before the first token (`OLLAMA_IDLE_TIMEOUT_MS`). */
export const idleTimeoutMs = () =>
  envMs('OLLAMA_IDLE_TIMEOUT_MS', DEFAULT_IDLE_TIMEOUT_MS);

/** Ollama treats a name without a tag as `:latest`. */
export const withTag = (name: string) =>
  name.includes(':') ? name : `${name}:latest`;

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export const ollamaVersion = async (
  baseUrl: string,
): Promise<string | null> => {
  try {
    const res = await fetch(`${baseUrl}/api/version`, {
      signal: AbortSignal.timeout(QUICK_TIMEOUT_MS),
    });
    const body = (await res.json()) as { version?: string };

    return body.version ?? null;
  } catch {
    return null;
  }
};

interface PsModel {
  name: string;
  size?: number;
  size_vram?: number;
  context_length?: number;
  expires_at?: string;
}

/** Models currently loaded in memory (empty when Ollama is not reachable). */
export const loadedModels = async (
  baseUrl: string,
): Promise<IOllamaLoadedModel[]> => {
  try {
    const res = await fetch(`${baseUrl}/api/ps`, {
      signal: AbortSignal.timeout(QUICK_TIMEOUT_MS),
    });
    const body = (await res.json()) as { models?: PsModel[] };

    return (body.models ?? []).map((m) => ({
      name: m.name,
      sizeMb: m.size ? Math.round(m.size / MB) : null,
      vramMb: m.size_vram !== undefined ? Math.round(m.size_vram / MB) : null,
      gpuPct:
        m.size && m.size_vram !== undefined
          ? Math.round((m.size_vram / m.size) * 100)
          : null,
      contextLength: m.context_length ?? null,
      expiresAt: m.expires_at ?? null,
    }));
  } catch {
    return [];
  }
};

/**
 * Makes sure the model is in memory. Returns `true` when it had to be loaded.
 * Aborting the request also makes Ollama abort the load, so nothing hangs on.
 */
export const ensureModelLoaded = async (
  baseUrl: string,
  model: string,
): Promise<boolean> => {
  const loaded = await loadedModels(baseUrl);
  if (loaded.some((m) => withTag(m.name) === withTag(model))) {
    return false;
  }
  const timeout = loadTimeoutMs();
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, prompt: '', stream: false }),
      signal: AbortSignal.timeout(timeout),
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new AiUnavailableError(
        'ollama_load_timeout',
        `Model "${model}" did not load within ${Math.round(timeout / 1000)} s. Check "ollama ps" and free GPU memory, restart Ollama or use a smaller model (OLLAMA_LOAD_TIMEOUT_MS to wait longer).`,
      );
    }
    throw new AiUnavailableError(
      'ollama_unreachable',
      `Ollama is not reachable at ${baseUrl} (${message(error)}). Start it with "ollama serve".`,
    );
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new AiUnavailableError(
      'ollama_load_failed',
      `Ollama could not load "${model}": ${body?.error ?? `HTTP ${res.status}`}`,
    );
  }

  return true;
};

/**
 * Aborts a generation that stays silent for too long (before the first token
 * or between parts). Call `touch()` on every stream part.
 */
export const createIdleWatchdog = (ms: number) => {
  const controller = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const touch = () => {
    if (timer) {
      clearTimeout(timer);
    }
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, ms);
  };
  touch();

  const stop = () => {
    if (timer) {
      clearTimeout(timer);
    }
  };

  return {
    signal: controller.signal,
    touch,
    stop,
    abort: () => {
      stop();
      controller.abort();
    },
    timedOut: () => timedOut,
  };
};
