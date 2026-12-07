import type { ResourceErrorListener } from './store';
import type {
  IAiStatus,
  IAnalyticsSummary,
  IMuscleBalance,
  INutritionGoal,
  INutritionGoalInput,
  INutritionGoalVersion,
  MuscleMetric,
} from './types';

import { personPath, request } from './http';
import { invalidateResourcePrefix, subscribeResource } from './store';

const analyticsKey = (personId: string, days: number) =>
  `analytics:${personId}:${days}`;

/** Code-computed stats of a person for the last `days` days (ending today). */
const loadAnalyticsSummary = (
  personId: string,
  days: number,
): Promise<IAnalyticsSummary> =>
  request<IAnalyticsSummary>(
    'GET',
    `${personPath(personId)}/analytics/summary?days=${days}`,
  );

/**
 * Live stats: refetched after diary, calendar, workout or goal changes.
 * A failed load goes to `onError` (null on success); it is no longer
 * disguised as a `null` payload the caller cannot tell from "no data".
 */
export const subscribeToAnalyticsSummary = (
  personId: string,
  days: number,
  callback: (data: IAnalyticsSummary | null) => void,
  onError?: ResourceErrorListener,
): (() => void) =>
  subscribeResource(
    analyticsKey(personId, days),
    () => loadAnalyticsSummary(personId, days),
    callback,
    onError,
  );

/** Refresh every open stats view of a person (never throws). */
export const invalidateAnalytics = (personId: string): Promise<void> =>
  invalidateResourcePrefix(`analytics:${personId}:`);

const muscleKey = (
  personId: string,
  from: string,
  to: string,
  metric: MuscleMetric,
  modalities: string,
) => `analytics:${personId}:muscles:${from}:${to}:${metric}:${modalities}`;

const loadMuscleBalance = (
  personId: string,
  range: { from: string; to: string; days?: number },
  metric: MuscleMetric,
  modalities: string[],
): Promise<IMuscleBalance> => {
  const params = new URLSearchParams({
    from: range.from,
    to: range.to,
    metric,
    modalities: modalities.join(','),
  });

  return request<IMuscleBalance>(
    'GET',
    `${personPath(personId)}/analytics/muscles?${params.toString()}`,
  );
};

export const subscribeToMuscleBalance = (
  personId: string,
  range: { from: string; to: string },
  metric: MuscleMetric,
  modalities: string[],
  callback: (data: IMuscleBalance | null) => void,
  onError?: ResourceErrorListener,
): (() => void) => {
  const list = [...modalities].sort();
  const key = muscleKey(personId, range.from, range.to, metric, list.join(','));

  return subscribeResource(
    key,
    () => loadMuscleBalance(personId, range, metric, list),
    callback,
    onError,
  );
};

/** xAI key presence + Ollama reachability / pulled models. */
export const loadAiStatus = (): Promise<IAiStatus> =>
  request<IAiStatus>('GET', '/ai/status');

// Nutrition goal

const goalKey = (personId: string) => `goal:${personId}`;

const loadNutritionGoal = (personId: string): Promise<INutritionGoal | null> =>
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

/** Deletes one saved goal version (`validFrom`) or, with null, all of them. */
export const deleteGoalHistory = async (
  personId: string,
  validFrom: string | null,
): Promise<void> => {
  await request(
    'DELETE',
    `${personPath(personId)}/goals/history${validFrom ? `/${encodeURIComponent(validFrom)}` : ''}`,
  );
  await invalidateResourcePrefix(goalKey(personId));
  await invalidateAnalytics(personId);
};

/** Saved goal versions, oldest first (refetched after saving the goal). */
export const subscribeToGoalHistory = (
  personId: string,
  callback: (data: INutritionGoalVersion[]) => void,
  onError?: ResourceErrorListener,
): (() => void) =>
  subscribeResource(
    `${goalKey(personId)}:history`,
    () =>
      request<INutritionGoalVersion[]>(
        'GET',
        `${personPath(personId)}/goals/history`,
      ),
    callback,
    onError,
  );
