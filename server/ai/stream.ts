/**
 * SSE for AI answers (chat and reports):
 *   {meta: {provider, model, jobId?}} -> [{status: 'loading_model', model}] ->
 *   {text} chunks -> [extra payload, e.g. {report}] -> [DONE]
 *   or {error, code?} on failure.
 * Generation is decoupled from the HTTP stream: closing the tab does not
 * abort the job. On Vercel, waitUntil keeps the function alive until the
 * result is persisted. Keepalive comments are sent so mobile proxies do
 * not drop an idle SSE stream.
 */
import type { ResolvedModel } from './provider.ts';

import { APICallError } from 'ai';

import { AiUnavailableError } from './errors.ts';
import { keepFunctionAlive } from './keepAlive.ts';
import {
  createIdleWatchdog,
  ensureModelLoaded,
  idleTimeoutMs,
  loadedModels,
  withTag,
} from './ollama.ts';

/** Readable provider error: prefer the API's own message (e.g. bad xAI key). */
export const errorMessage = (error: unknown): string => {
  if (APICallError.isInstance(error)) {
    try {
      const body = JSON.parse(error.responseBody ?? '') as { error?: unknown };
      if (typeof body.error === 'string' && body.error) {
        return body.error;
      }
    } catch {
      // not JSON, fall through
    }
    if (error.message) {
      return error.message;
    }

    return `Provider error (HTTP ${error.statusCode ?? '?'})`;
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }

  return 'Unknown error';
};

interface StreamPart {
  type: string;
  text?: string;
  error?: unknown;
}

/** Enough of a `streamText` / `generate` result to read the stream. */
export interface StreamRun {
  fullStream: AsyncIterable<StreamPart>;
}

export interface AiSseOptions {
  resolved: ResolvedModel;
  /** Optional job id, included in the first `meta` event so the client can poll. */
  jobId?: string;
  /** Starts the generation (e.g. `streamText`) with the watchdog's signal */
  run: (abortSignal: AbortSignal) => StreamRun;
  /**
   * If the first run produced no text and no error, start one more
   * generation (typically without tools) so the user always gets an answer.
   */
  continueIfEmpty?: (
    abortSignal: AbortSignal,
    first: StreamRun,
  ) => StreamRun | Promise<StreamRun | null> | null;
  /** Called with the full answer; a returned object is sent as one more event */
  onComplete?: (text: string) => unknown;
  /** Always called after success or failure (persist job status, etc.). */
  onSettled?: (result: {
    text: string;
    error: unknown | null;
  }) => unknown | Promise<unknown>;
}

const sse = (payload: unknown) => `data: ${JSON.stringify(payload)}\n\n`;
const KEEPALIVE_MS = 15_000;
const XAI_IDLE_TIMEOUT_MS = 180_000;
const EMPTY_ANSWER = 'The model did not produce an answer. Please try again.';

type RelayEvent = { type: 'payload'; chunk: string } | { type: 'end' };

/** Loads a local model if needed, telling the client first. */
const prepareLocal = async (
  resolved: ResolvedModel,
  send: (payload: unknown) => void,
) => {
  if (!resolved.ollamaUrl) {
    return;
  }
  const loaded = await loadedModels(resolved.ollamaUrl);
  if (!loaded.some((m) => withTag(m.name) === withTag(resolved.modelId))) {
    send({ status: 'loading_model', model: resolved.modelId });
  }
  await ensureModelLoaded(resolved.ollamaUrl, resolved.modelId);
};

const generationTimeoutMs = (resolved: ResolvedModel) =>
  resolved.ollamaUrl
    ? idleTimeoutMs()
    : Math.max(idleTimeoutMs(), XAI_IDLE_TIMEOUT_MS);

const relayStream = (
  work: Promise<void>,
  events: RelayEvent[],
  subscribe: (listener: (event: RelayEvent) => void) => () => void,
): Response => {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      const push = (event: RelayEvent) => {
        if (closed) {
          return;
        }
        if (event.type === 'payload') {
          try {
            controller.enqueue(encoder.encode(event.chunk));
          } catch {
            closed = true;
          }
        } else {
          closed = true;
          try {
            controller.close();
          } catch {
            // already closed
          }
        }
      };
      const snapshot = events.slice();
      const unsubscribe = subscribe(push);
      for (const event of snapshot) {
        push(event);
      }
      void work.finally(() => {
        unsubscribe();
      });
    },
    cancel() {
      // Client went away: keep the job running, just stop writing to the body.
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  });
};

