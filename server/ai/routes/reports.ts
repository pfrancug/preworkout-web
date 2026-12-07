/**
 * AI reports of one person (pre-fetched facts + per-task prompt, no tools):
 *   POST   /api/people/:personId/ai/reports      SSE (server/ai/stream.ts), ends with {report}
 *   GET    /api/people/:personId/ai/reports      list (newest first)
 *   GET    /api/people/:personId/ai/reports/:id  one report incl. content + facts
 *   DELETE /api/people/:personId/ai/reports/:id
 */
import type { Client } from '@libsql/client';
import type { Hono } from 'hono';

import { streamText } from 'ai';
import { z } from 'zod';

import { AI_PROVIDERS, REPORT_TYPES } from '../../../shared/ai.ts';
import { reportFacts, reportRange } from '../prefetch.ts';
import { taskSystemPrompt } from '../prompts.ts';
import { AiUnavailableError, resolveModel } from '../provider.ts';
import {
  deleteReport,
  getReport,
  listReports,
  saveReport,
} from '../reports.ts';
import { aiSseResponse } from '../stream.ts';
import { AI_TASK_CONFIG } from '../tasks.ts';

type PersonApp = Hono<{ Variables: { personId: string } }>;

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const reportRequestSchema = z.object({
  type: z.enum(REPORT_TYPES),
  provider: z.enum(AI_PROVIDERS),
  lang: z.string().max(10),
  days: z.number().int().min(1).max(730).optional(),
  from: DATE.optional(),
  to: DATE.optional(),
  focus: z.string().max(1000).optional(),
});

/** Asks the model to write the report from code-computed facts. */
const USER_MESSAGE = 'Write the report now, based on FACTS.';

export const registerReportRoutes = (person: PersonApp, client: Client) => {
  person.get('/ai/reports', async (c) =>
    c.json(await listReports(client, c.get('personId'))),
  );

  person.get('/ai/reports/:id', async (c) => {
    const report = await getReport(
      client,
      c.get('personId'),
      Number(c.req.param('id')),
    );

    return report ? c.json(report) : c.json({ error: 'Report not found' }, 404);
  });

  person.delete('/ai/reports/:id', async (c) =>
    (await deleteReport(client, c.get('personId'), Number(c.req.param('id'))))
      ? c.body(null, 204)
      : c.json({ error: 'Report not found' }, 404),
  );

  person.post('/ai/reports', async (c) => {
    const parsed = reportRequestSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success) {
      return c.json({ error: 'Invalid request body' }, 400);
    }
    const body = parsed.data;
    const personId = c.get('personId');
    const config = AI_TASK_CONFIG[body.type];

    let resolved;
    try {
      resolved = await resolveModel(body.provider);
    } catch (error) {
      if (error instanceof AiUnavailableError) {
        return c.json({ error: error.message, code: error.code }, 503);
      }
      throw error;
    }

    const range = await reportRange(client, personId, body);
    const facts = await reportFacts(client, personId, body.type, range);

    return aiSseResponse({
      resolved,
      run: (abortSignal) =>
        streamText({
          model: resolved.model,
          system: taskSystemPrompt(body.type, body.lang, facts, body.focus),
          messages: [{ role: 'user', content: USER_MESSAGE }],
          temperature: config.temperature[body.provider],
          maxRetries: 0,
          abortSignal,
        }),
      onComplete: async (content) => {
        const report = await saveReport(client, personId, {
          type: body.type,
          dateFrom: range.from,
          dateTo: range.to,
          provider: resolved.provider,
          model: resolved.modelId,
          lang: body.lang.slice(0, 5),
          focus: body.focus ?? '',
          content,
          facts,
        });

        // facts stay on the server (GET /ai/reports/:id has them)
        return { report: { ...report, facts: undefined } };
      },
    });
  });
};
