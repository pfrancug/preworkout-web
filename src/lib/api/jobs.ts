import type { IAiJob, IAiJobKind, IAiJobStatus } from './types';

import { personPath, request } from './http';

export const loadAiJobs = (
  personId: string,
  filters?: { kind?: IAiJobKind; status?: IAiJobStatus | IAiJobStatus[] },
): Promise<IAiJob[]> => {
  const query = new URLSearchParams();
  if (filters?.kind) {
    query.set('kind', filters.kind);
  }
  if (filters?.status) {
    const status = Array.isArray(filters.status)
      ? filters.status.join(',')
      : filters.status;
    query.set('status', status);
  }
  const suffix = query.toString() ? `?${query.toString()}` : '';

  return request<IAiJob[]>('GET', `${personPath(personId)}/ai/jobs${suffix}`);
};

export const loadAiJob = (personId: string, jobId: string): Promise<IAiJob> =>
  request<IAiJob>(
    'GET',
    `${personPath(personId)}/ai/jobs/${encodeURIComponent(jobId)}`,
  );
