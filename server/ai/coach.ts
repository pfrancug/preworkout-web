/**
 * Coach method notes (docs/coach/*.md) as AI context. Read on every request,
 * so edits apply without a restart. Topics per task: `coach` in tasks.ts.
 */
import { existsSync, readFileSync } from 'node:fs';

export const COACH_TOPICS = [
  'progressions',
  'periodization',
  'nutrition',
] as const;

export type CoachTopic = (typeof COACH_TOPICS)[number];

/** Source tree (`server/ai`) or the Vercel function bundle (`docs/coach` next to the entry). */
const COACH_DIR =
  [
    new URL('../../docs/coach/', import.meta.url),
    new URL('./docs/coach/', import.meta.url),
  ].find((url) => existsSync(url)) ??
  new URL('../../docs/coach/', import.meta.url);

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
