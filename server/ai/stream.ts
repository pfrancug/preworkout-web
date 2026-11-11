/**
 * SSE for AI answers (chat and reports):
 *   {meta: {provider, model}} -> [{status: 'loading_model', model}] ->
 *   {text} chunks -> [extra payload, e.g. {report}] -> [DONE]
 *   or {error, code?} on failure.
 * Local models are loaded explicitly first (time-boxed) and every generation
 * is aborted after a period of silence, so nothing waits 5 minutes.
 * Keepalive comments are sent while the model works so mobile clients and
 * proxies do not drop an idle SSE stream.
 */
import type { ResolvedModel } from './provider.ts';

import { APICallError } from 'ai';

import { AiUnavailableError } from './errors.ts';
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
}

const sse = (payload: unknown) => `data: ${JSON.stringify(payload)}\n\n`;
const KEEPALIVE_MS = 15_000;
const XAI_IDLE_TIMEOUT_MS = 180_000;
const EMPTY_ANSWER = 'The model did not produce an answer. Please try again.';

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

export const aiSseResponse = ({
  resolved,
  run,
  continueIfEmpty,
  onComplete,
}: AiSseOptions): Response => {
  const encoder = new TextEncoder();
  const timeout = generationTimeoutMs(resolved);
  let abort: (() => void) | null = null;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) =>
        controller.enqueue(encoder.encode(sse(payload)));
      const ping = () => {
        try {
          controller.enqueue(encoder.encode(': ping\n\n'));
        } catch {
          // stream already closed
        }
      };
      send({ meta: { provider: resolved.provider, model: resolved.modelId } });
      let watchdog: ReturnType<typeof createIdleWatchdog> | null = null;
      let keepAlive: ReturnType<typeof setInterval> | null = null;
      try {
        await prepareLocal(resolved, send);
        watchdog = createIdleWatchdog(timeout);
        abort = watchdog.abort;
        keepAlive = setInterval(ping, KEEPALIVE_MS);
        ping();

        const consume = async (generation: StreamRun) => {
          let text = '';
          let failure: unknown = null;
          for await (const part of generation.fullStream) {
            watchdog?.touch();
            if (part.type === 'text-delta' && part.text) {
              text += part.text;
              send({ text: part.text });
            } else if (part.type === 'error') {
              failure = part.error;
            }
          }

          return { text, failure };
        };

        const first = run(watchdog.signal);
        let { text, failure } = await consume(first);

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
            send(extra);
          }
        }
        if (!text && !extra) {
          send({ error: EMPTY_ANSWER });
        } else {
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        }
      } catch (error) {
        send(
          error instanceof AiUnavailableError
            ? { error: error.message, code: error.code }
            : { error: errorMessage(error) },
        );
      } finally {
        if (keepAlive) {
          clearInterval(keepAlive);
        }
        watchdog?.stop();
        controller.close();
      }
    },
    cancel() {
      // client went away: stop generating
      abort?.();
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

/** SSE around a long JSON-style task (meta + keepalives + one result event). */
export const aiSseTaskResponse = ({
  resolved,
  run,
}: {
  resolved: ResolvedModel;
  run: (abortSignal: AbortSignal) => Promise<unknown>;
}): Response => {
  const encoder = new TextEncoder();
  const timeout = generationTimeoutMs(resolved);
  let abort: (() => void) | null = null;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) =>
        controller.enqueue(encoder.encode(sse(payload)));
      const ping = () => {
        try {
          controller.enqueue(encoder.encode(': ping\n\n'));
        } catch {
          // stream already closed
        }
      };
      send({ meta: { provider: resolved.provider, model: resolved.modelId } });
      let watchdog: ReturnType<typeof createIdleWatchdog> | null = null;
      let keepAlive: ReturnType<typeof setInterval> | null = null;
      try {
        await prepareLocal(resolved, send);
        watchdog = createIdleWatchdog(timeout);
        abort = watchdog.abort;
        keepAlive = setInterval(() => {
          ping();
          watchdog?.touch();
        }, KEEPALIVE_MS);
        ping();
        const extra = await run(watchdog.signal);
        if (watchdog.timedOut()) {
          const detail = `The model "${resolved.modelId}" sent nothing for ${Math.round(timeout / 1000)} s and was stopped (OLLAMA_IDLE_TIMEOUT_MS).`;
          throw resolved.ollamaUrl
            ? new AiUnavailableError('ollama_timeout', detail)
            : new Error(detail);
        }
        if (extra) {
          send(extra);
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      } catch (error) {
        send(
          error instanceof AiUnavailableError
            ? { error: error.message, code: error.code }
            : { error: errorMessage(error) },
        );
      } finally {
        if (keepAlive) {
          clearInterval(keepAlive);
        }
        watchdog?.stop();
        controller.close();
      }
    },
    cancel() {
      abort?.();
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
