import type { IPlanProposal, ITrainingPlan } from './types';

import { personPath, request } from './http';
import { invalidateResourcePrefix, subscribeResource } from './store';

const proposalsKey = (personId: string, planId: string) =>
  `proposals:${personId}:${planId}`;

export const loadProposals = (
  personId: string,
  planId: string,
): Promise<IPlanProposal[]> =>
  request<IPlanProposal[]>(
    'GET',
    `${personPath(personId)}/plans/${encodeURIComponent(planId)}/proposals`,
  );

export const subscribeToProposals = (
  personId: string,
  planId: string,
  callback: (data: IPlanProposal[]) => void,
): (() => void) =>
  subscribeResource(
    proposalsKey(personId, planId),
    () => loadProposals(personId, planId),
    callback,
  );

export const refreshProposals = (personId: string): Promise<void> =>
  invalidateResourcePrefix(`proposals:${personId}:`);

/** URL of the streamed AI plan adjustment. */
export const adjustStreamUrl = (personId: string, planId: string) =>
  `/api${personPath(personId)}/plans/${encodeURIComponent(planId)}/ai/adjust`;

/** Accept the selected changes (saves the new plan version) or reject. */
export const decideProposal = async (
  personId: string,
  id: number,
  accept: boolean,
  indexes?: number[],
): Promise<{ proposal: IPlanProposal; plan: ITrainingPlan | null }> => {
  const result = await request<{
    proposal: IPlanProposal;
    plan: ITrainingPlan | null;
  }>(
    'POST',
    `${personPath(personId)}/proposals/${id}/${accept ? 'accept' : 'reject'}`,
    accept ? { indexes } : undefined,
  );
  await refreshProposals(personId);
  await invalidateResourcePrefix(`plans:${personId}`);

  return result;
};

/** URL of the streamed AI quick log (notes -> workout draft). */
export const quickLogStreamUrl = (personId: string) =>
  `/api${personPath(personId)}/ai/quick-log`;
