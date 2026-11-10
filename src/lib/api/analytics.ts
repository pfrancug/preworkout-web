import type { IAnalyticsSummary } from './types';

import { personPath, request } from './http';

/** Code-computed stats of a person for the last `days` days (ending today). */
export const loadAnalyticsSummary = (
  personId: string,
  days: number,
): Promise<IAnalyticsSummary> =>
  request<IAnalyticsSummary>(
    'GET',
    `${personPath(personId)}/analytics/summary?days=${days}`,
  );
