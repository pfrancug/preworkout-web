/** SQL for training plans (plan -> days -> exercises with targets). */
import type {
  IPlanDay,
  ITrainingPlan,
  ITrainingPlanInput,
  ITrainingPlanSummary,
} from '../../shared/training.ts';
import type { DB } from './util.ts';

import { randomUUID } from 'node:crypto';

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

export const listPlans = (db: DB, personId: string): ITrainingPlanSummary[] =>
  (
    db
      .prepare(
        `SELECT p.*, (SELECT COUNT(*) FROM plan_days d WHERE d.plan_id = p.id) AS day_count
         FROM training_plans p WHERE p.person_id = ?
         ORDER BY p.is_active DESC, p.updated_at DESC`,
      )
      .all(personId) as (PlanRow & { day_count: number })[]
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

export const getPlan = (
  db: DB,
  personId: string,
  planId: string,
): ITrainingPlan | null => {
  const plan = db
    .prepare('SELECT * FROM training_plans WHERE id = ? AND person_id = ?')
    .get(planId, personId) as PlanRow | undefined;
  if (!plan) {
    return null;
  }
  const days = db
    .prepare(
      'SELECT id, week, name, notes FROM plan_days WHERE plan_id = ? ORDER BY sort_index',
    )
    .all(planId) as PlanDayRow[];
  const exercises = db
    .prepare(
      `SELECT e.* FROM plan_exercises e JOIN plan_days d ON d.id = e.day_id
       WHERE d.plan_id = ? ORDER BY e.sort_index`,
    )
    .all(planId) as PlanExerciseRow[];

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
export const foreignPlanItemIds = (
  db: DB,
  planId: string | null,
  input: ITrainingPlanInput,
): string[] => {
  const dayStmt = db.prepare('SELECT plan_id FROM plan_days WHERE id = ?');
  const exStmt = db.prepare(
    `SELECT d.plan_id FROM plan_exercises e JOIN plan_days d ON d.id = e.day_id
     WHERE e.id = ?`,
  );
  const foreign: string[] = [];
  for (const day of input.days) {
    const row = dayStmt.get(day.id) as { plan_id: string } | undefined;
    if (row && row.plan_id !== planId) {
      foreign.push(day.id);
    }
    for (const ex of day.exercises) {
      const exRow = exStmt.get(ex.id) as { plan_id: string } | undefined;
      if (exRow && exRow.plan_id !== planId) {
        foreign.push(ex.id);
      }
    }
  }

  return foreign;
};

/** Upsert days / exercises by id (sessions keep their plan references). */
const writePlanItems = (db: DB, planId: string, input: ITrainingPlanInput) => {
  const dayIds = input.days.map((d) => d.id);
  const exerciseIds = input.days.flatMap((d) => d.exercises.map((e) => e.id));

  const existingDays = (
    db.prepare('SELECT id FROM plan_days WHERE plan_id = ?').all(planId) as {
      id: string;
    }[]
  ).map((r) => r.id);
  const deleteDay = db.prepare('DELETE FROM plan_days WHERE id = ?');
  existingDays
    .filter((id) => !dayIds.includes(id))
    .forEach((id) => deleteDay.run(id));

  const existingExercises = (
    db
      .prepare(
        `SELECT e.id FROM plan_exercises e JOIN plan_days d ON d.id = e.day_id
         WHERE d.plan_id = ?`,
      )
      .all(planId) as { id: string }[]
  ).map((r) => r.id);
  const deleteExerciseStmt = db.prepare(
    'DELETE FROM plan_exercises WHERE id = ?',
  );
  existingExercises
    .filter((id) => !exerciseIds.includes(id))
    .forEach((id) => deleteExerciseStmt.run(id));

  const upsertDay = db.prepare(
    `INSERT INTO plan_days (id, plan_id, week, sort_index, name, notes)
     VALUES (@id, @planId, @week, @sortIndex, @name, @notes)
     ON CONFLICT (id) DO UPDATE SET week = excluded.week, sort_index = excluded.sort_index,
       name = excluded.name, notes = excluded.notes`,
  );
  const upsertExercise = db.prepare(
    `INSERT INTO plan_exercises (id, day_id, exercise_id, sort_index, variant, target_sets,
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
       notes = excluded.notes`,
  );

  input.days.forEach((day, dayIndex) => {
    upsertDay.run({
      id: day.id,
      planId,
      week: day.week,
      sortIndex: dayIndex,
      name: day.name,
      notes: day.notes,
    });
    day.exercises.forEach((ex, exIndex) => {
      upsertExercise.run({ ...ex, dayId: day.id, sortIndex: exIndex });
    });
  });
};

const deactivateOtherPlans = (db: DB, personId: string, planId: string) => {
  db.prepare(
    'UPDATE training_plans SET is_active = 0 WHERE person_id = ? AND id != ? AND is_active = 1',
  ).run(personId, planId);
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

export const createPlan = (
  db: DB,
  personId: string,
  input: ITrainingPlanInput,
): ITrainingPlan => {
  const id = input.id?.trim() || randomUUID();
  const existing = getPlan(db, personId, id);
  if (existing) {
    return existing;
  }
  db.transaction(() => {
    if (input.isActive) {
      deactivateOtherPlans(db, personId, id);
    }
    db.prepare(
      `INSERT INTO training_plans (id, person_id, name, goal, notes, start_date, end_date,
         weeks, is_active)
       VALUES (@id, @personId, @name, @goal, @notes, @startDate, @endDate, @weeks, @isActive)`,
    ).run({ id, personId, ...planParams(input) });
    writePlanItems(db, id, input);
  })();

  return getPlan(db, personId, id) as ITrainingPlan;
};

export const updatePlan = (
  db: DB,
  personId: string,
  planId: string,
  input: ITrainingPlanInput,
): ITrainingPlan | null => {
  const exists = db
    .prepare('SELECT 1 FROM training_plans WHERE id = ? AND person_id = ?')
    .get(planId, personId);
  if (!exists) {
    return null;
  }
  db.transaction(() => {
    if (input.isActive) {
      deactivateOtherPlans(db, personId, planId);
    }
    db.prepare(
      `UPDATE training_plans SET name = @name, goal = @goal, notes = @notes,
         start_date = @startDate, end_date = @endDate, weeks = @weeks,
         is_active = @isActive, updated_at = @now
       WHERE id = @id`,
    ).run({ id: planId, now: now(), ...planParams(input) });
    writePlanItems(db, planId, input);
  })();

  return getPlan(db, personId, planId);
};

export const setPlanActive = (
  db: DB,
  personId: string,
  planId: string,
  active: boolean,
): boolean =>
  db.transaction(() => {
    if (active) {
      deactivateOtherPlans(db, personId, planId);
    }

    return (
      db
        .prepare(
          'UPDATE training_plans SET is_active = ?, updated_at = ? WHERE id = ? AND person_id = ?',
        )
        .run(bool(active), now(), planId, personId).changes > 0
    );
  })();

export const deletePlan = (db: DB, personId: string, planId: string): boolean =>
  db
    .prepare('DELETE FROM training_plans WHERE id = ? AND person_id = ?')
    .run(planId, personId).changes > 0;

/** True when the plan day belongs to one of the person's plans. */
export const planDayBelongsTo = (
  db: DB,
  personId: string,
  dayId: string,
): boolean =>
  !!db
    .prepare(
      `SELECT 1 FROM plan_days d JOIN training_plans p ON p.id = d.plan_id
       WHERE d.id = ? AND p.person_id = ?`,
    )
    .get(dayId, personId);
