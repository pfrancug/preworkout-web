import type { IAiReport, IAiReportSummary } from './types';

import { personPath, request } from './http';
import { invalidateResource, subscribeResource } from './store';

const reportsKey = (personId: string) => `reports:${personId}`;
const reportsPath = (personId: string) => `${personPath(personId)}/ai/reports`;

export const loadReports = (personId: string): Promise<IAiReportSummary[]> =>
  request<IAiReportSummary[]>('GET', reportsPath(personId));

export const subscribeToReports = (
  personId: string,
  callback: (data: IAiReportSummary[]) => void,
): (() => void) =>
  subscribeResource(
    reportsKey(personId),
    () => loadReports(personId),
    callback,
  );

export const loadReport = (personId: string, id: number): Promise<IAiReport> =>
  request<IAiReport>('GET', `${reportsPath(personId)}/${id}`);

export const deleteReport = async (
  personId: string,
  id: number,
): Promise<void> => {
  await request('DELETE', `${reportsPath(personId)}/${id}`);
  await invalidateResource(reportsKey(personId));
};

/** After a report was generated (POST is streamed, see `streamReport`). */
export const refreshReports = (personId: string): Promise<void> =>
  invalidateResource(reportsKey(personId));

/** URL of the streamed report generation. */
export const reportsStreamUrl = (personId: string) =>
  `/api${reportsPath(personId)}`;
