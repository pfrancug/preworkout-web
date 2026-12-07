/**
 * Coach method notes (server/ai/coach-notes/*.md) as AI context. Successful
 * reads are cached in memory (the notes are static per deploy); failed reads
 * are logged and retried next time. Topics per task: `coach` in tasks.ts.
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

/**
 * The note without its "Sources" section (keeps the prompt short). Any
 * heading level and case match (`## Sources`, `### sources:`, ...), so a
 * heading-format tweak cannot leak the source list into the prompt.
 */
const stripSources = (text: string): string => {
  const heading = /^#{1,6}[ \t]*sources\b/im.exec(text);

  return (heading ? text.slice(0, heading.index) : text).trim();
};

const noteCache = new Map<CoachTopic, string>();

/** One note without its "Sources" list; '' (logged) when it cannot be read. */
export const coachNote = (topic: CoachTopic): string => {
  const cached = noteCache.get(topic);
  if (cached !== undefined) {
    return cached;
  }
  try {
    const text = readFileSync(new URL(`${topic}.md`, COACH_DIR), 'utf8');
    const note = stripSources(text);
    noteCache.set(topic, note);

    return note;
  } catch (err) {
    console.error(`coach-notes: failed to read ${topic}.md`, err);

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
