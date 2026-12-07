/**
 * Immutable source records of quick-logged workouts (`workout_sources`):
 * created when the AI parse finishes, linked once on the first save of the
 * workout (with a snapshot of what was saved), deleted only with the workout.
 * The table triggers reject any other update or delete.
 */
import type {
  IQuickLogAiOutput,
  IWorkoutSource,
} from '../../shared/quickLog.ts';
import type { IWorkoutInput } from '../../shared/training.ts';
import type { Executor } from '../sql.ts';

import { randomUUID } from 'node:crypto';

import { queryOne, runSql } from '../sql.ts';
import { now } from './util.ts';

interface SourceRow {
  id: string;
  workout_id: string | null;
  kind: 'quick_log';
  source_text: string;
  ai_output_json: string;
  provider: string;
  model: string;
  created_at: string;
  linked_at: string | null;
  final_snapshot_json: string | null;
}

const toSource = (row: SourceRow): IWorkoutSource => ({
  id: row.id,
  workoutId: row.workout_id,
  kind: row.kind,
  sourceText: row.source_text,
  aiOutput: JSON.parse(row.ai_output_json) as IQuickLogAiOutput,
  provider: row.provider,
  model: row.model,
  createdAt: row.created_at,
  linkedAt: row.linked_at,
  finalSnapshot: row.final_snapshot_json
    ? (JSON.parse(row.final_snapshot_json) as IWorkoutInput)
    : null,
});

export const createWorkoutSource = async (
  client: Executor,
  personId: string,
  input: {
    sourceText: string;
    aiOutput: IQuickLogAiOutput;
    provider: string;
    model: string;
  },
): Promise<string> => {
  const id = randomUUID();
  await runSql(
    client,
    `INSERT INTO workout_sources (id, person_id, kind, source_text, ai_output_json,
       provider, model, created_at)
     VALUES (?, ?, 'quick_log', ?, ?, ?, ?, ?)`,
    [
      id,
      personId,
      input.sourceText,
      JSON.stringify(input.aiOutput),
      input.provider,
      input.model,
      now(),
    ],
  );

  return id;
};

/**
 * Links an unlinked source of this person to a newly saved workout (call
 * inside the save transaction). Already linked / unknown ids are ignored.
 */
export const linkWorkoutSource = async (
  client: Executor,
  personId: string,
  sourceId: string,
  workoutId: string,
  snapshot: IWorkoutInput,
): Promise<boolean> =>
  (
    await runSql(
      client,
      `UPDATE workout_sources SET workout_id = ?, final_snapshot_json = ?, linked_at = ?
       WHERE id = ? AND person_id = ? AND workout_id IS NULL`,
      [workoutId, JSON.stringify(snapshot), now(), sourceId, personId],
    )
  ).changes > 0;

export const getWorkoutSource = async (
  client: Executor,
  personId: string,
  sourceId: string,
): Promise<IWorkoutSource | null> => {
  const row = await queryOne<SourceRow>(
    client,
    'SELECT * FROM workout_sources WHERE id = ? AND person_id = ?',
    [sourceId, personId],
  );

  return row ? toSource(row) : null;
};

export const getSourceOfWorkout = async (
  client: Executor,
  personId: string,
  workoutId: string,
): Promise<IWorkoutSource | null> => {
  const row = await queryOne<SourceRow>(
    client,
    'SELECT * FROM workout_sources WHERE workout_id = ? AND person_id = ?',
    [workoutId, personId],
  );

  return row ? toSource(row) : null;
};
