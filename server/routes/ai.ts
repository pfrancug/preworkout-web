/**
 * AI routes:
 *   GET  /api/ai/status                  xAI key + Ollama reachability / pulled models
 *   POST /api/people/:personId/ai/chat   SSE chat with person-scoped tools + fact pack
 *
 * SSE: `data: {"meta": {provider, model}}`, then `data: {"text": ...}` chunks,
 * `data: {"error": ...}` on failure, and `data: [DONE]`.
 */
import type { IAiStatus } from '../../shared/ai.ts';
import type { DB } from '../db.ts';
import type { Hono } from 'hono';

import { APICallError, stepCountIs, streamText } from 'ai';
import { Hono as HonoApp } from 'hono';
import { z } from 'zod';

import { AI_PROVIDERS } from '../../shared/ai.ts';
import { buildSystemPrompt } from '../ai/context.ts';
import {
  AiUnavailableError,
  localStatus,
  resolveModel,
  xaiStatus,
} from '../ai/provider.ts';
import { createPersonTools } from '../ai/tools.ts';

/** Readable provider error: prefer the API's own message (e.g. bad xAI key). */
const errorMessage = (error: unknown): string => {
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

type PersonApp = Hono<{ Variables: { personId: string } }>;

const MAX_PAYLOAD = 100_000;
/** Small local models get fewer tool round-trips. */
const MAX_STEPS = { xai: 5, local: 4 } as const;

const chatRequestSchema = z.object({
  provider: z.enum(AI_PROVIDERS),
  lang: z.string().max(10),
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string(),
      }),
    )
    .max(60),
  userMessage: z.string().min(1),
  conversationSummary: z.string().max(5000).optional(),
});

export const createAiRoutes = () => {
  const app = new HonoApp();

  app.get('/ai/status', async (c) => {
    const status: IAiStatus = { xai: xaiStatus(), local: await localStatus() };

    return c.json(status);
  });

  return app;
};

const sse = (payload: unknown) => `data: ${JSON.stringify(payload)}\n\n`;

export const registerAiRoutes = (person: PersonApp, db: DB) => {
  person.post('/ai/chat', async (c) => {
    const raw = await c.req.text();
    if (raw.length > MAX_PAYLOAD) {
      return c.json({ error: 'Payload too large' }, 413);
    }
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return c.json({ error: 'Malformed JSON' }, 400);
    }
    const parsed = chatRequestSchema.safeParse(json);
    if (!parsed.success) {
      return c.json({ error: 'Invalid request body' }, 400);
    }
    const body = parsed.data;
    const personId = c.get('personId');

    let resolved;
    try {
      resolved = await resolveModel(body.provider);
    } catch (error) {
      if (error instanceof AiUnavailableError) {
        return c.json({ error: error.message, code: error.code }, 503);
      }
      throw error;
    }

    const result = streamText({
      model: resolved.model,
      system: buildSystemPrompt(
        db,
        personId,
        body.lang,
        body.conversationSummary,
      ),
      messages: [
        ...body.messages,
        { role: 'user' as const, content: body.userMessage },
      ],
      temperature: body.provider === 'local' ? 0.6 : 0.7,
      maxRetries: 0,
      tools: createPersonTools(db, personId),
      stopWhen: stepCountIs(MAX_STEPS[body.provider]),
    });

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (payload: unknown) =>
          controller.enqueue(encoder.encode(sse(payload)));
        send({
          meta: { provider: resolved.provider, model: resolved.modelId },
        });
        try {
          for await (const part of result.fullStream) {
            if (part.type === 'text-delta' && part.text) {
              send({ text: part.text });
            } else if (part.type === 'error') {
              send({ error: errorMessage(part.error) });
            }
          }
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        } catch (error) {
          send({ error: errorMessage(error) });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      },
    });
  });
};
