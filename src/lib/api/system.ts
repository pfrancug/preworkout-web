import type { ISystemStatus } from './types';

import { request } from './http';

/** AI providers, models, pipeline and task -> model (System page). */
export const loadSystemStatus = (): Promise<ISystemStatus> =>
  request<ISystemStatus>('GET', '/system');

/** Load the local model into memory now (time-boxed on the server). */
export const warmupLocalModel = (): Promise<{
  model: string;
  loadedNow: boolean;
  ms: number;
}> => request('POST', '/ai/warmup');
