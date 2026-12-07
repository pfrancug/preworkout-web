/**
 * AI routes:
 *   GET  /api/ai/status                  xAI key + Ollama reachability / pulled models
 *   POST /api/people/:personId/ai/chat   SSE chat with person-scoped tools + fact pack
 *   POST /api/people/:personId/ai/create-plan
 *   GET  /api/people/:personId/ai/jobs
 *
 *   POST /api/ai/warmup                  load the local model now (time-boxed)
 *
 * SSE format: see server/ai/stream.ts. Jobs keep running if the client drops.
 */
import type {
  IAiJobKind,
  IAiJobStatus,
  IAiStatus,
} from '../../../shared/ai.ts';
import type { ProposePlanSink } from '../proposePlan.ts';
import type { Client } from '@libsql/client';
import type { Hono } from 'hono';

import { stepCountIs, streamText } from 'ai';
import { Hono as HonoApp } from 'hono';
import { z } from 'zod';

import { AI_PROVIDERS } from '../../../shared/ai.ts';
import { buildSystemPrompt } from '../context.ts';
import { generateAndSavePlan } from '../generatePlan.ts';
import {
  appendChatMessage,
  createJob,
  deleteChatMessage,
  finishJob,
  getJob,
  listJobs,
  runningJob,
  updateChatMessage,
} from '../jobs.ts';
import { ensureModelLoaded } from '../ollama.ts';
import {
  AiUnavailableError,
  cloudAi,
  effectiveProvider,
  localStatus,
  resolveModel,
  xaiChatProviderOptions,
  xaiStatus,
} from '../provider.ts';
import { aiSseResponse, aiSseTaskResponse, errorMessage } from '../stream.ts';
import { AI_TASK_CONFIG } from '../tasks.ts';
import { createPersonTools } from '../tools.ts';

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

const JOB_KINDS = ['chat', 'create-plan', 'plan-adjust'] as const;
const JOB_STATUSES = ['pending', 'running', 'done', 'error'] as const;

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

export const registerAiRoutes = (person: PersonApp, client: Client) => {
  person.get('/ai/jobs', async (c) => {
    const kindRaw = c.req.query('kind');
    const kind = JOB_KINDS.includes(kindRaw as IAiJobKind)
      ? (kindRaw as IAiJobKind)
      : undefined;
    const statusRaw = (c.req.query('status') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter((s): s is IAiJobStatus =>
        (JOB_STATUSES as readonly string[]).includes(s),
      );

    return c.json(
      await listJobs(client, c.get('personId'), {
        kind,
        status: statusRaw.length > 0 ? statusRaw : undefined,
      }),
    );
  });

  person.get('/ai/jobs/:jobId', async (c) => {
    const job = await getJob(client, c.get('personId'), c.req.param('jobId'));

    return job ? c.json(job) : c.json({ error: 'Job not found' }, 404);
  });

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

    await appendChatMessage(client, personId, {
      role: 'user',
      parts: [{ text: body.userMessage }],
    });
    const assistantId = await appendChatMessage(client, personId, {
      role: 'model',
      parts: [{ text: '' }],
      provider: resolved.provider,
      model: resolved.modelId,
    });
    const job = await createJob(client, personId, {
      kind: 'chat',
      lang: body.lang,
      provider: resolved.provider,
      model: resolved.modelId,
      assistantMessageId: assistantId,
    });

    const sink: ProposePlanSink = {};
    const system = await buildSystemPrompt(
      client,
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
      jobId: job.id,
      run: (abortSignal) =>
        streamText({
          model: resolved.model,
          system,
          messages,
          temperature,
          maxRetries: 0,
          abortSignal,
          tools: createPersonTools(client, personId, sink),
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
      onSettled: async ({ text, error }) => {
        if (text) {
          await updateChatMessage(client, personId, assistantId, {
            role: 'model',
            parts: [{ text }],
            provider: resolved.provider,
            model: resolved.modelId,
            ...(sink.proposedPlan ? { proposedPlan: sink.proposedPlan } : {}),
          });
        } else {
          await deleteChatMessage(client, personId, assistantId);
        }
        await finishJob(
          client,
          personId,
          job.id,
          error
            ? { status: 'error', error: errorMessage(error) }
            : { status: 'done' },
        );
      },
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

    const existing = await runningJob(client, personId, 'create-plan');
    if (existing) {
      return c.json(
        { error: 'A plan is already being generated', job: existing },
        409,
      );
    }

    let resolved;
    try {
      resolved = await resolveModel(body.provider);
    } catch (error) {
      if (error instanceof AiUnavailableError) {
        return c.json({ error: error.message, code: error.code }, 503);
      }
      throw error;
    }

    const job = await createJob(client, personId, {
      kind: 'create-plan',
      lang: body.lang,
      provider: resolved.provider,
      model: resolved.modelId,
    });

    return aiSseTaskResponse({
      resolved,
      jobId: job.id,
      run: async (abortSignal) => {
        const plan = await generateAndSavePlan(
          client,
          personId,
          body.lang,
          resolved,
          abortSignal,
        );
        await finishJob(client, personId, job.id, {
          status: 'done',
          planId: plan.id,
          result: { name: plan.name },
        });

        return { plan };
      },
      onSettled: async ({ error }) => {
        const current = await getJob(client, personId, job.id);
        if (current && current.status === 'running') {
          await finishJob(client, personId, job.id, {
            status: error ? 'error' : 'done',
            error: error ? errorMessage(error) : null,
          });
        }
      },
    });
  });
};
