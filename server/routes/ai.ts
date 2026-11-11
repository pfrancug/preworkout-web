/**
 * AI routes:
 *   GET  /api/ai/status                  xAI key + Ollama reachability / pulled models
 *   POST /api/people/:personId/ai/chat   SSE chat with person-scoped tools + fact pack
 *
 *   POST /api/ai/warmup                  load the local model now (time-boxed)
 *
 * SSE format: see server/ai/stream.ts.
 */
import type { IAiStatus } from '../../shared/ai.ts';
import type { ProposePlanSink } from '../ai/proposePlan.ts';
import type { DB } from '../db.ts';
import type { Hono } from 'hono';

import { stepCountIs, streamText } from 'ai';
import { Hono as HonoApp } from 'hono';
import { z } from 'zod';

import { AI_PROVIDERS } from '../../shared/ai.ts';
import { buildSystemPrompt } from '../ai/context.ts';
import { ensureModelLoaded } from '../ai/ollama.ts';
import {
  AiUnavailableError,
  cloudAi,
  localStatus,
  resolveModel,
  xaiStatus,
} from '../ai/provider.ts';
import { aiSseResponse } from '../ai/stream.ts';
import { AI_TASK_CONFIG } from '../ai/tasks.ts';
import { createPersonTools } from '../ai/tools.ts';

type PersonApp = Hono<{ Variables: { personId: string } }>;

const MAX_PAYLOAD = 100_000;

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
    const status: IAiStatus = {
      xai: xaiStatus(),
      local: await localStatus(),
      cloud: cloudAi(),
    };

    return c.json(status);
  });

  /** Loads the local model now (time-boxed), e.g. from the System page. */
  app.post('/ai/warmup', async (c) => {
    if (cloudAi()) {
      return c.json(
        { error: 'Local model warmup is not available on this deployment' },
        404,
      );
    }
    try {
      const resolved = await resolveModel('local');
      const started = Date.now();
      const loadedNow = await ensureModelLoaded(
        resolved.ollamaUrl ?? '',
        resolved.modelId,
      );

      return c.json({
        model: resolved.modelId,
        loadedNow,
        ms: Date.now() - started,
      });
    } catch (error) {
      if (error instanceof AiUnavailableError) {
        return c.json({ error: error.message, code: error.code }, 503);
      }
      throw error;
    }
  });

  return app;
};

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

    const sink: ProposePlanSink = {};

    return aiSseResponse({
      resolved,
      run: (abortSignal) =>
        streamText({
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
          temperature: AI_TASK_CONFIG.chat.temperature[body.provider],
          maxRetries: 0,
          abortSignal,
          tools: createPersonTools(db, personId, sink),
          stopWhen: stepCountIs(AI_TASK_CONFIG.chat.maxSteps[body.provider]),
        }),
      onComplete: () =>
        sink.proposedPlan ? { proposedPlan: sink.proposedPlan } : undefined,
    });
  });
};
