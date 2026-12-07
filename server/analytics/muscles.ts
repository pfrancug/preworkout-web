/** Weighted muscle-group volume from the workout log. */
import type {
  IDateRange,
  IMuscleBalance,
  IMuscleExerciseStat,
  IMuscleGroupStat,
  MuscleMetric,
} from '../../shared/analytics.ts';
import type { ExerciseModality } from '../../shared/training.ts';
import type { Executor } from '../sql.ts';

import {
  groupsForExercise,
  MUSCLE_GROUP_IDS,
  type MuscleGroupId,
  unmappedLabels,
} from '../../shared/muscleGroups.ts';
import { parseStoredSteps, stepHasValue } from '../../shared/workoutSets.ts';
import { queryAll } from '../sql.ts';
import { parseList } from '../training/util.ts';
import { round } from './dates.ts';

const MAX_DURATION_SETS = 6;
const MINUTES_PER_SET = 5;

interface ExerciseInfo {
  name: string;
  muscles: string[];
  musclesPrimary: string[];
  modality: ExerciseModality;
}

interface SetRow {
  date: string;
  workout_id: string;
  exercise_id: string;
  sequence: string;
  name: string;
  muscles: string;
  muscles_primary: string;
  modality: ExerciseModality;
  reps: number | null;
  hold_seconds: number | null;
  weight_kg: number | null;
  duration_seconds: number | null;
  steps: string;
}

const setEquivalent = (row: SetRow): number => {
  if (row.duration_seconds && row.duration_seconds > 0) {
    const minutes = row.duration_seconds / 60;

    return Math.min(
      MAX_DURATION_SETS,
      Math.max(1, Math.ceil(minutes / MINUTES_PER_SET)),
    );
  }

  return 1;
};

const parseSequence = (raw: string, fallbackId: string): string[] => {
  const ids = parseList(raw).filter(Boolean);

  return ids.length > 0 ? ids : [fallbackId];
};

