import type {
  IWorkoutExercise,
  IWorkoutInput,
  IWorkoutSet,
  IWorkoutSource,
  QuickLogMatchedVia,
} from '@lib/api';

/**
 * same = saved as parsed; changed = other exercise or sets; picked = the
 * model found nothing, the owner chose one; skipped = parsed but not saved;
 * added = saved but not in the parse; pending = workout not saved yet.
 */
export type SourceRowStatus =
  | 'same'
  | 'changed'
  | 'picked'
  | 'skipped'
  | 'added'
  | 'pending';

export interface SourceMappingRow {
  key: string;
  /** As written in the notes (null for exercises added by hand) */
  written: string | null;
  /** What the parse matched (null = nothing) */
  parsedId: string | null;
  matchedVia: QuickLogMatchedVia;
  /** Exercise in the saved workout (null = skipped / not saved yet) */
  savedId: string | null;
  /** Sets are shown once per exercise row (first name of a sequence) */
  parsedSets: IWorkoutSet[] | null;
  savedSets: IWorkoutSet[] | null;
  exerciseChanged: boolean;
  setsChanged: boolean;
  status: SourceRowStatus;
}

const exerciseIds = (e: IWorkoutExercise) =>
  e.sequence.length > 0 ? e.sequence : [e.exerciseId];

const sameSets = (a: IWorkoutSet[], b: IWorkoutSet[]) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Written name -> parsed match -> saved exercise, row by row. Exercise rows
 * keep their parse-time ids through the review and the editor, so the saved
 * snapshot (or the editor state of an unsaved workout) is matched by id.
 */
export const sourceMapping = (
  source: IWorkoutSource,
  saved: IWorkoutInput | null,
): SourceMappingRow[] => {
  const parsed = source.aiOutput.workout.exercises;
  const savedById = new Map((saved?.exercises ?? []).map((e) => [e.id, e]));
  const rows: SourceMappingRow[] = source.aiOutput.entries.map((entry) => {
    const parsedEx = parsed[entry.exerciseIndex];
    const savedEx = parsedEx ? savedById.get(parsedEx.id) : undefined;
    const parsedId = entry.exerciseId;
    let savedId: string | null = null;
    if (savedEx) {
      const ids = exerciseIds(savedEx);
      const parsedLength = parsedEx ? exerciseIds(parsedEx).length : 1;
      savedId =
        parsedId && ids.includes(parsedId)
          ? parsedId
          : ids.length === parsedLength
            ? (ids[entry.position] ?? null)
            : null;
    }
    const first = entry.position === 0;
    const parsedSets = first && parsedEx ? parsedEx.sets : null;
    const savedSets = first && savedEx ? savedEx.sets : null;
    const exerciseChanged = !!savedId && savedId !== parsedId;
    const setsChanged =
      !!parsedSets && !!savedSets && !sameSets(parsedSets, savedSets);
    const status: SourceRowStatus = !saved
      ? 'pending'
      : !savedId
        ? 'skipped'
        : !parsedId
          ? 'picked'
          : exerciseChanged || setsChanged
            ? 'changed'
            : 'same';

    return {
      key: `${entry.exerciseIndex}:${entry.position}`,
      written: entry.written,
      parsedId,
      matchedVia: entry.matchedVia,
      savedId,
      parsedSets,
      savedSets,
      exerciseChanged,
      setsChanged,
      status,
    };
  });
  const parsedIds = new Set(parsed.map((e) => e.id));
  for (const e of saved?.exercises ?? []) {
    if (parsedIds.has(e.id)) {
      continue;
    }
    exerciseIds(e).forEach((id, position) =>
      rows.push({
        key: `added:${e.id}:${position}`,
        written: null,
        parsedId: null,
        matchedVia: null,
        savedId: id,
        parsedSets: null,
        savedSets: position === 0 ? e.sets : null,
        exerciseChanged: false,
        setsChanged: false,
        status: 'added',
      }),
    );
  }

  return rows;
};
