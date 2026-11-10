import type { IAiStatus, IAnalyticsSummary } from './types';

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

/** xAI key presence + Ollama reachability / pulled models. */
export const loadAiStatus = (): Promise<IAiStatus> =>
  request<IAiStatus>('GET', '/ai/status');
