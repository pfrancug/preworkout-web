/**
 * Coach method notes (server/ai/coach-notes/*.md) as AI context. Read on every request,
 * so edits apply without a restart. Topics per task: `coach` in tasks.ts.
 */
import { readFileSync } from 'node:fs';

export const COACH_TOPICS = [
  'progressions',
  'periodization',
  'nutrition',
] as const;

export type CoachTopic = (typeof COACH_TOPICS)[number];

/**
 * `./coach-notes/` next to this module: in the source tree that is
 * `server/ai/coach-notes/`; in the Vercel function bundle the build copies
 * the same directory to `coach-notes/` next to the entry (`index.mjs`).
 */
const COACH_DIR = new URL('./coach-notes/', import.meta.url);

/** One note without its "Sources" list (keeps the prompt short); '' if missing. */
export const coachNote = (topic: CoachTopic): string => {
  try {
    const text = readFileSync(new URL(`${topic}.md`, COACH_DIR), 'utf8');

    return text.split(/\n## Sources\b/)[0]?.trim() ?? '';
  } catch {
    return '';
  }
};

/** Prompt block with the coach notes of the given topics ('' when none). */
export const coachBlock = (topics: readonly CoachTopic[]): string => {
  const notes = topics.map(coachNote).filter(Boolean);

  return notes.length > 0
    ? `COACH METHOD (how this coach programs; apply it to the facts, the facts win on numbers about the person):\n\n${notes.join('\n\n')}`
    : '';
};
