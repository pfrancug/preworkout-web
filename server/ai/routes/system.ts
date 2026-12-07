/**
 * GET /api/system: AI providers and models (Ollama status, loaded and
 * installed models), the AI pipeline step by step, task -> model, usage.
 */
import type { AiProvider, AiTask } from '../../../shared/ai.ts';
import type { IPipelineStep, ISystemStatus } from '../../../shared/system.ts';
import type { Client } from '@libsql/client';

import { Hono } from 'hono';

import { AI_TASKS } from '../../../shared/ai.ts';
import { getPreferences } from '../../repository.ts';
import { queryAll, queryOne } from '../../sql.ts';
import { isAdmin } from '../../users.ts';
import { idleTimeoutMs, loadTimeoutMs, withTag } from '../ollama.ts';
import {
  effectiveProvider,
  localStatus,
  ollamaConfig,
  xaiStatus,
} from '../provider.ts';
import { AI_TASK_CONFIG } from '../tasks.ts';

const count = async (client: Client, sql: string): Promise<number> =>
  (await queryOne<{ n: number }>(client, sql))!.n;

const usage = async (client: Client): Promise<ISystemStatus['usage']> =>
  (await queryAll(
    client,
    `SELECT provider, model, 'chat_messages' AS source, COUNT(*) AS count, MAX(created_at) AS lastAt
         FROM chat_messages WHERE model IS NOT NULL GROUP BY provider, model
       UNION ALL
       SELECT provider, model, 'ai_reports', COUNT(*), MAX(created_at)
         FROM ai_reports GROUP BY provider, model
       UNION ALL
       SELECT provider, model, 'plan_proposals', COUNT(*), MAX(created_at)
         FROM plan_proposals GROUP BY provider, model
       ORDER BY lastAt DESC`,
  )) as unknown as ISystemStatus['usage'];

export const createSystemRoutes = (client: Client) => {
  const app = new Hono();

  // AI usage across all accounts: the owner account only.
  app.use('/system', async (c, next) => {
    if (!(await isAdmin(client, c.get('userId')))) {
      return c.json({ error: 'Forbidden' }, 403);
    }
    await next();
  });

  app.get('/system', async (c) => {
    const xai = xaiStatus();
    const local = await localStatus();
    const prefs = (await getPreferences(client, c.get('userId'))) as {
      aiProvider?: AiProvider;
    } | null;
    const provider: AiProvider = effectiveProvider(
      prefs?.aiProvider ??
        (!local.available && xai.available ? 'xai' : 'local'),
    );
    const activeModel =
      provider === 'xai'
        ? xai.available
          ? xai.model
          : null
        : local.activeModel;
    const providerOk = provider === 'xai' ? xai.available : local.available;
    const inMemory =
      provider === 'local' && local.activeModel
        ? local.loaded.find(
            (m) => withTag(m.name) === withTag(local.activeModel ?? ''),
          )
        : undefined;
    const pending = await count(
      client,
      "SELECT COUNT(*) AS n FROM plan_proposals WHERE status = 'pending'",
    );

    const pipeline: IPipelineStep[] = [
      {
        key: 'data',
        status: 'ok',
        values: {
          diary: await count(client, 'SELECT COUNT(*) AS n FROM diary_entries'),
          workouts: await count(
            client,
            'SELECT COUNT(*) AS n FROM workout_sessions',
          ),
          exercises: await count(client, 'SELECT COUNT(*) AS n FROM exercises'),
          indexed: await count(
            client,
            'SELECT COUNT(*) AS n FROM exercises_fts',
          ),
        },
        tags: ['SQLite', 'FTS5'],
      },
      {
        key: 'analytics',
        status: 'ok',
        values: {},
        tags: ['server/analytics'],
      },
      {
        key: 'facts',
        status: 'ok',
        values: {},
        tags: [
          'context.ts',
          'prefetch.ts',
          'planAdjust.ts',
          'server/ai/coach-notes',
        ],
      },
      {
        key: 'provider',
        status: providerOk ? 'ok' : 'error',
        values: {
          provider,
          model:
            activeModel ??
            (provider === 'xai' ? xai.model : ollamaConfig().model),
          code: (provider === 'xai' ? xai.code : local.code) ?? null,
        },
        tags: activeModel ? [activeModel] : [],
      },
      {
        key: 'memory',
        status:
          provider === 'xai'
            ? 'idle'
            : inMemory
              ? 'ok'
              : local.available
                ? 'warn'
                : 'error',
        values: {
          provider,
          gpuPct: inMemory?.gpuPct ?? null,
          vramMb: inMemory?.vramMb ?? null,
          context: inMemory?.contextLength ?? null,
          loadTimeoutS: Math.round(loadTimeoutMs() / 1000),
        },
        tags: inMemory ? [inMemory.name] : [],
      },
      {
        key: 'generate',
        status: providerOk ? 'ok' : 'error',
        values: { idleTimeoutS: Math.round(idleTimeoutMs() / 1000) },
        tags: [
          'AI SDK streamText',
          provider === 'local' ? 'Ollama /v1' : 'xAI',
        ],
      },
      {
        key: 'validate',
        status: 'ok',
        values: {},
        tags: ['zod', 'JSON schema'],
      },
      {
        key: 'save',
        status: 'ok',
        values: {
          messages: await count(
            client,
            'SELECT COUNT(*) AS n FROM chat_messages',
          ),
          reports: await count(client, 'SELECT COUNT(*) AS n FROM ai_reports'),
          proposals: await count(
            client,
            'SELECT COUNT(*) AS n FROM plan_proposals',
          ),
        },
        tags: ['chat_messages', 'ai_reports', 'plan_proposals'],
      },
      {
        key: 'approve',
        status: pending > 0 ? 'warn' : 'ok',
        values: { pending },
        tags: [],
      },
    ];

    const { baseUrl, model } = ollamaConfig();
    const result: ISystemStatus = {
      checkedAt: new Date().toISOString(),
      provider,
      activeModel,
      status: { xai, local },
      config: {
        ollamaBaseUrl: baseUrl,
        ollamaModel: model,
        xaiModel: xai.model,
        loadTimeoutMs: loadTimeoutMs(),
        idleTimeoutMs: idleTimeoutMs(),
      },
      pipeline,
      tasks: AI_TASKS.map((task: AiTask) => {
        const cfg = AI_TASK_CONFIG[task];

        return {
          task,
          tools: cfg.tools,
          maxSteps: cfg.maxSteps[provider],
          temperature: cfg.temperature[provider],
          output: cfg.output,
          prefetch: [
            ...cfg.prefetch,
            ...cfg.coach.map((topic) => `server/ai/coach-notes/${topic}.md`),
          ],
          savedTo: cfg.savedTo,
        };
      }),
      usage: await usage(client),
    };

    return c.json(result);
  });

  return app;
};
