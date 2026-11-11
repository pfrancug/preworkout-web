/**
 * SSE for AI answers (chat and reports):
 *   {meta: {provider, model}} -> [{status: 'loading_model', model}] ->
 *   {text} chunks -> [extra payload, e.g. {report}] -> [DONE]
 *   or {error, code?} on failure.
 * Local models are loaded explicitly first (time-boxed) and every generation
 * is aborted after a period of silence, so nothing waits 5 minutes.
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

export interface AiSseOptions {
  resolved: ResolvedModel;
  /** Starts the generation (e.g. `streamText`) with the watchdog's signal */
  run: (abortSignal: AbortSignal) => { fullStream: AsyncIterable<StreamPart> };
  /** Called with the full answer; a returned object is sent as one more event */
  onComplete?: (text: string) => unknown;
}

const sse = (payload: unknown) => `data: ${JSON.stringify(payload)}\n\n`;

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

export const aiSseResponse = ({
  resolved,
  run,
  onComplete,
}: AiSseOptions): Response => {
  const encoder = new TextEncoder();
  const timeout = idleTimeoutMs();
  let abort: (() => void) | null = null;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) =>
        controller.enqueue(encoder.encode(sse(payload)));
      send({ meta: { provider: resolved.provider, model: resolved.modelId } });
      let watchdog: ReturnType<typeof createIdleWatchdog> | null = null;
      try {
        await prepareLocal(resolved, send);
        watchdog = createIdleWatchdog(timeout);
        abort = watchdog.abort;
        const result = run(watchdog.signal);
        let text = '';
        let failure: unknown = null;
        for await (const part of result.fullStream) {
          watchdog.touch();
          if (part.type === 'text-delta' && part.text) {
            text += part.text;
            send({ text: part.text });
          } else if (part.type === 'error') {
            failure = part.error;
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
        if (onComplete && text) {
          const extra = await onComplete(text);
          if (extra) {
            send(extra);
          }
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      } catch (error) {
        send(
          error instanceof AiUnavailableError
            ? { error: error.message, code: error.code }
            : { error: errorMessage(error) },
        );
      } finally {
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
