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
import { generateAndSavePlan } from '../ai/generatePlan.ts';
import { ensureModelLoaded } from '../ai/ollama.ts';
import {
  AiUnavailableError,
  cloudAi,
  effectiveProvider,
  localStatus,
  resolveModel,
  xaiChatProviderOptions,
  xaiStatus,
} from '../ai/provider.ts';
import { aiSseResponse, aiSseTaskResponse } from '../ai/stream.ts';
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

const createPlanRequestSchema = z.object({
  provider: z.enum(AI_PROVIDERS),
  lang: z.string().max(10),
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
    const system = buildSystemPrompt(
      db,
      personId,
      body.lang,
      body.conversationSummary,
    );
    const messages = [
      ...body.messages,
      { role: 'user' as const, content: body.userMessage },
    ];
    const provider = effectiveProvider(body.provider);
    const providerOptions =
      provider === 'xai' ? xaiChatProviderOptions() : undefined;
    const temperature = AI_TASK_CONFIG.chat.temperature[provider];

    return aiSseResponse({
      resolved,
      run: (abortSignal) =>
        streamText({
          model: resolved.model,
          system,
          messages,
          temperature,
          maxRetries: 0,
          abortSignal,
          tools: createPersonTools(db, personId, sink),
          stopWhen: stepCountIs(AI_TASK_CONFIG.chat.maxSteps[provider]),
          providerOptions,
        }),
      continueIfEmpty: (abortSignal, first) =>
        Promise.resolve(first).then(async (run) => {
          const response = await (
            run as { response?: PromiseLike<{ messages: typeof messages }> }
          ).response;
          if (!response) {
            return null;
          }

          return streamText({
            model: resolved.model,
            system,
            messages: [
              ...messages,
              ...response.messages,
              {
                role: 'user' as const,
                content:
                  'Write the final answer to the user now, using the tool results above. Do not call tools. If you proposed a plan, briefly explain it.',
              },
            ],
            temperature,
            maxRetries: 0,
            abortSignal,
            toolChoice: 'none',
            providerOptions,
          });
        }),
      onComplete: () =>
        sink.proposedPlan ? { proposedPlan: sink.proposedPlan } : undefined,
    });
  });

  person.post('/ai/create-plan', async (c) => {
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
    const parsed = createPlanRequestSchema.safeParse(json);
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

    return aiSseTaskResponse({
      resolved,
      run: async (abortSignal) => {
        const plan = await generateAndSavePlan(
          db,
          personId,
          body.lang,
          resolved,
          abortSignal,
        );

        return { plan };
      },
    });
  });
};
