/**
 * Sync-conflict resolution (W10 slice 2):
 *   POST /api/people/:personId/sync-conflicts/:recordId/resolve
 *
 * `:recordId` is the record to keep; the body names the conflicting record
 * to soft-delete: `{table: 'diary', dropId: number}` or
 * `{table: 'calendar', dropId: string}`. Responds with the kept record
 * (conflict marker cleared) plus `syncConflictResolved: true`. Replaying
 * the same request returns the kept record again without resurrecting the
 * loser.
 */
import type { ISyncConflictResolveRequest } from '../repository-sync-conflicts.ts';
import type { Client } from '@libsql/client';
import type { Hono } from 'hono';

import { syncConflictResolveSchema } from '../../shared/data.ts';
import { resolveSyncConflict } from '../repository-sync-conflicts.ts';
import {
  isTransientDbError,
  retryIfBusy,
  TRANSIENT_DB_MESSAGE,
} from '../sqliteErrors.ts';

type PersonApp = Hono<{ Variables: { personId: string } }>;

const NOT_A_PAIR = 'Records are not a conflict pair';

/** Request JSON body, or null (the schema turns that into a 400). */
const jsonBody = async (c: { req: { json: () => Promise<unknown> } }) =>
  c.req.json().catch(() => null);

export const registerSyncConflictRoutes = (
  person: PersonApp,
  client: Client,
) => {
  person.post('/sync-conflicts/:recordId/resolve', async (c) => {
    const parsed = syncConflictResolveSchema.safeParse(await jsonBody(c));
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid request' },
        400,
      );
    }
    const personId = c.get('personId');
    const rawId = c.req.param('recordId') ?? '';

    let request: ISyncConflictResolveRequest;
    if (parsed.data.table === 'diary') {
      const keepId = Number(rawId);
      const dropId = parsed.data.dropId;
      if (!Number.isInteger(keepId) || keepId < 1) {
        return c.json({ error: 'Invalid id' }, 400);
      }
      if (typeof dropId !== 'number') {
        return c.json({ error: 'Invalid dropId' }, 400);
      }
      if (keepId === dropId) {
        return c.json({ error: NOT_A_PAIR }, 400);
      }
      request = { table: 'diary', keepId, dropId };
    } else {
      const keepId = rawId.trim();
      const dropRaw = parsed.data.dropId;
      if (!keepId || typeof dropRaw !== 'string') {
        return c.json({ error: 'Invalid id' }, 400);
      }
      const dropId = dropRaw.trim();
      if (keepId === dropId) {
        return c.json({ error: NOT_A_PAIR }, 400);
      }
      request = { table: 'calendar', keepId, dropId };
    }

    try {
      const result = await retryIfBusy(() =>
        resolveSyncConflict(client, personId, request),
      );
      if (result.outcome === 'not_found') {
        return c.json({ error: 'Not found' }, 404);
      }
      if (result.outcome === 'invalid') {
        return c.json({ error: result.error }, 400);
      }

      return c.json({ ...result.record, syncConflictResolved: true });
    } catch (error) {
      if (isTransientDbError(error)) {
        c.header('Retry-After', '1');

        return c.json({ error: TRANSIENT_DB_MESSAGE }, 503);
      }
      throw error;
    }
  });
};
