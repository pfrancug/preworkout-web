/**
 * Settings per AI task: one model per provider for all tasks (the chosen
 * provider's active model), but each task has its own prompt, data, output
 * and limits. Also shown on the System page.
 */
import type { AiProvider, AiTask } from '../../shared/ai.ts';
import type { CoachTopic } from './coach.ts';

export interface AiTaskConfig {
  /** Model may call the read-only tools (chat only; reports get pre-fetched data) */
  tools: boolean;
  /** Max tool round-trips */
  maxSteps: Record<AiProvider, number>;
  temperature: Record<AiProvider, number>;
  /** Streamed markdown or a zod-validated JSON object */
  output: 'stream' | 'object';
  /** What code computes and hands to the model before it is called */
  prefetch: string[];
  /** Coach method notes (server/ai/coach-notes) added to the prompt */
  coach: CoachTopic[];
  /** Where the result is saved */
  savedTo: string;
}

export const AI_TASK_CONFIG: Record<AiTask, AiTaskConfig> = {
  chat: {
    tools: true,
    maxSteps: { xai: 12, local: 8 },
    temperature: { xai: 0.7, local: 0.6 },
    output: 'stream',
    prefetch: [
      'profile + goal',
      'stats 7 / 28 days',
      'diary 14 days',
      'active plan',
      'last 5 workouts',
    ],
    coach: [],
    savedTo: 'chat_messages',
  },
  evaluate: {
    tools: false,
    maxSteps: { xai: 1, local: 1 },
    temperature: { xai: 0.5, local: 0.4 },
    output: 'stream',
    prefetch: [
      'stats vs previous period',
      'exercise progress',
      'workouts + plan adherence',
      'notes',
    ],
    coach: ['progressions', 'nutrition'],
    savedTo: 'ai_reports',
  },
  cycle_summary: {
    tools: false,
    maxSteps: { xai: 1, local: 1 },
    temperature: { xai: 0.5, local: 0.4 },
    output: 'stream',
    prefetch: [
      'plan targets vs best results',
      'cycle report vs previous cycle',
      'plan adherence',
      'notes',
    ],
    coach: ['progressions', 'periodization'],
    savedTo: 'ai_reports',
  },
  nutrition_summary: {
    tools: false,
    maxSteps: { xai: 1, local: 1 },
    temperature: { xai: 0.5, local: 0.4 },
    output: 'stream',
    prefetch: [
      'weight trend',
      'kcal / macros vs goal (±10%)',
      'weekly averages',
      'previous period',
    ],
    coach: ['nutrition'],
    savedTo: 'ai_reports',
  },
  plan_adjustment: {
    tools: false,
    maxSteps: { xai: 1, local: 1 },
    temperature: { xai: 0.3, local: 0.2 },
    output: 'object',
    prefetch: [
      'plan with targets (short refs)',
      'exercise progress',
      'plan adherence',
      'library candidates (FTS)',
    ],
    coach: ['progressions', 'periodization'],
    savedTo: 'plan_proposals (owner accepts / rejects)',
  },
  quick_log: {
    tools: true,
    maxSteps: { xai: 4, local: 4 },
    temperature: { xai: 0.1, local: 0.1 },
    output: 'object',
    prefetch: ['today', 'search_exercises calls (fuzzy FTS5 + aliases)'],
    coach: [],
    savedTo:
      'workout_sources (immutable source) + new workout draft (owner reviews, edits and saves)',
  },
};
