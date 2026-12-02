import { request } from './http';

/** An AI app the account authorized to read its data over MCP. */
export interface IOAuthConnection {
  clientId: string;
  name: string;
  redirectHost: string;
  connectedAt: string;
  lastUsedAt: string | null;
}

/** What the consent screen shows for a pending authorization request. */
export interface IOAuthRequestInfo {
  clientName: string;
  redirectHost: string;
  scopes: string[];
}

export const getOAuthConnections = () =>
  request<IOAuthConnection[]>('GET', '/oauth/connections');

export const revokeOAuthConnection = (clientId: string) =>
  request('DELETE', `/oauth/connections/${encodeURIComponent(clientId)}`);

/** `search` is the consent page's query string (with the leading `?`). */
export const getOAuthRequest = (search: string) =>
  request<IOAuthRequestInfo>('GET', `/oauth/authorize/info${search}`);

export const decideOAuthRequest = (
  params: Record<string, string>,
  approve: boolean,
) =>
  request<{ redirect: string }>('POST', '/oauth/authorize/decision', {
    params,
    approve,
  });
