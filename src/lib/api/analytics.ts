import type {
  IAiStatus,
  IAnalyticsSummary,
  INutritionGoal,
  INutritionGoalInput,
  INutritionGoalVersion,
} from './types';

import { personPath, request } from './http';
import { invalidateResourcePrefix, subscribeResource } from './store';

const analyticsKey = (personId: string, days: number) =>
  `analytics:${personId}:${days}`;

/** Code-computed stats of a person for the last `days` days (ending today). */
export const loadAnalyticsSummary = (
  personId: string,
  days: number,
): Promise<IAnalyticsSummary> =>
  request<IAnalyticsSummary>(
    'GET',
    `${personPath(personId)}/analytics/summary?days=${days}`,
  );

/**
 * Live stats: refetched after diary, calendar, workout or goal changes.
 * The callback gets `null` when loading failed.
 */
export const subscribeToAnalyticsSummary = (
  personId: string,
  days: number,
  callback: (data: IAnalyticsSummary | null) => void,
): (() => void) =>
  subscribeResource(
    analyticsKey(personId, days),
    () => loadAnalyticsSummary(personId, days).catch(() => null),
    callback,
  );

/** Refresh every open stats view of a person (never throws). */
export const invalidateAnalytics = (personId: string): Promise<void> =>
  invalidateResourcePrefix(`analytics:${personId}:`);

/** xAI key presence + Ollama reachability / pulled models. */
export const loadAiStatus = (): Promise<IAiStatus> =>
  request<IAiStatus>('GET', '/ai/status');

// Nutrition goal

const goalKey = (personId: string) => `goal:${personId}`;

export const loadNutritionGoal = (
  personId: string,
): Promise<INutritionGoal | null> =>
  request<INutritionGoal | null>('GET', `${personPath(personId)}/goals`);

export const subscribeToNutritionGoal = (
  personId: string,
  callback: (data: INutritionGoal | null) => void,
): (() => void) =>
  subscribeResource(
    goalKey(personId),
    () => loadNutritionGoal(personId),
    callback,
  );

/** Saves the daily goal (all values null removes it). */
export const saveNutritionGoal = async (
  personId: string,
  input: INutritionGoalInput,
): Promise<INutritionGoal | null> => {
  const goal = await request<INutritionGoal | null>(
    'PUT',
    `${personPath(personId)}/goals`,
    input,
  );
  await invalidateResourcePrefix(goalKey(personId));
  await invalidateAnalytics(personId);

  return goal;
};

/** Saved goal versions, oldest first (refetched after saving the goal). */
export const subscribeToGoalHistory = (
  personId: string,
  callback: (data: INutritionGoalVersion[]) => void,
): (() => void) =>
  subscribeResource(
    `${goalKey(personId)}:history`,
    () =>
      request<INutritionGoalVersion[]>(
        'GET',
        `${personPath(personId)}/goals/history`,
      ).catch(() => []),
    callback,
  );
