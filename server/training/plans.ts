/** SQL for training plans (plan -> days -> exercises with targets). */
import type {
  IPlanDay,
  ITrainingPlan,
  ITrainingPlanInput,
  ITrainingPlanSummary,
} from '../../shared/training.ts';
import type { Executor } from '../sql.ts';
import type { Client } from '@libsql/client';

import { randomUUID } from 'node:crypto';

import { queryAll, queryOne, runSql, withWriteTx } from '../sql.ts';
import { bool, now } from './util.ts';

// Training plans

interface PlanRow {
  id: string;
  name: string;
  goal: string;
  notes: string;
  start_date: string | null;
  end_date: string | null;
  weeks: number | null;
  is_active: number;
  created_at: string;
  updated_at: string;
}

interface PlanDayRow {
  id: string;
  week: number | null;
  name: string;
  notes: string;
}

interface PlanExerciseRow {
  id: string;
  day_id: string;
  exercise_id: string;
  variant: string | null;
  target_sets: number | null;
  target_reps_min: number | null;
  target_reps_max: number | null;
  target_hold_min: number | null;
  target_hold_max: number | null;
  target_weight_kg: number | null;
  target_rpe: number | null;
  rest_seconds: number | null;
  progression_target: string;
  notes: string;
}

export const listPlans = async (
  client: Executor,
  personId: string,
): Promise<ITrainingPlanSummary[]> =>
  (
    await queryAll<PlanRow & { day_count: number }>(
      client,
      `SELECT p.*, (SELECT COUNT(*) FROM plan_days d WHERE d.plan_id = p.id) AS day_count
         FROM training_plans p WHERE p.person_id = ?
         ORDER BY p.is_active DESC, p.updated_at DESC`,
      [personId],
    )
  ).map((r) => ({
    id: r.id,
    name: r.name,
    goal: r.goal,
    startDate: r.start_date,
    endDate: r.end_date,
    weeks: r.weeks,
    isActive: r.is_active === 1,
    dayCount: r.day_count,
    updatedAt: r.updated_at,
  }));

export const getPlan = async (
  client: Executor,
  personId: string,
  planId: string,
): Promise<ITrainingPlan | null> => {
  const plan = await queryOne<PlanRow>(
    client,
    'SELECT * FROM training_plans WHERE id = ? AND person_id = ?',
    [planId, personId],
  );
  if (!plan) {
    return null;
  }
  const days = await queryAll<PlanDayRow>(
    client,
    'SELECT id, week, name, notes FROM plan_days WHERE plan_id = ? ORDER BY sort_index',
    [planId],
  );
  const exercises = await queryAll<PlanExerciseRow>(
    client,
    `SELECT e.* FROM plan_exercises e JOIN plan_days d ON d.id = e.day_id
       WHERE d.plan_id = ? ORDER BY e.sort_index`,
    [planId],
  );

  return {
    id: plan.id,
    name: plan.name,
    goal: plan.goal,
    notes: plan.notes,
    startDate: plan.start_date,
    endDate: plan.end_date,
    weeks: plan.weeks,
    isActive: plan.is_active === 1,
    createdAt: plan.created_at,
    updatedAt: plan.updated_at,
    days: days.map(
      (d): IPlanDay => ({
        id: d.id,
        week: d.week,
        name: d.name,
        notes: d.notes,
        exercises: exercises
          .filter((e) => e.day_id === d.id)
          .map((e) => ({
            id: e.id,
            exerciseId: e.exercise_id,
            variant: e.variant,
            targetSets: e.target_sets,
            targetRepsMin: e.target_reps_min,
            targetRepsMax: e.target_reps_max,
            targetHoldMin: e.target_hold_min,
            targetHoldMax: e.target_hold_max,
            targetWeightKg: e.target_weight_kg,
            targetRpe: e.target_rpe,
            restSeconds: e.rest_seconds,
            progressionTarget: e.progression_target,
            notes: e.notes,
          })),
      }),
    ),
  };
};

