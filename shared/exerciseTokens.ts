/**
 * Classify and clean exercise muscle / equipment tokens.
 * Muscle names stay in the LABEL_MAP taxonomy used by the 3D map.
 * Equipment-like values that landed in `muscles` move to `equipment`;
 * meaningless tokens such as "other" are dropped. Idempotent.
 */

import { mapMuscleLabel } from './muscleGroups.ts';

/** Tokens that belong in `equipment`, not `muscles`. */
export const EQUIPMENT_TOKENS = new Set([
  'ab wheel',
  'band',
  'bands',
  'bar',
  'barbell',
  'bench',
  'box',
  'cable',
  'chair',
  'dip bars',
  'dumbbell',
  'dumbbells',
  'e-z curl bar',
  'elevated surface',
  'exercise ball',
  'ez curl bar',
  'ez-bar',
  'floor',
  'foam roll',
  'foam roller',
  'kettlebell',
  'kettlebells',
  'low bar',
  'machine',
  'mat',
  'medicine ball',
  'parallel bars',
  'parallettes',
  'pull-up bar',
  'resistance band',
  'rings',
  'smith machine',
  'vertical bar',
  'wall',
]);

/** Meaningless or "no equipment" tokens to drop. */
export const DROP_TOKENS = new Set([
  '',
  'body only',
  'n/a',
  'na',
  'none',
  'other',
  'unknown',
]);

export type TokenKind = 'muscle' | 'equipment' | 'drop';

export const normalizeToken = (raw: string): string => raw.trim().toLowerCase();

export const isKnownMuscleLabel = (raw: string): boolean =>
  !('other' in mapMuscleLabel(raw));

export const classifyToken = (raw: string): TokenKind => {
  const token = normalizeToken(raw);
  if (!token || DROP_TOKENS.has(token)) {
    return 'drop';
  }
  if (EQUIPMENT_TOKENS.has(token)) {
    return 'equipment';
  }

  return 'muscle';
};

const uniqueTokens = (items: string[]): string[] => {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const token = normalizeToken(item);
    if (!token || seen.has(token)) {
      continue;
    }
    seen.add(token);
    out.push(token);
  }

  return out;
};

const sameTokens = (left: string[], right: string[]): boolean =>
  left.length === right.length && left.every((token, i) => token === right[i]);

export interface INormalizedExerciseTokens {
  muscles: string[];
  musclesPrimary: string[];
  equipment: string[];
  changed: boolean;
  movedToEquipment: string[];
  dropped: string[];
  inferredPrimary: boolean;
}

const partition = (
  tokens: string[],
): { muscles: string[]; equipment: string[]; dropped: string[] } => {
  const muscles: string[] = [];
  const equipment: string[] = [];
  const dropped: string[] = [];
  for (const raw of tokens) {
    const token = normalizeToken(raw);
    const kind = classifyToken(token);
    if (kind === 'drop') {
      if (token) {
        dropped.push(token);
      }
      continue;
    }
    if (kind === 'equipment') {
      equipment.push(token);
      continue;
    }
    muscles.push(token);
  }

  return {
    muscles: uniqueTokens(muscles),
    equipment: uniqueTokens(equipment),
    dropped: uniqueTokens(dropped),
  };
};

/** Clean muscles / primary / equipment. Safe primary inference: one known muscle. */
export const normalizeExerciseTokens = (input: {
  muscles: string[];
  musclesPrimary?: string[];
  equipment: string[];
}): INormalizedExerciseTokens => {
  const fromMuscles = partition(input.muscles);
  const fromPrimary = partition(input.musclesPrimary ?? []);
  const fromEquipment = partition(input.equipment);

  const muscles = fromMuscles.muscles;
  const muscleSet = new Set(muscles);
  let musclesPrimary = fromPrimary.muscles.filter((token) =>
    muscleSet.has(token),
  );
  let inferredPrimary = false;
  if (
    musclesPrimary.length === 0 &&
    muscles.length === 1 &&
    isKnownMuscleLabel(muscles[0] ?? '')
  ) {
    musclesPrimary = [muscles[0] ?? ''];
    inferredPrimary = true;
  }

  const equipment = uniqueTokens([
    ...fromEquipment.equipment,
    ...fromMuscles.equipment,
    ...fromPrimary.equipment,
  ]);

  const origMuscles = uniqueTokens(input.muscles);
  const origPrimary = uniqueTokens(input.musclesPrimary ?? []);
  const origEquipment = uniqueTokens(input.equipment);
  const changed =
    !sameTokens(muscles, origMuscles) ||
    !sameTokens(musclesPrimary, origPrimary) ||
    !sameTokens(equipment, origEquipment);

  return {
    muscles,
    musclesPrimary,
    equipment,
    changed,
    movedToEquipment: uniqueTokens([
      ...fromMuscles.equipment,
      ...fromPrimary.equipment,
    ]),
    dropped: uniqueTokens([
      ...fromMuscles.dropped,
      ...fromPrimary.dropped,
      ...fromEquipment.dropped,
    ]),
    inferredPrimary,
  };
};

export const EXERCISE_DATASETS = [
  'free-exercise-db',
  'calisthenics',
  'custom',
] as const;

export type ExerciseDataset = (typeof EXERCISE_DATASETS)[number];

export const datasetForExercise = (exercise: {
  source?: string | null;
  isCustom?: boolean;
}): ExerciseDataset => {
  if (exercise.isCustom || exercise.source === 'custom') {
    return 'custom';
  }
  if (exercise.source === 'free-exercise-db') {
    return 'free-exercise-db';
  }

  return 'calisthenics';
};

export interface ISplitExerciseMuscles {
  primary: string[];
  secondary: string[];
  /** No primary set: show all muscles without a Główne / Pomocnicze split. */
  unsplit: boolean;
}

export const splitExerciseMuscles = (exercise: {
  muscles: string[];
  musclesPrimary?: string[];
}): ISplitExerciseMuscles => {
  const muscles = exercise.muscles.map(normalizeToken).filter(Boolean);
  const primarySet = new Set(
    (exercise.musclesPrimary ?? []).map(normalizeToken).filter(Boolean),
  );
  const primary = muscles.filter((token) => primarySet.has(token));
  const secondary = muscles.filter((token) => !primarySet.has(token));
  const unsplit = primary.length === 0 && muscles.length > 0;

  return { primary, secondary, unsplit };
};
