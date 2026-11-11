import type { QuickLogPick } from './quickLog';
import type { IExercise, IQuickLogResult } from '@lib/api';

import { setExerciseAliases } from '@lib/api';
import { toast } from 'sonner';

import { aliasProblem } from './exerciseAliases';
import { effectiveEntry, entryKey } from './quickLog';

/** Saves the "add as alias" choices of a quick-log review (grouped per exercise). */
export const saveQuickLogAliases = async (
  result: IQuickLogResult,
  picks: Record<string, QuickLogPick>,
  aliases: Record<string, boolean>,
  exercises: IExercise[],
  byId: Map<string, IExercise>,
): Promise<void> => {
  const additions = new Map<string, string[]>();
  for (const entry of result.entries) {
    const key = entryKey(entry);
    const eff = effectiveEntry(entry, picks[key]);
    const exercise = eff.id ? byId.get(eff.id) : undefined;
    if (!aliases[key] || !exercise) {
      continue;
    }
    if (!aliasProblem(exercises, exercise, entry.written)) {
      additions.set(exercise.id, [
        ...(additions.get(exercise.id) ?? []),
        entry.written.trim(),
      ]);
    }
  }
  for (const [id, names] of additions) {
    const exercise = byId.get(id);
    if (!exercise) {
      continue;
    }
    const unique = names.filter(
      (n, i) =>
        names.findIndex((m) => m.toLowerCase() === n.toLowerCase()) === i,
    );
    await setExerciseAliases(id, [...exercise.aliases, ...unique]).catch(
      (err: unknown) =>
        toast.error(err instanceof Error ? err.message : String(err)),
    );
  }
};
