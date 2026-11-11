import type { DraftKind, IDraft } from './types';

import { personPath, request } from './http';

const draftPath = (personId: string, kind: DraftKind, key: string) =>
  `${personPath(personId)}/drafts/${kind}/${encodeURIComponent(key)}`;

export const loadDraft = <T>(
  personId: string,
  kind: DraftKind,
  key: string,
): Promise<IDraft<T> | null> =>
  request<IDraft<T> | null>('GET', draftPath(personId, kind, key));

export const putDraft = (
  personId: string,
  kind: DraftKind,
  key: string,
  data: unknown,
  updatedAt: string,
): Promise<void> =>
  request('PUT', draftPath(personId, kind, key), { data, updatedAt });

export const removeDraft = (
  personId: string,
  kind: DraftKind,
  key: string,
): Promise<void> => request('DELETE', draftPath(personId, kind, key));