/** Day / plan-exercise ids from the input that already belong to another plan. */
export const foreignPlanItemIds = async (
  client: Executor,
  planId: string | null,
  input: ITrainingPlanInput,
): Promise<string[]> => {
  const foreign: string[] = [];
  for (const day of input.days) {
    const row = await queryOne<{ plan_id: string }>(
      client,
      'SELECT plan_id FROM plan_days WHERE id = ?',
      [day.id],
    );
    if (row && row.plan_id !== planId) {
      foreign.push(day.id);
    }
    for (const ex of day.exercises) {
      const exRow = await queryOne<{ plan_id: string }>(
        client,
        `SELECT d.plan_id FROM plan_exercises e JOIN plan_days d ON d.id = e.day_id
     WHERE e.id = ?`,
        [ex.id],
      );
      if (exRow && exRow.plan_id !== planId) {
        foreign.push(ex.id);
      }
    }
  }

  return foreign;
};

/** Upsert days / exercises by id (sessions keep their plan references). */
const writePlanItems = async (
  exec: Executor,
  planId: string,
  input: ITrainingPlanInput,
): Promise<void> => {
  const dayIds = input.days.map((d) => d.id);
  const exerciseIds = input.days.flatMap((d) => d.exercises.map((e) => e.id));

  const existingDays = (
    await queryAll<{ id: string }>(
      exec,
      'SELECT id FROM plan_days WHERE plan_id = ?',
      [planId],
    )
  ).map((r) => r.id);
  for (const id of existingDays.filter((id) => !dayIds.includes(id))) {
    await runSql(exec, 'DELETE FROM plan_days WHERE id = ?', [id]);
  }

  const existingExercises = (
    await queryAll<{ id: string }>(
      exec,
      `SELECT e.id FROM plan_exercises e JOIN plan_days d ON d.id = e.day_id
         WHERE d.plan_id = ?`,
      [planId],
    )
  ).map((r) => r.id);
  for (const id of existingExercises.filter(
    (id) => !exerciseIds.includes(id),
  )) {
    await runSql(exec, 'DELETE FROM plan_exercises WHERE id = ?', [id]);
  }

  const upsertDaySql = `INSERT INTO plan_days (id, plan_id, week, sort_index, name, notes)
     VALUES (@id, @planId, @week, @sortIndex, @name, @notes)
     ON CONFLICT (id) DO UPDATE SET week = excluded.week, sort_index = excluded.sort_index,
       name = excluded.name, notes = excluded.notes`;
  const upsertExerciseSql = `INSERT INTO plan_exercises (id, day_id, exercise_id, sort_index, variant, target_sets,
       target_reps_min, target_reps_max, target_hold_min, target_hold_max, target_weight_kg,
       target_rpe, rest_seconds, progression_target, notes)
     VALUES (@id, @dayId, @exerciseId, @sortIndex, @variant, @targetSets, @targetRepsMin,
       @targetRepsMax, @targetHoldMin, @targetHoldMax, @targetWeightKg, @targetRpe,
       @restSeconds, @progressionTarget, @notes)
     ON CONFLICT (id) DO UPDATE SET day_id = excluded.day_id,
       exercise_id = excluded.exercise_id, sort_index = excluded.sort_index,
       variant = excluded.variant, target_sets = excluded.target_sets,
       target_reps_min = excluded.target_reps_min, target_reps_max = excluded.target_reps_max,
       target_hold_min = excluded.target_hold_min, target_hold_max = excluded.target_hold_max,
       target_weight_kg = excluded.target_weight_kg, target_rpe = excluded.target_rpe,
       rest_seconds = excluded.rest_seconds, progression_target = excluded.progression_target,
       notes = excluded.notes`;

  for (const [dayIndex, day] of input.days.entries()) {
    await runSql(exec, upsertDaySql, {
      id: day.id,
      planId,
      week: day.week,
      sortIndex: dayIndex,
      name: day.name,
      notes: day.notes,
    });
    for (const [exIndex, ex] of day.exercises.entries()) {
      await runSql(exec, upsertExerciseSql, {
        ...ex,
        dayId: day.id,
        sortIndex: exIndex,
      });
    }
  }
};

