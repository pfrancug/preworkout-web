/** Deterministic statistics per person; the AI only interprets these. */
import type {
  IAnalyticsSummary,
  ICycleReport,
  IDateRange,
} from '../../shared/analytics.ts';
import type { Executor } from '../sql.ts';

import { nutritionSummary, weightTrend } from './body.ts';
import { previousRange } from './dates.ts';
import { exerciseProgress } from './exercises.ts';
import { trainingSummary } from './training.ts';

export const analyticsSummary = async (
  client: Executor,
  personId: string,
  range: IDateRange,
  exerciseLimit = 20,
): Promise<IAnalyticsSummary> => ({
  range,
  weight: await weightTrend(client, personId, range),
  nutrition: await nutritionSummary(client, personId, range),
  training: await trainingSummary(client, personId, range),
  exercises: await exerciseProgress(client, personId, range, {
    limit: exerciseLimit,
  }),
});

/** Summary of a cycle plus the same-length period before it. */
export const cycleReport = async (
  client: Executor,
  personId: string,
  range: IDateRange,
): Promise<ICycleReport> => {
  const prev = previousRange(range);

  return {
    current: await analyticsSummary(client, personId, range),
    previous: {
      range: prev,
      weight: await weightTrend(client, personId, prev),
      nutrition: await nutritionSummary(client, personId, prev),
      training: await trainingSummary(client, personId, prev),
    },
  };
};

export { latestWeight } from './body.ts';
export * from './dates.ts';
export { exerciseProgress } from './exercises.ts';
export { muscleBalance } from './muscles.ts';
