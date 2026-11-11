import type { Message } from '@components/types';

import { personPath, request } from './http';
import { invalidateResource, subscribeResource } from './store';

const key = (personId: string) => `messages:${personId}`;

export const loadUserMessages = (personId: string): Promise<Message[]> =>
  request<Message[]>('GET', `${personPath(personId)}/messages`);

/** Replaces the whole chat history of a person. */
export const saveUserMessages = async (
  personId: string,
  messages: Message[],
): Promise<void> => {
  const cleaned = messages.map((msg) => ({
    role: msg.role,
    parts: msg.parts,
    ...(msg.attachedDataset ? { attachedDataset: msg.attachedDataset } : {}),
    ...(msg.provider ? { provider: msg.provider } : {}),
    ...(msg.model ? { model: msg.model } : {}),
  }));

  await request('PUT', `${personPath(personId)}/messages`, cleaned);
  await invalidateResource(key(personId));
};

export const refreshUserMessages = (personId: string): Promise<void> =>
  invalidateResource(key(personId));

export const clearUserMessages = async (personId: string): Promise<void> => {
  await request('DELETE', `${personPath(personId)}/messages`);
  await invalidateResource(key(personId));
};

export const subscribeToUserMessages = (
  personId: string,
  callback: (messages: Message[]) => void,
): (() => void) =>
  subscribeResource(key(personId), () => loadUserMessages(personId), callback);
