/**
 * Read-only AI tools, bound on the server to the person from the URL — the
 * model never passes a person id, so it cannot read another person's data.
 */
import type { Executor } from '../sql.ts';
import type { Client } from '@libsql/client';

import { tool } from 'ai';
import { z } from 'zod';

import { nutritionSummary, weightTrend } from '../analytics/body.ts';
import { getGoal } from '../analytics/goals.ts';
import {
  cycleReport,
  exerciseProgress,
  latestWeight,
  resolveRange,
  todayKey,
} from '../analytics/index.ts';
import { trainingSummary } from '../analytics/training.ts';
import { getSettings } from '../repository.ts';
import { queryAll } from '../sql.ts';
import { personUserId } from '../users.ts';
import { calculateCaloriesTool } from './calorieTool.ts';
import { COACH_TOPICS, coachNote } from './coach.ts';
import { searchExercises } from './knowledge.ts';
import {
  proposePlanInputSchema,
  type ProposePlanSink,
  resolveProposedPlan,
} from './proposePlan.ts';
import { workoutLog } from './workoutText.ts';

const rangeInput = z.object({
  from: z.string().optional().describe('Start date YYYY-MM-DD'),
  to: z.string().optional().describe('End date YYYY-MM-DD (default today)'),
  days: z
    .number()
    .optional()
    .describe('Length in days when "from" is not given (default 28)'),
});

const NOTE_LIMIT = 300;

export const getNotes = async (
  client: Executor,
  personId: string,
  range: { from: string; to: string },
  limit = 30,
) => {
  const notes = await queryAll<{
    date: string;
    note: string;
    activity: string | null;
  }>(
    client,
    `SELECT date, note, NULL AS activity FROM calendar_notes
       WHERE person_id = ? AND date BETWEEN ? AND ? AND note != ''
         AND deleted_at IS NULL
       UNION ALL
       SELECT e.date, e.note, COALESCE(c.name, e.name) AS activity
       FROM calendar_entries e
       LEFT JOIN activity_categories c ON c.person_id = e.person_id AND c.id = e.activity_id
       WHERE e.person_id = ? AND e.date BETWEEN ? AND ? AND COALESCE(e.note, '') != ''
         AND e.deleted_at IS NULL
       ORDER BY date DESC LIMIT ?`,
    [personId, range.from, range.to, personId, range.from, range.to, limit],
  );

  return notes.map((n) => ({
    ...n,
    note:
      n.note.length > NOTE_LIMIT ? `${n.note.slice(0, NOTE_LIMIT)}...` : n.note,
  }));
};

export const getProfile = async (client: Client, personId: string) => {
  const settings = await getSettings(client, personId);
  const today = todayKey();

  return {
    today,
    name: settings?.name || null,
    age: Number(settings?.age) || null,
    heightCm: Number(settings?.height) || null,
    sex: settings?.sex || null,
    latestWeight: await latestWeight(client, personId, today),
    nutritionGoal: await getGoal(client, personId),
  };
};

