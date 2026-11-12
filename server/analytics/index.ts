/** Deterministic statistics per person; the AI only interprets these. */
import type {
  IAnalyticsSummary,
  ICycleReport,
  IDateRange,
} from '../../shared/analytics.ts';
import type { DB } from '../db.ts';

import { nutritionSummary, weightTrend } from './body.ts';
import { previousRange } from './dates.ts';
import { exerciseProgress } from './exercises.ts';
import { trainingSummary } from './training.ts';

export const analyticsSummary = (
  db: DB,
  personId: string,
  range: IDateRange,
  exerciseLimit = 20,
): IAnalyticsSummary => ({
  range,
  weight: weightTrend(db, personId, range),
  nutrition: nutritionSummary(db, personId, range),
  training: trainingSummary(db, personId, range),
  exercises: exerciseProgress(db, personId, range, { limit: exerciseLimit }),
});

/** Summary of a cycle plus the same-length period before it. */
export const cycleReport = (
  db: DB,
  personId: string,
  range: IDateRange,
): ICycleReport => {
  const prev = previousRange(range);

  return {
    current: analyticsSummary(db, personId, range),
    previous: {
      range: prev,
      weight: weightTrend(db, personId, prev),
      nutrition: nutritionSummary(db, personId, prev),
      training: trainingSummary(db, personId, prev),
    },
  };
};

export { latestWeight } from './body.ts';
export * from './dates.ts';
export { exerciseProgress } from './exercises.ts';
export { muscleBalance } from './muscles.ts';
