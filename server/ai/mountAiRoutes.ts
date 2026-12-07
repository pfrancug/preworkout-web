/**
 * Single mounting point for every AI HTTP route.
 *
 * `registerAiPersonRoutes` registers the per-person AI endpoints (chat
 * history, chat/jobs, reports, proposals, quick log) on the person sub-app;
 * `createAiRoutes` / `createSystemRoutes` are the top-level AI status and
 * system routes mounted by the app factory. Non-AI code imports AI routes
 * only through this module.
 */
import type { IChatMessage } from '../../shared/types.ts';
import type { DB } from '../db.ts';
import type { Hono } from 'hono';

import { jsonArraySchema } from '../../shared/data.ts';
import * as repo from '../repository.ts';
import { createAiRoutes, registerAiRoutes } from './routes/ai.ts';
import { registerProposalRoutes } from './routes/proposals.ts';
import { registerQuickLogRoutes } from './routes/quickLog.ts';
import { registerReportRoutes } from './routes/reports.ts';
import { createSystemRoutes } from './routes/system.ts';

export { createAiRoutes, createSystemRoutes };

type PersonApp = Hono<{ Variables: { personId: string } }>;

/** Request JSON body, or null (the schemas in the handlers turn that into a 400). */
const jsonBody = async (c: { req: { json: () => Promise<unknown> } }) =>
  c.req.json().catch(() => null);

export const registerAiPersonRoutes = (person: PersonApp, db: DB) => {
  // AI chat history
  person.get('/messages', (c) =>
    c.json(repo.getMessages(db, c.get('personId'))),
  );
  person.put('/messages', async (c) => {
    const parsed = jsonArraySchema.safeParse(await jsonBody(c));
    if (!parsed.success) {
      return c.json({ error: 'Expected an array of messages' }, 400);
    }
    repo.replaceMessages(
      db,
      c.get('personId'),
      parsed.data as unknown as IChatMessage[],
    );

    return c.body(null, 204);
  });
  person.delete('/messages', (c) => {
    repo.replaceMessages(db, c.get('personId'), []);

    return c.body(null, 204);
  });

  registerAiRoutes(person, db);
  registerReportRoutes(person, db);
  registerProposalRoutes(person, db);
  registerQuickLogRoutes(person, db);
};
