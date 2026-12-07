/**
 * AI plan adjustment: facts with short refs (D1 / E1) for the model, the
 * output schema, and resolution of the model's answer to real plan ids.
 * Nothing is written here — the owner accepts or rejects (training/proposals.ts).
 */
import type { IDateRange } from '../../shared/analytics.ts';
import type {
  IPlanChange,
  IPlanFieldChange,
  ITrainingPlan,
  PlanTargetField,
} from '../../shared/training.ts';
import type { Executor } from '../sql.ts';

import { z } from 'zod';

import { PLAN_CHANGE_OPS } from '../../shared/training.ts';
import { queryAll } from '../sql.ts';
import { resolveExerciseName } from './knowledge.ts';
import { planAdherence, planTargetsVsResults } from './planFacts.ts';
import { getNotes } from './tools.ts';

const num = z.number().nullable();

/** What the model must return (JSON schema via structured outputs). */
export const proposalSchema = z.object({
  summary: z.string().describe('2-4 sentences: why these changes'),
  changes: z
    .array(
      z.object({
        op: z.enum(PLAN_CHANGE_OPS),
        dayRef: z.string().nullable().describe('D1, D2... (required for add)'),
        exerciseRef: z
          .string()
          .nullable()
          .describe('E1, E2... (update / remove / replace)'),
        exerciseName: z
          .string()
          .nullable()
          .describe('Library exercise name (add / replace)'),
        sets: num,
        repsMin: num,
        repsMax: num,
        holdMin: num.describe('seconds'),
        holdMax: num.describe('seconds'),
        weightKg: num.describe('added load'),
        rpe: num,
        restSeconds: num,
        progressionTarget: z.string().nullable(),
        reason: z.string(),
      }),
    )
    .max(20),
});
export type ProposalOutput = z.infer<typeof proposalSchema>;
type ModelChange = ProposalOutput['changes'][number];

const FIELD_MAP: [
  keyof ModelChange,
  PlanTargetField,
  'int' | 'num' | 'text',
][] = [
  ['sets', 'targetSets', 'int'],
  ['repsMin', 'targetRepsMin', 'int'],
  ['repsMax', 'targetRepsMax', 'int'],
  ['holdMin', 'targetHoldMin', 'num'],
  ['holdMax', 'targetHoldMax', 'num'],
  ['weightKg', 'targetWeightKg', 'num'],
  ['rpe', 'targetRpe', 'num'],
  ['restSeconds', 'restSeconds', 'int'],
  ['progressionTarget', 'progressionTarget', 'text'],
];

interface ExerciseInfo {
  id: string;
  name: string;
  measurement: string;
  easier: string | null;
  harder: string | null;
}

const exerciseInfo = async (
  client: Executor,
  ids: string[],
): Promise<Map<string, ExerciseInfo>> => {
  if (ids.length === 0) {
    return new Map();
  }
  const rows = await queryAll<ExerciseInfo>(
    client,
    `SELECT x.id, x.name, x.measurement, p.name AS easier, n.name AS harder
       FROM exercises x
       LEFT JOIN exercises p ON p.id = x.prev_exercise_id
       LEFT JOIN exercises n ON n.id = x.next_exercise_id
       WHERE x.id IN (${ids.map(() => '?').join(', ')})`,
    ids,
  );

  return new Map(rows.map((r) => [r.id, r]));
};

export interface PlanRefs {
  days: Map<string, ITrainingPlan['days'][number]>;
  exercises: Map<
    string,
    {
      day: ITrainingPlan['days'][number];
      ex: ITrainingPlan['days'][number]['exercises'][number];
    }
  >;
}

export const planRefs = (plan: ITrainingPlan): PlanRefs => {
  const refs: PlanRefs = { days: new Map(), exercises: new Map() };
  let n = 0;
  plan.days.forEach((day, i) => {
    refs.days.set(`D${i + 1}`, day);
    day.exercises.forEach((ex) => {
      n += 1;
      refs.exercises.set(`E${n}`, { day, ex });
    });
  });

  return refs;
};