const deactivateOtherPlans = async (
  exec: Executor,
  personId: string,
  planId: string,
): Promise<void> => {
  await runSql(
    exec,
    'UPDATE training_plans SET is_active = 0 WHERE person_id = ? AND id != ? AND is_active = 1',
    [personId, planId],
  );
};

const planParams = (input: ITrainingPlanInput) => ({
  name: input.name,
  goal: input.goal,
  notes: input.notes,
  startDate: input.startDate,
  endDate: input.endDate,
  weeks: input.weeks,
  isActive: bool(input.isActive),
});

export const createPlan = async (
  client: Client,
  personId: string,
  input: ITrainingPlanInput,
): Promise<ITrainingPlan> => {
  const id = input.id?.trim() || randomUUID();
  const existing = await getPlan(client, personId, id);
  if (existing) {
    return existing;
  }
  await withWriteTx(client, async (tx) => {
    if (input.isActive) {
      await deactivateOtherPlans(tx, personId, id);
    }
    await runSql(
      tx,
      `INSERT INTO training_plans (id, person_id, name, goal, notes, start_date, end_date,
         weeks, is_active)
       VALUES (@id, @personId, @name, @goal, @notes, @startDate, @endDate, @weeks, @isActive)`,
      { id, personId, ...planParams(input) },
    );
    await writePlanItems(tx, id, input);
  });

  return (await getPlan(client, personId, id)) as ITrainingPlan;
};

export const updatePlanTx = async (
  exec: Executor,
  personId: string,
  planId: string,
  input: ITrainingPlanInput,
): Promise<ITrainingPlan | null> => {
  const exists = await queryOne(
    exec,
    'SELECT 1 FROM training_plans WHERE id = ? AND person_id = ?',
    [planId, personId],
  );
  if (!exists) {
    return null;
  }
  if (input.isActive) {
    await deactivateOtherPlans(exec, personId, planId);
  }
  await runSql(
    exec,
    `UPDATE training_plans SET name = @name, goal = @goal, notes = @notes,
         start_date = @startDate, end_date = @endDate, weeks = @weeks,
         is_active = @isActive, updated_at = @now
       WHERE id = @id`,
    { id: planId, now: now(), ...planParams(input) },
  );
  await writePlanItems(exec, planId, input);

  return await getPlan(exec, personId, planId);
};

export const updatePlan = async (
  client: Client,
  personId: string,
  planId: string,
  input: ITrainingPlanInput,
): Promise<ITrainingPlan | null> =>
  withWriteTx(client, (tx) => updatePlanTx(tx, personId, planId, input));

export const setPlanActive = async (
  client: Client,
  personId: string,
  planId: string,
  active: boolean,
): Promise<boolean> =>
  withWriteTx(client, async (tx) => {
    if (active) {
      await deactivateOtherPlans(tx, personId, planId);
    }
    const result = await runSql(
      tx,
      'UPDATE training_plans SET is_active = ?, updated_at = ? WHERE id = ? AND person_id = ?',
      [bool(active), now(), planId, personId],
    );

    return result.changes > 0;
  });

export const deletePlan = async (
  client: Executor,
  personId: string,
  planId: string,
): Promise<boolean> =>
  (
    await runSql(
      client,
      'DELETE FROM training_plans WHERE id = ? AND person_id = ?',
      [planId, personId],
    )
  ).changes > 0;

/** True when the plan day belongs to one of the person's plans. */
export const planDayBelongsTo = async (
  client: Executor,
  personId: string,
  dayId: string,
): Promise<boolean> =>
  !!(await queryOne(
    client,
    `SELECT 1 FROM plan_days d JOIN training_plans p ON p.id = d.plan_id
       WHERE d.id = ? AND p.person_id = ?`,
    [dayId, personId],
  ));