export const aiSseResponse = ({
  resolved,
  jobId,
  run,
  continueIfEmpty,
  onComplete,
  onSettled,
}: AiSseOptions): Response => {
  const timeout = generationTimeoutMs(resolved);
  const events: RelayEvent[] = [];
  const listeners = new Set<(event: RelayEvent) => void>();
  const publish = (event: RelayEvent) => {
    events.push(event);
    listeners.forEach((l) => l(event));
  };
  const subscribe = (listener: (event: RelayEvent) => void) => {
    listeners.add(listener);

    return () => listeners.delete(listener);
  };
  const emit = (payload: unknown) =>
    publish({ type: 'payload', chunk: sse(payload) });
  const emitRaw = (chunk: string) => publish({ type: 'payload', chunk });

  const work = (async () => {
    let text = '';
    let failure: unknown = null;
    let watchdog: ReturnType<typeof createIdleWatchdog> | null = null;
    let keepAlive: ReturnType<typeof setInterval> | null = null;
    try {
      emit({
        meta: {
          provider: resolved.provider,
          model: resolved.modelId,
          ...(jobId ? { jobId } : {}),
        },
      });
      await prepareLocal(resolved, emit);
      watchdog = createIdleWatchdog(timeout);
      keepAlive = setInterval(() => {
        emitRaw(': ping\n\n');
      }, KEEPALIVE_MS);
      emitRaw(': ping\n\n');

      const consume = async (generation: StreamRun) => {
        let chunk = '';
        let error: unknown = null;
        for await (const part of generation.fullStream) {
          watchdog?.touch();
          if (part.type === 'text-delta' && part.text) {
            chunk += part.text;
            emit({ text: part.text });
          } else if (part.type === 'error') {
            error = part.error;
          }
        }

        return { text: chunk, failure: error };
      };

      const first = run(watchdog.signal);
      ({ text, failure } = await consume(first));

      if (
        !text &&
        !failure &&
        !watchdog.timedOut() &&
        continueIfEmpty &&
        !watchdog.signal.aborted
      ) {
        const follow = await continueIfEmpty(watchdog.signal, first);
        if (follow) {
          const second = await consume(follow);
          text = second.text;
          failure = second.failure;
        }
      }

      if (watchdog.timedOut()) {
        const detail = `The model "${resolved.modelId}" sent nothing for ${Math.round(timeout / 1000)} s and was stopped (OLLAMA_IDLE_TIMEOUT_MS).`;
        throw resolved.ollamaUrl
          ? new AiUnavailableError('ollama_timeout', detail)
          : new Error(detail);
      }
      if (failure) {
        throw failure;
      }
      let extra: unknown;
      if (onComplete) {
        extra = await onComplete(text);
        if (extra) {
          emit(extra);
        }
      }
      if (!text && !extra) {
        emit({ error: EMPTY_ANSWER });
        failure = new Error(EMPTY_ANSWER);
      } else {
        emitRaw('data: [DONE]\n\n');
      }
    } catch (error) {
      failure = error;
      emit(
        error instanceof AiUnavailableError
          ? { error: error.message, code: error.code }
          : { error: errorMessage(error) },
      );
    } finally {
      if (keepAlive) {
        clearInterval(keepAlive);
      }
      watchdog?.stop();
      try {
        await onSettled?.({ text, error: failure });
      } catch {
        // persistence errors must not hide the original result
      }
      publish({ type: 'end' });
    }
  })();

  keepFunctionAlive(work);

  return relayStream(work, events, subscribe);
};

/** SSE around a long JSON-style task (meta + keepalives + one result event). */
export const aiSseTaskResponse = ({
  resolved,
  jobId,
  run,
  onSettled,
}: {
  resolved: ResolvedModel;
  jobId?: string;
  run: (abortSignal: AbortSignal) => Promise<unknown>;
  onSettled?: (result: {
    extra: unknown;
    error: unknown | null;
  }) => unknown | Promise<unknown>;
}): Response => {
  const timeout = generationTimeoutMs(resolved);
  const events: RelayEvent[] = [];
  const listeners = new Set<(event: RelayEvent) => void>();
  const publish = (event: RelayEvent) => {
    events.push(event);
    listeners.forEach((l) => l(event));
  };
  const subscribe = (listener: (event: RelayEvent) => void) => {
    listeners.add(listener);

    return () => listeners.delete(listener);
  };
  const emit = (payload: unknown) =>
    publish({ type: 'payload', chunk: sse(payload) });
  const emitRaw = (chunk: string) => publish({ type: 'payload', chunk });

  const work = (async () => {
    let extra: unknown;
    let failure: unknown = null;
    let watchdog: ReturnType<typeof createIdleWatchdog> | null = null;
    let keepAlive: ReturnType<typeof setInterval> | null = null;
    try {
      emit({
        meta: {
          provider: resolved.provider,
          model: resolved.modelId,
          ...(jobId ? { jobId } : {}),
        },
      });
      await prepareLocal(resolved, emit);
      watchdog = createIdleWatchdog(timeout);
      keepAlive = setInterval(() => {
        emitRaw(': ping\n\n');
        watchdog?.touch();
      }, KEEPALIVE_MS);
      emitRaw(': ping\n\n');
      extra = await run(watchdog.signal);
      if (watchdog.timedOut()) {
        const detail = `The model "${resolved.modelId}" sent nothing for ${Math.round(timeout / 1000)} s and was stopped (OLLAMA_IDLE_TIMEOUT_MS).`;
        throw resolved.ollamaUrl
          ? new AiUnavailableError('ollama_timeout', detail)
          : new Error(detail);
      }
      if (extra) {
        emit(extra);
      }
      emitRaw('data: [DONE]\n\n');
    } catch (error) {
      failure = error;
      emit(
        error instanceof AiUnavailableError
          ? { error: error.message, code: error.code }
          : { error: errorMessage(error) },
      );
    } finally {
      if (keepAlive) {
        clearInterval(keepAlive);
      }
      watchdog?.stop();
      try {
        await onSettled?.({ extra, error: failure });
      } catch {
        // persistence errors must not hide the original result
      }
      publish({ type: 'end' });
    }
  })();

  keepFunctionAlive(work);

  return relayStream(work, events, subscribe);
};