/** Compact plan + results with refs; small enough for an 8k-context local model. */
export const adjustmentFacts = async (
  client: Executor,
  personId: string,
  plan: ITrainingPlan,
  range: IDateRange,
) => {
  const refs = planRefs(plan);
  const info = await exerciseInfo(client, [
    ...new Set([...refs.exercises.values()].map((r) => r.ex.exerciseId)),
  ]);
  const results = (
    await planTargetsVsResults(client, personId, plan, range)
  ).flatMap((d) => d.exercises);
  const exRefs = [...refs.exercises.keys()];

  return {
    range,
    plan: {
      name: plan.name,
      goal: plan.goal,
      weeks: plan.weeks,
      days: [...refs.days.entries()].map(([ref, day]) => ({
        ref,
        name: day.name,
        week: day.week,
        exercises: day.exercises.map((ex) => {
          const meta = info.get(ex.exerciseId);
          const exRef =
            exRefs.find((r) => refs.exercises.get(r)?.ex.id === ex.id) ?? '';

          return {
            ref: exRef,
            exercise: meta?.name ?? ex.exerciseId,
            measurement: meta?.measurement,
            easier: meta?.easier ?? null,
            harder: meta?.harder ?? null,
            variant: ex.variant,
            sets: ex.targetSets,
            repsMin: ex.targetRepsMin,
            repsMax: ex.targetRepsMax,
            holdMin: ex.targetHoldMin,
            holdMax: ex.targetHoldMax,
            weightKg: ex.targetWeightKg,
            rpe: ex.targetRpe,
            restSeconds: ex.restSeconds,
            progressionTarget: ex.progressionTarget || null,
          };
        }),
      })),
    },
    results: exRefs.map((ref, i) => ({
      ref,
      best: results[i]?.best ?? null,
      previousBest: results[i]?.previousBest ?? null,
    })),
    adherence: await planAdherence(client, personId, plan, range),
    notes: await getNotes(client, personId, range, 10),
    candidates: [
      ...new Set(
        [...info.values()].flatMap((e) =>
          [e.easier, e.harder].filter((v): v is string => !!v),
        ),
      ),
    ],
  };
};

/** Library exercise by name / alias (canonical name back), else the best full-text match. */
const findExercise = async (
  client: Executor,
  name: string,
  userId?: string,
): Promise<{ id: string; name: string } | null> => {
  const hit = await resolveExerciseName(client, name, 0, userId);

  return hit ? { id: hit.id, name: hit.name } : null;
};

const clean = (value: unknown, kind: 'int' | 'num' | 'text') => {
  if (value === null || value === undefined) {
    return undefined;
  }
  if (kind === 'text') {
    return String(value).slice(0, 500);
  }
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) {
    return undefined;
  }

  return kind === 'int' ? Math.round(n) : Math.round(n * 10) / 10;
};

type PlanExercise = ITrainingPlan['days'][number]['exercises'][number];

const fieldChanges = (
  change: ModelChange,
  before: PlanExercise | null,
): IPlanFieldChange[] =>
  FIELD_MAP.flatMap(([from, field, kind]) => {
    const after = clean(change[from], kind);
    const old = before ? before[field] : null;
    if (after === undefined || after === old) {
      return [];
    }
    if (field === 'targetRpe' && typeof after === 'number' && after > 10) {
      return [];
    }

    return [{ field, before: old ?? null, after }];
  });

/** Model answer -> changes with real ids; everything that does not fit goes to `dropped`. */
export const resolveProposal = async (
  client: Executor,
  plan: ITrainingPlan,
  output: ProposalOutput,
  userId?: string,
) => {
  const refs = planRefs(plan);
  const names = await exerciseInfo(client, [
    ...new Set([...refs.exercises.values()].map((r) => r.ex.exerciseId)),
  ]);
  const changes: IPlanChange[] = [];
  const dropped: { suggestion: string; reason: string }[] = [];
  const drop = (c: ModelChange, reason: string) =>
    dropped.push({
      suggestion:
        `${c.op} ${c.exerciseRef ?? c.dayRef ?? ''} ${c.exerciseName ?? ''}`.trim(),
      reason,
    });

  /** One change per plan exercise: later ones would conflict with the first. */
  const touched = new Set<string>();

  for (const c of output.changes) {
    const target = c.exerciseRef
      ? refs.exercises.get(c.exerciseRef.trim().toUpperCase())
      : undefined;
    const day =
      c.op === 'add'
        ? refs.days.get((c.dayRef ?? '').trim().toUpperCase())
        : target?.day;
    if (!day || (c.op !== 'add' && !target)) {
      drop(c, 'unknown day / exercise ref');
      continue;
    }
    const current = target?.ex ?? null;
    if (current && touched.has(current.id)) {
      drop(c, 'more than one change for the same exercise');
      continue;
    }
    const currentName = current
      ? (names.get(current.exerciseId)?.name ?? current.exerciseId)
      : '';
    let newExercise: { id: string; name: string } | null = null;
    if (c.op === 'add' || c.op === 'replace') {
      newExercise = c.exerciseName
        ? await findExercise(client, c.exerciseName, userId)
        : null;
      if (!newExercise) {
        drop(c, 'exercise not found in the library');
        continue;
      }
    }
    const fields =
      c.op === 'remove' ? [] : fieldChanges(c, c.op === 'add' ? null : current);
    // "replace X with X" is an update of the targets
    const op =
      c.op === 'replace' && newExercise?.id === current?.exerciseId
        ? 'update'
        : c.op;
    if (op === 'update' && fields.length === 0) {
      drop(c, 'no actual change');
      continue;
    }
    if (current) {
      touched.add(current.id);
    }
    changes.push({
      op,
      dayId: day.id,
      dayName: day.name,
      planExerciseId: current?.id ?? null,
      exerciseName: currentName,
      newExerciseId: op === 'update' ? null : (newExercise?.id ?? null),
      newExerciseName: op === 'update' ? null : (newExercise?.name ?? null),
      fields,
      reason: c.reason.slice(0, 500),
    });
  }

  return { summary: output.summary.slice(0, 2000), changes, dropped };
};