export const createPersonTools = (
  client: Client,
  personId: string,
  sink?: ProposePlanSink,
) => {
  return {
    get_profile: tool({
      description:
        'Profile of the person: age, height, sex, latest weight, saved daily kcal/macro goal, today.',
      inputSchema: z.object({}),
      execute: async () => getProfile(client, personId),
    }),
    get_weight_trend: tool({
      description:
        'Weight trend for a date range: 7-day averages, kg/week slope, change, min/max.',
      inputSchema: rangeInput,
      execute: async (input) => {
        const range = resolveRange(input);

        return { range, ...(await weightTrend(client, personId, range)) };
      },
    }),
    get_nutrition_summary: tool({
      description:
        'Average kcal and macros on logged days, protein g/kg, logging adherence and % of days within ±10% of the saved goal for a date range.',
      inputSchema: rangeInput,
      execute: async (input) => {
        const range = resolveRange(input);

        return {
          range,
          ...(await nutritionSummary(client, personId, range)),
        };
      },
    }),
    get_training_summary: tool({
      description:
        'Calendar activities by category, logged workouts, training days and gaps for a date range.',
      inputSchema: rangeInput,
      execute: async (input) => {
        const range = resolveRange(input);

        return { range, ...(await trainingSummary(client, personId, range)) };
      },
    }),
    get_exercise_progress: tool({
      description:
        'Per-exercise progress from the workout log (max reps, max hold seconds, max added kg, volume) vs the previous period.',
      inputSchema: rangeInput.extend({
        exercise: z
          .string()
          .optional()
          .describe('Filter by exercise name (substring)'),
      }),
      execute: async ({ exercise, ...input }) => {
        const range = resolveRange(input);
        const all = await exerciseProgress(client, personId, range);
        const q = exercise?.trim().toLowerCase();

        return {
          range,
          exercises: q
            ? all.filter((e) => e.name.toLowerCase().includes(q))
            : all,
        };
      },
    }),
    get_workout_log: tool({
      description:
        'Logged workouts in a date range with every set (reps / hold / time, added kg, assistance, RPE, per-set notes) and exercise notes, newest first. Optional exercise name filter (substring).',
      inputSchema: rangeInput.extend({
        exercise: z
          .string()
          .optional()
          .describe('Filter by exercise name (substring)'),
      }),
      execute: async ({ exercise, ...input }) => {
        const range = resolveRange(input);

        return {
          range,
          workouts: await workoutLog(
            client,
            personId,
            range.from,
            range.to,
            exercise,
            10,
          ),
        };
      },
    }),
    get_notes: tool({
      description:
        'Calendar notes and activity notes (newest first, shortened) for a date range.',
      inputSchema: rangeInput,
      execute: async (input) => {
        const range = resolveRange(input);

        return { range, notes: await getNotes(client, personId, range) };
      },
    }),
    get_cycle_report: tool({
      description:
        'Full report for a training cycle (weight, nutrition, training, exercise progress) plus the same-length previous period.',
      inputSchema: rangeInput,
      execute: async (input) =>
        await cycleReport(client, personId, resolveRange(input)),
    }),
    get_coach_notes: tool({
      description:
        "The coach's method notes: 'progressions' (variant choice, when to progress or step back), 'periodization' (cycles, deload, weekly volume, frequency), 'nutrition' (protein, rate of weight change, kcal adjustments).",
      inputSchema: z.object({ topic: z.enum(COACH_TOPICS) }),
      execute: async ({ topic }) => ({ topic, notes: coachNote(topic) }),
    }),
    search_exercises: tool({
      description:
        'Full-text search (ranked) in the exercise library (calisthenics + gym): name, aliases (e.g. "Australian Pull-Up" finds Inverted Row), family, muscles, equipment, description. Returns the canonical library `name` (always use it, never the alias), aliases, progressions (easier / harder), difficulty, muscles.',
      inputSchema: z.object({
        query: z
          .string()
          .describe('Exercise name, muscle or skill, in English'),
        difficulty: z
          .enum(['beginner', 'intermediate', 'advanced', 'elite'])
          .optional(),
      }),
      execute: async ({ query, difficulty }) =>
        await searchExercises(
          client,
          query,
          difficulty,
          undefined,
          await personUserId(client, personId),
        ),
    }),
    calculate_daily_calories: calculateCaloriesTool,
    propose_training_plan: tool({
      description:
        'Propose a new training plan for this person. Call after reading recent workouts (get_workout_log), the profile, and coach notes (periodization and progressions). Infer days/week, cycle length and targets from history unless the user already specified them in the message — do not ask clarifying questions. Use only library exercise names returned by search_exercises. This does not save the plan; the user confirms in the UI.',
      inputSchema: proposePlanInputSchema,
      execute: async (input) => {
        const result = await resolveProposedPlan(
          client,
          input,
          await personUserId(client, personId),
        );
        if (result.ok) {
          if (sink) {
            sink.proposedPlan = result.proposal;
          }

          return {
            ok: true,
            name: result.proposal.name,
            weeks: result.proposal.weeks,
            days: result.proposal.days.map((d) => ({
              name: d.name,
              week: d.week,
              exercises: d.exercises.map((e) => ({
                name: e.exerciseName,
                targetSets: e.targetSets,
                targetRepsMin: e.targetRepsMin,
                targetRepsMax: e.targetRepsMax,
              })),
            })),
            message:
              'The plan is proposed in the UI. Tell the user briefly why it fits; they can save it with one tap. Do not claim it is already saved.',
          };
        }

        return result;
      },
    }),
  };
};
