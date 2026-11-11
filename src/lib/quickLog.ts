import type {
  IQuickLogEntry,
  IQuickLogResult,
  IWorkoutInput,
  IWorkoutSet,
} from '@lib/api';

/** Owner's choice for one written name: another library exercise or skip it. */
export type QuickLogPick = { id: string; name: string } | 'skip';

export const entryKey = (
  e: Pick<IQuickLogEntry, 'exerciseIndex' | 'position'>,
) => `${e.exerciseIndex}:${e.position}`;

/** Entry after the owner's pick (null id = still unmatched, 'skip' = dropped). */
export const effectiveEntry = (
  entry: IQuickLogEntry,
  pick: QuickLogPick | undefined,
): { id: string | null; name: string | null; skipped: boolean } =>
  pick === 'skip'
    ? { id: null, name: null, skipped: true }
    : pick
      ? { id: pick.id, name: pick.name, skipped: false }
      : { id: entry.exerciseId, name: entry.name, skipped: false };

/** Written names that still need an exercise. */
export const unresolvedCount = (
  result: IQuickLogResult,
  picks: Record<string, QuickLogPick>,
) =>
  result.entries.filter((e) => {
    const eff = effectiveEntry(e, picks[entryKey(e)]);

    return !eff.skipped && !eff.id;
  }).length;

/**
 * Workout for the editor: picks applied, skipped names removed (a sequence
 * keeps the rest, a superset of one becomes a single exercise).
 */
export const applyPicks = (
  result: IQuickLogResult,
  picks: Record<string, QuickLogPick>,
): IWorkoutInput => {
  const exercises = result.workout.exercises.flatMap((exercise, index) => {
    const ids = result.entries
      .filter((e) => e.exerciseIndex === index)
      .sort((a, b) => a.position - b.position)
      .map((e) => effectiveEntry(e, picks[entryKey(e)]))
      .filter((e) => !e.skipped && e.id)
      .map((e) => e.id as string);
    if (ids.length === 0) {
      return [];
    }

    return [
      {
        ...exercise,
        exerciseId: ids[0],
        sequence: exercise.sequence.length > 0 && ids.length > 1 ? ids : [],
      },
    ];
  });
  const groupSize = new Map<string, number>();
  for (const e of exercises) {
    if (e.groupId) {
      groupSize.set(e.groupId, (groupSize.get(e.groupId) ?? 0) + 1);
    }
  }

  return {
    ...result.workout,
    exercises: exercises.map((e) =>
      e.groupId && (groupSize.get(e.groupId) ?? 0) < 2
        ? { ...e, groupId: null }
        : e,
    ),
  };
};

/**
 * Short description of the sets: "8, 8, 8", "30 s, 30 s", "45 min",
 * "1 (false grip), 1 (wrist only)", "4, 3, 4 · +20 kg", "4@20, 3@25".
 */
export const setsSummary = (
  sets: IWorkoutSet[],
  units: { reps: string; seconds: string; minutes: string; rest: string },
): string => {
  const weights = sets.map((s) => s.weightKg ?? 0);
  const sameWeight = weights.every((w) => w === weights[0]);
  const values = sets.map((s, i) => {
    const value =
      s.reps !== null
        ? `${s.reps}`
        : s.holdSeconds !== null
          ? `${s.holdSeconds} ${units.seconds}`
          : s.durationSeconds !== null
            ? s.durationSeconds % 60 === 0
              ? `${s.durationSeconds / 60} ${units.minutes}`
              : `${s.durationSeconds} ${units.seconds}`
            : '–';
    const load = !sameWeight && weights[i] ? `@${weights[i]}` : '';
    const note = s.notes.trim() ? ` (${s.notes.trim()})` : '';

    return `${value}${load}${note}`;
  });
  const reps = sets.some((s) => s.reps !== null) ? ` ${units.reps}` : '';
  const load = sameWeight && weights[0] ? ` · +${weights[0]} kg` : '';
  const assisted = sets.find((s) => s.assistance !== 'none');
  const assistance = assisted
    ? ` · ${assisted.assistanceNote.trim() || assisted.assistance}`
    : '';
  const rest = sets[0]?.restSeconds;
  const restText =
    rest !== null && rest !== undefined
      ? ` · ${units.rest} ${rest % 60 === 0 ? `${rest / 60} ${units.minutes}` : `${rest} ${units.seconds}`}`
      : '';

  return `${values.join(', ')}${reps}${load}${assistance}${restText}`;
};

/**
 * Workout content without ids (exercise row ids, random superset ids), to tell
 * whether a saved workout still matches a snapshot.
 */
const workoutContent = (w: IWorkoutInput) => {
  const groups = new Map<string, number>();

  return {
    date: w.date,
    title: w.title,
    durationMin: w.durationMin,
    rpe: w.rpe,
    notes: w.notes,
    exercises: w.exercises.map((e) => {
      let group: number | null = null;
      if (e.groupId) {
        group = groups.get(e.groupId) ?? groups.size;
        groups.set(e.groupId, group);
      }

      return {
        exerciseId: e.exerciseId,
        variant: e.variant,
        notes: e.notes,
        group,
        sequence: e.sequence,
        sets: e.sets.map((set) =>
          Object.fromEntries(
            Object.entries(set).sort(([x], [y]) => x.localeCompare(y)),
          ),
        ),
      };
    }),
  };
};

/** Same content (dates, numbers, exercises, sets, notes), ids ignored. */
export const sameWorkoutContent = (
  a: IWorkoutInput,
  b: IWorkoutInput,
): boolean =>
  JSON.stringify(workoutContent(a)) === JSON.stringify(workoutContent(b));
