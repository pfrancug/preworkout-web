/**
 * Feature switches for a deployed instance.
 * `AI_ENABLED=false` (the Vercel deploy) turns off every AI endpoint (chat,
 * reports, quick log, plan adjust, AI status, System page) so the server never
 * calls Ollama or xAI. Default: off (locally and in production); enable only
 * explicitly via `AI_ENABLED=true`.
 */
import type { MiddlewareHandler } from 'hono';

export const aiEnabled = (): boolean =>
  (process.env.AI_ENABLED ?? 'false').trim().toLowerCase() !== 'false';

/** `/api/ai/...`, `/api/people/:id/ai/...`, `/api/people/:id/plans/:id/ai/...`, `/api/system`. */
const AI_PATH = /^\/api\/(?:system$|(?:.*\/)?ai(?:\/|$))/;

export const isAiPath = (path: string): boolean => AI_PATH.test(path);

export const blockAiWhenDisabled: MiddlewareHandler = async (c, next) => {
  if (!aiEnabled() && isAiPath(c.req.path)) {
    return c.json({ error: 'AI is disabled on this deployment' }, 404);
  }

  return next();
};