export const muscleBalance = async (
  client: Executor,
  personId: string,
  range: IDateRange,
  metric: MuscleMetric = 'sets',
  modalities: ExerciseModality[] = ['calisthenics', 'gym'],
): Promise<IMuscleBalance> => {
  const allowed = new Set(modalities);
  const libraryRows = await queryAll<{
    id: string;
    name: string;
    muscles: string;
    muscles_primary: string;
    modality: ExerciseModality;
  }>(
    client,
    `SELECT id, name, muscles, muscles_primary, modality FROM exercises`,
  );
  const library = new Map<string, ExerciseInfo>();
  let hasPrimarySplit = false;
  for (const row of libraryRows) {
    const musclesPrimary = parseList(row.muscles_primary);
    if (musclesPrimary.length > 0) {
      hasPrimarySplit = true;
    }
    library.set(row.id, {
      name: row.name,
      muscles: parseList(row.muscles),
      musclesPrimary,
      modality: row.modality,
    });
  }

  const rows = await queryAll<SetRow>(
    client,
    `SELECT w.date, w.id AS workout_id, we.exercise_id, we.sequence,
         e.name, e.muscles, e.muscles_primary, e.modality,
         s.reps, s.hold_seconds, s.weight_kg, s.duration_seconds, s.steps
       FROM workout_sessions w
       JOIN workout_exercises we ON we.session_id = w.id
       JOIN exercises e ON e.id = we.exercise_id
       JOIN workout_sets s ON s.workout_exercise_id = we.id
       WHERE w.person_id = ?
         AND w.date BETWEEN ? AND ?
         AND s.is_warmup = 0`,
    [personId, range.from, range.to],
  );

  type Acc = {
    sets: number;
    days: Set<string>;
    reps: number;
    volume: number;
    exercises: Map<string, { name: string; sets: number }>;
  };
  const byGroup = new Map<MuscleGroupId, Acc>();
  for (const id of MUSCLE_GROUP_IDS) {
    byGroup.set(id, {
      sets: 0,
      days: new Set(),
      reps: 0,
      volume: 0,
      exercises: new Map(),
    });
  }
  const other = new Map<string, number>();
  const unmapped = new Set<string>();
  const workouts = new Set<string>();
  let totalSets = 0;

  for (const row of rows) {
    const ids = parseSequence(row.sequence, row.exercise_id);
    const steps = parseStoredSteps(row.steps);
    const stepOf = (exerciseId: string) =>
      steps.find((step) => step.exerciseId === exerciseId);
    const equivalent = setEquivalent(row);
    const reps = row.reps ?? 0;
    workouts.add(row.workout_id);
    const infos = ids
      .map((exerciseId) => {
        const info =
          library.get(exerciseId) ??
          ({
            name: row.name,
            muscles: parseList(row.muscles),
            musclesPrimary: parseList(row.muscles_primary),
            modality: row.modality,
          } satisfies ExerciseInfo);

        return { exerciseId, info };
      })
      .filter(({ info }) => allowed.size === 0 || allowed.has(info.modality));
    if (infos.length === 0) {
      continue;
    }
    totalSets += equivalent;

    for (const { exerciseId, info } of infos) {
      const step = stepOf(exerciseId);
      const stepReps = step && stepHasValue(step) ? (step.reps ?? 0) : reps;
      const stepVolume =
        row.weight_kg !== null && row.weight_kg > 0
          ? row.weight_kg * stepReps
          : 0;
      const groups = groupsForExercise(info.muscles, info.musclesPrimary);
      for (const label of unmappedLabels(info.muscles, info.musclesPrimary)) {
        unmapped.add(label);
        other.set(label, (other.get(label) ?? 0) + equivalent);
      }
      for (const [groupId, weight] of groups) {
        const acc = byGroup.get(groupId);
        if (!acc) {
          continue;
        }
        acc.sets += equivalent * weight;
        acc.days.add(row.date);
        acc.reps += stepReps * weight;
        acc.volume += stepVolume * weight;
        const prev = acc.exercises.get(exerciseId) ?? {
          name: info.name,
          sets: 0,
        };
        prev.sets += equivalent * weight;
        acc.exercises.set(exerciseId, prev);
      }
    }
  }

  const metricValue = (acc: Acc): number => {
    if (metric === 'days') {
      return acc.days.size;
    }
    if (metric === 'reps') {
      return acc.reps;
    }
    if (metric === 'volume') {
      return acc.volume;
    }

    return acc.sets;
  };

  const values = MUSCLE_GROUP_IDS.map((id) => metricValue(byGroup.get(id)!));
  const sum = values.reduce((a, b) => a + b, 0);

  const groups: IMuscleGroupStat[] = MUSCLE_GROUP_IDS.map((id, index) => {
    const acc = byGroup.get(id)!;
    const value = values[index];
    const exercises: IMuscleExerciseStat[] = [...acc.exercises.entries()]
      .map(([exerciseId, item]) => ({
        id: exerciseId,
        name: item.name,
        sets: round(item.sets, 1) ?? 0,
      }))
      .sort((a, b) => b.sets - a.sets || a.name.localeCompare(b.name));

    return {
      id,
      value: round(value, 2) ?? 0,
      perWeek: round(range.days > 0 ? (value / range.days) * 7 : 0, 2) ?? 0,
      share: sum > 0 ? (round(value / sum, 4) ?? 0) : 0,
      sets: round(acc.sets, 1) ?? 0,
      days: acc.days.size,
      exercises,
    };
  });

  return {
    range,
    metric,
    hasPrimarySplit,
    groups,
    other: [...other.entries()]
      .map(([muscle, sets]) => ({ muscle, sets: round(sets, 1) ?? 0 }))
      .sort((a, b) => b.sets - a.sets || a.muscle.localeCompare(b.muscle)),
    unmapped: [...unmapped].sort(),
    totals: { sets: round(totalSets, 1) ?? 0, workouts: workouts.size },
  };
};
