/** AI quick log: free-form workout notes -> workout draft to review. */
import type { AiProvider } from './ai.ts';
import type { IWorkoutInput } from './training.ts';

export interface IQuickLogRequest {
  provider: AiProvider;
  lang: string;
  /** The pasted notes */
  text: string;
}

/** How a written name was matched to the library. */
export type QuickLogMatch = 'name' | 'alias' | 'search' | null;

/** One written exercise name and what it became (for the review screen). */
export interface IQuickLogEntry {
  /** Index in `workout.exercises` */
  exerciseIndex: number;
  /** Position inside a sequence (0 for a single exercise) */
  position: number;
  /** As written in the notes */
  written: string;
  /** Library exercise, null = not matched (pick one before saving) */
  exerciseId: string | null;
  /** Canonical library name of `exerciseId` */
  name: string | null;
  match: QuickLogMatch;
  /** Library suggestions for the picker */
  candidates: { id: string; name: string }[];
}

/** Last SSE event of POST /api/people/:id/ai/quick-log. */
export interface IQuickLogResult {
  /** Draft for the workout editor; unmatched exercises have exerciseId '' */
  workout: IWorkoutInput;
  entries: IQuickLogEntry[];
  /** Anything the code had to drop or fix (English) */
  warnings: string[];
  /** Immutable source record (`workout_sources`) created for this parse */
  sourceId: string;
}

/** How the server matched a written name: name / alias = exact, guess = close match. */
export type QuickLogMatchedVia = 'name' | 'alias' | 'guess' | null;

/** `ai_output_json` of a source record: the parse as it came back. */
export interface IQuickLogAiOutput {
  /** JSON exactly as the model returned it */
  modelOutput: unknown;
  /** Written -> matched library name, before any owner change */
  entries: (IQuickLogEntry & { matchedVia: QuickLogMatchedVia })[];
  /** Parsed workout (before the owner's picks and edits) */
  workout: IWorkoutInput;
  warnings: string[];
}

/** Immutable source of a quick-logged workout (GET only). */
export interface IWorkoutSource {
  id: string;
  workoutId: string | null;
  kind: 'quick_log';
  sourceText: string;
  aiOutput: IQuickLogAiOutput;
  provider: string;
  model: string;
  createdAt: string;
  linkedAt: string | null;
  /** The workout as saved the first time (null until saved) */
  finalSnapshot: IWorkoutInput | null;
}
