/** Deletion of everything stored for a person profile. */
import type { Executor } from './sql.ts';

import { runSql } from './sql.ts';

/** Tables reached through people.id (deleted explicitly: the Turso primary may not cascade). */
const PERSON_TABLES = [
  'workout_sources',
  'ai_jobs',
  'ai_reports',
  'plan_proposals',
  'drafts',
  'nutrition_goal_history',
  'nutrition_goals',
  'chat_messages',
  'calendar_notes',
  'calendar_entries',
  'activity_categories',
  'diary_entries',
  'health_samples',
  'health_steps',
  'health_workouts',
];

/** Rows below a person's workouts and plans, children first. */
const NESTED_DELETES = [
  `DELETE FROM workout_sets WHERE workout_exercise_id IN (
     SELECT we.id FROM workout_exercises we
     JOIN workout_sessions ws ON ws.id = we.session_id WHERE ws.person_id = ?)`,
  `DELETE FROM workout_exercises WHERE session_id IN (
     SELECT id FROM workout_sessions WHERE person_id = ?)`,
  'DELETE FROM workout_sessions WHERE person_id = ?',
  'DELETE FROM plan_proposals WHERE person_id = ?',
  `DELETE FROM plan_exercises WHERE day_id IN (
     SELECT d.id FROM plan_days d JOIN training_plans p ON p.id = d.plan_id
     WHERE p.person_id = ?)`,
  `DELETE FROM plan_days WHERE plan_id IN (
     SELECT id FROM training_plans WHERE person_id = ?)`,
  'DELETE FROM training_plans WHERE person_id = ?',
];

/** Deletes the given profiles with all their data. Run inside a transaction. */
export const deletePeopleRows = async (
  tx: Executor,
  personIds: string[],
): Promise<void> => {
  for (const personId of personIds) {
    for (const sql of NESTED_DELETES) {
      await runSql(tx, sql, [personId]);
    }
    // The person row goes before the rest: workout_sources rows may only be
    // deleted once their person (or workout) is gone (trigger in 014).
    await runSql(tx, 'DELETE FROM people WHERE id = ?', [personId]);
    for (const table of PERSON_TABLES) {
      await runSql(tx, `DELETE FROM ${table} WHERE person_id = ?`, [personId]);
    }
  }
};
