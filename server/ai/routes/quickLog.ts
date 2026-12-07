/**
 * AI quick log (model parses, code validates):
 *   POST /api/people/:personId/ai/quick-log   SSE, ends with {quickLog}
 * Step 1: the model calls search_exercises for every name in the notes.
 * Step 2: same conversation, JSON (structured output) — validated, names
 * mapped to library ids. Only the immutable source record (pasted notes +
 * parse, `workout_sources`) is saved; the client puts the result into the
 * new-workout draft for review. No model = clear error, no fallback.
 *
 * Reprocess (`workoutId` instead of `text`): parses the stored note of that
 * workout's source record again. The source record stays as it is (no new
 * record either); the client reviews the result and overwrites the workout
 * with PUT …/workouts/:id.
 */
import type { IQuickLogResult } from '../../../shared/quickLog.ts';
import type { Client } from '@libsql/client';
import type { ModelMessage } from 'ai';
import type { Hono } from 'hono';

import { Output, stepCountIs, streamText } from 'ai';
import { z } from 'zod';

import { AI_PROVIDERS } from '../../../shared/ai.ts';
import { todayKey } from '../../analytics/index.ts';
import {
  createWorkoutSource,
  getSourceOfWorkout,
} from '../../training/sources.ts';
import { AiUnavailableError, resolveModel } from '../provider.ts';
import {
  buildQuickLog,
  QUICK_LOG_SEARCH_MESSAGE,
  quickLogJsonMessage,
  quickLogSchema,
  quickLogSystemPrompt,
  quickLogTools,
} from '../quickLog.ts';
import { aiSseResponse } from '../stream.ts';
import { AI_TASK_CONFIG } from '../tasks.ts';

type PersonApp = Hono<{ Variables: { personId: string } }>;

const requestSchema = z
  .object({
    provider: z.enum(AI_PROVIDERS),
    lang: z.string().max(10),
    text: z.string().trim().max(4000).optional(),
    /** Reprocess the stored note of this workout instead of `text` */
    workoutId: z.string().min(1).max(64).optional(),
  })
  .refine((b) => !!b.workoutId || !!b.text, { message: 'text required' });

interface Part {
  type: string;
  text?: string;
  error?: unknown;
}

export const registerQuickLogRoutes = (person: PersonApp, client: Client) => {
  person.post('/ai/quick-log', async (c) => {
    const parsed = requestSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success) {
      return c.json({ error: 'Invalid request body' }, 400);
    }
    const body = parsed.data;
    const reprocess = body.workoutId
      ? await getSourceOfWorkout(client, c.get('personId'), body.workoutId)
      : null;
    if (body.workoutId && !reprocess) {
      return c.json({ error: 'This workout has no quick-log note' }, 404);
    }
    const sourceText = reprocess ? reprocess.sourceText : (body.text ?? '');

    let resolved;
    try {
      resolved = await resolveModel(body.provider);
    } catch (error) {
      if (error instanceof AiUnavailableError) {
        return c.json({ error: error.message, code: error.code }, 503);
      }
      throw error;
    }
    const today = todayKey();
    const config = AI_TASK_CONFIG.quick_log;
    const system = quickLogSystemPrompt(body.lang, today);
    const notes: ModelMessage = {
      role: 'user',
      content: `Workout notes:\n"""\n${sourceText}\n"""\n\n${QUICK_LOG_SEARCH_MESSAGE}`,
    };

    return aiSseResponse({
      resolved,
      run: (abortSignal) => ({
        fullStream: (async function* (): AsyncGenerator<Part> {
          // Step 1: lookups (text of this step is not part of the JSON answer)
          const lookup = streamText({
            model: resolved.model,
            system,
            messages: [notes],
            tools: quickLogTools(client, c.get('userId')),
            stopWhen: stepCountIs(config.maxSteps[body.provider]),
            temperature: config.temperature[body.provider],
            maxRetries: 0,
            abortSignal,
          });
          for await (const part of lookup.fullStream) {
            if (part.type === 'error') {
              yield { type: 'error', error: part.error };

              return;
            }
            // keep the idle watchdog alive
            yield { type: part.type };
          }
          const history = (await lookup.response).messages;
          // Step 2: structured answer in the same conversation
          const answer = streamText({
            model: resolved.model,
            system,
            messages: [
              notes,
              ...history,
              { role: 'user', content: quickLogJsonMessage(body.lang) },
            ],
            output: Output.object({ schema: quickLogSchema }),
            temperature: config.temperature[body.provider],
            maxRetries: 0,
            abortSignal,
          });
          yield* answer.fullStream as AsyncIterable<Part>;
        })(),
      }),
      onComplete: async (text) => {
        let json: unknown;
        try {
          json = JSON.parse(text);
        } catch {
          throw new Error('The model did not return valid JSON; try again.');
        }
        const output = quickLogSchema.safeParse(json);
        if (!output.success) {
          throw new Error(
            'The model answer did not match the quick log schema; try again.',
          );
        }

        const built = await buildQuickLog(
          client,
          output.data,
          today,
          sourceText,
          c.get('userId'),
        );
        if (reprocess) {
          // The stored source stays unchanged; nothing new is recorded
          const quickLog: IQuickLogResult = {
            ...built,
            workout: { ...built.workout, sourceId: null },
            sourceId: reprocess.id,
          };

          return { quickLog };
        }
        // Immutable record, kept even if the workout is never saved
        const sourceId = await createWorkoutSource(client, c.get('personId'), {
          sourceText,
          aiOutput: {
            modelOutput: json,
            entries: built.entries.map((e) => ({
              ...e,
              matchedVia: e.match === 'search' ? 'guess' : e.match,
            })),
            workout: built.workout,
            warnings: built.warnings,
          },
          provider: resolved.provider,
          model: resolved.modelId,
        });
        const quickLog: IQuickLogResult = {
          ...built,
          workout: { ...built.workout, sourceId },
          sourceId,
        };

        return { quickLog };
      },
    });
  });
};
