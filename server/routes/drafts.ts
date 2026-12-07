/**
 * Editor drafts (saved on every change, see db/migrations/011_drafts.sql):
 *   GET    /api/people/:personId/drafts/:kind/:key   -> IDraft | null
 *   PUT    /api/people/:personId/drafts/:kind/:key   body {data, updatedAt}
 *   DELETE /api/people/:personId/drafts/:kind/:key
 */
import type { DraftKind } from '../../shared/drafts.ts';
import type { Client } from '@libsql/client';
import type { Context, Hono } from 'hono';

import { z } from 'zod';

import { DRAFT_KEY_RE, DRAFT_KINDS } from '../../shared/drafts.ts';
import { deleteDraft, getDraft, saveDraft } from '../drafts/drafts.ts';

type PersonApp = Hono<{ Variables: { personId: string } }>;

/** A plan with many days stays far below this. */
const MAX_DRAFT_BYTES = 1_000_000;

const draftBodySchema = z.object({
  data: z.unknown(),
  updatedAt: z.iso.datetime(),
});

const target = (
  c: Context,
): { kind: DraftKind; key: string } | { response: Response } => {
  const kind = c.req.param('kind') as DraftKind;
  const key = c.req.param('key') ?? '';
  if (!DRAFT_KINDS.includes(kind) || !DRAFT_KEY_RE.test(key)) {
    return { response: c.json({ error: 'Invalid draft kind or key' }, 400) };
  }

  return { kind, key };
};

export const registerDraftRoutes = (person: PersonApp, client: Client) => {
  person.get('/drafts/:kind/:key', async (c) => {
    const t = target(c);
    if ('response' in t) {
      return t.response;
    }

    return c.json(await getDraft(client, c.get('personId'), t.kind, t.key));
  });

  person.put('/drafts/:kind/:key', async (c) => {
    const t = target(c);
    if ('response' in t) {
      return t.response;
    }
    const raw = await c.req.text();
    if (raw.length > MAX_DRAFT_BYTES) {
      return c.json({ error: 'Draft too large' }, 413);
    }
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return c.json({ error: 'Invalid JSON' }, 400);
    }
    const parsed = draftBodySchema.safeParse(body);
    if (!parsed.success || parsed.data.data === undefined) {
      return c.json({ error: 'Invalid draft' }, 400);
    }
    await saveDraft(
      client,
      c.get('personId'),
      t.kind,
      t.key,
      parsed.data.data,
      parsed.data.updatedAt,
    );

    return c.body(null, 204);
  });

  person.delete('/drafts/:kind/:key', async (c) => {
    const t = target(c);
    if ('response' in t) {
      return t.response;
    }
    await deleteDraft(client, c.get('personId'), t.kind, t.key);

    return c.body(null, 204);
  });
};
