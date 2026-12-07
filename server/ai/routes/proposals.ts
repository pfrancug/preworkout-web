/**
 * AI plan adjustment (structured output, owner decides):
 *   POST /api/people/:personId/plans/:planId/ai/adjust   SSE, ends with {proposal}
 *   GET  /api/people/:personId/plans/:planId/proposals
 *   POST /api/people/:personId/proposals/:id/accept      body {indexes?: number[]}
 *   POST /api/people/:personId/proposals/:id/reject
 */
import type { Client } from '@libsql/client';
import type { Context, Hono } from 'hono';

import { Output, streamText } from 'ai';
import { z } from 'zod';

import { AI_PROVIDERS } from '../../../shared/ai.ts';
import { PLANS_IN_USE } from '../../../shared/features.ts';
import { resolveRange, todayKey } from '../../analytics/index.ts';
import { getPlan } from '../../training/plans.ts';
import {
  decideProposal,
  listProposals,
  saveProposal,
} from '../../training/proposals.ts';
import { createJob, finishJob, getJob, runningJob } from '../jobs.ts';
import {
  adjustmentFacts,
  proposalSchema,
  resolveProposal,
} from '../planAdjust.ts';
import { taskSystemPrompt } from '../prompts.ts';
import { AiUnavailableError, resolveModel } from '../provider.ts';
import { aiSseResponse, errorMessage } from '../stream.ts';
import { AI_TASK_CONFIG } from '../tasks.ts';

type PersonApp = Hono<{ Variables: { personId: string } }>;

const RESULTS_DAYS = 28;

const adjustRequestSchema = z.object({
  provider: z.enum(AI_PROVIDERS),
  lang: z.string().max(10),
  instructions: z.string().max(1000).optional(),
});

const USER_MESSAGE =
  'Propose the plan changes now, as JSON matching the schema.';

export const registerProposalRoutes = (person: PersonApp, client: Client) => {
  // Plans are TODO: AI plan adjustment is off (plans stay viewable / editable).
  person.use('/plans/:planId/ai/adjust', async (c, next) =>
    PLANS_IN_USE
      ? next()
      : c.json({ error: 'Plan adjustment is disabled' }, 403),
  );
  person.use('/proposals/:id/*', async (c, next) =>
    PLANS_IN_USE
      ? next()
      : c.json({ error: 'Plan adjustment is disabled' }, 403),
  );
  person.use('/plans/:planId/proposals', async (c, next) =>
    PLANS_IN_USE
      ? next()
      : c.json({ error: 'Plan adjustment is disabled' }, 403),
  );

  person.get('/plans/:planId/proposals', async (c) =>
    c.json(
      await listProposals(client, c.get('personId'), c.req.param('planId')),
    ),
  );

  person.post('/plans/:planId/ai/adjust', async (c) => {
    const parsed = adjustRequestSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success) {
      return c.json({ error: 'Invalid request body' }, 400);
    }
    const body = parsed.data;
    const personId = c.get('personId');
    const plan = await getPlan(client, personId, c.req.param('planId'));
    if (!plan) {
      return c.json({ error: 'Plan not found' }, 404);
    }
    if (plan.days.length === 0) {
      return c.json({ error: 'The plan has no days yet' }, 400);
    }

    const existing = await runningJob(client, personId, 'plan-adjust');
    if (existing && existing.planId === plan.id) {
      return c.json(
        { error: 'A plan adjustment is already running', job: existing },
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
      kind: 'plan-adjust',
      lang: body.lang,
      provider: resolved.provider,
      model: resolved.modelId,
      planId: plan.id,
    });

    const today = todayKey();
    const range =
      plan.startDate && plan.startDate <= today
        ? resolveRange({
            from: plan.startDate,
            to: plan.endDate && plan.endDate < today ? plan.endDate : today,
            days: null,
          })
        : resolveRange({ days: RESULTS_DAYS });
    const facts = await adjustmentFacts(client, personId, plan, range);

    return aiSseResponse({
      resolved,
      jobId: job.id,
      run: (abortSignal) =>
        streamText({
          model: resolved.model,
          system: taskSystemPrompt(
            'plan_adjustment',
            body.lang,
            facts,
            body.instructions,
          ),
          messages: [{ role: 'user', content: USER_MESSAGE }],
          output: Output.object({ schema: proposalSchema }),
          temperature:
            AI_TASK_CONFIG.plan_adjustment.temperature[body.provider],
          maxRetries: 0,
          abortSignal,
        }),
      onComplete: async (text) => {
        let json: unknown;
        try {
          json = JSON.parse(text);
        } catch {
          throw new Error('The model did not return valid JSON; try again.');
        }
        const output = proposalSchema.safeParse(json);
        if (!output.success) {
          throw new Error(
            'The model answer did not match the proposal schema; try again.',
          );
        }
        const result = await resolveProposal(
          client,
          plan,
          output.data,
          c.get('userId'),
        );

        const proposal = await saveProposal(client, personId, plan, {
          provider: resolved.provider,
          model: resolved.modelId,
          lang: body.lang.slice(0, 5),
          instructions: body.instructions ?? '',
          ...result,
        });
        await finishJob(client, personId, job.id, {
          status: 'done',
          planId: plan.id,
          proposalId: String(proposal.id),
        });

        return { proposal };
      },
      onSettled: async ({ error }) => {
        const current = await getJob(client, personId, job.id);
        if (current && current.status === 'running') {
          await finishJob(client, personId, job.id, {
            status: error ? 'error' : 'done',
            error: error ? errorMessage(error) : null,
            planId: plan.id,
          });
        }
      },
    });
  });

  const decide = async (c: Context, accept: boolean) => {
    const raw = accept
      ? ((await c.req.json().catch(() => ({}))) as { indexes?: unknown })
      : {};
    const indexes = Array.isArray(raw.indexes)
      ? raw.indexes.filter((i): i is number => Number.isInteger(i))
      : undefined;
    const result = await decideProposal(
      client,
      c.get('personId') as string,
      Number(c.req.param('id')),
      { accept, indexes },
    );

    return result.ok
      ? c.json({ proposal: result.proposal, plan: result.plan })
      : c.json({ error: result.error }, result.status);
  };

  person.post('/proposals/:id/accept', (c) => decide(c, true));
  person.post('/proposals/:id/reject', (c) => decide(c, false));
};
