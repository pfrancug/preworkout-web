/**
 * Build-time feature switches. `VITE_AI_ENABLED=false` (the Vercel deploy)
 * hides every AI feature: chat, reports, quick log from a note, plan adjust,
 * workout reprocess, AI settings and the System page. Default: on.
 */
export const AI_ENABLED = import.meta.env.VITE_AI_ENABLED !== 'false';
