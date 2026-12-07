const API_BASE = '/api';

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** JSON request to the local API server. Returns `undefined` for 204 responses. */
export const request = async <T = void>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
  options?: { keepalive?: boolean },
): Promise<T> => {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
    keepalive: options?.keepalive === true,
  });

  if (res.status === 401 && !path.startsWith('/auth/')) {
    // Session expired on a password-protected deploy: back to the sign-in screen.
    window.location.reload();
  }

  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new ApiError(
      res.status,
      err?.error ?? `API ${method} ${path} failed (${res.status})`,
    );
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
};

/** Base path of one person's data on the local API. */
export const personPath = (personId: string) =>
  `/people/${encodeURIComponent(personId)}`;

export interface IExerciseSyncResponse {
  status: number;
  etag: string | null;
  body: unknown;
}

/**
 * Raw exercise-library delta pull (ETag / `since`). Unlike `request`,
 * non-2xx statuses are returned to the caller: the exercise cache falls
 * back to its IndexedDB copy instead of failing.
 */
export const fetchExerciseSync = async (
  since: string | null,
  etag: string | null,
): Promise<IExerciseSyncResponse> => {
  const query = since ? `?since=${encodeURIComponent(since)}` : '';
  const headers: HeadersInit = {};
  if (etag) {
    headers['If-None-Match'] = etag;
  }
  const res = await fetch(`${API_BASE}/exercises/sync${query}`, { headers });
  const body =
    res.status >= 200 && res.status < 300
      ? await res.json().catch(() => null)
      : null;

  return { status: res.status, etag: res.headers.get('ETag'), body };
};
