import type { AiErrorCode, IAiChatRequest, IAiStreamMeta } from '@lib/api';

import { personPath } from '@lib/api';

export interface ChatStreamCallbacks {
  onMeta: (meta: IAiStreamMeta) => void;
  onChunk: (fullText: string) => void;
  /** The local model is being loaded into memory (first use / after unload) */
  onLoadingModel?: (model: string) => void;
  /** Extra events after the text (e.g. `{ report }`) */
  onEvent?: (event: Record<string, unknown>) => void;
}

/** Error with the server's machine-readable reason (provider unavailable etc.). */
export class AiChatError extends Error {
  readonly code: AiErrorCode | null;
  /** Text already streamed when the connection dropped. */
  readonly partialText: string;

  constructor(
    message: string,
    code: AiErrorCode | null = null,
    partialText = '',
  ) {
    super(message);
    this.name = 'AiChatError';
    this.code = code;
    this.partialText = partialText;
  }
}

/**
 * Streams an answer from `POST /api/people/:personId/ai/chat` (SSE).
 * Resolves with the full text; throws `AiChatError` on failure.
 */
export const streamChat = (
  personId: string,
  body: IAiChatRequest,
  callbacks: ChatStreamCallbacks,
): Promise<string> =>
  streamAiSse(`/api${personPath(personId)}/ai/chat`, body, callbacks);

/**
 * Streams plan generation from `POST /api/people/:personId/ai/create-plan`.
 * The saved plan arrives as an `{ plan }` event.
 */
export const streamCreatePlan = (
  personId: string,
  body: { provider: IAiChatRequest['provider']; lang: string },
  callbacks: ChatStreamCallbacks,
): Promise<string> =>
  streamAiSse(`/api${personPath(personId)}/ai/create-plan`, body, callbacks);

/** No SSE bytes for this long: the stream is treated as dropped. */
const SSE_IDLE_MS = 45_000;
/** Hard cap under the 300s function limit. */
const SSE_TOTAL_MS = 270_000;

/** POSTs `body` and reads the AI SSE stream (chat and reports). */
export const streamAiSse = async (
  url: string,
  body: unknown,
  callbacks: ChatStreamCallbacks,
): Promise<string> => {
  const ac = new AbortController();
  const totalTimer = setTimeout(() => ac.abort(), SSE_TOTAL_MS);
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  const touchIdle = () => {
    if (idleTimer) {
      clearTimeout(idleTimer);
    }
    idleTimer = setTimeout(() => ac.abort(), SSE_IDLE_MS);
  };

  let fullText = '';
  let gotExtra = false;
  let sawDone = false;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ac.signal,
    });

    if (!res.ok) {
      const err = (await res.json().catch(() => null)) as {
        error?: string;
        code?: AiErrorCode;
      } | null;
      throw new AiChatError(
        err?.error ?? `AI request failed (${res.status})`,
        err?.code ?? null,
      );
    }

    const reader = res.body?.getReader();
    if (!reader) {
      throw new AiChatError('No response body', 'no_response_body');
    }

    const decoder = new TextDecoder();
    let buffer = '';
    touchIdle();

    const handle = (data: string) => {
      if (data === '[DONE]') {
        sawDone = true;

        return;
      }
      let parsed: {
        text?: string;
        error?: string;
        code?: AiErrorCode;
        meta?: IAiStreamMeta;
        status?: string;
        model?: string;
      } & Record<string, unknown>;
      try {
        parsed = JSON.parse(data);
      } catch {
        return;
      }
      if (parsed.error) {
        throw new AiChatError(parsed.error, parsed.code ?? null, fullText);
      }
      if (parsed.meta) {
        callbacks.onMeta(parsed.meta);
      } else if (parsed.status === 'loading_model') {
        callbacks.onLoadingModel?.(parsed.model ?? '');
      } else if (parsed.text) {
        fullText += parsed.text;
        callbacks.onChunk(fullText);
      } else {
        gotExtra = true;
        callbacks.onEvent?.(parsed);
      }
    };

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        touchIdle();
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith('data: ')) {
            handle(trimmed.slice(6));
          }
        }
      }
    } catch (error) {
      if (error instanceof AiChatError) {
        throw error;
      }
      throw new AiChatError(
        'The connection dropped before the answer finished.',
        'stream_interrupted',
        fullText,
      );
    }

    if (buffer.trim().startsWith('data: ')) {
      handle(buffer.trim().slice(6));
    }

    if (!sawDone) {
      throw new AiChatError(
        'The connection dropped before the answer finished.',
        'stream_interrupted',
        fullText,
      );
    }

    if (!fullText && !gotExtra) {
      throw new AiChatError(
        'The model did not produce an answer. Please try again.',
        'empty_response',
      );
    }

    return fullText;
  } finally {
    clearTimeout(totalTimer);
    if (idleTimer) {
      clearTimeout(idleTimer);
    }
  }
};
