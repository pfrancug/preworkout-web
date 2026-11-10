import type { AiErrorCode, IAiChatRequest, IAiStreamMeta } from '@lib/api';

import { personPath } from '@lib/api';

export interface ChatStreamCallbacks {
  onMeta: (meta: IAiStreamMeta) => void;
  onChunk: (fullText: string) => void;
}

/** Error with the server's machine-readable reason (provider unavailable etc.). */
export class AiChatError extends Error {
  readonly code: AiErrorCode | null;

  constructor(message: string, code: AiErrorCode | null = null) {
    super(message);
    this.name = 'AiChatError';
    this.code = code;
  }
}

/**
 * Streams an answer from `POST /api/people/:personId/ai/chat` (SSE).
 * Resolves with the full text; throws `AiChatError` on failure.
 */
export const streamChat = async (
  personId: string,
  body: IAiChatRequest,
  callbacks: ChatStreamCallbacks,
): Promise<string> => {
  const res = await fetch(`/api${personPath(personId)}/ai/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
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
    throw new AiChatError('No response body');
  }

  const decoder = new TextDecoder();
  let fullText = '';
  let buffer = '';

  const handle = (data: string) => {
    if (data === '[DONE]') {
      return;
    }
    let parsed: { text?: string; error?: string; meta?: IAiStreamMeta };
    try {
      parsed = JSON.parse(data);
    } catch {
      return;
    }
    if (parsed.error) {
      throw new AiChatError(parsed.error);
    }
    if (parsed.meta) {
      callbacks.onMeta(parsed.meta);
    }
    if (parsed.text) {
      fullText += parsed.text;
      callbacks.onChunk(fullText);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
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

  if (!fullText) {
    throw new AiChatError('The model returned an empty response');
  }

  return fullText;
};
