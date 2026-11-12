import type { IExercise } from '@lib/api';

import { useExercises } from '@hooks/useExercises';
import {
  exerciseRefNames,
  linkExerciseRefs,
  nameSimilarity,
  normalizeExerciseName,
} from '@lib/exerciseRefs';
import { rankExerciseIds } from '@lib/training';
import { useEffect, useMemo, useState } from 'react';

/**
 * FTS hits below this word overlap are not trusted (rendered as plain text),
 * e.g. "Australian Pull-Up" must not become "Pull-Up" (2 of 3 words).
 */
const MIN_SIMILARITY = 0.8;

/** Resolved FTS lookups, shared by all messages / reports of the session. */
const ftsCache = new Map<string, string | null>();

/**
 * Markdown with [[Exercise]] references turned into exercise links:
 * exact (normalized) name or alias match first, then a local ranked match.
 */
export const useExerciseRefs = (text: string) => {
  const { exercises, byId } = useExercises();
  const [ftsVersion, setFtsVersion] = useState(0);

  const byName = useMemo(() => {
    const map = new Map<string, IExercise>();
    for (const e of exercises) {
      for (const n of [e.name, ...e.aliases]) {
        const key = normalizeExerciseName(n);
        if (!map.has(key) || n === e.name) {
          map.set(key, e);
        }
      }
    }

    return map;
  }, [exercises]);

  const names = useMemo(() => exerciseRefNames(text), [text]);

  // Names not in the library by name / alias: rank against the loaded list once
  useEffect(() => {
    if (exercises.length === 0) {
      return;
    }
    const missing = names.filter(
      (n) => !byName.has(normalizeExerciseName(n)) && !ftsCache.has(n),
    );
    if (missing.length === 0) {
      return;
    }
    let cancelled = false;
    void Promise.all(
      missing.map(async (name) => {
        const ids = rankExerciseIds(exercises, name).slice(0, 3);
        const hit = ids
          .map((id) => byId.get(id))
          .find(
            (e) =>
              e &&
              [e.name, ...e.aliases].some(
                (n) => nameSimilarity(n, name) >= MIN_SIMILARITY,
              ),
          );
        ftsCache.set(name, hit?.id ?? null);
      }),
    ).then(() => !cancelled && setFtsVersion((v) => v + 1));

    return () => {
      cancelled = true;
    };
  }, [names, byName, byId, exercises]);

  const markdown = useMemo(() => {
    void ftsVersion;

    return linkExerciseRefs(text, (name) => {
      const exact = byName.get(normalizeExerciseName(name));
      if (exact) {
        return exact;
      }
      const id = ftsCache.get(name);

      return id ? byId.get(id) : undefined;
    });
  }, [text, byName, byId, ftsVersion]);

  return { markdown, byId };
};
