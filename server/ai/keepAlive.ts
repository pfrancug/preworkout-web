/**
 * Keep a Vercel function running after the client disconnects (tab close,
 * iOS Safari sleep). Locally this is a no-op: the Node process stays up.
 */
import { waitUntil } from '@vercel/functions';

export const keepFunctionAlive = (work: Promise<unknown>): void => {
  if (process.env.VERCEL === '1') {
    waitUntil(work);

    return;
  }
  void work.catch(() => undefined);
};
